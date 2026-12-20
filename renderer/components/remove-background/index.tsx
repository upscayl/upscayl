"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { historyAtom, loadHistoryItems } from "@/atoms/history-atom";
import UpscaylSVGLogo from "@/components/icons/upscayl-logo-svg";
import { AnimatePresence, motion } from "motion/react";
import {
  ChevronRightIcon,
  DownloadIcon,
  EraserIcon,
  EyeToggleIcon,
  FeatherIcon,
  FileImageIcon as AnimatedFileImageIcon,
  FolderOpenIcon,
  HelpIcon,
  LayersIcon,
  PaletteIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  SaveIcon,
  Settings2Icon,
  SliderViewIcon,
  ShieldCheckIcon as AnimatedShieldCheckIcon,
  SparklesIcon as AnimatedSparklesIcon,
  useIconHover,
} from "@/components/animated-icons";
import { toast } from "sonner";
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  LoaderCircleIcon,
  PlusIcon,
} from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ELECTRON_COMMANDS } from "@common/electron-commands";
import {
  ExportRemoveBackgroundPayload,
  PrepareRemoveBackgroundHandoffPayload,
  RemoveBackgroundDone,
  RemoveBackgroundError,
  RemoveBackgroundProgress,
  SaveRemoveBackgroundPayload,
} from "@common/types/types";
import { FEATURE_FLAGS } from "@common/feature-flags";
import { VALID_IMAGE_FORMATS } from "@/lib/valid-formats";
import { sanitizePath } from "@common/sanitize-path";
import getFilenameFromPath from "@common/get-file-name";
import getBaseFileName from "@common/get-base-file-name";
import getDirectoryFromPath from "@common/get-directory-from-path";
import {
  reduceAnimationsAtom,
  rememberOutputFolderAtom,
  removeBackgroundRecentColorsAtom,
  savedOutputPathAtom,
} from "@/atoms/user-settings-atom";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  ColorPicker,
  ColorPickerArea,
  ColorPickerAreaThumb,
  ColorPickerContent,
  ColorPickerEyeDropperTrigger,
  ColorPickerInput,
  ColorPickerSlider,
  ColorPickerTrigger,
} from "@/components/ui/color-picker";
import ZoomSlider from "@/components/main-content/zoom-slider";
import ToolbarHint from "@/components/main-content/toolbar-hint";
import SliderView from "@/components/main-content/slider-view";
import {
  InfoOverview,
  StatNumber,
  ToolbarInfoDrawer,
} from "@/components/main-content/info-drawer";
import {
  formatFileSize,
  OutputFolderButton,
  SelectedImageCard,
  Step,
  StepActionButton,
  StepDropzone,
  StepHeading,
} from "@/components/steps/step-parts";
import useTranslation from "../hooks/use-translation";
import { ALPHA_BACKDROP, composeCutout } from "./compose-cutout";
import { DEFAULT_DROP_SHADOW, type DropShadow } from "./drop-shadow";
import { Switch } from "@/components/ui/switch";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { BackdropSwatch, CardHeading, PanelCard } from "./parts";
import { FilledSlider } from "@/components/ui/filled-slider";

export type RemoveBackgroundStatus =
  | "empty"
  | "ready"
  | "processing"
  | "complete"
  | "error";
type RemoveBackgroundStage = "decode" | "inference" | "encode";
type SaveState = "idle" | "saving" | "saved" | "error";

const TIPS = [
  "Send a cutout to Upscayl to make it bigger.",
  "Use “Show original” to compare before and after.",
  "Cutouts are saved as transparent PNG files.",
  "Drop one image at a time. Folders are not supported.",
];

const stageOrder: RemoveBackgroundStage[] = ["decode", "inference", "encode"];
const ENGINE_STAGES: Record<string, RemoveBackgroundStage> = {
  "loading-model": "decode",
  "removing-background": "inference",
  saving: "encode",
};

const GLASS_SURFACE =
  "border border-foreground/10 bg-gradient-to-b from-foreground/[0.06] to-foreground/[0.02] shadow-sm shadow-foreground/5 backdrop-blur-xl";

const GLASS_CHIP =
  "rounded-2xl border border-foreground/15 bg-gradient-to-b from-foreground/[0.12] to-foreground/[0.04] shadow-sm";

const DotPattern = ({ className }: { className?: string }) => (
  <div
    aria-hidden="true"
    className={cn(
      "pointer-events-none absolute [background-image:radial-gradient(currentColor_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)] [background-size:14px_14px] text-foreground/10",
      className,
    )}
  />
);

const BACKDROP_PRESETS = [
  "#09090B",
  "#FFFFFF",
  "#F3EFE8",
  "#18181B",
  "#14261C",
  "#17235E",
] as const;
const MAX_RECENT_BACKDROPS = 3;
const MAX_RECENTS = 6;
const MAX_FEATHER = 10;
const MIN_ZOOM = 100;
const PREVIEW_MAX_SIDE = 1600;

