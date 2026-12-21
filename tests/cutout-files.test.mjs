import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs, {
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { cleanUpHandoffs, saveCutout } from "../electron/utils/cutout-files.ts";

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "cutout-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, "source.png");
  await writeFile(source, "original");
  return { dir, source };
}

test("disk full mid-write preserves the previous save and allows a retry", async (t) => {
  const { dir, source } = await fixture(t);
  const save = (data) => saveCutout(dir, "result.png", source, data);
  const path = await save();
  const write = fs.writeFile;
  const failure = t.mock.method(
    fs,
    "writeFile",
    async (file, data, options) => {
      await write(file, data.subarray(0, 2), options);
      throw Object.assign(new Error("Disk full"), { code: "ENOSPC" });
    },
  );
  syncBuiltinESMExports();
  try {
    await assert.rejects(save(Buffer.from("edited")), { code: "ENOSPC" });
  } finally {
    failure.mock.restore();
    syncBuiltinESMExports();
  }
  assert.equal(await readFile(path, "utf8"), "original");
  assert.deepEqual((await readdir(dir)).sort(), ["result.png", "source.png"]);
  await Promise.all([save(Buffer.from("first")), save(Buffer.from("last"))]);
  assert.equal(await readFile(path, "utf8"), "last");
  assert.deepEqual((await readdir(dir)).sort(), ["result.png", "source.png"]);
});

test("collisions and externally replaced files are never overwritten", async (t) => {
  const { dir, source } = await fixture(t);
  const save = () => saveCutout(dir, "result.png", source);
  const existing = join(dir, "result.png");
  await writeFile(existing, "unrelated");
  const path = await save();
  assert.equal(path, join(dir, "result (1).png"));
  await rename(path, join(dir, "moved.png"));
  await writeFile(path, "replacement");
  assert.equal(await save(), join(dir, "result (2).png"));
  assert.equal(await readFile(existing, "utf8"), "unrelated");
  assert.equal(await readFile(path, "utf8"), "replacement");
});

test("cleanup keeps live handoffs, history and unrelated files", async (t) => {
  const { dir } = await fixture(t);
  const handoff = (pid) => `handoff-${pid}-${randomUUID()}.png`;
  const live = handoff(process.pid);
  const archived = handoff(2147483647);
  const abandoned = handoff(2147483647);
  for (const name of [live, archived, abandoned])
    await writeFile(join(dir, name), "");
  await cleanUpHandoffs(dir, () => new Set([join(dir, archived)]));
  assert.deepEqual(
    (await readdir(dir)).sort(),
    [live, archived, "source.png"].sort(),
  );
});
