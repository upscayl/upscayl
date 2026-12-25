import { ChevronUp } from "lucide-react";
import {
  EraserIcon,
  LensViewIcon,
  MaximizeIcon,
  MinimizeIcon,
  RotateCcwIcon,
  SliderViewIcon,
  useIconHover,
} from "../animated-icons";
import { Button } from "../ui/button";
import { useAtom, useAtomValue } from "jotai";
import { Separator } from "../ui/separator";
import { translationAtom } from "@/atoms/translations-atom";
import React, { useEffect, useState } from "react";
import ZoomSlider from "./zoom-slider";
import ToolbarHint from "./toolbar-hint";
import StatsOverview from "./stats-overview";
import { ToolbarInfoDrawer } from "./info-drawer";
import { cn } from "@/lib/utils";
import { AnimatePresence, motion } from "motion/react";
import { viewTypeAtom } from "@/atoms/user-settings-atom";

interface ToolBarProps {
  viewAtom: typeof viewTypeAtom;
  zoomAmount: string;
  setZoomAmount: (arg: any) => void;
  resetImagePaths?: () => void;
  children?: React.ReactNode;
  maximize: boolean;
  setMaximize?: React.Dispatch<React.SetStateAction<boolean>>;
  hasImage: boolean;
  hasUpscayledImage: boolean;
  onSendToRemoveBackground?: () => void;
  removeBackgroundBusy?: boolean;
  className?: string;
}

export default function ToolBar({
  viewAtom,
  zoomAmount,
  setZoomAmount,
  resetImagePaths,
  children: historyActions,
  maximize,
  setMaximize,
  hasImage,
  hasUpscayledImage,
  onSendToRemoveBackground,
  removeBackgroundBusy = false,
  className,
}: ToolBarProps) {
  const [preferredView, setViewType] = useAtom(viewAtom);
  const viewType = hasUpscayledImage ? preferredView : "slider";

  const [isOpen, setIsOpen] = useState(false);
  const sliderHover = useIconHover();
  const lensHover = useIconHover();
  const maximizeHover = useIconHover();
  const eraserHover = useIconHover();
  const resetHover = useIconHover();

  const t = useAtomValue(translationAtom);

  const hidden = viewType === "lens" && !isOpen;

  useEffect(() => {
    return () => setViewType("slider");
  }, [viewAtom, setViewType]);

  return (
    <>
      <AnimatePresence>
        {hidden && (
          <motion.div
            key="lens-handle"
            initial={{ opacity: 0, y: 8, x: "-50%", scale: 0.9 }}
            animate={{ opacity: 1, y: 0, x: "-50%", scale: 1 }}
            exit={{ opacity: 0, y: 8, x: "-50%", scale: 0.9 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="absolute bottom-0 left-1/2 z-30 flex h-6 w-16 items-center justify-center rounded-t-3xl bg-background"
            onMouseEnter={() => setIsOpen(true)}
          >
            <ChevronUp className="size-4" />
          </motion.div>
        )}
      </AnimatePresence>
      <motion.div
        animate={{ y: hidden ? 96 : 0 }}
        transition={{ duration: 0.2, ease: "easeOut" }}
        className={cn(
          "absolute right-0 bottom-0 left-0 z-20 flex items-center pb-8",
          className,
        )}
        onMouseLeave={() => setIsOpen(false)}
      >
        <div
          data-slot="viewport-toolbar"
          className="mx-auto inline-flex items-center gap-2 rounded-4xl border bg-popover/75 p-2 shadow-lg backdrop-blur-xl transition-transform **:data-[slot=separator]:my-auto"
        >
          {(!historyActions || hasImage) && (
            <>
              <div className="flex items-center gap-0.5 rounded-full border bg-background/40 p-0.5">
                {[
                  {
                    value: "slider" as const,
                    label: t("Slider View"),
                    Icon: SliderViewIcon,
                    hover: sliderHover,
                  },
                  {
                    value: "lens" as const,
                    label: t("Lens View"),
                    Icon: LensViewIcon,
                    hover: lensHover,
                  },
                ].map(({ value, label, Icon, hover }) => (
                  <ToolbarHint key={value} label={label}>
                    <Button
                      aria-label={label}
                      aria-pressed={viewType === value}
                      disabled={!hasUpscayledImage}
                      variant={viewType === value ? "default" : "ghost"}
                      onClick={() => setViewType(value)}
                      size="icon-sm"
                      {...hover.hoverProps}
                    >
                      <Icon ref={hover.ref} className="size-4" />
                    </Button>
                  </ToolbarHint>
                ))}
              </div>
              <Separator orientation="vertical" className="h-6 w-px shrink-0" />
              <ZoomSlider
                zoomAmount={zoomAmount}
                setZoomAmount={setZoomAmount}
                disabled={!hasImage || viewType === "lens"}
              />
              <Separator orientation="vertical" className="h-6 w-px shrink-0" />
            </>
          )}
          {setMaximize && (
            <ToolbarHint
              label={maximize ? t("Exit full screen") : t("Full screen")}
            >
              <Button
                disabled={!hasImage}
                variant="outline"
                size="icon"
                className="group"
                aria-label={maximize ? t("Exit full screen") : t("Full screen")}
                onClick={() => setMaximize((prev) => !prev)}
                {...maximizeHover.hoverProps}
              >
                {maximize ? (
                  <MinimizeIcon ref={maximizeHover.ref} className="size-4" />
                ) : (
                  <MaximizeIcon ref={maximizeHover.ref} className="size-4" />
                )}
              </Button>
            </ToolbarHint>
          )}
          <ToolbarInfoDrawer label={t("Your activity")}>
            <StatsOverview />
          </ToolbarInfoDrawer>
          {onSendToRemoveBackground && (
            <ToolbarHint
              label={
                removeBackgroundBusy
                  ? t("Finish the current job first")
                  : t("Send to Remove Background")
              }
            >
              <Button
                {...eraserHover.hoverProps}
                variant="outline"
                size="icon"
                disabled={removeBackgroundBusy}
                aria-label={t("Send to Remove Background")}
                onClick={onSendToRemoveBackground}
              >
                <EraserIcon ref={eraserHover.ref} className="size-4" />
              </Button>
            </ToolbarHint>
          )}
          <Separator orientation="vertical" className="h-6 w-px shrink-0" />

          {historyActions}

          {resetImagePaths && (
            <ToolbarHint label={t("Reset Image")}>
              <Button
                {...resetHover.hoverProps}
                disabled={!hasImage}
                variant="destructive"
                size="icon"
                onClick={resetImagePaths}
                aria-label={t("Reset Image")}
              >
                <RotateCcwIcon ref={resetHover.ref} className="size-4" />
              </Button>
            </ToolbarHint>
          )}
        </div>
      </motion.div>
    </>
  );
}
