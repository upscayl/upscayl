import { spawn, type ChildProcessWithoutNullStreams } from "child_process";
import { randomUUID } from "crypto";
import fs from "fs";
import net from "net";
import os from "os";
import path from "path";
import { setTimeout as sleep } from "timers/promises";
import type { SdServer } from "../types/types";
import { setChildProcesses } from "./config-variables";
import logit from "./logit";
import { findSdCli, getPaths } from "./sd-cpp";

let server: SdServer | undefined;
let idleTimer: NodeJS.Timeout | undefined;

export const stopSdServer = () => {
  clearTimeout(idleTimer);
  server?.process.kill("SIGKILL");
  server = undefined;
};

export const stopSdServerAfter = (minutes: number) => {
  if (minutes === 0) return stopSdServer();
  idleTimer = setTimeout(stopSdServer, minutes * 60_000);
};

// The server may only read and write files inside the folders given to it at start, so every job's pictures must be inside this folder.
export const getSdWorkRoot = () => {
  const folder = path.join(os.tmpdir(), "upscayl-imagine");
  fs.mkdirSync(folder, { recursive: true });
  return fs.realpathSync(folder);
};

const getFreePort = () =>
  new Promise<number>((resolve) => {
    const probe = net.createServer();
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });

// The server keeps the model in memory between upscales, so it is only started when none is running.
export const startSdServer = async () => {
  clearTimeout(idleTimer);
  if (server) return server;

  const cli = findSdCli()!;
  const binary = path.join(
    path.dirname(cli),
    path.basename(cli).replace("sd-cli", "sd-server"),
  );
  if (process.platform !== "win32") fs.chmodSync(binary, 0o755);

  const port = await getFreePort();
  // Without a key, other programs on this computer could send their own scripts to the server.
  const key = randomUUID();
  const args = [
    "--listen-port",
    String(port),
    "--api-key",
    key,
    "--model-dir",
    getPaths().root,
    "--output-dir",
    getSdWorkRoot(),
  ];
  logit("📢 sd.cpp server:", binary);
  const child: ChildProcessWithoutNullStreams = spawn(binary, args, {
    cwd: path.dirname(binary),
  });
  setChildProcesses({
    process: child,
    kill: () => {
      stopSdServer();
      return true;
    },
  });

  const request: SdServer["request"] = async (route, body) => {
    const response = await fetch(`http://127.0.0.1:${port}/sdcpp/v1${route}`, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: body && JSON.stringify(body),
    });
    if (!response.ok) throw new Error(await response.text());
    return response.json();
  };
  const started: SdServer = { process: child, request };
  server = started;

  let failure = "";
  child.stdout.on("data", (data) => logit(data.toString()));
  child.stderr.on("data", (data) => logit((failure = data.toString())));
  child.on("error", (error) => (failure = error.message));
  child.on("close", () => {
    if (server === started) server = undefined;
  });

  while (server === started) {
    try {
      await request("/dgl/scripts");
      return started;
    } catch {
      await sleep(200);
    }
  }
  throw new Error(`The engine did not start. ${failure}`);
};
