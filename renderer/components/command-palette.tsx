import { useEffect, useMemo, useRef, useState } from "react";
import { atom, useAtomValue, useSetAtom, type WritableAtom } from "jotai";
import {
  autoUpdateAtom,
  batchModeAtom,
  cloudModeAtom,
  desktopUserAtom,
  doubleUpscaylAtom,
  overwriteAtom,
  reduceAnimationsAtom,
  rememberOutputFolderAtom,
  savedOutputPathAtom,
  sidenavExpandedAtom,
  ttaModeAtom,
  turnOffNotificationsAtom,
} from "@/atoms/user-settings-atom";
import {
  CornerDownLeftIcon,
  CpuIcon,
  FileImageIcon,
  FolderOpenIcon,
  HelpCircleIcon,
  HomeIcon,
  ImageIcon,
  ImageOffIcon,
  LayersIcon,
  MonitorCogIcon,
  PaletteIcon,
  ScrollTextIcon,
  SearchIcon,
  SettingsIcon,
  type LucideIcon,
} from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { showSettingsDialogAtom } from "@/atoms/toggle-settings";
import {
  settingsCategoryAtom,
  type SettingsCategory,
} from "@/atoms/settings-category-atom";
import useTranslation from "@/components/hooks/use-translation";
import type { AppTab } from "@/components/sidenav";
import {
  SearchIcon as AnimatedSearchIcon,
  type AnimatedIconHandle,
} from "@/components/animated-icons";
import { cn } from "@/lib/utils";
import NavItem from "./nav-item";

type CommandItem = {
  id: string;
  label: string;
  group: string;
  icon: LucideIcon;
  keywords?: string;
  checked?: boolean;
  run: () => void;
};

type SettingEntry = {
  // Matches a `data-setting` attribute rendered inside the settings dialog.
  id: string;
  label: string;
  keywords?: string;
};

const CATEGORIES: {
  id: SettingsCategory;
  label: string;
  icon: LucideIcon;
  settings: SettingEntry[];
}[] = [
  {
    id: "appearance",
    label: "Appearance",
    icon: PaletteIcon,
    settings: [
      { id: "language", label: "Language", keywords: "locale translation" },
      {
        id: "expanded-mode",
        label: "Expanded Mode",
        keywords: "expand collapse labels sidebar navigation rail",
      },
      {
        id: "reduce-animations",
        label: "Reduce Animations",
        keywords: "motion accessibility static icons",
      },
      {
        id: "theme",
        label: "UPSCAYL THEME",
        keywords: "dark light color glass",
      },
    ],
  },
  {
    id: "ai-models",
    label: "AI Models",
    icon: CpuIcon,
    settings: [
      { id: "gpu-id", label: "GPU ID", keywords: "graphics device" },
      { id: "tile-size", label: "CUSTOM TILE SIZE", keywords: "memory vram" },
      { id: "tta-mode", label: "TTA Mode", keywords: "test time augmentation" },
      {
        id: "keep-model",
        label: "Keep Imagine loaded",
        keywords: "unload ram",
      },
      {
        id: "custom-models-folder",
        label: "ADD CUSTOM MODELS",
        keywords: "folder import model path",
      },
    ],
  },
  {
    id: "image-settings",
    label: "Image Settings",
    icon: ImageIcon,
    settings: [
      {
        id: "image-format",
        label: "SAVE IMAGE AS",
        keywords: "format png jpg webp",
      },
      { id: "copy-metadata", label: "COPY IMAGE METADATA", keywords: "exif" },
      { id: "image-scale", label: "Image Scale", keywords: "zoom factor" },
      {
        id: "custom-resolution",
        label: "CUSTOM OUTPUT WIDTH",
        keywords: "resolution size",
      },
      { id: "compression", label: "Image Compression", keywords: "quality" },
      {
        id: "save-output-folder",
        label: "Remember Output Folder",
        keywords: "save path",
      },
      { id: "overwrite", label: "Overwrite Files", keywords: "replace" },
    ],
  },
  {
    id: "system",
    label: "System",
    icon: MonitorCogIcon,
    settings: [
      { id: "notifications", label: "Notifications", keywords: "alerts" },
      { id: "auto-update", label: "Auto Update", keywords: "updates" },
      {
        id: "contributions",
        label: "HELP IMPROVE UPSCAYL",
        keywords: "contributions analytics telemetry",
      },
      {
        id: "reset-settings",
        label: "RESET UPSCAYL",
        keywords: "settings defaults",
      },
      { id: "system-info", label: "System Info", keywords: "version os" },
    ],
  },
  { id: "logs", label: "Logs", icon: ScrollTextIcon, settings: [] },
  { id: "help", label: "Help", icon: HelpCircleIcon, settings: [] },
];

type QuickToggle = {
  id: string;
  label: string;
  icon: LucideIcon;
  keywords: string;
  atom: WritableAtom<boolean, [boolean], void>;
  inverted?: boolean;
};

