import { fork } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { Queue } from "bullmq";
import Redis from "ioredis";
import jwt from "jsonwebtoken";
import { layoutSeats } from "../../shared/seat-layout.js";
import { env, fixture, testDatabase } from "./m4-fixture.js";

const integration = process.env.QUEUETIX_TEST_REDIS_URL ? test : test.skip;
const cwd = fileURLToPath(new URL(".", import.meta.url));
async function port() {
  const socket = createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  return port;
}

async function until(action, label, timeout = 16_000) {
  const end = Date.now() + timeout;
  do {
    const value = await action();
    if (value) return value;
    await delay(100);
  } while (Date.now() < end);
  throw new Error(label + " did not complete.");
}

async function stream(url, authorization, expected, action) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 16_000);
  try {
    const response = await fetch(url, {
      headers: { authorization },
      signal: controller.signal,
    });
    expect(response.status).toBe(200);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let pending = "";
    await action();
    for (;;) {
      const boundary = pending.indexOf("\n\n");
      if (boundary === -1) {
        const { value, done } = await reader.read();
        if (done) throw new Error("SSE ended before " + expected);
        pending += decoder.decode(value, { stream: true });
        continue;
      }
      const frame = pending.slice(0, boundary);
      pending = pending.slice(boundary + 2);
      if (frame.startsWith("event: " + expected + "\n")) {
        return JSON.parse(frame.split("\ndata: ")[1]);
      }
    }
  } finally {
    clearTimeout(timeout);
    controller.abort();
  }
}

