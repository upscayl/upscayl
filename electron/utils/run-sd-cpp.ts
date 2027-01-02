import { nativeImage, type BrowserWindow } from "electron";
import fs from "fs";
import path from "path";
import { setTimeout as sleep } from "timers/promises";
import { ELECTRON_COMMANDS } from "../../common/electron-commands";
import type { ImageFormat, SdServer } from "../types/types";
import { setStopped, stopped } from "./config-variables";
import finishUpscale from "./finish-upscale";
import logit from "./logit";
import { buildJobScript, ensureInstalled } from "./sd-cpp";
import {
  getSdWorkRoot,
  startSdServer,
  stopSdServer,
  stopSdServerAfter,
} from "./sd-server";

// The engine upscales the picture one square piece (a "tile") at a time. The progress percent is finished tiles divided by total tiles, so we need the total before it starts. The engine's script, upscale.dgl, decides how the picture is cut. The math below is a copy of its "side", "stride", "cols" and "rows". If a newer engine version cuts tiles differently, update this or the percent is wrong.
const countTiles = (imagePath: string, factor: number) => {
  const { width, height } = nativeImage.createFromPath(imagePath).getSize();
  const side = Math.floor(1024 / factor);
  const stride = Math.floor((3 * side) / 4);
  const along = (length: number) =>
    Math.max(1, Math.ceil((length - side) / stride) + 1);
  return along(width) * along(height);
};

const runSdCppUpscale = async (job: {
  mainWindow: BrowserWindow;
  imagePath: string;
  outFile: string;
  scale: string;
  model: string;
  saveImageAs: ImageFormat;
  compression: string;
  keepMetadata: boolean;
  keepModelMinutes: number;
  creativity: number;
}) => {
  const { mainWindow } = job;
  const showPercent = (percent: string) =>
    mainWindow.webContents.send(ELECTRON_COMMANDS.UPSCAYL_PROGRESS, percent);
  const showError = (message: string) => {
    mainWindow.setProgressBar(-1);
    mainWindow.webContents.send(ELECTRON_COMMANDS.UPSCAYL_ERROR, message);
  };

  setStopped(false);
  try {
    await ensureInstalled(showPercent);
  } catch (error) {
    if (!stopped) showError(error instanceof Error ? error.message : "Failed");
    return;
  }
  if (stopped) return;

  const factor = Number(job.scale) > 2 ? 4 : 2;
  const workDir = fs.mkdtempSync(path.join(getSdWorkRoot(), "job-"));
  const input = path.join(workDir, `input${path.extname(job.imagePath)}`);
  fs.copyFileSync(job.imagePath, input);
  const source = buildJobScript({
    input,
    outputPattern: path.join(workDir, `out_%05d.${job.saveImageAs}`),
    factor,
    creativity: job.creativity,
    quality: Math.max(1, 100 - Number(job.compression)),
  });

  const totalTiles = countTiles(job.imagePath, factor);
  let doneTiles = 0;
  let lastLog = "";
  let loadLog = "";
  let server: SdServer | undefined;
  const readLog = (data: Buffer) => {
    lastLog = data.toString();
    // The engine loads the model during the first upscale. The .gguf file is the big one, so warming up ends when it has loaded.
    if (server && !server.warm) {
      loadLog += lastLog;
      if (
        /tensors from [^\n]*\.gguf[\s\S]*loading tensors completed/.test(
          loadLog,
        )
      ) {
        server.warm = true;
        showPercent("0.00%");
      }
    }
    const finished = lastLog.match(/vae_decode completed/g)?.length;
    if (!finished) return;
    doneTiles += finished;
    const percent = Math.min(99, (doneTiles / totalTiles) * 100);
    mainWindow.setProgressBar(percent / 100);
    showPercent(`${percent.toFixed(2)}%`);
  };

  try {
    showPercent("warming");
    server = await startSdServer();
    if (server.warm) showPercent("0.00%");
    server.process.stdout.on("data", readLog);
    server.process.stderr.on("data", readLog);
    try {
      let status = await server.request("/dgl/jobs", { source });
      const { id } = status;
      while (["queued", "generating"].includes(status.status)) {
        await sleep(500);
        status = await server.request(`/jobs/${id}`);
      }
      if (status.status !== "completed") {
        throw new Error(status.error?.message);
      }
    } finally {
      server.process.stdout.off("data", readLog);
      server.process.stderr.off("data", readLog);
    }

    const result = fs.readdirSync(workDir).find((file) => /^out_/.test(file))!;
    fs.copyFileSync(path.join(workDir, result), job.outFile);
    stopSdServerAfter(job.keepModelMinutes);
    await finishUpscale(mainWindow, job);
  } catch (error) {
    // A failed server may be in a bad state, for example out of memory, so the next upscale starts a new one.
    stopSdServer();
    const message = error instanceof Error ? error.message : "";
    if (!stopped)
      showError(`Upscayl Imagine Plus failed. ${message} ${lastLog}`);
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
};

export default runSdCppUpscale;