const QUICK_TOGGLES: QuickToggle[] = [
  {
    id: "expanded-mode",
    label: "Expanded Mode",
    icon: PaletteIcon,
    keywords: "expand collapse labels sidebar navigation rail",
    atom: sidenavExpandedAtom,
  },
  {
    id: "reduce-animations",
    label: "Reduce Animations",
    icon: PaletteIcon,
    keywords: "motion accessibility static icons",
    atom: atom(
      (get) => get(reduceAnimationsAtom) as boolean,
      (_get, set, reduced: boolean) => {
        set(reduceAnimationsAtom, reduced);
      },
    ),
  },
  {
    id: "double-upscayl",
    label: "Double Upscayl",
    icon: LayersIcon,
    keywords: "twice upscale",
    atom: doubleUpscaylAtom,
  },
  {
    id: "tta-mode",
    label: "TTA Mode",
    icon: CpuIcon,
    keywords: "test time augmentation",
    atom: ttaModeAtom,
  },
  {
    id: "overwrite",
    label: "Overwrite Files",
    icon: ImageIcon,
    keywords: "replace previous upscale",
    atom: overwriteAtom,
  },
  {
    id: "save-output-folder",
    label: "Remember Output Folder",
    icon: ImageIcon,
    keywords: "save path",
    atom: atom(
      (get) => get(rememberOutputFolderAtom),
      (_get, set, remember: boolean) => {
        set(rememberOutputFolderAtom, remember);
        if (!remember) set(savedOutputPathAtom, "");
      },
    ),
  },
  {
    id: "notifications",
    label: "Notifications",
    icon: MonitorCogIcon,
    keywords: "alerts mute",
    atom: turnOffNotificationsAtom,
    inverted: true,
  },
  {
    id: "auto-update",
    label: "Auto Update",
    icon: MonitorCogIcon,
    keywords: "updates",
    atom: autoUpdateAtom,
  },
];

const quickTogglesAtom = atom(
  (get) =>
    QUICK_TOGGLES.map((toggle) => get(toggle.atom) !== !!toggle.inverted),
  (get, set, index: number) => {
    const toggle = QUICK_TOGGLES[index];
    set(toggle.atom, !get(toggle.atom));
  },
);

const scrollToSetting = (settingId: string) => {
  const selector = `[data-setting="${settingId}"]`;
  const highlight = (el: HTMLElement) => {
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.add("setting-highlight");
    setTimeout(() => el.classList.remove("setting-highlight"), 1600);
  };

  const existing = document.querySelector<HTMLElement>(selector);
  if (existing) return highlight(existing);

  // The settings dialog mounts after the palette closes; watch the DOM for the
  // setting instead of polling, and give up after 3 s.
  const observer = new MutationObserver(() => {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) return;
    observer.disconnect();
    clearTimeout(timeout);
    highlight(el);
  });
  const timeout = setTimeout(() => observer.disconnect(), 3000);
  observer.observe(document.body, { childList: true, subtree: true });
};

