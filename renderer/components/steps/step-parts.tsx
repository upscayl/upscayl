import React from "react";
import {
  ChevronRightIcon,
  FoldersIcon,
  useIconHover,
} from "@/components/animated-icons";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import GallerySend from "@/components/icons/gallery-send";
import { cn } from "@/lib/utils";
import useTranslation from "@/components/hooks/use-translation";

export function formatFileSize(bytes: number, decimals = 1): string {
  if (bytes === 0) return "0 B";

  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );

  const size = bytes / Math.pow(1024, index);

  return `${Number(size.toFixed(decimals))} ${units[index]}`;
}

export const Step = ({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) => (
  <div className={cn("animate-step-in flex flex-col gap-3", className)}>
    {children}
  </div>
);

export const StepHeading = ({
  step,
  title,
  children,
}: {
  step: string;
  title: string;
  children?: React.ReactNode;
}) => (
  <div className="step-heading flex items-center gap-2 text-base">
    <span className="max-w-full rounded-lg bg-foreground/10 px-2 leading-snug font-medium wrap-break-word">
      {step}
    </span>
    <h3 className="font-medium">{title}</h3>
    {children}
  </div>
);

export const StepDropzone = ({
  isDragging,
  title,
  subtitle,
  collapsed = false,
  className,
  onMouseEnter,
  onMouseLeave,
  ...props
}: React.ComponentProps<"button"> & {
  collapsed?: boolean;
  isDragging: boolean;
  title: string;
  subtitle: string;
}) => {
  const galleryHover = useIconHover();

  return (
    <button
      type="button"
      {...props}
      onMouseEnter={(event) => {
        onMouseEnter?.(event);
        galleryHover.hoverProps.onMouseEnter();
      }}
      onMouseLeave={(event) => {
        onMouseLeave?.(event);
        galleryHover.hoverProps.onMouseLeave();
      }}
      className={cn(
        "group flex h-42 w-full flex-col items-center justify-center",
        "gap-3 rounded-3xl border border-dashed px-5 text-center",
        "transition-all duration-200",
        "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        isDragging
          ? "border-primary bg-primary/5"
          : "border-border bg-foreground/4 hover:border-primary/50 hover:bg-muted/80",
        collapsed && "h-11 flex-row gap-2 rounded-2xl",
        className,
      )}
    >
      <GallerySend
        ref={galleryHover.ref}
        className={cn(
          "size-10 shrink-0 text-muted-foreground transition-colors",
          "group-hover:text-foreground",
          collapsed && "size-5",
          isDragging && "text-primary",
        )}
        strokeWidth={1.65}
      />

      <div className="flex min-w-0 flex-col items-center gap-1">
        <span className="max-w-full truncate text-sm font-semibold tracking-tight">
          {title}
        </span>

        {!collapsed && (
          <span className="text-xs text-muted-foreground">{subtitle}</span>
        )}
      </div>

      {!collapsed && (
        <div className="flex items-center gap-1.5 rounded-full border border-border/60 bg-background/60 px-3 py-1">
          <span className="text-[11px] font-medium tracking-wide text-muted-foreground">
            PNG
          </span>
          <span className="text-muted-foreground/40">·</span>
          <span className="text-[11px] font-medium tracking-wide text-muted-foreground">
            JPG
          </span>
          <span className="text-muted-foreground/40">·</span>
          <span className="text-[11px] font-medium tracking-wide text-muted-foreground">
            WEBP
          </span>
        </div>
      )}
    </button>
  );
};

export const SelectedImageCard = ({
  src,
  name,
  width,
  height,
  fileSize,
  compact = false,
  className,
}: {
  src: string;
  name: string;
  width?: number | null;
  height?: number | null;
  fileSize: number | null;
  compact?: boolean;
  className?: string;
}) => (
  <div
    className={cn(
      "flex items-center gap-2 rounded-2xl border border-foreground/6 bg-foreground/4 p-2",
      className,
    )}
  >
    <img
      src={src}
      alt=""
      className={cn(
        "size-16 shrink-0 rounded-xl object-cover",
        compact && "[@media(max-height:1011px)]:size-12",
      )}
    />
    <div className="min-w-0 space-y-1 text-xs">
      <p className="truncate font-medium">{name}</p>
      {width && height ? (
        <p
          className={cn(
            "text-muted-foreground",
            compact && "[@media(max-height:1011px)]:hidden",
          )}
        >
          {width} × {height} px
        </p>
      ) : null}
      {fileSize !== null && (
        <p
          className={cn(
            "mt-auto text-muted-foreground",
            compact && "[@media(max-height:1011px)]:hidden",
          )}
        >
          {formatFileSize(fileSize)}
        </p>
      )}
      {compact && (
        <p className="hidden truncate text-muted-foreground [@media(max-height:1011px)]:block">
          {[
            width && height ? `${width} × ${height} px` : null,
            fileSize !== null ? formatFileSize(fileSize) : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
    </div>
  </div>
);

export const OutputFolderButton = ({
  path,
  emptyHint = "",
  onClick,
  className,
}: {
  className?: string;
  path: string | null | undefined;
  emptyHint?: string;
  onClick: () => void;
}) => {
  const t = useTranslation();
  const outputHover = useIconHover();
  const chevronHover = useIconHover();

  const outputParts = path?.split(/[\\/]/).filter(Boolean) ?? [];
  const outputFolderName = outputParts.at(-1) ?? path;
  let outputHint = "";
  if (path && outputFolderName) {
    outputHint = path.slice(0, path.lastIndexOf(outputFolderName) - 1);
  } else {
    outputHint = emptyHint;
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="outline"
          className={cn(
            "h-auto w-full min-w-0 justify-start gap-3 rounded-2xl border border-foreground/6 bg-foreground/4 bg-clip-border p-2 pr-3 text-left text-secondary-foreground hover:border-foreground/10 hover:bg-foreground/5",
            className,
          )}
          onClick={onClick}
          onMouseEnter={() => {
            outputHover.hoverProps.onMouseEnter();
            chevronHover.hoverProps.onMouseEnter();
          }}
          onMouseLeave={() => {
            outputHover.hoverProps.onMouseLeave();
            chevronHover.hoverProps.onMouseLeave();
          }}
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-foreground/10">
            <FoldersIcon ref={outputHover.ref} className="size-4" />
          </span>

          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="truncate font-semibold text-foreground">
              {outputFolderName || t("Choose Folder")}
            </span>
            {outputHint && (
              <span className="truncate text-xs font-normal text-muted-foreground">
                {outputHint}
              </span>
            )}
          </span>

          <ChevronRightIcon
            ref={chevronHover.ref}
            className="size-4 shrink-0 text-muted-foreground"
          />
        </Button>
      </TooltipTrigger>
      {path && <TooltipContent className="break-all">{path}</TooltipContent>}
    </Tooltip>
  );
};

export const glassButtonPointerProps = {
  onPointerMove: (event: React.PointerEvent<HTMLButtonElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const horizontalPosition =
      (event.clientX - bounds.left) / bounds.width - 0.5;
    const verticalPosition = (event.clientY - bounds.top) / bounds.height - 0.5;
    const style = event.currentTarget.style;
    style.setProperty("--glass-x", `${event.clientX - bounds.left}px`);
    style.setProperty("--glass-y", `${event.clientY - bounds.top}px`);
    style.setProperty("--tilt-x", `${verticalPosition * -8}deg`);
    style.setProperty("--tilt-y", `${horizontalPosition * 10}deg`);
    style.setProperty("--skew-x", `${horizontalPosition * -1.5}deg`);
  },
  onPointerLeave: (event: React.PointerEvent<HTMLButtonElement>) => {
    const style = event.currentTarget.style;
    style.setProperty("--glass-x", "50%");
    style.setProperty("--glass-y", "50%");
    style.setProperty("--tilt-x", "0deg");
    style.setProperty("--tilt-y", "0deg");
    style.setProperty("--skew-x", "0deg");
  },
};

export const StepActionButton = ({
  className,
  ...props
}: React.ComponentProps<typeof Button>) => (
  <Button
    className={cn("upscayl-button", className)}
    {...glassButtonPointerProps}
    {...props}
  />
);
