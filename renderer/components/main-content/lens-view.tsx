import React, { useMemo, useRef, useState } from "react";
import { useAtomValue } from "jotai";
import { reduceAnimationsAtom } from "@/atoms/user-settings-atom";
import { cn } from "@/lib/utils";

const LENS_SIZE = 48;
const PREVIEW_SIZE = 192;

const LensViewer = ({
  sanitizedImagePath,
  sanitizedUpscaledImagePath,
}: {
  sanitizedImagePath: string;
  sanitizedUpscaledImagePath: string;
}) => {
  const originalImageContainerRef = useRef<HTMLDivElement>(null);
  const originalImageRef = useRef<HTMLImageElement>(null);
  const reduceAnimations = useAtomValue(reduceAnimationsAtom);

  const [hover, setHover] = useState<{
    x: number;
    y: number;
    imageX: number;
    imageY: number;
    imageWidth: number;
    imageHeight: number;
  } | null>(null);

  const handleMouseMove = (e: React.MouseEvent) => {
    const image = originalImageRef.current;
    if (!image) return;

    const rect = image.getBoundingClientRect();
    const fit = Math.min(
      rect.width / image.naturalWidth,
      rect.height / image.naturalHeight,
    );
    const imageWidth = image.naturalWidth * fit;
    const imageHeight = image.naturalHeight * fit;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const imageX = x - (rect.width - imageWidth) / 2;
    const imageY = y - (rect.height - imageHeight) / 2;

    const isWithinImage =
      imageX >= 0 &&
      imageX <= imageWidth &&
      imageY >= 0 &&
      imageY <= imageHeight;

    setHover(
      isWithinImage ? { x, y, imageX, imageY, imageWidth, imageHeight } : null,
    );
  };

  const originalImage = useMemo(
    () => "file:///" + sanitizedImagePath,
    [sanitizedImagePath],
  );
  const upscaledImage = useMemo(
    () => "file:///" + sanitizedUpscaledImagePath,
    [sanitizedUpscaledImagePath],
  );

  const zoom = PREVIEW_SIZE / LENS_SIZE;
  const previewStyle = (src: string): React.CSSProperties =>
    hover
      ? {
          backgroundImage: `url("${src}")`,
          backgroundSize: `${hover.imageWidth * zoom}px ${hover.imageHeight * zoom}px`,
          backgroundPosition: `${PREVIEW_SIZE / 2 - hover.imageX * zoom}px ${PREVIEW_SIZE / 2 - hover.imageY * zoom}px`,
          width: PREVIEW_SIZE,
          height: PREVIEW_SIZE,
        }
      : {};

  return (
    <div className="relative flex h-full flex-col items-center">
      {/* Main image container */}
      <div className="relative h-full w-full cursor-crosshair">
        <img
          src={originalImage}
          alt="Original"
          className="h-full w-full object-contain"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHover(null)}
          ref={originalImageRef}
        />
        {/* Lens */}
        {hover && (
          <div
            className={cn(
              "lens-glow pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-2xl",
              reduceAnimations && "lens-glow-still",
            )}
            style={{
              left: hover.x,
              top: hover.y,
              width: LENS_SIZE,
              height: LENS_SIZE,
            }}
          />
        )}
      </div>

      {/* Enlarged views for original and upscaled images */}
      {hover && (
        <div
          className="pointer-events-none absolute flex -translate-x-1/2 gap-2"
          style={{ left: hover.x, top: hover.y + LENS_SIZE / 2 + 8 }}
        >
          {[
            { label: "Original", src: originalImage },
            { label: "Upscayl AI", src: upscaledImage },
          ].map(({ label, src }) => (
            <div
              key={label}
              className="relative overflow-hidden rounded-3xl bg-black bg-no-repeat shadow-2xl ring-1 ring-white/25"
              style={previewStyle(src)}
            >
              <span className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/65 px-3 py-1 text-xs font-medium whitespace-nowrap text-white">
                {label}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default LensViewer;
