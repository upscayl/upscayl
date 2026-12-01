import { clipboard, nativeImage, shell } from "electron";
import fs from "fs";
import logit from "../utils/logit";
import path from "path";
import {
  isPastedClipboardImage,
  getClipboardImagesDir,
  getTempClipboardDir,
  pastedImages,
  uniquePath,
} from "./paste-image";
import { execFile } from "child_process";
import { ELECTRON_COMMANDS } from "../../common/electron-commands";

/**
 * Copies the image at the given path to the system clipboard as image data,
 * so it can be pasted into any app. Returns an error message, or null on success.
 */
export const writeImageToClipboard = async (
  imagePath: string,
): Promise<string | null> => {
  try {
    let filePath = imagePath;
    if (filePath && !fs.existsSync(filePath)) {
      try {
        filePath = path.normalize(decodeURIComponent(imagePath));
      } catch {
        /* keep raw path */
      }
    }
    if (!filePath || !fs.existsSync(filePath)) {
      return "Upscayled image not found on disk.";
    }

    let image = nativeImage.createFromPath(filePath);

    // nativeImage can't decode some formats (e.g. WEBP on some platforms).
    // Fall back to letting Chromium decode it via a data URL.
    if (image.isEmpty()) {
      const ext = filePath.split(".").pop()?.toLowerCase();
      const mime =
        ext === "jpg" || ext === "jpeg" || ext === "jfif"
          ? "image/jpeg"
          : ext === "webp"
            ? "image/webp"
            : "image/png";
      const data = await fs.promises.readFile(filePath);
      image = nativeImage.createFromDataURL(
        `data:${mime};base64,${data.toString("base64")}`,
      );
    }

    if (image.isEmpty()) {
      return "This image format can't be copied to the clipboard.";
    }

    clipboard.writeImage(image);
    logit("📋 Copied upscayled image to clipboard: ", filePath);
    return null;
  } catch (error: any) {
    logit("🚫 Copy to clipboard failed: ", error.message);
    return error.message;
  }
};

const copyImage = async (
  _event: Electron.IpcMainInvokeEvent,
  imagePath: string,
): Promise<string | null> => writeImageToClipboard(imagePath);

const CLOP_CLI_PATHS = [
  "/Applications/Clop.app/Contents/SharedSupport/ClopCLI",
  "/opt/homebrew/bin/clop",
  "/usr/local/bin/clop",
];

const findClopCli = () => CLOP_CLI_PATHS.find((p) => fs.existsSync(p));

/** Optimise a file in place with Clop (macOS). Resolves to an error or null. */
const optimiseWithClop = (filePath: string): Promise<string | null> =>
  new Promise((resolve) => {
    const cli = findClopCli();
    if (!cli) return resolve("Clop not found");
    execFile(
      cli,
      ["optimise", filePath],
      { timeout: 180_000 },
      (error, stdout, stderr) => {
        if (error) {
          logit("🚫 Clop failed: ", stderr || error.message);
          return resolve(stderr?.trim() || error.message);
        }
        logit("🗜 Clop optimised: ", filePath, stdout);
        resolve(null);
      },
    );
  });

const moveFile = async (src: string, dest: string) => {
  try {
    await fs.promises.rename(src, dest);
  } catch (error: any) {
    if (error.code !== "EXDEV") throw error;
    await fs.promises.copyFile(src, dest);
    await fs.promises.unlink(src);
  }
};

/**
 * Optimise a working copy of the file with Clop, so the full-resolution
 * upscayl stays untouched. Returns the path of the file to save.
 */
const optimiseCopyWithClop = async (
  src: string,
): Promise<{ path: string; workDir: string | null; error: string | null }> => {
  if (process.platform !== "darwin" || !findClopCli()) {
    return { path: src, workDir: null, error: "Clop isn't installed" };
  }
  const workDir = path.join(getTempClipboardDir(), `clop-${Date.now()}`);
  await fs.promises.mkdir(workDir, { recursive: true });
  const name = path.basename(src);
  const work = path.join(workDir, name);
  await fs.promises.copyFile(src, work);

  const error = await optimiseWithClop(work);
  if (error) return { path: src, workDir, error };

  // Clop optimises in place, or writes a new file (e.g. if it converts the
  // format); prefer a new file if one appeared.
  const files = await fs.promises.readdir(workDir);
  const other = files.find((f) => f !== name && !f.startsWith("."));
  const result = other ? path.join(workDir, other) : work;
  return { path: fs.existsSync(result) ? result : src, workDir, error: null };
};

/**
 * After an upscayl of a pasted image finishes:
 *  1. copy the full-resolution result to the clipboard
 *  2. if "save" is on: optimise a copy with Clop and save only that one to
 *     the Screenshots folder, replacing the same image if it was already
 *     there (or the result of an earlier upscayl of this paste).
 */
export const finalizePastedUpscayl = async (
  mainWindow: Electron.BrowserWindow,
  inputPath: string,
  outputPath: string,
) => {
  if (!isPastedClipboardImage(inputPath)) return;

  const copyError = await writeImageToClipboard(outputPath);
  mainWindow.webContents.send(
    ELECTRON_COMMANDS.AUTO_COPIED_TO_CLIPBOARD,
    copyError,
  );

  const meta = pastedImages.get(inputPath);
  if (!meta?.save || !fs.existsSync(outputPath)) return;

  let workDir: string | null = null;
  try {
    const optimised = await optimiseCopyWithClop(outputPath);
    workDir = optimised.workDir;
    const ext = path.extname(optimised.path);
    const dir = getClipboardImagesDir();
    await fs.promises.mkdir(dir, { recursive: true });

    let replaced: string | null = null;
    // Replace what this paste saved last time (e.g. re-upscayled at 4x)
    if (meta.savedResult && fs.existsSync(meta.savedResult)) {
      await shell.trashItem(meta.savedResult);
      replaced = meta.savedResult;
    }
    // Replace the same image if it was already in Screenshots
    if (meta.original && fs.existsSync(meta.original)) {
      await shell.trashItem(meta.original);
      replaced = meta.original;
      meta.original = null;
    }

    // The screenshot tool's own copy of this image: keep only our result
    for (const duplicate of meta.duplicates.splice(0)) {
      if (fs.existsSync(duplicate)) {
        logit("🗑 Moving screenshot duplicate to Trash: ", duplicate);
        await shell.trashItem(duplicate).catch(() => {});
      }
    }

    const name = meta.keepName ?? path.parse(outputPath).name;
    const target = uniquePath(dir, name, ext);
    await moveFile(optimised.path, target);
    meta.savedResult = target;
    logit("💾 Saved pasted upscayl to: ", target);

    mainWindow.webContents.send(ELECTRON_COMMANDS.PASTED_RESULT_SAVED, {
      path: target,
      replaced,
      clopError: optimised.error,
    });
  } catch (error: any) {
    logit("🚫 Saving pasted upscayl failed: ", error.message);
    mainWindow.webContents.send(ELECTRON_COMMANDS.PASTED_RESULT_SAVED, {
      path: null,
      replaced: null,
      clopError: null,
      error: error.message,
    });
  } finally {
    if (workDir) fs.promises.rm(workDir, { recursive: true, force: true });
  }
};

export default copyImage;
