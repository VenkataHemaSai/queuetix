import { createHash } from "node:crypto";
import { cloudinaryProvider } from "../src/modules/events/cloudinary.js";
import sharp from "sharp";
import { expect, jest, test, beforeAll, afterAll } from "@jest/globals";
import { fixture, testDatabase } from "./m4-fixture.js";

jest.setTimeout(35_000);
let db;
beforeAll(async () => {
  db = await testDatabase("m62");
});
afterAll(async () => {
  await db?.close();
});

test("discovery combines indexed search, category, UTC boundaries and actual price across pages", async () => {
  const f = await fixture(db, {
    event: {
      title: "Monsoon Overture",
      category: "music",
      city: "Mumbai",
      cityKey: "mumbai",
      tags: ["strings"],
    },
  });
  const base = f.event.toObject();
  delete base._id;
  await f.models.Event.insertMany([
    { ...base, title: "Monsoon Encore" },
    { ...base, title: "Monsoon Private", status: "draft" },
    { ...base, title: "Monsoon Simulation", isSimulation: true },
    {
      ...base,
      title: "Monsoon Later",
      startsAt: new Date(+base.startsAt + 86_400_000),
    },
  ]);
  const params = {
    q: "strings",
    category: "music",
    city: "mumbai",
    from: "2026-11-23T18:30:00Z",
    until: "2026-11-24T18:30:00Z",
    currency: "INR",
    minPrice: 19999,
    maxPrice: 19999,
    sort: "price",
    limit: 1,
  };
  const first = (await f.api.get("/events").query(params).expect(200)).body;
  const second = (
    await f.api
      .get("/events")
      .query({ ...params, page: 2 })
      .expect(200)
  ).body;
  expect(first.events.map(({ title }) => title)).toEqual(["Monsoon Overture"]);
  expect(first.hasNext).toBe(true);
  expect(second.events.map(({ title }) => title)).toEqual(["Monsoon Encore"]);
  expect(second.hasNext).toBe(false);
  await f.api.get("/events?minPrice=3&maxPrice=2").expect(400);
  await f.api.get("/events?city[$ne]=x").expect(400);
});

test("public profile uses a separate identifier and does not expose account internals", async () => {
  const f = await fixture(db);
  const admin = await f.user("admin");
  await f.api
    .put("/organizer/profile")
    .set("Authorization", f.auth(admin))
    .send({ displayName: "Test" })
    .expect(403);
  const { profile } = (
    await f.api
      .put("/organizer/profile")
      .set("Authorization", f.auth(f.owner))
      .send({
        displayName: "Local Theatre",
        bio: "Independent theatre.",
        website: "https://example.org/",
      })
      .expect(200)
  ).body;
  const result = (await f.api.get("/organizers/" + profile.id).expect(200))
    .body;
  expect(result.profile).toEqual(profile);
  expect(JSON.stringify(result)).not.toContain(f.owner.email);
  expect(JSON.stringify(result)).not.toContain(String(f.owner._id));
  expect(result.events.map(({ id }) => id)).toContain(String(f.event._id));
  await f.api
    .put("/organizer/profile")
    .set("Authorization", f.auth(f.owner))
    .send({ displayName: "Test", website: "javascript:alert(1)" })
    .expect(400);
});

test("featured is admin-only and favourites are unique, private and visibility aware", async () => {
  const f = await fixture(db);
  const [admin, attendee, other] = await Promise.all([
    f.user("admin"),
    f.user(),
    f.user(),
  ]);
  const id = f.event.id;
  const featured = "/admin/events/" + id + "/featured";
  await f.api
    .put(featured)
    .set("Authorization", f.auth(f.owner))
    .send({ featured: true })
    .expect(403);
  await f.api
    .put(featured)
    .set("Authorization", f.auth(admin))
    .send({ featured: true })
    .expect(200);
  expect(
    (await f.api.get("/events?featured=true").expect(200)).body.events.map(
      (event) => event.id,
    ),
  ).toContain(id);
  const path = "/me/favourites/" + id;
  await Promise.all(
    [1, 2].map(() =>
      f.api.put(path).set("Authorization", f.auth(attendee)).expect(200),
    ),
  );
  expect(
    await f.models.Favourite.countDocuments({ userId: attendee._id }),
  ).toBe(1);
  expect(
    (await f.api.get(path).set("Authorization", f.auth(other)).expect(200)).body
      .saved,
  ).toBe(false);
  expect(
    (
      await f.api
        .get("/me/favourites")
        .set("Authorization", f.auth(attendee))
        .expect(200)
    ).body.events.map((event) => event.id),
  ).toEqual([id]);
  await f.models.Event.updateOne({ _id: id }, { status: "draft" });
  expect(
    (
      await f.api
        .get("/me/favourites")
        .set("Authorization", f.auth(attendee))
        .expect(200)
    ).body.events,
  ).toEqual([]);
  await f.api
    .put(featured)
    .set("Authorization", f.auth(admin))
    .send({ featured: true })
    .expect(404);
  await f.api.delete(path).set("Authorization", f.auth(attendee)).expect(200);
  await f.api.delete(path).set("Authorization", f.auth(attendee)).expect(200);
});

