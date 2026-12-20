import { useAtom, useAtomValue } from "jotai";
import React, { useEffect, useState } from "react";
import useLogger from "../../hooks/use-logger";
import {
  savedOutputPathAtom,
  cloudModeAtom,
  desktopUserAtom,
  cloudEnhancementsAtom,
  selectedModelIdAtom,
  progressAtom,
  rememberOutputFolderAtom,
  scaleAtom,
  customWidthAtom,
  useCustomWidthAtom,
  saveImageAsAtom,
  reduceAnimationsAtom,
} from "@/atoms/user-settings-atom";
import { FEATURE_FLAGS } from "@common/feature-flags";
import { ELECTRON_COMMANDS } from "@common/electron-commands";
import { CLOUD_MODELS } from "@common/models-list";
import { toast } from "sonner";
import { translationAtom } from "@/atoms/translations-atom";
import { SelectImageScale } from "../settings-tab/select-image-scale";
import SelectModelDialog from "./select-model-dialog";
import { ImageFormat } from "@/lib/valid-formats";
import { Button } from "@/components/ui/button";
import { motion, useAnimation, type Variants } from "motion/react";
import {
  ChevronRightIcon,
  CloudIcon,
  FileImageIcon,
  LayersIcon,
  LockKeyholeIcon,
  MonitorIcon,
  SparklesIcon,
  TriangleAlertIcon,
} from "lucide-react";
import {
  FoldersIcon,
  UploadIcon,
  useIconHover,
} from "@/components/animated-icons";
import { Badge } from "@/components/ui/badge";
import { SelectImageFormat } from "../settings-tab/select-image-format";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { sanitizePath } from "@common/sanitize-path";
import getFilenameFromPath from "@common/get-file-name";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import GallerySend from "@/components/icons/gallery-send";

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

interface IProps {
  onStepsScroll: React.UIEventHandler<HTMLDivElement>;
  selectImageHandler: () => Promise<void>;
  selectFolderHandler: () => Promise<void>;
  importDroppedPath: (path: string) => Promise<void>;
  imagePath: string;
  upscaylHandler: (cloudModel?: string) => Promise<void>;
  batchMode: boolean;
  setBatchMode: React.Dispatch<React.SetStateAction<boolean>>;
  doubleUpscayl: boolean;
  setDoubleUpscayl: React.Dispatch<React.SetStateAction<boolean>>;
  dimensions: {
    width: number | null;
    height: number | null;
  };
  setSaveImageAs: React.Dispatch<React.SetStateAction<ImageFormat>>;
  setGpuId: React.Dispatch<React.SetStateAction<string>>;
  onSendToRemoveBackground?: () => void;
  removeBackgroundBusy?: boolean;
}

const ROCKET_LAUNCH: Variants = {
  normal: { x: 0, y: 0, opacity: 1 },
  animate: {
    x: 70,
    y: -70,
    opacity: 0,
    transition: { duration: 0.35, ease: "easeIn" },
  },
};

