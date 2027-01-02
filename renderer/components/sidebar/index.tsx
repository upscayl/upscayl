"use client";
import { useRef, useState } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import {
  batchModeAtom,
  cloudEnhancementsAtom,
  compressionAtom,
  dontShowCloudModalAtom,
  noImageProcessingAtom,
  savedOutputPathAtom,
  overwriteAtom,
  progressAtom,
  reduceAnimationsAtom,
  scaleAtom,
  customWidthAtom,
  useCustomWidthAtom,
  tileSizeAtom,
  showSidebarAtom,
  selectedModelIdAtom,
  doubleUpscaylAtom,
  gpuIdAtom,
  saveImageAsAtom,
  userStatsAtom,
  ttaModeAtom,
  keepModelMinutesAtom,
  creativityAtom,
  copyMetadataAtom,
} from "../../atoms/user-settings-atom";
import useLogger from "../hooks/use-logger";
import {
  BatchUpscaylPayload,
  DoubleUpscaylPayload,
  ImageUpscaylPayload,
} from "@common/types/types";
import { toast } from "sonner";
import UpscaylSteps from "./upscayl-tab/upscayl-steps";
import SettingsTab from "./settings-tab";
import Header from "../header";
import { logAtom } from "@/atoms/log-atom";
import { ELECTRON_COMMANDS } from "@common/electron-commands";
import useTranslation from "../hooks/use-translation";

