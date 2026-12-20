export type ModelMode = "cloud" | "desktop";

export type ModelFilter = "all" | "built-in" | "custom";

export type ModelOption = {
  id: string;
  name: string;
  description: string;
  kind: Exclude<ModelFilter, "all"> | "cloud";
  thumbnailSrc?: string;
};

export type PreviewPaths = {
  thumbnail: string;
  before: string;
  after: string;
};

export type ModelSelectionPanelProps = {
  selectedModelId: string;
  visibleModels: ModelOption[];
  onModelSelect: (modelId: string) => void;
};

export type ModelDetailsPanelProps = {
  mode: ModelMode;
  modelName: string;
  modelDescription: string;
  previewPaths: PreviewPaths | null;
  hasPreview: boolean;
  isBeforePreviewUnavailable: boolean;
  isAfterPreviewUnavailable: boolean;
  onPreviewUnavailable: (path: string) => void;
  onZoom: () => void;
};

export type ModelPreviewDialogProps = {
  modelName: string;
  previewPaths: PreviewPaths | null;
  isBeforePreviewUnavailable: boolean;
  isAfterPreviewUnavailable: boolean;
  onPreviewUnavailable: (path: string) => void;
  onClose: () => void;
};

export type ModelImageComparisonProps = {
  beforeSrc: string;
  afterSrc: string;
  beforeAlt: string;
  afterAlt: string;
  beforeLabel: string;
  afterLabel: string;
  isBeforeUnavailable: boolean;
  isAfterUnavailable: boolean;
  className?: string;
  onPreviewUnavailable: (path: string) => void;
};
