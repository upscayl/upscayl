"use client";

import {
  ColorPicker as ArkColorPicker,
  parseColor,
} from "@ark-ui/react/color-picker";
import { Portal } from "@ark-ui/react/portal";
import { PipetteIcon } from "lucide-react";
import type React from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

type ColorPickerProps = Omit<
  React.ComponentProps<typeof ArkColorPicker.Root>,
  "defaultValue" | "value"
> & { value: string };

export const ColorPicker = ({
  value,
  className,
  children,
  ...props
}: ColorPickerProps) => (
  <ArkColorPicker.Root
    className={cn("group/color-picker flex w-fit gap-2", className)}
    data-slot="color-picker"
    lazyMount
    unmountOnExit
    value={parseColor(value)}
    {...props}
  >
    {children}
    <ArkColorPicker.HiddenInput aria-hidden="true" />
  </ArkColorPicker.Root>
);

export const ColorPickerTrigger = ArkColorPicker.Trigger;

export const ColorPickerContent = ({
  className,
  ...props
}: React.ComponentProps<typeof ArkColorPicker.Content>) => (
  <Portal>
    <ArkColorPicker.Positioner data-slot="color-picker-positioner">
      <ArkColorPicker.Content
        className={cn(
          "z-50 flex w-64 flex-col gap-3 p-3",
          "rounded-lg border bg-popover text-popover-foreground shadow-md",
          "origin-(--transform-origin) outline-none",
          "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
          "data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95",
          "motion-reduce:animate-none!",
          className,
        )}
        data-slot="color-picker-content"
        {...props}
      />
    </ArkColorPicker.Positioner>
  </Portal>
);

export const ColorPickerSlider = ({
  className,
  children,
  ...props
}: React.ComponentProps<typeof ArkColorPicker.ChannelSlider>) => (
  <ArkColorPicker.ChannelSlider
    className={cn(
      "relative flex touch-none items-center select-none",
      "data-[orientation=horizontal]:h-3 data-[orientation=horizontal]:w-full",
      "data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-32 data-[orientation=vertical]:w-3 data-[orientation=vertical]:flex-col",
      "group-data-disabled/color-picker:pointer-events-none group-data-disabled/color-picker:opacity-50",
      className,
    )}
    data-slot="color-picker-channel-slider"
    {...props}
  >
    {children}

    <ArkColorPicker.ChannelSliderTrack
      className="grow overflow-hidden rounded-full data-[orientation=horizontal]:h-3 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-3"
      data-slot="color-picker-channel-slider-track"
    />
    <ArkColorPicker.ChannelSliderThumb
      className="origin-start relative size-4 shrink-0 -translate-1/2 rounded-full border-2 border-white bg-white shadow-sm ring-1 ring-black/10 outline-none focus-visible:ring-2 focus-visible:ring-ring data-[orientation=vertical]:origin-bottom dark:border-background dark:ring-white/20"
      data-slot="color-picker-channel-slider-thumb"
    />
  </ArkColorPicker.ChannelSlider>
);

export const ColorPickerEyeDropperTrigger = ({
  variant = "outline",
  size = "icon-sm",
  "aria-label": ariaLabel = "Sample color",
  children,
  ...props
}: React.ComponentProps<typeof ArkColorPicker.EyeDropperTrigger> &
  Pick<React.ComponentProps<typeof Button>, "size" | "variant">) => (
  <ArkColorPicker.EyeDropperTrigger
    data-slot="color-picker-eye-dropper"
    {...props}
    asChild
  >
    <Button aria-label={ariaLabel} size={size} variant={variant}>
      {children ?? <PipetteIcon aria-hidden="true" />}
    </Button>
  </ArkColorPicker.EyeDropperTrigger>
);

export const ColorPickerArea = ({
  className,
  children,
  ...props
}: React.ComponentProps<typeof ArkColorPicker.Area>) => (
  <ArkColorPicker.Area
    className={cn(
      "relative h-40 w-full touch-none overflow-hidden rounded-md border border-border",
      className,
    )}
    data-slot="color-picker-area"
    {...props}
  >
    <ArkColorPicker.AreaBackground
      className="size-full rounded-[inherit]"
      data-slot="color-picker-area-background"
    />

    {children}
  </ArkColorPicker.Area>
);

export const ColorPickerAreaThumb = ({
  className,
  ...props
}: React.ComponentProps<typeof ArkColorPicker.AreaThumb>) => (
  <ArkColorPicker.AreaThumb
    className={cn(
      "size-4 rounded-full border-2 border-white shadow-sm ring-1 ring-black/10",
      "dark:border-background dark:ring-white/20",
      "outline-none data-disabled:pointer-events-none data-disabled:opacity-64",
      className,
    )}
    data-slot="color-picker-area-thumb"
    {...props}
  />
);

export const ColorPickerInput = (
  props: Partial<React.ComponentProps<typeof ArkColorPicker.ChannelInput>>,
) => (
  <ArkColorPicker.ChannelInput
    channel="hex"
    data-slot="color-picker-input"
    {...props}
  />
);
