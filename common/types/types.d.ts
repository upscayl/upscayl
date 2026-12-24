import { ImageFormat } from "@electron/types/types";

export type DesktopCredits = {
  credits: number | null;
  planStatus?: string;
  planAction?: "upgrade" | "manage" | "fix";
  canUseEnhancements: boolean;
};

export type CloudHistoryCursor = {
  seconds: number;
  nanoseconds: number;
  id: string;
};

export type CloudHistoryItem = {
  kind: "cloud";
  id: string;
  batchCount: 1;
  batchId: null;
  settings: HistoryEntrySettings;
  inputPath?: string;
  taskId: string;
  index: number;
  name: string;
  createdAt: number;
  status: "Processing" | "Completed" | "Failed";
  thumbnail?: string;
  resultUrl?: string;
};

export type CloudHistoryPage = {
  items: CloudHistoryItem[];
  next?: CloudHistoryCursor;
};

export type EnhancementTier = "off" | "pro" | "max";

export type CloudEnhancements = {
  enhanceFace: EnhancementTier;
  restoreDetails: EnhancementTier;
};

export type CloudEstimate = CloudEnhancements & {
  width: number;
  height: number;
  model: string;
  scale: number;
};

export type CloudEstimateResult = {
  credits: number | null;
  enhancementCredits: Record<EnhancementTier, number>;
};

export type ImageUpscaylPayload = {
  imagePath: string;
  outputPath: string;
  scale: string;
  model: string;
  gpuId: string;
  saveImageAs: ImageFormat;
  overwrite: boolean;
  compression: string;
  noImageProcessing: boolean;
  customWidth: string;
  useCustomWidth: boolean;
  tileSize: number;
  ttaMode: boolean;
  copyMetadata: boolean;
  keepModelMinutes: number;
};

export type DoubleUpscaylPayload = {
  model: string;
  /**
   * The path to the image to upscale.
   */
  imagePath: string;
  outputPath: string;
  scale: string;
  gpuId: string;
  saveImageAs: ImageFormat;
  compression: string;
  noImageProcessing: boolean;
  customWidth: string;
  useCustomWidth: boolean;
  tileSize: number;
  ttaMode: boolean;
  copyMetadata: boolean;
};

export type BatchUpscaylPayload = {
  batchFolderPath: string;
  outputPath: string;
  model: string;
  gpuId: string;
  saveImageAs: ImageFormat;
  scale: string;
  compression: string;
  noImageProcessing: boolean;
  customWidth: string;
  useCustomWidth: boolean;
  tileSize: number;
  ttaMode: boolean;
  copyMetadata: boolean;
};

export type RemoveBackgroundPayload = {
  inputPath: string;
  runId?: number;
};

export type RemoveBackgroundProgress = {
  stage: "decode" | "inference" | "encode";
  runId?: number;
};

export type DeleteHistoryTarget =
  | { mode: "single"; id: number }
  | { mode: "batch"; batch_id: string }
  | { mode: "all" };

export type HistoryEntryKind =
  | "upscayl"
  | "double-upscayl"
  | "batch-upscayl"
  | "remove-background";

export type HistoryEntrySettings = {
  cloudTaskId?: string;
  entryKind?: HistoryEntryKind;
  model?: string;
  scale?: string;
  saveImageAs?: ImageFormat;
  width?: number;
  height?: number;
};

export type HistoryQuery = {
  filter: "all" | "upscayl" | "batch-upscayl" | "remove-background";
  sorting: "newest" | "oldest";
  page: number;
  batchId?: string;
};

export type HistoryItem = HistoryEntry & { batchCount: number };

export type HistoryEntry = {
  id: number;
  batchId: string | null;
  inputPath: string;
  inputSha256: string | null;
  kind: HistoryEntryKind;
  outputPath: string;
  parentRunId: number | null;
  settings: HistoryEntrySettings;
  thumbPath: string | null;
  createdAt: number;
};

export type RemoveBackgroundDone = {
  outputPath: string;
  inputPath: string;
  width: number;
  height: number;
  runId?: number;
};

export type RemoveBackgroundError = {
  message: string;
  runId?: number;
};

export type SaveRemoveBackgroundPayload = {
  sourcePath: string;
  outputDir: string;
  fileName: string;
  data?: Uint8Array;
};

export type PrepareRemoveBackgroundHandoffPayload = {
  sourcePath: string;
  data: Uint8Array;
};

export type ExportRemoveBackgroundPayload = {
  sourcePath: string;
  fileName: string;
  data?: Uint8Array;
};
