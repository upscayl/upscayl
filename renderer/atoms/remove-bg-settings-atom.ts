import { atomWithStorage } from "jotai/utils";

export type RemoveBgBackground =
  | "transparent"
  | "white"
  | "light"
  | "dark"
  | "custom";
export type RemoveBgFormat = "png" | "jpg" | "webp";

export type RemoveBgSettings = {
  background: RemoveBgBackground;
  customColor: string;
  shadow: boolean;
  shadowOpacity: number;
  shadowBlur: number;
  shadowOffset: number;
  format: RemoveBgFormat;
  quality: number;
};

export const defaultRemoveBgSettings: RemoveBgSettings = {
  background: "transparent",
  customColor: "#3b82f6",
  shadow: false,
  shadowOpacity: 35,
  shadowBlur: 40,
  shadowOffset: 20,
  format: "png",
  quality: 92,
};

export const removeBgSettingsAtom = atomWithStorage<RemoveBgSettings>(
  "removeBackgroundSettings",
  defaultRemoveBgSettings,
  undefined,
  { getOnInit: true },
);
