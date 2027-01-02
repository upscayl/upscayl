export type ModelMode = "cloud" | "desktop";

export type ModelFilter = "all" | "local" | "cloud" | "custom";

export type ModelOption = {
  id: string;
  name: string;
  description: string;
  kind: "built-in" | "cloud" | "custom";
  thumbnailSrc?: string;
  cloudId?: string;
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

export type ExampleButtonsProps = {
  example: number;
  onExampleChange: (example: number) => void;
};

export type ModelDetailsPanelProps = ExampleButtonsProps & {
  showExamples: boolean;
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

export type ModelPreviewDialogProps = ExampleButtonsProps & {
  showExamples: boolean;
  models: ModelOption[];
  modelId: string;
  onModelChange: (modelId: string) => void;
  modelName: string;
  previewPaths: PreviewPaths | null;
  isBeforePreviewUnavailable: boolean;
  isAfterPreviewUnavailable: boolean;
  onPreviewUnavailable: (path: string) => void;
  onClose: () => void;
};

export type CloudAdvertDialogProps = {
  open: boolean;
  loggedIn: boolean;
  onOpenChange: (open: boolean) => void;
};

export type RunPlaceDialogProps = {
  open: boolean;
  modelName: string;
  onPick: (place: "local" | "cloud") => void;
  onOpenChange: (open: boolean) => void;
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
