import { Types } from "mongoose";
import { fingerprint } from "../../server/src/modules/booking/signatures.js";
import { layoutSeats } from "../../shared/seat-layout.js";
import { systemClock } from "../../server/src/lib/clock.js";
import { withTxn } from "../../server/src/lib/db.js";
import { createEventService } from "../../server/src/modules/events/event.service.js";
import {
  createEventInput,
  editEventInput,
} from "../../server/src/modules/events/event.validation.js";
import { createEventImages } from "../../server/src/modules/events/images.js";
import { catalogue } from "./events.js";

const day = 86400000;
const tiers = {
  cinema: ["front", "standard", "premium"],
  concert: ["value", "standard", "premium"],
  bus: ["standard"],
};
export function eventInput(item, now) {
  const { title, description, category, venue, city, tags, prices } = item;
  const type = { movies: "cinema", travel: "bus" }[category] ?? "concert";
  const date = (days) =>
    new Date(+now + days * day + 330 * 60000).toISOString().slice(0, 10);
  const saleStartsAt = item.saleDays
    ? date(item.saleDays) + "T10:00:00+05:30"
    : new Date(+now + 120000).toISOString();
  return createEventInput.parse({
    title,
    description,
    category,
    venue,
    city,
    tags,
    type,
    isDemo: true,
    shortDescription: description.split(". ")[0] + ".",
    timeZone: "Asia/Kolkata",
    currency: "INR",
    startsAt: date(item.days) + "T" + item.time + ":00+05:30",
    saleStartsAt,
    tierPrices: Object.fromEntries(
      tiers[type].map((tier, i) => [tier, prices[i] * 100]),
    ),
  });
}

async function inventory(Seat, event, session) {
  const expected = event.status === "draft" ? [] : layoutSeats(event.layout);
  const seats = await Seat.find({ eventId: event._id })
    .session(session ?? null)
    .sort("seatIndex")
    .lean();
  if (
    event.totalSeats !== expected.length ||
    seats.length !== expected.length ||
    expected.some((seat, i) =>
      Object.entries(seat).some(([key, value]) => seats[i][key] !== value),
    )
  )
    return null;
  return seats;
}

function contentHash(event) {
  return fingerprint([
    event.title,
    event.description,
    event.venue,
    event.type,
    event.layout,
    event.city,
    event.category,
    event.tags,
    event.shortDescription,
    event.address,
    event.timeZone,
    event.currency,
    event.maxActive,
    event.overAdmitBuffer,
    event.maxSeatsPerUser,
    event.holdSeconds,
    event.passSeconds,
    event.startsAt,
    event.saleStartsAt,
    event.lobbyOpensAt,
  ]);
}

function unchanged(event, record, item) {
  const photos = [event.cover, ...(event.gallery ?? [])].filter(Boolean);
  return (
    event.isDemo &&
    !event.isSimulation &&
    !event.staffIds.length &&
    String(event.organizerId) === String(record.organizerId) &&
    event.title === item.title &&
    event.featured === item.featured &&
    contentHash(event) === record.contentHash &&
    event.imageRevision === photos.length &&
    photos.every(
      (p, i) =>
        record.assets.includes(p.publicId) && p.alt === item.photos[i]?.alt,
    ) &&
    (event.status === "draft" ||
      (event.cover && photos.length === item.photos.length))
  );
}

async function cleanup({ models, connection, clock, registry }, record, item) {
  const { Event, Seat, ImageAsset } = models;
  const { eventId } = record;
  return withTxn(
    async ({ session, now }) => {
      const event = await Event.findById(eventId).session(session).lean();
      if (!event || !unchanged(event, record, item)) return "protected";
      for (const name of [
        "Favourite",
        "QueueEntry",
        "Pass",
        "Quota",
        "Hold",
        "Order",
        "OrderKey",
        "Payment",
        "Ticket",
        "AuditLog",
      ]) {
        if (await models[name].exists({ eventId }).session(session))
          return "protected";
      }
      if (
        await ImageAsset.exists({
          eventId,
          state: "active",
          publicId: { $nin: record.assets },
        }).session(session)
      )
        return "protected";
      const seats = await inventory(Seat, event, session);
      if (
        !seats ||
        seats.some((s) => s.status !== "available" || s.holdId || s.orderId)
      )
        return "protected";
      await ImageAsset.updateMany(
        { eventId, publicId: { $in: record.assets }, state: "active" },
        { $set: { state: "retired", retryAt: now } },
        { session },
      );
      await Seat.deleteMany({ eventId }, { session });
      await Event.deleteOne(
        { _id: eventId, organizerId: record.organizerId, isDemo: true },
        { session },
      );
      await registry.deleteOne({ _id: record._id, eventId }, { session });
      return "removed";
    },
    { connection, clock },
  );
}

