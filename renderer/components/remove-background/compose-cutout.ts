import { type DropShadow, drawWithDropShadow } from "./drop-shadow";
import { drawCover } from "./draw-cover";
import type { BackdropFit } from "@/types/backdrop-fit";

export const ALPHA_BACKDROP = "alpha";

export type ComposeRequest = {
  type: "compose";
  id: number;
  key: string;
  blob?: Blob;
  maxSide?: number;
  keep: boolean;
  backdrop: string | null;
  backdropImage?: Blob;
  backdropFit: BackdropFit;
  feather: number;
  shadow?: DropShadow;
};

export type ComposeResponse = {
  id: number;
  buffer?: ArrayBuffer;
  error?: string;
};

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

const composeOnMainThread = async (
  url: string,
  backdrop: string | null,
  feather: number,
  maxSide?: number,
  shadow?: DropShadow,
  backdropFit?: BackdropFit,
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
  let canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  let ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available.");

  ctx.drawImage(bitmap, 0, 0);

  if (feather > 0) {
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

  if (shadow?.enabled) {
    const shaded = document.createElement("canvas");
    shaded.width = width;
    shaded.height = height;
    const shadedCtx = shaded.getContext("2d");
    if (!shadedCtx) throw new Error("Canvas is not available.");
    drawWithDropShadow(shadedCtx, canvas, shadow);
    canvas = shaded;
    ctx = shadedCtx;
  }

  if (backdrop?.startsWith("file:")) {
    drawCover(ctx, await loadImage(backdrop), backdropFit);
  } else if (backdrop) {
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  bitmap.close();
  return canvasToBlob(canvas);
};

let worker: Worker | null | undefined;
let nextId = 0;
const pending = new Map<
  number,
  { resolve: (buffer: ArrayBuffer) => void; reject: (error: Error) => void }
>();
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
  backdrop: string;
  feather: number;
  maxSide?: number;
  shadow?: DropShadow;
  backdropFit?: BackdropFit;
};

export const composeCutout = async ({
  url,
  backdrop,
  feather,
  maxSide,
  shadow,
  backdropFit = { zoom: 100, x: 50, y: 50 },
}: ComposeOptions): Promise<Blob> => {
  const fill = backdrop === ALPHA_BACKDROP ? null : backdrop;
  let file: Blob | null = null;
  if (getWorker()) {
    try {
      file = await loadFile(url);
    } catch {
      file = null;
    }
  }
  const target = getWorker();
  if (target && file) {
    const key = `${url}|${maxSide ?? "full"}`;
    const keep = Boolean(maxSide);
    try {
      const backdropImage = fill?.startsWith("file:")
        ? await (await fetch(fill)).blob()
        : undefined;
      const send = (withFile: boolean) => {
        if (withFile && keep) keptKey = key;
        return runInWorker(target, {
          key,
          blob: withFile ? file : undefined,
          maxSide,
          keep,
          backdrop: fill,
          backdropImage,
          backdropFit,
          feather,
          shadow,
        });
      };
      let buffer: ArrayBuffer;
      if (keep && keptKey === key) {
        try {
          buffer = await send(false);
        } catch (error) {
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
  return composeOnMainThread(url, fill, feather, maxSide, shadow, backdropFit);
};
