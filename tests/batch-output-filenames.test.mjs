import assert from "node:assert/strict";
import test from "node:test";
import getBatchOutputFilenames from "../electron/utils/get-batch-output-filenames.ts";

test("batch outputs are paired with inputs of another format", () => {
  assert.deepEqual(getBatchOutputFilenames(["b.JPG", "a.v2.jpeg"], "png"), [
    ["a.v2.jpeg", "a.v2.png"],
    ["b.JPG", "b.png"],
  ]);
});

test("inputs that share a base name get the names upscayl-bin gives them", () => {
  assert.deepEqual(getBatchOutputFilenames(["a.png", "a.jpg"], "webp"), [
    ["a.jpg", "a.webp"],
    ["a.png", "a.png.webp"],
  ]);
});

test("files that upscayl-bin does not read are left out", () => {
  const files = ["notes.txt", "a.json", ".png", "e.tiff", "noext", "d.bmp"];
  assert.deepEqual(getBatchOutputFilenames(files, "png"), [["d.bmp", "d.png"]]);
});
