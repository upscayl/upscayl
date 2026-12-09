"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  FileImageIcon as AnimatedFileImageIcon,
  ShieldCheckIcon as AnimatedShieldCheckIcon,
  SparklesIcon as AnimatedSparklesIcon,
  useIconHover,
} from "@/components/animated-icons";
import { toast } from "sonner";
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  DownloadIcon,
  EyeIcon,
  ImageOffIcon,
  LoaderCircleIcon,
  PlusIcon,
  RefreshCwIcon,
  SparklesIcon,
  UploadIcon,
  XIcon,
} from "lucide-react";
import { ELECTRON_COMMANDS } from "@common/electron-commands";
import {
  RemoveBackgroundDone,
  RemoveBackgroundError,
  RemoveBackgroundProgress,
} from "@common/types/types";
import { VALID_IMAGE_FORMATS } from "@/lib/valid-formats";
import { sanitizePath } from "@common/sanitize-path";
import getFilenameFromPath from "@common/get-file-name";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import useTranslation from "../hooks/use-translation";

export type RemoveBackgroundStatus =
  | "empty"
  | "ready"
  | "processing"
  | "complete"
  | "error";
type RemoveBackgroundStage = "decode" | "inference" | "encode";

const stageOrder: RemoveBackgroundStage[] = ["decode", "inference", "encode"];

// Frosted glass panel used by the empty-state drop zone and feature tiles.
const GLASS_SURFACE =
  "border border-foreground/10 bg-gradient-to-b from-foreground/[0.06] to-foreground/[0.02] shadow-sm shadow-foreground/5 backdrop-blur-xl";

// Raised tile that sits inside a glass panel.
const GLASS_CHIP =
  "rounded-2xl border border-foreground/15 bg-gradient-to-b from-foreground/[0.12] to-foreground/[0.04] shadow-sm";

const DotPattern = ({ className }: { className?: string }) => (
  <div
    aria-hidden="true"
    className={cn(
      "pointer-events-none absolute [background-image:radial-gradient(currentColor_1px,transparent_1px)] [background-size:14px_14px] text-foreground/10 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]",
      className,
    )}
  />
);

