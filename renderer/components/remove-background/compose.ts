import type {
  RemoveBgFormat,
  RemoveBgSettings,
} from "@/atoms/remove-bg-settings-atom";

const BACKGROUNDS = {
  white: "#ffffff",
  light: "#e5e5e5",
  dark: "#262626",
} as const;

export const MIME: Record<RemoveBgFormat, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
};

export const backgroundColor = (
  settings: RemoveBgSettings,
  format: RemoveBgFormat = "png",
): string | null => {
  if (settings.background === "custom") return settings.customColor;
  if (settings.background === "transparent") {
    return format === "jpg" ? BACKGROUNDS.white : null;
  }
  return BACKGROUNDS[settings.background];
};

export const composeCutout = (
  image: ImageBitmap,
  settings: RemoveBgSettings,
  options: { format?: RemoveBgFormat; maxSide?: number } = {},
) => {
  const scale = options.maxSide
    ? Math.min(1, options.maxSide / Math.max(image.width, image.height))
    : 1;
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return canvas;

  const fill = backgroundColor(settings, options.format);
  if (fill) {
    context.fillStyle = fill;
    context.fillRect(0, 0, width, height);
  }
  if (settings.shadow) {
    const reach = Math.min(width, height) * 0.06;
    context.shadowColor = `rgba(0, 0, 0, ${settings.shadowOpacity / 100})`;
    context.shadowBlur = (settings.shadowBlur / 100) * reach;
    context.shadowOffsetY = (settings.shadowOffset / 100) * reach;
  }
  context.drawImage(image, 0, 0, width, height);
  return canvas;
};

export const canvasToBuffer = async (
  canvas: HTMLCanvasElement,
  format: RemoveBgFormat,
  quality: number,
) => {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, MIME[format], quality / 100),
  );
  if (!blob) throw new Error("The image could not be encoded.");
  return blob.arrayBuffer();
};

export const loadBitmap = async (url: string) => {
  const response = await fetch(url);
  return createImageBitmap(await response.blob());
};
