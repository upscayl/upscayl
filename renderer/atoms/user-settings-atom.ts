import { ImageFormat } from "@/lib/valid-formats";
import { CLOUD_CHOICES, ModelId } from "@common/models-list";
import type { CloudEnhancements, DesktopCredits } from "@common/types/types";
import type { ModelFilter } from "@/types/model-selection";
import { atom } from "jotai";
import { atomWithStorage, selectAtom } from "jotai/utils";

export const customModelsPathAtom = atomWithStorage<string | null>(
  "customModelsPath",
  null,
);

export const selectedModelIdAtom = atomWithStorage<ModelId | string>(
  "selectedModelId",
  "upscayl-standard-4x",
);
export const doubleUpscaylAtom = atomWithStorage("doubleUpscayl", false);
export const gpuIdAtom = atomWithStorage("gpuId", "");
export const saveImageAsAtom = atomWithStorage<ImageFormat>(
  "saveImageAs",
  "png",
);

export const scaleAtom = atomWithStorage<string>("scale", "4");

export const dialogSizesAtom = atomWithStorage<
  Record<string, { width: number; height: number }>
>("dialogSizes", {}, undefined, { getOnInit: true });

export const batchModeAtom = atom<boolean>(false);
export const desktopUserAtom = atom<{
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}>();
export const cloudModeAtom = atom((get) =>
  CLOUD_CHOICES.some(({ id }) => id === get(selectedModelIdAtom)),
);
export const modelFilterAtom = atomWithStorage<ModelFilter>(
  "modelFilter",
  "all",
  undefined,
  { getOnInit: true },
);
export const desktopCreditsAtom = atom<DesktopCredits>();
export const cloudEnhancementsAtom = atom<CloudEnhancements>();

/**
 * The path to the last folder the user saved an image to.
 * Reset to "" if rememberOutputFolder is false.
 */
export const savedOutputPathAtom = atomWithStorage<string | null>(
  "savedOutputPath",
  null,
);

export const progressAtom = atom<string>("");

// Boolean view of progressAtom: subscribers only re-render when the value
// flips, not on every progress tick.
export const isProcessingAtom = selectAtom(
  progressAtom,
  (progress) => progress.length > 0,
);

export const rememberOutputFolderAtom = atomWithStorage<boolean>(
  "rememberOutputFolder",
  false,
);

export const dontShowCloudModalAtom = atomWithStorage<boolean>(
  "dontShowCloudModal",
  false,
);

export const noImageProcessingAtom = atomWithStorage<boolean>(
  "noImageProcessing",
  false,
);

export const compressionAtom = atomWithStorage<number>("compression", 0);

export const overwriteAtom = atomWithStorage("overwrite", false);

// Swaps animated icons for static ones. Defaults to the OS "reduce motion"
// setting (macOS, Windows and Linux all expose it to Electron).
// `getOnInit` reads the saved value on the first render, so icons do not
// flash the OS default before switching to the user's choice.
export const reduceAnimationsAtom = atomWithStorage(
  "reduceAnimations",
  typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  undefined,
  { getOnInit: true },
);

export const turnOffNotificationsAtom = atomWithStorage(
  "turnOffNotifications",
  false,
);

export const ttaModeAtom = atomWithStorage("ttaMode", false);

// How long the Imagine models stay in memory after an upscale. 0 unloads it right away.
export const keepModelMinutesAtom = atomWithStorage("keepModelMinutes", 5);

// How much new detail Upscayl Imagine Plus adds, from 0 to 8.
export const creativityAtom = atomWithStorage("creativity", 4);

export type ViewType = "slider" | "lens";

export const viewTypeAtom = atom<ViewType>("slider");
export const historyViewTypeAtom = atom<ViewType>("slider");

export const lensSizeAtom = atomWithStorage<number>("lensSize", 100);

export const customWidthAtom = atomWithStorage<number>("customWidth", 0);

export const useCustomWidthAtom = atomWithStorage<boolean>(
  "useCustomWidth",
  false,
);

export const tileSizeAtom = atomWithStorage<number | null>("tileSize", null);

// CLIENT SIDE ONLY
export const showSidebarAtom = atomWithStorage("showSidebar", true);

export const sidenavExpandedAtom = atomWithStorage("sidenavExpanded", false);

export const autoUpdateAtom = atomWithStorage("autoUpdate", true);

export const enableContributionAtom = atomWithStorage(
  "enableContribution",
  true,
);

export const userStatsAtom = atomWithStorage("userStats", {
  totalUpscayls: 0,
  doubleUpscayls: 0,
  batchUpscayls: 0,
  imageUpscayls: 0,
  averageUpscaylTime: 0,
  lastUpscaylDuration: 0,
  lastUsedAt: 0,
});

export const copyMetadataAtom = atomWithStorage<boolean>("copyMetadata", false);

export const removeBackgroundRecentColorsAtom = atomWithStorage<string[]>(
  "removeBackgroundRecentColors",
  [],
);
