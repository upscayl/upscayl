import { autoUpdater } from "electron-updater";
import log from "electron-log";
import { app, ipcMain, protocol, shell } from "electron";
import { ELECTRON_COMMANDS } from "../common/electron-commands";
import logit from "./utils/logit";
import { historyThumbnail } from "./utils/history-thumbnail";
import openFolder from "./commands/open-folder";
import showInFolder from "./commands/show-in-folder";
import {
  deleteHistoryEntry,
  getHistoryEntries,
  getHistoryFolder,
  openHistoryFolder,
  selectHistoryFolder,
} from "./commands/history-folder";
import stop from "./commands/stop";
import { cloudUpscayl } from "./commands/cloud-upscayl";
import { getCloudHistory, downloadCloudResult } from "./commands/cloud-history";
import selectFolder from "./commands/select-folder";
import selectFile from "./commands/select-file";
import getModelsList from "./commands/get-models-list";
import customModelsSelect from "./commands/custom-models-select";
import imageUpscayl from "./commands/image-upscayl";
import {
  createMainWindow,
  getMainWindow,
  setWindowButtonsHidden,
} from "./main-window";
import setVibrancy from "./commands/set-vibrancy";
import { execPath, modelsPath } from "./utils/get-resource-paths";
import batchUpscayl from "./commands/batch-upscayl";
import doubleUpscayl from "./commands/double-upscayl";
import { guardUpscaylHandler } from "./utils/guard-upscayl-handler";
import fileUrlToPath, { decodeUrlPath } from "./utils/file-url-to-path";
import autoUpdate from "./commands/auto-update";
import { FEATURE_FLAGS } from "../common/feature-flags";
import settings from "electron-settings";
import pasteImage from "./commands/paste-image";
import path from "path";
import { stopSdServer } from "./utils/sd-server";
import getImagePaths from "./commands/get-image-paths";
import getDroppedPathType from "./commands/get-dropped-path-type";
import getFileSize from "./commands/get-file-size";
import removeBackground, {
  cleanUpCutoutHandoffs,
  exportRemoveBackground,
  prepareRemoveBackgroundHandoff,
  saveRemoveBackground,
  stopRemoveBackground,
} from "./commands/remove-background";
import { generatePKCEChallenge } from "./commands/generate-pkce-challenge";
import {
  cloudOrigin,
  estimateTaskCredits,
  getDesktopUser,
  logoutDesktop,
  watchDesktopCredits,
} from "./utils/firebase";

// INITIALIZATION
log.initialize({ preload: true });

app.whenReady().then(async () => {
  if (!app.isPackaged) {
    app.dock?.setIcon(path.join(app.getAppPath(), "build/icon.png"));
  }

  protocol.handle("history-thumbnail", historyThumbnail);
  protocol.registerFileProtocol("file", (request, callback) => {
    callback(fileUrlToPath(request.url));
  });
  protocol.registerFileProtocol("public", (request, callback) => {
    const publicRoot = app.isPackaged
      ? path.join(app.getAppPath(), "out", "renderer")
      : path.join(app.getAppPath(), "renderer", "public");
    const filePath = path.resolve(
      publicRoot,
      decodeUrlPath(request.url, "public"),
    );
    if (!filePath.startsWith(publicRoot + path.sep)) {
      callback({ error: -6 }); // net::ERR_FILE_NOT_FOUND
      return;
    }
    callback(filePath);
  });
  logit("🚃 App Path: ", app.getAppPath());

  void cleanUpCutoutHandoffs().catch((error) =>
    logit("Handoff cleanup failed:", error),
  );
  createMainWindow();

  log.info(
    "🆙 Upscayl version:",
    app.getVersion(),
    FEATURE_FLAGS.APP_STORE_BUILD ? "MAC-APP-STORE" : "FOSS",
  );
  log.info("🚀 UPSCAYL EXEC PATH: ", execPath);
  log.info("🚀 MODELS PATH: ", modelsPath);

  let closeAccess;
  const folderBookmarks = await settings.get("folder-bookmarks");
  if (FEATURE_FLAGS.APP_STORE_BUILD && folderBookmarks) {
    logit("🚨 Folder Bookmarks: ", folderBookmarks);
    try {
      closeAccess = app.startAccessingSecurityScopedResource(
        folderBookmarks as string,
      );
    } catch (error) {
      logit("📁 Folder Bookmarks Error: ", error);
    }
  }

  const historyFolderBookmarks = await settings.get("history-folder-bookmarks");
  if (FEATURE_FLAGS.APP_STORE_BUILD && historyFolderBookmarks) {
    try {
      app.startAccessingSecurityScopedResource(
        historyFolderBookmarks as string,
      );
    } catch (error) {
      logit("📁 History Folder Bookmarks Error: ", error);
    }
  }
});

// Quit the app once all windows are closed
app.on("will-quit", stopSdServer);

app.on("window-all-closed", () => {
  app.quit();
});

// ! ENABLE THIS FOR MACOS APP STORE BUILD
if (FEATURE_FLAGS.APP_STORE_BUILD) {
  logit("🚀 APP STORE BUILD ENABLED");
  app.commandLine.appendSwitch("in-process-gpu");
}

ipcMain.on(ELECTRON_COMMANDS.STOP, stop);

