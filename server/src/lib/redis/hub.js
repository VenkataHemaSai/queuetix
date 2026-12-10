import { randomUUID } from "node:crypto";
import { createQueueHub } from "../../modules/queue/hub.js";

const eventIdPattern = /^[a-f0-9]{24}$/;
const kinds = new Set([
  "queue",
  "seat:held",
  "seat:released",
  "seat:sold",
  "pass:expired",
  "sold_out",
]);

export function createDistributedHub(redis) {
  const local = createQueueHub();
  const sender = randomUUID();
  const listeners = new Map();
  function subscribe(eventId, listener) {
    const id = String(eventId).toLowerCase();
    const unsubscribe = local.subscribe(id, listener);
    listeners.set(id, (listeners.get(id) ?? 0) + 1);
    if (redis.snapshot().status !== "ready")
      queueMicrotask(() => {
        if (redis.snapshot().status !== "ready")
          listener({ type: "transport:lost" });
      });
    return () => {
      unsubscribe();
      const count = listeners.get(id);
      if (count > 1) listeners.set(id, count - 1);
      else listeners.delete(id);
    };
  }
  function notify(type) {
    for (const eventId of listeners.keys()) local.publish(eventId, type);
  }
  function receive(raw) {
    if (raw.length > 32_768) return;
    try {
      const { origin, eventId, type, details } = JSON.parse(raw);
      if (origin !== sender && eventIdPattern.test(eventId) && kinds.has(type))
        local.publish(eventId, type, details);
    } catch {
      // Ignore invalid messages from other Redis clients.
    }
  }
  const lost = () => notify("transport:lost");
  redis.bus.on("notice", receive);
  redis.bus.on("unavailable", lost);
  const resync = setInterval(() => notify("transport:resync"), 60_000).unref();
  return {
    subscribe,
    async publish(eventId, type, details = {}) {
      eventId = String(eventId).toLowerCase();
      local.publish(eventId, type, details);
      try {
        await redis.publish(
          JSON.stringify({
            origin: sender,
            eventId,
            type,
            details,
          }),
        );
      } catch {
        lost();
      }
    },
    close() {
      clearInterval(resync);
      redis.bus.off("notice", receive);
      redis.bus.off("unavailable", lost);
      lost();
    },
  };
}
