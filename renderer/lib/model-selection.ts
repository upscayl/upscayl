import { getModelId, MODELS } from "@common/models-list";
import type { PreviewPaths } from "@/types/model-selection";

export const EXAMPLES = [1, 2, 3, 4, 5];

// Only the models that run on this computer have the five example pictures. Cloud-only models have one before.webp and one after.webp.
export const hasExamples = (modelId: string) => getModelId(modelId) in MODELS;

export const getModelPreviewPaths = (
  modelId: string,
  example = 1,
): PreviewPaths => {
  const basePath = `public:///model-comparison/${getModelId(modelId)}`;

  return {
    thumbnail: `${basePath}/thumbnail.webp`,
    before: hasExamples(modelId)
      ? `public:///model-comparison/examples/${example}.webp`
      : `${basePath}/before.webp`,
    after: hasExamples(modelId)
      ? `${basePath}/${example}.webp`
      : `${basePath}/after.webp`,
  };
};
