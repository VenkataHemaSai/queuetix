import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import {
  createRedisRuntime,
  redisUnavailable,
} from "../src/lib/redis/runtime.js";
import { createRedisPresence } from "../src/lib/redis/presence.js";
import { createDistributedHub } from "../src/lib/redis/hub.js";

const integration = process.env.QUEUETIX_TEST_REDIS_URL ? test : test.skip;

test("Redis errors expose a stable and safe 503", () => {
  expect(redisUnavailable()).toMatchObject({
    status: 503,
    code: "REDIS_UNAVAILABLE",
  });
});

integration(
  "independent transports share presence, deduplicated notices and rate windows",
  async () => {
    const namespace = "test-" + randomUUID();
    const url = process.env.QUEUETIX_TEST_REDIS_URL;
    if (!/^redis:\/\/127\.0\.0\.1:\d+$/.test(url))
      throw new Error("Use a disposable loopback Redis instance.");
    const a = createRedisRuntime({ url, namespace });
    const b = createRedisRuntime({ url, namespace });
    const presenceA = createRedisPresence(a);
    const presenceB = createRedisPresence(b);
    const hubA = createDistributedHub(a);
    const hubB = createDistributedHub(b);
    const event = "000000000000000000000001";
    const user = "000000000000000000000002";
    const received = [];
    try {
      await Promise.all([a.start(), b.start()]);
      expect(a.snapshot().status).toBe("ready");
      expect(b.snapshot().status).toBe("ready");
      const results = await Promise.all(
        Array.from({ length: 12 }, (_, i) =>
          (i % 2 ? a : b).hit("queue-join", "same-ip", 5, 1000),
        ),
      );
      expect(results.filter(({ allowed }) => allowed)).toHaveLength(5);
      expect(
        Math.min(...results.map(({ remainingMs }) => remainingMs)),
      ).toBeGreaterThan(0);
      const releaseA = await presenceA.connect(event, user);
      const releaseB = await presenceB.connect(event, user);
      await releaseA();
      expect(await presenceA.status(event, user)).toBe("connected");
      await releaseB();
      expect(await presenceB.status(event, user)).toBe("protected");
      await presenceA.touch(event, user);
      expect(await presenceB.status(event, user)).toBe("connected");
      const stopA = hubA.subscribe(event, (notice) =>
        received.push(["a", notice.type]),
      );
      const stopB = hubB.subscribe(event, (notice) =>
        received.push(["b", notice.type]),
      );
      await hubA.publish(event, "queue");
      for (let i = 0; i < 20 && received.length < 2; i++) await delay(25);
      expect(received.sort()).toEqual([
        ["a", "queue"],
        ["b", "queue"],
      ]);
      stopA();
      stopB();
      await delay(1050);
      expect((await b.hit("queue-join", "same-ip", 5, 1000)).allowed).toBe(
        true,
      );
    } finally {
      hubA.close();
      hubB.close();
      a.close();
      b.close();
    }
  },
);
