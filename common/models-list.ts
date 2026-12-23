export const MODELS = {
  "upscayl-standard-4x": {
    id: "upscayl-standard-4x",
    name: "Upscayl Standard",
    description: "Suitable for most images.",
  },
  "upscayl-lite-4x": {
    id: "upscayl-lite-4x",
    name: "Upscayl Lite",
    description:
      "Suitable for most images. High-speed upscaling with minimal quality loss.",
  },
  "high-fidelity-4x": {
    id: "high-fidelity-4x",
    name: "High Fidelity",
    description:
      "For all kinds of images with a focus on realistic details and smooth textures.",
  },
  "remacri-4x": {
    id: "remacri-4x",
    name: "Remacri (Non-Commercial)",
    description:
      "For natural images. Added sharpness and detail. No commercial use.",
  },
  "ultramix-balanced-4x": {
    id: "ultramix-balanced-4x",
    name: "Ultramix (Non-Commercial)",
    description: "For natural images with a balance of sharpness and detail.",
  },
  "ultrasharp-4x": {
    id: "ultrasharp-4x",
    name: "Ultrasharp (Non-Commercial)",
    description: "For natural images with a focus on sharpness.",
  },
  "digital-art-4x": {
    id: "digital-art-4x",
    name: "Digital Art",
    description: "For digital art and illustrations.",
  },
  "upscayl-imagine-4x": {
    id: "upscayl-imagine-4x",
    name: "Upscayl Imagine",
    description:
      "Latest model with advanced detail restoration but may be slower than other models and requires stronger hardware.",
  },
};

export const SD_CPP_MODEL_IDS: string[] = ["upscayl-imagine-4x"];

export type ModelId = keyof typeof MODELS;

export const CLOUD_MODELS = [
  {
    ...MODELS["upscayl-standard-4x"],
    description: "Standard AI model, works well for most images.",
  },
  {
    ...MODELS["upscayl-lite-4x"],
    description:
      "High speed upscaling with minimal quality loss, works well for most images.",
  },
  MODELS["digital-art-4x"],
  {
    id: "digital-art-plus-4x",
    name: "Real Resolution",
    description:
      "For all types of images, enhances details while giving the image more natural, soft look.",
  },
  {
    id: "quick-clear-4x",
    name: "Quick Clear",
    description:
      "High speed upscaling with minimal quality loss. For all types of images.",
  },
  {
    id: "crystal-plus-4x",
    name: "Crystal Plus",
    description: "For cleaner natural images. Removes artifacts and noise.",
  },
  {
    id: "clear-boost-4x",
    name: "Clear Boost",
    description:
      "For compressed images, enhances details and reduces artifacts.",
  },
  {
    id: "natural-max-4x",
    name: "Natural Max",
    description: "For compressed, low-resolution images and textures.",
  },
  {
    id: "natural-plus-4x",
    name: "Natural Plus",
    description:
      "For compressed, low-resolution images and textures with a softer look.",
  },
  {
    id: "nature-boost-4x",
    name: "Nature Boost",
    description: "For nature images.",
  },
  {
    id: "pure-boost-4x",
    name: "Pure Boost",
    description: "Standard upscaling for generic photos.",
  },
  {
    id: "texture-boost-4x",
    name: "Texture Boost",
    description: "For textures and patterns. Enhances details and sharpness.",
  },
];
