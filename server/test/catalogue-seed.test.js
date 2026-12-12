import { withDisposable } from "../../scripts/proof/database.js";
import { catalogue } from "../../scripts/catalogue/events.js";
import { runCatalogue } from "../../scripts/catalogue/seed.js";
import { createFakeClock } from "../src/lib/clock.js";
import { createEventImages } from "../src/modules/events/images.js";
import { readFile } from "node:fs/promises";

test("portfolio seeding resumes, validates stock, and only retires unused fixture assets", async () => {
  await withDisposable(async ({ connection, models }) => {
    const clock = createFakeClock("2027-02-10T10:00:00Z");
    const { User, Event, Seat, Favourite, ImageAsset } = models;
    const [organizer, admin] = await User.create(
      ["organizer", "admin"].map((role) => ({
        role,
        name: role,
        email: role + "@fixture.invalid",
      })),
    );
    const bytes = await readFile(
      new URL(
        "../../client/public/images/categories/music.webp",
        import.meta.url,
      ),
    );
    const assets = new Set();
    let failOnce = true;
    const provider = {
      async upload(id) {
        assets.add(id);
        if (failOnce) {
          failOnce = false;
          throw Error("lost upload reply");
        }
        return (
          "https://res.cloudinary.com/fixture/image/upload/v1/" + id + ".webp"
        );
      },
      async remove(id) {
        assets.delete(id);
      },
    };
    const run = (action, overrides = {}) =>
      runCatalogue({
        action,
        connection,
        models,
        clock,
        provider,
        photo: async () => bytes,
        organizerId: organizer.id,
        adminId: admin.id,
        ...overrides,
      });
    await expect(run("apply", { adminId: organizer.id })).rejects.toThrow();
    expect(await Event.countDocuments()).toBe(0);
    await expect(run("apply")).rejects.toMatchObject({
      code: "IMAGE_PROVIDER_ERROR",
    });
    const draft = await Event.findOne().lean();
    expect(draft.status).toBe("draft");
    const unrelated = await Event.create({
      ...draft,
      _id: undefined,
      title: "Unrelated demo",
      status: "on_sale",
      totalSeats: 120,
    });
    const untouched = await Event.findById(unrelated.id).lean();
    clock.advance(600000);
    const manualDate = new Date(+draft.startsAt + 86400000);
    await Event.updateOne(
      { _id: draft._id },
      { $set: { startsAt: manualDate } },
    );
    await expect(run("apply")).rejects.toThrow("Review modified demo");
    expect((await Event.findById(draft._id)).startsAt).toEqual(manualDate);
    await Event.updateOne(
      { _id: draft._id },
      { $set: { startsAt: draft.startsAt } },
    );
    await run("apply");
    const seeded = await Event.find({ _id: { $ne: unrelated.id } }).lean();
    expect(seeded).toHaveLength(24);
    expect(seeded.filter((event) => event.featured)).toHaveLength(4);
    expect(
      seeded.every(
        (event) => event.isDemo && event.cover && event.status === "scheduled",
      ),
    ).toBe(true);
    expect(assets.size).toBe(
      1 + catalogue.flatMap((event) => event.photos).length,
    );
    const size = assets.size;
    await run("apply");
    expect(assets.size).toBe(size);
    expect(await Event.countDocuments()).toBe(25);
    const [saved, edited, broken] = seeded;
    await Favourite.create({ eventId: saved._id, userId: admin._id });
    await Event.updateOne(
      { _id: edited._id },
      { $set: { venue: "Owner amendment" } },
    );
    await Seat.deleteOne({ eventId: broken._id });
    await expect(run("apply")).rejects.toThrow();
    await run("cleanup");
    await run("cleanup");
    expect(await Event.countDocuments()).toBe(4);
    expect(await Event.findById(unrelated.id).lean()).toEqual(untouched);
    expect(await Seat.countDocuments({ eventId: unrelated.id })).toBe(0);
    const images = createEventImages({
      ...models,
      connection,
      clock,
      provider,
    });
    clock.advance(86400001);
    for (let i = 0; i < 10; i++) await images.cleanup();
    expect(await ImageAsset.countDocuments({ state: { $ne: "active" } })).toBe(
      0,
    );
    expect(assets.size).toBe(
      await ImageAsset.countDocuments({ state: "active" }),
    );
    expect(await ImageAsset.distinct("eventId")).toHaveLength(3);
    expect(await Event.exists({ _id: saved._id })).toBeTruthy();
    expect(await Event.exists({ _id: edited._id })).toBeTruthy();
    expect(await Event.exists({ _id: broken._id })).toBeTruthy();
  });
}, 90000);
