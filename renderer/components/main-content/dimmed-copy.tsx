import { useEffect, useRef } from "react";

export const lastDimmed: { canvas?: HTMLCanvasElement } = {};

function DimmedCopy({
  imageUrl,
  keepForReveal = true,
}: {
  imageUrl: string;
  keepForReveal?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const image = new Image();
    image.onload = () => {
      const canvas = canvasRef.current;
      const context = canvas?.getContext("2d");
      if (!canvas || !context) return;
      canvas.width = 64;
      canvas.height = Math.max(
        1,
        Math.round((64 * image.naturalHeight) / image.naturalWidth),
      );
      context.filter = "blur(2px)";
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      if (keepForReveal) lastDimmed.canvas = canvas;
    };
    image.src = imageUrl;
    return () => {
      image.onload = null;
    };
  }, [imageUrl, keepForReveal]);

  return (
    <div aria-hidden className="absolute inset-0 bg-background">
      <canvas ref={canvasRef} className="size-full object-cover opacity-40" />
    </div>
  );
}

export default DimmedCopy;
