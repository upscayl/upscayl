// Draws a background-removed PNG onto a canvas, optionally softening its
// edges and filling the transparent area with a solid color. All the heavy
// work (decode, blur, fill, PNG encode) runs in a Web Worker with
// OffscreenCanvas; the main-thread canvas path is only a fallback.

export const ALPHA_BACKDROP = "alpha";

export type ComposeRequest = {
  type: "compose";
  id: number;
  // Identifies the image and render size the worker may keep decoded.
  key: string;
  // The PNG file. Omitted when the worker already keeps `key` decoded.
  blob?: Blob;
  // Render smaller: the long side is capped at this many pixels.
  maxSide?: number;
  // Keep the decoded image in the worker for the next request (previews).
  keep: boolean;
  // A CSS color, or null to keep the background transparent.
  backdrop: string | null;
  // Edge softness in pixels at full size.
  feather: number;
};

export type ComposeResponse = {
  id: number;
  buffer?: ArrayBuffer;
  error?: string;
};

// The file's bytes; the last one is kept for repeated renders. Reading is
// cheap and decoding then happens in the worker, off the main thread.
let cachedFile: { url: string; blob: Promise<Blob> } | null = null;
const loadFile = (url: string) => {
  if (cachedFile?.url === url) return cachedFile.blob;
  const blob = fetch(url).then((response) => {
    if (!response.ok) throw new Error("Could not read the image.");
    return response.blob();
  });
  cachedFile = { url, blob };
  blob.catch(() => {
    if (cachedFile?.blob === blob) cachedFile = null;
  });
  return blob;
};

// Fallback loader through an <img> element.
const loadImage = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not read the image."));
    img.src = url;
  });

const canvasToBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("Could not encode the image.")),
      "image/png",
    ),
  );

// Fallback when workers or OffscreenCanvas are unavailable.
const composeOnMainThread = async (
  url: string,
  backdrop: string | null,
  feather: number,
  maxSide?: number,
) => {
  const image = await loadImage(url);
  const longSide = Math.max(image.naturalWidth, image.naturalHeight);
  const scale = maxSide && longSide > maxSide ? maxSide / longSide : 1;
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const bitmap = await createImageBitmap(image, {
    resizeWidth: width,
    resizeHeight: height,
    resizeQuality: "high",
  });
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available.");

  ctx.drawImage(bitmap, 0, 0);

  if (feather > 0) {
    // Keep the original pixels but multiply their alpha by a blurred copy of
    // itself. Opaque interiors stay opaque and the edge fades inward.
    const mask = document.createElement("canvas");
    mask.width = width;
    mask.height = height;
    const maskCtx = mask.getContext("2d");
    if (!maskCtx) throw new Error("Canvas is not available.");
    maskCtx.filter = `blur(${feather * scale}px)`;
    maskCtx.drawImage(bitmap, 0, 0);
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(mask, 0, 0);
  }

  if (backdrop) {
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  bitmap.close();
  return canvasToBlob(canvas);
};

// One shared worker. `null` once it is known not to work.
let worker: Worker | null | undefined;
let nextId = 0;
const pending = new Map<
  number,
  { resolve: (buffer: ArrayBuffer) => void; reject: (error: Error) => void }
>();
// The key the worker currently keeps decoded.
let keptKey = "";

const getWorker = () => {
  if (worker !== undefined) return worker;
  try {
    if (typeof OffscreenCanvas === "undefined") throw new Error("unsupported");
    worker = new Worker(new URL("./compose-worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = (event: MessageEvent<ComposeResponse>) => {
      const { id, buffer, error } = event.data;
      const request = pending.get(id);
      if (!request) return;
      pending.delete(id);
      if (buffer) request.resolve(buffer);
      else request.reject(new Error(error || "Could not compose the image."));
    };
    worker.onerror = () => {
      // The worker is gone; fail what is in flight and use the fallback.
      worker?.terminate();
      worker = null;
      keptKey = "";
      for (const request of pending.values())
        request.reject(new Error("worker-failed"));
      pending.clear();
    };
  } catch {
    worker = null;
  }
  return worker;
};

const runInWorker = (
  target: Worker,
  request: Omit<ComposeRequest, "id" | "type">,
) => {
  const id = ++nextId;
  const result = new Promise<ArrayBuffer>((resolve, reject) =>
    pending.set(id, { resolve, reject }),
  );
  const message: ComposeRequest = { type: "compose", id, ...request };
  target.postMessage(message);
  return result;
};

type ComposeOptions = {
  url: string;
  // A CSS color, or ALPHA_BACKDROP to keep the background transparent.
  backdrop: string;
  // Edge softness in pixels at full size. 0 leaves the cutout untouched.
  feather: number;
  // Render smaller for previews: the long side is capped at this many
  // pixels and the feather radius is scaled to match.
  maxSide?: number;
};

export const composeCutout = async ({
  url,
  backdrop,
  feather,
  maxSide,
}: ComposeOptions): Promise<Blob> => {
  const fill = backdrop === ALPHA_BACKDROP ? null : backdrop;
  const target = getWorker();
  let file: Blob | null = null;
  if (target) {
    try {
      file = await loadFile(url);
    } catch {
      file = null;
    }
  }
  if (target && file) {
    const key = `${url}|${maxSide ?? "full"}`;
    // Previews are redrawn on every slider change; keep them decoded.
    const keep = Boolean(maxSide);
    try {
      const send = (withFile: boolean) => {
        if (withFile && keep) keptKey = key;
        return runInWorker(target, {
          key,
          blob: withFile ? file : undefined,
          maxSide,
          keep,
          backdrop: fill,
          feather,
        });
      };
      let buffer: ArrayBuffer;
      if (keep && keptKey === key) {
        try {
          buffer = await send(false);
        } catch (error) {
          // The worker dropped it; send the file again.
          if (!(error instanceof Error && error.message === "missing-source"))
            throw error;
          buffer = await send(true);
        }
      } else {
        buffer = await send(true);
      }
      return new Blob([buffer], { type: "image/png" });
    } catch (error) {
      if (!(error instanceof Error && error.message === "worker-failed"))
        throw error;
    }
  }
  return composeOnMainThread(url, fill, feather, maxSide);
};
