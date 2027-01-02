import type { BackdropFit } from "@/types/backdrop-fit";

// Fills the whole canvas with the picture, behind what is already drawn, and trims whatever sticks out.
export const drawCover = (
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  picture: ImageBitmap | HTMLImageElement,
  { zoom, x, y }: BackdropFit,
) => {
  const { width, height } = ctx.canvas;
  const scale =
    (Math.max(width / picture.width, height / picture.height) * zoom) / 100;
  ctx.globalCompositeOperation = "destination-over";
  ctx.drawImage(
    picture,
    ((width - picture.width * scale) * x) / 100,
    ((height - picture.height * scale) * y) / 100,
    picture.width * scale,
    picture.height * scale,
  );
};
