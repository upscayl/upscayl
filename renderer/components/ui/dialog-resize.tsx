import { useRef } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";

import { dialogSizesAtom } from "@/atoms/user-settings-atom";
import { cn } from "@/lib/utils";

export type DialogResize = {
  id: string;
  minSize: { width: number; height: number };
  anchor?: "center" | "top";
};

const WINDOW_GAP = 32;

const HANDLES = [
  { x: 0, y: -1, className: "inset-x-4 top-0 h-1.5 cursor-ns-resize" },
  { x: 0, y: 1, className: "inset-x-4 bottom-0 h-1.5 cursor-ns-resize" },
  { x: -1, y: 0, className: "inset-y-4 left-0 w-1.5 cursor-ew-resize" },
  { x: 1, y: 0, className: "inset-y-4 right-0 w-1.5 cursor-ew-resize" },
  { x: -1, y: -1, className: "top-0 left-0 size-4 cursor-nwse-resize" },
  { x: 1, y: -1, className: "top-0 right-0 size-4 cursor-nesw-resize" },
  { x: -1, y: 1, className: "bottom-0 left-0 size-4 cursor-nesw-resize" },
  { x: 1, y: 1, className: "right-0 bottom-0 size-4 cursor-nwse-resize" },
];

export const useDialogSize = (resize?: DialogResize) => {
  const sizes = useAtomValue(dialogSizesAtom);
  const size = resize ? sizes[resize.id] : undefined;

  const style: React.CSSProperties | undefined = size && {
    ...size,
    maxWidth: `calc(100vw - ${WINDOW_GAP}px)`,
    maxHeight:
      resize?.anchor === "top"
        ? `calc(80vh - ${WINDOW_GAP / 2}px)`
        : `calc(100vh - ${WINDOW_GAP}px)`,
  };

  return { isResized: !!size, style };
};

export const DialogResizeHandles = ({
  id,
  minSize,
  anchor = "center",
}: DialogResize) => {
  const setSizes = useSetAtom(dialogSizesAtom);
  const start = useRef({ x: 0, y: 0, width: 0, height: 0, top: 0 });
  const isTopAnchored = anchor === "top";

  const resize = (
    e: React.PointerEvent<HTMLDivElement>,
    x: number,
    y: number,
  ) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;

    const { width, height, top } = start.current;
    const dx = (e.clientX - start.current.x) * x * 2;
    const dy = (e.clientY - start.current.y) * y * (isTopAnchored ? 1 : 2);
    const clamp = (value: number, min: number, max: number) =>
      Math.round(Math.max(min, Math.min(value, max)));

    setSizes((sizes) => ({
      ...sizes,
      [id]: {
        width: x
          ? clamp(width + dx, minSize.width, window.innerWidth - WINDOW_GAP)
          : width,
        height: y
          ? clamp(
              height + dy,
              minSize.height,
              window.innerHeight - (isTopAnchored ? top + 16 : WINDOW_GAP),
            )
          : height,
      },
    }));
  };

  return HANDLES.filter(({ y }) => !isTopAnchored || y >= 0).map(
    ({ x, y, className }) => (
      <div
        key={`${x},${y}`}
        aria-hidden
        className={cn("absolute touch-none", className)}
        onPointerDown={(e) => {
          const dialog = e.currentTarget.parentElement;
          if (e.button !== 0 || !dialog) return;

          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current = {
            x: e.clientX,
            y: e.clientY,
            width: dialog.offsetWidth,
            height: dialog.offsetHeight,
            top: dialog.offsetTop,
          };
        }}
        onPointerMove={(e) => resize(e, x, y)}
      />
    ),
  );
};
