import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createQueueRuntime } from "../src/modules/queue/index.js";
import { createLayoutCache } from "../src/lib/redis/cache.js";
import { claimMaintenance } from "../src/lib/redis/maintenance.js";
import { createRedisPresence } from "../src/lib/redis/presence.js";
import { createRedisRuntime } from "../src/lib/redis/runtime.js";
import { createDistributedHub } from "../src/lib/redis/hub.js";
import { env, fixture, testDatabase } from "./m4-fixture.js";

const integration = process.env.QUEUETIX_TEST_REDIS_URL ? test : test.skip;
const namespace = () => "test-" + randomUUID();

test("startup outage keeps liveness and public cache fallback available while Redis coordination fails closed", async () => {
  const socket = createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  const redis = createRedisRuntime({
    url: "redis://127.0.0.1:" + port,
    namespace: namespace(),
  });
  try {
    await redis.start();
    const app = request(createApp({ clientOrigins: [], redis }));
    await app.get("/health").expect(200);
    await app.get("/health/redis").expect(503, { status: "unavailable" });
    await expect(
      redis.hit("queue-join", "same-ip", 5, 1000),
    ).rejects.toMatchObject({ code: "REDIS_UNAVAILABLE" });
    const cache = createLayoutCache(redis);
    const layout = {
      type: "bus",
      sections: [],
      tierPrices: { standard: 1000 },
    };
    expect(await cache.read("event", async () => layout)).toEqual(layout);
    expect(cache.snapshot()).toMatchObject({ errors: 2, loads: 1, hits: 0 });
  } finally {
    redis.close();
  }
});

async function openStream(url, authorization) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  const close = () => {
    clearTimeout(timeout);
    controller.abort();
  };
  try {
    const response = await fetch(url, {
      headers: { Authorization: authorization },
      signal: controller.signal,
    });
    expect(response.status).toBe(200);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let pending = "";
    return {
      async next(type) {
        for (;;) {
          const boundary = pending.indexOf("\n\n");
          if (boundary < 0) {
            const { value, done } = await reader.read();
            if (done) throw new Error("SSE ended before " + type);
            pending += decoder.decode(value, { stream: true });
            continue;
          }
          const frame = pending.slice(0, boundary);
          pending = pending.slice(boundary + 2);
          if (frame.startsWith("event: " + type + "\n"))
            return JSON.parse(frame.split("\ndata: ")[1]);
        }
      },
      close,
    };
  } catch (error) {
    close();
    throw error;
  }
}

