"use client";
import useLogger from "../hooks/use-logger";
import { useState, useMemo, useEffect, useRef } from "react";
import { ELECTRON_COMMANDS } from "@common/electron-commands";
import { useAtom, useAtomValue } from "jotai";
import {
  batchModeAtom,
  lensSizeAtom,
  savedOutputPathAtom,
  progressAtom,
  viewTypeAtom,
  rememberOutputFolderAtom,
  saveClipboardImagesAtom,
} from "../../atoms/user-settings-atom";
import { useToast } from "@/components/ui/use-toast";
import { sanitizePath } from "@common/sanitize-path";
import getDirectoryFromPath from "@common/get-directory-from-path";
import { FEATURE_FLAGS } from "@common/feature-flags";
import { ImageFormat, VALID_IMAGE_FORMATS } from "@/lib/valid-formats";
import ProgressBar from "./progress-bar";
import InstructionsCard from "./instructions-card";
import MoreOptionsDrawer from "./more-options-drawer";
import useUpscaylVersion from "../hooks/use-upscayl-version";
import MacTitlebarDragRegion from "./mac-titlebar-drag-region";
import LensViewer from "./lens-view";
import ImageViewer from "./image-viewer";
import useTranslation from "../hooks/use-translation";
import SliderView from "./slider-view";

type MainContentProps = {
  imagePath: string;
  resetImagePaths: () => void;
  upscaledBatchFolderPath: string;
  setImagePath: React.Dispatch<React.SetStateAction<string>>;
  validateImagePath: (path: string) => void;
  selectFolderHandler: () => void;
  selectImageHandler: () => void;
  upscaledImagePath: string;
  batchFolderPath: string;
  doubleUpscaylCounter: number;
  setDimensions: React.Dispatch<
    React.SetStateAction<{
      width: number;
      height: number;
    }>
  >;
};

