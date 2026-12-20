// Shared by the compose worker and the main-thread fallback, so this file
// must stay free of DOM-only APIs.

export type DropShadow = {
  enabled: boolean;
  /** 0–100, alpha of the shadow colour. */
  opacity: number;
  /** 0–100, share of the shadow reach used as blur radius. */
  blur: number;
  /** 0–100, share of the shadow reach used as downward offset. */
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

/**
 * Draws `source` onto `target` with a soft shadow beneath it. The shadow
 * scales with the image's short side, so a downscaled preview and the
 * full-size export look the same.
 */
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
