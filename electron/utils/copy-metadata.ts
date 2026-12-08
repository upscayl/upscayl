import fs from "fs/promises";
import { homedir } from "os";
import path from "path";
import { app } from "electron";
import { exiftool } from "exiftool-vendored";

/** Cache root for temporary metadata copies, next to the app's other cache data. */
const getMetadataTempRoot = () => {
  if (process.platform === "linux") {
    const xdgCacheHome = process.env.XDG_CACHE_HOME;
    return path.join(
      // XDG spec: ignore relative paths.
      xdgCacheHome && path.isAbsolute(xdgCacheHome)
        ? xdgCacheHome
        : path.join(homedir(), ".cache"),
      "upscayl",
      "metadata",
    );
  }
  return path.join(app.getPath("userData"), "metadata");
};

export async function copyMetadata(originalFile: string, outputFile: string): Promise<void> {
  // exiftool reads `%d`, `%f`, `%e`, `%c` in a -tagsFromFile name as format codes,
  // and `%%` escaping does not help, so read from a safely named temp copy instead.
  if (!originalFile.includes("%")) {
    await writeTagsFrom(originalFile, outputFile);
    return;
  }

  const tempRoot = getMetadataTempRoot();
  await fs.mkdir(tempRoot, { recursive: true });
  const tempDir = await fs.mkdtemp(path.join(tempRoot, "run-"));
  try {
    const tempSource = path.join(tempDir, `source${path.extname(originalFile)}`);
    // A hard link is instant; copy only when linking fails (e.g. across drives).
    await fs.link(originalFile, tempSource).catch(() =>
      fs.copyFile(originalFile, tempSource),
    );
    await writeTagsFrom(tempSource, outputFile);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

const writeTagsFrom = (source: string, outputFile: string) =>
  exiftool.write(outputFile, {}, {
    writeArgs: ["-overwrite_original_in_place", "-tagsFromFile", source],
  });
