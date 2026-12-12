import sharp from "sharp";
import { catalogue } from "./events.js";

export function source(id) {
  return `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=1440&h=900&fit=crop`;
}

export async function preparePhotos() {
  const photos = new Map();
  for (const { id } of catalogue.flatMap((event) => event.photos)) {
    if (photos.has(id)) continue;
    const response = await fetch(source(id), {
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    if (
      !response.ok ||
      !response.headers.get("content-type")?.startsWith("image/")
    )
      throw new Error("Photo unavailable: " + id);
    const bytes = await sharp(Buffer.from(await response.arrayBuffer()), {
      limitInputPixels: 12000000,
    })
      .rotate()
      .resize(1440, 900)
      .webp({ quality: 83 })
      .toBuffer();
    photos.set(id, bytes);
  }
  return (id) => photos.get(id);
}
