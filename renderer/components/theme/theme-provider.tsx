import { useEffect, useState } from "react";
import { ELECTRON_COMMANDS } from "@common/electron-commands";
import { type Theme, ThemeProviderContext } from "./theme-context";
import { DEFAULT_THEME, findTheme, THEME_MODE_STORAGE_KEY } from "./themes";

type ThemeProviderProps = {
  children: React.ReactNode;
  defaultTheme?: Theme;
  storageKey?: string;
};
export default function ThemeProvider({
  children,
  defaultTheme = DEFAULT_THEME,
  storageKey = "theme",
  ...props
}: ThemeProviderProps) {
  const [theme, setTheme] = useState<Theme>(
    () => findTheme(localStorage.getItem(storageKey))?.value ?? defaultTheme,
  );

  useEffect(() => {
    const root = window.document.documentElement;
    root.className = theme;
    const definition = findTheme(theme);
    if (!definition) {
      console.warn(`Theme "${theme}" is not registered; using default mode.`);
    }
    const mode = definition?.mode ?? findTheme(defaultTheme)?.mode ?? "dark";
    root.dataset.mode = mode;
    // Read by index.html on next launch.
    localStorage.setItem(storageKey, theme);
    localStorage.setItem(THEME_MODE_STORAGE_KEY, mode);

    const vibrant =
      (theme === "upscayl" || theme === "light") &&
      window.electron.platform === "mac";
    root.toggleAttribute("data-vibrancy", vibrant);
    window.electron.send(
      ELECTRON_COMMANDS.SET_VIBRANCY,
      vibrant ? mode : false,
    );
  }, [theme, defaultTheme, storageKey]);

  const value = {
    theme,
    setTheme,
  };

  return (
    <ThemeProviderContext.Provider {...props} value={value}>
      {children}
    </ThemeProviderContext.Provider>
  );
}
