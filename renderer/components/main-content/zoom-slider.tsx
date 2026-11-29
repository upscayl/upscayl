import { ChevronDown, MinusIcon, PlusIcon } from "lucide-react";
import { Button } from "../ui/button";
import { FilledSlider } from "../ui/filled-slider";
import { Popover, PopoverTrigger, PopoverContent } from "../ui/popover";
import { ViewType } from "@/atoms/user-settings-atom";
import React, { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/utils";

interface ZoomSliderProps {
  viewType: ViewType;
  zoomAmount: string;
  setZoomAmount: React.Dispatch<React.SetStateAction<string>>;
}

const DEFAULT_VALUE = "100";

export default function ZoomSlider({
  viewType,
  zoomAmount,
  setZoomAmount,
}: ZoomSliderProps) {
  const [open, setOpen] = useState(false);
  const increment = () =>
    setZoomAmount((prev) => `${Math.min(parseInt(prev) + 50, 1000)}`);

  const decrement = () =>
    setZoomAmount((prev) => `${Math.max(parseInt(prev) - 50, 100)}`);

  return (
    <Popover onOpenChange={setOpen}>
      <PopoverTrigger
        className="ml-auto"
        disabled={viewType === "lens"}
        asChild
      >
        <Button variant="outline" className="gap-0">
          <span>Zoom</span>

          <AnimatePresence initial={false}>
            {!open && (
              <motion.span
                initial={{ width: 0, opacity: 0, x: -4 }}
                animate={{ width: "auto", opacity: 1, x: 0 }}
                exit={{ width: 0, opacity: 0, x: -4 }}
                transition={{
                  duration: 0.2,
                  ease: [0.25, 1, 0.5, 1],
                }}
                className="inline-flex overflow-hidden whitespace-nowrap"
              >
                <span className="pl-1 tabular-nums">{zoomAmount}%</span>
              </motion.span>
            )}
          </AnimatePresence>

          <motion.span
            animate={{ rotate: open ? 180 : 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="ml-2 inline-flex shrink-0"
          >
            <ChevronDown />
          </motion.span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="mr-6">
        <div className="inline-flex items-center justify-between gap-3">
          <Button
            size="sm"
            variant="destructive"
            onClick={() => setZoomAmount(DEFAULT_VALUE)}
          >
            Reset
          </Button>
          <div className="space-x-1">
            <Button variant="outline" size="icon-sm" onClick={decrement}>
              <MinusIcon />
            </Button>
            <Button variant="outline" size="icon-sm" onClick={increment}>
              <PlusIcon />
            </Button>
          </div>
        </div>
        <div className="relative">
          <FilledSlider
            min={100}
            max={1000}
            step={10}
            value={[parseInt(zoomAmount)]}
            onValueChange={(value) => {
              setZoomAmount(value[0].toString());
              localStorage.setItem("zoomAmount", value[0].toString());
            }}
          />
          <div
            className={cn(
              "pointer-events-none absolute inset-0 z-10",
              "inline-flex w-full items-center gap-1 px-3",
              "font-medium text-white mix-blend-difference",
            )}
          >
            <b>Zoom</b>
            <span className="ms-auto tabular-nums">{zoomAmount}</span>
            <b>%</b>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
