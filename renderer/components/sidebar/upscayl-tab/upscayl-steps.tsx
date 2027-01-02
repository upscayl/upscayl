import { useAtom, useAtomValue } from "jotai";
import React, { useEffect, useState } from "react";
import useLogger from "../../hooks/use-logger";
import {
  savedOutputPathAtom,
  cloudModeAtom,
  desktopCreditsAtom,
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
import { getModelId, SD_CPP_MODEL_IDS } from "@common/models-list";
import CloudAdvertDialog from "@/components/cloud-advert-dialog";
import {
  calculateImageCredits,
  ENHANCEMENT_CREDITS,
} from "@common/calculate-image-credits";
import { toast } from "sonner";
import { translationAtom } from "@/atoms/translations-atom";
import { SelectImageScale } from "../settings-tab/select-image-scale";
import SelectModelDialog from "./select-model-dialog";
import InputCreativity from "./input-creativity";
import { ImageFormat } from "@/lib/valid-formats";
import {
  AnimatePresence,
  motion,
  useAnimation,
  useReducedMotion,
  type Variants,
} from "motion/react";
import {
  DotIcon,
  SparklesIcon,
  TriangleAlertIcon,
  ZapIcon,
} from "lucide-react";
import {
  FileImageIcon,
  FoldersIcon,
  LayersIcon,
  SquareIcon,
  UploadIcon,
  useIconHover,
} from "@/components/animated-icons";
import { Badge } from "@/components/ui/badge";
import {
  IMAGE_OPTION_TABS,
  SelectImageFormat,
} from "../settings-tab/select-image-format";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { sanitizePath } from "@common/sanitize-path";
import getFilenameFromPath from "@common/get-file-name";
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

const CREDIT_BADGE: Variants = {
  enter: { opacity: 0, y: -6, filter: "blur(4px)" },
  visible: { opacity: 1, y: 0, filter: "blur(0px)" },
  exit: { opacity: 0, y: 6, filter: "blur(4px)" },
};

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
  const cloud = useAtomValue(cloudModeAtom);
  const [showAdvert, setShowAdvert] = useState(false);
  const [enhancements, setEnhancements] = useAtom(cloudEnhancementsAtom);
  const [modelId, setModelId] = useAtom(selectedModelIdAtom);

  const [outputPath, setOutputPath] = useAtom(savedOutputPathAtom);
  const [progress, setProgress] = useAtom(progressAtom);
  const enhancementsDisabled = !enhancements || !!progress;
  const [saveImageAs, setSaveImageAs] = useAtom(saveImageAsAtom);

  const [isInputDragging, setIsInputDragging] = useState(false);
  const [fileSize, setFileSize] = useState<number | null>(null);

  const rememberOutputFolder = useAtomValue(rememberOutputFolderAtom);
  const customWidth = useAtomValue(customWidthAtom);
  const useCustomWidth = useAtomValue(useCustomWidthAtom);

  const { width, height } = dimensions;
  const profile = useAtomValue(desktopCreditsAtom);

  const logit = useLogger();
  const t = useAtomValue(translationAtom);

  const estimateLabel = () => {
    if (!width || !height) return t("Waiting for image dimensions…");
    if (!profile) return t("Loading credits…");
    if (!profile.maxOutputResolution) return t("Estimate unavailable");

    const credits = calculateImageCredits({
      width,
      height,
      scale: Number(scale),
      model: getModelId(modelId),
      maxOutputResolution: profile.maxOutputResolution,
      ...enhancements,
    });

    return `${credits} ${t(credits === 1 ? "credit" : "credits")}`;
  };

  const uploadHover = useIconHover();
  const foldersHover = useIconHover();
  const doubleHover = useIconHover();
  const saveHover = useIconHover();
  const actionHover = useIconHover();

  const rocketControls = useAnimation();
  const prefersReducedMotion = useReducedMotion();
  const [launching, setLaunching] = useState(false);
  const showStop = progress.length > 0 && !launching;
  const reduceAnimations = useAtomValue(reduceAnimationsAtom);

  const setExportType = (format: ImageFormat) => {
    setSaveImageAs(format);
  };

  const outputHandler = async () => {
    const path = await window.electron.invoke(ELECTRON_COMMANDS.SELECT_FOLDER);
    if (typeof path === "string") {
      logit("🗂 Setting Output Path: ", path);
      setOutputPath(path);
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

  return (
    <div className="animate-step-in animate flex min-h-0 max-w-[320px] flex-1 flex-col px-3 py-4">
      <div
        onScroll={onStepsScroll}
        className="-mx-3 flex min-h-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto px-3 py-4 [overflow-anchor:none] [&>div]:shrink-0"
      >
        <div className="animate-step-in flex flex-col gap-3">
          <StepHeading step={t("Step 1")} title={t("Select Image")} />
          {!batchMode && imagePath && (
            <SelectedImageCard
              src={"file:///" + sanitizePath(imagePath)}
              name={getFilenameFromPath(imagePath)}
              width={dimensions.width}
              height={dimensions.height}
              fileSize={fileSize}
            />
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <StepDropzone
                isDragging={isInputDragging}
                title={
                  cloud
                    ? t("Drag & drop an image")
                    : t("Drag & drop an image or folder")
                }
                subtitle={t("or click to browse")}
                collapsed={batchMode || !!imagePath}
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
                disabled={cloud}
                onSelect={() => void selectFolderHandler()}
                {...foldersHover.hoverProps}
              >
                <FoldersIcon ref={foldersHover.ref} className="size-4" />
                {t("Choose Folder")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="animate-step-in group flex flex-col gap-3">
          <StepHeading step={t("Step 2")} title={t("Select AI Model")} />
          <div>
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-3">
                <SelectModelDialog
                  selectedModelId={modelId}
                  onSelect={setModelId}
                />
                {cloud && (
                  <p className="px-1 text-xs text-muted-foreground">
                    {batchMode
                      ? t("Cloud models work on one image at a time.")
                      : t("Uploads one image.")}
                  </p>
                )}

                <div className="rounded-2xl border border-foreground/6 bg-foreground/4 p-3 [&_.step-heading]:pl-px [&>div]:mt-0">
                  <SelectImageScale
                    scale={scale}
                    setScale={setScale}
                    trackClassName="border-transparent bg-foreground/5"
                    hideInfo
                  />
                </div>

                {cloud && (
                  <div className="flex flex-col gap-3 rounded-2xl border border-foreground/6 bg-foreground/4 p-3">
                    {(["enhanceFace", "restoreDetails"] as const).map((key) => {
                      const label =
                        key === "enhanceFace"
                          ? t("Face Refinement")
                          : t("Detail Recovery");

                      const tier = enhancements?.[key] ?? "off";
                      const cost = ENHANCEMENT_CREDITS[tier];

                      return (
                        <div key={key} className="flex flex-col gap-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="text-sm font-medium">{label}</span>

                            <AnimatePresence mode="wait">
                              {cost > 0 && (
                                <motion.span
                                  key={tier}
                                  className="inline-flex"
                                  variants={CREDIT_BADGE}
                                  initial={reduceAnimations ? false : "enter"}
                                  animate="visible"
                                  exit={reduceAnimations ? undefined : "exit"}
                                  transition={{
                                    duration: 0.25,
                                    ease: [0.23, 1, 0.32, 1],
                                  }}
                                >
                                  <Badge variant="outline">
                                    +{cost}{" "}
                                    {t(cost === 1 ? "credit" : "credits")}
                                  </Badge>
                                </motion.span>
                              )}
                            </AnimatePresence>
                          </div>

                          <Tabs
                            value={tier}
                            onValueChange={(value) => {
                              if (!enhancements || progress) return;

                              setEnhancements({
                                ...enhancements,
                                [key]: value,
                              });
                            }}
                          >
                            <TabsList
                              aria-label={label}
                              className={IMAGE_OPTION_TABS}
                            >
                              <TabsTrigger
                                value="off"
                                disabled={enhancementsDisabled}
                              >
                                {t("Off")}
                              </TabsTrigger>
                              <TabsTrigger
                                value="pro"
                                disabled={enhancementsDisabled}
                              >
                                Pro
                              </TabsTrigger>
                              <TabsTrigger
                                value="max"
                                disabled={enhancementsDisabled}
                              >
                                Max
                              </TabsTrigger>
                            </TabsList>
                          </Tabs>
                        </div>
                      );
                    })}

                    {!enhancements && (
                      <p className="text-xs text-muted-foreground">
                        {t("Requires a paid plan or purchased credits.")}
                      </p>
                    )}
                  </div>
                )}

                {!cloud && !batchMode && SD_CPP_MODEL_IDS.includes(modelId) && (
                  <InputCreativity />
                )}

                {!cloud && !batchMode && (
                  <FieldGroup>
                    <FieldLabel
                      htmlFor="double-upscayl-toggle"
                      {...doubleHover.hoverProps}
                      className="border-foreground/6 bg-foreground/4 text-secondary-foreground has-data-checked:border-foreground/6 has-data-checked:bg-foreground/4 has-[>[data-slot=field]]:rounded-2xl *:data-[slot=field]:px-3.25 dark:has-data-checked:border-foreground/6 dark:has-data-checked:bg-foreground/4"
                    >
                      <Field orientation="horizontal" className="items-start">
                        <FieldContent>
                          <FieldTitle>
                            <LayersIcon
                              ref={doubleHover.ref}
                              className="size-4 text-muted-foreground"
                            />
                            {t("Double Upscayl")}
                          </FieldTitle>
                          <FieldDescription className="max-w-full pl-6 text-xs leading-snug whitespace-normal">
                            {t("Runs upscayl twice on your image.")}
                          </FieldDescription>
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
                      {doubleUpscayl && (
                        <p className="-mt-2 flex items-start gap-2 px-3.25 pb-2.5 text-xs text-amber-600 dark:text-amber-400">
                          <TriangleAlertIcon className="mx-px mt-0.5 size-3.5 shrink-0" />
                          {t("Slow and may degrade performance above 4x.")}
                        </p>
                      )}
                    </FieldLabel>
                  </FieldGroup>
                )}
              </div>

              <div
                className="flex flex-col gap-2 rounded-2xl border border-foreground/6 bg-foreground/4 p-3"
                {...saveHover.hoverProps}
              >
                <span className="flex w-fit items-center gap-2 px-px text-sm font-medium capitalize">
                  <FileImageIcon
                    ref={saveHover.ref}
                    className="size-4 text-muted-foreground"
                  />
                  {t("SAVE IMAGE AS").toLowerCase()}
                </span>

                <SelectImageFormat
                  saveImageAs={saveImageAs}
                  setExportType={setExportType}
                  hideLabel
                />
              </div>
            </div>
          </div>
        </div>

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
      </div>

      <div className="animate-step-in flex shrink-0 flex-col gap-2">
        <p className="step-heading sr-only">{t("Step 4")}</p>

        {cloud &&
          user &&
          !batchMode &&
          !useCustomWidth &&
          !progress &&
          imagePath && (
            <div
              className="inline-flex items-center justify-center pt-2 text-xs"
              aria-live="polite"
            >
              <span className="text-muted-foreground">{t("1 image")}</span>
              <DotIcon className="size-5 text-muted-foreground" />
              <span className="font-semibold">{estimateLabel()}</span>
            </div>
          )}

        <StepActionButton
          {...actionHover.hoverProps}
          className={showStop ? "stop-button" : undefined}
          disabled={!progress && cloud && !imagePath && !batchMode}
          onClick={() => {
            if (progress) {
              if (launching) return;
              window.electron.send(ELECTRON_COMMANDS.STOP);
              logit("🛑 Stopping Upscayl");
              setProgress("");
              return;
            }
            if (cloud && (!user || profile?.credits === 0)) {
              setShowAdvert(true);
              return;
            }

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

            if (imagePath && !reduceAnimations && !prefersReducedMotion) {
              setLaunching(true);
              void rocketControls
                .start("animate")
                .catch(() => undefined)
                .finally(() => setLaunching(false));
            }

            void upscaylHandler(cloud ? getModelId(modelId) : undefined);
          }}
        >
          {showStop ? (
            <>
              <SquareIcon ref={actionHover.ref} className="size-4" />
              <span>{cloud ? t("Stop waiting") : t("STOP")}</span>
            </>
          ) : cloud ? (
            <>
              <ZapIcon className="size-4 fill-current" />
              <span>{t("Supercharged Upscayl")}</span>
            </>
          ) : (
            <>
              <motion.span
                animate={rocketControls}
                initial="normal"
                variants={ROCKET_LAUNCH}
              >
                <SparklesIcon aria-hidden className="size-5 fill-current" />
              </motion.span>
              <span>{t("Upscayl")}</span>
            </>
          )}
        </StepActionButton>
        <CloudAdvertDialog
          open={showAdvert}
          loggedIn={!!user}
          onOpenChange={setShowAdvert}
        />
      </div>
    </div>
  );
}

export default UpscaylSteps;
