import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createStore, atom } from "jotai";
import ts from "typescript";

// Load the actual renderer callbacks without starting Electron or a GPU job.
function loadRenderer(file, imports) {
  const source = readFileSync(
    new URL(`../renderer/${file}`, import.meta.url),
    "utf8",
  );
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: false,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  });

  const exports = {};
  new Function("exports", "require", "window", outputText)(
    exports,
    (name) => imports[name] ?? {},
    { electron: imports.electron },
  );
  return exports;
}

test("reset during rendering finishes the requested save without updating the new image", async () => {
  let reset;
  const updates = [];
  const writes = [];
  const render = Promise.withResolvers();
  const { useCutoutSave } = loadRenderer(
    "components/remove-background/use-cutout-save.ts",
    {
      react: {
        useRef: (current) => ({ current }),
        useState: (value) => [value, (next) => updates.push(next)],
        useEffect: (effect) => {
          reset = effect();
        },
      },
      "../hooks/use-translation": { default: () => (text) => text },
      "@common/electron-commands": {
        ELECTRON_COMMANDS: { SAVE_REMOVE_BACKGROUND: "save" },
      },
      electron: { invoke: (...args) => writes.push(args) },
    },
  );

  const target = { sourcePath: "/a.png", outputDir: "/out", fileName: "a.png" };
  const { saveResult } = useCutoutSave({
    ...target,
    look: "edited",
    renderResultData: () => render.promise,
  });
  const saving = saveResult();
  reset();
  updates.length = 0;

  const data = new Uint8Array([1, 2]);
  render.resolve(data);
  await saving;

  assert.deepEqual(writes, [
    ["save", { ...target, data: undefined }],
    ["save", { ...target, data }],
  ]);
  assert.deepEqual(updates, []);
});

test("a handoff requested while idle cannot reset a newer upscale", async () => {
  const store = createStore();
  const progress = atom("");
  const busy = atom((get) => !!get(progress));
  const messages = [];
  let handoff;
  const jsx = (_, props) => {
    if (props.onSendToUpscayl) handoff = props.onSendToUpscayl;
  };
  const { default: Home } = loadRenderer("home.tsx", {
    react: {
      useState: (initial) => {
        if (initial === true) return [false, () => {}];
        if (initial instanceof Set) {
          return [new Set([...initial, "remove-background"]), () => {}];
        }
        return [initial, () => {}];
      },
      useEffect: () => {},
    },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    jotai: {
      useStore: () => store,
      useAtom: () => [false, () => {}],
      useSetAtom: (key) => (value) => store.set(key, value),
      useAtomValue: (key) => (key === busy ? store.get(busy) : (text) => text),
    },
    "./atoms/user-settings-atom": {
      isProcessingAtom: busy,
      progressAtom: progress,
    },
    "./components/hooks/use-logger": { default: () => () => {} },
    "@/components/hooks/use-system-info": { default: () => ({}) },
    "./components/hooks/use-upscayl-version": { default: () => "" },
    "@/components/hooks/use-custom-models": { initCustomModels: () => {} },
    "./lib/utils": { cn: () => "" },
    sonner: { toast: (message) => messages.push(message) },
    electron: {},
  });

  Home();
  const pending = Promise.resolve("/cutout.png").then(handoff);
  store.set(progress, "50%");
  await pending;

  assert.equal(store.get(progress), "50%");
  assert.deepEqual(messages, ["Finish the current job first"]);
});
