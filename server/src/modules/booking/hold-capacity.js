import { fail } from "./rules.js";

export function createHoldQueue(poolSize, { waitMs = 8000 } = {}) {
  const concurrent = Math.max(1, Math.floor((poolSize || 10) / 2));
  const waiting = new Set();
  let active = 0;
  const busy = () =>
    fail(
      503,
      "DB_DEADLINE_EXCEEDED",
      "Seat requests are busy. Try again shortly.",
    );

  async function acquire() {
    if (active < concurrent) {
      active++;
      return;
    }
    if (waiting.size >= 512) throw busy();
    await new Promise((resolve, reject) => {
      function resume() {
        clearTimeout(timer);
        resolve();
      }
      const timer = setTimeout(() => {
        waiting.delete(resume);
        reject(busy());
      }, waitMs).unref();
      waiting.add(resume);
    });
  }

  // Reserve pool capacity for admission, payments and reads during a burst.
  return async (work) => {
    await acquire();
    try {
      return await work();
    } finally {
      const next = waiting.values().next().value;
      if (next) {
        waiting.delete(next);
        next();
      } else active--;
    }
  };
}
