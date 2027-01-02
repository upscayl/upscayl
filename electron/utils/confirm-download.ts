import { ipcMain } from "electron";
import { ELECTRON_COMMANDS } from "../../common/electron-commands";
import type { DownloadModel } from "../../common/types/types";
import { getMainWindow } from "../main-window";
import { setStopped } from "./config-variables";

export const confirmDownload = async (model: DownloadModel) => {
  const confirmed = await new Promise<boolean>((resolve) => {
    ipcMain.once(ELECTRON_COMMANDS.ANSWER_DOWNLOAD, (_, answer: boolean) =>
      resolve(answer),
    );
    getMainWindow()!.webContents.send(
      ELECTRON_COMMANDS.CONFIRM_DOWNLOAD,
      model,
    );
  });
  // Saying no counts as pressing Stop, so no error is shown for it.
  if (!confirmed) setStopped(true);
  return confirmed;
};
