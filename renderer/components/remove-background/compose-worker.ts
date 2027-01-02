import type { ComposeRequest, ComposeResponse } from "./compose-cutout";
import { drawWithDropShadow } from "./drop-shadow";
import { drawCover } from "./draw-cover";

type Source = { bitmap: ImageBitmap; scale: number };

const cache = new Map<string, Source>();

const decode = async (blob: Blob, maxSide?: number): Promise<Source> => {
  const full = await createImageBitmap(blob);
  const longSide = Math.max(full.width, full.height);
  if (!maxSide || longSide <= maxSide) return { bitmap: full, scale: 1 };
  const scale = maxSide / longSide;
  const bitmap = await createImageBitmap(full, {
    resizeWidth: Math.max(1, Math.round(full.width * scale)),
    resizeHeight: Math.max(1, Math.round(full.height * scale)),
    resizeQuality: "high",
  });
  full.close();
  return { bitmap, scale };
};

const compose = async ({
  key,
  blob,
  maxSide,
  keep,
  backdrop,
  backdropImage,
  backdropFit,
  feather,
  shadow,
}: Extract<ComposeRequest, { type: "compose" }>): Promise<ArrayBuffer> => {
  let source = cache.get(key);
  if (!source) {
    if (!blob) throw new Error("missing-source");
    source = await decode(blob, maxSide);
    if (keep) {
      for (const old of cache.values()) old.bitmap.close();
      cache.clear();
      cache.set(key, source);
    }
  }
  const { bitmap, scale } = source;

  let canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  let ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available.");
  ctx.drawImage(bitmap, 0, 0);

  if (feather > 0) {
    const mask = new OffscreenCanvas(bitmap.width, bitmap.height);
    const maskCtx = mask.getContext("2d");
    if (!maskCtx) throw new Error("Canvas is not available.");
    maskCtx.filter = `blur(${feather * scale}px)`;
    maskCtx.drawImage(bitmap, 0, 0);
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(mask, 0, 0);
  }

  if (shadow?.enabled) {
    const shaded = new OffscreenCanvas(bitmap.width, bitmap.height);
    const shadedCtx = shaded.getContext("2d");
    if (!shadedCtx) throw new Error("Canvas is not available.");
    drawWithDropShadow(shadedCtx, canvas, shadow);
    canvas = shaded;
    ctx = shadedCtx;
  }

  if (backdropImage) {
    const picture = await createImageBitmap(backdropImage);
    drawCover(ctx, picture, backdropFit);
    picture.close();
  } else if (backdrop) {
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  if (!keep) bitmap.close();
  const encoded = await canvas.convertToBlob({ type: "image/png" });
  return encoded.arrayBuffer();
};

self.onmessage = (event: MessageEvent<ComposeRequest>) => {
  const request = event.data;
  compose(request)
    .then((buffer) => {
      const response: ComposeResponse = { id: request.id, buffer };
      self.postMessage(response, { transfer: [buffer] });
    })
    .catch((error: unknown) => {
      const response: ComposeResponse = {
        id: request.id,
        error: error instanceof Error ? error.message : String(error),
      };
      self.postMessage(response);
    });
};
