import { useCallback, useState } from "react";
import { ReactCompareSlider } from "react-compare-slider";
import useTranslation from "../hooks/use-translation";
import ComparisonCard from "./comparison-card";
import SliderHandle from "./slider-handle";

const SliderView = ({
  originalImage,
  upscaledImage,
  beforeSize,
  afterSize,
  scale,
  isMaximized,
  zoomAmount,
  afterLabel,
  onWheel,
}: {
  originalImage: string;
  upscaledImage: string;
  beforeSize: string;
  afterSize: string;
  scale: string;
  isMaximized: boolean;
  zoomAmount: string;
  afterLabel?: string;
  onWheel?: React.WheelEventHandler;
}) => {
  const t = useTranslation();
  const upscayledLabel = afterLabel ?? t("Upscayled");

  const [backgroundPosition, setBackgroundPosition] = useState("0% 0%");

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    // The image itself grows while zoomed, so the cursor is measured against its parent, which does not.
    const { left, top, width, height } =
      e.currentTarget.parentElement!.getBoundingClientRect();
    const x = ((e.clientX - left) / width) * 100;
    const y = ((e.clientY - top) / height) * 100;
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
            src={originalImage}
            alt={t("Original")}
            onMouseMove={handleMouseMove}
            onWheel={handleMouseMove}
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
            src={upscaledImage}
            alt={upscayledLabel}
            style={{
              objectFit: "contain",
              backgroundPosition: "0% 0%",
              transformOrigin: backgroundPosition,
              ["--zoom-scale" as string]: `${(Number(zoomAmount) || 100) / 100}`,
            }}
            onMouseMove={handleMouseMove}
            onWheel={handleMouseMove}
            className="slider-zoom from-base-300 to-base-100 h-full w-full bg-linear-to-br transition-transform"
          />
        </>
      }
      handle={<SliderHandle />}
      onWheel={onWheel}
      className="compare-slider-group relative h-full"
    />
  );
};

export default SliderView;
