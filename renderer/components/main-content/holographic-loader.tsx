import { useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { lastDimmed } from "./dimmed-copy";
import { FRAGMENT, VERTEX } from "./holographic-shader";

const FRAME_MS = 1000 / 20;
const RENDER_SCALE = 0.75;
const REVEAL_MS = 2200;

const createProgram = (gl: WebGLRenderingContext) => {
  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  const corner = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  return program;
};

const sendTexture = (
  gl: WebGLRenderingContext,
  unit: number,
  source: HTMLCanvasElement,
) => {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
};

const sendPicture = (gl: WebGLRenderingContext, picture: HTMLImageElement) => {
  const small = document.createElement("canvas");
  const scale = Math.min(1, 512 / picture.naturalWidth);
  small.width = Math.max(1, Math.round(picture.naturalWidth * scale));
  small.height = Math.max(1, Math.round(picture.naturalHeight * scale));
  small.getContext("2d")!.drawImage(picture, 0, 0, small.width, small.height);

  sendTexture(gl, 0, small);
  return small;
};

function HolographicLoader({
  className,
  reveal,
}: {
  className?: string;
  reveal?: { imageUrl: string; onDone: () => void };
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const done = useRef(reveal?.onDone);
  done.current = reveal?.onDone;
  const imageUrl = reveal?.imageUrl;

  // No useEffect here, otherwise the finished picture would show for a moment before the reveal covers it.
  useLayoutEffect(() => {
    const canvas = canvasRef.current!;
    const gl = canvas.getContext("webgl", { powerPreference: "low-power" });
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const program = gl && createProgram(gl);
    if (!program || (imageUrl && still)) {
      done.current?.();
      if (!program) return;
    }
    const uniform = (name: string) => gl.getUniformLocation(program, name);
    const sizeUniform = uniform("size");
    const timeUniform = uniform("time");
    const revealUniform = uniform("revealProgress");

    gl.uniform1f(uniform("renderScale"), RENDER_SCALE);

    let frame = 0;
    let lastDraw = 0;
    let revealStart = 0;

    const draw = (now: number) => {
      const progress = revealStart
        ? Math.max(0, (now - revealStart) / REVEAL_MS)
        : 0;
      if (progress >= 1) return done.current?.();
      if (!still) frame = requestAnimationFrame(draw);
      if (!revealStart && now - lastDraw < FRAME_MS - 4) return;
      lastDraw = now;

      const { clientWidth, clientHeight } = canvas;
      const width = Math.round(clientWidth * RENDER_SCALE);
      const height = Math.round(clientHeight * RENDER_SCALE);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
      gl.uniform2f(sizeUniform, clientWidth, clientHeight);
      gl.uniform1f(timeUniform, now / 1000);
      // At 0 the shader draws the see-through loading screen. The reveal must hide the finished picture, so it never goes below 0.001.
      gl.uniform1f(revealUniform, imageUrl ? Math.max(progress, 0.001) : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const picture = new Image();
    if (imageUrl) {
      gl.uniform2f(uniform("imageSize"), 1, 1);
      gl.uniform1f(uniform("frozenWaveTime"), performance.now() / 1000);
      const blurred = lastDimmed.canvas;
      if (blurred) {
        const backdrop = document.createElement("canvas");
        backdrop.width = blurred.width;
        backdrop.height = blurred.height;
        const context = backdrop.getContext("2d")!;
        context.fillStyle =
          getComputedStyle(canvas).getPropertyValue("--background");
        context.fillRect(0, 0, backdrop.width, backdrop.height);
        context.globalAlpha = 0.4;
        context.drawImage(blurred, 0, 0);
        sendTexture(gl, 1, backdrop);
        gl.uniform1i(uniform("backdrop"), 1);
        gl.uniform2f(uniform("backdropSize"), backdrop.width, backdrop.height);
      }
      picture.onerror = () => done.current?.();
      picture.onload = () => {
        const small = sendPicture(gl, picture);
        gl.uniform2f(uniform("imageSize"), small.width, small.height);
        revealStart = performance.now();
      };
      picture.src = imageUrl;
    }
    draw(performance.now());

    return () => {
      picture.onload = null;
      picture.onerror = null;
      cancelAnimationFrame(frame);
    };
  }, [imageUrl]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className={cn("pointer-events-none size-full", className)}
    />
  );
}

export default HolographicLoader;