integration(
  "independent API and BullMQ processes share booking state and recover durable work",
  async () => {
    const redisUrl = process.env.QUEUETIX_TEST_REDIS_URL;
    if (!/^redis:\/\/127\.0\.0\.1:\d+$/.test(redisUrl))
      throw new Error("Use a disposable loopback Redis instance.");
    const db = await testDatabase("tickets_worker_process_test");
    const mongo = db.connection.getClient().s.url;
    const namespace = "test-" + randomUUID();
    const redis = new Redis(redisUrl, { maxRetriesPerRequest: 1 });
    const queue = new Queue("maintenance", {
      connection: redis,
      prefix: "qt:" + namespace + ":jobs:v1",
    });
    const processes = new Set();
    const records = [];
    const auth = (account) =>
      "Bearer " +
      jwt.sign({}, env.jwtSecret, {
        issuer: "QueueTix",
        audience: "queuetix-api",
        subject: String(account._id),
        expiresIn: "10m",
      });
    const call = async (root, path, account, method = "GET", body) => {
      const response = await fetch(root + path, {
        method,
        headers: {
          authorization: auth(account),
          ...(body && { "Content-Type": "application/json" }),
        },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(5000),
      });
      return { status: response.status, body: await response.json() };
    };
    async function start(api, maintenance, retryAsset, expectedReady = true) {
      const number = await port();
      const child = fork(
        "background-process.fixture.js",
        api ? ["--api"] : [],
        {
          cwd,
          execArgv: [],
          silent: true,
          windowsHide: true,
          env: {
            Path: process.env.Path,
            SystemRoot: process.env.SystemRoot,
            NODE_ENV: "test",
            PORT: String(number),
            WORKER_PORT: String(number),
            CLIENT_ORIGIN: "http://localhost:5173",
            MONGODB_URI: mongo,
            JWT_SECRET: env.jwtSecret,
            QR_HMAC_SECRET: env.qrHmacSecret,
            PAYMENT_WEBHOOK_SECRET: env.paymentWebhookSecret,
            REDIS_URL: redisUrl,
            REDIS_NAMESPACE: namespace,
            QUEUE_MAINTENANCE: String(maintenance),
            BACKGROUND_JOBS: "bullmq",
            PAYMENT_PROVIDER: "razorpay",
            RAZORPAY_KEY_ID: "rzp_test_workerfixture",
            RAZORPAY_KEY_SECRET: "fixture-provider-key-unused",
            RAZORPAY_WEBHOOK_SECRET: "fixture-webhook-secret-unused",
            ...(retryAsset && { TEST_RETRY_ASSET: retryAsset }),
          },
        },
      );
      processes.add(child);
      child.on("message", (record) => records.push(record));
      child.stdout.resume();
      child.stderr.resume();
      const base = "http://" + (api ? "localhost:" : "127.0.0.1:") + number;
      await until(
        async () => {
          if (child.exitCode !== null)
            throw new Error("Fixture process exited during startup.");
          const response = await fetch(base + "/health/ready").catch(
            () => null,
          );
          return response?.status === (expectedReady ? 200 : 503);
        },
        "Fixture process readiness",
        25_000,
      );
      return { child, base };
    }
    async function stop({ child }) {
      if (child.exitCode !== null || child.signalCode !== null) return;
      const done = once(child, "exit");
      if (child.connected) child.send("stop");
      const deadline = setTimeout(() => child.kill(), 10_000).unref();
      const [code] = await done;
      clearTimeout(deadline);
      processes.delete(child);
      expect(code).toBe(0);
    }
    try {
      const now = Date.now();
      const f = await fixture(db, {
        noSeats: true,
        event: {
          totalSeats: 40,
          saleStartsAt: new Date(now - 60_000),
          startsAt: new Date(now + 3_600_000),
          lobbyOpensAt: new Date(now - 660_000),
        },
      });
      const eventId = String(f.event._id);
      const path = "/events/" + eventId;
      const seats = await db.models.Seat.insertMany(
        layoutSeats(f.event.layout).map((seat) => ({ ...seat, eventId })),
      );
      const users = [await f.user(), await f.user()];
      const a = await start(true, true);
      const b = await start(true, false);
      const duplicate = await start(true, true, undefined, false);
      await stop(duplicate);
      const admission = await stream(
        b.base + "/stream/queue/" + eventId,
        auth(users[0]),
        "admitted",
        async () => {
          const joins = await Promise.all([
            call(a.base, path + "/queue/join", users[0], "POST"),
            call(b.base, path + "/queue/join", users[1], "POST"),
          ]);
          expect(joins.map(({ status }) => status)).toEqual([200, 200]);
          expect(joins.map(({ body }) => body.entry.number).sort()).toEqual([
            1, 2,
          ]);
        },
      );
      expect(admission.entry.status).toBe("admitted");
      await until(
        async () =>
          (await call(a.base, path + "/queue/me", users[1])).body.entry
            ?.status === "admitted",
        "Second admission",
      );
      for (let i = 0; i < 3; i++)
        expect(
          (
            await call(
              (i % 2 ? a : b).base,
              path + "/queue/join",
              users[0],
              "POST",
            )
          ).status,
        ).toBe(200);
      expect(
        (await call(a.base, path + "/queue/join", users[1], "POST")).status,
      ).toBe(429);
      const claims = await Promise.all(
        users.map((user, i) =>
          call((i ? b : a).base, path + "/holds", user, "POST", {
            seatIds: [String(seats[0]._id)],
            idempotencyKey: "fixture-claim-" + i,
          }),
        ),
      );
      expect(claims.map(({ status }) => status).sort()).toEqual([200, 409]);
      const winner = claims.findIndex(({ status }) => status === 200);
      const owner = users[winner];
      const order = await call(a.base, "/orders", owner, "POST", {
        eventId,
        holdId: claims[winner].body.hold.id,
        idempotencyKey: "fixture-order",
      });
      expect(order.status).toBe(200);
      const orderId = order.body.order.id;
      await db.models.GatewayOrder.create({
        _id: orderId,
        receipt: "fixture-receipt",
        gatewayOrderId: "order_workerfixture",
        amount: 19999,
        currency: "INR",
        submittedAt: new Date(),
        nextCheckAt: new Date(),
      });
      const makeAsset = (state) =>
        db.models.ImageAsset.create({
          eventId,
          publicId: "queuetix/events/" + eventId + "/" + randomUUID(),
          state,
          retryAt: new Date(),
        });
      const active = await makeAsset("active");
      const retry = await makeAsset("retired");
      let worker;
      await stream(
        b.base + "/stream/seats/" + eventId,
        auth(owner),
        "order:confirmed",
        async () => {
          worker = await start(false, false, retry.publicId);
        },
      );
      await until(
        async () => !(await db.models.ImageAsset.exists({ _id: retry._id })),
        "Image cleanup retry",
      );
      expect(
        records.filter(({ removed }) => removed === retry.publicId),
      ).toHaveLength(2);
      expect(records).toContainEqual(
        expect.objectContaining({
          event: "failed",
          name: "image-cleanup",
          code: "IMAGE_CLEANUP_RETRY",
        }),
      );
      expect(
        await db.models.ImageAsset.exists({ _id: active._id }),
      ).toBeTruthy();
      expect(records.some(({ removed }) => removed === active.publicId)).toBe(
        false,
      );
      expect(
        (await call(b.base, "/orders/" + orderId, owner)).body.order.status,
      ).toBe("paid");
      expect(await db.models.Ticket.countDocuments({ orderId })).toBe(1);
      await stop(worker);
      await queue.removeJobScheduler("image-cleanup");
      await queue.removeJobScheduler("order-reconciliation");
      const pending = await makeAsset("retired");
      await db.models.GatewayOrder.updateOne(
        { _id: orderId },
        { $set: { nextCheckAt: new Date() } },
      );
      const queued = await queue.add(
        "order-reconciliation",
        {},
        { jobId: "fixture-downtime" },
      );
      expect(await queued.getState()).toBe("waiting");
      const replacement = await start(false, false);
      await until(
        async () => (await queued.getState()) === "completed",
        "Job carried over after restart",
      );
      await until(
        async () => !(await db.models.ImageAsset.exists({ _id: pending._id })),
        "Recovered image cleanup",
      );
      await until(
        () =>
          records.filter(({ fetchedPayment }) => fetchedPayment).length >= 2,
        "Repeated provider lookup",
      );
      await until(
        async () =>
          !(await db.models.GatewayOrder.exists({
            _id: orderId,
            nextCheckAt: { $exists: true },
          })),
        "Repeated settlement",
      );
      const dup1 = await queue.add(
        "image-cleanup",
        {},
        { jobId: "fixture-duplicate" },
      );
      const dup2 = await queue.add(
        "image-cleanup",
        {},
        { jobId: "fixture-duplicate" },
      );
      expect(dup1.id).toBe(dup2.id);
      await until(
        async () => (await dup1.getState()) === "completed",
        "Duplicate fixture dispatch",
      );
      await until(
        () =>
          records.some(
            ({ jobId, event }) => jobId === dup1.id && event === "completed",
          ),
        "Duplicate dispatch report",
      );
      expect(
        records.filter(
          ({ jobId, event }) => jobId === dup1.id && event === "completed",
        ),
      ).toHaveLength(1);
      expect(
        records.filter(({ removed }) => removed === pending.publicId),
      ).toHaveLength(1);
      expect(
        records.some(({ unexpectedGatewayCall }) => unexpectedGatewayCall),
      ).toBe(false);
      expect(await db.models.Ticket.countDocuments({ orderId })).toBe(1);
      expect(await db.models.Payment.countDocuments({ orderId })).toBe(1);
      expect(
        await db.models.Seat.countDocuments({ eventId, status: "sold" }),
      ).toBe(1);
      await stop(replacement);
      await stop(a);
      const newOwner = await start(true, true);
      expect(
        (await call(b.base, "/orders/" + orderId, owner)).body.order.status,
      ).toBe("paid");
      await stop(newOwner);
      await stop(b);
    } finally {
      for (const child of processes) {
        if (child.exitCode !== null || child.signalCode !== null) continue;
        try {
          await stop({ child });
        } catch {
          child.kill();
        }
      }
      await queue.close();
      redis.disconnect();
      await db.close();
    }
  },
  120_000,
);
