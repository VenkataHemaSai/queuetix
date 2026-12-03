import { createHash } from "node:crypto";
import { HttpError } from "../../lib/http.js";

const signatures = (fields, secret) =>
  createHash("sha256")
    .update(
      Object.keys(fields)
        .sort()
        .map((key) => key + "=" + fields[key])
        .join("&") + secret,
    )
    .digest("hex");

export function cloudinaryProvider(
  { cloudName, apiKey, apiSecret },
  send = fetch,
) {
  const base = "https://api.cloudinary.com/v1_1/" + cloudName + "/image/";
  async function call(action, parameters, file) {
    const fields = {
      ...parameters,
      timestamp: String(Math.floor(Date.now() / 1000)),
    };
    const body = new FormData();
    for (const [key, value] of Object.entries(fields)) body.set(key, value);
    body.set("signature", signatures(fields, apiSecret));
    body.set("api_key", apiKey);
    if (file)
      body.set(
        "file",
        new Blob([file.bytes], { type: file.mime }),
        "event." + file.format,
      );
    const response = await send(base + action, {
      method: "POST",
      body,
      redirect: "error",
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new Error("Image provider rejected the operation.");
    return response.json();
  }

  return {
    async upload(publicId, photo) {
      const result = await call(
        "upload",
        { public_id: publicId, overwrite: "false" },
        photo,
      );
      if (
        result.public_id !== publicId ||
        result.format !== photo.format ||
        !Number.isSafeInteger(result.version) ||
        result.version < 1
      )
        throw new HttpError(
          502,
          "IMAGE_PROVIDER_ERROR",
          "The image provider did not confirm the upload.",
        );
      return (
        "https://res.cloudinary.com/" +
        cloudName +
        "/image/upload/v" +
        result.version +
        "/" +
        publicId +
        "." +
        photo.format
      );
    },
    async remove(publicId) {
      const result = await call("destroy", {
        public_id: publicId,
        invalidate: "true",
      });
      if (!["ok", "not found"].includes(result.result))
        throw new Error("Image removal was not confirmed.");
    },
  };
}
