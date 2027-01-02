import { spawnSync } from "child_process";
import { app } from "electron";
import fs from "fs";
import path from "path";
import { pipeline } from "stream/promises";
import { stopped } from "./config-variables";
import { confirmDownload } from "./confirm-download";

export const DOWNLOADS_URL =
  "https://pub-e3564ed697fb4945a8c47bcd3f7db4e8.r2.dev";

const ENGINE_ZIPS: Record<string, string> = {
  "darwin-arm64": "plus-mac-arm64.zip",
  "win32-x64": "plus-win-x64.zip",
  "linux-x64": "plus-linux-x64.zip",
};

export const getPaths = () => {
  const root = path.join(app.getPath("userData"), "sd-cpp");
  const model = path.join(root, "imagine-plus");
  return {
    root,
    engine: path.join(root, "engine"),
    script: path.join(root, "upscale.dgl"),
    vae: path.join(model, "upscayl-imagine-plus-vae.safetensors"),
    transformer: path.join(model, "upscayl-imagine-plus.gguf"),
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

export const download = async (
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
  const zipName = ENGINE_ZIPS[`${process.platform}-${process.arch}`];
  const zipFile = path.join(root, zipName);
  await download(`${DOWNLOADS_URL}/${zipName}`, zipFile, onProgress);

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
      "The Upscayl Imagine Plus model is not supported on this computer (needs Apple Silicon Mac, or 64-bit Windows/Linux).",
    );
  }

  const { script, vae, transformer } = getPaths();
  const missing = [script, vae, transformer].filter(
    (file) => !fs.existsSync(file),
  );
  if (findSdCli() && missing.length === 0) return;

  if (!(await confirmDownload("imagine-plus"))) {
    throw new Error("Download cancelled.");
  }

  if (!findSdCli()) await installEngine(onProgress);
  for (const file of missing) {
    await download(`${DOWNLOADS_URL}/${path.basename(file)}`, file, onProgress);
  }
};

// The model only works with these exact values, one for each creativity level from 0 to 8. They are copied from CREATIVITY_TIMESTEPS in the model maker's pipeline.py, and level 4 is their default.
const TIMESTEPS = {
  2: [0.07, 0.086, 0.118, 0.134, 0.15, 0.18, 0.21, 0.27, 0.3],
  4: [0.17, 0.1885, 0.207, 0.2255, 0.244, 0.278, 0.312, 0.346, 0.38],
};

// The engine has no command line options for these settings, so we take its script and write the settings into it.
export const buildJobScript = (job: {
  input: string;
  outputPattern: string;
  factor: 2 | 4;
  creativity: number;
  quality: number;
}) => {
  const paths = getPaths();
  const quoted = (file: string) => JSON.stringify(file.replace(/\\/g, "/"));
  const settings = {
    dit_path: quoted(paths.transformer),
    vae_path: quoted(paths.vae),
    input_path: quoted(job.input),
    output_path: quoted(job.outputPattern),
    upscale_4x: String(job.factor === 4),
    timestep: String(TIMESTEPS[job.factor][job.creativity]),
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
  return script;
};