const fakePhotos = () => {
  const assets = new Set();
  return {
    assets,
    upload: jest.fn(async (publicId, { format }) => {
      assets.add(publicId);
      return (
        "https://res.cloudinary.com/test/image/upload/v1/" +
        publicId +
        "." +
        format
      );
    }),
    remove: jest.fn(async (publicId) => {
      assets.delete(publicId);
    }),
  };
};

async function photoFixture(options) {
  const provider = fakePhotos();
  const f = await fixture(db, { imageProvider: provider, ...options });
  const imageBase = "/manage/events/" + f.event.id + "/images";
  const image = await sharp({
    create: { width: 16, height: 12, channels: 3, background: "#334455" },
  })
    .png()
    .toBuffer();
  const upload = (
    slot,
    revision,
    { account = f.owner, bytes = image, type = "image/png" } = {},
  ) =>
    f.api
      .put(imageBase + "/" + slot)
      .query({ revision, alt: "Blue theatre sign" })
      .set("Authorization", f.auth(account))
      .set("Content-Type", type)
      .send(bytes);
  return { ...f, provider, imageBase, image, upload };
}

test("uploads require ownership and actual bounded JPEG, PNG or WebP content", async () => {
  const f = await photoFixture();
  await f
    .upload("cover", 0, { account: await f.user("organizer") })
    .expect(404);
  await f
    .upload("cover", 0, { bytes: Buffer.from("not an image") })
    .expect(415);
  await f
    .upload("cover", 0, { bytes: Buffer.from("<svg/>"), type: "image/svg+xml" })
    .expect(415);
  await f
    .upload("cover", 0, { bytes: Buffer.alloc(5 * 1024 * 1024 + 1) })
    .expect(413);
  const giant = await sharp({
    create: { width: 5000, height: 12, channels: 3, background: "#334455" },
  })
    .png()
    .toBuffer();
  await f.upload("cover", 0, { bytes: giant }).expect(422);
  expect(f.provider.upload).not.toHaveBeenCalled();
  const first = (await f.upload("cover", 0).expect(200)).body.event;
  expect(first.cover.alt).toBe("Blue theatre sign");
  expect(first.cover).not.toHaveProperty("publicId");
  expect(first.imageRevision).toBe(1);
  const jpeg = await sharp(f.image).jpeg().toBuffer();
  const webp = await sharp(f.image).webp().toBuffer();
  await f.upload("gallery", 1, { bytes: jpeg, type: "image/jpeg" }).expect(200);
  await f.upload("gallery", 2, { bytes: webp, type: "image/webp" }).expect(200);
});

