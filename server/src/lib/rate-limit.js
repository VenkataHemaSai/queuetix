import { ipKeyGenerator } from "express-rate-limit";
import { HttpError } from "./http.js";

export const clientIpKey = (request) =>
  ipKeyGenerator(request.ip ?? request.socket.remoteAddress ?? "::");

export function requestLimit(
  clock,
  { limit, key, message, windowMs = 60_000, maxKeys = 10_000, redis, name },
) {
  if (redis)
    return async (request, response, next) => {
      const result = await redis.hit(
        name,
        key(request),
        limit,
        windowMs,
        maxKeys,
      );
      if (!result.allowed)
        return reject(response, next, result.remainingMs, message);
      next();
    };
  const windows = new Map();
  return (request, response, next) => {
    const now = +clock.now();
    for (const [id, window] of windows) {
      if (window.endsAt > now) break;
      windows.delete(id);
    }
    const id = key(request);
    let record = windows.get(id);
    if (!record || record.endsAt <= now) {
      if (record) windows.delete(id);
      if (windows.size >= maxKeys) {
        const oldest = windows.values().next().value;
        return reject(response, next, oldest.endsAt - now, message);
      }
      record = { endsAt: now + windowMs, count: 0 };
      windows.set(id, record);
    }
    if (record.count >= limit)
      return reject(response, next, record.endsAt - now, message);
    record.count += 1;
    next();
  };
}

export function redisSignInStore(redis, name, limit) {
  let windowMs;
  return {
    localKeys: false,
    prefix: redis.key("rate:" + name + ":"),
    init(options) {
      windowMs = options.windowMs;
    },
    async increment(actor) {
      const result = await redis.hit(name, actor, limit, windowMs);
      return {
        totalHits: result.count,
        resetTime: new Date(Date.now() + result.remainingMs),
      };
    },
    async decrement(actor) {
      await redis.run((client) =>
        client.eval(
          "if tonumber(redis.call('GET', KEYS[1]) or '0') > 1 then return redis.call('DECR', KEYS[1]) end; return 0",
          1,
          redis.bucket(name, actor),
        ),
      );
    },
    async resetKey(actor) {
      await redis.run((client) => client.del(redis.bucket(name, actor)));
    },
  };
}

function reject(response, next, milliseconds, message) {
  response.set(
    "Retry-After",
    String(Math.max(1, Math.ceil(milliseconds / 1000))),
  );
  next(new HttpError(429, "RATE_LIMITED", message));
}
