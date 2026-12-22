import { sanitizePath } from "@common/sanitize-path";

export const imageUrl = (path: string) => `file:///${sanitizePath(path)}`;

export type ImageSize = { width: number; height: number };

export const loadImageSize = (src: string) =>
  new Promise<ImageSize>((resolve, reject) => {
    const image = new Image();
    image.onload = () =>
      resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = reject;
    image.src = src;
  });
