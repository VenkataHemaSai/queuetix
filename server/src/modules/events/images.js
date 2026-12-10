import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { HttpError } from "../../lib/http.js";
import { withTxn } from "../../lib/db.js";
import { organizerDetail } from "./event.service.js";

export const maxImageBytes = 5 * 1024 * 1024;
export const imageTypes = {
  "image/jpeg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
};
const maxPixels = 12_000_000;
const maxEdge = 4096;
const maxGallery = 6;
const abandonedAfter = 24 * 60 * 60_000;
const cleanupInterval = 60_000;
const changed = () =>
  new HttpError(
    409,
    "IMAGES_CHANGED",
    "Reload the current images before trying again.",
  );
const invalidFile = () =>
  new HttpError(
    415,
    "INVALID_IMAGE",
    "Choose a valid JPEG, PNG or WebP image.",
  );

async function decode(bytes, mime) {
  if (!Buffer.isBuffer(bytes) || !Object.hasOwn(imageTypes, mime))
    throw invalidFile();
  const image = sharp(bytes, {
    limitInputPixels: maxPixels,
    failOn: "warning",
  });
  const info = await image.metadata().catch(() => {
    throw invalidFile();
  });
  if (info.format !== imageTypes[mime] || info.pages > 1) throw invalidFile();
  if (
    Math.max(info.width, info.height) > maxEdge ||
    info.width * info.height > maxPixels
  )
    throw new HttpError(
      422,
      "IMAGE_DIMENSIONS",
      "Images must be within 4096 pixels per edge and 12 megapixels.",
    );
  const normalized = await image
    .rotate()
    .toFormat(info.format)
    .toBuffer({ resolveWithObject: true })
    .catch(() => {
      throw invalidFile();
    });
  if (normalized.data.length > maxImageBytes)
    throw new HttpError(
      413,
      "IMAGE_TOO_LARGE",
      "Choose an image no larger than 5 MB after processing.",
    );
  return {
    bytes: normalized.data,
    width: normalized.info.width,
    height: normalized.info.height,
    format: info.format === "jpeg" ? "jpg" : info.format,
    mime,
  };
}

