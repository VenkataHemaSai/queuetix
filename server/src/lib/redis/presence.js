import { randomUUID } from "node:crypto";
import { redisUnavailable } from "./runtime.js";

const ttl = 180_000;
const streamLease = 35_000;
const grace = 45_000;
const activity = `
local time = redis.call('TIME')
local now = time[1] * 1000 + math.floor(time[2] / 1000)
local action, member, token = ARGV[1], ARGV[2], ARGV[3]
redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', now)
if action == 'status' then
  local seen = tonumber(redis.call('HGET', KEYS[1], 'seen'))
  if not seen or now - seen > 45000 then return 'timed_out' end
  if now - seen <= 30000 and redis.call('HGET', KEYS[1], 'disconnected') ~= '1' then
    return 'connected'
  end
  return 'protected'
end
if action == 'close' then
  if redis.call('ZREM', KEYS[2], token) == 1 and redis.call('ZCARD', KEYS[2]) == 0
      and redis.call('EXISTS', KEYS[1]) == 1 then
    redis.call('HSET', KEYS[1], 'disconnected', 1)
  end
  return 1
end
if action == 'renew' and not redis.call('ZSCORE', KEYS[2], token) then return 0 end
if action == 'refresh' and redis.call('EXISTS', KEYS[1]) == 0 then return 0 end
if action == 'connect' or action == 'renew' then
  redis.call('ZADD', KEYS[2], now + tonumber(ARGV[5]), token)
  redis.call('PEXPIRE', KEYS[2], ARGV[5])
  if action == 'renew' then return 1 end
end
redis.call('HSET', KEYS[1], 'seen', now, 'disconnected', 0)
redis.call('PEXPIRE', KEYS[1], ARGV[4])
redis.call('ZADD', KEYS[3], now + 45001, member)
redis.call('PEXPIRE', KEYS[3], ARGV[4])
return 1
`;

const dueUsers = `
local t = redis.call('TIME')
local now = t[1] * 1000 + math.floor(t[2] / 1000)
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - 180000)
return redis.call('ZRANGEBYSCORE', KEYS[1], '-inf', now, 'WITHSCORES', 'LIMIT', 0, 256)
`;
const acknowledge = `
for i = 1, #ARGV, 2 do
  if tonumber(redis.call('ZSCORE', KEYS[1], ARGV[i])) == tonumber(ARGV[i+1]) then
    redis.call('ZREM', KEYS[1], ARGV[i])
  end
end
return 1
`;

export function createRedisPresence(redis) {
  const due = redis.key("presence:due");
  const member = (eventId, userId) =>
    String(eventId).toLowerCase() + ":" + String(userId).toLowerCase();
  const op = (client, operation, id, token = "") =>
    client.eval(
      activity,
      3,
      redis.key("presence:" + id),
      redis.key("streams:" + id),
      due,
      operation,
      id,
      token,
      ttl,
      streamLease,
    );
  const warming = () => Date.now() - redis.readySince() < grace;
  const protectMissing = (status) =>
    status === "timed_out" && warming() ? "protected" : status;
  async function statuses(eventId, users) {
    if (!users.length) return [];
    const results = await redis.run((client) => {
      const batch = client.pipeline();
      for (const user of users) op(batch, "status", member(eventId, user));
      return batch.exec();
    });
    return results.map(([error, status]) => {
      if (error) throw redisUnavailable();
      return protectMissing(status);
    });
  }
  return {
    distributed: true,
    statuses,
    async status(eventId, userId) {
      return protectMissing(
        await redis.run((client) =>
          op(client, "status", member(eventId, userId)),
        ),
      );
    },
    touch: (eventId, userId) =>
      redis.run((client) => op(client, "touch", member(eventId, userId))),
    refresh: (eventId, userId) =>
      redis.run((client) => op(client, "refresh", member(eventId, userId))),
    async connect(eventId, userId) {
      const id = member(eventId, userId);
      const token = randomUUID();
      await redis.run((client) => op(client, "connect", id, token));
      const release = () =>
        redis.run((client) => op(client, "close", id, token)).catch(() => {});
      release.renew = async () => {
        if (!(await redis.run((client) => op(client, "renew", id, token))))
          throw redisUnavailable();
      };
      return release;
    },
    async timedOut() {
      if (warming()) return new Map();
      const dueRows = await redis.run((client) =>
        client.eval(dueUsers, 1, due),
      );
      const groups = new Map();
      for (let i = 0; i < dueRows.length; i += 2) {
        const [event, user] = dueRows[i].split(":");
        if (!groups.has(event)) groups.set(event, []);
        groups.get(event).push({ user, score: dueRows[i + 1] });
      }
      return groups;
    },
    acknowledge: (eventId, rows) =>
      !warming() &&
      redis.run((client) =>
        client.eval(
          acknowledge,
          1,
          due,
          ...rows.flatMap(({ user, score }) => [member(eventId, user), score]),
        ),
      ),
    prune() {},
    reset() {},
  };
}
