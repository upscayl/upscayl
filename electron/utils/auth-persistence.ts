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

// Firebase Auth's persistence adapter runs only in the Electron main process.
export class AuthPersistence {
  static readonly type = "LOCAL";
  readonly type = AuthPersistence.type;
  private available = false;

  async _isAvailable() {
    await app.whenReady();
    this.available =
      safeStorage.isEncryptionAvailable() &&
      (process.platform !== "linux" ||
        !["basic_text", "unknown"].includes(
          safeStorage.getSelectedStorageBackend(),
        ));
    return this.available;
  }

  async _get(key: string) {
    // Firebase also probes unavailable adapters when looking for previous users.
    if (!this.available) return null;
    try {
      const data = await readFile(sessionPath(key));
      return JSON.parse(safeStorage.decryptString(data));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        console.warn("Could not restore the desktop session.");
      }
      return null;
    }
  }

  async _set(key: string, value: unknown) {
    const file = sessionPath(key);
    const temp = `${file}.${randomUUID()}.tmp`;
    try {
      const data = safeStorage.encryptString(JSON.stringify(value));
      await writeFile(temp, data, { mode: 0o600, flag: "wx" });
      await rename(temp, file);
    } catch {
      await rm(temp, { force: true }).catch(() => {});
      console.warn("Could not persist the desktop session.");
    }
  }

  async _remove(key: string) {
    await rm(sessionPath(key), { force: true });
  }

  // The renderer never accesses storage directly.
  _addListener() {}
  _removeListener() {}
}
