import * as SliderPrimitive from "@radix-ui/react-slider";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

type FilledSliderProps = ComponentProps<typeof SliderPrimitive.Root>;

function FilledSlider({ className, ...props }: FilledSliderProps) {
  return (
    <SliderPrimitive.Root
      data-slot="slider"
      className={cn(
        "group relative flex h-11 w-full touch-none items-center select-none",
        "cursor-ew-resize rounded-[14px]",
        "inset-shadow-sm inset-shadow-foreground/5",
        "transition-transform duration-200 ease-out",
        "active:scale-[0.98]",
        "data-disabled:pointer-events-none data-disabled:opacity-50",
        "has-focus-visible:ring-2 has-focus-visible:ring-ring/50",
        "motion-reduce:transform-none motion-reduce:transition-none",
        className,
      )}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot="slider-track"
        className={cn(
          "relative h-full w-full grow overflow-hidden rounded-[14px]",
          "bg-foreground/10",
          "shadow-inner shadow-foreground/5",
        )}
      >
        <SliderPrimitive.Range
          data-slot="slider-range"
          className="absolute h-full overflow-hidden"
        >
          <div
            className={cn(
              "absolute inset-0.5 rounded-xl",
              "bg-foreground/90",
              "shadow-sm shadow-foreground/5",
              "ring-1 ring-foreground/5 ring-inset",
              "transition-colors duration-150",
            )}
          />
        </SliderPrimitive.Range>
      </SliderPrimitive.Track>

      <SliderPrimitive.Thumb
        data-slot="slider-thumb"
        className="block h-full w-px shrink-0 outline-none"
      />
    </SliderPrimitive.Root>
  );
}

export { FilledSlider };
export type { FilledSliderProps };