export function createEventImages({
  Event,
  ImageAsset,
  connection,
  clock,
  provider,
}) {
  function eventFilter(id, account) {
    return {
      _id: id,
      isSimulation: false,
      ...(account.role !== "admin" && { organizerId: account._id }),
    };
  }
  function requireProvider() {
    if (!provider)
      throw new HttpError(
        503,
        "IMAGE_STORAGE_DISABLED",
        "Event image storage is not configured.",
      );
  }
  async function owned(id, account, session) {
    const event = await Event.findOne(eventFilter(id, account))
      .session(session ?? null)
      .lean();
    if (!event) throw new HttpError(404, "EVENT_NOT_FOUND", "Event not found.");
    return event;
  }
  function checkSlot(gallery, slot, replaceId) {
    if (
      replaceId &&
      (slot !== "gallery" || !gallery.some((photo) => photo.id === replaceId))
    )
      throw new HttpError(
        400,
        "INVALID_GALLERY",
        "Choose a photo from this gallery.",
      );
    if (slot === "gallery" && !replaceId && gallery.length >= maxGallery)
      throw new HttpError(
        409,
        "GALLERY_FULL",
        "Remove a gallery image before adding another.",
      );
  }

  async function mutate(id, account, revision, makeChanges) {
    return withTxn(
      async ({ session, now }) => {
        const event = await owned(id, account, session);
        if ((event.imageRevision ?? 0) !== revision) throw changed();
        const { cover = null, gallery = [] } = event;
        const draft = event.status === "draft";
        const next = await makeChanges({ cover, gallery, session });
        const keep = new Set(
          [next.cover, ...next.gallery]
            .filter(Boolean)
            .map((photo) => photo.publicId),
        );
        const retired = [cover, ...gallery]
          .filter((photo) => photo && !keep.has(photo.publicId))
          .map((photo) => photo.publicId);
        const result = await Event.updateOne(
          {
            ...eventFilter(id, account),
            ...(revision === 0
              ? { imageRevision: { $in: [0, null] } }
              : { imageRevision: revision }),
          },
          {
            $set: next,
            $inc: { imageRevision: 1, ...(draft && { revision: 1 }) },
          },
          { session },
        );
        if (!result.matchedCount) throw changed();
        if (retired.length) {
          await ImageAsset.updateMany(
            { eventId: id, publicId: { $in: retired }, state: "active" },
            { $set: { state: "retired", retryAt: now } },
            { session },
          );
        }
        return organizerDetail({
          ...event,
          ...next,
          imageRevision: revision + 1,
          revision: event.revision + Number(draft),
        });
      },
      { connection, clock },
    );
  }

  return {
    enabled: Boolean(provider),
    async get(id, account) {
      return organizerDetail(await owned(id, account));
    },
    async checkUpload(id, account, slot, revision, replaceId) {
      const event = await owned(id, account);
      if ((event.imageRevision ?? 0) !== revision) throw changed();
      checkSlot(event.gallery ?? [], slot, replaceId);
      requireProvider();
    },
    async upload(id, account, slot, { revision, alt, bytes, mime, replaceId }) {
      const photo = await decode(bytes, mime);
      const assetId = randomUUID();
      const publicId =
        "queuetix/events/" + String(id).toLowerCase() + "/" + assetId;
      const pending = await ImageAsset.create({
        eventId: id,
        publicId,
        state: "pending",
        retryAt: new Date(+clock.now() + abandonedAfter),
      });
      let url;
      try {
        url = await provider.upload(publicId, photo);
      } catch {
        // The provider may have stored the asset even though the reply was lost.
        throw new HttpError(
          502,
          "IMAGE_PROVIDER_ERROR",
          "Upload could not be confirmed. Try again.",
        );
      }
      try {
        return await mutate(
          id,
          account,
          revision,
          async ({ cover, gallery, session }) => {
            checkSlot(gallery, slot, replaceId);
            const result = await ImageAsset.updateOne(
              {
                _id: pending._id,
                eventId: id,
                state: "pending",
                lease: { $exists: false },
              },
              { $set: { state: "active" }, $unset: { retryAt: 1 } },
              { session },
            );
            if (!result.matchedCount) throw changed();
            const image = {
              id: assetId,
              publicId,
              url,
              width: photo.width,
              height: photo.height,
              alt,
            };
            return slot === "cover"
              ? { cover: image, gallery }
              : {
                  cover,
                  gallery: replaceId
                    ? gallery.map((photo) =>
                        photo.id === replaceId ? image : photo,
                      )
                    : [...gallery, image],
                };
          },
        );
      } catch (error) {
        if (error.code !== "TXN_COMMIT_UNCONFIRMED")
          await ImageAsset.updateOne(
            { _id: pending._id, state: "pending" },
            { $set: { state: "retired", retryAt: clock.now() } },
          ).catch(() => {});
        throw error;
      }
    },
    async edit(id, account, { revision, removeCover, gallery: ids, caption }) {
      await owned(id, account);
      requireProvider();
      return mutate(id, account, revision, ({ cover, gallery }) => {
        const images = new Map(gallery.map((photo) => [photo.id, photo]));
        if (caption) {
          if (cover?.id === caption.id)
            return { cover: { ...cover, alt: caption.alt }, gallery };
          if (!images.has(caption.id))
            throw new HttpError(
              400,
              "INVALID_IMAGE",
              "Choose a photo attached to this event.",
            );
          return {
            cover,
            gallery: gallery.map((photo) =>
              photo.id === caption.id ? { ...photo, alt: caption.alt } : photo,
            ),
          };
        }
        if (ids?.some((id) => !images.has(id)))
          throw new HttpError(
            400,
            "INVALID_GALLERY",
            "Only images from this gallery can be reordered.",
          );
        return {
          cover: removeCover ? null : cover,
          gallery: ids ? ids.map((id) => images.get(id)) : gallery,
        };
      });
    },
    async cleanup({ signal, retryFailure = false } = {}) {
      if (!provider) return;
      for (let count = 0; count < 4; count++) {
        signal?.throwIfAborted();
        const now = clock.now();
        // A lost upload response becomes retired only after its grace period.
        await ImageAsset.findOneAndUpdate(
          { state: "pending", retryAt: { $lte: now } },
          { $set: { state: "retired" } },
          { sort: { retryAt: 1, _id: 1 } },
        );
        const lease = randomUUID();
        const asset = await ImageAsset.findOneAndUpdate(
          { state: "retired", retryAt: { $lte: now } },
          {
            $set: {
              state: "retired",
              lease,
              retryAt: new Date(+now + cleanupInterval),
            },
          },
          { returnDocument: "after", sort: { retryAt: 1, _id: 1 } },
        ).lean();
        if (!asset) break;
        const claim = { _id: asset._id, lease, state: "retired" };
        const prefix = "queuetix/events/" + asset.eventId + "/";
        if (
          !asset.publicId.startsWith(prefix) ||
          !/^[a-f0-9-]{36}$/.test(asset.publicId.slice(prefix.length))
        )
          continue;
        if (
          await Event.exists({
            $or: [
              { "cover.publicId": asset.publicId },
              { "gallery.publicId": asset.publicId },
            ],
          })
        )
          continue;
        try {
          await provider.remove(asset.publicId);
        } catch {
          if (!retryFailure) continue;
          await ImageAsset.updateOne(claim, {
            $set: { retryAt: new Date(+clock.now() + 1000) },
          });
          throw new HttpError(
            503,
            "IMAGE_CLEANUP_RETRY",
            "Image deletion could not be confirmed.",
          );
        }
        // A successful destroy followed by a failed delete is safe to replay.
        await ImageAsset.deleteOne(claim);
      }
    },
  };
}

export function startImageCleanup(images, report) {
  let running;
  async function run() {
    try {
      await images.cleanup();
    } catch (error) {
      report(error);
    } finally {
      running = undefined;
    }
  }
  const timer = setInterval(() => {
    if (!running) running = run();
  }, cleanupInterval).unref();
  running = run();
  return () => {
    clearInterval(timer);
    return running;
  };
}
