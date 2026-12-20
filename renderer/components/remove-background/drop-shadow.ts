export type DropShadow = {
  enabled: boolean;
  opacity: number;
  blur: number;
  offset: number;
};

export const DEFAULT_DROP_SHADOW: DropShadow = {
  enabled: false,
  opacity: 35,
  blur: 40,
  offset: 20,
};

type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Surface = HTMLCanvasElement | OffscreenCanvas;

export const drawWithDropShadow = (
  target: Context2D,
  source: Surface,
  shadow: DropShadow,
) => {
  const reach = Math.min(source.width, source.height) * 0.06;
  target.save();
  target.shadowColor = `rgba(0, 0, 0, ${shadow.opacity / 100})`;
  target.shadowBlur = (shadow.blur / 100) * reach;
  target.shadowOffsetX = 0;
  target.shadowOffsetY = (shadow.offset / 100) * reach;
  target.drawImage(source, 0, 0);
  target.restore();
};
