import { readFileSync } from "node:fs";
import ts from "typescript";

// Load the actual renderer callbacks without starting Electron or a GPU job.
export function loadRenderer(file, imports) {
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
  new Function("exports", "require", "window", "localStorage", outputText)(
    exports,
    (name) => imports[name] ?? {},
    { electron: imports.electron },
    imports.localStorage,
  );
  return exports;
}