const formatBytes = (bytes: number | null) => {
  if (!bytes || bytes < 1) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const imageUrl = (filePath: string) =>
  filePath ? `file:///${sanitizePath(filePath)}` : "";

// An image sent here from another tool. `id` changes on every send so the
// same path can be sent twice in a row.
export type RemoveBackgroundIncoming = { path: string; id: number };

type RemoveBackgroundProps = {
  incoming?: RemoveBackgroundIncoming | null;
  onSendToUpscayl?: (path: string) => void;
  upscaylBusy?: boolean;
  onStatusChange?: (status: RemoveBackgroundStatus) => void;
};

const RemoveBackground = ({
  incoming,
  onSendToUpscayl,
  upscaylBusy = false,
  onStatusChange,
}: RemoveBackgroundProps) => {
  const dropFileRef = useRef<HTMLDivElement>(null);

  // Point the drop zone face's eyes toward the dragged file.
  const lookAtPointer = (x: number, y: number) => {
    const el = dropFileRef.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const dx = x - (box.left + box.width / 2);
    const dy = y - (box.top + box.height / 2);
    const distance = Math.hypot(dx, dy) || 1;
    const reach = Math.min(distance / 60, 1) * 4; // pupil stays inside the eye
    el.style.setProperty("--look-x", `${(dx / distance) * reach}px`);
    el.style.setProperty("--look-y", `${(dy / distance) * reach}px`);
    // 0 when 220px or more away, 1 when on top of the face.
    const open = Math.max(0, 1 - distance / 220);
    el.style.setProperty("--mouth-open", open.toFixed(3));
  };
  const resetLook = () => {
    const el = dropFileRef.current;
    if (!el) return;
    for (const name of ["--look-x", "--look-y", "--mouth-open"]) {
      el.style.removeProperty(name);
    }
  };
  // One hover hook per feature tile; keep in sync with the tile list below.
  const tileHovers = [useIconHover(), useIconHover(), useIconHover()];
  const t = useTranslation();
  const [status, setStatus] = useState<RemoveBackgroundStatus>("empty");
  const [inputPath, setInputPath] = useState("");
  const [resultPath, setResultPath] = useState("");
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [fileSize, setFileSize] = useState<number | null>(null);
  const [stage, setStage] = useState<RemoveBackgroundStage | null>(null);
  const [error, setError] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const cancelRequested = useRef(false);
  // Latest path asked for. Lets a slow import notice it was superseded.
  const latestImportPath = useRef("");

  const filename = useMemo(
    () => getFilenameFromPath(inputPath) || t("No image selected"),
    [inputPath, t],
  );
  const previewPath =
    status === "complete" && !showOriginal ? resultPath : inputPath;
  const previewAlt =
    status === "complete" && !showOriginal
      ? t("Background removed preview")
      : t("Original image preview");

  // Returns true when the image was accepted and is ready to process.
  const importImage = async (path: string): Promise<boolean> => {
    if (!path) return false;

    if (status === "processing") {
      window.electron.send(ELECTRON_COMMANDS.REMOVE_BACKGROUND_STOP);
    }

    const extension = path.split(".").pop()?.toLowerCase() ?? "";
    if (
      !VALID_IMAGE_FORMATS.includes(
        extension as (typeof VALID_IMAGE_FORMATS)[number],
      )
    ) {
      setStatus("error");
      setError(
        t(
          "This image format is not supported. Choose a PNG, JPG, JPEG, JFIF, or WEBP image.",
        ),
      );
      return false;
    }

    latestImportPath.current = path;
    setInputPath(path);
    setResultPath("");
    setDimensions({ width: 0, height: 0 });
    setStatus("ready");
    setStage(null);
    setError("");
    setShowOriginal(false);
    cancelRequested.current = false;

    try {
      const size = await window.electron.invoke(
        ELECTRON_COMMANDS.GET_FILE_SIZE,
        path,
      );
      setFileSize(typeof size === "number" ? size : null);
    } catch {
      setFileSize(null);
    }
    // A newer import or a reset replaced this one while the size lookup ran.
    return latestImportPath.current === path;
  };

  // Load an image handed over from the upscale tool and start removing its
  // background right away, so one click does the whole handoff.
  useEffect(() => {
    if (!incoming?.path) return;
    const path = incoming.path;
    void importImage(path).then((ready) => {
      if (ready) startProcessing(path);
    });
    // Only react to a new send, not to importImage being recreated.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming?.id]);

  useEffect(() => {
    onStatusChange?.(status);
  }, [status, onStatusChange]);

  const browseForImage = async () => {
    const path = await window.electron.invoke(ELECTRON_COMMANDS.SELECT_FILE);
    if (typeof path === "string") await importImage(path);
  };

  const handleDrop = async (event: React.DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setIsDragging(false);
    resetLook();
    const file = event.dataTransfer.files[0];
    const path = file ? window.electron.getPathForFile(file) : "";
    if (!path) return;

    const pathType = await window.electron.invoke(
      ELECTRON_COMMANDS.GET_DROPPED_PATH_TYPE,
      path,
    );
    if (pathType !== "file") {
      setStatus("error");
      setError(
        t("Drop one image file at a time. Folders are not supported here."),
      );
      return;
    }
    await importImage(path);
  };

  // `path` lets a freshly imported image start before `inputPath` state updates.
  const startProcessing = (path: string = inputPath) => {
    if (!path || status === "processing") return;
    cancelRequested.current = false;
    setStatus("processing");
    setStage("decode");
    setError("");
    setResultPath("");
    window.electron.send(ELECTRON_COMMANDS.REMOVE_BACKGROUND, {
      inputPath: path,
    });
  };

  const cancelProcessing = () => {
    cancelRequested.current = true;
    window.electron.send(ELECTRON_COMMANDS.REMOVE_BACKGROUND_STOP);
    setStatus("ready");
    setStage(null);
  };

  const reset = () => {
    if (status === "processing")
      window.electron.send(ELECTRON_COMMANDS.REMOVE_BACKGROUND_STOP);
    latestImportPath.current = "";
    setStatus("empty");
    setInputPath("");
    setResultPath("");
    setDimensions({ width: 0, height: 0 });
    setFileSize(null);
    setStage(null);
    setError("");
    setShowOriginal(false);
  };

  const replaceImage = async () => {
    if (!resultPath) return;
    const nextPath = resultPath;
    const resultDimensions = dimensions;
    await importImage(nextPath);
    setDimensions(resultDimensions);
    toast(t("Image replaced"), {
      description: t("The transparent PNG is now your working image."),
    });
  };

  const exportImage = async () => {
    if (!resultPath) return;
    try {
      const exportPath = await window.electron.invoke(
        ELECTRON_COMMANDS.EXPORT_REMOVE_BACKGROUND,
        {
          sourcePath: resultPath,
          defaultName: filename,
        },
      );
      if (exportPath) {
        toast(t("Image exported"), {
          description: t("Saved as a transparent PNG."),
        });
      }
    } catch (exportError) {
      toast(t("Export failed"), {
        description:
          exportError instanceof Error
            ? exportError.message
            : String(exportError),
      });
    }
  };

  useEffect(() => {
    const onProgress = (_event: unknown, payload: RemoveBackgroundProgress) => {
      if (
        cancelRequested.current ||
        !payload?.stage ||
        !stageOrder.includes(payload.stage)
      )
        return;
      setStatus("processing");
      setStage(payload.stage);
    };
    const onDone = (_event: unknown, payload: RemoveBackgroundDone) => {
      if (cancelRequested.current || !payload?.outputPath) return;
      setResultPath(payload.outputPath);
      setDimensions({ width: payload.width, height: payload.height });
      setStage(null);
      setStatus("complete");
      setShowOriginal(false);
      cancelRequested.current = false;
    };
    const onError = (_event: unknown, payload: RemoveBackgroundError) => {
      if (cancelRequested.current && payload?.message?.includes("cancelled")) {
        cancelRequested.current = false;
        return;
      }
      setStatus("error");
      setStage(null);
      setError(
        payload?.message || t("Background removal failed. Try another image."),
      );
      cancelRequested.current = false;
    };

    window.electron.on(
      ELECTRON_COMMANDS.REMOVE_BACKGROUND_PROGRESS,
      onProgress,
    );
    window.electron.on(ELECTRON_COMMANDS.REMOVE_BACKGROUND_DONE, onDone);
    window.electron.on(ELECTRON_COMMANDS.REMOVE_BACKGROUND_ERROR, onError);

    return () => {
      window.electron.off(
        ELECTRON_COMMANDS.REMOVE_BACKGROUND_PROGRESS,
        onProgress,
      );
      window.electron.off(ELECTRON_COMMANDS.REMOVE_BACKGROUND_DONE, onDone);
      window.electron.off(ELECTRON_COMMANDS.REMOVE_BACKGROUND_ERROR, onError);
      window.electron.send(ELECTRON_COMMANDS.REMOVE_BACKGROUND_STOP);
    };
  }, [t]);

  return (
    <section className="flex size-full min-h-0 flex-col overflow-hidden rounded-4xl border bg-secondary glass-panel">
      <header className="flex shrink-0 items-center justify-between gap-4 px-5 pt-5 pb-2 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-full border border-foreground/10 bg-foreground/10 shadow-sm backdrop-blur-xl">
            <ImageOffIcon className="size-5" aria-hidden="true" />
          </div>
          <h2 className="text-lg font-semibold tracking-tight">
            {t("Remove Background")}
          </h2>
        </div>
        {status !== "empty" && (
          <Button
            variant="outline"
            onClick={reset}
            disabled={status === "processing"}
          >
            <RefreshCwIcon aria-hidden="true" />
            {t("Start over")}
          </Button>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
        {status === "empty" ? (
          <div className="mx-auto flex h-full max-w-5xl flex-col justify-center gap-3 py-2">
            <button
              type="button"
              onClick={() => void browseForImage()}
              aria-label={t("Drop an image")}
              onDragEnter={(event) => {
                event.preventDefault();
                setIsDragging(true);
              }}
              onDragOver={(event) => {
                event.preventDefault();
                lookAtPointer(event.clientX, event.clientY);
              }}
              onDragLeave={(event) => {
                event.preventDefault();
                // Ignore leaves into child elements; only reset when the pointer exits the zone.
                if (event.currentTarget.contains(event.relatedTarget as Node)) return;
                setIsDragging(false);
                resetLook();
              }}
              onDrop={(event) => void handleDrop(event)}
              className={cn(
                "group relative flex min-h-80 items-center justify-between overflow-hidden rounded-3xl px-8 text-left transition-all duration-200 sm:px-12 [&_*]:pointer-events-none",
                GLASS_SURFACE,
                isDragging
                  ? "is-dragging scale-[1.01] border-primary/60 bg-primary/5"
                  : "hover:border-foreground/20",
              )}
            >
              <DotPattern className="right-0 bottom-0 h-3/4 w-1/2" />
              {isDragging && (
                <span
                  aria-hidden="true"
                  className="drop-ring absolute inset-2 rounded-[1.25rem] border-2 border-dashed border-primary/50"
                />
              )}
              <div className="relative max-w-sm">
                <span className="block text-2xl font-semibold tracking-tight sm:text-3xl">
                  {isDragging ? t("Drop an image here") : t("Drop an image")}
                </span>
                <span className="mt-2 block text-sm text-muted-foreground">
                  {t("or click to browse from your computer")}
                </span>
                <span className="mt-1 block text-xs text-muted-foreground/70">
                  PNG · JPG · JPEG · WEBP
                </span>
              </div>

              <div className="relative mr-16 hidden sm:block">
                <div ref={dropFileRef} className="drop-file relative h-[136px] w-24 drop-shadow-sm transition-transform duration-200 group-hover:-translate-y-1">
                  {/* File sheet with a folded top-right corner */}
                  <svg
                    viewBox="0 0 96 136"
                    className="absolute inset-0 size-full"
                    aria-hidden="true"
                  >
                    <path
                      d="M16 0H64L96 32V120A16 16 0 0 1 80 136H16A16 16 0 0 1 0 120V16A16 16 0 0 1 16 0Z"
                      className="file-sheet fill-foreground/10 stroke-foreground/15"
                      strokeWidth="1.5"
                    />
                    <path
                      d="M64 0V22A10 10 0 0 0 74 32H96"
                      className="file-fold fill-foreground/10 stroke-foreground/15"
                      strokeWidth="1.5"
                      strokeLinejoin="round"
                    />
                    {/* Easter egg: while a file is dragged over, the sheet turns into a hungry face. */}
                    <g className="drop-face">
                      {/* Googly eyes: pupils roll toward the dragged file via --look-x / --look-y. */}
                      <g className="drop-face-eye">
                        {[32, 64].map((cx) => (
                          <g key={cx}>
                            <circle
                              cx={cx}
                              cy="68"
                              r="10"
                              className="fill-white stroke-foreground/70"
                              strokeWidth="1.5"
                            />
                            <g className="drop-face-look">
                              <circle cx={cx} cy="68" r="5.5" className="fill-neutral-900" />
                              <circle cx={cx + 2} cy="65.5" r="1.6" className="fill-white" />
                            </g>
                          </g>
                        ))}
                      </g>
                      {/* Opens wider as the dragged file gets closer (--mouth-open, 0 to 1). */}
                      <g className="drop-face-mouth-open">
                        <g className="drop-face-mouth">
                          <path
                            d="M38 90h20a10 10 0 0 1-20 0z"
                            className="fill-neutral-900 stroke-neutral-900"
                            strokeWidth="1.5"
                            strokeLinejoin="round"
                          />
                          <path d="M43 96.5a5 3.5 0 0 1 10 0a10 10 0 0 1-10 0z" className="fill-pink-400" />
                        </g>
                      </g>
                    </g>
                  </svg>
                  <PlusIcon
                    className="drop-plus absolute top-1/2 left-1/2 size-6 -translate-x-1/2 -translate-y-1/2 transition-opacity duration-150"
                    aria-hidden="true"
                  />
                </div>
                {/* Arrow slides in, then swaps to the click cursor. */}
                <span
                  aria-hidden="true"
                  className="absolute top-[50%] left-[58%] z-10 size-7 translate-x-20 translate-y-20 opacity-0 drop-shadow-sm transition-all duration-500 ease-out group-hover:translate-x-0 group-hover:translate-y-0 group-hover:opacity-100 motion-reduce:transition-none"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="size-7 overflow-visible"
                  >
                    {/* Same arrow before and after the click, so only the press and rays change. */}
                    <path
                      className="cursor-press fill-background"
                      d="M9.037 9.69a.498.498 0 0 1 .653-.653l11 4.5a.5.5 0 0 1-.074.949l-4.349 1.041a1 1 0 0 0-.74.739l-1.04 4.35a.5.5 0 0 1-.95.074z"
                    />
                    {["M14 4.1 12 6", "m5.1 8-2.9-.8", "m6 12-1.9 2", "M7.2 2.2 8 5.1"].map(
                      (d) => (
                        <path key={d} className="cursor-ray" d={d} pathLength={1} />
                      ),
                    )}
                  </svg>
                </span>
                <span className="absolute top-[70%] left-[70%] z-10 scale-90 rounded-md opacity-0 transition-all duration-200 group-hover:scale-100 group-hover:opacity-100 group-hover:delay-700 border border-foreground/15 bg-foreground/10 px-2 py-0.5 text-xs font-medium whitespace-nowrap backdrop-blur motion-reduce:transition-none">
                  {t("Drag & drop")}
                </span>
              </div>
            </button>

            <div className="grid gap-3 sm:grid-cols-3">
              {[
                [AnimatedShieldCheckIcon, t("Private by design")],
                [AnimatedSparklesIcon, t("Fine detail preserved")],
                [AnimatedFileImageIcon, t("Transparent PNG export")],
              ].map(([Icon, title], index) => (
                <div
                  key={title as string}
                  {...tileHovers[index].hoverProps}
                  className={cn(
                    "group/tile relative flex h-56 flex-col overflow-hidden rounded-3xl transition-colors duration-300 hover:border-foreground/20",
                    GLASS_SURFACE,
                  )}
                >
                  <DotPattern className="halftone-drift inset-0 [background-size:22px_22px]" />
                  <div className="relative flex flex-1 items-center justify-center">
                    {index === 1 && (
                      <>
                        <span className="size-2 rounded-full bg-foreground transition-transform duration-300 ease-out group-hover/tile:-translate-x-2" />
                        <span className="h-px w-4 origin-right bg-foreground/20 transition-transform duration-300 ease-out group-hover/tile:scale-x-150" />
                      </>
                    )}
                    <div
                      className={cn(
                        "flex size-16 items-center justify-center transition-transform duration-300 ease-out group-hover/tile:-translate-y-1 motion-reduce:transition-none",
                        GLASS_CHIP,
                      )}
                    >
                      <Icon ref={tileHovers[index].ref} className="size-5" aria-hidden="true" />
                    </div>
                    {index === 1 && (
                      <>
                        <span className="h-px w-4 origin-left bg-foreground/20 transition-transform duration-300 ease-out group-hover/tile:scale-x-150" />
                        <span className="size-2 rounded-full bg-foreground transition-transform duration-300 ease-out group-hover/tile:translate-x-2" />
                      </>
                    )}
                  </div>
                  <p className="relative pb-4 text-center text-xs text-muted-foreground">
                    {title as string}
                  </p>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto flex h-full max-w-6xl flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 px-1">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{filename}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {dimensions.width > 0 && dimensions.height > 0
                    ? `${dimensions.width} × ${dimensions.height}`
                    : t("Image dimensions loading…")}
                  {fileSize ? ` · ${formatBytes(fileSize)}` : ""}
                </p>
              </div>
              {status === "complete" && (
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowOriginal((current) => !current)}
                    aria-pressed={showOriginal}
                  >
                    <EyeIcon aria-hidden="true" />
                    {showOriginal ? t("Show cutout") : t("Show original")}
                  </Button>
                  <Badge className="border border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2Icon aria-hidden="true" />
                    {t("Background removed")}
                  </Badge>
                </div>
              )}
            </div>

            <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
              <div className="relative mb-4 flex min-h-96 min-w-0 flex-col rounded-3xl border border-border/70 bg-card shadow-sm">
                <div className="transparency-grid relative min-h-0 flex-1 overflow-hidden rounded-3xl">
                  {previewPath && (
                    <img
                      src={imageUrl(previewPath)}
                      alt={previewAlt}
                      draggable="false"
                      onLoad={(event) => {
                        if (status !== "complete" || !showOriginal) {
                          setDimensions({
                            width: event.currentTarget.naturalWidth,
                            height: event.currentTarget.naturalHeight,
                          });
                        }
                      }}
                      className="absolute inset-0 size-full object-contain p-6 sm:p-10"
                    />
                  )}

                  {status === "processing" && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-background/65 p-6 text-center backdrop-blur-[2px]">
                      <div className="flex size-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/20">
                        <LoaderCircleIcon
                          className="size-6 animate-spin"
                          aria-hidden="true"
                        />
                      </div>
                      <p className="mt-4 text-base font-semibold">
                        {t("Removing the background…")}
                      </p>
                      <p className="mt-1 max-w-xs text-sm text-muted-foreground">
                        {t(
                          "This happens locally. You can keep an eye on each step below.",
                        )}
                      </p>
                    </div>
                  )}

                  {status === "error" && (
                    <div className="absolute inset-0 flex items-center justify-center bg-background/80 p-6 backdrop-blur-[2px]">
                      <div className="max-w-md text-center">
                        <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
                          <AlertCircleIcon
                            className="size-6"
                            aria-hidden="true"
                          />
                        </div>
                        <p className="mt-4 text-base font-semibold">
                          {t("We couldn't remove that background")}
                        </p>
                        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                          {error}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
                <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex translate-y-1/2 flex-wrap items-center justify-center gap-3 px-4 text-xs text-muted-foreground [&>*]:pointer-events-auto">
                  <span className="rounded-full border border-foreground/15 bg-card px-3 py-1 font-medium text-foreground/80 shadow-sm backdrop-blur">
                    {status === "complete" && !showOriginal
                      ? t("Transparent preview")
                      : t("Original preview")}
                  </span>
                </div>
              </div>

              <aside className="flex flex-col gap-3">
                {status === "processing" ? (
                  <div className="rounded-3xl border border-border/70 bg-card p-5 shadow-sm">
                    <p className="text-sm font-semibold">
                      {t("Processing locally")}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {t(
                        "WithoutBG is working through the image. Larger photos can take a little longer.",
                      )}
                    </p>
                    <div className="mt-5 space-y-3">
                      {stageOrder.map((stageName, index) => {
                        const currentIndex = stage
                          ? stageOrder.indexOf(stage)
                          : 0;
                        const isDone = index < currentIndex;
                        const isCurrent = stageName === stage;
                        const label =
                          stageName === "decode"
                            ? t("Preparing image")
                            : stageName === "inference"
                              ? t("Removing background")
                              : t("Finishing PNG");
                        return (
                          <div
                            key={stageName}
                            className="flex items-center gap-3 text-sm"
                          >
                            <div
                              className={cn(
                                "flex size-7 items-center justify-center rounded-full border",
                                isDone || isCurrent
                                  ? "border-primary bg-primary/10 text-primary"
                                  : "border-border text-muted-foreground",
                              )}
                            >
                              {isDone ? (
                                <CheckCircle2Icon
                                  className="size-4"
                                  aria-hidden="true"
                                />
                              ) : isCurrent ? (
                                <LoaderCircleIcon
                                  className="size-4 animate-spin"
                                  aria-hidden="true"
                                />
                              ) : (
                                <span className="text-xs">{index + 1}</span>
                              )}
                            </div>
                            <span
                              className={cn(
                                isCurrent
                                  ? "font-medium"
                                  : "text-muted-foreground",
                              )}
                            >
                              {label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    <Button
                      variant="outline"
                      className="mt-6 w-full"
                      onClick={cancelProcessing}
                    >
                      <XIcon aria-hidden="true" />
                      {t("Cancel")}
                    </Button>
                  </div>
                ) : status === "complete" ? (
                  <div className="rounded-3xl border border-border/70 bg-card p-5 shadow-sm">
                    <p className="text-sm font-semibold">
                      {t("Your cutout is ready")}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {t(
                        "The original dimensions are preserved and the background is transparent.",
                      )}
                    </p>
                    <div className="mt-5 grid gap-2">
                      <Button
                        className="h-11 w-full"
                        onClick={() => void exportImage()}
                      >
                        <DownloadIcon aria-hidden="true" />
                        {t("Export transparent PNG")}
                      </Button>
                      <Button
                        variant="outline"
                        className="w-full"
                        onClick={() => void replaceImage()}
                      >
                        <RefreshCwIcon aria-hidden="true" />
                        {t("Replace image")}
                      </Button>
                      {onSendToUpscayl && (
                        <Button
                          variant="outline"
                          className="w-full"
                          disabled={upscaylBusy}
                          title={
                            upscaylBusy
                              ? t("Finish the current job first")
                              : undefined
                          }
                          onClick={() => onSendToUpscayl(resultPath)}
                        >
                          <SparklesIcon aria-hidden="true" />
                          {t("Send to Upscayl")}
                        </Button>
                      )}
                    </div>
                    <div className="mt-5 rounded-2xl bg-muted/60 p-3 text-xs leading-relaxed text-muted-foreground">
                      <span className="font-medium text-foreground">
                        {t("Tip:")}
                      </span>{" "}
                      {t(
                        "Use the checkerboard to confirm transparency before exporting.",
                      )}
                    </div>
                  </div>
                ) : status === "error" ? (
                  <div className="rounded-3xl border border-destructive/20 bg-destructive/5 p-5">
                    <p className="text-sm font-semibold text-destructive">
                      {t("Something went wrong")}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {error}
                    </p>
                    <div className="mt-5 grid gap-2">
                      <Button
                        variant="outline"
                        className="w-full"
                        onClick={() => startProcessing()}
                        disabled={!inputPath}
                      >
                        <RefreshCwIcon aria-hidden="true" />
                        {t("Try again")}
                      </Button>
                      <Button
                        variant="ghost"
                        className="w-full"
                        onClick={reset}
                      >
                        {t("Choose another image")}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-3xl border border-border/70 bg-card p-5 shadow-sm">
                    <p className="text-sm font-semibold">
                      {t("Ready when you are")}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {t("Processing stays offline on your device.")}
                    </p>
                    <Button
                      className="mt-5 h-11 w-full"
                      onClick={() => startProcessing()}
                    >
                      <SparklesIcon aria-hidden="true" />
                      {t("Remove background")}
                    </Button>
                    <Button
                      variant="outline"
                      className="mt-2 w-full"
                      onClick={() => void browseForImage()}
                    >
                      <UploadIcon aria-hidden="true" />
                      {t("Choose a different image")}
                    </Button>
                  </div>
                )}

                <div className="rounded-3xl border border-border/70 bg-background/25 p-4">
                  <p className="text-xs font-semibold tracking-[0.16em] text-muted-foreground uppercase">
                    {t("What stays the same")}
                  </p>
                  <div className="mt-3 space-y-2 text-xs text-muted-foreground">
                    <p className="flex items-center gap-2">
                      <CheckCircle2Icon
                        className="size-3.5 text-primary"
                        aria-hidden="true"
                      />
                      {t("Original pixel dimensions")}
                    </p>
                    <p className="flex items-center gap-2">
                      <CheckCircle2Icon
                        className="size-3.5 text-primary"
                        aria-hidden="true"
                      />
                      {t("Soft edges and fine detail")}
                    </p>
                    <p className="flex items-center gap-2">
                      <CheckCircle2Icon
                        className="size-3.5 text-primary"
                        aria-hidden="true"
                      />
                      {t("Your source file")}
                    </p>
                  </div>
                </div>
              </aside>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

export default RemoveBackground;
