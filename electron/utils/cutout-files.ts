import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import {
  chmod,
  copyFile,
  link,
  lstat,
  readdir,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, extname, join, relative } from "node:path";

type SavedTarget = {
  path: string;
  dev: number;
  ino: number;
  size: number;
  mtimeMs: number;
};

const MAX_SAVED_TARGETS = 64;
const savedTargets = new Map<string, SavedTarget>();
let saveQueue: Promise<unknown> = Promise.resolve();

export const isGeneratedCutout = async (dir: string, path: string) => {
  const name = relative(dir, path);
  if (
    !/^upscayl-without-background-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.png$/.test(
      name,
    )
  ) {
    return false;
  }

  return lstat(path).then(
    (stats) => stats.isFile(),
    () => false,
  );
};

export const numberedName = (fileName: string, index: number) => {
  const ext = extname(fileName);
  const suffix = index ? ` (${index})${ext}` : ext;
  const limit = 255 - suffix.length;
  let stem = "";
  let length = 0;

  for (const char of fileName.slice(0, -ext.length)) {
    length +=
      process.platform === "win32" ? char.length : Buffer.byteLength(char);
    if (length > limit) break;
    stem += char;
  }

  return stem + suffix;
};

const writeTemp = async (
  path: string,
  sourcePath: string,
  data?: Uint8Array,
) => {
  if (data) await writeFile(path, data, { flag: "wx" });
  else await copyFile(sourcePath, path, constants.COPYFILE_EXCL);

  const { dev, ino, size, mtimeMs } = await lstat(path);
  return { path, dev, ino, size, mtimeMs };
};

const publishNew = async (temp: SavedTarget, target: string) => {
  try {
    // A hard link publishes a finished file without replacing a concurrent save.
    await link(temp.path, target);
    return { ...temp, path: target };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (!["EPERM", "ENOSYS", "ENOTSUP", "EOPNOTSUPP"].includes(code ?? "")) {
      throw error;
    }
  }

  // shortcut: use an exclusive copy on FAT until Node supports no-replace rename.
  await copyFile(temp.path, target, constants.COPYFILE_EXCL);
  const { dev, ino, size, mtimeMs } = await lstat(target);
  return { path: target, dev, ino, size, mtimeMs };
};

export const writeNewTarget = async (
  path: string,
  sourcePath: string,
  data?: Uint8Array,
  numberCollisions = false,
): Promise<SavedTarget> => {
  const dir = dirname(path);
  const temp = join(dir, `.upscayl-${randomUUID()}.tmp`);

  try {
    const staged = await writeTemp(temp, sourcePath, data);

    for (let index = 0; index < 1000; index++) {
      const target = numberCollisions
        ? join(dir, numberedName(basename(path), index))
        : path;

      try {
        return await publishNew(staged, target);
      } catch (error) {
        if (
          numberCollisions &&
          (error as NodeJS.ErrnoException).code === "EEXIST"
        ) {
          continue;
        }
        throw error;
      }
    }

    throw new Error("Could not find a free file name in the output folder.");
  } finally {
    await rm(temp, { force: true });
  }
};

export const replacePng = async (
  target: SavedTarget,
  sourcePath: string,
  data?: Uint8Array,
) => {
  const temp = join(dirname(target.path), `.upscayl-${randomUUID()}.tmp`);

  try {
    const staged = await writeTemp(temp, sourcePath, data);

    const current = await lstat(target.path).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });

    if (
      !current?.isFile() ||
      current.dev !== target.dev ||
      current.ino !== target.ino ||
      current.size !== target.size ||
      current.mtimeMs !== target.mtimeMs
    ) {
      return null;
    }

    await chmod(temp, current.mode & 0o777);
    await rename(temp, target.path);

    return { ...staged, path: target.path };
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
    const replacement =
      previous && (await replacePng(previous, sourcePath, data));
    const saved =
      replacement ??
      (await writeNewTarget(join(outputDir, fileName), sourcePath, data, true));

    savedTargets.delete(key);
    if (savedTargets.size >= MAX_SAVED_TARGETS) {
      savedTargets.delete(savedTargets.keys().next().value!);
    }
    savedTargets.set(key, saved);

    return saved.path;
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
