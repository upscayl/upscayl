import { spawnSync } from "child_process";
import { app, dialog } from "electron";
import fs from "fs";
import os from "os";
import path from "path";
import { pipeline } from "stream/promises";
import { stopped } from "./config-variables";

const ENGINE_TAG = "master-1266-da36a8e";
const ENGINE_COMMIT = "da36a8e";
const MODEL_URL =
  "https://huggingface.co/kandinskylab/Kandinsky-ImageSR-2.0/resolve/8c24b59ae1c5a1e7f7f211cbc184e2a3aa6ebd50";

const ENGINE_ZIPS: Record<string, string> = {
  "darwin-arm64": "Darwin-macOS-26.7.3-arm64",
  "win32-x64": "win-vulkan-x64",
  "linux-x64": "Linux-Ubuntu-24.04-x86_64-vulkan",
};

const getPaths = () => {
  const root = path.join(app.getPath("userData"), "sd-cpp");
  const model = path.join(root, "Kandinsky-ImageSR-2.0");
  const weights = "diffusion_pytorch_model.safetensors";
  return {
    root,
    engine: path.join(root, "engine"),
    script: path.join(root, "upscale.dgl"),
    vae: path.join(model, "vae", weights),
    transformer: path.join(model, "transformer", weights),
  };
};

export const findSdCli = () => {
  const { engine } = getPaths();
  if (!fs.existsSync(engine)) return;
  const name = process.platform === "win32" ? "sd-cli.exe" : "sd-cli";
  const found = fs
    .readdirSync(engine, { recursive: true, encoding: "utf8" })
    .find((file) => path.basename(file) === name);
  return found && path.join(engine, found);
};

const download = async (
  url: string,
  file: string,
  onProgress: (percent: string) => void,
) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download failed (${response.status})`);
  const total = Number(response.headers.get("content-length"));
  fs.mkdirSync(path.dirname(file), { recursive: true });

  const partFile = file + ".part";
  await pipeline(async function* () {
    let received = 0;
    let shown = "";
    for await (const chunk of response.body!) {
      if (stopped) throw new Error("Stopped.");
      received += chunk.length;
      const percent = `${Math.floor((received / total) * 100)}%`;
      if (percent !== shown) onProgress((shown = percent));
      yield chunk;
    }
  }, fs.createWriteStream(partFile));
  fs.renameSync(partFile, file);
};

const installEngine = async (onProgress: (percent: string) => void) => {
  const { root, engine } = getPaths();
  const system = ENGINE_ZIPS[`${process.platform}-${process.arch}`];
  const zipName = `sd-master-${ENGINE_COMMIT}-bin-${system}.zip`;
  const zipFile = path.join(root, zipName);
  await download(
    `https://github.com/leejet/stable-diffusion.cpp/releases/download/${ENGINE_TAG}/${zipName}`,
    zipFile,
    onProgress,
  );

  fs.mkdirSync(engine, { recursive: true });
  const unzip =
    process.platform === "linux"
      ? spawnSync("unzip", ["-o", zipFile, "-d", engine])
      : spawnSync("tar", ["-xf", zipFile, "-C", engine]);
  if (unzip.status !== 0) throw new Error("Could not unzip the engine.");
  fs.rmSync(zipFile);
  if (process.platform !== "win32") fs.chmodSync(findSdCli()!, 0o755);
};

export const ensureInstalled = async (
  onProgress: (percent: string) => void,
) => {
  if (!ENGINE_ZIPS[`${process.platform}-${process.arch}`]) {
    throw new Error(
      "The Upscayl Imagine model is not supported on this computer (needs Apple Silicon Mac, or 64-bit Windows/Linux).",
    );
  }

  const { script, vae, transformer } = getPaths();
  const missing = [
    {
      file: script,
      url: `https://raw.githubusercontent.com/leejet/stable-diffusion.cpp/${ENGINE_COMMIT}/dgl-templates/kandinsky_imagesr/upscale.dgl`,
    },
    { file: vae, url: `${MODEL_URL}/vae/${path.basename(vae)}` },
    {
      file: transformer,
      url: `${MODEL_URL}/transformer/${path.basename(transformer)}`,
    },
  ].filter(({ file }) => !fs.existsSync(file));
  if (findSdCli() && missing.length === 0) return;

  const { response } = await dialog.showMessageBox({
    type: "question",
    buttons: ["Download", "Cancel"],
    defaultId: 0,
    cancelId: 1,
    title: "Download Upscayl Imagine",
    message: "Upscayl Imagine needs about 8 GB of downloads.",
    detail:
      "It downloads once and runs slowly (minutes per image). You need about 10 GB of free disk space and 16 GB of memory is recommended.",
  });
  if (response !== 0) throw new Error("Download cancelled.");

  if (!findSdCli()) await installEngine(onProgress);
  for (const { url, file } of missing) await download(url, file, onProgress);
};

// The engine has no command line options for these settings, so we make a copy of its script file and write the settings into it.
export const writeJobScript = (job: {
  input: string;
  outputPattern: string;
  upscale4x: boolean;
  quality: number;
}) => {
  const paths = getPaths();
  const quoted = (file: string) => JSON.stringify(file.replace(/\\/g, "/"));
  const settings = {
    dit_path: quoted(paths.transformer),
    vae_path: quoted(paths.vae),
    input_path: quoted(job.input),
    output_path: quoted(job.outputPattern),
    upscale_4x: String(job.upscale4x),
  };

  let script = fs.readFileSync(paths.script, "utf8");
  for (const [name, value] of Object.entries(settings)) {
    const line = new RegExp(`^(\\s*${name}\\s*=\\s*).*$`, "m");
    script = script.replace(line, (_, start) => start + value);
  }
  script = script.replace(
    "image::save(output_path, output)",
    `image::save(output_path, output, quality = ${job.quality})`,
  );

  const file = path.join(os.tmpdir(), `upscayl-imagine-${Date.now()}.dgl`);
  fs.writeFileSync(file, script);
  return file;
};
