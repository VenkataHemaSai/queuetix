import { loadEnvFile } from "node:process";
import { readEnv } from "./config/env.js";
import { startWorker } from "./modules/background/service.js";

async function main() {
  try {
    loadEnvFile();
  } catch (error) {
    if (error.code !== "ENOENT")
      throw new Error("Could not load worker environment.");
  }
  const worker = await startWorker(readEnv(process.env));
  let stopping = false;
  async function stop() {
    if (stopping) return;
    stopping = true;
    const deadline = setTimeout(() => process.exit(1), 75_000).unref();
    try {
      await worker.close();
    } finally {
      clearTimeout(deadline);
    }
  }
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => void stop().catch(failed));
  }
}

function failed(error) {
  console.error(
    JSON.stringify({
      service: "queuetix-worker",
      event: "process-error",
      code: error.name,
    }),
  );
  process.exitCode = 1;
}

main().catch(failed);
