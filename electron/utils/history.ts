import { app } from "electron";
import settings from "electron-settings";
import { readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path, { extname, join } from "node:path";
import { ELECTRON_COMMANDS } from "../../common/electron-commands";
import { getMainWindow } from "../main-window";
import {
  createHistoryEntries,
  createHistoryEntry,
  NewHistoryEntry,
} from "../../database/history";
import logit from "./logit";
import { homedir } from "node:os";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { IMAGE_EXTENSIONS } from "@common/constants";

const sha256File = async (path: string) => {
  const hash = createHash("sha256");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
};

export const getDefaultHistoryDir = () => {
  if (process.platform === "linux") {
    return join(
      process.env.XDG_DATA_HOME || join(homedir(), ".local", "share"),
      "upscayl",
    );
  }

  return app.getPath("appData");
};

export const getHistoryDir = () =>
  (settings.getSync("history-folder") as string | undefined) ||
  getDefaultHistoryDir();

const getImagesInFolder = async (folder: string): Promise<string[]> => {
  const entries = await readdir(folder, { withFileTypes: true });

  return entries
    .filter(
      (e) => e.isFile() && IMAGE_EXTENSIONS.has(extname(e.name).toLowerCase()),
    )
    .map((e) => join(folder, e.name))
    .sort();
};

export const saveHistoryEntry = async (input: NewHistoryEntry) => {
  try {
    if (input.kind === "batch-upscayl") {
      const inputImages = await getImagesInFolder(input.inputPath);
      const outputImages = await getImagesInFolder(input.outputPath);

      const outputByStem = new Map(
        outputImages.map((p) => [path.parse(p).name, p]),
      );

      const pairs = inputImages.flatMap((inputPath) => {
        const outputPath = outputByStem.get(path.parse(inputPath).name);
        return outputPath ? [{ inputPath, outputPath }] : [];
      });

      const batchId = randomUUID();

      const addedEntries: NewHistoryEntry[] = [];
      for (let i = 0; i < pairs.length; i += 4) {
        const chunk = await Promise.all(
          pairs.slice(i, i + 4).map(async (pair) => ({
            ...input,
            ...pair,
            batchId,
            inputSha256: await sha256File(pair.inputPath),
          })),
        );
        addedEntries.push(...chunk);
      }

      if (!addedEntries.length) {
        return;
      }
      createHistoryEntries(addedEntries);
    } else {
      createHistoryEntry({
        ...input,
        inputSha256: await sha256File(input.inputPath),
      });
    }
    getMainWindow()?.webContents.send(ELECTRON_COMMANDS.HISTORY_ENTRIES_ADDED);
  } catch (error) {
    logit("❌ History Copy Error: ", error);
  }
};
