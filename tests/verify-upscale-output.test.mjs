import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  hasNonEmptyFile,
  verifyUpscaleOutput,
} from "../electron/utils/verify-upscale-output.ts";

async function createTempDir(t) {
  const dir = await mkdtemp(join(tmpdir(), "upscayl-verify-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test("rejects exit code 0 when no output file was produced", async (t) => {
  const dir = await createTempDir(t);
  const missing = join(dir, "large_upscayl_1x_upscayl-standard-4x.png");

  assert.equal(hasNonEmptyFile(missing), false);
  const result = verifyUpscaleOutput(missing, 0, null);
  assert.equal(result.ok, false);
  assert.match(result.message, /without producing an output file/);
  assert.ok(result.message.includes(missing));
});

test("rejects a 0-byte output file even on exit code 0", async (t) => {
  const dir = await createTempDir(t);
  const emptyFile = join(dir, "empty.png");
  await writeFile(emptyFile, "");

  assert.equal(hasNonEmptyFile(emptyFile), false);
  const result = verifyUpscaleOutput(emptyFile, 0, null);
  assert.equal(result.ok, false);
  assert.match(result.message, /without producing an output file/);
});

test("rejects a directory path at the expected output location", async (t) => {
  const dir = await createTempDir(t);
  const nestedDir = join(dir, "out.png");
  await mkdir(nestedDir);

  assert.equal(hasNonEmptyFile(nestedDir), false);
  const result = verifyUpscaleOutput(nestedDir, 0, null);
  assert.equal(result.ok, false);
});

test("rejects non-zero exit codes even if a previous output file exists", async (t) => {
  const dir = await createTempDir(t);
  const existing = join(dir, "out.png");
  await writeFile(existing, Buffer.from([0x89, 0x50, 0x4e, 0x47]));

  const result = verifyUpscaleOutput(existing, 1, null);
  assert.equal(result.ok, false);
  assert.match(result.message, /exited with code 1/);
});

test("rejects signal-terminated runs even if an output file exists", async (t) => {
  const dir = await createTempDir(t);
  const existing = join(dir, "out.png");
  await writeFile(existing, Buffer.from([0x89, 0x50, 0x4e, 0x47]));

  const result = verifyUpscaleOutput(existing, null, "SIGKILL");
  assert.equal(result.ok, false);
  assert.match(result.message, /SIGKILL/);
});

test("accepts exit code 0 with a non-empty regular output file", async (t) => {
  const dir = await createTempDir(t);
  const outFile = join(dir, "valid.png");
  await writeFile(outFile, Buffer.from([0x89, 0x50, 0x4e, 0x47]));

  assert.equal(hasNonEmptyFile(outFile), true);
  assert.deepEqual(verifyUpscaleOutput(outFile, 0, null), { ok: true });
});
