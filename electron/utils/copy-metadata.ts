import fs from "fs/promises";
import os from "os";
import path from "path";
import { exiftool } from "exiftool-vendored";

export async function copyMetadata(originalFile: string, outputFile: string): Promise<void> {
  // exiftool reads `%d`, `%f`, `%e`, `%c` in a -tagsFromFile name as format codes,
  // and `%%` escaping does not help, so read from a safely named temp copy instead.
  if (!originalFile.includes("%")) {
    await writeTagsFrom(originalFile, outputFile);
    return;
  }

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "upscayl-metadata-"));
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
