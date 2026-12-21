import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import {
  chmod,
  copyFile,
  lstat,
  readdir,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, extname, join } from "node:path";

type SavedTarget = { path: string; dev: number; ino: number };
const savedTargets = new Map<string, SavedTarget>();
let saveQueue: Promise<unknown> = Promise.resolve();

export const writeNewTarget = async (
  path: string,
  sourcePath: string,
  data?: Uint8Array,
) => {
  if (data) await writeFile(path, data, { flag: "wx" });
  else await copyFile(sourcePath, path, constants.COPYFILE_EXCL);
};

export const replacePng = async (
  target: SavedTarget,
  sourcePath: string,
  data?: Uint8Array,
) => {
  const temp = join(dirname(target.path), `.upscayl-${randomUUID()}.tmp`);
  try {
    await writeNewTarget(temp, sourcePath, data);
    const { dev, ino } = await lstat(temp);
    const current = await lstat(target.path).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (
      !current?.isFile() ||
      current.dev !== target.dev ||
      current.ino !== target.ino
    )
      return null;
    await chmod(temp, current.mode & 0o777);
    await rename(temp, target.path);
    return { path: target.path, dev, ino };
  } finally {
    await rm(temp, { force: true });
  }
};

export const saveCutout = (
  outputDir: string,
  fileName: string,
  sourcePath: string,
  data?: Uint8Array,
) => {
  const key = `${sourcePath}\0${outputDir}\0${fileName}`;
  const run = saveQueue.then(async () => {
    const previous = savedTargets.get(key);
    if (previous) {
      const replacement = await replacePng(previous, sourcePath, data);
      if (replacement) {
        savedTargets.set(key, replacement);
        return replacement.path;
      }
      savedTargets.delete(key);
    }
    const ext = extname(fileName);
    const stem = fileName.slice(0, -ext.length);
    for (let index = 0; index < 1000; index++) {
      const path = join(
        outputDir,
        index === 0 ? fileName : `${stem} (${index})${ext}`,
      );
      if (path === sourcePath) continue;
      try {
        await writeNewTarget(path, sourcePath, data);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "EEXIST") continue;
        throw error;
      }
      const { dev, ino } = await lstat(path);
      savedTargets.set(key, { path, dev, ino });
      return path;
    }
    throw new Error("Could not find a free file name in the output folder.");
  });
  saveQueue = run.catch(() => undefined);
  return run;
};

export const cleanUpHandoffs = async (
  dir: string,
  historyPaths: () => Set<string>,
) => {
  const entries = await readdir(dir, { withFileTypes: true }).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  if (!entries.length) return;
  const keep = historyPaths();
  for (const entry of entries) {
    const match = /^handoff-(\d+)-[a-f0-9-]{36}\.png$/.exec(entry.name);
    if (!entry.isFile() || !match) continue;
    const path = join(dir, entry.name);
    if (keep.has(path)) continue;
    // Signal zero checks for a live owner without terminating it.
    try {
      process.kill(Number(match[1]), 0);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ESRCH")
        await rm(path, { force: true });
    }
  }
};
