import { cn } from "@/lib/utils";
import { sanitizePath } from "@common/sanitize-path";
import { useCallback, useState } from "react";

const ImageViewer = ({
  imagePath,
  setDimensions,
  className,
  zoomAmount,
  dimmed,
  onWheel,
}: {
  imagePath: string;
  setDimensions: (dimensions: { width: number; height: number }) => void;
  className?: string;
  zoomAmount?: string;
  dimmed?: boolean;
  onWheel?: React.WheelEventHandler;
}) => {
  const [transformOrigin, setTransformOrigin] = useState("50% 50%");

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLImageElement>) => {
      if (!zoomAmount || Number(zoomAmount) <= 100) return;

      // The image itself grows while zoomed, so the cursor is measured against its parent, which does not.
      const { left, top, width, height } =
        e.currentTarget.parentElement!.getBoundingClientRect();
      const x = ((e.clientX - left) / width) * 100;
      const y = ((e.clientY - top) / height) * 100;
      setTransformOrigin(`${x}% ${y}%`);
    },
    [zoomAmount],
  );

  return (
    <div
      onWheel={onWheel}
      className="compare-slider-group relative size-full overflow-hidden"
    >
      <img
        src={"file:///" + sanitizePath(imagePath)}
        onLoad={(e: React.SyntheticEvent<HTMLImageElement>) => {
          setDimensions({
            width: e.currentTarget.naturalWidth,
            height: e.currentTarget.naturalHeight,
          });
        }}
        onMouseMove={handleMouseMove}
        onWheel={handleMouseMove}
        draggable="false"
        alt=""
        style={{
          transformOrigin,
          ["--zoom-scale" as string]: `${(Number(zoomAmount) || 100) / 100}`,
        }}
        className={cn(
          "slider-zoom size-full object-contain transition-[transform,opacity,visibility] motion-reduce:transition-none",
          // The picture fades out as slowly as the loading screen in progress-bar.tsx fades in.
          dimmed && "invisible opacity-0 duration-700",
          className,
        )}
      />
      <img
        src={"file:///" + sanitizePath(imagePath)}
        draggable="false"
        alt=""
        className="h-full object-cover"
      />
    </div>
  );
};

export default ImageViewer;