const Sidebar = ({
  version,
  setUpscaledImagePath,
  batchFolderPath,
  setUpscaledBatchFolderPath,
  dimensions,
  imagePath,
  selectImageHandler,
  selectFolderHandler,
  importDroppedPath,
}: {
  version: string;
  setUpscaledImagePath: React.Dispatch<React.SetStateAction<string>>;
  batchFolderPath: string;
  setUpscaledBatchFolderPath: React.Dispatch<React.SetStateAction<string>>;
  dimensions: {
    width: number | null;
    height: number | null;
  };
  imagePath: string;
  selectImageHandler: () => Promise<void>;
  selectFolderHandler: () => Promise<void>;
  importDroppedPath: (path: string) => Promise<void>;
}) => {
  const t = useTranslation();
  const logit = useLogger();

  // LOCAL STATES
  // TODO: Add electron handler for os
  const [selectedModelId, setSelectedModelId] = useAtom(selectedModelIdAtom);
  const [doubleUpscayl, setDoubleUpscayl] = useAtom(doubleUpscaylAtom);
  const [gpuId, setGpuId] = useAtom(gpuIdAtom);
  const [saveImageAs, setSaveImageAs] = useAtom(saveImageAsAtom);

  const [selectedTab, setSelectedTab] = useState(0);
  const header = useRef<HTMLDivElement>(null);
  const [headerCollapsed, setHeaderCollapsed] = useState(false);
  const reduceAnimations = useAtomValue(reduceAnimationsAtom);
  const [showCloudModal, setShowCloudModal] = useState(false);

  // ATOMIC STATES
  const overwrite = useAtomValue(overwriteAtom);
  const outputPath = useAtomValue(savedOutputPathAtom);
  const [compression, setCompression] = useAtom(compressionAtom);
  const setProgress = useSetAtom(progressAtom);
  const [batchMode, setBatchMode] = useAtom(batchModeAtom);
  const logData = useAtomValue(logAtom);
  const [scale] = useAtom(scaleAtom);
  const setDontShowCloudModal = useSetAtom(dontShowCloudModalAtom);
  const noImageProcessing = useAtomValue(noImageProcessingAtom);
  const customWidth = useAtomValue(customWidthAtom);
  const useCustomWidth = useAtomValue(useCustomWidthAtom);
  const tileSize = useAtomValue(tileSizeAtom);
  const [showSidebar, setShowSidebar] = useAtom(showSidebarAtom);
  const setUserStats = useSetAtom(userStatsAtom);
  const ttaMode = useAtomValue(ttaModeAtom);
  const keepModelMinutes = useAtomValue(keepModelMinutesAtom);
  const creativity = useAtomValue(creativityAtom);
  const [copyMetadata] = useAtom(copyMetadataAtom);
  const cloudEnhancements = useAtomValue(cloudEnhancementsAtom);

  const upscaylHandler = async (cloudModel?: string) => {
    logit("🔄 Resetting Upscaled Image Path");
    setUpscaledImagePath("");
    setUpscaledBatchFolderPath("");
    if (imagePath !== "" || batchFolderPath !== "") {
      setProgress(t("Hold on..."));
      // Double Upscayl
      if (doubleUpscayl && !batchMode && !cloudModel) {
        window.electron.send<DoubleUpscaylPayload>(
          ELECTRON_COMMANDS.DOUBLE_UPSCAYL,
          {
            imagePath,
            outputPath,
            model: selectedModelId,
            gpuId: gpuId.length === 0 ? null : gpuId,
            saveImageAs,
            scale,
            noImageProcessing,
            compression: compression.toString(),
            customWidth: customWidth > 0 ? customWidth.toString() : null,
            useCustomWidth,
            tileSize,
            ttaMode,
            copyMetadata,
          },
        );
        setUserStats((prev) => ({
          ...prev,
          totalUpscayls: prev.totalUpscayls + 1,
          lastUsedAt: new Date().getTime(),
          doubleUpscayls: prev.doubleUpscayls + 1,
          imageUpscayls: prev.imageUpscayls + 1,
        }));
        logit("🏁 DOUBLE_UPSCAYL");
      } else if (batchMode) {
        // Batch Upscayl
        setDoubleUpscayl(false);
        window.electron.send<BatchUpscaylPayload>(
          ELECTRON_COMMANDS.FOLDER_UPSCAYL,
          {
            batchFolderPath,
            outputPath,
            model: selectedModelId,
            gpuId: gpuId.length === 0 ? null : gpuId,
            saveImageAs,
            scale,
            noImageProcessing,
            compression: compression.toString(),
            customWidth: customWidth > 0 ? customWidth.toString() : null,
            useCustomWidth,
            tileSize,
            ttaMode,
            copyMetadata,
          },
        );
        setUserStats((prev) => ({
          ...prev,
          totalUpscayls: prev.totalUpscayls + 1,
          lastUsedAt: new Date().getTime(),
          batchUpscayls: prev.doubleUpscayls + 1,
        }));
        logit("🏁 FOLDER_UPSCAYL");
      } else {
        // Single Image Upscayl
        const payload: ImageUpscaylPayload = {
          imagePath,
          outputPath,
          model: cloudModel ?? selectedModelId,
          gpuId: gpuId.length === 0 ? null : gpuId,
          saveImageAs,
          scale: cloudModel ? String(Number(scale)) : scale,
          overwrite,
          noImageProcessing,
          compression: compression.toString(),
          customWidth: customWidth > 0 ? customWidth.toString() : null,
          useCustomWidth,
          tileSize,
          ttaMode,
          copyMetadata,
          keepModelMinutes,
          creativity,
        };
        if (cloudModel) {
          setProgress(t("Warming up"));

          try {
            const result = await window.electron.invoke(
              ELECTRON_COMMANDS.CLOUD_UPSCAYL,
              { ...payload, ...cloudEnhancements },
            );

            if (result.error) {
              toast.error(result.error);
              return;
            }
            setUpscaledImagePath(result.outputPath);
          } catch {
            toast.error(t("Could not run Upscayl Cloud."));
            return;
          } finally {
            setProgress("");
          }
        } else {
          window.electron.send<ImageUpscaylPayload>(
            ELECTRON_COMMANDS.UPSCAYL,
            payload,
          );
        }
        setUserStats((prev) => ({
          ...prev,
          totalUpscayls: prev.totalUpscayls + 1,
          lastUsedAt: new Date().getTime(),
          imageUpscayls: prev.imageUpscayls + 1,
        }));
        logit("🏁 UPSCAYL");
      }
    } else {
      toast(t("No image selected"), {
        description: t("Please select an image to upscale"),
      });
      logit("🚫 No valid image selected");
    }
  };

  return (
    <div className="relative flex min-w-xs flex-col overflow-hidden rounded-4xl border bg-secondary glass-panel">
      <div
        className={`grid shrink-0 ${reduceAnimations ? "" : "transition-[grid-template-rows] duration-200 ease-out"}`}
        style={{ gridTemplateRows: headerCollapsed ? "0fr" : "1fr" }}
        inert={headerCollapsed}
      >
        <div ref={header} className="overflow-hidden">
          <Header version={version} />
        </div>
      </div>
      {selectedTab === 0 && (
        <UpscaylSteps
          onStepsScroll={({ currentTarget }) => {
            const { scrollTop, scrollHeight, clientHeight } = currentTarget;

            if (scrollTop <= 0) {
              setHeaderCollapsed(false);
            } else if (
              !headerCollapsed &&
              scrollTop >= 24 &&
              header.current &&
              scrollHeight - clientHeight > header.current.scrollHeight
            ) {
              setHeaderCollapsed(true);
            }
          }}
          selectImageHandler={selectImageHandler}
          selectFolderHandler={selectFolderHandler}
          importDroppedPath={importDroppedPath}
          imagePath={imagePath}
          upscaylHandler={upscaylHandler}
          batchMode={batchMode}
          setBatchMode={setBatchMode}
          doubleUpscayl={doubleUpscayl}
          setDoubleUpscayl={setDoubleUpscayl}
          dimensions={dimensions}
          setGpuId={setGpuId}
          setSaveImageAs={setSaveImageAs}
        />
      )}

      <SettingsTab
        batchMode={batchMode}
        compression={compression}
        setCompression={setCompression}
        gpuId={gpuId}
        setGpuId={setGpuId}
        saveImageAs={saveImageAs}
        setSaveImageAs={setSaveImageAs}
        logData={logData}
        show={showCloudModal}
        setShow={setShowCloudModal}
        setDontShowCloudModal={setDontShowCloudModal}
      />
      {/* <Footer /> */}
    </div>
  );
};

export default Sidebar;
