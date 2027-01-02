import fs from "fs";

export type UpscaleOutputVerification =
  | { ok: true }
  | { ok: false; message: string };

export const hasNonEmptyFile = (filePath: string): boolean => {
  try {
    const stat = fs.statSync(filePath);
    return stat.isFile() && stat.size > 0;
  } catch {
    return false;
  }
};

export const verifyUpscaleOutput = (
  outFile: string,
  exitCode: number | null,
  signal: string | null = null,
): UpscaleOutputVerification => {
  if (signal !== null) {
    return {
      ok: false,
      message: `Upscaling process terminated unexpectedly (${signal}) and did not complete.`,
    };
  }

  if (exitCode !== null && exitCode !== 0) {
    return {
      ok: false,
      message: `Upscaling process exited with code ${exitCode} without completing.`,
    };
  }

  if (!hasNonEmptyFile(outFile)) {
    return {
      ok: false,
      message: `Upscaling finished without producing an output file at "${outFile}". The image dimensions may exceed the output format limit, or the destination folder may not be writable.`,
    };
  }

  return { ok: true };
};