ipcMain.on(ELECTRON_COMMANDS.OPEN_FOLDER, openFolder);
ipcMain.on(ELECTRON_COMMANDS.SHOW_IN_FOLDER, showInFolder);
ipcMain.on(ELECTRON_COMMANDS.OPEN_HISTORY_FOLDER, openHistoryFolder);
ipcMain.on(ELECTRON_COMMANDS.DELETE_HISTORY_ENTRY, deleteHistoryEntry);

ipcMain.handle(ELECTRON_COMMANDS.GET_HISTORY_ENTRIES, getHistoryEntries);
ipcMain.handle(ELECTRON_COMMANDS.GET_HISTORY_FOLDER, getHistoryFolder);
ipcMain.handle(ELECTRON_COMMANDS.SELECT_HISTORY_FOLDER, selectHistoryFolder);

ipcMain.handle(ELECTRON_COMMANDS.SELECT_FOLDER, selectFolder);

ipcMain.handle(ELECTRON_COMMANDS.SELECT_FILE, selectFile);

ipcMain.handle(ELECTRON_COMMANDS.GET_DROPPED_PATH_TYPE, getDroppedPathType);

ipcMain.handle(ELECTRON_COMMANDS.GET_FILE_SIZE, getFileSize);

ipcMain.on(ELECTRON_COMMANDS.GET_MODELS_LIST, getModelsList);

ipcMain.handle(
  ELECTRON_COMMANDS.GENERATE_PKCE_CHALLENGE,
  generatePKCEChallenge,
);
ipcMain.handle(ELECTRON_COMMANDS.GET_DESKTOP_USER, getDesktopUser);
ipcMain.handle(ELECTRON_COMMANDS.LOGOUT_DESKTOP, logoutDesktop);

ipcMain.handle(ELECTRON_COMMANDS.OPEN_CLOUD_PAGE, (_, page: string) => {
  if (
    !["/dashboard", "/account", "/pricing", "/pricing?tab=payg"].includes(page)
  ) {
    throw new Error("Invalid Cloud page");
  }

  return shell.openExternal(new URL(page, cloudOrigin).href);
});

let stopCredits: (() => void) | undefined;

ipcMain.on(
  ELECTRON_COMMANDS.WATCH_DESKTOP_CREDITS,
  ({ sender }, enabled: boolean) => {
    stopCredits?.();

    stopCredits = enabled
      ? watchDesktopCredits((credits) => {
          if (!sender.isDestroyed()) {
            sender.send(ELECTRON_COMMANDS.DESKTOP_CREDITS, credits);
          }
        })
      : undefined;
  },
);

ipcMain.handle(
  ELECTRON_COMMANDS.SELECT_CUSTOM_MODEL_FOLDER,
  customModelsSelect,
);

ipcMain.on(ELECTRON_COMMANDS.UPSCAYL, guardUpscaylHandler(imageUpscayl));
ipcMain.handle(ELECTRON_COMMANDS.CLOUD_UPSCAYL, cloudUpscayl);

ipcMain.handle(ELECTRON_COMMANDS.ESTIMATE_TASK_CREDITS, (_, settings) =>
  estimateTaskCredits(settings),
);

ipcMain.handle(ELECTRON_COMMANDS.GET_CLOUD_HISTORY, getCloudHistory);
ipcMain.handle(ELECTRON_COMMANDS.DOWNLOAD_CLOUD_RESULT, downloadCloudResult);

ipcMain.on(ELECTRON_COMMANDS.FOLDER_UPSCAYL, guardUpscaylHandler(batchUpscayl));

ipcMain.on(
  ELECTRON_COMMANDS.DOUBLE_UPSCAYL,
  guardUpscaylHandler(doubleUpscayl),
);

ipcMain.on(ELECTRON_COMMANDS.PASTE_IMAGE, pasteImage);

ipcMain.on(ELECTRON_COMMANDS.REMOVE_BACKGROUND, removeBackground);

ipcMain.on(ELECTRON_COMMANDS.REMOVE_BACKGROUND_STOP, stopRemoveBackground);

ipcMain.handle(ELECTRON_COMMANDS.SAVE_REMOVE_BACKGROUND, saveRemoveBackground);

ipcMain.handle(
  ELECTRON_COMMANDS.PREPARE_REMOVE_BACKGROUND_HANDOFF,
  prepareRemoveBackgroundHandoff,
);

ipcMain.handle(
  ELECTRON_COMMANDS.EXPORT_REMOVE_BACKGROUND,
  exportRemoveBackground,
);

ipcMain.on(ELECTRON_COMMANDS.ONBOARDING_COMPLETE, () => {
  setWindowButtonsHidden(false);
  getMainWindow()?.maximize();
});

ipcMain.on(ELECTRON_COMMANDS.QUIT_APP, () => {
  app.quit();
});

ipcMain.on(ELECTRON_COMMANDS.SET_VIBRANCY, setVibrancy);

ipcMain.on(ELECTRON_COMMANDS.GET_IMAGE_PATHS, getImagePaths);

ipcMain.handle(ELECTRON_COMMANDS.GET_GPU_INFO, async () => {
  try {
    return await app.getGPUInfo("complete");
  } catch (error) {
    console.error("Failed to get GPU info:", error);
    return null;
  }
});

ipcMain.handle(ELECTRON_COMMANDS.GET_APP_VERSION, () => {
  return `${app.getVersion()} ${
    FEATURE_FLAGS.APP_STORE_BUILD ? "MAC-APP-STORE" : "FOSS"
  }`;
});

if (!FEATURE_FLAGS.APP_STORE_BUILD) {
  autoUpdater.on("update-downloaded", autoUpdate);
}
