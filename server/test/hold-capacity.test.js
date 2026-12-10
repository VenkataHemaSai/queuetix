import { createHoldQueue } from "../src/modules/booking/hold-capacity.js";

test("hold work reserves half the pool and a failed claim releases its slot", async () => {
  const run = createHoldQueue(4);
  let release;
  const blocker = new Promise((resolve) => {
    release = resolve;
  });
  let started = 0;
  const claim = (fail) =>
    run(async () => {
      started++;
      await blocker;
      if (fail) throw new Error("claim failed");
    });
  const results = Promise.allSettled([claim(true), claim(false), claim(false)]);
  await Promise.resolve();
  expect(started).toBe(2);
  release();
  expect((await results).map(({ status }) => status)).toEqual([
    "rejected",
    "fulfilled",
    "fulfilled",
  ]);
  expect(started).toBe(3);
});

test("a queued hold that times out never starts a transaction", async () => {
  const run = createHoldQueue(2, { waitMs: 10 });
  let release;
  const first = run(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  let started = false;
  await expect(
    run(() => {
      started = true;
    }),
  ).rejects.toMatchObject({
    code: "DB_DEADLINE_EXCEEDED",
  });
  release();
  await first;
  expect(started).toBe(false);
});
