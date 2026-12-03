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
        runtime = createQueueRuntime({
          ...models,
          connection,
          clock,
          ...env,
          report: (issue) =>
            console.error("QueueTix event recovery", JSON.stringify(issue)),
        });
        await runtime.recover();
      } catch (error) {
        models = undefined;
        runtime = undefined;
        reportFailure({
          stage: "initialize models and recover queue",
          ...mongoDiagnostic(error, env.mongoUri),
        });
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
  const simulations = runtime && simulationWorker(env.mongoUri);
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
    features: {
      connection,
      models,
      env,
      booking: runtime?.booking,
      queue: runtime?.queue,
      razorpay,
      simulations,
      images,
    },
  });
  const host = env.nodeEnv === "production" ? "0.0.0.0" : "localhost";
  const server = app.listen(env.port, host);
  await once(server, "listening");
  if (simulations) server.once("close", () => simulations.close());
  if (images?.enabled) {
    server.once(
      "close",
      startImageCleanup(images, (error) =>
        console.error(
          "QueueTix image cleanup",
          JSON.stringify({ code: error.code ?? error.name }),
        ),
      ),
    );
  }
  if (runtime) {
    const stopJobs = startQueueJobs(runtime, (error, context) => {
      console.error(
        "QueueTix queue maintenance",
        JSON.stringify({ ...context, ...mongoDiagnostic(error, env.mongoUri) }),
      );
    });
    server.once("close", stopJobs);
  }
  if (razorpay) {
    const stopGateway = startRazorpayJobs(razorpay, (error) =>
      console.error(
        "QueueTix Test Mode reconciliation",
        JSON.stringify({
          code: error.code ?? error.name,
        }),
      ),
    );
    server.once("close", stopGateway);
  }
  console.info(`QueueTix API listening on port ${env.port}`);
}

start().catch((error) => {
  console.error("QueueTix startup failed", mongoDiagnostic(error));
  process.exitCode = 1;
});
