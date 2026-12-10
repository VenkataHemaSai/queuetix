import { once } from "node:events";
import { createServer } from "node:http";
import { systemClock as clock } from "../../lib/clock.js";
import { connectMongo } from "../../lib/db.js";
import { createRedisRuntime } from "../../lib/redis/runtime.js";
import { createDistributedHub } from "../../lib/redis/hub.js";
import { initializeModels } from "../models.js";
import { createBooking } from "../booking/index.js";
import { cloudinaryProvider } from "../events/cloudinary.js";
import { createEventImages } from "../events/images.js";
import { createRazorpay } from "../payments/razorpay.js";
import { startBackgroundQueue } from "./queue.js";

export async function startWorker(
  env,
  { imageProvider, fetchImpl, report } = {},
) {
  if (env.backgroundJobs !== "bullmq" || !env.redis)
    throw new Error(
      "Set BACKGROUND_JOBS=bullmq and configure Redis to run the worker.",
    );
  if (env.enableEventImages && !env.cloudinary && !imageProvider)
    throw new Error("Cloudinary configuration is missing or invalid.");

  const connection = await connectMongo(env.mongoUri);
  let transport, hub, jobs, http;
  async function close() {
    try {
      if (http?.listening) await new Promise((resolve) => http.close(resolve));
      await jobs?.close();
    } finally {
      hub?.close();
      transport?.close();
      await connection.close();
    }
  }
  try {
    const models = await initializeModels(connection);
    const actions = {};
    const provider =
      imageProvider ?? (env.cloudinary && cloudinaryProvider(env.cloudinary));
    if (provider) {
      const images = createEventImages({
        ...models,
        connection,
        clock,
        provider,
      });
      actions["image-cleanup"] = (signal) =>
        images.cleanup({ signal, retryFailure: true });
    }
    if (env.razorpay) {
      transport = createRedisRuntime(env.redis);
      hub = createDistributedHub(transport);
      await transport.start();
      const booking = createBooking({
        ...models,
        ...env,
        connection,
        clock,
        queueEntries: models.QueueEntry,
        publish: hub.publish,
      });
      const gateway = createRazorpay({
        models,
        booking,
        clock,
        config: env.razorpay,
        fetchImpl,
      });
      actions["order-reconciliation"] = (signal) =>
        gateway.maintain({ reconcileRefunds: false, signal });
    }
    jobs = startBackgroundQueue({
      redis: env.redis,
      concurrency: env.workerConcurrency,
      actions,
      report:
        report ??
        ((record) =>
          console.info(
            JSON.stringify({ service: "queuetix-worker", ...record }),
          )),
    });
    http = createServer((req, res) => {
      const live = req.url === "/health";
      const readiness = req.url === "/health/ready";
      const ready =
        jobs.ready() &&
        connection.readyState === 1 &&
        (!transport || transport.snapshot().status === "ready");
      res
        .writeHead(live || (readiness && ready) ? 200 : readiness ? 503 : 404, {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        })
        .end(JSON.stringify({ ok: live || (readiness && ready) }));
    });
    http.listen(
      env.workerPort,
      env.nodeEnv === "production" ? "0.0.0.0" : "127.0.0.1",
    );
    await once(http, "listening");
    return { close };
  } catch (error) {
    await close();
    throw error;
  }
}
