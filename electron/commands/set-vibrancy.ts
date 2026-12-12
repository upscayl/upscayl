import { nativeTheme } from "electron";
import settings from "electron-settings";
import {
  getMainWindow,
  getVibrancy,
  setWindowButtonsHidden,
  type VibrancyMode,
} from "../main-window";

const setVibrancy = (_event: unknown, mode: VibrancyMode | false) => {
  const next = mode || null;
  // The window is already created in this state, so leave it untouched.
  if (process.platform !== "darwin" || next === getVibrancy()) return;

  settings.setSync("vibrancy", next ?? false);
  // Vibrancy follows the system appearance, so pin it to the theme's mode.
  nativeTheme.themeSource = next ?? "system";
  const mainWindow = getMainWindow();
  mainWindow?.setVibrancy(next ? "under-window" : null);
  mainWindow?.setBackgroundColor(next ? "#00000000" : "#171717");
  // A see-through window recomputes its shadow from its shape, which leaves stale shadows.
  mainWindow?.setHasShadow(!next);
  setWindowButtonsHidden();
};

export default setVibrancy;
