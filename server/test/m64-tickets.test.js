import { afterAll, beforeAll, expect, jest, test } from "@jest/globals";
import { verifyTicketPayload } from "../src/modules/booking/signatures.js";
import { env, fixture, newId, testDatabase } from "./m4-fixture.js";

jest.setTimeout(30_000);
let db;
beforeAll(async () => {
  db = await testDatabase("m64_ticket");
});
afterAll(async () => {
  await db?.close();
});

test("ticket detail and order filtering expose the unchanged signed QR only to the owner", async () => {
  const f = await fixture(db, {
    event: { title: "Cinema at Dusk", venue: "Open Air Theatre" },
  });
  const [owner, other, staff] = await Promise.all([
    f.user(),
    f.user(),
    f.user("staff"),
  ]);
  const { order } = await f.begin(owner._id);
  await f.booking.confirmPayment({
    orderId: order.id ?? String(order._id),
    providerRef: "m64-test",
    outcome: "succeeded",
    amount: order.amount,
  });
  const ticket = await f.models.Ticket.findOne({ orderId: order._id }).lean();
  const path = "/tickets/" + ticket._id;
  await f.api.get(path).expect(401);
  await f.api.get(path).set("Authorization", f.auth(other)).expect(404);
  await f.api.get(path).set("Authorization", f.auth(staff)).expect(403);
  await f.api
    .get("/tickets/" + newId())
    .set("Authorization", f.auth(owner))
    .expect(404);
  await f.api
    .get("/tickets/not-an-id")
    .set("Authorization", f.auth(owner))
    .expect(400);
  const response = await f.api
    .get(path)
    .set("Authorization", f.auth(owner))
    .expect(200);
  expect(response.headers["cache-control"]).toBe("no-store");
  const detail = response.body.ticket;
  expect(detail).toMatchObject({
    id: String(ticket._id),
    status: "valid",
    qrPayload: ticket.qrPayload,
    seat: { label: f.seats[0].label, price: 19999 },
    event: { title: "Cinema at Dusk", venue: "Open Air Theatre" },
  });
  expect(detail).not.toHaveProperty("userId");
  expect(verifyTicketPayload(detail.qrPayload, env.qrHmacSecret)).toBe(
    detail.id,
  );
  const list = "/tickets/my?orderId=" + order._id;
  expect(
    (await f.api.get(list).set("Authorization", f.auth(owner)).expect(200)).body
      .tickets,
  ).toEqual([detail]);
  expect(
    (await f.api.get(list).set("Authorization", f.auth(other)).expect(200)).body
      .tickets,
  ).toEqual([]);
});