export async function runCatalogue({
  models,
  connection,
  clock = systemClock,
  organizerId,
  adminId,
  provider,
  photo,
  action,
}) {
  if (!["apply", "cleanup", "inspect"].includes(action))
    throw Error("Unknown operation");
  const { User, Event, Seat } = models;
  async function account(_id, role) {
    const user = await User.findOne({
      _id,
      role,
      isGuest: false,
      isBot: { $ne: true },
      simRunId: { $exists: false },
    })
      .select("_id role")
      .lean();
    if (!user) throw Error("Expected an existing " + role + " account");
    return user;
  }
  const owner = await account(organizerId, "organizer");
  await account(adminId, "admin");
  const registry = connection.db.collection("qt_portfolio_events");
  const services = { ...models, connection, clock };
  const events = createEventService(services);
  const report = [];
  for (const item of catalogue) {
    const _id = "portfolio/" + item.key;
    let record = await registry.findOne({ _id });
    if (record && String(record.organizerId) !== String(owner._id))
      throw Error("Portfolio owner mismatch");
    if (action === "cleanup") {
      const result = record
        ? await cleanup({ models, connection, clock, registry }, record, item)
        : "absent";
      report.push({ key: item.key, result });
      continue;
    }
    if (!record) {
      if (await Event.exists({ title: item.title }))
        throw Error("Title already exists: " + item.title);
      if (action === "inspect") {
        report.push({ key: item.key, result: "new" });
        continue;
      }
      // The draft and its unique ownership record must survive or roll back together.
      record = await withTxn(
        async ({ session, now }) => {
          const input = eventInput(item, now);
          const draft = await events.create(input, owner._id, session);
          const eventId = new Types.ObjectId(draft.id);
          if (item.featured)
            await Event.updateOne(
              { _id: eventId, organizerId: owner._id, status: "draft" },
              { $set: { featured: true } },
              { session },
            );
          const original = await Event.findById(eventId)
            .session(session)
            .lean();
          const row = {
            _id,
            eventId,
            organizerId: owner._id,
            contentHash: contentHash(original),
            assets: [],
          };
          await registry.insertOne(row, { session });
          return row;
        },
        { connection, clock },
      );
    }
    const { eventId } = record;
    let event = await Event.findById(eventId).lean();
    if (!event || !unchanged(event, record, item))
      throw Error("Review modified demo: " + item.key);
    if (action === "apply" && event.status === "draft") {
      if (!(await inventory(Seat, event)))
        throw Error("Inventory mismatch for " + item.key);
      const images = createEventImages({
        ...services,
        provider: {
          async upload(publicId, file) {
            const saved = await registry.updateOne(
              { _id, eventId },
              { $addToSet: { assets: publicId } },
            );
            if (!saved.matchedCount) throw Error("Missing portfolio record");
            return provider.upload(publicId, file);
          },
        },
      });
      let draft = event;
      for (const { id, alt } of item.photos.slice(draft.imageRevision)) {
        const slot = draft.cover ? "gallery" : "cover";
        const revision = draft.imageRevision;
        await images.checkUpload(eventId, owner, slot, revision);
        draft = await images.upload(eventId, owner, slot, {
          revision,
          alt,
          bytes: await photo(id),
          mime: "image/webp",
        });
        if (
          draft.status !== "draft" ||
          draft.revision !==
            event.revision + draft.imageRevision - event.imageRevision
        )
          throw Error("Review modified demo: " + item.key);
      }
      if (+draft.saleStartsAt <= +clock.now() + 15000) {
        // A resumed upload can outlive its sale window. Keep the new dates and ownership check atomic.
        draft = await withTxn(
          async ({ session, now }) => {
            const input = editEventInput.parse({
              ...eventInput(item, now),
              revision: draft.revision,
            });
            const updated = await events.edit(
              eventId,
              owner._id,
              input,
              session,
            );
            const saved = await Event.findById(eventId).session(session).lean();
            const result = await registry.updateOne(
              { _id, eventId, contentHash: record.contentHash },
              { $set: { contentHash: contentHash(saved) } },
              { session },
            );
            if (!result.matchedCount)
              throw Error("Review modified demo: " + item.key);
            return updated;
          },
          { connection, clock },
        );
      }
      await events.publish(eventId, owner._id, draft.revision);
      event = await Event.findById(eventId).lean();
    }
    const seats = await inventory(Seat, event);
    if (!seats) throw Error("Inventory mismatch for " + item.key);
    report.push({
      key: item.key,
      eventId: String(eventId),
      result: event.status,
      seats: seats.length,
      photos: event.imageRevision,
      sale: event.saleStartsAt,
    });
  }
  return report;
}
