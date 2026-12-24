import type { CloudEnhancements, EnhancementTier } from "./types/types";

export const ENHANCEMENT_CREDITS: Record<EnhancementTier, number> = {
  off: 0,
  pro: 1,
  max: 2,
};

export function getCloudPricing(profile: {
  subscribed?: boolean;
  extraCredits?: number;
  isOnTrial?: boolean;
  lastExtraCreditsUpdate?: unknown;
  isBusinessAccount?: boolean;
  maxOutputResolutionOverride?: number;
}) {
  const trial = profile.isOnTrial && !profile.lastExtraCreditsUpdate;
  const paid = !trial && !!(profile.subscribed || profile.extraCredits);

  let limit = trial ? 64 : 16;
  if (paid) limit = profile.isBusinessAccount ? 512 : 256;

  return {
    canUseEnhancements: paid,
    maxOutputResolution: Math.max(
      limit,
      profile.maxOutputResolutionOverride || 0,
    ),
  };
}

export function calculateImageCredits({
  width,
  height,
  scale,
  model,
  maxOutputResolution,
  enhanceFace = "off",
  restoreDetails = "off",
}: Partial<CloudEnhancements> & {
  width: number;
  height: number;
  scale: number;
  model: string;
  maxOutputResolution: number;
}) {
  const pixels = width * scale * (height * scale);
  const outputMegapixels = Math.min(
    Number((pixels / 1_000_000).toFixed(1)) || 0.1,
    maxOutputResolution,
  );
  const fast = model === "quick-clear-4x" || model === "upscayl-lite-4x";

  let credits = 1;

  if (outputMegapixels > 512) {
    credits = fast ? 3 : 6;
  } else if (outputMegapixels > 256) {
    credits = fast ? 2 : 3;
  }

  return (
    credits +
    ENHANCEMENT_CREDITS[enhanceFace] +
    ENHANCEMENT_CREDITS[restoreDetails]
  );
}