integration(
  "two Express instances share rate limits, queue admission and SSE while public detail stays authoritative",
  async () => {
    const url = process.env.QUEUETIX_TEST_REDIS_URL;
    if (!/^redis:\/\/127\.0\.0\.1:\d+$/.test(url))
      throw new Error("Use a disposable loopback Redis instance.");
    const config = { url, namespace: namespace() };
    const db = await testDatabase("tickets_distributed_test");
    const f = await fixture(db);
    const a = createRedisRuntime(config);
    const b = createRedisRuntime(config);
    const transports = [a, b].map((redis) => {
      const hub = createDistributedHub(redis);
      const presence = createRedisPresence(redis);
      const layoutCache = createLayoutCache(redis);
      const runtime = createQueueRuntime({
        ...db.models,
        connection: db.connection,
        ...env,
        clock: f.clock,
        hub,
        presence,
      });
      const app = createApp({
        clock: f.clock,
        clientOrigins: [],
        redis,
        layoutCache,
        features: { ...db, ...runtime, env, redis, layoutCache },
      });
      return {
        redis,
        hub,
        presence,
        layoutCache,
        runtime,
        app,
        http: request(app),
      };
    });
    const [left, right] = transports;
    const eventId = String(f.event._id);
    const attendee = await f.user();
    const auth = f.auth(attendee);
    let server;
    let stream;
    let seatStream;
    try {
      await Promise.all([a.start(), b.start()]);
      const release = await claimMaintenance(db.connection);
      await expect(claimMaintenance(db.connection)).rejects.toMatchObject({
        code: "QUEUE_MAINTENANCE_OWNED",
      });
      await release();
      const releaseAgain = await claimMaintenance(db.connection);
      await release();
      await expect(claimMaintenance(db.connection)).rejects.toMatchObject({
        code: "QUEUE_MAINTENANCE_OWNED",
      });
      await releaseAgain();

      const eventPath = "/events/" + eventId;
      const initial = (await left.http.get(eventPath).expect(200)).body;
      expect(
        (await right.http.get(eventPath).expect(200)).body.event.layout,
      ).toEqual(initial.event.layout);
      expect(left.layoutCache.snapshot()).toMatchObject({
        misses: 1,
        loads: 1,
      });
      expect(right.layoutCache.snapshot()).toMatchObject({ hits: 1, loads: 0 });
      const ttl = await a.run((client) =>
        client.ttl(a.key("layout:" + eventId + ":0")),
      );
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(300);
      await db.models.Event.updateOne(
        { _id: eventId },
        { $set: { title: "Updated title", status: "draft" } },
      );
      await right.http.get(eventPath).expect(404);
      await db.models.Event.updateOne(
        { _id: eventId },
        {
          $set: {
            status: "on_sale",
            revision: 1,
            "layout.tierPrices.standard": 25000,
          },
        },
      );
      const updated = (await right.http.get(eventPath).expect(200)).body.event;
      expect(updated.title).toBe("Updated title");
      expect(updated.tierPrices.standard).toBe(25000);
      expect(right.layoutCache.snapshot()).toMatchObject({
        hits: 1,
        misses: 1,
        loads: 1,
      });

      const streamPath = "/stream/queue/" + eventId;
      await right.http.get(streamPath).expect(401);
      await right.http
        .get("/stream/seats/" + eventId)
        .set("Authorization", auth)
        .expect(403);
      server = right.app.listen(0, "127.0.0.1");
      await once(server, "listening");
      const streamUrl =
        "http://127.0.0.1:" + server.address().port + streamPath;
      stream = await openStream(streamUrl, auth);
      expect((await stream.next("queue")).entry).toBeNull();
      const joinPath = eventPath + "/queue/join";
      expect(
        (await left.http.post(joinPath).set("Authorization", auth).expect(200))
          .body.entry.number,
      ).toBe(1);
      expect((await stream.next("queue")).entry.number).toBe(1);
      expect(await left.presence.status(eventId, attendee._id)).toBe(
        "connected",
      );
      await left.runtime.queue.admit(eventId);
      expect((await stream.next("admitted")).entry.status).toBe("admitted");
      seatStream = await openStream(
        "http://127.0.0.1:" +
          server.address().port +
          "/stream/seats/" +
          eventId,
        auth,
      );
      expect((await seatStream.next("snapshot")).seats).toHaveLength(4);
      const heldSeat = String(f.seats[0]._id);
      const holdPath = eventPath + "/holds";
      await left.http
        .post(holdPath)
        .set("Authorization", auth)
        .send({ seatIds: [heldSeat], idempotencyKey: "distributed-test-hold" })
        .expect(200);
      expect(
        (await seatStream.next("seat:held")).seats.find(
          ({ id }) => id === heldSeat,
        ),
      ).toMatchObject({ status: "held", mine: true });
      for (let index = 0; index < 4; index++) {
        const instance = index % 2 ? left : right;
        await instance.http
          .post(joinPath)
          .set("Authorization", auth)
          .expect(200);
      }
      await right.http
        .post(joinPath)
        .set("Authorization", auth)
        .set("X-Forwarded-For", "198.51.100.122")
        .expect(429)
        .expect("Retry-After", /\d+/);
      for (let index = 0; index < 19; index++) {
        const instance = index % 2 ? left : right;
        await instance.http
          .post(holdPath)
          .set("Authorization", auth)
          .send({})
          .expect(400);
      }
      await right.http
        .post(holdPath)
        .set("Authorization", auth)
        .send({})
        .expect(429);
      for (let index = 0; index < 5; index++) {
        const instance = index % 2 ? left : right;
        await instance.http.post("/auth/demo").send({}).expect(200);
      }
      await right.http
        .post("/auth/demo")
        .send({})
        .expect(429)
        .expect("RateLimit", /.+/);

      stream.close();
      seatStream.close();
      right.hub.close();
      b.close();
      const replacement = createRedisRuntime(config);
      try {
        await replacement.start();
        expect(
          await createRedisPresence(replacement).status(eventId, attendee._id),
        ).toMatch(/connected|protected/);
        expect(
          (
            await left.http
              .get(eventPath + "/queue/me")
              .set("Authorization", auth)
              .expect(200)
          ).body.entry.status,
        ).toBe("admitted");
      } finally {
        replacement.close();
      }
      await right.http
        .get("/health/ready")
        .expect(503, { ok: false, code: "REDIS_UNAVAILABLE" });
      await right.http.get(eventPath).expect(200);
      await right.http.post(joinPath).set("Authorization", auth).expect(503);
    } finally {
      stream?.close();
      seatStream?.close();
      server?.closeAllConnections();
      if (server) await new Promise((resolve) => server.close(resolve));
      for (const { hub, redis } of transports) {
        hub.close();
        redis.close();
      }
      await db.close();
    }
  },
);
