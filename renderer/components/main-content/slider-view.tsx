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
}: {
  originalImage: string;
  upscaledImage: string;
  beforeSize: string;
  afterSize: string;
  scale: string;
  isMaximized: boolean;
  zoomAmount: string;
  afterLabel?: string;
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
            src={originalImage}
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
            src={upscaledImage}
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
      handle={<SliderHandle />}
      className="compare-slider-group relative h-full"
    />
  );
};

export default SliderView;