const imageUrl = (filePath: string) =>
  filePath ? `file:///${sanitizePath(filePath)}` : "";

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
  const tileHovers = [useIconHover(), useIconHover(), useIconHover()];
  const resetHover = useIconHover();
  const sliderHover = useIconHover();
  const cutoutHover = useIconHover();
  const backdropHover = useIconHover();
  const customColorHover = useIconHover();
  const featherHover = useIconHover();
  const featherLabelHover = useIconHover();
  const shadowHover = useIconHover();
  const shadowSettingsHover = useIconHover();
  const shadowPopoverHover = useIconHover();
  const showFolderHover = useIconHover();
  const saveHover = useIconHover();
  const sendHover = useIconHover();
  const originalHover = useIconHover();
  const exportHover = useIconHover();
  const retryHover = useIconHover();
  const helpHover = useIconHover();
  const removeHover = useIconHover();
  const t = useTranslation();
  const [outputPath, setOutputPath] = useAtom(savedOutputPathAtom);
  const rememberOutputFolder = useAtomValue(rememberOutputFolderAtom);
  const reduceAnimations = useAtomValue(reduceAnimationsAtom);
  const [status, setStatus] = useState<RemoveBackgroundStatus>("empty");
  const [inputPath, setInputPath] = useState("");
  const [resultPath, setResultPath] = useState("");
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [fileSize, setFileSize] = useState<number | null>(null);
  const [stage, setStage] = useState<RemoveBackgroundStage | null>(null);
  const [error, setError] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [isStepDragging, setIsStepDragging] = useState(false);
  const [viewMode, setViewMode] = useState<"cutout" | "slider">("cutout");
  const [showOriginal, setShowOriginal] = useState(false);
  const [peek, setPeek] = useState(false);
  const [backdrop, setBackdrop] = useState<string>(ALPHA_BACKDROP);
  const [recentBackdrops, setRecentBackdrops] = useAtom(
    removeBackgroundRecentColorsAtom,
  );
  const rememberBackdrop = (value: string) => {
    setRecentBackdrops((current) =>
      [
        value,
        ...current.filter((item) => item.toLowerCase() !== value.toLowerCase()),
      ].slice(0, MAX_RECENT_BACKDROPS),
    );
  };
  const applyBackdrop = (value: string) => {
    setBackdrop(value);
    rememberBackdrop(value);
  };
  const [feather, setFeather] = useState(0);
  const [shadow, setShadow] = useState<DropShadow>(DEFAULT_DROP_SHADOW);
  const [shadowOpen, setShadowOpen] = useState(false);
  const updateShadow = (patch: Partial<DropShadow>) =>
    setShadow((current) => ({ ...current, ...patch }));
  const shadowKey = shadow.enabled
    ? `${shadow.opacity},${shadow.blur},${shadow.offset}`
    : "off";
  const [zoom, setZoom] = useState(`${MIN_ZOOM}`);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [pickedOutputDir, setPickedOutputDir] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [savedPath, setSavedPath] = useState("");
  const [exporting, setExporting] = useState(false);
  const [sendingToUpscayl, setSendingToUpscayl] = useState(false);
  const [featheredUrl, setFeatheredUrl] = useState("");
  const sectionRef = useRef<HTMLDivElement>(null);
  const [panelEl, setPanelEl] = useState<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const panDrag = useRef<{ x: number; y: number } | null>(null);
  const activeRunId = useRef(0);
  const nextRunId = useRef(0);
  const statusRef = useRef(status);
  statusRef.current = status;
  const tRef = useRef(t);
  tRef.current = t;
  const latestImportPath = useRef("");
  const skipAutoSave = useRef(false);

  const history = useAtomValue(historyAtom);
  const loadHistory = useSetAtom(loadHistoryItems);
  const [brokenRecents, setBrokenRecents] = useState<Set<number>>(new Set());
  const recent = useMemo(
    () =>
      history
        .filter(
          (entry) =>
            entry.kind === "remove-background" &&
            entry.outputPath &&
            !brokenRecents.has(entry.id),
        )
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, MAX_RECENTS),
    [history, brokenRecents],
  );
  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const zoomLevel = parseInt(zoom) || MIN_ZOOM;
  const filename = useMemo(
    () => getFilenameFromPath(inputPath) || t("No image selected"),
    [inputPath, t],
  );
  const showingCutout = status === "complete" && showOriginal === peek;
  const previewPath = showingCutout ? resultPath : inputPath;
  const previewUrl =
    showingCutout && featheredUrl ? featheredUrl : imageUrl(previewPath);
  const previewAlt = showingCutout
    ? t("Background removed preview")
    : t("Original image preview");
  const backdropLabel =
    backdrop === ALPHA_BACKDROP ? t("Alpha") : backdrop.toUpperCase();
  const isCustomBackdrop =
    backdrop !== ALPHA_BACKDROP &&
    !(BACKDROP_PRESETS as readonly string[]).includes(backdrop);

  const imageDir = inputPath ? getDirectoryFromPath(inputPath) : "";
  const outputDir =
    pickedOutputDir ||
    (rememberOutputFolder || FEATURE_FLAGS.APP_STORE_BUILD ? outputPath : "") ||
    (FEATURE_FLAGS.APP_STORE_BUILD ? "" : imageDir);
  const outputParts = outputDir.split(/[\\/]/).filter(Boolean);
  const outputFolderName = outputParts.at(-1) ?? outputDir;
  const outputFileName = inputPath
    ? `${getBaseFileName(getFilenameFromPath(inputPath))}-no-background.png`
    : "";

  const featheredUrlRef = useRef("");
  const composeRequest = useRef(0);
  const showFeatheredUrl = (next: string) => {
    const previous = featheredUrlRef.current;
    featheredUrlRef.current = next;
    setFeatheredUrl(next);
    if (previous && previous !== next) URL.revokeObjectURL(previous);
  };
  useEffect(() => {
    if (
      status !== "complete" ||
      !resultPath ||
      (feather === 0 && !shadow.enabled)
    ) {
      composeRequest.current += 1;
      showFeatheredUrl("");
      return;
    }
    const request = ++composeRequest.current;
    const timer = window.setTimeout(() => {
      composeCutout({
        url: imageUrl(resultPath),
        backdrop: ALPHA_BACKDROP,
        feather,
        maxSide: PREVIEW_MAX_SIDE,
        shadow,
      })
        .then((blob) => {
          if (request !== composeRequest.current) return;
          showFeatheredUrl(URL.createObjectURL(blob));
        })
        .catch(() => {
          if (request === composeRequest.current) showFeatheredUrl("");
        });
    }, 150);
    return () => {
      window.clearTimeout(timer);
    };
  }, [status, resultPath, feather, shadowKey]);
  useEffect(
    () => () => {
      composeRequest.current += 1;
      if (featheredUrlRef.current) URL.revokeObjectURL(featheredUrlRef.current);
      featheredUrlRef.current = "";
    },
    [],
  );

  const renderResultData = async (): Promise<Uint8Array | undefined> => {
    if (backdrop === ALPHA_BACKDROP && feather === 0 && !shadow.enabled)
      return undefined;
    const blob = await composeCutout({
      url: imageUrl(resultPath),
      backdrop,
      feather,
      shadow,
    });
    return new Uint8Array(await blob.arrayBuffer());
  };

  const saveRequest = useRef(0);
  const [savedLook, setSavedLook] = useState("");
  type Look = { backdrop: string; feather: number; shadow: string };
  const lookKey = (look: Look) =>
    `${resultPath}|${outputDir}|${look.backdrop}|${look.feather}|${look.shadow}`;
  const hasUnsavedChanges =
    status === "complete" &&
    !!outputDir &&
    savedLook !== lookKey({ backdrop, feather, shadow: shadowKey });

  const writeResult = async (
    look: Look,
    request: number,
    data?: Uint8Array,
  ) => {
    if (request !== saveRequest.current) return;
    setSaveState("saving");
    try {
      const payload: SaveRemoveBackgroundPayload = {
        sourcePath: resultPath,
        outputDir,
        fileName: outputFileName,
        data,
      };
      const saved = await window.electron.invoke(
        ELECTRON_COMMANDS.SAVE_REMOVE_BACKGROUND,
        payload,
      );
      if (request !== saveRequest.current) return;
      setSavedPath(typeof saved === "string" ? saved : "");
      setSavedLook(lookKey(look));
      setSaveState("saved");
    } catch (saveError) {
      if (request !== saveRequest.current) return;
      setSaveState("error");
      toast(t("Couldn't save the image"), {
        description:
          saveError instanceof Error ? saveError.message : String(saveError),
      });
    }
  };

  const saveResult = async () => {
    if (status !== "complete" || !resultPath || !outputDir) return;
    const look = { backdrop, feather, shadow: shadowKey };
    const request = ++saveRequest.current;
    setSaveState("saving");
    let data: Uint8Array | undefined;
    try {
      data = await renderResultData();
    } catch (renderError) {
      if (request !== saveRequest.current) return;
      setSaveState("error");
      toast(t("Couldn't save the image"), {
        description:
          renderError instanceof Error
            ? renderError.message
            : String(renderError),
      });
      return;
    }
    await writeResult(look, request, data);
  };

  useEffect(() => {
    if (status !== "complete" || !resultPath) {
      saveRequest.current += 1;
      setSaveState("idle");
      setSavedPath("");
      setSavedLook("");
      return;
    }
    if (skipAutoSave.current) {
      skipAutoSave.current = false;
      return;
    }
    if (!outputDir) return;
    void writeResult(
      { backdrop: ALPHA_BACKDROP, feather: 0, shadow: "off" },
      ++saveRequest.current,
    );
  }, [status, resultPath]);

  const exportResult = async () => {
    if (status !== "complete" || !resultPath || exporting) return;
    setExporting(true);
    try {
      const payload: ExportRemoveBackgroundPayload = {
        sourcePath: resultPath,
        fileName: outputFileName,
        data: await renderResultData(),
      };
      const exported = await window.electron.invoke(
        ELECTRON_COMMANDS.EXPORT_REMOVE_BACKGROUND,
        payload,
      );
      if (typeof exported === "string") {
        toast(t("Exported {file}", { file: getFilenameFromPath(exported) }), {
          action: {
            label: t("Show in folder"),
            onClick: () =>
              window.electron.send(ELECTRON_COMMANDS.SHOW_IN_FOLDER, exported),
          },
        });
      }
    } catch (exportError) {
      toast(t("Couldn't export the image"), {
        description:
          exportError instanceof Error
            ? exportError.message
            : String(exportError),
      });
    } finally {
      setExporting(false);
    }
  };

  const sendResultToUpscayl = async () => {
    if (
      !onSendToUpscayl ||
      status !== "complete" ||
      !resultPath ||
      sendingToUpscayl
    )
      return;
    setSendingToUpscayl(true);
    try {
      const data = await renderResultData();
      let path = resultPath;
      if (data) {
        const payload: PrepareRemoveBackgroundHandoffPayload = {
          sourcePath: resultPath,
          data,
        };
        const prepared = await window.electron.invoke(
          ELECTRON_COMMANDS.PREPARE_REMOVE_BACKGROUND_HANDOFF,
          payload,
        );
        if (typeof prepared !== "string") return;
        path = prepared;
      }
      onSendToUpscayl(path);
    } catch (sendError) {
      toast(t("Couldn't send the image to Upscayl"), {
        description:
          sendError instanceof Error ? sendError.message : String(sendError),
      });
    } finally {
      setSendingToUpscayl(false);
    }
  };

  const clampPan = (
    next: { x: number; y: number },
    level: number = zoomLevel,
  ) => {
    const box = canvasRef.current?.getBoundingClientRect();
    if (!box) return { x: 0, y: 0 };
    const scale = level / 100;
    const maxX = ((scale - 1) * box.width) / 2;
    const maxY = ((scale - 1) * box.height) / 2;
    return {
      x: Math.min(maxX, Math.max(-maxX, next.x)),
      y: Math.min(maxY, Math.max(-maxY, next.y)),
    };
  };

  useEffect(() => {
    if (zoomLevel <= MIN_ZOOM) setPan({ x: 0, y: 0 });
    else setPan((current) => clampPan(current, zoomLevel));
  }, [zoomLevel]);

  const importImage = async (path: string): Promise<boolean> => {
    if (!path) return false;

    if (statusRef.current === "processing") {
      activeRunId.current = 0;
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
    setPeek(false);
    setBackdrop(ALPHA_BACKDROP);
    setFeather(0);
    setShadow(DEFAULT_DROP_SHADOW);
    setShadowOpen(false);
    setZoom(`${MIN_ZOOM}`);
    setPan({ x: 0, y: 0 });
    setPickedOutputDir(null);
    activeRunId.current = 0;
    statusRef.current = "ready";

    try {
      const size = await window.electron.invoke(
        ELECTRON_COMMANDS.GET_FILE_SIZE,
        path,
      );
      setFileSize(typeof size === "number" ? size : null);
    } catch {
      setFileSize(null);
    }
    return latestImportPath.current === path;
  };

  const openRecent = (entry: (typeof recent)[number]) => {
    if (statusRef.current === "processing") {
      activeRunId.current = 0;
      window.electron.send(ELECTRON_COMMANDS.REMOVE_BACKGROUND_STOP);
    }
    latestImportPath.current = entry.inputPath;
    skipAutoSave.current = true;
    saveRequest.current += 1;
    setSaveState("idle");
    setSavedPath("");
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
    setPeek(false);
    setBackdrop(ALPHA_BACKDROP);
    setFeather(0);
    setShadow(DEFAULT_DROP_SHADOW);
    setShadowOpen(false);
    setZoom(`${MIN_ZOOM}`);
    setPan({ x: 0, y: 0 });
    setPickedOutputDir(null);
    setStatus("complete");
    statusRef.current = "complete";
    void window.electron
      .invoke(ELECTRON_COMMANDS.GET_FILE_SIZE, entry.inputPath)
      .then((size: unknown) => {
        if (latestImportPath.current === entry.inputPath)
          setFileSize(typeof size === "number" ? size : null);
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (!incoming?.path) return;
    const path = incoming.path;
    void importImage(path).then((ready) => {
      if (ready) startProcessing(path);
    });
  }, [incoming?.id]);

  useEffect(() => {
    onStatusChange?.(status);
  }, [status, onStatusChange]);

  const browseForImage = async () => {
    const path = await window.electron.invoke(ELECTRON_COMMANDS.SELECT_FILE);
    if (typeof path === "string") await importImage(path);
  };

  const chooseOutputFolder = async () => {
    const path = await window.electron.invoke(ELECTRON_COMMANDS.SELECT_FOLDER);
    if (typeof path === "string") {
      setOutputPath(path);
      setPickedOutputDir(path);
    } else {
      setOutputPath(null);
      setPickedOutputDir(null);
    }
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

  const startProcessing = (path: string = inputPath) => {
    if (!path || statusRef.current === "processing") return;
    const runId = ++nextRunId.current;
    activeRunId.current = runId;
    statusRef.current = "processing";
    setStatus("processing");
    setStage("decode");
    setError("");
    setResultPath("");
    window.electron.send(ELECTRON_COMMANDS.REMOVE_BACKGROUND, {
      inputPath: path,
      runId,
    });
  };

  const cancelProcessing = () => {
    activeRunId.current = 0;
    window.electron.send(ELECTRON_COMMANDS.REMOVE_BACKGROUND_STOP);
    setStatus("ready");
    setStage(null);
  };

  const reset = () => {
    if (statusRef.current === "processing")
      window.electron.send(ELECTRON_COMMANDS.REMOVE_BACKGROUND_STOP);
    activeRunId.current = 0;
    latestImportPath.current = "";
    setStatus("empty");
    setInputPath("");
    setResultPath("");
    setDimensions({ width: 0, height: 0 });
    setFileSize(null);
    setStage(null);
    setError("");
    setShowOriginal(false);
    setPeek(false);
    setBackdrop(ALPHA_BACKDROP);
    setFeather(0);
    setShadow(DEFAULT_DROP_SHADOW);
    setShadowOpen(false);
    setZoom(`${MIN_ZOOM}`);
    setPan({ x: 0, y: 0 });
    setPickedOutputDir(null);
  };

  useEffect(() => {
    const onProgress = (_event: unknown, payload: RemoveBackgroundProgress) => {
      const reported = payload?.stage as string | undefined;
      const next = reported ? (ENGINE_STAGES[reported] ?? reported) : "";
      if (
        payload?.runId !== activeRunId.current ||
        !stageOrder.includes(next as RemoveBackgroundStage)
      )
        return;
      setStatus("processing");
      setStage(next as RemoveBackgroundStage);
    };
    const onDone = (_event: unknown, payload: RemoveBackgroundDone) => {
      if (payload?.runId !== activeRunId.current || !payload?.outputPath)
        return;
      activeRunId.current = 0;
      setResultPath(payload.outputPath);
      setDimensions({ width: payload.width, height: payload.height });
      setStage(null);
      setStatus("complete");
      setShowOriginal(false);
    };
    const onError = (_event: unknown, payload: RemoveBackgroundError) => {
      if (payload?.runId !== activeRunId.current) return;
      activeRunId.current = 0;
      setStatus("error");
      setStage(null);
      setError(
        payload?.message ||
          tRef.current("Background removal failed. Try another image."),
      );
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
  }, []);

  useEffect(() => {
    const isEditable = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return (
        !!el &&
        (el.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))
      );
    };
    const isInteractive = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return (
        !!el &&
        typeof el.closest === "function" &&
        !!el.closest(
          'button, a[href], summary, [role="button"], [role="link"], [role="checkbox"], [role="switch"], [role="slider"], [role="menuitem"], [role="option"], [role="tab"], [role="radio"]',
        )
      );
    };
    const OVERLAY_SELECTOR =
      '[role="dialog"][data-state="open"],[role="menu"][data-state="open"],[data-radix-popper-content-wrapper]';
    const overlayOpen = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      if (
        el &&
        typeof el.closest === "function" &&
        el.closest(OVERLAY_SELECTOR)
      )
        return true;
      return !!document.querySelector(OVERLAY_SELECTOR);
    };
    const visible = () => {
      const el = sectionRef.current;
      return !!el && el.getClientRects().length > 0;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!visible() || isEditable(event.target)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (overlayOpen(event.target)) return;
      if (
        event.code === "Space" &&
        status === "complete" &&
        viewMode !== "slider"
      ) {
        if (isInteractive(event.target)) return;
        event.preventDefault();
        setPeek(true);
      } else if (
        event.key.toLowerCase() === "r" &&
        !event.repeat &&
        status === "ready"
      ) {
        startProcessing();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") setPeek(false);
    };
    const onBlur = () => setPeek(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [status, inputPath, viewMode]);

  const hasCutout = status === "complete";
  const sliderActive = hasCutout && viewMode === "slider";
  const extension = inputPath.split(".").pop()?.toUpperCase() ?? "";
  const sliderAspect =
    dimensions.width > 0 && dimensions.height > 0
      ? dimensions.width / dimensions.height
      : 1;

  return (
    <div ref={sectionRef} className="flex size-full min-h-0 gap-2">
      {status === "empty" ? (
        <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-4xl border bg-card">
          <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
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
                  if (event.currentTarget.contains(event.relatedTarget as Node))
                    return;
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
                        <path
                          key={d}
                          className="cursor-ray"
                          d={d}
                          pathLength={1}
                        />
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
                          className="group/recent transparency-grid aspect-square w-full overflow-hidden rounded-2xl border border-foreground/10 bg-foreground/5 outline-none hover:border-foreground/25 focus-visible:ring-2"
                        >
                          <img
                            src={imageUrl(entry.thumbPath || entry.outputPath)}
                            alt={getFilenameFromPath(entry.inputPath)}
                            loading="lazy"
                            decoding="async"
                            draggable={false}
                            onError={() =>
                              setBrokenRecents((current) =>
                                new Set(current).add(entry.id),
                              )
                            }
                            className="size-full object-contain p-1 transition-transform duration-200 group-hover/recent:scale-105"
                          />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {recent.length === 0 && (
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
                          <Icon
                            ref={tileHovers[index].ref}
                            className="size-5"
                            aria-hidden="true"
                          />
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
              )}
            </div>
          </div>
        </section>
      ) : (
        <section className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-4xl border bg-card">
          <DotPattern className="inset-0 [mask-image:none] text-foreground/[0.09]" />
          <div
            ref={canvasRef}
            className={cn(
              "relative min-h-0 flex-1 overflow-hidden",
              zoomLevel > MIN_ZOOM &&
                !sliderActive &&
                "cursor-grab active:cursor-grabbing",
            )}
            onPointerDown={(event) => {
              if (event.button !== 0 || zoomLevel <= MIN_ZOOM || sliderActive)
                return;
              event.currentTarget.setPointerCapture(event.pointerId);
              panDrag.current = {
                x: event.clientX - pan.x,
                y: event.clientY - pan.y,
              };
            }}
            onPointerMove={(event) => {
              if (!panDrag.current) return;
              setPan(
                clampPan({
                  x: event.clientX - panDrag.current.x,
                  y: event.clientY - panDrag.current.y,
                }),
              );
            }}
            onPointerUp={() => {
              panDrag.current = null;
            }}
            onPointerCancel={() => {
              panDrag.current = null;
            }}
          >
            {sliderActive ? (
              <div
                className="absolute inset-0 flex items-center justify-center px-6 pt-6 pb-2 sm:px-10 sm:pt-10"
                style={{ containerType: "size" }}
              >
                <div
                  className={cn(
                    "overflow-hidden rounded-md shadow-2xl ring-1 shadow-black/40 ring-foreground/10",
                    backdrop === ALPHA_BACKDROP && "transparency-grid",
                  )}
                  style={{
                    aspectRatio: sliderAspect,
                    width: `min(100cqw, 100cqh * ${sliderAspect})`,
                    ...(backdrop !== ALPHA_BACKDROP
                      ? { backgroundColor: backdrop }
                      : {}),
                  }}
                >
                  <SliderView
                    sanitizedImagePath={sanitizePath(inputPath)}
                    sanitizedUpscaledImagePath={sanitizePath(resultPath)}
                    afterSrc={featheredUrl || undefined}
                    beforeSize=""
                    afterSize=""
                    scale=""
                    isMaximized={false}
                    zoomAmount={zoom}
                    afterLabel={t("Cutout")}
                  />
                </div>
              </div>
            ) : (
              <div
                className="absolute inset-0 flex items-center justify-center px-6 pt-6 pb-2 sm:px-10 sm:pt-10"
                style={{ containerType: "size" }}
              >
                {previewPath && (
                  <img
                    src={previewUrl}
                    alt={previewAlt}
                    draggable="false"
                    onLoad={(event) => {
                      if (
                        (showingCutout && !featheredUrl) ||
                        status !== "complete"
                      ) {
                        setDimensions({
                          width: event.currentTarget.naturalWidth,
                          height: event.currentTarget.naturalHeight,
                        });
                      }
                    }}
                    style={{
                      transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoomLevel / 100})`,
                      ...(showingCutout &&
                      featheredUrl &&
                      dimensions.width > 0 &&
                      dimensions.height > 0
                        ? {
                            aspectRatio: `${dimensions.width} / ${dimensions.height}`,
                            width: `min(100cqw, 100cqh * ${dimensions.width / dimensions.height}, ${dimensions.width}px)`,
                            height: "auto",
                          }
                        : {}),
                      ...(showingCutout && backdrop !== ALPHA_BACKDROP
                        ? { backgroundColor: backdrop }
                        : {}),
                    }}
                    className={cn(
                      "block max-h-full max-w-full min-w-0 rounded-md object-contain shadow-2xl ring-1 shadow-black/40 ring-foreground/10 select-none",
                      showingCutout &&
                        backdrop === ALPHA_BACKDROP &&
                        "transparency-grid",
                    )}
                  />
                )}
              </div>
            )}
          </div>

          <div
            className="relative z-20 flex shrink-0 items-center justify-center px-2 pt-2 pb-6"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <div
              data-slot="viewport-toolbar"
              className="inline-flex max-w-full items-center gap-2 overflow-x-auto rounded-4xl border bg-popover/75 p-2 shadow-lg backdrop-blur-xl transition-transform **:data-[slot=separator]:my-auto"
            >
              <div className="flex shrink-0 items-center gap-0.5 rounded-full border bg-background/40 p-0.5">
                {[
                  {
                    value: "cutout" as const,
                    label: t("Cutout View"),
                    Icon: EraserIcon,
                    hover: cutoutHover,
                  },
                  {
                    value: "slider" as const,
                    label: t("Slider View"),
                    Icon: SliderViewIcon,
                    hover: sliderHover,
                  },
                ].map(({ value, label, Icon, hover }) => (
                  <ToolbarHint key={value} label={label}>
                    <Button
                      aria-label={label}
                      aria-pressed={viewMode === value}
                      disabled={!hasCutout}
                      variant={viewMode === value ? "default" : "ghost"}
                      onClick={() => {
                        setViewMode(value);
                        setPeek(false);
                      }}
                      size="icon-sm"
                      {...hover.hoverProps}
                    >
                      <Icon ref={hover.ref} className="size-4" />
                    </Button>
                  </ToolbarHint>
                ))}
                <ToolbarHint
                  label={showOriginal ? t("Show Cutout") : t("Show Original")}
                >
                  <Button
                    {...originalHover.hoverProps}
                    aria-label={t("Show Original")}
                    aria-pressed={showOriginal}
                    disabled={!hasCutout || sliderActive}
                    variant={showOriginal ? "default" : "ghost"}
                    size="icon-sm"
                    onClick={() => {
                      setShowOriginal((current) => !current);
                      setPeek(false);
                    }}
                  >
                    <EyeToggleIcon
                      ref={originalHover.ref}
                      closed={showOriginal}
                      className="size-4"
                    />
                  </Button>
                </ToolbarHint>
              </div>
              <Separator orientation="vertical" className="h-6 w-px shrink-0" />
              <ZoomSlider
                zoomAmount={zoom}
                setZoomAmount={setZoom}
                disabled={!previewPath}
              />
              {recentBackdrops.length > 0 && (
                <>
                  <Separator
                    orientation="vertical"
                    className="h-6 w-px shrink-0"
                  />
                  <div className="flex shrink-0 items-center gap-2 px-1.5">
                    {recentBackdrops
                      .slice(0, MAX_RECENT_BACKDROPS)
                      .map((value) => {
                        const label =
                          value === ALPHA_BACKDROP ? t("Alpha") : value;
                        const selected =
                          backdrop.toLowerCase() === value.toLowerCase();
                        return (
                          <ToolbarHint key={value} label={label}>
                            <BackdropSwatch
                              value={value}
                              selected={selected}
                              onSelect={setBackdrop}
                              label={label}
                              disabled={!hasCutout}
                              className={cn(
                                "size-6 rounded-full",
                                selected &&
                                  hasCutout &&
                                  "ring-2 ring-foreground ring-offset-2 ring-offset-popover",
                              )}
                            />
                          </ToolbarHint>
                        );
                      })}
                  </div>
                </>
              )}
              <Separator orientation="vertical" className="h-6 w-px shrink-0" />
              <ToolbarInfoDrawer
                label={t("Image info")}
                className="shrink-0"
                disabled={!inputPath}
              >
                <InfoOverview
                  title={t("Image info")}
                  hero={{
                    label: t("Dimensions"),
                    value:
                      dimensions.width > 0 && dimensions.height > 0 ? (
                        <>
                          <StatNumber value={dimensions.width} /> ×{" "}
                          <StatNumber value={dimensions.height} />
                        </>
                      ) : (
                        "—"
                      ),
                  }}
                  counts={[
                    {
                      label: t("File size"),
                      value: fileSize !== null ? formatFileSize(fileSize) : "—",
                    },
                    { label: t("Format"), value: extension || "—" },
                    {
                      label: t("Megapixels"),
                      value:
                        dimensions.width > 0 && dimensions.height > 0
                          ? (
                              (dimensions.width * dimensions.height) /
                              1_000_000
                            ).toFixed(1)
                          : "—",
                    },
                  ]}
                  details={[
                    { label: t("File name"), value: filename, title: filename },
                    {
                      label: t("Location"),
                      value: imageDir,
                      title: inputPath,
                    },
                    {
                      label: t("Status"),
                      value: hasCutout
                        ? t("Background removed")
                        : status === "processing"
                          ? t("Processing…")
                          : status === "error"
                            ? t("Error")
                            : t("Ready"),
                    },
                  ]}
                />
              </ToolbarInfoDrawer>
              <Separator orientation="vertical" className="h-6 w-px shrink-0" />
              <ToolbarHint label={t("Start over")}>
                <Button
                  {...resetHover.hoverProps}
                  variant="destructive"
                  size="icon"
                  className="shrink-0"
                  onClick={reset}
                  aria-label={t("Start over")}
                >
                  <RotateCcwIcon ref={resetHover.ref} className="size-4" />
                </Button>
              </ToolbarHint>
            </div>
          </div>

          {status === "processing" && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-background/65 p-6 text-center backdrop-blur-[2px]">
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
                  "This happens locally. You can follow each step in the side panel.",
                )}
              </p>
            </div>
          )}

          {status === "error" && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-background/80 p-6 backdrop-blur-[2px]">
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
        </section>
      )}

      {status !== "empty" && (
        <aside
          ref={setPanelEl}
          className="relative flex min-w-xs flex-col overflow-hidden rounded-4xl border bg-secondary glass-panel"
        >
          <div className="animate-step-in animate flex h-full min-h-0 max-w-[320px] flex-col gap-3 overflow-hidden px-3 py-3 [@media(max-height:639px)]:overflow-y-auto [@media(max-height:679px)]:gap-1.5! [@media(max-height:879px)]:gap-2 [@media(max-height:879px)]:py-2">
            <Step className="min-h-0 shrink gap-2 [@media(max-height:879px)]:gap-1.5">
              <StepHeading step={t("Step 1")} title={t("Select Image")} />
              <div className="flex min-h-0 flex-1 flex-col gap-2 [@media(max-height:879px)]:gap-1.5">
                <StepDropzone
                  isDragging={isStepDragging}
                  aria-label={t("Drag & drop an image")}
                  className={cn(
                    "[container-type:size] min-h-14 shrink overflow-hidden",
                    "[@container(max-height:103px)]:[&>svg]:hidden [@container(max-height:135px)]:[&>div:last-child]:hidden",
                  )}
                  title={t("Drag & drop an image")}
                  subtitle={t("or click to browse")}
                  onClick={() => void browseForImage()}
                  onDragEnter={(event) => {
                    event.preventDefault();
                    setIsStepDragging(true);
                  }}
                  onDragLeave={(event) => {
                    event.preventDefault();
                    setIsStepDragging(false);
                  }}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    setIsStepDragging(false);
                    void handleDrop(event);
                  }}
                />
                {inputPath && (
                  <SelectedImageCard
                    src={imageUrl(inputPath)}
                    name={getFilenameFromPath(inputPath)}
                    width={dimensions.width}
                    height={dimensions.height}
                    fileSize={fileSize}
                    compact
                    className="shrink-0 [@media(max-height:679px)]:[&>img]:size-10"
                  />
                )}
              </div>
            </Step>

            {hasCutout && (
              <Step className="shrink-0 gap-2 [@media(max-height:879px)]:gap-1.5">
                <StepHeading step={t("Step 2")} title={t("Adjust Cutout")} />
                <div className="flex flex-col gap-2">
                  <PanelCard {...backdropHover.hoverProps}>
                    <CardHeading
                      title={t("Backdrop Fill")}
                      value={backdropLabel}
                      icon={PaletteIcon}
                      iconRef={backdropHover.ref}
                      className="[@media(max-height:879px)]:hidden"
                    />
                    <div className="mt-2 grid grid-cols-4 gap-2 [@media(max-height:1011px)]:grid-cols-8 [@media(max-height:1011px)]:gap-1.5 [@media(max-height:879px)]:mt-0">
                      {[ALPHA_BACKDROP, ...BACKDROP_PRESETS].map((value) => (
                        <BackdropSwatch
                          key={value}
                          value={value}
                          selected={backdrop === value}
                          onSelect={applyBackdrop}
                          label={
                            value === ALPHA_BACKDROP ? t("Alpha") : undefined
                          }
                          showLabel
                          className={cn(
                            "h-9 rounded-lg [@media(max-height:1011px)]:h-8 [@media(max-height:1011px)]:[&>span]:hidden",
                            backdrop === value &&
                              "border-foreground/0 ring-2 ring-foreground ring-inset",
                          )}
                        />
                      ))}
                      <ColorPicker
                        className="w-full"
                        defaultValue={
                          backdrop === ALPHA_BACKDROP
                            ? BACKDROP_PRESETS[0]
                            : backdrop
                        }
                        positioning={{ placement: "bottom-end" }}
                        onValueChange={(details) =>
                          setBackdrop(
                            details.value.toString("hex").toUpperCase(),
                          )
                        }
                        onValueChangeEnd={(details) =>
                          rememberBackdrop(
                            details.value.toString("hex").toUpperCase(),
                          )
                        }
                      >
                        <ColorPickerTrigger
                          {...customColorHover.hoverProps}
                          aria-label={t("Custom color")}
                          style={
                            isCustomBackdrop
                              ? { backgroundColor: backdrop }
                              : undefined
                          }
                          className={cn(
                            "flex h-9 w-full items-center justify-center rounded-lg border border-foreground/10 bg-foreground/[0.03] text-muted-foreground transition-colors hover:text-foreground [@media(max-height:1011px)]:h-8",
                            isCustomBackdrop &&
                              "ring-2 ring-foreground ring-inset",
                          )}
                        >
                          <PaletteIcon
                            ref={customColorHover.ref}
                            className={cn(
                              "size-4",
                              isCustomBackdrop &&
                                "text-white mix-blend-difference",
                            )}
                          />
                        </ColorPickerTrigger>
                        <ColorPickerContent className="rounded-2xl">
                          <ColorPickerArea>
                            <ColorPickerAreaThumb />
                          </ColorPickerArea>
                          <div className="flex items-center gap-2">
                            <ColorPickerEyeDropperTrigger
                              variant="ghost"
                              aria-label={t("Sample color")}
                            />
                            <ColorPickerSlider
                              channel="hue"
                              className="flex-1"
                            />
                          </div>
                          <ColorPickerInput
                            aria-label={t("Hex color")}
                            className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 font-mono text-xs uppercase outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          />
                        </ColorPickerContent>
                      </ColorPicker>
                    </div>
                  </PanelCard>

                  <PanelCard
                    onMouseEnter={() => {
                      featherHover.hoverProps.onMouseEnter();
                      featherLabelHover.hoverProps.onMouseEnter();
                    }}
                    onMouseLeave={() => {
                      featherHover.hoverProps.onMouseLeave();
                      featherLabelHover.hoverProps.onMouseLeave();
                    }}
                  >
                    <CardHeading
                      title={t("Edge Feathering")}
                      icon={FeatherIcon}
                      iconRef={featherHover.ref}
                      className="[@media(max-height:1011px)]:hidden"
                    />
                    <div className="relative mt-2 [@media(max-height:1011px)]:mt-0">
                      <FilledSlider
                        aria-label={t("Edge Feathering")}
                        min={0}
                        max={MAX_FEATHER}
                        step={0.5}
                        value={[feather]}
                        onValueChange={([value]) => setFeather(value ?? 0)}
                      />
                      <div
                        className={cn(
                          "pointer-events-none absolute inset-0 z-10",
                          "inline-flex w-full items-center gap-1 px-3",
                          "font-medium text-white mix-blend-difference",
                        )}
                      >
                        <FeatherIcon
                          ref={featherLabelHover.ref}
                          className="hidden size-3.5 [@media(max-height:1011px)]:inline-flex"
                        />
                        <b>{t("Feather")}</b>
                        <span className="ms-auto tabular-nums">
                          {feather.toFixed(1)}
                        </span>
                        <b>px</b>
                      </div>
                    </div>
                  </PanelCard>

                  <Popover open={shadowOpen} onOpenChange={setShadowOpen}>
                    <PopoverAnchor asChild>
                      <div>
                        <PanelCard {...shadowHover.hoverProps}>
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor="remove-bg-shadow"
                              className="flex items-center gap-2 px-px text-sm font-medium"
                            >
                              <LayersIcon
                                ref={shadowHover.ref}
                                className="size-4 text-muted-foreground"
                              />
                              {t("Shadow")}
                            </label>
                            <div className="flex items-center gap-2">
                              {shadow.enabled && (
                                <PopoverTrigger asChild>
                                  <Button
                                    {...shadowSettingsHover.hoverProps}
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={t("Shadow")}
                                    className="-my-1 size-6 text-muted-foreground"
                                  >
                                    <Settings2Icon
                                      ref={shadowSettingsHover.ref}
                                      className="size-3.5"
                                    />
                                  </Button>
                                </PopoverTrigger>
                              )}
                              <Switch
                                id="remove-bg-shadow"
                                checked={shadow.enabled}
                                onCheckedChange={(enabled) => {
                                  updateShadow({ enabled });
                                  setShadowOpen(enabled);
                                }}
                              />
                            </div>
                          </div>
                        </PanelCard>
                      </div>
                    </PopoverAnchor>
                    <PopoverContent
                      {...shadowPopoverHover.hoverProps}
                      side="left"
                      align="start"
                      sideOffset={20}
                      collisionPadding={12}
                    >
                      <p className="flex items-center gap-2 px-1 pt-1 text-sm font-medium">
                        <LayersIcon
                          ref={shadowPopoverHover.ref}
                          className="size-4 text-muted-foreground"
                        />
                        {t("Shadow")}
                      </p>
                      {(
                        [
                          ["opacity", t("Opacity")],
                          ["blur", t("Blur")],
                          ["offset", t("Offset")],
                        ] as const
                      ).map(([key, label]) => (
                        <div key={key} className="relative">
                          <FilledSlider
                            aria-label={label}
                            min={0}
                            max={100}
                            step={1}
                            value={[shadow[key]]}
                            onValueChange={([value]) =>
                              updateShadow({ [key]: value ?? 0 })
                            }
                          />
                          <div
                            className={cn(
                              "pointer-events-none absolute inset-0 z-10",
                              "inline-flex w-full items-center gap-1 px-3",
                              "font-medium text-white mix-blend-difference",
                            )}
                          >
                            <b>{label}</b>
                            <span className="ms-auto tabular-nums">
                              {shadow[key]}
                            </span>
                            <b>%</b>
                          </div>
                        </div>
                      ))}
                    </PopoverContent>
                  </Popover>
                </div>
              </Step>
            )}

            <Step className="shrink-0 gap-2 [@media(max-height:879px)]:gap-1.5">
              <StepHeading
                step={hasCutout ? t("Step 3") : t("Step 2")}
                title={t("Set Output Folder")}
              />
              <OutputFolderButton
                path={outputDir}
                emptyHint={
                  FEATURE_FLAGS.APP_STORE_BUILD
                    ? ""
                    : t("Defaults to Image's path")
                }
                className="[@media(max-height:679px)]:py-1.5 [@media(max-height:679px)]:[&>span:first-child]:size-8"
                onClick={() => void chooseOutputFolder()}
              />
              {hasCutout && (
                <div className="flex min-h-7 items-center justify-between gap-2 px-1 text-xs text-muted-foreground">
                  <span className="flex min-w-0 items-center gap-1.5">
                    {saveState === "saving" ? (
                      <LoaderCircleIcon
                        className="size-3.5 shrink-0 animate-spin"
                        aria-hidden="true"
                      />
                    ) : saveState === "error" ? (
                      <AlertCircleIcon
                        className="size-3.5 shrink-0 text-destructive"
                        aria-hidden="true"
                      />
                    ) : hasUnsavedChanges ? (
                      <span
                        aria-hidden="true"
                        className="mx-1 size-1.5 shrink-0 rounded-full bg-amber-500"
                      />
                    ) : saveState === "saved" ? (
                      <CheckCircle2Icon
                        className="size-3.5 shrink-0 text-emerald-500"
                        aria-hidden="true"
                      />
                    ) : null}
                    <span className="truncate" aria-live="polite">
                      {!outputDir
                        ? t("Choose an output folder to save")
                        : saveState === "saving"
                          ? t("Saving…")
                          : saveState === "error"
                            ? t("Couldn't save the image")
                            : hasUnsavedChanges
                              ? t("Unsaved changes")
                              : saveState === "saved"
                                ? t("Saved to {folder}", {
                                    folder: outputFolderName,
                                  })
                                : ""}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    {savedPath && (
                      <ToolbarHint label={t("Show in folder")}>
                        <Button
                          {...showFolderHover.hoverProps}
                          variant="ghost"
                          size="icon-xs"
                          className="rounded-lg"
                          aria-label={t("Show in folder")}
                          onClick={() =>
                            window.electron.send(
                              ELECTRON_COMMANDS.SHOW_IN_FOLDER,
                              savedPath,
                            )
                          }
                        >
                          <FolderOpenIcon
                            ref={showFolderHover.ref}
                            className="size-3"
                          />
                        </Button>
                      </ToolbarHint>
                    )}
                    <Button
                      {...saveHover.hoverProps}
                      variant="secondary"
                      size="xs"
                      className="rounded-lg"
                      disabled={
                        !outputDir ||
                        saveState === "saving" ||
                        (!hasUnsavedChanges && saveState !== "error")
                      }
                      onClick={() => void saveResult()}
                    >
                      <SaveIcon ref={saveHover.ref} className="size-3" />
                      {t("Save")}
                    </Button>
                  </span>
                </div>
              )}
            </Step>

            <div className="animate-step-in flex flex-1 flex-col justify-end gap-2">
              <p className="step-heading sr-only">
                {hasCutout ? t("Step 4") : t("Step 3")}
              </p>
              {status === "processing" ? (
                <>
                  <div className="flex items-center justify-between gap-2 px-1 text-xs text-muted-foreground">
                    <span className="relative flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
                      <LoaderCircleIcon
                        className="size-3.5 shrink-0 animate-spin"
                        aria-hidden="true"
                      />
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.span
                          key={stage ?? "decode"}
                          aria-live="polite"
                          className="truncate"
                          initial={
                            reduceAnimations ? false : { opacity: 0, y: 6 }
                          }
                          animate={{ opacity: 1, y: 0 }}
                          exit={
                            reduceAnimations
                              ? { opacity: 0, transition: { duration: 0 } }
                              : { opacity: 0, y: -6 }
                          }
                          transition={{ duration: 0.18, ease: "easeOut" }}
                        >
                          {stage === "inference"
                            ? t("Removing background…")
                            : stage === "encode"
                              ? t("Finishing PNG…")
                              : t("Preparing image…")}
                        </motion.span>
                      </AnimatePresence>
                    </span>
                    <button
                      type="button"
                      className="shrink-0 rounded-md px-1 transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                      onClick={cancelProcessing}
                    >
                      {t("Cancel")}
                    </button>
                  </div>
                  <StepActionButton disabled>
                    <LoaderCircleIcon
                      className="animate-spin"
                      aria-hidden="true"
                    />
                    <span>{t("Processing…")}</span>
                  </StepActionButton>
                </>
              ) : status === "complete" ? (
                <>
                  {onSendToUpscayl && (
                    <button
                      {...sendHover.hoverProps}
                      type="button"
                      disabled={upscaylBusy || sendingToUpscayl}
                      title={
                        upscaylBusy
                          ? t("Finish the current job first")
                          : undefined
                      }
                      onClick={() => void sendResultToUpscayl()}
                      className="group flex w-full items-center gap-3 rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/15 via-primary/5 to-transparent p-3 text-left shadow-sm transition-colors hover:border-primary/40 hover:from-primary/25 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 [@media(max-height:1011px)]:gap-2 [@media(max-height:1011px)]:p-2"
                    >
                      <UpscaylSVGLogo
                        className="size-10 shrink-0 [@media(max-height:1011px)]:size-8"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {t("Send to Upscayl")}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground [@media(max-height:1011px)]:hidden">
                          {upscaylBusy
                            ? t("Finish the current job first")
                            : t("Upscale this cutout next")}
                        </span>
                      </span>
                      <ChevronRightIcon
                        ref={sendHover.ref}
                        className="size-4 shrink-0 text-muted-foreground"
                      />
                    </button>
                  )}
                  <StepActionButton
                    {...exportHover.hoverProps}
                    className="w-full [@media(max-height:679px)]:h-12!"
                    disabled={exporting}
                    onClick={() => void exportResult()}
                  >
                    {exporting ? (
                      <LoaderCircleIcon
                        className="animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <DownloadIcon ref={exportHover.ref} className="size-4" />
                    )}
                    <span className="truncate">{t("Export PNG")}</span>
                  </StepActionButton>
                </>
              ) : status === "error" ? (
                <>
                  <PanelCard className="border-destructive/20 bg-destructive/5">
                    <p className="text-sm font-medium text-destructive">
                      {t("Something went wrong")}
                    </p>
                    <p
                      title={error}
                      className="mt-1 line-clamp-3 text-xs leading-relaxed text-muted-foreground"
                    >
                      {error}
                    </p>
                  </PanelCard>
                  <Button
                    variant="secondary"
                    className="w-full rounded-2xl shadow-sm"
                    onClick={reset}
                  >
                    {t("Choose another image")}
                  </Button>
                  <StepActionButton
                    {...retryHover.hoverProps}
                    onClick={() => startProcessing()}
                    disabled={!inputPath}
                  >
                    <RefreshCwIcon ref={retryHover.ref} className="size-4" />
                    <span>{t("Try again")}</span>
                  </StepActionButton>
                </>
              ) : (
                <>
                  <p className="flex items-center justify-center gap-1.5 px-1 text-xs text-muted-foreground">
                    {t("Processing stays offline on your device.")}
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          {...helpHover.hoverProps}
                          type="button"
                          aria-label={t("What stays the same")}
                          className="shrink-0 rounded-full transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                        >
                          <HelpIcon ref={helpHover.ref} className="size-3.5" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent
                        side="top"
                        align="end"
                        alignOffset={-6}
                        collisionBoundary={panelEl}
                        collisionPadding={12}
                        className="block"
                      >
                        <p>{t("What stays the same")}</p>
                        <div className="mt-1 space-y-0.5">
                          {[
                            t("Original pixel dimensions"),
                            t("Soft edges and fine detail"),
                            t("Your source file"),
                          ].map((item) => (
                            <p key={item} className="flex items-center gap-1.5">
                              <CheckCircle2Icon
                                className="size-3 shrink-0 text-emerald-500"
                                aria-hidden="true"
                              />
                              {item}
                            </p>
                          ))}
                        </div>
                      </TooltipContent>
                    </Tooltip>
                  </p>
                  <StepActionButton
                    {...removeHover.hoverProps}
                    onClick={() => {
                      if (!inputPath) {
                        toast(t("No image selected"), {
                          description: t("Please select an image first"),
                        });
                        return;
                      }
                      startProcessing();
                    }}
                  >
                    <AnimatedSparklesIcon
                      ref={removeHover.ref}
                      className="size-4"
                    />
                    <span>{t("Remove background")}</span>
                  </StepActionButton>
                </>
              )}
            </div>
          </div>
        </aside>
      )}
    </div>
  );
};

export default RemoveBackground;
