import { buildLayout, layoutSeats } from "../../../../shared/seat-layout.js";
import { HttpError } from "../../lib/http.js";
import { withTxn } from "../../lib/db.js";
import { publishedStatuses } from "./event.model.js";
import {
  eventCategory,
  layoutCategories,
} from "../../../../shared/event-categories.js";

export const publicEvents = {
  status: { $in: publishedStatuses },
  isSimulation: false,
};
const notFound = () =>
  new HttpError(404, "EVENT_NOT_FOUND", "Event not found.");
const publicationChanged = () =>
  new HttpError(
    409,
    "PUBLICATION_REVISION_CHANGED",
    "This draft changed. Review the updated event before publishing.",
  );

export function summary(event) {
  const {
    title,
    description,
    venue,
    type,
    status,
    currency,
    timeZone,
    startsAt,
    saleStartsAt,
    lobbyOpensAt,
    totalSeats,
    isDemo,
  } = event;
  return {
    id: String(event._id),
    title,
    description,
    venue,
    type,
    status,
    currency,
    timeZone,
    startsAt,
    saleStartsAt,
    lobbyOpensAt,
    totalSeats,
    isDemo,
    category: eventCategory(event),
    tags: event.tags ?? [],
    shortDescription: event.shortDescription ?? "",
    city: event.city ?? "",
    address: event.address ?? "",
    featured: event.featured === true,
    cover: publicPhoto(event.cover),
    tierPrices: event.layout.tierPrices,
  };
}

export function publicPhoto(photo) {
  if (!photo) return null;
  const { id, url, width, height, alt } = photo;
  return { id, url, width, height, alt };
}

function detail(event) {
  return {
    ...summary(event),
    layout: event.layout,
    gallery: (event.gallery ?? []).map(publicPhoto),
  };
}

export function organizerDetail(event) {
  const {
    revision,
    maxActive,
    overAdmitBuffer,
    maxSeatsPerUser,
    holdSeconds,
    passSeconds,
  } = event;
  return {
    ...detail(event),
    imageRevision: event.imageRevision ?? 0,
    revision,
    maxActive,
    overAdmitBuffer,
    maxSeatsPerUser,
    holdSeconds,
    passSeconds,
  };
}

function eventData({ tierPrices, ...input }) {
  return {
    ...input,
    ...metadata(input),
    startingPrice: Math.min(...Object.values(tierPrices)),
    layout: buildLayout(input.type, tierPrices),
    lobbyOpensAt: new Date(Date.parse(input.saleStartsAt) - 10 * 60_000),
  };
}

const cityKey = (city) => city.normalize("NFKC").trim().toLowerCase();
function metadata(input) {
  return input.city === undefined ? {} : { cityKey: cityKey(input.city) };
}

const sortKeys = {
  date: { startsAt: 1, _id: 1 },
  recent: { createdAt: -1, _id: -1 },
  price: { startingPrice: 1, _id: 1 },
};

const legacyPrice = {
  $min: {
    $map: {
      input: { $objectToArray: { $ifNull: ["$layout.tierPrices", {}] } },
      in: "$$this.v",
    },
  },
};

