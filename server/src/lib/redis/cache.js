const layoutTtl = 300;

export function createLayoutCache(redis) {
  const inFlight = new Map();
  const counts = { hits: 0, misses: 0, errors: 0, loads: 0 };
  async function fetchLayout(id, load) {
    const key = redis.key("layout:" + id);
    try {
      const raw = await redis.run((client) => client.get(key));
      if (raw !== null) {
        const value = JSON.parse(raw);
        if (
          !Array.isArray(value?.sections) ||
          !value.tierPrices ||
          typeof value.type !== "string"
        )
          throw new Error("Invalid cached layout");
        counts.hits++;
        return value;
      }
      counts.misses++;
    } catch {
      counts.errors++;
    }
    counts.loads++;
    const value = await load();
    if (value) {
      try {
        await redis.run((client) =>
          client.set(key, JSON.stringify(value), "EX", layoutTtl),
        );
      } catch {
        counts.errors++;
      }
    }
    return value;
  }
  return {
    read(id, load) {
      id = String(id).toLowerCase();
      if (inFlight.has(id)) return inFlight.get(id);
      if (inFlight.size >= 256) return fetchLayout(id, load);
      const pending = fetchLayout(id, load).finally(() => inFlight.delete(id));
      inFlight.set(id, pending);
      return pending;
    },
    snapshot: () => ({ ...counts }),
  };
}
