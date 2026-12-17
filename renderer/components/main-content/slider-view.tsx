import { useCallback, useState } from "react";
import { ReactCompareSlider } from "react-compare-slider";
import useTranslation from "../hooks/use-translation";
import { cn } from "@/lib/utils";

interface ComparisonCardProps {
  label: string;
  dimensions?: string;
  scale?: string;
  position: "left" | "right";
}

function ComparisonCard({
  label,
  dimensions,
  scale,
  position,
}: ComparisonCardProps) {
  return (
    <div
      className={cn(
        "pointer-events-none absolute top-3 z-10",
        "flex items-center gap-4 rounded-2xl",
        "border border-border/50 bg-card/50 text-card-foreground",
        "px-3 py-1.5",
        "backdrop-blur-2xl backdrop-saturate-150",
        "inset-shadow-sm inset-shadow-foreground/10",
        position === "left" ? "left-3" : "right-3",
        scale && "pr-1.5",
        !dimensions && "rounded-xl px-3.5 py-2",
      )}
    >
      <div className="flex flex-col gap-0">
        <p className="text-sm font-semibold tracking-tight">{label}</p>

        {dimensions && (
          <p className="text-xs font-medium text-muted-foreground tabular-nums">
            {dimensions}
          </p>
        )}
      </div>

      {scale && (
        <div
          className={cn(
            "flex size-10 shrink-0 items-center justify-center",
            "rounded-xl border border-border/50",
            "bg-foreground/5 text-card-foreground",
            "inset-shadow-xs inset-shadow-foreground/10",
            "text-sm font-semibold tabular-nums",
          )}
        >
          {scale}×
        </div>
      )}
    </div>
  );
}

const SliderView = ({
  sanitizedImagePath,
  sanitizedUpscaledImagePath,
  beforeSize,
  afterSize,
  scale,
  isMaximized,
  zoomAmount,
  afterLabel,
  afterSrc,
}: {
  sanitizedImagePath: string;
  sanitizedUpscaledImagePath: string;
  beforeSize: string;
  afterSize: string;
  scale: string;
  isMaximized: boolean;
  zoomAmount: string;
  afterLabel?: string;
  // A ready-to-use URL (e.g. a blob) that replaces the after image's path.
  afterSrc?: string;
}) => {
  const t = useTranslation();
  const upscayledLabel = afterLabel ?? t("Upscayled");

  const [backgroundPosition, setBackgroundPosition] = useState("0% 0%");

  const handleMouseMove = useCallback((e: any) => {
    const { left, top, width, height } = e.target.getBoundingClientRect();
    const x = ((e.pageX - left) / width) * 100;
    const y = ((e.pageY - top) / height) * 100;
    setBackgroundPosition(`${x}% ${y}%`);
  }, []);

  return (
    <ReactCompareSlider
      itemOne={
        <>
          <ComparisonCard
            label={t("Original")}
            dimensions={isMaximized ? beforeSize : undefined}
            position="left"
          />

          <img
            /* USE REGEX TO GET THE FILENAME AND ENCODE IT INTO PROPER FORM IN ORDER TO AVOID ERRORS DUE TO SPECIAL CHARACTERS */
            src={"file:///" + sanitizedImagePath}
            alt={t("Original")}
            onMouseMove={handleMouseMove}
            style={{
              objectFit: "contain",
              backgroundPosition: "0% 0%",
              transformOrigin: backgroundPosition,
              ["--zoom-scale" as string]: `${(Number(zoomAmount) || 100) / 100}`,
            }}
            className="slider-zoom from-base-300 to-base-100 h-full w-full bg-linear-to-br transition-transform"
          />
        </>
      }
      itemTwo={
        <>
          <ComparisonCard
            label={upscayledLabel}
            dimensions={isMaximized ? afterSize : undefined}
            scale={isMaximized && afterSize ? scale : undefined}
            position="right"
          />
          <img
            /* USE REGEX TO GET THE FILENAME AND ENCODE IT INTO PROPER FORM IN ORDER TO AVOID ERRORS DUE TO SPECIAL CHARACTERS */
            src={afterSrc || "file:///" + sanitizedUpscaledImagePath}
            alt={upscayledLabel}
            style={{
              objectFit: "contain",
              backgroundPosition: "0% 0%",
              transformOrigin: backgroundPosition,
              ["--zoom-scale" as string]: `${(Number(zoomAmount) || 100) / 100}`,
            }}
            onMouseMove={handleMouseMove}
            className="slider-zoom from-base-300 to-base-100 h-full w-full bg-linear-to-br transition-transform"
          />
        </>
      }
      className="compare-slider-group relative h-full"
    />
  );
};

export default SliderView;