export function createEventService({
  Event,
  Seat,
  OrganizerProfile,
  connection,
  clock,
  layoutCache,
}) {
  const moment = () => clock.now().toISOString();
  const own = (organizerId) => ({ organizerId, isSimulation: false });

  async function list(filter, sort, { page, limit }) {
    const events = await Event.find(filter)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit + 1)
      .maxTimeMS(2000)
      .lean();
    return {
      events: events.slice(0, limit).map(summary),
      page,
      hasNext: events.length > limit,
    };
  }

  return {
    async listPublic(input, organizerId) {
      const {
        q,
        category,
        city,
        from,
        until,
        minPrice,
        maxPrice,
        currency,
        sort = "date",
        featured,
        upcoming,
        page,
        limit,
      } = input;
      const filter = { ...publicEvents };
      if (organizerId) filter.organizerId = organizerId;
      if (q) {
        const terms = q.match(/[\p{L}\p{N}]+/gu);
        if (!terms) return { page, events: [], hasNext: false };
        const legacy = Object.entries(layoutCategories)
          .filter(([, value]) =>
            terms.some((term) => term.toLowerCase() === value),
          )
          .map(([type]) => type);
        filter.$text = { $search: [...terms, ...legacy].join(" ") };
      }
      if (category) {
        const legacy = Object.keys(layoutCategories).find(
          (key) => layoutCategories[key] === category,
        );
        filter.$or = [
          { category },
          {
            category: null,
            type: legacy ?? { $nin: Object.keys(layoutCategories) },
          },
        ];
      }
      if (city) filter.cityKey = cityKey(city);
      if (featured === true) filter.featured = true;
      if (featured === false) filter.featured = { $ne: true };
      if (upcoming)
        filter.status = {
          $in: publishedStatuses.filter((status) => status !== "ended"),
        };
      if (from || until || upcoming) {
        const start = from ? new Date(from) : null;
        filter.startsAt = {
          ...(upcoming
            ? {
                $gte: new Date(
                  Math.max(+clock.now(), start ? +start : -Infinity),
                ),
              }
            : start && { $gte: start }),
          ...(until && { $lt: new Date(until) }),
        };
      }

      const priced =
        minPrice !== undefined || maxPrice !== undefined || sort === "price";
      if (currency || priced) filter.currency = currency ?? "INR";
      if (!priced) return list(filter, sortKeys[sort], input);
      const results = await Event.aggregate([
        { $match: filter },
        {
          $set: { startingPrice: { $ifNull: ["$startingPrice", legacyPrice] } },
        },
        {
          $match: {
            startingPrice: {
              $gte: minPrice ?? 0,
              ...(maxPrice !== undefined && { $lte: maxPrice }),
            },
          },
        },
        { $sort: sortKeys[sort] },
        { $skip: (page - 1) * limit },
        { $limit: limit + 1 },
      ]).option({ maxTimeMS: 2000 });
      return {
        events: results.slice(0, limit).map(summary),
        page,
        hasNext: results.length > limit,
      };
    },
    listOwned: (owner, pagination) =>
      list(own(owner), { updatedAt: -1, _id: -1 }, pagination),

    async getPublic(id) {
      const filter = { _id: id, ...publicEvents };
      const query = Event.findOne(filter);
      if (layoutCache) query.select("-layout");
      const event = await query.lean();
      if (!event) throw notFound();
      const [organizer, layout] = await Promise.all([
        OrganizerProfile.findOne({ ownerId: event.organizerId })
          .select("publicId displayName")
          .lean(),
        layoutCache
          ? layoutCache.read(
              String(id).toLowerCase() + ":" + (event.revision ?? 0),
              async () =>
                (
                  await Event.findOne({
                    ...filter,
                    revision: event.revision ?? { $in: [0, null] },
                  })
                    .select("layout")
                    .lean()
                )?.layout,
            )
          : event.layout,
      ]);
      if (!layout) throw notFound();
      return {
        event: {
          ...detail({ ...event, layout }),
          organizer: organizer
            ? { id: organizer.publicId, displayName: organizer.displayName }
            : null,
        },
        serverTime: moment(),
      };
    },

    async getOwned(id, owner) {
      const event = await Event.findOne({ _id: id, ...own(owner) }).lean();
      if (!event) throw notFound();
      return organizerDetail(event);
    },

    async create(input, organizerId, session) {
      const draft = new Event({ ...eventData(input), organizerId });
      return organizerDetail(await draft.save({ session }));
    },

    async edit(id, owner, { revision, ...input }, session) {
      const filter = { _id: id, ...own(owner) };
      const updated = await Event.findOneAndUpdate(
        { ...filter, status: "draft", revision },
        { $set: eventData(input), $inc: { revision: 1 } },
        { returnDocument: "after", runValidators: true, session },
      ).lean();
      if (updated) return organizerDetail(updated);
      if (!(await Event.exists(filter).session(session ?? null)))
        throw notFound();
      throw new HttpError(
        409,
        "EVENT_CHANGED",
        "This draft changed. Reload the current version before editing again.",
      );
    },

    async editPublishedMetadata(id, owner, input) {
      const event = await Event.findOneAndUpdate(
        { _id: id, ...own(owner), status: { $in: publishedStatuses } },
        { $set: { ...input, ...metadata(input) } },
        { returnDocument: "after", runValidators: true },
      ).lean();
      if (!event) throw notFound();
      return organizerDetail(event);
    },

    publish(id, owner, revision) {
      return withTxn(
        async ({ session, now }) => {
          const filter = { _id: id, ...own(owner) };
          const event = await Event.findOne(filter).session(session).lean();
          if (!event) throw notFound();
          if (event.status !== "draft") {
            // Publication increments the revision once, then the draft is immutable.
            if (event.revision - 1 === revision) return organizerDetail(event);
            throw publicationChanged();
          }
          if (event.revision !== revision) throw publicationChanged();
          if (event.startsAt - event.saleStartsAt < 24 * 60 * 60_000) {
            throw new HttpError(
              409,
              "SALE_LEAD_TIME",
              "Schedule the sale at least 24 hours before the event starts.",
            );
          }
          if (event.saleStartsAt <= now) {
            throw new HttpError(
              409,
              "SALE_START_PAST",
              "Choose a future sale start before publishing.",
            );
          }
          const seats = layoutSeats(event.layout);
          const published = await Event.findOneAndUpdate(
            { ...filter, status: "draft", revision },
            {
              $set: { status: "scheduled", totalSeats: seats.length },
              $inc: { revision: 1 },
            },
            { returnDocument: "after", session, runValidators: true },
          ).lean();
          if (!published) throw publicationChanged();
          await Seat.insertMany(
            seats.map((seat) => ({ ...seat, eventId: id })),
            { session },
          );
          return organizerDetail(published);
        },
        { connection, clock },
      );
    },
  };
}
