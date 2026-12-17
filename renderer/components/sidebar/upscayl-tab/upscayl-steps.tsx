import { useAtom, useAtomValue } from "jotai";
import React, { useEffect, useState } from "react";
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
import { motion, useAnimation, type Variants } from "motion/react";
import {
  CloudUpload,
  FileImageIcon,
  LayersIcon,
  ImageUpIcon,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { sanitizePath } from "@common/sanitize-path";
import getFilenameFromPath from "@common/get-file-name";
import SolarLibraryIcon from "@/components/icons/solar-library-icon";
import {
  formatFileSize,
  OutputFolderButton,
  SelectedImageCard,
  StepActionButton,
  StepDropzone,
  StepHeading,
} from "@/components/steps/step-parts";

export { formatFileSize };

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
        <StepHeading step={t("Step 1")} title={t("Select Image")} />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <StepDropzone
              isDragging={isInputDragging}
              title={t("Drag & drop an image or folder")}
              subtitle={t("or click to browse")}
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
            />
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
          <SelectedImageCard
            src={"file:///" + sanitizePath(imagePath)}
            name={getFilenameFromPath(imagePath)}
            width={dimensions.width}
            height={dimensions.height}
            fileSize={fileSize}
          />
        )}
      </div>

      {/* STEP 2: UPSCALE SETTINGS */}
      <div className="animate-step-in group flex flex-col gap-3">
        <StepHeading step={t("Step 2")} title={t("Select AI Model")} />
        <div>
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-3">
              <SelectModelDialog />
              {!batchMode && (
                <FieldGroup>
                  <FieldLabel
                    htmlFor="double-upscayl-toggle"
                    className="border-foreground/6 bg-foreground/1 text-secondary-foreground hover:bg-foreground/6 has-[>[data-slot=field]]:rounded-2xl *:data-[slot=field]:px-[13px] dark:hover:bg-foreground/10"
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
                          <p className="flex items-start gap-2 pl-6 text-xs text-amber-400">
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
          <StepHeading step={t("Step 3")} title={t("Set Output Folder")}>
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
          </StepHeading>
          {!outputPath && FEATURE_FLAGS.APP_STORE_BUILD && (
            <div className="text-xs">
              <Badge variant="outline" className="uppercase">
                {t("Not Selected")}
              </Badge>
            </div>
          )}
        </div>
        <OutputFolderButton
          path={outputPath}
          emptyHint={
            !batchMode && !FEATURE_FLAGS.APP_STORE_BUILD
              ? t("Defaults to Image's path")
              : ""
          }
          onClick={outputHandler}
        />
      </div>
      {/* STEP 4 */}
      <div className="animate-step-in flex h-full flex-col justify-end gap-2">
        <p className="step-heading sr-only">{t("Step 4")}</p>
        <StepActionButton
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
        </StepActionButton>
      </div>
    </div>
  );
}

export default UpscaylSteps;
