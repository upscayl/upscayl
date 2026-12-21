import { app, dialog } from "electron";
import { lstat, mkdir, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { randomUUID } from "node:crypto";
import {
  basename,
  extname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { ELECTRON_COMMANDS } from "../../common/electron-commands";
import {
  RemoveBackgroundDone,
  RemoveBackgroundError,
  ExportRemoveBackgroundPayload,
  PrepareRemoveBackgroundHandoffPayload,
  RemoveBackgroundPayload,
  SaveRemoveBackgroundPayload,
} from "../../common/types/types";
import { getMainWindow } from "../main-window";
import {
  withoutBgBinaryPath,
  withoutBgModelPath,
} from "../utils/get-resource-paths";
import { removeBackground } from "../utils/remove-background";
import logit from "../utils/logit";
import { saveHistoryEntry } from "../utils/history";
import { historyHandoffPaths } from "../../database/history";
import {
  cleanUpHandoffs,
  replacePng,
  saveCutout,
  writeNewTarget,
} from "../utils/cutout-files";

const MAX_EXPORT_BYTES = 512 * 1024 * 1024;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

let activeJob: ReturnType<typeof removeBackground> | null = null;
let activeOutputPath = "";
let activeRun: Promise<void> | null = null;
let latestRequest = 0;

const getRemoveBackgroundDir = () => {
  const xdgDataHome = process.env.XDG_DATA_HOME;
  const base =
    process.platform === "linux"
      ? join(
          xdgDataHome && isAbsolute(xdgDataHome)
            ? xdgDataHome
            : join(homedir(), ".local", "share"),
          "upscayl",
        )
      : app.getPath("userData");
  return resolve(base, "remove-background");
};

const isRemoveBackgroundOutput = (filePath: string) => {
  const rel = relative(getRemoveBackgroundDir(), resolve(filePath));
  return (
    rel.length > 0 &&
    !rel.startsWith("..") &&
    !isAbsolute(rel) &&
    !rel.includes(sep)
  );
};

const send = (command: string, payload: unknown) => {
  getMainWindow()?.webContents.send(command, payload);
};

const sendError = (message: string, runId?: number) => {
  const payload: RemoveBackgroundError = { message, runId };
  send(ELECTRON_COMMANDS.REMOVE_BACKGROUND_ERROR, payload);
};

const isSupportedImagePath = (value: string) =>
  [".png", ".jpg", ".jpeg", ".jfif", ".webp"].includes(
    extname(value).toLowerCase(),
  );

const removeBackgroundCommand = async (
  _event: Electron.IpcMainEvent,
  payload: RemoveBackgroundPayload,
) => {
  const runId =
    payload && typeof payload.runId === "number" ? payload.runId : undefined;
  const request = ++latestRequest;
  const superseded = () => request !== latestRequest;

  if (activeJob) {
    cancelActiveJob();
    await activeRun;
    if (superseded()) return;
  }
  if (activeJob) {
    sendError("Another background removal is already in progress.", runId);
    return;
  }

  if (!payload || typeof payload.inputPath !== "string") {
    sendError("Choose an image before removing its background.", runId);
    return;
  }

  const inputPath = resolve(payload.inputPath);
  if (!isSupportedImagePath(inputPath)) {
    sendError(
      "This image format is not supported. Choose a PNG, JPG, JPEG, JFIF, or WEBP image.",
      runId,
    );
    return;
  }

  try {
    const inputStats = await stat(inputPath);
    if (!inputStats.isFile()) {
      sendError("The selected image is not a file.", runId);
      return;
    }
  } catch {
    sendError(
      "The selected image could not be read. Check that it still exists and try again.",
      runId,
    );
    return;
  }

  try {
    const binaryStats = await stat(withoutBgBinaryPath);
    const modelStats = await stat(withoutBgModelPath);
    if (!binaryStats.isFile() || !modelStats.isFile()) {
      throw new Error("WithoutBG resources are incomplete");
    }
  } catch {
    sendError(
      "The local background-removal engine is not installed yet. Build or stage the WithoutBG MNN binary and model, then restart Upscayl.",
      runId,
    );
    return;
  }

  if (superseded()) return;

  const outputDir = getRemoveBackgroundDir();
  try {
    await mkdir(outputDir, { recursive: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logit("❌ Remove Background: cannot create output folder: ", message);
    sendError(`Could not create the output folder: ${outputDir}`, runId);
    return;
  }
  if (superseded()) return;
  const outputPath = join(
    outputDir,
    `upscayl-without-background-${randomUUID()}.png`,
  );

  try {
    const job = removeBackground(
      { inputPath, outputPath },
      {
        binaryPath: withoutBgBinaryPath,
        modelPath: withoutBgModelPath,
        onProgress: (stage) => {
          send(ELECTRON_COMMANDS.REMOVE_BACKGROUND_PROGRESS, { stage, runId });
        },
      },
    );

    activeJob = job;
    activeOutputPath = outputPath;
    logit("🪄 Remove Background: ", {
      inputPath,
      outputPath,
      binaryPath: withoutBgBinaryPath,
      modelPath: withoutBgModelPath,
    });

    activeRun = job.promise
      .then((result) => {
        const payload: RemoveBackgroundDone = { ...result, inputPath, runId };
        send(ELECTRON_COMMANDS.REMOVE_BACKGROUND_DONE, payload);
        void saveHistoryEntry({
          kind: "remove-background",
          inputPath: inputPath,
          outputPath: result.outputPath,
          width: result.width,
          height: result.height,
        });
      })
      .catch((error: unknown) => {
        if (
          error instanceof Error &&
          error.message === "Background removal was cancelled"
        ) {
          sendError("Background removal was cancelled.", runId);
          return;
        }
        const message = error instanceof Error ? error.message : String(error);
        logit("❌ Remove Background Error: ", message);
        sendError(message, runId);
        void rm(outputPath, { force: true });
      })
      .finally(() => {
        if (activeJob === job) {
          activeJob = null;
          activeOutputPath = "";
          activeRun = null;
        }
      });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    sendError(message, runId);
    await rm(outputPath, { force: true });
  }
};

const cancelActiveJob = () => {
  if (!activeJob) return;
  activeJob.cancel();
  if (activeOutputPath) void rm(activeOutputPath, { force: true });
};

export const stopRemoveBackground = () => {
  latestRequest++;
  cancelActiveJob();
};

const validateCutoutPayload = async (
  payload: { sourcePath?: unknown; data?: unknown } | undefined,
) => {
  if (!payload || typeof payload.sourcePath !== "string") {
    throw new Error("There is no background-removed image to save.");
  }

  const data = payload.data;
  if (data !== undefined) {
    if (!(data instanceof Uint8Array)) {
      throw new Error("Invalid image data.");
    }
    if (data.byteLength > MAX_EXPORT_BYTES) {
      throw new Error("The rendered image is too large to save.");
    }
    if (
      data.byteLength < PNG_SIGNATURE.length ||
      !PNG_SIGNATURE.every((byte, index) => data[index] === byte)
    ) {
      throw new Error("Invalid image data.");
    }
  }

  const sourcePath = resolve(payload.sourcePath);
  if (
    !isRemoveBackgroundOutput(sourcePath) ||
    !(await stat(sourcePath).then(
      (s) => s.isFile(),
      () => false,
    ))
  ) {
    throw new Error(
      "This generated image is no longer available. Process the image again.",
    );
  }
  return { sourcePath, data: data as Uint8Array | undefined };
};

export const saveRemoveBackground = async (
  _event: Electron.IpcMainInvokeEvent,
  payload: SaveRemoveBackgroundPayload,
) => {
  const { sourcePath, data } = await validateCutoutPayload(payload);

  if (
    typeof payload.outputDir !== "string" ||
    payload.outputDir.length === 0 ||
    payload.outputDir.includes("\0") ||
    !isAbsolute(payload.outputDir)
  ) {
    throw new Error("Choose an output folder first.");
  }
  const outputDir = resolve(payload.outputDir);
  if (
    !(await stat(outputDir).then(
      (s) => s.isDirectory(),
      () => false,
    ))
  ) {
    throw new Error("The output folder does not exist. Choose another one.");
  }

  const fileName = payload.fileName;
  if (
    typeof fileName !== "string" ||
    fileName.length === 0 ||
    fileName.length > 255 ||
    fileName.includes("/") ||
    fileName.includes("\\") ||
    fileName.includes("\0") ||
    fileName === "." ||
    fileName === ".." ||
    basename(fileName) !== fileName ||
    extname(fileName).toLowerCase() !== ".png"
  ) {
    throw new Error("Invalid file name.");
  }

  if (join(outputDir, fileName) === sourcePath) {
    throw new Error("Invalid file name.");
  }

  const targetPath = await saveCutout(outputDir, fileName, sourcePath, data);
  logit("💾 Remove Background saved: ", targetPath);
  return targetPath;
};

const handoffDir = () => join(app.getPath("userData"), "cutout-handoffs");

export const cleanUpCutoutHandoffs = () =>
  cleanUpHandoffs(handoffDir(), historyHandoffPaths);

export const prepareRemoveBackgroundHandoff = async (
  _event: Electron.IpcMainInvokeEvent,
  payload: PrepareRemoveBackgroundHandoffPayload,
) => {
  const { data } = await validateCutoutPayload(payload);
  if (!data) throw new Error("Invalid image data.");
  const dir = handoffDir();
  await mkdir(dir, { recursive: true });
  const targetPath = join(dir, `handoff-${process.pid}-${randomUUID()}.png`);
  await writeFile(targetPath, data, { flag: "wx" });
  logit("🔁 Remove Background handoff rendered: ", targetPath);
  return targetPath;
};

export const exportRemoveBackground = async (
  _event: Electron.IpcMainInvokeEvent,
  payload: ExportRemoveBackgroundPayload,
) => {
  const { sourcePath, data } = await validateCutoutPayload(payload);

  const requested =
    typeof payload.fileName === "string" ? basename(payload.fileName) : "";
  const defaultName =
    requested && extname(requested).toLowerCase() === ".png"
      ? requested
      : "image-no-background.png";

  const mainWindow = getMainWindow();
  const options: Electron.SaveDialogOptions = {
    title: "Export PNG",
    defaultPath: join(app.getPath("downloads"), defaultName),
    filters: [{ name: "PNG Image", extensions: ["png"] }],
    properties: ["showOverwriteConfirmation", "createDirectory"],
  };
  const { canceled, filePath } = mainWindow
    ? await dialog.showSaveDialog(mainWindow, options)
    : await dialog.showSaveDialog(options);
  if (canceled || !filePath) return null;

  const confirmed = extname(filePath).toLowerCase() === ".png";
  const targetPath = resolve(confirmed ? filePath : `${filePath}.png`);
  if (targetPath === sourcePath) {
    throw new Error("Choose a different file to export to.");
  }

  const existing = await lstat(targetPath).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (existing) {
    const { dev, ino } = existing;
    if (
      !confirmed ||
      !existing.isFile() ||
      !(await replacePng({ path: targetPath, dev, ino }, sourcePath, data))
    ) {
      throw new Error(
        `A file named ${basename(targetPath)} already exists. Export again and choose another name.`,
      );
    }
  } else {
    await writeNewTarget(targetPath, sourcePath, data);
  }
  logit("📤 Remove Background exported: ", targetPath);
  return targetPath;
};

export default removeBackgroundCommand;
