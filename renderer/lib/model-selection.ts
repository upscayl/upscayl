import type { PreviewPaths } from "@/types/model-selection";

export const getModelPreviewPaths = (modelId: string): PreviewPaths => {
  const basePath = `public:///model-comparison/${modelId}`;

  return {
    before: `${basePath}/before.webp`,
    after: `${basePath}/after.webp`,
  };
};
