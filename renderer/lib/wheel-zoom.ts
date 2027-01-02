import type React from "react";

// A touchpad pinch arrives as a wheel event with ctrlKey set, and its steps are much smaller than scroll steps, so it needs a stronger multiplier.
export const wheelZoom =
  (setZoomAmount: React.Dispatch<React.SetStateAction<string>>) =>
  ({ deltaY, ctrlKey }: React.WheelEvent) => {
    if (!deltaY) return;
    setZoomAmount((prev) => {
      const next = Number(prev) * Math.exp(-deltaY * (ctrlKey ? 0.01 : 0.002));
      // Rounding away from the old value keeps very slow pinches from getting stuck.
      const rounded = deltaY < 0 ? Math.ceil(next) : Math.floor(next);
      return String(Math.min(1000, Math.max(100, rounded)));
    });
  };