test("cover replacement, gallery bounds, reordering and cleanup are event scoped", async () => {
  const f = await photoFixture();
  let event = (await f.upload("cover", 0).expect(200)).body.event;
  const original = event.cover;
  const races = await Promise.all([f.upload("cover", 1), f.upload("cover", 1)]);
  expect(races.map(({ status }) => status).sort()).toEqual([200, 409]);
  event = races.find(({ status }) => status === 200).body.event;
  expect(event.cover.id).not.toBe(original.id);
  for (let i = 0; i < 6; i++) {
    event = (await f.upload("gallery", event.imageRevision).expect(200)).body
      .event;
  }
  await f.upload("gallery", event.imageRevision).expect(409);
  const gallery = event.gallery.map(({ id }) => id).reverse();
  const headers = f.auth(await f.user("admin"));
  await f.api
    .patch(f.imageBase)
    .set("Authorization", headers)
    .send({
      revision: event.imageRevision,
      gallery: [...gallery.slice(1), original.id],
    })
    .expect(400);
  event = (
    await f.api
      .patch(f.imageBase)
      .set("Authorization", headers)
      .send({
        revision: event.imageRevision,
        gallery: gallery.slice(0, 5),
        removeCover: true,
      })
      .expect(200)
  ).body.event;
  expect(event.cover).toBeNull();
  expect(event.gallery.map(({ id }) => id)).toEqual(gallery.slice(0, 5));
  await f.cleanupImages();
  expect(f.provider.assets.size).toBe(5);
});

test("failed uploads and database writes preserve the cover and leave durable cleanup", async () => {
  const f = await photoFixture();
  const event = (await f.upload("cover", 0).expect(200)).body.event;
  f.provider.upload.mockImplementationOnce(async (publicId) => {
    f.provider.assets.add(publicId);
    throw new Error("lost provider reply");
  });
  await f.upload("cover", 1).expect(502);
  const write = jest
    .spyOn(f.models.Event, "updateOne")
    .mockRejectedValueOnce(new Error("write failed"));
  try {
    await f.upload("cover", 1).expect(500);
  } finally {
    write.mockRestore();
  }
  expect((await f.models.Event.findById(f.event.id)).cover.id).toBe(
    event.cover.id,
  );
  f.provider.remove.mockRejectedValueOnce(new Error("timeout"));
  await f.cleanupImages();
  expect(f.provider.assets.size).toBe(3);
  f.clock.advance(25 * 3600 * 1000);
  await f.cleanupImages();
  expect(f.provider.assets.size).toBe(1);
  expect((await f.models.Event.findById(f.event.id)).cover.id).toBe(
    event.cover.id,
  );
});

test("missing provider leaves ordinary public event routes usable", async () => {
  const f = await photoFixture({ imageProvider: undefined });
  await f.upload("cover", 0).expect(503);
  await f.api.get("/events/" + f.event.id).expect(200);
});
test("image changes invalidate a reviewed draft revision without changing booking configuration", async () => {
  const f = await photoFixture({
    event: {
      status: "draft",
      saleStartsAt: new Date("2026-11-23T14:00:00Z"),
      startsAt: new Date("2026-11-25T18:00:00Z"),
    },
    noSeats: true,
  });
  const updated = (await f.upload("cover", 0).expect(200)).body.event;
  expect(updated.revision).toBe(1);
  const publish = "/organizer/events/" + f.event.id + "/publish";
  await f.api
    .post(publish)
    .set("Authorization", f.auth(f.owner))
    .send({ revision: 0 })
    .expect(409);
  const { event } = (
    await f.api
      .post(publish)
      .set("Authorization", f.auth(f.owner))
      .send({ revision: 1 })
      .expect(200)
  ).body;
  expect(event.cover.id).toBe(updated.cover.id);
  expect(await f.models.Seat.countDocuments({ eventId: f.event._id })).toBe(40);
  const metadata = "/organizer/events/" + f.event.id + "/metadata";
  await f.api
    .patch(metadata)
    .set("Authorization", f.auth(f.owner))
    .send({
      venue: "New venue",
      description: "More details",
      category: "sports",
      tierPrices: { standard: 100 },
    })
    .expect(400);
  await f.api
    .patch(metadata)
    .set("Authorization", f.auth(await f.user("organizer")))
    .send({ venue: "New venue", description: "More details" })
    .expect(404);
  const result = (
    await f.api
      .patch(metadata)
      .set("Authorization", f.auth(f.owner))
      .send({
        venue: "New venue",
        description: "More details",
        category: "sports",
      })
      .expect(200)
  ).body.event;
  expect(result.category).toBe("sports");
  expect(result.type).toBe("bus");
  expect(result.tierPrices).toEqual(event.tierPrices);
  expect(result.revision).toBe(event.revision);
});