const MainContent = ({
  imagePath,
  resetImagePaths,
  upscaledBatchFolderPath,
  setImagePath,
  validateImagePath,
  selectFolderHandler,
  selectImageHandler,
  upscaledImagePath,
  batchFolderPath,
  doubleUpscaylCounter,
  setDimensions,
}: MainContentProps) => {
  const t = useTranslation();
  const logit = useLogger();
  const { toast } = useToast();
  const version = useUpscaylVersion();

  const [outputPath, setOutputPath] = useAtom(savedOutputPathAtom);
  const progress = useAtomValue(progressAtom);
  const batchMode = useAtomValue(batchModeAtom);

  const viewType = useAtomValue(viewTypeAtom);
  const lensSize = useAtomValue(lensSizeAtom);
  const rememberOutputFolder = useAtomValue(rememberOutputFolderAtom);
  const saveClipboardImages = useAtomValue(saveClipboardImagesAtom);
  const [zoomAmount, setZoomAmount] = useState("100");

  const sanitizedUpscaledImagePath = useMemo(
    () => sanitizePath(upscaledImagePath),
    [upscaledImagePath],
  );

  const showInformationCard = useMemo(() => {
    if (!batchMode) {
      return imagePath.length === 0 && upscaledImagePath.length === 0;
    } else {
      return (
        batchFolderPath.length === 0 && upscaledBatchFolderPath.length === 0
      );
    }
  }, [
    batchMode,
    imagePath,
    upscaledImagePath,
    batchFolderPath,
    upscaledBatchFolderPath,
  ]);

  // DRAG AND DROP HANDLERS
  const handleDragEnter = (e) => {
    e.preventDefault();
    console.log("drag enter");
  };
  const handleDragLeave = (e) => {
    e.preventDefault();
    console.log("drag leave");
  };
  const handleDragOver = (e) => {
    e.preventDefault();
    console.log("drag over");
  };

  const openFolderHandler = (e) => {
    const logit = useLogger();
    logit("📂 OPEN_FOLDER: ", upscaledBatchFolderPath);
    window.electron.send(
      ELECTRON_COMMANDS.OPEN_FOLDER,
      upscaledBatchFolderPath,
    );
  };

  const sanitizedImagePath = useMemo(
    () => sanitizePath(imagePath),
    [imagePath],
  );

  const handleDrop = (e) => {
    e.preventDefault();
    resetImagePaths();
    if (
      e.dataTransfer.items.length === 0 ||
      e.dataTransfer.files.length === 0
    ) {
      logit("👎 No valid files dropped");
      toast({
        title: t("ERRORS.INVALID_IMAGE_ERROR.TITLE"),
        description: t("ERRORS.INVALID_IMAGE_ERROR.ADDITIONAL_DESCRIPTION"),
      });
      return;
    }
    const type = e.dataTransfer.items[0].type;
    const filePath = e.dataTransfer.files[0].path;
    const extension = e.dataTransfer.files[0].name.split(".").at(-1);
    logit("⤵️ Dropped file: ", JSON.stringify({ type, filePath, extension }));
    if (
      !type.includes("image") ||
      !VALID_IMAGE_FORMATS.includes(extension.toLowerCase())
    ) {
      logit("🚫 Invalid file dropped");
      toast({
        title: t("ERRORS.INVALID_IMAGE_ERROR.TITLE"),
        description: t("ERRORS.INVALID_IMAGE_ERROR.ADDITIONAL_DESCRIPTION"),
      });
    } else {
      logit("🖼 Setting image path: ", filePath);
      setImagePath(filePath);
      const dirname = getDirectoryFromPath(filePath);
      logit("🗂 Setting output path: ", dirname);
      if (!FEATURE_FLAGS.APP_STORE_BUILD) {
        if (!rememberOutputFolder) {
          setOutputPath(dirname);
        }
      }
      validateImagePath(filePath);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (batchMode) return;
    if (e.clipboardData.files.length) {
      resetImagePaths();
      const fileObject = e.clipboardData.files[0];
      const mimeSubtype = (fileObject.type.split("/")[1] || "").toLowerCase();
      const nameExtension = (fileObject.name || "").split(".").pop() || "";
      const extension = (
        mimeSubtype === "jpeg" ? "jpg" : mimeSubtype || nameExtension
      ).toLowerCase() as ImageFormat;
      const file = {
        name: fileObject.name || `image.${extension}`,
        extension,
        size: fileObject.size,
        type: fileObject.type.split("/")[0],
        encodedBuffer: "",
        saveToDisk: saveClipboardImages,
        sourcePath: window.electron.getPathForFile?.(fileObject) || "",
      };

      logit(
        "📋 Pasted file: ",
        JSON.stringify({ name: file.name, extension: file.extension }),
      );

      if (
        file.type === "image" &&
        VALID_IMAGE_FORMATS.includes(file.extension)
      ) {
        const reader = new FileReader();
        reader.onload = async (event) => {
          const result = event.target?.result;
          if (result instanceof ArrayBuffer) {
            file.encodedBuffer = Buffer.from(new Uint8Array(result)).toString(
              "base64",
            );
            window.electron.send(ELECTRON_COMMANDS.PASTE_IMAGE, file);
          } else {
            logit("🚫 Invalid file pasted");
            toast({
              title: t("ERRORS.INVALID_IMAGE_ERROR.TITLE"),
              description: t("ERRORS.INVALID_IMAGE_ERROR.CLIPBOARD_DESCRIPTION"),
            });
          }
        };
        reader.readAsArrayBuffer(fileObject);
      } else {
        logit("🚫 Invalid file pasted");
        toast({
          title: t("ERRORS.INVALID_IMAGE_ERROR.TITLE"),
          description: t("ERRORS.INVALID_IMAGE_ERROR.CLIPBOARD_DESCRIPTION"),
        });
      }
    } else {
      logit("🚫 Invalid file pasted");
      toast({
        title: t("ERRORS.INVALID_IMAGE_ERROR.TITLE"),
        description: t("ERRORS.INVALID_IMAGE_ERROR.CLIPBOARD_DESCRIPTION"),
      });
    }
  };

  const copyImageToClipboard = async (path: string) => {
    const error = await window.electron.invoke(
      ELECTRON_COMMANDS.COPY_IMAGE_TO_CLIPBOARD,
      path,
    );
    if (error) {
      toast({ title: "Couldn't copy image", description: error });
    } else {
      toast({
        title: "Copied to clipboard",
        description: "The upscayled image is ready to paste.",
      });
    }
  };

  // AUTO-COPY: the main process copies results of pasted images to the
  // clipboard when upscayling finishes and reports back here.
  useEffect(() => {
    window.electron.on(
      ELECTRON_COMMANDS.AUTO_COPIED_TO_CLIPBOARD,
      (_: any, error: string | null) => {
        if (error) {
          toast({ title: "Couldn't copy image", description: error });
        } else {
          toast({
            title: "Upscayled & copied to clipboard",
            description: "The upscayled image is ready to paste.",
          });
        }
      },
    );
    window.electron.on(
      ELECTRON_COMMANDS.PASTED_RESULT_SAVED,
      (
        _: any,
        data: {
          path: string | null;
          replaced: string | null;
          clopError: string | null;
          error?: string;
        },
      ) => {
        if (!data.path) {
          toast({ title: "Couldn't save the image", description: data.error });
          return;
        }
        const name = data.path.split("/").pop();
        toast({
          title: data.clopError
            ? "Saved without Clop optimisation"
            : "Optimised with Clop & saved",
          description:
            (data.replaced
              ? `Replaced "${data.replaced.split("/").pop()}" with "${name}".`
              : `Saved "${name}" to Screenshots.`) +
            (data.clopError ? ` (${data.clopError})` : ""),
        });
      },
    );
  }, []);

  // COPY UPSCAYLED IMAGE TO CLIPBOARD (Cmd/Ctrl + C)
  useEffect(() => {
    let lastCopy = 0;
    const isEditableTarget = (el: EventTarget | null) => {
      const node = el as HTMLElement | null;
      if (!node) return false;
      const tag = node.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || node.isContentEditable;
    };
    const hasTextSelection = () =>
      (window.getSelection()?.toString() || "").length > 0;

    const copyUpscayledImage = async () => {
      // Avoid double-firing when both keydown and the menu "copy" event trigger
      const now = Date.now();
      if (now - lastCopy < 400) return;
      lastCopy = now;
      await copyImageToClipboard(upscaledImagePath);
    };

    const shouldHandle = (target: EventTarget | null) =>
      !batchMode &&
      upscaledImagePath.length > 0 &&
      !isEditableTarget(target) &&
      !hasTextSelection();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === "c" &&
        shouldHandle(e.target)
      ) {
        e.preventDefault();
        copyUpscayledImage();
      }
    };
    // On macOS, Cmd+C is handled by the app menu and arrives as a "copy" event
    const handleCopy = (e: ClipboardEvent) => {
      if (shouldHandle(e.target)) {
        e.preventDefault();
        copyUpscayledImage();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("copy", handleCopy);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("copy", handleCopy);
    };
  }, [upscaledImagePath, batchMode]);

  // Keep latest values for IPC listeners that are registered only once
  const outputPathRef = useRef(outputPath);
  const rememberOutputFolderRef = useRef(rememberOutputFolder);
  const tRef = useRef(t);
  useEffect(() => {
    outputPathRef.current = outputPath;
    rememberOutputFolderRef.current = rememberOutputFolder;
    tRef.current = t;
  }, [outputPath, rememberOutputFolder, t]);

  useEffect(() => {
    const handlePasteEvent = (e) => handlePaste(e);
    window.addEventListener("paste", handlePasteEvent);
    return () => {
      window.removeEventListener("paste", handlePasteEvent);
    };
  }, [t, batchMode, saveClipboardImages]);

  useEffect(() => {
    const handlePasteImageSaveSuccess = (
      _: any,
      result: {
        imagePath: string;
        outputDir: string;
        saved: boolean;
        replaces: string | null;
      },
    ) => {
      setImagePath(result.imagePath);
      // The upscayl runs in a temp folder (enforced by the main process);
      // Upscayl just needs some output path set to enable the button.
      if (!outputPathRef.current) setOutputPath(result.outputDir);
      toast({
        title: "Image pasted",
        description: result.saved
          ? result.replaces
            ? `After upscayling it'll be copied, optimised with Clop, and will replace "${result.replaces.split("/").pop()}".`
            : "After upscayling it'll be copied and an optimised version saved to Screenshots."
          : "After upscayling the result will be copied to your clipboard.",
      });
      validateImagePath(result.imagePath);
    };
    const handlePasteImageSaveError = (_: any, error: string) => {
      toast({
        title: tRef.current("ERRORS.NO_IMAGE_ERROR.TITLE"),
        description: error,
      });
    };
    window.electron.on(
      ELECTRON_COMMANDS.PASTE_IMAGE_SAVE_SUCCESS,
      handlePasteImageSaveSuccess,
    );
    window.electron.on(
      ELECTRON_COMMANDS.PASTE_IMAGE_SAVE_ERROR,
      handlePasteImageSaveError,
    );
  }, []);

  return (
    <div
      className="relative flex h-screen w-full flex-col items-center justify-center"
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDoubleClick={batchMode ? selectFolderHandler : selectImageHandler}
    >
      <MacTitlebarDragRegion />

      {progress.length > 0 &&
        upscaledImagePath.length === 0 &&
        upscaledBatchFolderPath.length === 0 && (
          <ProgressBar
            batchMode={batchMode}
            progress={progress}
            doubleUpscaylCounter={doubleUpscaylCounter}
            resetImagePaths={resetImagePaths}
          />
        )}

      {/* DEFAULT PANE INFO */}
      {showInformationCard && (
        <InstructionsCard version={version} batchMode={batchMode} />
      )}

      <MoreOptionsDrawer
        zoomAmount={zoomAmount}
        setZoomAmount={setZoomAmount}
        resetImagePaths={resetImagePaths}
      />

      {/* SHOW SELECTED IMAGE */}
      {!batchMode && upscaledImagePath.length === 0 && imagePath.length > 0 && (
        <ImageViewer imagePath={imagePath} setDimensions={setDimensions} />
      )}

      {/* BATCH UPSCALE SHOW SELECTED FOLDER */}
      {batchMode &&
        upscaledBatchFolderPath.length === 0 &&
        batchFolderPath.length > 0 && (
          <p className="select-none text-base-content">
            <span className="font-bold">
              {t("APP.PROGRESS.BATCH.SELECTED_FOLDER_TITLE")}
            </span>{" "}
            {batchFolderPath}
          </p>
        )}
      {/* BATCH UPSCALE DONE INFO */}

      {batchMode && upscaledBatchFolderPath.length > 0 && (
        <div className="z-50 flex flex-col items-center">
          <p className="select-none py-4 font-bold text-base-content">
            {t("APP.PROGRESS.BATCH.DONE_TITLE")}
          </p>
          <button
            className="bg-gradient-blue btn btn-primary rounded-btn p-3 font-medium text-white/90 transition-colors"
            onClick={openFolderHandler}
          >
            {t("APP.PROGRESS.BATCH.OPEN_UPSCAYLED_FOLDER_TITLE")}
          </button>
        </div>
      )}

      {!batchMode && viewType === "lens" && upscaledImagePath && imagePath && (
        <LensViewer
          sanitizedImagePath={sanitizedImagePath}
          sanitizedUpscaledImagePath={sanitizedUpscaledImagePath}
        />
      )}

      {/* COMPARISON SLIDER */}
      {!batchMode &&
        viewType === "slider" &&
        imagePath.length > 0 &&
        upscaledImagePath.length > 0 && (
          <SliderView
            sanitizedImagePath={sanitizedImagePath}
            sanitizedUpscaledImagePath={sanitizedUpscaledImagePath}
            zoomAmount={zoomAmount}
          />
        )}
    </div>
  );
};

export default MainContent;
