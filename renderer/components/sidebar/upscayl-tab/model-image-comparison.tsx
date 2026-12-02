import { ReactCompareSlider } from "react-compare-slider";
import { cn } from "@/lib/utils";
import type { ModelImageComparisonProps } from "@/types/model-selection";
import { ChevronLeft, ChevronRight } from "lucide-react";

const ModelImageComparison = ({
  beforeSrc,
  afterSrc,
  beforeAlt,
  afterAlt,
  beforeLabel,
  afterLabel,
  isBeforeUnavailable,
  isAfterUnavailable,
  className,
  onPreviewUnavailable,
}: ModelImageComparisonProps) => {
  return (
    <div className={cn("relative overflow-hidden", className)}>
      <ReactCompareSlider
        changePositionOnHover
        transition="0s"
        className="h-full w-full"
        handle={
          <div className="relative flex h-full items-center justify-center">
            <div className="h-full w-0.5 bg-linear-to-b from-black/20 via-black to-black/20" />

            <div
              className={cn(
                "absolute left-1/2 flex size-8 -translate-x-1/2 items-center justify-center rounded-full",
                "border border-border/60 bg-background/60 text-foreground",
                "shadow-[inset_0_1px_0_color-mix(in_oklch,var(--foreground)_12%,transparent),0_4px_16px_color-mix(in_oklch,var(--foreground)_12%,transparent)]",
                "backdrop-blur-xl backdrop-saturate-150",
                "transition-[background-color,transform,box-shadow] duration-200 ease-out",
              )}
            >
              <ChevronLeft className="size-4" />
              <ChevronRight className="size-4" />
            </div>
          </div>
        }
        itemOne={
          <div className="relative h-full w-full">
            {isBeforeUnavailable ? (
              <div className="flex h-full items-center justify-center bg-muted/40 p-4 text-center text-sm text-muted-foreground">
                Before preview unavailable
              </div>
            ) : (
              <img
                src={beforeSrc}
                alt={beforeAlt}
                className="h-full w-full object-cover"
                onError={() => onPreviewUnavailable(beforeSrc)}
              />
            )}
            <div className="pointer-events-none absolute bottom-3 left-3 rounded-full border bg-background/85 px-2.5 py-1 text-xs font-medium">
              {beforeLabel}
            </div>
          </div>
        }
        itemTwo={
          <div className="relative h-full w-full">
            {isAfterUnavailable ? (
              <div className="flex h-full items-center justify-center bg-muted/40 p-4 text-center text-sm text-muted-foreground">
                After preview unavailable
              </div>
            ) : (
              <img
                src={afterSrc}
                alt={afterAlt}
                className="h-full w-full object-cover"
                onError={() => onPreviewUnavailable(afterSrc)}
              />
            )}
            <div className="pointer-events-none absolute right-3 bottom-3 rounded-full border bg-background/85 px-2.5 py-1 text-xs font-medium">
              {afterLabel}
            </div>
          </div>
        }
      />
    </div>
  );
};

export default ModelImageComparison;
