import { Router } from "express";
import { z } from "zod";
import { requireRole } from "../auth/auth.routes.js";
import { HttpError, validate } from "../../lib/http.js";
import { publicEvents, summary } from "./event.service.js";
import {
  eventId,
  featuredInput,
  pageInput,
  profileInput,
  publicProfileId,
} from "./event.validation.js";

const unavailable = () =>
  new HttpError(404, "EVENT_NOT_FOUND", "Event not found.");
const profileMissing = () =>
  new HttpError(404, "PROFILE_NOT_FOUND", "Organizer profile not found.");
const profileView = (profile) =>
  profile
    ? {
        id: profile.publicId,
        displayName: profile.displayName,
        bio: profile.bio,
        website: profile.website,
      }
    : null;
const favouriteStatusInput = z.strictObject({
  ids: z
    .string()
    .max(1200)
    .transform((value) => value.split(","))
    .pipe(z.array(eventId).min(1).max(48)),
});

export function contentRoutes(
  { Event, Favourite, OrganizerProfile },
  events,
  session,
) {
  const router = Router();
  const organizer = requireRole("organizer");
  const admin = requireRole("admin");
  const page = (request) => validate(pageInput, request.query);
  const id = (request) => validate(eventId, request.params.id);
  const profileId = (request) => validate(publicProfileId, request.params.id);

  router.get("/organizers/:id", async (request, response) => {
    const profile = await OrganizerProfile.findOne({
      publicId: profileId(request),
    }).lean();
    if (!profile) throw profileMissing();
    response.json({
      profile: profileView(profile),
      ...(await events.listPublic(page(request), profile.ownerId)),
    });
  });
  router.get(
    "/organizer/profile",
    session,
    organizer,
    async (request, response) => {
      const profile = await OrganizerProfile.findOne({
        ownerId: request.user._id,
      }).lean();
      response.json({ profile: profileView(profile) });
    },
  );
  router.put(
    "/organizer/profile",
    session,
    organizer,
    async (request, response) => {
      const ownerId = request.user._id;
      const input = validate(profileInput, request.body);
      let profile;
      try {
        profile = await OrganizerProfile.findOneAndUpdate(
          { ownerId },
          { $set: input },
          { returnDocument: "after", upsert: true },
        ).lean();
      } catch (error) {
        if (error.code !== 11000 || !error.keyPattern?.ownerId) throw error;
        profile = await OrganizerProfile.findOneAndUpdate(
          { ownerId },
          { $set: input },
          { returnDocument: "after" },
        ).lean();
      }
      response.json({ profile: profileView(profile) });
    },
  );
  router.put(
    "/admin/organizers/:id",
    session,
    admin,
    async (request, response) => {
      const profile = await OrganizerProfile.findOneAndUpdate(
        { publicId: profileId(request) },
        { $set: validate(profileInput, request.body) },
        { returnDocument: "after" },
      ).lean();
      if (!profile) throw profileMissing();
      response.json({ profile: profileView(profile) });
    },
  );

  router.put(
    "/admin/events/:id/featured",
    session,
    admin,
    async (request, response) => {
      const { featured } = validate(featuredInput, request.body);
      const event = await Event.findOneAndUpdate(
        { _id: id(request), ...publicEvents },
        { $set: { featured }, $currentDate: { updatedAt: true } },
        { returnDocument: "after", timestamps: false },
      ).lean();
      if (!event) throw unavailable();
      response.json({ event: summary(event) });
    },
  );

  router.use("/me/favourites", session, (request, _response, next) => {
    if (request.user.simRunId || request.user.isBot)
      throw new HttpError(403, "FORBIDDEN", "This account cannot save events.");
    next();
  });
  router.get("/me/favourites", async (request, response) => {
    const { page: number, limit } = page(request);
    const records = await Favourite.aggregate([
      { $match: { userId: request.user._id } },
      { $sort: { createdAt: -1, _id: -1 } },
      {
        $lookup: {
          from: Event.collection.name,
          localField: "eventId",
          foreignField: "_id",
          pipeline: [{ $match: publicEvents }],
          as: "event",
        },
      },
      { $unwind: "$event" },
      { $skip: (number - 1) * limit },
      { $limit: limit + 1 },
    ]).option({ maxTimeMS: 2000 });
    response.json({
      page: number,
      events: records.slice(0, limit).map(({ event }) => summary(event)),
      hasNext: records.length > limit,
    });
  });

  async function getPublicEvent(request) {
    return Event.findOne({ _id: id(request), ...publicEvents })
      .select("_id")
      .lean();
  }
  router.get("/me/favourites/status", async (request, response) => {
    const { ids } = validate(favouriteStatusInput, request.query);
    const matched = await Favourite.find({
      eventId: { $in: ids },
      userId: request.user._id,
    })
      .select("eventId")
      .lean();
    const visible = matched.length
      ? await Event.find({
          _id: { $in: matched.map(({ eventId }) => eventId) },
          ...publicEvents,
        })
          .select("_id")
          .lean()
      : [];
    response.json({ savedIds: visible.map(({ _id }) => String(_id)) });
  });
  router.get("/me/favourites/:id", async (request, response) => {
    const event = await getPublicEvent(request);
    response.json({
      saved: Boolean(
        event &&
        (await Favourite.exists({
          eventId: event._id,
          userId: request.user._id,
        })),
      ),
    });
  });
  router.put("/me/favourites/:id", async (request, response) => {
    const event = await getPublicEvent(request);
    if (!event) throw unavailable();
    const filter = { eventId: event._id, userId: request.user._id };
    try {
      await Favourite.updateOne(
        filter,
        { $setOnInsert: filter },
        { upsert: true },
      );
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
    response.json({ saved: true });
  });
  router.delete("/me/favourites/:id", async (request, response) => {
    await Favourite.deleteOne({
      eventId: id(request),
      userId: request.user._id,
    });
    response.json({ saved: false });
  });
  return router;
}
