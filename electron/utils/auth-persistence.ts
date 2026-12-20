import { app, safeStorage } from "electron";
import { createHash, randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

// Chromium doesn't detect Niri's Secret Service automatically.
if (
  process.platform === "linux" &&
  process.env.XDG_CURRENT_DESKTOP?.toLowerCase().split(":").includes("niri") &&
  !app.commandLine.hasSwitch("password-store")
) {
  app.commandLine.appendSwitch("password-store", "gnome-libsecret");
}

function sessionPath(key: string) {
  const id = createHash("sha256").update(key).digest("hex");
  return join(app.getPath("userData"), `firebase-${id}.enc`);
}

async function writeSession(key: string, data: Buffer) {
  const file = sessionPath(key);
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, data, { mode: 0o600, flag: "wx" });
    await rename(temp, file);
  } catch (error) {
    await rm(temp, { force: true }).catch(() => {});
    throw error;
  }
}

// Firebase constructs one adapter for the main process's desktop Auth instance.
// Without a real OS keystore the session stays in memory only — never on disk.
export class AuthPersistence {
  static readonly type = "LOCAL";
  readonly type = AuthPersistence.type;
  private secure = false;
  private memory?: { key: string; value: unknown };
  private active = false;

  async _isAvailable() {
    await app.whenReady();
    this.secure =
      safeStorage.isEncryptionAvailable() &&
      (process.platform !== "linux" ||
        !["basic_text", "unknown"].includes(
          safeStorage.getSelectedStorageBackend(),
        ));
    // Always selectable: falls back to an in-memory session when unavailable.
    return true;
  }

  async _get(key: string) {
    if (this.memory?.key === key) {
      return this.memory.value;
    }
    if (!this.secure) {
      return null;
    }
    try {
      const data = await readFile(sessionPath(key));
      this.active = true;
      return JSON.parse(safeStorage.decryptString(data));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        console.warn("Could not restore the desktop session.");
      }
      return null;
    }
  }

  async _set(key: string, value: unknown) {
    this.active = true;
    if (this.secure) {
      try {
        await writeSession(
          key,
          safeStorage.encryptString(JSON.stringify(value)),
        );
        this.memory = undefined;
        return;
      } catch {
        console.warn("Could not persist the desktop session.");
      }
    }
    this.memory = { key, value };
  }

  async _remove(key: string) {
    // Firebase calls _remove during startup even when no session could be read.
    if (this.active) {
      await rm(sessionPath(key), { force: true });
    }
    this.memory = undefined;
    this.active = false;
  }

  _addListener() {}
  _removeListener() {}
}
