import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import Redis from "ioredis";
import { HttpError } from "../http.js";

const rateWindow = `
local count = tonumber(redis.call('GET', KEYS[1])) or 0
if count == 0 then
  if tonumber(ARGV[3]) > 0 then
    local t = redis.call('TIME')
    local now = t[1] * 1000 + math.floor(t[2] / 1000)
    redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', now)
    if redis.call('ZCARD', KEYS[2]) >= tonumber(ARGV[3]) then
      local oldest = redis.call('ZRANGE', KEYS[2], 0, 0, 'WITHSCORES')
      return { tonumber(ARGV[1]) + 1, tonumber(oldest[2]) - now }
    end
    redis.call('ZADD', KEYS[2], now + tonumber(ARGV[2]), KEYS[1])
    redis.call('PEXPIRE', KEYS[2], ARGV[2])
  end
  redis.call('SET', KEYS[1], 1, 'PX', ARGV[2])
  return { 1, tonumber(ARGV[2]) }
end
if count <= tonumber(ARGV[1]) then count = redis.call('INCR', KEYS[1]) end
return { count, redis.call('PTTL', KEYS[1]) }
`;

export const redisUnavailable = () =>
  new HttpError(
    503,
    "REDIS_UNAVAILABLE",
    "Coordination is temporarily unavailable. Try again shortly.",
  );

export function createRedisRuntime({ url, namespace, report = () => {} }) {
  const options = {
    lazyConnect: true,
    enableOfflineQueue: false,
    autoResubscribe: false,
    autoResendUnfulfilledCommands: false,
    maxRetriesPerRequest: 0,
    connectTimeout: 1500,
    commandTimeout: 500,
    retryStrategy: (attempt) =>
      Math.min(5000, 200 * 2 ** Math.min(attempt - 1, 5)),
  };
  const command = new Redis(url, options);
  const subscriber = new Redis(url, options);
  const bus = new EventEmitter();
  const key = (suffix) => "qt:" + namespace + ":v1:" + suffix;
  const channel = key("notifications");
  let subscribed = false;
  let connected = false;
  let readySince = 0;
  let closed = false;
  let healthTimer;

  function update() {
    const ready =
      !closed &&
      subscribed &&
      command.status === "ready" &&
      subscriber.status === "ready";
    if (ready === connected) return;
    connected = ready;
    if (ready) readySince = Date.now();
    report(ready ? "ready" : "unavailable");
    bus.emit(ready ? "available" : "unavailable");
  }
  for (const socket of [command, subscriber]) {
    // Redis client errors can include connection details. Emit only status transitions.
    socket.on("error", () => {});
    socket.on("close", () => {
      if (socket === subscriber) subscribed = false;
      update();
    });
  }
  command.on("ready", update);
  subscriber.on("ready", async () => {
    try {
      await subscriber.subscribe(channel);
      if (subscriber.status === "ready") subscribed = true;
      update();
    } catch {
      if (!closed && subscriber.status === "ready") subscriber.disconnect(true);
    }
  });
  subscriber.on("message", (name, value) => {
    if (connected && name === channel) bus.emit("notice", value);
  });

  function start() {
    if (closed || healthTimer)
      throw new Error("Redis runtime already started or closed.");
    healthTimer = setInterval(() => {
      for (const socket of [command, subscriber]) {
        if (socket.status !== "ready") continue;
        void socket.ping().catch(() => {
          if (!closed && socket.status === "ready") socket.disconnect(true);
        });
      }
    }, 10_000).unref();
    report("unavailable");
    return new Promise((resolve) => {
      function started() {
        clearTimeout(timer);
        bus.off("available", started);
        resolve();
      }
      const timer = setTimeout(started, 1800);
      bus.once("available", started);
      void command.connect().catch(() => {});
      void subscriber.connect().catch(() => {});
    });
  }

  async function run(work) {
    if (!connected) throw redisUnavailable();
    try {
      return await work(command);
    } catch {
      throw redisUnavailable();
    }
  }

  function close() {
    closed = true;
    clearInterval(healthTimer);
    update();
    command.disconnect();
    subscriber.disconnect();
    bus.removeAllListeners();
  }

  const bucket = (name, actor) =>
    key(
      "rate:" +
        name +
        ":" +
        createHash("sha256").update(String(actor)).digest("hex"),
    );
  async function hit(name, actor, limit, windowMs, maxKeys = 0) {
    const [count, remainingMs] = await run((client) =>
      client.eval(
        rateWindow,
        2,
        bucket(name, actor),
        key("rate:" + name + ":active"),
        limit,
        windowMs,
        maxKeys,
      ),
    );
    return { count, allowed: count <= limit, remainingMs };
  }
  return {
    key,
    bus,
    start,
    close,
    run,
    hit,
    bucket,
    readySince: () => readySince,
    snapshot: () => ({ status: connected ? "ready" : "unavailable" }),
    publish: (value) => run((client) => client.publish(channel, value)),
  };
}
