"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { historyAtom, loadHistoryItems } from "@/atoms/history-atom";
import {
  removeBgSettingsAtom,
  type RemoveBgBackground,
  type RemoveBgFormat,
  type RemoveBgSettings,
} from "@/atoms/remove-bg-settings-atom";
import { canvasToBuffer, composeCutout, loadBitmap } from "./compose";
import { toast } from "sonner";
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  DownloadIcon,
  ImageIcon,
  ImageOffIcon,
  LayersIcon,
  LightbulbIcon,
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
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import ToolbarHint from "../main-content/toolbar-hint";
import useTranslation from "../hooks/use-translation";

export type RemoveBackgroundStatus =
  | "empty"
  | "ready"
  | "processing"
  | "complete"
  | "error";
type RemoveBackgroundStage = "decode" | "inference" | "encode";

const TIPS = [
  "Send a cutout to Upscayl to make it bigger.",
  "Use “Show original” to compare before and after.",
  "Cutouts are saved as transparent PNG files.",
  "Drop one image at a time. Folders are not supported.",
];

const stageOrder: RemoveBackgroundStage[] = ["decode", "inference", "encode"];

const GLASS_SURFACE =
  "border border-foreground/10 bg-gradient-to-b from-foreground/[0.06] to-foreground/[0.02] shadow-sm shadow-foreground/5 backdrop-blur-xl";

