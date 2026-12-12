import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { connectMongo } from "../server/src/lib/db.js";
import { initializeModels } from "../server/src/modules/models.js";
import { cloudinaryProvider } from "../server/src/modules/events/cloudinary.js";
import { catalogue } from "./catalogue/events.js";
import { preparePhotos, source } from "./catalogue/photos.js";
import { eventInput, runCatalogue } from "./catalogue/seed.js";

const [action = "plan", confirmation, ...extra] = process.argv.slice(2);
async function hosted() {
  const config = parseEnv(
    await readFile(new URL("../.env.portfolio", import.meta.url), "utf8"),
  );
  const {
    CATALOGUE_URI: uri,
    ORGANIZER_ID: organizerId,
    ADMIN_ID: adminId,
    CLOUDINARY_CLOUD_NAME: cloudName,
    CLOUDINARY_API_KEY: apiKey,
    CLOUDINARY_API_SECRET: apiSecret,
  } = config;
  const target = new URL(uri);
  if (
    target.protocol !== "mongodb+srv:" ||
    !target.hostname.endsWith(".mongodb.net") ||
    target.pathname !== "/tickets_prod" ||
    ![adminId, organizerId].every((id) => /^[a-f0-9]{24}$/.test(id)) ||
    !/^[a-zA-Z0-9_-]{1,64}$/.test(cloudName ?? "") ||
    config.ENABLE_EVENT_IMAGES !== "true" ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(apiKey ?? "") ||
    !/^\S{16,256}$/.test(apiSecret ?? "")
  )
    throw Error("Invalid portfolio configuration");
  const required = {
    inspect: "inspect-tickets_prod",
    apply: "publish-24-tickets_prod",
    cleanup: "remove-unused-tickets_prod-offline",
  };
  if (confirmation !== required[action]) throw Error("Confirmation required");
  const connection = await connectMongo(uri, {
    autoCreate: false,
    autoIndex: false,
  });
  try {
    if (connection.name !== "tickets_prod") throw Error("Unexpected database");
    const models = await initializeModels(connection);
    const scope = { models, connection, organizerId, adminId };
    if (action === "cleanup") return await runCatalogue({ ...scope, action });
    const plan = await runCatalogue({ ...scope, action: "inspect" });
    if (
      action === "inspect" ||
      !plan.some((row) => ["new", "draft"].includes(row.result))
    )
      return plan;
    const provider = cloudinaryProvider({ cloudName, apiKey, apiSecret });
    return await runCatalogue({
      ...scope,
      action,
      provider,
      photo: await preparePhotos(),
    });
  } finally {
    await connection.close();
  }
}

async function main() {
  if (extra.length) throw Error("Unexpected arguments");
  if (action === "plan" && !confirmation) {
    const now = new Date();
    for (const item of catalogue) {
      const input = eventInput(item, now);
      console.log(
        item.key,
        input.title,
        input.city,
        input.type,
        input.saleStartsAt,
        input.startsAt,
        item.photos.map((p) => source(p.id)).join(" "),
      );
    }
    return;
  }
  if (action === "preview" && !confirmation) {
    const { preview } = await import("./catalogue/preview.js");
    console.log(
      "Disposable preview with synthetic activity",
      await preview(await preparePhotos()),
    );
    return;
  }
  if (!["inspect", "apply", "cleanup"].includes(action))
    throw Error("Invalid operation");
  const rows = await hosted();
  console.table(rows);
  if (rows.some((row) => row.result === "protected")) process.exitCode = 2;
}
main().catch((error) => {
  const safeCode = [error.code, error.cause?.code, error.name].find((code) =>
    /^[A-Z][a-zA-Z0-9_]{1,50}$|^\d{1,8}$/.test(String(code)),
  );
  const location = error.stack?.match(
    /scripts\/(?:catalogue\/)?\w+\.js:\d+/,
  )?.[0];
  const detail =
    /^(Review modified demo|Inventory mismatch for|Title already exists|Expected an existing|Portfolio owner mismatch|Photo unavailable|Confirmation required|Invalid portfolio configuration)/.test(
      error.message,
    )
      ? error.message
      : "";
  console.error("Catalogue stopped.", safeCode, location ?? "", detail);
  process.exitCode = 1;
});
