import { stat } from "node:fs/promises";
import { historyOutputPath } from "../../database/history";

let cache = new Map<string, Buffer>();
let pending: Promise<unknown> = Promise.resolve();

export const clearThumbnails = () => {
  cache = new Map();
};

export const historyThumbnail = async ({ url, signal }: Request) => {
  const match = /^history-thumbnail:\/\/run\/(\d+)\?\d+$/.exec(url);
  const id = Number(match?.[1]);
  const path = Number.isSafeInteger(id) && historyOutputPath(id);
  if (!path) {
    return new Response(null, { status: 404 });
  }

  try {
    const current = cache;
    const { mtimeMs, size } = await stat(path);
    const key = JSON.stringify([path, mtimeMs, size]);
    const cached = current.get(key);
    if (cached) {
      current.delete(key);
      current.set(key, cached);
    }

    // Serialize large decodes so scrolling cannot queue multiple full-size images in memory.
    const render = async () => {
      if (signal.aborted) {
        return;
      }
      const existing = current.get(key);
      if (existing) {
        return existing;
      }
      const { default: sharp } = await import("sharp");
      const bytes = await sharp(path)
        .rotate()
        .resize(768, 768, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 90 })
        .toBuffer();
      current.set(key, bytes);
      if (current.size > 128) {
        current.delete(current.keys().next().value!);
      }
      return bytes;
    };
    let bytes = cached;
    if (!bytes) {
      const job = pending.then(render);
      pending = job.catch(() => undefined);
      bytes = await job;
    }
    if (bytes) {
      return new Response(new Uint8Array(bytes), {
        headers: { "Content-Type": "image/webp", "Cache-Control": "no-store" },
      });
    }
  } catch {
    return new Response(null, { status: 404 });
  }
  return new Response(null, { status: 410 });
};
