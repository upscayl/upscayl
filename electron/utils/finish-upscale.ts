import type { BrowserWindow } from "electron";
import { ELECTRON_COMMANDS } from "../../common/electron-commands";
import type { ImageFormat } from "../types/types";
import { copyMetadata } from "./copy-metadata";
import { saveHistoryEntry } from "./history";
import logit from "./logit";
import showNotification from "./show-notification";

type Job = {
  imagePath: string;
  outFile: string;
  model: string;
  scale: string;
  saveImageAs: ImageFormat;
  keepMetadata: boolean;
};

const finishUpscale = async (mainWindow: BrowserWindow, job: Job) => {
  logit("💯 Done upscaling");
  mainWindow.setProgressBar(-1);
  if (job.keepMetadata) {
    logit("🏷️ Copying metadata...");
    try {
      await copyMetadata(job.imagePath, job.outFile);
      logit("✅ Metadata copied to: ", job.outFile);
    } catch (error) {
      logit("❌ Error copying metadata: ", error);
      mainWindow.webContents.send(ELECTRON_COMMANDS.METADATA_ERROR, error);
    }
  }
  mainWindow.webContents.send(ELECTRON_COMMANDS.UPSCAYL_DONE, job.outFile);
  void saveHistoryEntry({
    kind: "upscayl",
    inputPath: job.imagePath,
    outputPath: job.outFile,
    model: job.model,
    scale: job.scale,
    saveImageAs: job.saveImageAs,
  });
  showNotification("Upscayl", "Image upscayled successfully!");
};

export default finishUpscale;