function UpscaylSteps({
  onStepsScroll,
  selectImageHandler,
  selectFolderHandler,
  importDroppedPath,
  imagePath,
  upscaylHandler,
  batchMode,
  setBatchMode,
  doubleUpscayl,
  setDoubleUpscayl,
  dimensions,
}: IProps) {
  const [scale, setScale] = useAtom(scaleAtom);
  const user = useAtomValue(desktopUserAtom);
  const [cloudEnabled, setCloud] = useAtom(cloudModeAtom);
  const cloud = !!user && cloudEnabled;

  const [cloudModel, setCloudModel] = useState(CLOUD_MODELS[0].id);
  const [enhancements, setEnhancements] = useAtom(cloudEnhancementsAtom);
  const [desktopModel, setDesktopModel] = useAtom(selectedModelIdAtom);

  const [outputPath, setOutputPath] = useAtom(savedOutputPathAtom);
  const [progress, setProgress] = useAtom(progressAtom);
  const [saveImageAs, setSaveImageAs] = useAtom(saveImageAsAtom);
  const [isInputDragging, setIsInputDragging] = useState(false);
  const [fileSize, setFileSize] = useState<number | null>(null);
  const rememberOutputFolder = useAtomValue(rememberOutputFolderAtom);
  const customWidth = useAtomValue(customWidthAtom);
  const useCustomWidth = useAtomValue(useCustomWidthAtom);

  const logit = useLogger();
  const t = useAtomValue(translationAtom);
  const uploadHover = useIconHover();
  const foldersHover = useIconHover();
  const outputHover = useIconHover();
  const rocketControls = useAnimation();
  const [launching, setLaunching] = useState(false);
  const reduceAnimations = useAtomValue(reduceAnimationsAtom);

  // HANDLERS
  const setExportType = (format: ImageFormat) => {
    setSaveImageAs(format);
  };

  const outputParts = outputPath?.split(/[\\/]/).filter(Boolean) ?? [];
  const outputFolderName = outputParts.at(-1) ?? outputPath;
  let outputHint = "";
  if (outputPath && outputFolderName) {
    outputHint = outputPath.slice(
      0,
      outputPath.lastIndexOf(outputFolderName) - 1,
    );
  } else if (!batchMode && !FEATURE_FLAGS.APP_STORE_BUILD) {
    outputHint = t("Defaults to Image's path");
  }

  const outputHandler = async () => {
    const path = await window.electron.invoke(ELECTRON_COMMANDS.SELECT_FOLDER);
    if (path !== null) {
      logit("🗂 Setting Output Path: ", path);
      setOutputPath(path);
    } else {
      setOutputPath(null);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setIsInputDragging(false);

    const file = event.dataTransfer.files[0];
    const path = file ? window.electron.getPathForFile(file) : "";
    if (path) void importDroppedPath(path);
  };

  useEffect(() => {
    let cancelled = false;

    if (!imagePath) {
      setFileSize(null);
      return;
    }

    const getFileSize = async () => {
      try {
        const size = await window.electron.invoke(
          ELECTRON_COMMANDS.GET_FILE_SIZE,
          imagePath,
        );

        if (typeof size === "number") return size;
      } catch {
        // The renderer can refresh before Electron restarts its main process.
      }

      const response = await fetch("file:///" + sanitizePath(imagePath));
      return (await response.blob()).size;
    };

    void getFileSize()
      .then((size) => {
        if (!cancelled) setFileSize(size);
      })
      .catch(() => {
        if (!cancelled) setFileSize(null);
      });

    return () => {
      cancelled = true;
    };
  }, [imagePath]);

  // const { upscayl: upscaylResolution } = useUpscaylResolution({
  //   dimensions,
  //   customWidth,
  //   useCustomWidth,
  //   doubleUpscayl,
  //   scale,
  // });
  return (
    <div className="animate-step-in animate flex min-h-0 max-w-[320px] flex-1 flex-col px-3 py-4">
      <Tabs
        value={cloud ? "cloud" : "local"}
        onValueChange={(mode) => setCloud(mode === "cloud")}
        className="shrink-0"
      >
        <TabsList
          aria-label={t("Processing mode")}
          className="grid h-10 w-full grid-cols-2 rounded-2xl bg-foreground/5 [&_[data-state=active]]:bg-background [&_[data-state=active]]:text-foreground [&_[data-state=active]]:shadow-sm"
        >
          <TabsTrigger value="local" disabled={!!progress}>
            <MonitorIcon />
            {t("Local")}
          </TabsTrigger>
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="flex h-full" tabIndex={user ? undefined : 0}>
                <TabsTrigger value="cloud" disabled={!user || !!progress}>
                  <CloudIcon />
                  {t("Cloud")}
                  {!user && <LockKeyholeIcon className="size-3" />}
                </TabsTrigger>
              </span>
            </TooltipTrigger>
            <TooltipContent>
              {user
                ? t("Uploads one image and uses Cloud credits.")
                : t("Log in to use Upscayl Cloud.")}
            </TooltipContent>
          </Tooltip>
        </TabsList>
        {cloud && batchMode && (
          <p className="text-center text-xs text-muted-foreground">
            {t("Select a single image or switch to local.")}
          </p>
        )}
      </Tabs>
      <div
        onScroll={onStepsScroll}
        className="-mx-3 flex min-h-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto px-3 py-4 [overflow-anchor:none] [&>div]:shrink-0"
      >
        {/* STEP 1 */}
        <div className="animate-step-in flex flex-col gap-3">
          <div className="step-heading flex items-center gap-2 text-sm">
            <span className="max-w-full rounded-lg bg-foreground/10 px-2 leading-snug font-medium wrap-break-word">
              {t("Step 1")}
            </span>
            <h3 className="font-medium">{t("Select Image")}</h3>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                disabled={!!progress}
                onDragEnter={(event) => {
                  event.preventDefault();
                  setIsInputDragging(true);
                }}
                onDragLeave={(event) => {
                  event.preventDefault();
                  setIsInputDragging(false);
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={handleDrop}
                className={cn(
                  "group flex h-42 w-full flex-col items-center justify-center",
                  "gap-3 rounded-3xl border border-dashed px-5 text-center",
                  "transition-all duration-200",
                  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                  isInputDragging
                    ? "border-primary bg-primary/5"
                    : "border-border bg-foreground/1 hover:border-primary/50 hover:bg-muted/80",
                )}
              >
                <GallerySend
                  className={cn(
                    "size-10 text-muted-foreground transition-colors",
                    "group-hover:text-foreground",
                    isInputDragging && "text-primary",
                  )}
                  strokeWidth={1.65}
                />

                <div className="flex flex-col items-center gap-1">
                  <span className="text-sm font-semibold tracking-tight">
                    {cloud
                      ? t("Drag & drop an image")
                      : t("Drag & drop an image or folder")}
                  </span>

                  <span className="text-xs text-muted-foreground">
                    {t("or click to browse")}
                  </span>
                </div>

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
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center" className="w-56">
              <DropdownMenuItem
                onSelect={() => void selectImageHandler()}
                {...uploadHover.hoverProps}
              >
                <UploadIcon ref={uploadHover.ref} className="size-4" />
                {t("Upload Image")}
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={cloud}
                onSelect={() => void selectFolderHandler()}
                {...foldersHover.hoverProps}
              >
                <FoldersIcon ref={foldersHover.ref} className="size-4" />
                {t("Choose Folder")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {!batchMode && imagePath && (
            <div className="flex items-center gap-2 rounded-2xl border bg-background/40 p-2">
              <img
                src={"file:///" + sanitizePath(imagePath)}
                alt=""
                className="size-16 shrink-0 rounded-xl object-cover"
              />
              <div className="min-w-0 space-y-1 text-xs">
                <p className="truncate font-medium">
                  {getFilenameFromPath(imagePath)}
                </p>
                {dimensions.width && dimensions.height && (
                  <p className="text-muted-foreground">
                    {dimensions.width} × {dimensions.height} px
                  </p>
                )}
                {fileSize !== null && (
                  <p className="mt-auto text-muted-foreground">
                    {formatFileSize(fileSize)}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* STEP 2: UPSCALE SETTINGS */}
        <div className="animate-step-in group flex flex-col gap-3">
          <div className="step-heading flex items-center gap-2 text-sm">
            <span className="max-w-full rounded-lg bg-foreground/10 px-2 leading-snug font-medium wrap-break-word">
              {t("Step 2")}
            </span>
            <h3 className="font-medium">{t("Select AI Model")}</h3>
          </div>
          <div>
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-3">
                <SelectModelDialog
                  mode={cloud ? "cloud" : "desktop"}
                  selectedModelId={cloud ? cloudModel : desktopModel}
                  onSelect={cloud ? setCloudModel : setDesktopModel}
                />
                {cloud && (
                  <div className="flex flex-col gap-3 rounded-2xl border border-foreground/6 bg-foreground/1 p-3">
                    {(["enhanceFace", "restoreDetails"] as const).map((key) => {
                      const label =
                        key === "enhanceFace"
                          ? t("Face Refinement")
                          : t("Detail Recovery");

                      return (
                        <div key={key} className="flex flex-col gap-1.5">
                          <span className="text-sm font-medium">{label}</span>
                          <ToggleGroup
                            type="single"
                            aria-label={label}
                            variant="outline"
                            size="sm"
                            spacing={0}
                            className="w-full [&>button]:flex-auto [&>button]:text-xs [&>button[data-state=on]]:bg-primary [&>button[data-state=on]]:text-primary-foreground"
                            disabled={!enhancements || !!progress}
                            value={enhancements?.[key] ?? "off"}
                            onValueChange={(value) => {
                              if (enhancements && value) {
                                setEnhancements({
                                  ...enhancements,
                                  [key]: value,
                                });
                              }
                            }}
                          >
                            <ToggleGroupItem value="off">
                              {t("Off")}
                            </ToggleGroupItem>
                            <ToggleGroupItem value="pro">
                              Pro +1
                            </ToggleGroupItem>
                            <ToggleGroupItem value="max">
                              Max +2
                            </ToggleGroupItem>
                          </ToggleGroup>
                        </div>
                      );
                    })}
                    <p className="text-xs text-muted-foreground">
                      {enhancements
                        ? t("Extra credits per enhancement: Pro +1, Max +2.")
                        : t("Requires a paid plan or purchased credits.")}
                    </p>
                  </div>
                )}
                {!cloud && !batchMode && (
                  <FieldGroup>
                    <FieldLabel
                      htmlFor="double-upscayl-toggle"
                      className="border-foreground/6 bg-foreground/1 text-secondary-foreground hover:bg-foreground/6 has-[>[data-slot=field]]:rounded-2xl *:data-[slot=field]:px-3.25"
                    >
                      <Field orientation="horizontal" className="items-start">
                        <FieldContent>
                          <FieldTitle>
                            <LayersIcon className="size-4 text-muted-foreground" />
                            {t("Double Upscayl")}
                          </FieldTitle>
                          <FieldDescription className="max-w-full pl-6 text-xs leading-snug whitespace-normal">
                            {t("Runs upscayl twice on your image.")}
                          </FieldDescription>
                          {doubleUpscayl && (
                            <p className="flex items-start gap-2 pt-2 pl-6 text-xs text-amber-600 dark:text-amber-400">
                              <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" />
                              {t("Much slower, and may struggle above 4X.")}
                            </p>
                          )}
                        </FieldContent>
                        <Switch
                          id="double-upscayl-toggle"
                          checked={doubleUpscayl}
                          onCheckedChange={(isChecked) => {
                            if (isChecked) setDoubleUpscayl(true);
                            else setDoubleUpscayl(false);
                          }}
                        />
                      </Field>
                    </FieldLabel>
                  </FieldGroup>
                )}
              </div>
              <div className="rounded-2xl border border-foreground/6 bg-foreground/1 p-3 [&_.step-heading]:pl-px [&>div]:mt-0">
                <SelectImageScale scale={scale} setScale={setScale} hideInfo />
              </div>

              {/* SAVE IMAGE AS */}
              <div className="flex flex-col gap-2 rounded-2xl border border-foreground/6 bg-foreground/1 p-3 [&_button[data-variant=outline]]:border-foreground/10 [&_button[data-variant=outline]]:bg-white [&_button[data-variant=outline]]:shadow-sm dark:[&_button[data-variant=outline]]:border-foreground/15 dark:[&_button[data-variant=outline]]:bg-foreground/8">
                <span className="flex w-fit items-center gap-2 px-px text-sm font-medium capitalize">
                  <FileImageIcon className="size-4 text-muted-foreground" />
                  {t("SAVE IMAGE AS").toLowerCase()}
                </span>

                <SelectImageFormat
                  batchMode={batchMode}
                  saveImageAs={saveImageAs}
                  setExportType={setExportType}
                  hideLabel
                />
              </div>
            </div>
          </div>
        </div>

        {/* STEP 3 */}
        <div className="animate-step-in flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <div className="step-heading flex items-center gap-2 text-sm">
              <span className="rounded-lg bg-foreground/10 px-2 leading-snug font-medium">
                {t("Step 3")}
              </span>
              <h3 className="font-medium">{t("Set Output Folder")}</h3>
              {FEATURE_FLAGS.APP_STORE_BUILD && (
                <button
                  className="cursor-pointer"
                  onClick={() =>
                    alert(
                      t(
                        "Due to MacOS App Store security restrictions, Upscayl requires you to select an output folder everytime you start it.\n\nTo avoid this, you can permanently save a default output folder in the Upscayl 'Settings' tab.",
                      ),
                    )
                  }
                >
                  <Badge variant="outline" className="text-xs">
                    ?
                  </Badge>
                </button>
              )}
            </div>
            {!outputPath && FEATURE_FLAGS.APP_STORE_BUILD && (
              <div className="text-xs">
                <Badge variant="outline" className="uppercase">
                  {t("Not Selected")}
                </Badge>
              </div>
            )}
          </div>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                className="h-auto w-full min-w-0 justify-start gap-2 rounded-2xl border border-foreground/6! bg-foreground/1 px-3 py-3 text-left whitespace-normal hover:border-foreground/10 dark:border-foreground/15"
                onClick={outputHandler}
                {...outputHover.hoverProps}
              >
                <FoldersIcon
                  ref={outputHover.ref}
                  className="mt-1 size-4 self-start text-muted-foreground"
                />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate font-semibold text-foreground">
                    {outputFolderName || t("Choose Folder")}
                  </span>
                  {outputHint && (
                    <span className="truncate text-xs leading-snug font-normal text-muted-foreground">
                      {outputHint}
                    </span>
                  )}
                </span>
                <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
              </Button>
            </TooltipTrigger>
            {outputPath && (
              <TooltipContent className="break-all">
                {outputPath}
              </TooltipContent>
            )}
          </Tooltip>
        </div>
      </div>
      {/* STEP 4 */}
      <div className="animate-step-in flex shrink-0 flex-col gap-2">
        <p className="step-heading sr-only">{t("Step 4")}</p>
        <Button
          className="upscayl-button"
          disabled={!!progress}
          onPointerMove={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect();
            const horizontalPosition =
              (event.clientX - bounds.left) / bounds.width - 0.5;
            const verticalPosition =
              (event.clientY - bounds.top) / bounds.height - 0.5;

            event.currentTarget.style.setProperty(
              "--glass-x",
              `${event.clientX - bounds.left}px`,
            );
            event.currentTarget.style.setProperty(
              "--glass-y",
              `${event.clientY - bounds.top}px`,
            );
            event.currentTarget.style.setProperty(
              "--tilt-x",
              `${verticalPosition * -8}deg`,
            );
            event.currentTarget.style.setProperty(
              "--tilt-y",
              `${horizontalPosition * 10}deg`,
            );
            event.currentTarget.style.setProperty(
              "--skew-x",
              `${horizontalPosition * -1.5}deg`,
            );
          }}
          onPointerLeave={(event) => {
            event.currentTarget.style.setProperty("--glass-x", "50%");
            event.currentTarget.style.setProperty("--glass-y", "50%");
            event.currentTarget.style.setProperty("--tilt-x", "0deg");
            event.currentTarget.style.setProperty("--tilt-y", "0deg");
            event.currentTarget.style.setProperty("--skew-x", "0deg");
          }}
          onClick={() => {
            if (progress) return;
            if (cloud && batchMode) {
              toast.error(t("Choose a single image for Upscayl Cloud."));
              return;
            }
            if (cloud && useCustomWidth) {
              toast.error(t("Disable custom width in Settings to use Cloud."));
              return;
            }
            if (!outputPath) {
              toast(t("Please select an output folder first"));
              return;
            }

            if (imagePath && !reduceAnimations) {
              setLaunching(true);
              void rocketControls
                .start("animate")
                .catch(() => undefined)
                .finally(() => setLaunching(false));
            }
            void upscaylHandler(cloud ? cloudModel : undefined);
          }}
        >
          <SparklesIcon aria-hidden="true" />
          {progress.length > 0 && !launching ? (
            <span>{t("Upscayling ⏳")}</span>
          ) : (
            <span>
              {cloud
                ? t("Upscayl in Cloud")
                : t("Upscayl 🚀").replace("🚀", "")}
              <motion.span
                animate={rocketControls}
                className="inline-block"
                initial="normal"
                variants={ROCKET_LAUNCH}
              >
                {t("Upscayl 🚀").includes("🚀") ? "🚀" : null}
              </motion.span>
            </span>
          )}
        </Button>
      </div>
    </div>
  );
}

export default UpscaylSteps;
