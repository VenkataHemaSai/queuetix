import express, { Router } from "express";
import { z } from "zod";
import { requestLimit } from "../../lib/rate-limit.js";
import { HttpError, validate } from "../../lib/http.js";
import { eventId } from "./event.validation.js";
import { imageTypes, maxImageBytes } from "./images.js";

const idField = z.uuid();
const altText = z.string().trim().min(1).max(160);
const revision = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const uploadInput = z.strictObject({
  revision: z
    .string()
    .regex(/^\d{1,16}$/)
    .transform(Number)
    .pipe(revision),
  alt: altText,
  replaceId: idField.optional(),
});
const editInput = z
  .strictObject({
    revision,
    removeCover: z.boolean().optional(),
    caption: z.strictObject({ id: idField, alt: altText }).optional(),
    gallery: z
      .array(idField)
      .max(6)
      .refine(
        (ids) => new Set(ids).size === ids.length,
        "Gallery images must be unique.",
      )
      .optional(),
  })
  .refine(
    (value) =>
      value.caption
        ? !value.removeCover && value.gallery === undefined
        : value.removeCover || value.gallery !== undefined,
    "Choose an image change.",
  );
const slotInput = z.enum(["cover", "gallery"]);
const readRaw = express.raw({
  type: Object.keys(imageTypes),
  inflate: false,
  limit: maxImageBytes,
});

async function readImage(request, response) {
  const deadline = setTimeout(() => request.destroy(), 15_000).unref();
  try {
    await new Promise((resolve, reject) =>
      readRaw(request, response, (error) => {
        if (error) reject(error);
        else resolve();
      }),
    );
  } finally {
    clearTimeout(deadline);
  }
}

export function imageRoutes(images, session, clock, redis) {
  const router = Router();
  const base = "/manage/events/:id/images";
  let uploading = 0;
  function manager(request, _response, next) {
    const { role, isGuest } = request.user;
    if (isGuest || !["organizer", "admin"].includes(role))
      throw new HttpError(
        403,
        "FORBIDDEN",
        "This account cannot manage event images.",
      );
    next();
  }
  const limit = requestLimit(clock, {
    redis,
    name: "event-images",
    limit: 20,
    key: (request) => String(request.user._id),
    message: "Too many image changes. Try again shortly.",
  });
  const id = (request) => validate(eventId, request.params.id);
  router.get(base, session, manager, async (request, response) => {
    response.json({
      event: await images.get(id(request), request.user),
      enabled: images.enabled,
    });
  });
  router.patch(base, session, manager, limit, async (request, response) => {
    const event = await images.edit(
      id(request),
      request.user,
      validate(editInput, request.body),
    );
    response.json({ event });
  });
  router.put(
    base + "/:slot",
    session,
    manager,
    limit,
    async (request, response) => {
      const eventId = id(request);
      const slot = validate(slotInput, request.params.slot);
      const input = validate(uploadInput, request.query);
      await images.checkUpload(
        eventId,
        request.user,
        slot,
        input.revision,
        input.replaceId,
      );
      const mime = request.is(Object.keys(imageTypes));
      if (!mime)
        throw new HttpError(
          415,
          "INVALID_IMAGE",
          "Choose a JPEG, PNG or WebP image.",
        );
      if (uploading >= 2)
        throw new HttpError(
          503,
          "IMAGE_UPLOAD_BUSY",
          "Image uploads are busy. Try again shortly.",
        );
      uploading++;
      try {
        await readImage(request, response);
        const event = await images.upload(eventId, request.user, slot, {
          ...input,
          bytes: request.body,
          mime,
        });
        response.json({ event });
      } finally {
        uploading--;
      }
    },
  );
  return router;
}
