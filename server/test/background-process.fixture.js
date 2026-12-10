import { readEnv } from "../src/config/env.js";
import { startWorker } from "../src/modules/background/service.js";

if (process.env.NODE_ENV !== "test" || !process.send)
  throw new Error("This entry point is restricted to child-process tests.");

if (process.argv.includes("--api")) {
  process.on("message", (message) => {
    if (message === "stop") {
      process.emit("SIGTERM", "SIGTERM");
      process.disconnect();
    }
  });
  await import("../src/server.js");
} else {
  let failedOnce = false;
  const config = readEnv(process.env);
  const worker = await startWorker(config, {
    imageProvider: {
      async remove(publicId) {
        process.send({ removed: publicId });
        if (!failedOnce && publicId === process.env.TEST_RETRY_ASSET) {
          failedOnce = true;
          throw new Error("Fixture deletion failed transiently.");
        }
      },
    },
    async fetchImpl(url, { method }) {
      const order = "order_workerfixture";
      if (
        method !== "GET" ||
        url !== "https://api.razorpay.com/v1/orders/" + order + "/payments"
      ) {
        process.send({ unexpectedGatewayCall: true });
        throw new Error("Unexpected fixture provider request.");
      }
      process.send({ fetchedPayment: true });
      return Response.json({
        items: [
          {
            id: "pay_workerfixture",
            order_id: order,
            amount: 19999,
            currency: "INR",
            status: "captured",
            captured: true,
          },
        ],
      });
    },
    report: (record) => process.send(record),
  });
  process.on("message", async (message) => {
    if (message === "stop") {
      await worker.close();
      process.disconnect();
    }
  });
}
