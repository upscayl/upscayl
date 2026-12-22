import type { IpcMainInvokeEvent } from "electron";
import { randomUUID } from "node:crypto";
import { constants, createWriteStream, existsSync } from "node:fs";
import {
  access,
  copyFile,
  open,
  readFile,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import { join, parse } from "node:path";
import { Writable } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";
import { ELECTRON_COMMANDS } from "../../common/electron-commands";
import { CLOUD_MODELS } from "../../common/models-list";
import type {
  CloudEnhancements,
  ImageUpscaylPayload,
} from "../../common/types/types";
import { auth, functionsUrl } from "../utils/firebase";
import { saveHistoryEntry } from "../utils/history";

let active: AbortController | undefined;

export function stopCloudUpscayl() {
  if (!active) {
    return false;
  }

  active.abort();

  return true;
}

function imageType(bytes: Buffer) {
  if (bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") {
    return "image/png";
  }

  if (bytes.subarray(0, 3).toString("hex") === "ffd8ff") {
    return "image/jpeg";
  }

  if (
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }

  throw new Error("Choose a PNG, JPG or WebP image for Cloud.");
}

export async function downloadResult(
  link: string,
  output: string,
  overwrite: boolean,
  signal: AbortSignal,
) {
  const url = new URL(link);

  if (url.protocol !== "https:") {
    throw new Error("Invalid Cloud download link.");
  }

  const response = await fetch(url, { signal, redirect: "error" });

  if (!response.ok || !response.body) {
    throw new Error("Could not download the Cloud result.");
  }

  const temp = join(parse(output).dir, `.upscayl-${randomUUID()}.tmp`);

  try {
    const destination = Writable.toWeb(
      createWriteStream(temp, { flags: "wx" }),
    );
    await response.body.pipeTo(destination, { signal });

    const file = await open(temp, "r");

    try {
      const header = Buffer.alloc(12);
      await file.read(header);
      imageType(header);
    } finally {
      await file.close();
    }

    signal.throwIfAborted();

    if (overwrite) {
      await rename(temp, output);
    } else {
      await copyFile(temp, output, constants.COPYFILE_EXCL);
    }
  } finally {
    await rm(temp, { force: true });
  }
}

export async function cloudUpscayl(
  event: IpcMainInvokeEvent,
  payload: ImageUpscaylPayload & Partial<CloudEnhancements>,
) {
  if (active) {
    return { error: "A Cloud task is already running." };
  }

  const controller = new AbortController();
  active = controller;

  const signal = AbortSignal.any([
    controller.signal,
    AbortSignal.timeout(15 * 60_000),
  ]);

  try {
    await auth.authStateReady();
    const user = auth.currentUser;

    if (!user) {
      throw new Error("Log in from the settings menu to use Upscayl Cloud.");
    }

    const {
      imagePath,
      outputPath,
      model,
      enhanceFace = "off",
      restoreDetails = "off",
      scale,
      saveImageAs,
      compression,
      overwrite,
    } = payload;

    if (
      !CLOUD_MODELS.some(({ id }) => id === model) ||
      !/^(?:[1-9]|1[0-6])$/.test(scale) ||
      !["png", "jpg", "webp"].includes(saveImageAs)
    ) {
      throw new Error("Unsupported Cloud model, scale or image format.");
    }

    if (
      ![enhanceFace, restoreDetails].every((tier) =>
        ["off", "pro", "max"].includes(tier),
      )
    ) {
      throw new Error("Unsupported Cloud enhancement tier.");
    }

    const { base, name } = parse(imagePath);
    const output = join(
      outputPath,
      `${name}_upscayl_cloud_${scale}x_${model}.${saveImageAs}`,
    );

    if (!overwrite && existsSync(output)) {
      throw new Error(
        "Cloud output already exists. Choose another folder or enable overwrite.",
      );
    }

    await access(outputPath, constants.W_OK);

    const input = await stat(imagePath);

    // Leave room for multipart fields under the Functions request size limit.
    if (!input.isFile() || input.size > 30 * 1024 * 1024) {
      throw new Error("Choose a single image up to 30 MiB for Cloud.");
    }

    const bytes = await readFile(imagePath, { signal });
    const form = new FormData();

    form.set("userId", user.uid);
    form.set("model", model);
    form.set("enhanceFace", enhanceFace);
    form.set("restoreDetails", restoreDetails);
    form.set("scale", scale);
    form.set("saveImageAs", saveImageAs);
    form.set("compression", compression);
    form.set("file", new Blob([bytes], { type: imageType(bytes) }), base);

    const post = async (endpoint: string, body: FormData | string) => {
      if (auth.currentUser !== user) {
        throw new Error("Cloud account changed.");
      }

      const headers = new Headers({
        Authorization: `Bearer ${await user.getIdToken()}`,
      });

      if (typeof body === "string") {
        headers.set("Content-Type", "application/json");
      }

      const response = await fetch(`${functionsUrl}/${endpoint}`, {
        method: "POST",
        body,
        headers,
        signal,
        redirect: "error",
      });

      if (!response.ok) {
        const message = await response.text();

        throw new Error(
          message && message.length < 300
            ? message
            : `Cloud request failed (${response.status}).`,
        );
      }

      const result = await response.json();

      if (result?.status !== "success" || !result.data) {
        throw new Error("Invalid Cloud response.");
      }

      return result.data;
    };

    const progress = (text: string) =>
      event.sender.send(ELECTRON_COMMANDS.UPSCAYL_PROGRESS, text);

    const { taskId } = await post("startTask", form);

    if (!taskId) {
      throw new Error("Cloud did not return a task ID.");
    }

    progress("0%");

    const query = JSON.stringify({ data: { userId: user.uid, taskId } });

    // getTaskStatus generates download links and refunds failed tasks.
    while (true) {
      await delay(2500, undefined, { signal });
      const task = await post("getTaskStatus", query);

      if (task.status === "PROCESS_FAILED" || task.status === "UPLOAD_FAILED") {
        throw new Error(task.error || "Cloud upscaling failed.");
      }

      if (task.status === "PROCESSED") {
        const link = task.files?.[0]?.downloadLink;

        if (!link) {
          throw new Error("Missing Cloud download link.");
        }

        progress("Saving…");
        await downloadResult(link, output, overwrite, signal);

        void saveHistoryEntry({
          cloudTaskId: taskId,
          kind: "upscayl",
          inputPath: imagePath,
          outputPath: output,
          model,
          scale,
          saveImageAs,
        });

        return { outputPath: output };
      }

      const percent = Number.parseFloat(task.progress);

      if (Number.isFinite(percent)) {
        progress(`${Math.round(percent)}%`);
      }
    }
  } catch (error) {
    if (controller.signal.aborted) {
      return {
        error:
          "Stopped waiting. A submitted Cloud task may still finish and use credits.",
      };
    }

    if (signal.aborted) {
      return { error: "Cloud timed out. Check your Cloud history." };
    }

    return {
      error: error instanceof Error ? error.message : "Cloud upscaling failed.",
    };
  } finally {
    active = undefined;
  }
}
