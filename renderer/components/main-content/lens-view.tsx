import React, { useMemo, useRef, useState } from "react";

const ZOOM_LEVEL = 4;
const PANEL_SIZE = 192; 
const LENS_SIZE = PANEL_SIZE / ZOOM_LEVEL; 

type HoverState = {
  visible: boolean;
  containerX: number;
  containerY: number;
  fractionX: number;
  fractionY: number;
  displayWidth: number;
  displayHeight: number;
};

const INITIAL_STATE: HoverState = {
  visible: false,
  containerX: 0,
  containerY: 0,
  fractionX: 0,
  fractionY: 0,
  displayWidth: 0,
  displayHeight: 0,
};

const toFileUrl = (path: string) =>
  `url("${("file:///" + path).replace(/"/g, "%22")}")`;

const LensViewer = ({
  sanitizedImagePath,
  sanitizedUpscaledImagePath,
}: {
  sanitizedImagePath: string;
  sanitizedUpscaledImagePath: string;
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const [hover, setHover] = useState<HoverState>(INITIAL_STATE);

  const handleMouseMove = (e: React.MouseEvent) => {
    const image = imageRef.current;
    const container = containerRef.current;
    if (!image || !container || !image.naturalWidth) return;

    const rect = container.getBoundingClientRect();
    const imageAspect = image.naturalWidth / image.naturalHeight;
    const containerAspect = rect.width / rect.height;
    let displayWidth: number;
    let displayHeight: number;
    if (imageAspect > containerAspect) {
      displayWidth = rect.width;
      displayHeight = rect.width / imageAspect;
    } else {
      displayHeight = rect.height;
      displayWidth = rect.height * imageAspect;
    }
    const offsetX = (rect.width - displayWidth) / 2;
    const offsetY = (rect.height - displayHeight) / 2;

    const containerX = e.clientX - rect.left;
    const containerY = e.clientY - rect.top;
    const imageX = containerX - offsetX;
    const imageY = containerY - offsetY;

    if (
      imageX < 0 ||
      imageY < 0 ||
      imageX > displayWidth ||
      imageY > displayHeight
    ) {
      setHover((prev) => ({ ...prev, visible: false }));
      return;
    }

    setHover({
      visible: true,
      containerX,
      containerY,
      fractionX: imageX / displayWidth,
      fractionY: imageY / displayHeight,
      displayWidth,
      displayHeight,
    });
  };

  const originalImage = useMemo(
    () => "file:///" + sanitizedImagePath,
    [sanitizedImagePath],
  );
  const originalBg = useMemo(
    () => toFileUrl(sanitizedImagePath),
    [sanitizedImagePath],
  );
  const upscaledBg = useMemo(
    () => toFileUrl(sanitizedUpscaledImagePath),
    [sanitizedUpscaledImagePath],
  );


  const bgWidth = hover.displayWidth * ZOOM_LEVEL;
  const bgHeight = hover.displayHeight * ZOOM_LEVEL;
  const bgX = hover.fractionX * bgWidth - PANEL_SIZE / 2;
  const bgY = hover.fractionY * bgHeight - PANEL_SIZE / 2;
  const panelStyle: React.CSSProperties = {
    backgroundSize: `${bgWidth}px ${bgHeight}px`,
    backgroundPosition: `${-bgX}px ${-bgY}px`,
    backgroundRepeat: "no-repeat",
  };

  // flip above the lens near the bottom
  const containerWidth = containerRef.current?.clientWidth ?? 0;
  const containerHeight = containerRef.current?.clientHeight ?? 0;
  const panelsWidth = PANEL_SIZE * 2;
  const panelsLeft = Math.min(
    Math.max(hover.containerX - panelsWidth / 2, 0),
    Math.max(containerWidth - panelsWidth, 0),
  );
  const belowTop = hover.containerY + LENS_SIZE / 2 + 8;
  const panelsTop =
    belowTop + PANEL_SIZE > containerHeight
      ? hover.containerY - LENS_SIZE / 2 - 8 - PANEL_SIZE
      : belowTop;

  return (
    <div className="relative flex h-full flex-col items-center">
      <div
        className="relative h-full w-full cursor-crosshair"
        ref={containerRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHover((prev) => ({ ...prev, visible: false }))}
      >
        <img
          src={originalImage}
          alt="Original"
          className="h-full w-full object-contain"
          ref={imageRef}
          draggable={false}
        />

        {hover.visible && (
          <>
            {/* Lens */}
            <div
              className="pointer-events-none absolute border border-primary bg-black/10"
              style={{
                left: hover.containerX,
                top: hover.containerY,
                width: LENS_SIZE,
                height: LENS_SIZE,
                transform: "translate(-50%, -50%)",
              }}
            />

            <div
              className="pointer-events-none absolute z-10 flex"
              style={{ left: panelsLeft, top: panelsTop }}
            >
              <div
                className="relative h-48 w-48 border border-gray-300 bg-black"
                style={{ ...panelStyle, backgroundImage: originalBg }}
              >
                <span className="absolute bottom-0 w-full bg-black/60 px-2 py-1 text-center text-xs text-white">
                  Original
                </span>
              </div>
              <div
                className="relative h-48 w-48 border border-gray-300 bg-black"
                style={{ ...panelStyle, backgroundImage: upscaledBg }}
              >
                <span className="absolute bottom-0 w-full bg-black/60 px-2 py-1 text-center text-xs text-white">
                  Upscayl AI
                </span>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default LensViewer;
