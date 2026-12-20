import { ipcRenderer, contextBridge, webUtils } from "electron";
import { ELECTRON_COMMANDS } from "../common/electron-commands";
import {
  getAppVersion,
  getDeviceSpecs,
  getPlatform,
} from "./utils/get-device-specs";

// 'ipcRenderer' will be available in index.js with the method 'window.electron'
contextBridge.exposeInMainWorld("electron", {
  send: (command: string, payload: any) => ipcRenderer.send(command, payload),
  on: (command: string, func: (...args: any) => any) =>
    ipcRenderer.on(command, func),
  off: (command: string, func: (...args: any) => any) =>
    ipcRenderer.removeListener(command, func),
  invoke: (command: string, payload: any) =>
    ipcRenderer.invoke(command, payload),
  onDesktopCredits: (callback: (credits: number | null) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      credits: number | null,
    ) => callback(credits);

    ipcRenderer.on(ELECTRON_COMMANDS.DESKTOP_CREDITS, listener);
    ipcRenderer.send(ELECTRON_COMMANDS.WATCH_DESKTOP_CREDITS, true);

    return () => {
      ipcRenderer.removeListener(ELECTRON_COMMANDS.DESKTOP_CREDITS, listener);
      ipcRenderer.send(ELECTRON_COMMANDS.WATCH_DESKTOP_CREDITS, false);
    };
  },
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  platform: getPlatform(),
  getSystemInfo: async () => await getDeviceSpecs(),
  getAppVersion: async () => await getAppVersion(),
});
