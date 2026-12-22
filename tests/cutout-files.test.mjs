import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs, {
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  utimes,
  writeFile,
} from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  cleanUpHandoffs,
  isGeneratedCutout,
  numberedName,
  saveCutout,
  writeNewTarget,
} from "../electron/utils/cutout-files.ts";

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "cutout-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, "source.png");
  await writeFile(source, "original");
  return { dir, source };
}

test("disk full leaves no partial first save and preserves previous saves", async (t) => {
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
    await assert.rejects(
      saveCutout(dir, "new.png", source, Buffer.from("edited")),
      { code: "ENOSPC" },
    );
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
  assert.equal(await saveCutout(dir, "new.png", source), join(dir, "new.png"));
});

test("in-place edits with a changed size or timestamp get a new destination", async (t) => {
  const { dir, source } = await fixture(t);
  const save = () => saveCutout(dir, "result.png", source);
  const first = await save();
  const { mtime } = await fs.stat(first);

  await writeFile(first, "external edit");
  await utimes(first, mtime, mtime);
  const second = await save();
  assert.equal(second, join(dir, "result (1).png"));
  assert.equal(await readFile(first, "utf8"), "external edit");

  await writeFile(second, "modified");
  await utimes(second, 1, 1);
  assert.equal(await save(), join(dir, "result (2).png"));
  assert.equal(await readFile(second, "utf8"), "modified");
});

test("concurrent exports publish only one complete file", async (t) => {
  const { dir, source } = await fixture(t);
  const path = join(dir, "result.png");
  const results = await Promise.allSettled(
    ["first", "second"].map((data) =>
      writeNewTarget(path, source, Buffer.from(data)),
    ),
  );

  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(
    results.find((r) => r.status === "rejected").reason.code,
    "EEXIST",
  );
  assert.equal(
    await readFile(path, "utf8"),
    results[0].status === "fulfilled" ? "first" : "second",
  );
  assert.deepEqual((await readdir(dir)).sort(), ["result.png", "source.png"]);
});

test("a drive without hard links still preserves existing destinations", async (t) => {
  const { dir, source } = await fixture(t);
  const path = join(dir, "result.png");
  await writeFile(path, "unrelated");
  const failure = t.mock.method(fs, "link", async () => {
    throw Object.assign(new Error("Unsupported"), { code: "ENOTSUP" });
  });
  syncBuiltinESMExports();

  try {
    const saved = await saveCutout(dir, "result.png", source);
    assert.equal(saved, join(dir, "result (1).png"));
    assert.equal(await readFile(saved, "utf8"), "original");
    assert.equal(await readFile(path, "utf8"), "unrelated");
  } finally {
    failure.mock.restore();
    syncBuiltinESMExports();
  }
});

test("numbered names fit the filesystem limit without splitting characters", async (t) => {
  const { dir, source } = await fixture(t);
  for (const length of [250, 251, 252, 255, 256]) {
    const name = "a".repeat(length - 4) + ".png";
    assert.equal(numberedName(name, 0).length, Math.min(length, 255));
    assert.equal(numberedName(name, 1).length, Math.min(length + 4, 255));
  }

  const long = "猫".repeat(100) + "-no-background.png";
  for (const index of [0, 1, 9, 10, 99, 100, 999]) {
    const name = numberedName(long, index);
    assert.ok(
      (process.platform === "win32" ? name.length : Buffer.byteLength(name)) <=
        255,
    );
    assert.ok(!name.includes("�"));
  }

  const name = "a".repeat(251) + ".png";
  await writeFile(join(dir, name), "existing");
  assert.equal(
    await saveCutout(dir, name, source),
    join(dir, numberedName(name, 1)),
  );
  assert.equal(await readFile(join(dir, name), "utf8"), "existing");
});

test("only generated files inside the cutout directory qualify", async (t) => {
  const { dir, source } = await fixture(t);
  const path = join(dir, `upscayl-without-background-${randomUUID()}.png`);
  assert.equal(await isGeneratedCutout(dir, source), false);
  assert.equal(await isGeneratedCutout(dir, path), false);
  await writeFile(path, "cutout");
  assert.equal(await isGeneratedCutout(dir, path), true);
  assert.equal(await isGeneratedCutout(join(dir, "other"), path), false);

  if (process.platform !== "win32") {
    await rm(path);
    await symlink(source, path);
    assert.equal(await isGeneratedCutout(dir, path), false);
  }
});

test("the last 64 destinations can be updated and older files are preserved", async (t) => {
  const { dir, source } = await fixture(t);
  const save = (id) => saveCutout(dir, `${id}.png`, source);

  for (let id = 0; id < 64; id++) await save(id);
  assert.equal(await save(0), join(dir, "0.png"));
  await save(64);
  assert.equal(await save(1), join(dir, "1 (1).png"));
  assert.equal(await save(0), join(dir, "0.png"));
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
