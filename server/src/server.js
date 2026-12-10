import { once } from "node:events";
import { loadEnvFile } from "node:process";
import { createApp } from "./app.js";
import { readEnv } from "./config/env.js";
import {
  createDbStatus,
  dbUnavailable,
  runDbSmoke,
} from "./health/db-smoke.js";
import { systemClock as clock } from "./lib/clock.js";
import { connectMongo } from "./lib/db.js";
import { mongoDiagnostic } from "./lib/diagnostic.js";
import { createRedisRuntime } from "./lib/redis/runtime.js";
import { createLayoutCache } from "./lib/redis/cache.js";
import { createDistributedHub } from "./lib/redis/hub.js";
import { createRedisPresence } from "./lib/redis/presence.js";
import { claimMaintenance } from "./lib/redis/maintenance.js";
import { initializeModels } from "./modules/models.js";
import { cloudinaryProvider } from "./modules/events/cloudinary.js";
import {
  createEventImages,
  startImageCleanup,
} from "./modules/events/images.js";
import { createQueueRuntime } from "./modules/queue/index.js";
import { startQueueJobs } from "./modules/queue/jobs.js";
import { simulationWorker } from "./modules/simulation/admin.js";
import {
  createRazorpay,
  startRazorpayJobs,
} from "./modules/payments/razorpay.js";

async function start() {
  try {
    loadEnvFile();
  } catch (error) {
    if (error.code !== "ENOENT") throw new Error("Could not load server/.env.");
  }
  const env = readEnv(process.env);
  const redis =
    env.redis &&
    createRedisRuntime({
      ...env.redis,
      report: (status) => console.info("QueueTix Redis", status),
    });
  const layoutCache = redis && createLayoutCache(redis);
  const hub = redis && createDistributedHub(redis);
  if (redis) await redis.start();
  const dbStatus = createDbStatus();
  const started = performance.now();
  const reportFailure = (failure) =>
    console.error("QueueTix database probe failed", JSON.stringify(failure));
  let connection;
  try {
    connection = await connectMongo(env.mongoUri);
  } catch (error) {
    reportFailure({
      stage: "connect",
      ...mongoDiagnostic(error, env.mongoUri),
    });
    dbStatus.store(
      dbUnavailable(clock, Math.round(performance.now() - started)),
    );
  }
  let models;
  let runtime;
  let releaseMaintenance;
  if (connection) {
    dbStatus.store(
      await runDbSmoke({
        connection,
        clock,
        mongoUri: env.mongoUri,
        reportFailure,
      }),
    );
    if (dbStatus.read().ok) {
      try {
        models = await initializeModels(connection);
        if (redis && env.maintenance)
          releaseMaintenance = await claimMaintenance(connection);
        runtime = createQueueRuntime({
          ...models,
          connection,
          clock,
          ...env,
          ...(redis && { hub, presence: createRedisPresence(redis) }),
          report: (issue) =>
            console.error("QueueTix event recovery", JSON.stringify(issue)),
        });
        if (env.maintenance) await runtime.recover();
      } catch (error) {
        models = undefined;
        runtime = undefined;
        reportFailure({
          stage: "initialize models and recover queue",
          ...mongoDiagnostic(error, env.mongoUri),
        });
        if (releaseMaintenance) {
          await releaseMaintenance().catch(() => {});
          releaseMaintenance = undefined;
        }
      }
    }
    if (!models) await connection.close().catch(() => {});
  }
  console.info("QueueTix database probe", JSON.stringify(dbStatus.read()));
  const razorpay =
    runtime &&
    env.razorpay &&
    createRazorpay({
      models,
      booking: runtime.booking,
      clock,
      config: env.razorpay,
    });
  const simulations =
    runtime && env.maintenance && simulationWorker(env.mongoUri);
  if (env.enableEventImages && !env.cloudinary)
    console.warn(
      "QueueTix event images are disabled because Cloudinary configuration is missing or invalid.",
    );
  const images =
    models &&
    createEventImages({
      ...models,
      connection,
      clock,
      provider: env.cloudinary && cloudinaryProvider(env.cloudinary),
    });
  const app = createApp({
    clientOrigins: env.clientOrigins,
    clock,
    dbStatus,
    redis,
    layoutCache,
    features: {
      connection,
      models,
      env,
      booking: runtime?.booking,
      queue: runtime?.queue,
      razorpay,
      simulations,
      images,
      redis,
      layoutCache,
    },
  });
  const host = env.nodeEnv === "production" ? "0.0.0.0" : "localhost";
  const server = app.listen(env.port, host);
  const stops = [];
  if (simulations) stops.push(() => simulations.close());
  try {
    await once(server, "listening");
  } catch (error) {
    await simulations?.close?.();
    await releaseMaintenance?.();
    await connection?.close();
    hub?.close();
    redis?.close();
    throw error;
  }
  if (env.maintenance && images?.enabled && env.backgroundJobs === "legacy") {
    stops.push(
      startImageCleanup(images, (error) =>
        console.error(
          "QueueTix image cleanup",
          JSON.stringify({ code: error.code ?? error.name }),
        ),
      ),
    );
  }
  if (env.maintenance && runtime) {
    stops.push(
      startQueueJobs(
        runtime,
        (error, context) => {
          console.error(
            "QueueTix queue maintenance",
            JSON.stringify({
              ...context,
              ...mongoDiagnostic(error, env.mongoUri),
            }),
          );
        },
        () => !redis || redis.snapshot().status === "ready",
      ),
    );
  }
  if (env.maintenance && razorpay) {
    stops.push(
      startRazorpayJobs(
        razorpay,
        (error) =>
          console.error(
            "QueueTix Test Mode reconciliation",
            JSON.stringify({ code: error.code ?? error.name }),
          ),
        { reconcileOrders: env.backgroundJobs === "legacy" },
      ),
    );
  }
  let stopping = false;
  async function shutdown() {
    if (stopping) return;
    stopping = true;
    const deadline = setTimeout(() => process.exit(1), 28_000).unref();
    try {
      const drained = Promise.allSettled(stops.map((stop) => stop()));
      hub?.close();
      const httpClosed = new Promise((resolve) => server.close(resolve));
      const sockets = setTimeout(
        () => server.closeAllConnections(),
        8000,
      ).unref();
      await Promise.all([drained, httpClosed]);
      clearTimeout(sockets);
      await releaseMaintenance?.();
    } finally {
      redis?.close();
      await connection?.close();
      clearTimeout(deadline);
    }
  }
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(
      signal,
      () =>
        void shutdown().catch((error) => {
          console.error(
            "QueueTix shutdown failed",
            mongoDiagnostic(error, env.mongoUri),
          );
          process.exitCode = 1;
        }),
    );
  }
  console.info(`QueueTix API listening on port ${env.port}`);
}

start().catch((error) => {
  console.error("QueueTix startup failed", mongoDiagnostic(error));
  process.exitCode = 1;
});