test("legacy category and real legacy prices work with exclusive UTC end boundaries", async () => {
  const f = await fixture(db, {
    event: {
      title: "Legacy Trains",
      status: "ended",
      startsAt: new Date("2026-11-24T18:30:00Z"),
    },
  });
  const search = {
    q: "Legacy",
    category: "travel",
    minPrice: 19999,
    maxPrice: 19999,
  };
  const found = (
    await f.api
      .get("/events")
      .query({ ...search, from: "2026-11-24T18:30:00Z" })
      .expect(200)
  ).body.events;
  expect(found.map(({ id, category }) => ({ id, category }))).toEqual([
    { id: f.event.id, category: "travel" },
  ]);
  expect(
    (
      await f.api
        .get("/events")
        .query({ ...search, until: "2026-11-24T18:30:00Z" })
        .expect(200)
    ).body.events,
  ).toEqual([]);
  expect(
    (
      await f.api
        .get("/events")
        .query({ ...search, upcoming: "true" })
        .expect(200)
    ).body.events,
  ).toEqual([]);
});

test("Cloudinary adapter signs its scoped upload and treats missing assets as deleted", async () => {
  const id = "queuetix/events/123/456";
  const fetch = jest
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ public_id: id, format: "png", version: 123 }),
    })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ result: "not found" }),
    });
  const provider = cloudinaryProvider(
    { cloudName: "test-space", apiKey: "test-key", apiSecret: "test-secret" },
    fetch,
  );
  expect(
    await provider.upload(id, {
      bytes: Buffer.from("fixture"),
      mime: "image/png",
      format: "png",
    }),
  ).toBe(
    "https://res.cloudinary.com/test-space/image/upload/v123/" + id + ".png",
  );
  const [url, options] = fetch.mock.calls[0];
  expect(url).toBe("https://api.cloudinary.com/v1_1/test-space/image/upload");
  expect(options.body.get("public_id")).toBe(id);
  expect(options.body.get("overwrite")).toBe("false");
  expect(options.body.get("signature")).toBe(
    createHash("sha256")
      .update(
        "overwrite=false&public_id=" +
          id +
          "&timestamp=" +
          options.body.get("timestamp") +
          "test-secret",
      )
      .digest("hex"),
  );
  expect(options.body.has("api_secret")).toBe(false);
  await expect(provider.remove(id)).resolves.toBeUndefined();
  expect(fetch.mock.calls[1][1].body.get("invalidate")).toBe("true");
});

test("captions and gallery replacement preserve asset identity rules, ordering and draft revisions", async () => {
  const f = await photoFixture({ event: { status: "draft" } });
  const cover = (await f.upload("cover", 0).expect(200)).body.event.cover;
  const first = (await f.upload("gallery", 1).expect(200)).body.event
    .gallery[0];
  let event;
  for (let revision = 2; revision < 7; revision++) {
    event = (await f.upload("gallery", revision).expect(200)).body.event;
  }
  const patch = (id, revision, alt, account = f.owner) =>
    f.api
      .patch(f.imageBase)
      .set("Authorization", f.auth(account))
      .send({ revision, caption: { id, alt } });
  await patch(cover.id, 7, "Other organizer", await f.user("organizer")).expect(
    404,
  );
  await patch(cover.id, 7, " ").expect(400);
  const updated = (await patch(cover.id, 7, "Auditorium entrance").expect(200))
    .body.event;
  expect(updated.cover).toEqual({ ...cover, alt: "Auditorium entrance" });
  expect(updated.revision).toBe(event.revision + 1);
  await patch(first.id, 7, "Stale").expect(409);
  await patch(first.id, 8, "House lights").expect(200);
  const replace = (replaceId, revision) =>
    f.api
      .put(f.imageBase + "/gallery")
      .query({ revision, replaceId, alt: "The stage" })
      .set("Authorization", f.auth(f.owner))
      .set("Content-Type", "image/png")
      .send(f.image);
  await replace(cover.id, 9).expect(400);
  await replace(first.id, 8).expect(409);
  const saved = (await replace(first.id, 9).expect(200)).body.event;
  expect(saved.gallery.slice(1)).toEqual(event.gallery.slice(1));
  expect(saved.gallery[0].alt).toBe("The stage");
  expect(saved.gallery[0].id).not.toBe(first.id);
  await f.cleanupImages();
  expect(f.provider.assets.size).toBe(7);
});
