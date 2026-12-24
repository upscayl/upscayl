import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

function SliderHandle() {
  return (
    <div className="group relative flex h-full w-16 cursor-ew-resize items-center justify-center">
      <span
        data-slot="slider-glass"
        className="absolute inset-y-0 w-1.5 bg-neutral-300/40 shadow-[0_0_8px_rgba(0,0,0,0.25)] backdrop-blur-md"
      />
      <span
        data-slot="slider-glass"
        className="relative flex size-16 items-center justify-center rounded-full border border-white/40 bg-black/20 text-white shadow-lg inset-shadow-sm shadow-black/25 inset-shadow-white/40 backdrop-blur-[6px] backdrop-saturate-150 transition-transform duration-200 group-hover:scale-110 group-active:scale-95"
      >
        <ChevronLeftIcon className="size-5 drop-shadow transition-transform group-hover:-translate-x-0.5" />
        <ChevronRightIcon className="size-5 drop-shadow transition-transform group-hover:translate-x-0.5" />
      </span>
    </div>
  );
}

export default SliderHandle;
