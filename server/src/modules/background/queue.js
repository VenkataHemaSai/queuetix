import { Queue, Worker } from "bullmq";
import Redis from "ioredis";

export const jobSchedules = {
  "image-cleanup": 60_000,
  "order-reconciliation": 5_000,
};
const jobOptions = {
  attempts: 4,
  backoff: { type: "exponential", delay: 2000 },
  removeOnComplete: { age: 3600, count: 200 },
  removeOnFail: { age: 86_400, count: 100 },
};
const retryStrategy = (times) => Math.min(times * 200, 5000);
const errorCode = (error) =>
  [error?.code, error?.name].find(
    (value) =>
      typeof value === "string" && /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(value),
  ) ?? "JOB_ERROR";

export function startBackgroundQueue({ redis, concurrency, actions, report }) {
  const prefix = "qt:" + redis.namespace + ":jobs:v1";
  const producer = new Redis(redis.url, {
    connectTimeout: 2000,
    commandTimeout: 2000,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    retryStrategy,
  });
  const consumer = new Redis(redis.url, {
    connectTimeout: 2000,
    maxRetriesPerRequest: null,
    retryStrategy,
  });
  const log = (event, fields = {}) => report({ event, ...fields });
  const queue = new Queue("maintenance", { prefix, connection: producer });
  const worker = new Worker(
    "maintenance",
    async (job) => {
      const action = Object.hasOwn(actions, job.name) && actions[job.name];
      if (!action) return { status: "disabled" };
      const start = performance.now();
      const signal = AbortSignal.timeout(65_000);
      try {
        await action(signal);
        signal.throwIfAborted();
        return { durationMs: Math.round(performance.now() - start) };
      } catch (error) {
        throw new Error(errorCode(error));
      }
    },
    { connection: consumer, prefix, concurrency, maxStalledCount: 1 },
  );
  for (const source of [producer, consumer, queue, worker]) {
    source.on("error", (error) =>
      log("transport-error", { code: errorCode(error) }),
    );
  }
  const describe = (job) => ({
    jobId: job?.id,
    name: job?.name,
    attemptsMade: job?.attemptsMade,
  });
  worker.on("completed", (job, result) =>
    log("completed", { ...describe(job), ...result }),
  );
  worker.on("failed", (job, error) =>
    log("failed", { ...describe(job), code: error.message }),
  );
  worker.on("stalled", (jobId) => log("stalled", { jobId }));

  let successfulSchedule = 0;
  let reconciling;
  async function reconcile() {
    if (producer.status !== "ready") return;
    try {
      for (const [name, every] of Object.entries(jobSchedules)) {
        const existing = await queue.getJobScheduler(name);
        if (actions[name]) {
          if (!existing || existing.every !== every)
            await queue.upsertJobScheduler(
              name,
              { every },
              { name, data: {}, opts: jobOptions },
            );
        } else if (existing) await queue.removeJobScheduler(name);
      }
      successfulSchedule = Date.now();
    } catch (error) {
      successfulSchedule = 0;
      log("schedule-error", { code: errorCode(error) });
    }
  }
  function refreshSchedule() {
    if (!reconciling)
      reconciling = reconcile().finally(() => (reconciling = undefined));
  }
  producer.on("ready", refreshSchedule);
  const timer = setInterval(refreshSchedule, 10_000).unref();
  refreshSchedule();
  return {
    ready: () =>
      producer.status === "ready" &&
      consumer.status === "ready" &&
      worker.isRunning() &&
      Date.now() - successfulSchedule < 25_000,
    async close() {
      clearInterval(timer);
      producer.off("ready", refreshSchedule);
      try {
        await Promise.all([worker.close(), reconciling]);
        await queue.close();
      } finally {
        consumer.disconnect();
        producer.disconnect();
      }
    },
  };
}