const CommandPalette = ({
  onTabChange,
  onSelectImage,
  onSelectFolder,
}: {
  onTabChange: (tab: AppTab) => void;
  onSelectImage: () => void;
  onSelectFolder: () => void;
}) => {
  const t = useTranslation();
  const isMac = window.electron.platform === "mac";
  const dialogSearchRef = useRef<AnimatedIconHandle>(null);
  const setShowSettings = useSetAtom(showSettingsDialogAtom);
  const setCategory = useSetAtom(settingsCategoryAtom);
  const [open, setOpen] = useState(false);
  const expanded = useAtomValue(sidenavExpandedAtom);
  const batchMode = useAtomValue(batchModeAtom);
  const cloudEnabled = useAtomValue(cloudModeAtom);
  const user = useAtomValue(desktopUserAtom);
  const showDoubleUpscayl = !batchMode && !(user && cloudEnabled);

  const quickToggles = useAtomValue(quickTogglesAtom);
  const flipToggle = useSetAtom(quickTogglesAtom);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    // The dialog content mounts after `open` flips; play the icon once it exists.
    const id = setTimeout(() => dialogSearchRef.current?.startAnimation(), 100);
    return () => clearTimeout(id);
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const openSettings = (category: SettingsCategory, settingId?: string) => {
      setCategory(category);
      setShowSettings(true);
      if (settingId) scrollToSetting(settingId);
    };

    const list: CommandItem[] = [
      {
        id: "tab-home",
        label: t("Home"),
        group: t("Navigation"),
        icon: HomeIcon,
        keywords: "upscale upscayl",
        run: () => onTabChange("home"),
      },
      {
        id: "tab-remove-bg",
        label: t("Remove background"),
        group: t("Navigation"),
        icon: ImageOffIcon,
        keywords: "cutout transparent",
        run: () => onTabChange("remove-background"),
      },
      {
        id: "select-image",
        label: t("Select Image"),
        group: t("Actions"),
        icon: FileImageIcon,
        keywords: "open file",
        run: () => {
          onTabChange("home");
          onSelectImage();
        },
      },
      {
        id: "select-folder",
        label: t("Select Folder"),
        group: t("Actions"),
        icon: FolderOpenIcon,
        keywords: "batch open directory",
        run: () => {
          onTabChange("home");
          onSelectFolder();
        },
      },
      ...QUICK_TOGGLES.map(({ id, label, icon, keywords }, index) => ({
        id: `toggle-${id}`,
        label: t(label),
        group: t("Quick Toggles"),
        icon,
        keywords: `${label} ${keywords} toggle switch on off`,
        checked: quickToggles[index],
        run: () => flipToggle(index),
      })),
      {
        id: "settings",
        label: t("Settings"),
        group: t("Settings"),
        icon: SettingsIcon,
        keywords: "preferences",
        run: () => setShowSettings(true),
      },
    ];

    for (const cat of CATEGORIES) {
      list.push({
        id: `cat-${cat.id}`,
        label: t(cat.label),
        group: t("Settings"),
        icon: cat.icon,
        keywords: `${cat.label} settings`,
        run: () => openSettings(cat.id),
      });
      for (const s of cat.settings) {
        list.push({
          id: `setting-${s.id}`,
          label: `${t(cat.label)} › ${t(s.label)}`,
          group: t("Settings"),
          icon: cat.icon,
          keywords: `${cat.label} ${s.label} ${s.keywords ?? ""}`,
          run: () => openSettings(cat.id, s.id),
        });
      }
    }

    return showDoubleUpscayl
      ? list
      : list.filter((item) => item.id !== "toggle-double-upscayl");
  }, [
    t,
    onTabChange,
    onSelectImage,
    onSelectFolder,
    setCategory,
    setShowSettings,
    showDoubleUpscayl,
    quickToggles,
    flipToggle,
  ]);

  const filtered = useMemo(() => {
    const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (!terms.length) return items;
    return items.filter((item) => {
      const hay =
        `${item.label} ${item.group} ${item.keywords ?? ""}`.toLowerCase();
      return terms.every((term) => hay.includes(term));
    });
  }, [items, query]);

  useEffect(() => setActiveIndex(0), [query]);

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  const runItem = (item?: CommandItem) => {
    if (!item) return;
    if (item.checked !== undefined) {
      item.run();
      return;
    }
    setOpen(false);
    // Let the palette dialog close before opening another one.
    setTimeout(item.run, 0);
  };

  const onInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || (e.ctrlKey && e.key === "n")) {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, Math.min(i + 1, filtered.length - 1)));
    } else if (e.key === "ArrowUp" || (e.ctrlKey && e.key === "p")) {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      runItem(filtered[activeIndex]);
    }
  };

  let lastGroup = "";

  return (
    <>
      <NavItem
        label={`${t("Search")} (${isMac ? "⌘" : "Ctrl+"}K)`}
        text={t("Search")}
        expanded={expanded}
        icon={AnimatedSearchIcon}
        onClick={() => setOpen(true)}
        variant="outline"
        className={cn(
          "border border-border/40",
          expanded &&
            "h-12 border-solid border-border/60 bg-card bg-clip-border px-[17px] hover:bg-muted",
        )}
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          overlayClassName="supports-backdrop-filter:backdrop-blur-none"
          resize={{
            id: "command-palette",
            minSize: { width: 420, height: 240 },
            anchor: "top",
          }}
          className="top-[20%] flex translate-y-0 flex-col gap-0 overflow-hidden rounded-3xl bg-popover/95 p-0 shadow-2xl backdrop-blur-xl backdrop-saturate-150 sm:max-w-xl"
        >
          <DialogHeader className="sr-only">
            <DialogTitle>{t("Command palette")}</DialogTitle>
          </DialogHeader>
          <div className="flex items-center gap-2 border-b px-3">
            <SearchIcon className="size-4" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onInputKeyDown}
              placeholder={t("Search settings, tools and actions...")}
              className="h-11 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div
            ref={listRef}
            className="max-h-80 min-h-0 overflow-y-auto p-2 group-data-resized/dialog:max-h-none group-data-resized/dialog:flex-1"
          >
            {filtered.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {t("No results found.")}
              </p>
            )}
            {filtered.map((item, index) => {
              const showGroup = item.group !== lastGroup;
              lastGroup = item.group;
              const Icon = item.icon;
              return (
                <div key={item.id}>
                  {showGroup && (
                    <div className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    data-index={index}
                    role={item.checked === undefined ? undefined : "switch"}
                    aria-checked={item.checked}
                    onMouseDown={(e) => {
                      if (item.checked !== undefined) e.preventDefault();
                    }}
                    onMouseMove={() => setActiveIndex(index)}
                    onClick={() => runItem(item)}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm",
                      index === activeIndex
                        ? "bg-primary/10 text-primary"
                        : "text-foreground",
                    )}
                  >
                    <Icon className="size-4 shrink-0" />
                    <span className="flex-1 truncate">{item.label}</span>
                    {index === activeIndex && (
                      <CornerDownLeftIcon className="size-3.5 opacity-60" />
                    )}
                    {item.checked !== undefined && (
                      <span
                        aria-hidden
                        className={cn(
                          "flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 transition-colors",
                          item.checked ? "bg-primary" : "bg-foreground/20",
                        )}
                      >
                        <span
                          className={cn(
                            "size-3 rounded-full bg-background transition-transform",
                            item.checked && "translate-x-3",
                          )}
                        />
                      </span>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default CommandPalette;
