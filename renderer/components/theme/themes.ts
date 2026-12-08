export type ThemeMode = "light" | "dark";

export type ThemeDefinition = {
  label: string;
  value: string;
  mode: ThemeMode;
};

/**
 * The `value` must match a class in `styles/themes.css` (or `styles/upscayl-theme.css`). `mode` drives
 * the `dark:` Tailwind variant via the `data-mode` attribute on <html>.
 * User-supplied themes can later be merged into this list at runtime.
 */
export const availableThemes: ThemeDefinition[] = [
  { label: "Upscayl", value: "upscayl", mode: "dark" },
  { label: "Light", value: "light", mode: "light" },
  { label: "Dark", value: "dark", mode: "dark" },
  { label: "Claude", value: "claude", mode: "dark" },
  { label: "Rose Bloom", value: "rose-bloom", mode: "dark" },
  { label: "Catppuccin Mocha", value: "catppuccin-mocha", mode: "dark" },
  { label: "Tokyo Night Day", value: "tokyo-night-day", mode: "light" },
  { label: "Tokyo Night", value: "tokyo-night", mode: "dark" },
  { label: "Gruvbox", value: "gruvbox", mode: "dark" },
  { label: "Nord", value: "nord", mode: "dark" },
  { label: "Everforest", value: "everforest", mode: "dark" },
  { label: "Solarized Light", value: "solarized-light", mode: "light" },
];

export const DEFAULT_THEME = "upscayl";

/** localStorage key holding the active theme's mode, read by index.html before React loads. */
export const THEME_MODE_STORAGE_KEY = "theme-mode";

const registeredThemes: ThemeDefinition[] = [];

export const registerThemes = (themes: ThemeDefinition[]) => {
  for (const theme of themes) {
    const index = registeredThemes.findIndex((t) => t.value === theme.value);
    if (index === -1) registeredThemes.push(theme);
    else registeredThemes[index] = theme;
  }
};

export const getThemes = (): ThemeDefinition[] => [
  ...availableThemes,
  ...registeredThemes.filter(
    (custom) => !availableThemes.some((t) => t.value === custom.value),
  ),
];

export const findTheme = (
  value: string | null | undefined,
  themes: ThemeDefinition[] = getThemes(),
) => themes.find((theme) => theme.value === value);
