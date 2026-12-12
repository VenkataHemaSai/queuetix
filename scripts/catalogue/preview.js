import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { withDisposable } from "../proof/database.js";
import { createFakeClock } from "../../server/src/lib/clock.js";
import { createQueueRuntime } from "../../server/src/modules/queue/index.js";
import { runCatalogue } from "./seed.js";

export function preview(photo) {
  return withDisposable(async ({ models, connection }) => {
    const clock = createFakeClock(Date.now());
    const { User, Event, Seat, Ticket, QueueEntry } = models;
    const account = (role) =>
      User.create({
        role,
        name: "Preview " + role,
        email: randomUUID() + "@fixture.invalid",
      });
    const organizer = await account("organizer");
    const admin = await account("admin");
    const uploads = new Set();
    const options = {
      connection,
      models,
      clock,
      photo,
      organizerId: organizer.id,
      adminId: admin.id,
      provider: {
        async upload(id) {
          assert(!uploads.has(id));
          uploads.add(id);
          return "https://storage.invalid/" + id + ".webp";
        },
      },
    };
    const rows = await runCatalogue({ ...options, action: "apply" });
    const runtime = createQueueRuntime({
      ...models,
      connection,
      clock,
      paymentProvider: "mock",
      qrHmacSecret: randomUUID(),
    });
    clock.advance(180000);
    await runtime.checkSchedule();
    await runtime.checkSchedule();
    const open = await Event.countDocuments({ status: "on_sale" });
    assert.equal(open, 12);
    const eventId = rows[0].eventId;
    const seats = await Seat.find({ eventId }).sort("seatIndex").limit(3);
    for (const [i, seat] of seats.entries()) {
      const user = await account("attendee");
      await runtime.queue.join(eventId, user._id);
      await runtime.queue.admit(eventId);
      const hold = await runtime.booking.createHold(
        eventId,
        user._id,
        [seat._id],
        randomUUID(),
      );
      if (i === 2) break;
      const order = await runtime.booking.createOrder(
        eventId,
        user._id,
        hold._id,
        randomUUID(),
      );
      await runtime.booking.confirmPayment({
        orderId: order._id,
        providerRef: "mock:" + order._id,
        outcome: "succeeded",
      });
    }
    await runtime.queue.join(eventId, (await account("attendee"))._id);
    assert.deepEqual(await runtime.booking.verifyEventIntegrity(eventId), []);
    const result = {
      events: rows.length,
      seats: await Seat.countDocuments(),
      photos: uploads.size,
      open,
      scheduled: await Event.countDocuments({ status: "scheduled" }),
      featured: await Event.countDocuments({ featured: true }),
      sold: await Seat.countDocuments({ status: "sold" }),
      held: await Seat.countDocuments({ status: "held" }),
      waiting: await QueueEntry.countDocuments({ status: "waiting" }),
      tickets: await Ticket.countDocuments(),
    };
    assert.equal(result.sold, 2);
    assert.equal(result.tickets, 2);
    assert.equal(result.held, 1);
    assert.equal(result.waiting, 1);
    return result;
  });
}
