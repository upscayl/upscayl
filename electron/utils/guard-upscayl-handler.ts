import { IpcMainEvent } from "electron";
import { ELECTRON_COMMANDS } from "../../common/electron-commands";
import { getMainWindow } from "../main-window";
import logit from "./logit";

/** Sends any thrown error to the renderer as UPSCAYL_ERROR so the UI never hangs. */
export const guardUpscaylHandler =
  <T>(handler: (event: IpcMainEvent, payload: T) => Promise<void> | void) =>
  async (event: IpcMainEvent, payload: T) => {
    try {
      await handler(event, payload);
    } catch (error) {
      logit("❌ Upscayl handler failed: ", error);
      const mainWindow = getMainWindow();
      if (!mainWindow) return;
      mainWindow.setProgressBar(-1);
      mainWindow.webContents.send(
        ELECTRON_COMMANDS.UPSCAYL_ERROR,
        error instanceof Error ? error.message : String(error),
      );
    }
  };
