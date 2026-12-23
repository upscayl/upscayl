import { useEffect, useRef } from "react";

function DimmedCopy({ imageUrl }: { imageUrl: string }) {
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
      context.filter = "blur(2px) brightness(0.4)";
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
    };
    image.src = imageUrl;
    return () => {
      image.onload = null;
    };
  }, [imageUrl]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className="absolute inset-0 z-10 size-full bg-background object-cover"
    />
  );
}

export default DimmedCopy;
