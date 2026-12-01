import { useAtom, useAtomValue } from "jotai";
import React, { useEffect, useState } from "react";
import { themeChange } from "theme-change";
import useLogger from "../../hooks/use-logger";
import {
  savedOutputPathAtom,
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
import { toast } from "sonner";
import { translationAtom } from "@/atoms/translations-atom";
import { SelectImageScale } from "../settings-tab/select-image-scale";
import SelectModelDialog from "./select-model-dialog";
import { ImageFormat } from "@/lib/valid-formats";
import { Button } from "@/components/ui/button";
import { motion, useAnimation, type Variants } from "motion/react";
import { CloudUpload, ImageUpIcon, SparklesIcon } from "lucide-react";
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
import SolarLibraryIcon from "@/components/icons/solar-library-icon";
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
  selectImageHandler: () => Promise<void>;
  selectFolderHandler: () => Promise<void>;
  importDroppedPath: (path: string) => Promise<void>;
  imagePath: string;
  upscaylHandler: () => Promise<void>;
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
  const rocketControls = useAnimation();
  const [launching, setLaunching] = useState(false);
  const reduceAnimations = useAtomValue(reduceAnimationsAtom);

  // HANDLERS
  const setExportType = (format: ImageFormat) => {
    setSaveImageAs(format);
  };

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
    themeChange(false);
  }, []);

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
    <div className="animate-step-in animate flex h-full max-w-[320px] flex-col gap-4 overflow-x-hidden overflow-y-auto px-3 py-4">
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
                  : "border-border bg-muted/20 hover:border-primary/50 hover:bg-muted/40",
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
                  {t("Drag & drop an image or folder")}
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
        <div className="rounded-2xl border border-border/60 bg-background/40 p-2">
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2">
              <SelectModelDialog />
              {!batchMode && (
                <FieldGroup>
                  <FieldLabel
                    htmlFor="double-upscayl-toggle"
                    className="border-none bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground"
                  >
                    <Field orientation="horizontal" className="items-start">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <FieldContent>
                            <FieldTitle>{t("Double Upscayl")}</FieldTitle>
                            <FieldDescription className="line-clamp-2 max-w-full leading-relaxed whitespace-normal">
                              {t(
                                "Enable this option to run upscayl twice on an image. Note that this may cause a significant increase in processing time and possibly performance issues for scales greater than 4X.",
                              )}
                            </FieldDescription>
                          </FieldContent>
                        </TooltipTrigger>
                        <TooltipContent>
                          {t(
                            "Enable this option to run upscayl twice on an image. Note that this may cause a significant increase in processing time and possibly performance issues for scales greater than 4X.",
                          )}
                        </TooltipContent>
                      </Tooltip>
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
            <div className="pb-2 [&_label]:pl-1.5 [&_p]:pl-1.5">
              <SelectImageScale scale={scale} setScale={setScale} hideInfo />
            </div>

            {/* SAVE IMAGE AS */}
            <div className="flex flex-col gap-2">
              <span className="w-fit px-1.5 text-sm font-medium capitalize">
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
      <div className="animate-step-in">
        <div className="flex flex-col pb-2">
          <div className="step-heading flex items-center gap-2">
            <span className="flex items-center justify-center self-start rounded-lg bg-foreground/10 px-2 text-sm font-medium">
              {t("Step 3")}
            </span>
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
        {!batchMode && !FEATURE_FLAGS.APP_STORE_BUILD && (
          <p className="mb-2 text-sm">
            {!batchMode
              ? t("Defaults to Image's path")
              : t("Defaults to  Folder's path")}
          </p>
        )}
        <Button
          variant="outline"
          className="w-full justify-start rounded-xl"
          data-tooltip-content={outputPath}
          data-tooltip-id="tooltip"
          onClick={outputHandler}
        >
          {t("Set Output Folder")}
        </Button>
      </div>
      {/* STEP 4 */}
      <div className="animate-step-in flex h-full flex-col justify-end gap-2">
        <p className="step-heading sr-only">{t("Step 4")}</p>
        <Button
          className="upscayl-button"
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
            if (progress.length > 0 || !outputPath) {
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
            void upscaylHandler();
          }}
        >
          <SparklesIcon aria-hidden="true" />
          {progress.length > 0 && !launching ? (
            <span>{t("Upscayling ⏳")}</span>
          ) : (
            <span>
              {t("Upscayl 🚀").replace("🚀", "")}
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