const DotPattern = ({ className }: { className?: string }) => (
  <div
    aria-hidden="true"
    className={cn(
      "pointer-events-none absolute [background-image:radial-gradient(currentColor_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)] [background-size:14px_14px] text-foreground/10",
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
  const lookAtPointer = (x: number, y: number) => {
    const el = dropFileRef.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const dx = x - (box.left + box.width / 2);
    const dy = y - (box.top + box.height / 2);
    const distance = Math.hypot(dx, dy) || 1;
    const reach = Math.min(distance / 60, 1) * 4;
    el.style.setProperty("--look-x", `${(dx / distance) * reach}px`);
    el.style.setProperty("--look-y", `${(dy / distance) * reach}px`);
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
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]);
  const history = useAtomValue(historyAtom);
  const loadHistory = useSetAtom(loadHistoryItems);
  const recent = useMemo(
    () =>
      history
        .filter(
          (entry) => entry.kind === "remove-background" && entry.outputPath,
        )
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 6),
    [history],
  );

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const openRecent = (entry: (typeof recent)[number]) => {
    latestImportPath.current = entry.inputPath;
    setInputPath(entry.inputPath);
    setResultPath(entry.outputPath);
    setDimensions({
      width: entry.settings.width ?? 0,
      height: entry.settings.height ?? 0,
    });
    setFileSize(null);
    setStage(null);
    setError("");
    setShowOriginal(false);
    setStatus("complete");
  };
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
      const unchanged =
        settings.format === "png" &&
        settings.background === "transparent" &&
        !settings.shadow;
      let data: ArrayBuffer | undefined;
      if (!unchanged) {
        if (!cutoutBitmap) return;
        data = await canvasToBuffer(
          composeCutout(cutoutBitmap, settings, { format: settings.format }),
          settings.format,
          settings.quality,
        );
      }
      const exportPath = await window.electron.invoke(
        ELECTRON_COMMANDS.EXPORT_REMOVE_BACKGROUND,
        {
          sourcePath: resultPath,
          defaultName: filename,
          format: settings.format,
          data,
        },
      );
      if (exportPath) {
        toast(t("Image exported"), {
          description: getFilenameFromPath(String(exportPath)),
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

  const [settings, setSettings] = useAtom(removeBgSettingsAtom);
  const update = (patch: Partial<RemoveBgSettings>) =>
    setSettings((current) => ({ ...current, ...patch }));
  const [cutoutBitmap, setCutoutBitmap] = useState<ImageBitmap | null>(null);
  const [originalBitmap, setOriginalBitmap] = useState<ImageBitmap | null>(
    null,
  );
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    if (!resultPath) {
      setCutoutBitmap(null);
      return;
    }
    loadBitmap(imageUrl(resultPath))
      .then((bitmap) => !cancelled && setCutoutBitmap(bitmap))
      .catch(() => !cancelled && setCutoutBitmap(null));
    return () => {
      cancelled = true;
    };
  }, [resultPath]);

  useEffect(() => {
    let cancelled = false;
    if (!inputPath) {
      setOriginalBitmap(null);
      return;
    }
    loadBitmap(imageUrl(inputPath))
      .then((bitmap) => {
        if (cancelled) return;
        setOriginalBitmap(bitmap);
        if (status !== "complete") {
          setDimensions({ width: bitmap.width, height: bitmap.height });
        }
      })
      .catch(() => !cancelled && setOriginalBitmap(null));
    return () => {
      cancelled = true;
    };
    // The size is only read when a new image arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inputPath]);

  const showingCutout =
    status === "complete" && !showOriginal && cutoutBitmap !== null;
  const previewBitmap = showingCutout ? cutoutBitmap : originalBitmap;

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !previewBitmap) return;
    const composed = composeCutout(
      previewBitmap,
      showingCutout
        ? settings
        : { ...settings, background: "transparent", shadow: false },
      { maxSide: 1600 },
    );
    canvas.width = composed.width;
    canvas.height = composed.height;
    canvas.getContext("2d")?.drawImage(composed, 0, 0);
  }, [previewBitmap, showingCutout, settings, status]);

  const glassPointer = {
    onPointerMove: (event: React.PointerEvent<HTMLButtonElement>) => {
      const bounds = event.currentTarget.getBoundingClientRect();
      const x = (event.clientX - bounds.left) / bounds.width - 0.5;
      const y = (event.clientY - bounds.top) / bounds.height - 0.5;
      const style = event.currentTarget.style;
      style.setProperty("--glass-x", `${event.clientX - bounds.left}px`);
      style.setProperty("--glass-y", `${event.clientY - bounds.top}px`);
      style.setProperty("--tilt-x", `${y * -8}deg`);
      style.setProperty("--tilt-y", `${x * 10}deg`);
      style.setProperty("--skew-x", `${x * -1.5}deg`);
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

  const stepHeading = (label: string, title: string) => (
    <div className="step-heading flex items-center gap-2 text-sm">
      <span className="rounded-lg bg-foreground/10 px-2 leading-snug font-medium">
        {label}
      </span>
      <h3 className="font-medium">{title}</h3>
    </div>
  );

  const card = "rounded-2xl border border-foreground/6 bg-foreground/1 p-3";

  const swatches: {
    value: RemoveBgBackground;
    label: string;
    className: string;
  }[] = [
    {
      value: "transparent",
      label: t("Transparent"),
      className: "transparency-grid",
    },
    { value: "white", label: t("White"), className: "bg-white" },
    { value: "light", label: t("Light"), className: "bg-neutral-200" },
    { value: "dark", label: t("Dark"), className: "bg-neutral-800" },
  ];

  const sliderRow = (
    label: string,
    value: number,
    onChange: (value: number) => void,
    max = 100,
  ) => (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium tabular-nums">{value}</span>
      </div>
      <Slider
        value={[value]}
        min={0}
        max={max}
        step={1}
        onValueChange={([next]) => onChange(next)}
      />
    </div>
  );

  const hasImage = status !== "empty";
  const emptyMain = (
    <div className="flex size-full flex-col justify-center gap-3 overflow-y-auto p-4 sm:p-6">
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
          <div
            ref={dropFileRef}
            className="drop-file relative h-[136px] w-24 drop-shadow-sm transition-transform duration-200 group-hover:-translate-y-1"
          >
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
              <g className="drop-face">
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
                        <circle
                          cx={cx}
                          cy="68"
                          r="5.5"
                          className="fill-neutral-900"
                        />
                        <circle
                          cx={cx + 2}
                          cy="65.5"
                          r="1.6"
                          className="fill-white"
                        />
                      </g>
                    </g>
                  ))}
                </g>
                <g className="drop-face-mouth-open">
                  <g className="drop-face-mouth">
                    <path
                      d="M38 90h20a10 10 0 0 1-20 0z"
                      className="fill-neutral-900 stroke-neutral-900"
                      strokeWidth="1.5"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M43 96.5a5 3.5 0 0 1 10 0a10 10 0 0 1-10 0z"
                      className="fill-pink-400"
                    />
                  </g>
                </g>
              </g>
            </svg>
            <PlusIcon
              className="drop-plus absolute top-1/2 left-1/2 size-6 -translate-x-1/2 -translate-y-1/2 transition-opacity duration-150"
              aria-hidden="true"
            />
          </div>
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
              <path
                className="cursor-press fill-background"
                d="M9.037 9.69a.498.498 0 0 1 .653-.653l11 4.5a.5.5 0 0 1-.074.949l-4.349 1.041a1 1 0 0 0-.74.739l-1.04 4.35a.5.5 0 0 1-.95.074z"
              />
              {[
                "M14 4.1 12 6",
                "m5.1 8-2.9-.8",
                "m6 12-1.9 2",
                "M7.2 2.2 8 5.1",
              ].map((d) => (
                <path key={d} className="cursor-ray" d={d} pathLength={1} />
              ))}
            </svg>
          </span>
          <span className="absolute top-[70%] left-[70%] z-10 scale-90 rounded-md border border-foreground/15 bg-foreground/10 px-2 py-0.5 text-xs font-medium whitespace-nowrap opacity-0 backdrop-blur transition-all duration-200 group-hover:scale-100 group-hover:opacity-100 group-hover:delay-700 motion-reduce:transition-none">
            {t("Drag & drop")}
          </span>
        </div>
      </button>

      {recent.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="px-1 text-xs font-medium text-muted-foreground">
            {t("Recent")}
          </p>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {recent.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  onClick={() => openRecent(entry)}
                  title={getFilenameFromPath(entry.inputPath)}
                  className="group/recent aspect-square w-full overflow-hidden rounded-2xl border border-foreground/10 bg-foreground/5 outline-none hover:border-foreground/25 focus-visible:ring-2"
                >
                  <img
                    src={imageUrl(entry.thumbPath || entry.outputPath)}
                    alt={getFilenameFromPath(entry.inputPath)}
                    className="size-full object-contain p-1 transition-transform duration-200 group-hover/recent:scale-105"
                    draggable={false}
                  />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
        <LightbulbIcon className="size-3.5" aria-hidden="true" />
        {t(tip)}
      </p>
    </div>
  );

  return (
    <div className="flex size-full min-h-0 gap-2">
      <aside className="relative flex w-80 min-w-xs shrink-0 flex-col overflow-hidden rounded-4xl border bg-secondary glass-panel">
        <div className="animate-step-in flex min-h-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto px-3 py-4">
          <div className="flex flex-col gap-3">
            {stepHeading(t("Step 1"), t("Select Image"))}
            {hasImage ? (
              <div
                className={cn(
                  card,
                  "flex items-center gap-3 border-foreground/10 bg-white p-2 pr-3 shadow-sm dark:border-foreground/15 dark:bg-foreground/8",
                )}
              >
                <img
                  src={imageUrl(inputPath)}
                  alt=""
                  draggable={false}
                  className="size-12 shrink-0 rounded-xl object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{filename}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {dimensions.width > 0 && dimensions.height > 0
                      ? `${dimensions.width} × ${dimensions.height}`
                      : t("Image dimensions loading…")}
                    {fileSize ? ` · ${formatBytes(fileSize)}` : ""}
                  </p>
                </div>
                <ToolbarHint label={t("Choose a different image")}>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("Choose a different image")}
                    disabled={status === "processing"}
                    onClick={() => void browseForImage()}
                  >
                    <UploadIcon aria-hidden="true" />
                  </Button>
                </ToolbarHint>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void browseForImage()}
                className="flex h-32 w-full flex-col items-center justify-center gap-2 rounded-3xl border border-dashed border-border bg-muted/50 px-5 text-center transition-all duration-200 hover:border-primary/50 hover:bg-muted/80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <UploadIcon className="size-6 text-muted-foreground" />
                <span className="text-sm font-medium">
                  {t("Drop an image")}
                </span>
                <span className="text-xs text-muted-foreground">
                  {t("or click to browse")}
                </span>
              </button>
            )}
          </div>

          <div className="flex flex-col gap-3">
            {stepHeading(t("Step 2"), t("Background"))}
            <div className={cn(card, "flex flex-col gap-3")}>
              <div className="flex items-center gap-2">
                {swatches.map((swatch) => (
                  <ToolbarHint key={swatch.value} label={swatch.label}>
                    <button
                      type="button"
                      aria-label={swatch.label}
                      aria-pressed={settings.background === swatch.value}
                      onClick={() => update({ background: swatch.value })}
                      className={cn(
                        "size-8 rounded-full border border-foreground/20 transition-shadow outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        swatch.className,
                        settings.background === swatch.value &&
                          "ring-2 ring-primary ring-offset-2 ring-offset-background",
                      )}
                    />
                  </ToolbarHint>
                ))}
                <ToolbarHint label={t("Custom")}>
                  <label
                    className={cn(
                      "relative size-8 cursor-pointer overflow-hidden rounded-full border border-foreground/20 bg-[conic-gradient(red,yellow,lime,aqua,blue,magenta,red)]",
                      settings.background === "custom" &&
                        "ring-2 ring-primary ring-offset-2 ring-offset-background",
                    )}
                  >
                    <input
                      type="color"
                      aria-label={t("Custom")}
                      value={settings.customColor}
                      onChange={(event) =>
                        update({
                          background: "custom",
                          customColor: event.target.value,
                        })
                      }
                      className="absolute inset-0 size-full cursor-pointer opacity-0"
                    />
                  </label>
                </ToolbarHint>
              </div>
            </div>
            <div className={cn(card, "flex flex-col gap-3")}>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="remove-bg-shadow"
                  className="flex items-center gap-2 text-sm font-medium"
                >
                  <LayersIcon className="size-4 text-muted-foreground" />
                  {t("Shadow")}
                </label>
                <Switch
                  id="remove-bg-shadow"
                  checked={settings.shadow}
                  onCheckedChange={(shadow) => update({ shadow })}
                />
              </div>
              {settings.shadow && (
                <>
                  {sliderRow(
                    t("Opacity"),
                    settings.shadowOpacity,
                    (shadowOpacity) => update({ shadowOpacity }),
                  )}
                  {sliderRow(t("Blur"), settings.shadowBlur, (shadowBlur) =>
                    update({ shadowBlur }),
                  )}
                  {sliderRow(
                    t("Offset"),
                    settings.shadowOffset,
                    (shadowOffset) => update({ shadowOffset }),
                  )}
                </>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-3">
            {stepHeading(t("Step 3"), t("Export"))}
            <div
              className={cn(
                card,
                "flex flex-col gap-3 [&_button[data-variant=outline]]:border-foreground/10 [&_button[data-variant=outline]]:bg-white [&_button[data-variant=outline]]:shadow-sm dark:[&_button[data-variant=outline]]:border-foreground/15 dark:[&_button[data-variant=outline]]:bg-foreground/8",
              )}
            >
              <div className="flex gap-2">
                {(["png", "jpg", "webp"] as RemoveBgFormat[]).map((format) => (
                  <Button
                    key={format}
                    variant={settings.format === format ? "default" : "outline"}
                    size="sm"
                    className="flex-1 rounded-full uppercase"
                    aria-pressed={settings.format === format}
                    onClick={() => update({ format })}
                  >
                    {format}
                  </Button>
                ))}
              </div>
              {settings.format !== "png" &&
                sliderRow(t("Quality"), settings.quality, (quality) =>
                  update({ quality: Math.max(1, quality) }),
                )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-col gap-2 px-3 pt-1 pb-3">
          {status === "processing" ? (
            <>
              <div className="flex flex-col gap-2 px-1 pb-1">
                {stageOrder.map((stageName, index) => {
                  const currentIndex = stage ? stageOrder.indexOf(stage) : 0;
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
                      className={cn(
                        "flex items-center gap-2 text-sm",
                        !isDone && !isCurrent && "text-muted-foreground",
                      )}
                    >
                      {isDone ? (
                        <CheckCircle2Icon
                          className="size-4 text-primary"
                          aria-hidden="true"
                        />
                      ) : isCurrent ? (
                        <LoaderCircleIcon
                          className="size-4 animate-spin text-primary"
                          aria-hidden="true"
                        />
                      ) : (
                        <span className="flex size-4 items-center justify-center text-xs">
                          {index + 1}
                        </span>
                      )}
                      {label}
                    </div>
                  );
                })}
              </div>
              <Button
                variant="outline"
                className="h-11 w-full rounded-2xl"
                onClick={cancelProcessing}
              >
                <XIcon aria-hidden="true" />
                {t("Cancel")}
              </Button>
            </>
          ) : status === "complete" ? (
            <>
              <Button
                className="upscayl-button"
                onClick={() => void exportImage()}
                {...glassPointer}
              >
                <DownloadIcon aria-hidden="true" />
                <span>{t("Export")}</span>
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  className="rounded-2xl"
                  onClick={() => void replaceImage()}
                >
                  <RefreshCwIcon aria-hidden="true" />
                  {t("Replace image")}
                </Button>
                {onSendToUpscayl && (
                  <Button
                    variant="outline"
                    className="rounded-2xl"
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
            </>
          ) : (
            <>
              {status === "error" && (
                <p className="flex items-start gap-2 px-1 text-xs text-destructive">
                  <AlertCircleIcon className="mt-0.5 size-3.5 shrink-0" />
                  {error}
                </p>
              )}
              <Button
                className="upscayl-button"
                disabled={!inputPath}
                onClick={() => startProcessing()}
                {...glassPointer}
              >
                <SparklesIcon aria-hidden="true" />
                <span>
                  {status === "error" ? t("Try again") : t("Remove background")}
                </span>
              </Button>
            </>
          )}
        </div>
      </aside>

      <section className="relative min-w-0 flex-1 overflow-hidden rounded-4xl border bg-card">
        {status === "empty" ? (
          emptyMain
        ) : (
          <>
            <div className="absolute inset-0 flex items-center justify-center p-8 pb-24">
              <canvas
                ref={previewCanvasRef}
                role="img"
                aria-label={
                  showingCutout
                    ? t("Background removed preview")
                    : t("Original image preview")
                }
                className={cn(
                  "transparency-grid max-h-full max-w-full rounded-2xl shadow-sm",
                  !previewBitmap && "invisible",
                )}
              />
            </div>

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
              </div>
            )}

            {status === "error" && (
              <div className="absolute inset-0 flex items-center justify-center bg-background/80 p-6 backdrop-blur-[2px]">
                <div className="max-w-md text-center">
                  <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
                    <AlertCircleIcon className="size-6" aria-hidden="true" />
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

            <div className="absolute right-0 bottom-0 left-0 z-20 flex items-center pb-8">
              <div
                data-slot="viewport-toolbar"
                className="mx-auto inline-flex items-center gap-2 rounded-4xl border bg-popover/75 p-2 shadow-lg backdrop-blur-xl"
              >
                <div className="flex items-center gap-0.5 rounded-full border bg-background/40 p-0.5">
                  {[
                    {
                      shown: !showOriginal,
                      label: t("Show cutout"),
                      Icon: ImageOffIcon,
                      onClick: () => setShowOriginal(false),
                    },
                    {
                      shown: showOriginal,
                      label: t("Show original"),
                      Icon: ImageIcon,
                      onClick: () => setShowOriginal(true),
                    },
                  ].map(({ shown, label, Icon, onClick }) => (
                    <ToolbarHint key={label} label={label}>
                      <Button
                        aria-label={label}
                        aria-pressed={shown}
                        disabled={status !== "complete"}
                        variant={shown ? "default" : "ghost"}
                        size="icon-sm"
                        onClick={onClick}
                      >
                        <Icon className="size-4" />
                      </Button>
                    </ToolbarHint>
                  ))}
                </div>
                <Separator
                  orientation="vertical"
                  className="h-6 w-px shrink-0"
                />
                <ToolbarHint label={t("Start over")}>
                  <Button
                    aria-label={t("Start over")}
                    variant="ghost"
                    size="icon-sm"
                    disabled={status === "processing"}
                    onClick={reset}
                  >
                    <RefreshCwIcon className="size-4" />
                  </Button>
                </ToolbarHint>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
};

export default RemoveBackground;
