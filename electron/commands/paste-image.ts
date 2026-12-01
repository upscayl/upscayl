import { getMainWindow } from "../main-window";
import logit from "../utils/logit";
import fs from "fs";
import path from "path";
import { app, nativeImage, shell } from "electron";
import { ELECTRON_COMMANDS } from "../../common/electron-commands";
import { ImageFormat } from "../types/types";
import { imageFormats } from "../../common/image-formats";

interface IClipboardFileParameters {
  name: string;
  extension: ImageFormat;
  size: number;
  type: string;
  encodedBuffer: string;
  saveToDisk?: boolean;
  /** Path on disk when a file (not raw image data) was copied, e.g. from Finder */
  sourcePath?: string;
}

export interface IPastedImageResult {
  imagePath: string;
  outputDir: string;
  saved: boolean;
  /** Existing file in the Screenshots folder that the result will replace */
  replaces: string | null;
}

/**
 * State for each pasted image (keyed by its temp path), used once the
 * upscayl finishes to decide what gets saved where.
 */
export interface IPastedImageMeta {
  save: boolean;
  /** Same image already in the Screenshots folder -> replaced by the result */
  original: string | null;
  /** Name (without extension) to keep when replacing the original */
  keepName: string | null;
  /** Result saved by an earlier upscayl of this paste -> replaced on re-run */
  savedResult: string | null;
  /** The screenshot tool's own copy of this image -> moved to Trash */
  duplicates: string[];
  /** Pixel size of the pasted image */
  size: { width: number; height: number };
}
export const pastedImages = new Map<string, IPastedImageMeta>();

/** Name prefix for pasted images, mirroring macOS "Screenshot <date>" names. */
const PASTED_PREFIX = "Upscale ";

/** Where finished, Clop-optimised results are saved: ~/Documents/Images/Screenshots */
export const getClipboardImagesDir = (): string => {
  let base: string;
  try {
    base = app.getPath("documents");
  } catch {
    base = app.getPath("userData");
  }
  return path.join(base, "Images", "Screenshots");
};

/** Working folder for pasted images and their (unoptimised) upscayled output. */
export const getTempClipboardDir = (): string =>
  path.join(app.getPath("temp"), "upscayl-clipboard");

export const isInside = (dir: string, filePath: string): boolean => {
  const rel = path.relative(dir, path.resolve(filePath));
  return !!rel && !rel.startsWith("..") && !path.isAbsolute(rel);
};

/** True if the given path is inside the temp clipboard folder. */
export const isTempClipboardPath = (filePath: string): boolean =>
  isInside(getTempClipboardDir(), filePath);

/** True if the image was pasted from the clipboard. */
export const isPastedClipboardImage = (filePath: string): boolean =>
  isTempClipboardPath(filePath) &&
  path.basename(filePath).startsWith(PASTED_PREFIX);

/**
 * Short output name for pasted images: puts the upscale type at the start,
 * e.g. "Upscale 2026-12-01-13-53" -> "Upscale 2x 2026-12-01-13-53".
 */
export const getPastedOutputBaseName = (
  inputFileName: string,
  typeLabel: string,
): string =>
  `${PASTED_PREFIX}${typeLabel} ${inputFileName.slice(PASTED_PREFIX.length)}`;

