import { MinusIcon, PlusIcon } from "lucide-react";
import { SearchPlusIcon, useIconHover } from "../animated-icons";
import { Button } from "../ui/button";
import { FilledSlider } from "../ui/filled-slider";
import { Popover, PopoverTrigger, PopoverContent } from "../ui/popover";
import React from "react";
import { useAtomValue } from "jotai";
import { translationAtom } from "@/atoms/translations-atom";
import ToolbarHint from "./toolbar-hint";
import { cn } from "@/lib/utils";

interface ZoomSliderProps {
  zoomAmount: string;
  setZoomAmount: React.Dispatch<React.SetStateAction<string>>;
  disabled?: boolean;
}

const DEFAULT_VALUE = "100";

export default function ZoomSlider({
  zoomAmount,
  setZoomAmount,
  disabled,
}: ZoomSliderProps) {
  const t = useAtomValue(translationAtom);
  const zoomHover = useIconHover();
  const increment = () =>
    setZoomAmount((prev) => `${Math.min(parseInt(prev) + 50, 1000)}`);

  const decrement = () =>
    setZoomAmount((prev) => `${Math.max(parseInt(prev) - 50, 100)}`);

  return (
    <Popover>
      <ToolbarHint label={t("Zoom")}>
        <PopoverTrigger disabled={disabled} asChild>
          <Button
            aria-label={t("Zoom")}
            size="icon"
            variant={zoomAmount > "100" ? "default" : "outline"}
            className="gap-0"
            {...zoomHover.hoverProps}
          >
            <SearchPlusIcon ref={zoomHover.ref} className="size-4" />
          </Button>
        </PopoverTrigger>
      </ToolbarHint>
      <PopoverContent>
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