/** First free "<dir>/<name><ext>", adding -1, -2… if taken. */
export const uniquePath = (dir: string, name: string, ext: string) => {
  let candidate = path.join(dir, `${name}${ext}`);
  let i = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${name}-${i++}${ext}`);
  }
  return candidate;
};

const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".jfif", ".webp"];

/** How recent a "Screenshot …" file must be to count as the pasted one */
const RECENT_SCREENSHOT_MS = 2 * 60 * 1000;
/** How long to wait for the screenshot tool to save its own file */
const LATE_SCREENSHOT_WATCH_MS = 2 * 60 * 1000;

const isScreenshotFile = (name: string) =>
  /^screenshot/i.test(name) &&
  IMAGE_EXTENSIONS.includes(path.extname(name).toLowerCase());

const hasSize = (
  filePath: string,
  size: { width: number; height: number },
): boolean => {
  const image = nativeImage.createFromPath(filePath);
  if (image.isEmpty()) return false;
  const s = image.getSize();
  return s.width === size.width && s.height === size.height;
};

/**
 * Recent "Screenshot …" files in the Screenshots folder with the same pixel
 * size as the pasted image: the screenshot tool's own saved copy of it.
 */
const findRecentScreenshotCopies = async (
  size: { width: number; height: number },
  exclude: string | null,
): Promise<string[]> => {
  const dir = getClipboardImagesDir();
  const found: string[] = [];
  try {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !isScreenshotFile(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (full === exclude) continue;
      const stat = await fs.promises.stat(full);
      const created = stat.birthtimeMs || stat.mtimeMs;
      if (Date.now() - created > RECENT_SCREENSHOT_MS) continue;
      if (hasSize(full, size)) found.push(full);
    }
  } catch {
    /* folder missing: nothing to clean up */
  }
  return found;
};

/**
 * Screenshot tools often save their file a few seconds after the image hits
 * the clipboard (e.g. once the floating thumbnail goes away). Watch for that
 * file for a while and treat it as a duplicate of this paste.
 */
const watchForLateScreenshot = (key: string) => {
  const dir = getClipboardImagesDir();
  if (!fs.existsSync(dir)) return;
  let watcher: fs.FSWatcher | null = null;
  try {
    watcher = fs.watch(dir, (_event, name) => {
      if (!name || !isScreenshotFile(name.toString())) return;
      const full = path.join(dir, name.toString());
      // Give the tool a moment to finish writing the file
      setTimeout(async () => {
        const meta = pastedImages.get(key);
        if (!meta || !fs.existsSync(full)) return;
        if (full === meta.savedResult || full === meta.original) return;
        if (meta.duplicates.includes(full)) return;
        if (!hasSize(full, meta.size)) return;
        if (meta.savedResult) {
          // Result already saved: remove the late duplicate right away
          logit("🗑 Moving late screenshot duplicate to Trash: ", full);
          await shell.trashItem(full).catch(() => {});
        } else {
          meta.duplicates.push(full);
        }
      }, 1000);
    });
  } catch {
    return;
  }
  setTimeout(() => watcher?.close(), LATE_SCREENSHOT_WATCH_MS);
};

/**
 * Is this exact image already in the Screenshots folder? Checks the copied
 * file's own path first, then compares content of same-size files.
 */
const findExistingInScreenshots = async (
  buffer: Buffer,
  sourcePath?: string,
): Promise<string | null> => {
  const dir = getClipboardImagesDir();
  if (sourcePath && isInside(dir, sourcePath) && fs.existsSync(sourcePath)) {
    return sourcePath;
  }
  try {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      if (!IMAGE_EXTENSIONS.includes(path.extname(entry.name).toLowerCase()))
        continue;
      const full = path.join(dir, entry.name);
      const stat = await fs.promises.stat(full);
      if (stat.size !== buffer.length) continue;
      const data = await fs.promises.readFile(full);
      if (data.equals(buffer)) return full;
    }
  } catch {
    /* folder missing or unreadable: nothing to replace */
  }
  return null;
};

const isImageFormatValid = (format: string): format is ImageFormat => {
  return (imageFormats as readonly string[]).includes(format);
};

const pad = (n: number) => String(n).padStart(2, "0");

const timestamp = () => {
  const d = new Date();
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-` +
    `${pad(d.getHours())}-${pad(d.getMinutes())}`
  );
};

const saveClipboardImage = async (
  inputFileParams: IClipboardFileParameters,
): Promise<IPastedImageResult> => {
  const save = inputFileParams.saveToDisk !== false;
  // The pasted image always goes to the temp folder: nothing is written to
  // Screenshots until upscayling (and Clop) are done.
  const outputDir = getTempClipboardDir();
  await fs.promises.mkdir(outputDir, { recursive: true });

  const buffer = Buffer.from(inputFileParams.encodedBuffer, "base64");
  const filePath = uniquePath(
    outputDir,
    `${PASTED_PREFIX}${timestamp()}`,
    `.${inputFileParams.extension}`,
  );
  await fs.promises.writeFile(filePath, buffer);

  const original = save
    ? await findExistingInScreenshots(buffer, inputFileParams.sourcePath)
    : null;
  const size = nativeImage.createFromBuffer(buffer).getSize();
  const duplicates = save ? await findRecentScreenshotCopies(size, original) : [];
  pastedImages.set(filePath, {
    save,
    original,
    keepName: original ? path.parse(original).name : null,
    savedResult: null,
    duplicates,
    size,
  });
  if (save) watchForLateScreenshot(filePath);

  return { imagePath: filePath, outputDir, saved: save, replaces: original };
};

const pasteImage = async (
  event: Electron.IpcMainEvent,
  file: IClipboardFileParameters,
) => {
  const mainWindow = getMainWindow();
  if (!mainWindow) return;
  if (!file || !file.encodedBuffer) return;
  if (isImageFormatValid(file.extension)) {
    try {
      const result = await saveClipboardImage(file);
      logit("📋 Pasted image staged at: ", result.imagePath);
      if (result.replaces) logit("♻️ Will replace: ", result.replaces);
      mainWindow.webContents.send(
        ELECTRON_COMMANDS.PASTE_IMAGE_SAVE_SUCCESS,
        result,
      );
    } catch (error: any) {
      logit(error.message);
      mainWindow.webContents.send(
        ELECTRON_COMMANDS.PASTE_IMAGE_SAVE_ERROR,
        error.message,
      );
    }
  } else {
    mainWindow.webContents.send(
      ELECTRON_COMMANDS.PASTE_IMAGE_SAVE_ERROR,
      "Unsupported Image Format",
    );
  }
};

export default pasteImage;
