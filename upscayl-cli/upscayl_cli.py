#!/usr/bin/env python3
"""
Upscayl CLI (`upscayl-cli`) — A zero-dependency CLI for Upscayl (https://github.com/upscayl/upscayl).

Brings full Upscayl Desktop feature parity to the terminal, wrapping `upscayl-bin`:
  upscale   Single image or folder upscaling (also default shorthand: `upscayl photo.jpg`)
  double    Double Upscayl (two sequential passes, up to 16x; supports optional 2nd model)
  batch     Batch folder upscaling (native fast mode or recursive/filtered per-file mode)
  paste     Upscale an image directly from the system clipboard (with optional --copy-back)
  compare   Side-by-side multi-model comparison with timing table
  watch     Watch a folder and automatically upscale newly added images
  models    List, inspect, verify NCNN headers, detect SHA-256 duplicates, add-dir, remove
  config    Manage persistent defaults in ~/.upscayl-cli.json (matching Upscayl Settings)
  info      Inspect image dimensions, format, and projected 2x/3x/4x/16x output sizes
  gpus      List available Vulkan GPUs and --gpu IDs
  open      Open the last output folder, custom models folder, or any path in OS file manager
  doctor    Verify upscayl-bin, model folders, Vulkan GPUs, exiftool, and clipboard tools
"""

from __future__ import annotations

import argparse
import difflib
import hashlib
import json
import os
import platform
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import time
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, Iterable, Sequence

__version__ = "2.0.0"

IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".bmp"}
VALID_FORMATS = {"png", "jpg", "webp"}
SUBCOMMANDS = {
    "upscale",
    "double",
    "batch",
    "paste",
    "compare",
    "watch",
    "models",
    "config",
    "info",
    "gpus",
    "open",
    "doctor",
    "help",
}

CONFIG_PATH = Path.home() / ".upscayl-cli.json"
STATE_PATH = Path.home() / ".upscayl-cli-state.json"

CONFIG_SCHEMA: dict[str, tuple[str, str]] = {
    "model": ("str", "Default model name (e.g. upscayl-standard-4x, 4xNomos8kSC)"),
    "scale": ("int", "Default output scale (2, 3, or 4)"),
    "format": ("str", "Default output format (png, jpg, or webp)"),
    "compression": ("int", "Default output compression 0-100 (0 = highest quality, 100 = max compression)"),
    "gpu": ("str", "Default Vulkan GPU ID (e.g. 0, 1, or auto)"),
    "tile_size": ("int", "Default tile size (0 = auto, or >=32 for low-VRAM GPUs)"),
    "threads": ("str", "Default load:proc:save threads (e.g. 1:2:2)"),
    "tta": ("bool", "Enable TTA mode by default (true/false)"),
    "custom_width": ("str", "Default custom output width (empty string disables)"),
    "custom_models_dir": ("str", "Saved custom models directory path"),
    "output_dir": ("str", "Default output directory (empty saves next to input)"),
    "copy_metadata": ("bool", "Copy EXIF/XMP metadata via exiftool by default (true/false)"),
    "overwrite": ("bool", "Overwrite existing files by default (true/false)"),
    "bin_path": ("str", "Explicit path to upscayl-bin executable"),
}


@dataclass(frozen=True)
class ModelInfo:
    name: str
    source: str  # "built-in" or "custom"
    directory: Path
    bin_path: Path
    param_path: Path
    native_scale: int
    size_bytes: int

    @property
    def size_mb(self) -> float:
        return self.size_bytes / (1024 * 1024)

    def to_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "source": self.source,
            "native_scale": self.native_scale,
            "size_bytes": self.size_bytes,
            "size_mb": round(self.size_mb, 2),
            "directory": str(self.directory),
            "bin_path": str(self.bin_path),
            "param_path": str(self.param_path),
        }


# ---------------------------------------------------------------------------
# Persistent config & state (~/.upscayl-cli.json)
# ---------------------------------------------------------------------------


def load_config() -> dict[str, Any]:
    if not CONFIG_PATH.is_file():
        return {}
    try:
        data = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def save_config(cfg: dict[str, Any]) -> None:
    CONFIG_PATH.write_text(json.dumps(cfg, indent=2) + "\n", encoding="utf-8")


def parse_config_value(key: str, raw: str) -> Any:
    if key not in CONFIG_SCHEMA:
        valid = ", ".join(sorted(CONFIG_SCHEMA))
        raise SystemExit(f"Error: Unknown config key '{key}'.\nValid keys: {valid}")
    kind, _ = CONFIG_SCHEMA[key]
    if kind == "bool":
        low = raw.strip().lower()
        if low in {"1", "true", "yes", "on"}:
            return True
        if low in {"0", "false", "no", "off"}:
            return False
        raise SystemExit(f"Error: '{key}' expects a boolean (true/false), got '{raw}'.")
    if kind == "int":
        try:
            val = int(raw)
        except ValueError:
            raise SystemExit(f"Error: '{key}' expects an integer, got '{raw}'.")
        if key == "scale" and val not in (2, 3, 4):
            raise SystemExit("Error: 'scale' must be 2, 3, or 4.")
        if key == "compression" and not (0 <= val <= 100):
            raise SystemExit("Error: 'compression' must be between 0 and 100.")
        if key == "tile_size" and val != 0 and val < 32:
            raise SystemExit("Error: 'tile_size' must be 0 (auto) or >= 32.")
        return val
    val_str = raw.strip()
    if key == "format":
        low = val_str.lower().lstrip(".")
        if low == "jpeg":
            low = "jpg"
        if low not in VALID_FORMATS:
            raise SystemExit("Error: 'format' must be png, jpg, or webp.")
        return low
    return val_str


def load_state() -> dict[str, Any]:
    if not STATE_PATH.is_file():
        return {}
    try:
        data = json.loads(STATE_PATH.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def record_last_output(path: Path) -> None:
    try:
        state = load_state()
        target_dir = path if path.is_dir() else path.parent
        state["last_output_path"] = str(path.resolve())
        state["last_output_dir"] = str(target_dir.resolve())
        state["updated_at"] = datetime.now().isoformat(timespec="seconds")
        STATE_PATH.write_text(json.dumps(state, indent=2) + "\n", encoding="utf-8")
    except OSError:
        pass


def effective_opt(cli_val: Any, env_var: str | None, cfg: dict[str, Any], cfg_key: str, default: Any = None) -> Any:
    """Resolve setting precedence: CLI flag > Environment variable > Config file > Default."""
    if cli_val is not None:
        return cli_val
    if env_var:
        env_val = os.environ.get(env_var)
        if env_val is not None and env_val != "":
            kind = CONFIG_SCHEMA.get(cfg_key, ("str", ""))[0]
            if kind == "bool":
                return env_val.strip().lower() in {"1", "true", "yes", "on"}
            if kind == "int":
                try:
                    return int(env_val)
                except ValueError:
                    return env_val
            return env_val
    if cfg_key in cfg and cfg[cfg_key] not in (None, ""):
        return cfg[cfg_key]
    return default


# ---------------------------------------------------------------------------
# Discovery: upscayl-bin, models, Vulkan GPUs
# ---------------------------------------------------------------------------


def detect_native_scale(model_name: str) -> int:
    """Match Upscayl's convention of inferring model scale from its filename."""
    lower = model_name.lower()
    if re.search(r"(?:^|[^0-9])(2x|x2)(?:$|[^0-9])", lower):
        return 2
    if re.search(r"(?:^|[^0-9])(3x|x3)(?:$|[^0-9])", lower):
        return 3
    return 4


def find_upscayl_bin(explicit_path: str | None = None, cfg: dict[str, Any] | None = None) -> Path | None:
    """Locate the Upscayl native CLI backend (`upscayl-bin` / `upscayl-bin.exe`)."""
    candidates: list[Path] = []

    if explicit_path:
        p = Path(explicit_path).expanduser()
        return p.resolve() if p.is_file() else None

    env_bin = os.environ.get("UPSCAYL_BIN")
    if env_bin:
        candidates.append(Path(env_bin).expanduser())

    if cfg and cfg.get("bin_path"):
        candidates.append(Path(str(cfg["bin_path"])).expanduser())

    which_hit = shutil.which("upscayl-bin") or shutil.which("upscayl-bin.exe")
    if which_hit:
        candidates.append(Path(which_hit))

    system = platform.system()
    script_dir = Path(__file__).resolve().parent
    repo_root = script_dir.parent

    if system == "Windows":
        candidates.append(repo_root / "resources" / "win" / "bin" / "upscayl-bin.exe")
        program_files = os.environ.get("ProgramFiles", r"C:\Program Files")
        program_files_x86 = os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")
        local_app_data = os.environ.get("LOCALAPPDATA", "")
        candidates.extend(
            [
                Path(program_files) / "Upscayl" / "resources" / "bin" / "upscayl-bin.exe",
                Path(local_app_data) / "Programs" / "upscayl" / "resources" / "bin" / "upscayl-bin.exe",
                Path(local_app_data) / "Upscayl" / "resources" / "bin" / "upscayl-bin.exe",
                Path(program_files_x86) / "Upscayl" / "resources" / "bin" / "upscayl-bin.exe",
            ]
        )
    elif system == "Darwin":
        candidates.extend(
            [
                repo_root / "resources" / "mac" / "bin" / "upscayl-bin",
                Path("/Applications/Upscayl.app/Contents/Resources/bin/upscayl-bin"),
                Path.home() / "Applications/Upscayl.app/Contents/Resources/bin/upscayl-bin",
            ]
        )
    else:
        candidates.extend(
            [
                repo_root / "resources" / "linux" / "bin" / "upscayl-bin",
                Path("/opt/Upscayl/resources/bin/upscayl-bin"),
                Path("/usr/lib/upscayl/resources/bin/upscayl-bin"),
                Path("/usr/local/bin/upscayl-bin"),
            ]
        )

    for candidate in candidates:
        if candidate and candidate.is_file():
            return candidate.resolve()
    return None


def _dir_has_models(directory: Path) -> bool:
    if not directory.is_dir():
        return False
    try:
        for entry in directory.iterdir():
            if entry.suffix == ".param" and entry.with_suffix(".bin").is_file():
                return True
    except OSError:
        return False
    return False


def _read_upscayl_desktop_custom_dir() -> Path | None:
    """Check Upscayl Desktop's settings.json for a saved custom models path if present."""
    system = platform.system()
    if system == "Windows":
        appdata = os.environ.get("APPDATA")
        cfg_path = Path(appdata) / "Upscayl" / "settings.json" if appdata else None
    elif system == "Darwin":
        cfg_path = Path.home() / "Library" / "Application Support" / "Upscayl" / "settings.json"
    else:
        cfg_path = Path.home() / ".config" / "Upscayl" / "settings.json"

    if not cfg_path or not cfg_path.is_file():
        return None
    try:
        data = json.loads(cfg_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None

    for key in ("custom-models-path", "customModelsPath", "custom_models_path"):
        val = data.get(key)
        if isinstance(val, str) and val.strip():
            p = Path(val).expanduser()
            if p.is_dir():
                return p.resolve()
    return None


def discover_model_dirs(
    bin_path: Path | None,
    extra_dirs: Sequence[str] | None = None,
    cfg: dict[str, Any] | None = None,
) -> list[tuple[str, Path]]:
    """Return ordered list of (source, Path) model directories without path duplicates."""
    found: list[tuple[str, Path]] = []
    seen: set[Path] = set()

    def add(source: str, path: Path | None) -> None:
        if not path:
            return
        try:
            resolved = path.expanduser().resolve()
        except OSError:
            return
        if resolved in seen or not _dir_has_models(resolved):
            return
        seen.add(resolved)
        found.append((source, resolved))

    # 1. Explicit CLI --models-dir
    for d in extra_dirs or []:
        add("custom", Path(d))

    # 2. Environment variable UPSCAYL_MODELS_DIR
    env_dirs = os.environ.get("UPSCAYL_MODELS_DIR", "")
    if env_dirs:
        for part in env_dirs.split(os.pathsep):
            if part.strip():
                add("custom", Path(part.strip()))

    # 3. Saved CLI config custom_models_dir
    if cfg and cfg.get("custom_models_dir"):
        for part in str(cfg["custom_models_dir"]).split(os.pathsep):
            if part.strip():
                add("custom", Path(part.strip()))

    # 4. Built-in models relative to upscayl-bin
    if bin_path:
        add("built-in", bin_path.parent.parent / "models")
        add("built-in", bin_path.parent.parent.parent / "models")

    # 5. Repo-local resources/models or sibling ../models
    script_dir = Path(__file__).resolve().parent
    add("built-in", script_dir.parent / "resources" / "models")
    add("custom", script_dir.parent / "models")

    # 6. Upscayl Desktop saved custom models folder
    add("custom", _read_upscayl_desktop_custom_dir())

    # 7. Standard ~/.upscayl_models locations (direct or up to 2 levels deep)
    home_models = Path.home() / ".upscayl_models"
    if home_models.is_dir():
        add("custom", home_models)
        try:
            for child in sorted(home_models.iterdir()):
                if child.is_dir():
                    add("custom", child)
                    models_sub = child / "models"
                    if models_sub.is_dir():
                        add("custom", models_sub)
        except OSError:
            pass

    return found


def discover_models(
    bin_path: Path | None,
    extra_dirs: Sequence[str] | None = None,
    cfg: dict[str, Any] | None = None,
) -> list[ModelInfo]:
    """Scan all discovered directories for valid NCNN (.param + .bin) model pairs."""
    models: list[ModelInfo] = []
    dirs = discover_model_dirs(bin_path, extra_dirs, cfg)
    for source, directory in dirs:
        try:
            params = sorted(directory.glob("*.param"), key=lambda p: p.stem.lower())
        except OSError:
            continue
        for param_path in params:
            bin_file = param_path.with_suffix(".bin")
            if not bin_file.is_file():
                continue
            try:
                size = bin_file.stat().st_size
            except OSError:
                size = 0
            models.append(
                ModelInfo(
                    name=param_path.stem,
                    source=source,
                    directory=directory,
                    bin_path=bin_file,
                    param_path=param_path,
                    native_scale=detect_native_scale(param_path.stem),
                    size_bytes=size,
                )
            )
    return models


def resolve_model(model_name: str, models: Sequence[ModelInfo]) -> ModelInfo:
    """Resolve model name (exact first, then case-insensitive) or exit with fuzzy suggestions."""
    for m in models:
        if m.name == model_name:
            return m
    lower = model_name.lower()
    for m in models:
        if m.name.lower() == lower:
            return m

    all_names = [m.name for m in models]
    suggestions = difflib.get_close_matches(model_name, all_names, n=4, cutoff=0.4)
    msg = f"Error: Model '{model_name}' not found."
    if suggestions:
        msg += f"\nDid you mean: {', '.join(suggestions)}?"
    msg += "\nRun `upscayl models` to see all available models."
    raise SystemExit(msg)


def pick_default_model(models: Sequence[ModelInfo], cfg: dict[str, Any]) -> ModelInfo:
    chosen = effective_opt(None, "UPSCAYL_DEFAULT_MODEL", cfg, "model", None)
    if chosen:
        return resolve_model(str(chosen), models)
    preferred = ("upscayl-standard-4x", "4xNomos8kSC", "ultrasharp-4x", "uniscale_restore")
    for name in preferred:
        for m in models:
            if m.name.lower() == name.lower():
                return m
    if models:
        return models[0]
    raise SystemExit("Error: No Upscayl models found. Pass --models-dir or install Upscayl.")


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def inspect_ncnn_model(model: ModelInfo) -> dict[str, Any]:
    """Validate NCNN .param magic and .bin weight precision header."""
    issues: list[str] = []
    magic = ""
    layers = 0
    blobs = 0
    precision = "unknown"

    try:
        with model.param_path.open("r", encoding="utf-8", errors="replace") as f:
            line1 = f.readline().strip()
            line2 = f.readline().strip()
        magic = line1
        if magic != "7767517":
            issues.append(f"Unexpected .param magic '{magic}' (expected '7767517')")
        parts = line2.split()
        if len(parts) >= 2 and parts[0].isdigit() and parts[1].isdigit():
            layers, blobs = int(parts[0]), int(parts[1])
        else:
            issues.append(f"Unexpected layer/blob header '{line2}'")
    except OSError as exc:
        issues.append(f"Cannot read .param: {exc}")

    try:
        with model.bin_path.open("rb") as f:
            head = f.read(4)
        if len(head) < 4:
            issues.append(".bin file is truncated (<4 bytes)")
        elif head == bytes.fromhex("476B3001"):
            precision = "FP16"
        elif head == bytes.fromhex("00000000"):
            precision = "FP32"
        elif head == bytes.fromhex("766B3001"):
            precision = "BF16/INT8"
        elif head[:2] in (b"MZ", b"#!") or head == b"\x7fELF":
            issues.append("SUSPICIOUS: .bin starts with executable/script header!")
        else:
            precision = f"raw ({head.hex()})"
    except OSError as exc:
        issues.append(f"Cannot read .bin: {exc}")

    return {
        "valid": len(issues) == 0,
        "magic": magic,
        "layers": layers,
        "blobs": blobs,
        "precision": precision,
        "issues": issues,
    }


def probe_gpus(bin_path: Path, models: Sequence[ModelInfo] | None = None) -> list[dict[str, Any]]:
    """Query Vulkan GPUs reported by upscayl-bin via a fast 1x1 probe."""
    with tempfile.TemporaryDirectory(prefix="upscayl-gpu-probe-") as td:
        dummy_in = Path(td) / "probe.png"
        dummy_in.write_bytes(
            bytes.fromhex(
                "89504E470D0A1A0A0000000D4948445200000001000000010802000000907753DE"
                "0000000C4944415408D7636060600000000400012734270A0000000049454E44AE426082"
            )
        )
        dummy_out = Path(td) / "out.png"

        if models:
            probe_model = min(models, key=lambda m: m.size_bytes)
            model_dir = str(probe_model.directory)
            model_name = probe_model.name
        else:
            (Path(td) / "probe.param").write_text("7767517\n1 1\nInput data 0 1 data\n", encoding="utf-8")
            (Path(td) / "probe.bin").write_bytes(b"")
            model_dir = td
            model_name = "probe"

        proc = subprocess.run(
            [str(bin_path), "-i", str(dummy_in), "-o", str(dummy_out), "-m", model_dir, "-n", model_name],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        output = (proc.stdout or "") + "\n" + (proc.stderr or "")

    gpus: dict[int, dict[str, Any]] = {}
    header_re = re.compile(r"^\[(\d+)\s+([^\]]+)\]\s*(.*)$")
    for line in output.splitlines():
        m = header_re.match(line.strip())
        if not m:
            continue
        gpu_id = int(m.group(1))
        name = m.group(2).strip()
        detail = m.group(3).strip()
        entry = gpus.setdefault(gpu_id, {"id": gpu_id, "name": name, "details": []})
        if detail:
            entry["details"].append(detail)
    return [gpus[k] for k in sorted(gpus)]


# ---------------------------------------------------------------------------
# Pure-Python image header parser (zero dependencies: PNG, JPEG, WebP, BMP)
# ---------------------------------------------------------------------------


def read_image_info(path: Path) -> dict[str, Any]:
    size_bytes = path.stat().st_size
    fmt = path.suffix.lower().lstrip(".") or "unknown"
    width: int | None = None
    height: int | None = None

    with path.open("rb") as f:
        head = f.read(32)
        if len(head) >= 24 and head[:8] == b"\x89PNG\r\n\x1a\n":
            fmt = "PNG"
            width, height = struct.unpack(">II", head[16:24])
        elif len(head) >= 26 and head[:2] == b"BM":
            fmt = "BMP"
            w, h = struct.unpack("<ii", head[18:26])
            width, height = abs(w), abs(h)
        elif len(head) >= 30 and head[:4] == b"RIFF" and head[8:12] == b"WEBP":
            fmt = "WEBP"
            chunk = head[12:16]
            if chunk == b"VP8 " and len(head) >= 30:
                w, h = struct.unpack("<HH", head[26:30])
                width, height = w & 0x3FFF, h & 0x3FFF
            elif chunk == b"VP8L" and len(head) >= 25:
                bits = struct.unpack("<I", head[21:25])[0]
                width = (bits & 0x3FFF) + 1
                height = ((bits >> 14) & 0x3FFF) + 1
            elif chunk == b"VP8X" and len(head) >= 30:
                width = 1 + int.from_bytes(head[24:27], "little")
                height = 1 + int.from_bytes(head[27:30], "little")
        elif len(head) >= 2 and head[:2] == b"\xff\xd8":
            fmt = "JPEG"
            f.seek(2)
            while True:
                marker_prefix = f.read(1)
                if not marker_prefix:
                    break
                if marker_prefix != b"\xff":
                    continue
                marker = f.read(1)
                while marker == b"\xff":
                    marker = f.read(1)
                if not marker:
                    break
                m_byte = marker[0]
                if m_byte in (0xD8, 0xD9, 0x01) or (0xD0 <= m_byte <= 0xD7):
                    continue
                seg_len_raw = f.read(2)
                if len(seg_len_raw) < 2:
                    break
                seg_len = struct.unpack(">H", seg_len_raw)[0]
                if m_byte in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                    sof = f.read(5)
                    if len(sof) == 5:
                        height, width = struct.unpack(">HH", sof[1:5])
                    break
                f.seek(max(0, seg_len - 2), os.SEEK_CUR)

    return {
        "path": str(path.resolve()),
        "format": fmt,
        "width": width,
        "height": height,
        "size_bytes": size_bytes,
        "size_kb": round(size_bytes / 1024, 1),
    }


# ---------------------------------------------------------------------------
# OS integration helpers: metadata copy, clipboard, open folder
# ---------------------------------------------------------------------------


def copy_image_metadata(original_file: Path, output_file: Path, quiet: bool = False) -> bool:
    """Copy EXIF/XMP/IPTC metadata via exiftool (matching Upscayl Desktop's copyMetadata)."""
    exiftool = shutil.which("exiftool")
    if not exiftool:
        if not quiet:
            print("Warning: --copy-metadata requested, but 'exiftool' was not found on PATH.", file=sys.stderr)
        return False
    proc = subprocess.run(
        [exiftool, "-overwrite_original_in_place", "-tagsFromFile", str(original_file), str(output_file)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if proc.returncode != 0:
        if not quiet:
            err = (proc.stderr or proc.stdout or "").strip()
            print(f"Warning: exiftool metadata copy failed: {err}", file=sys.stderr)
        return False
    return True


def open_in_file_manager(target: Path) -> None:
    """Open a directory (or reveal a file's folder) in the OS file manager."""
    resolved = target.expanduser().resolve()
    system = platform.system()
    if system == "Windows":
        if resolved.is_file():
            subprocess.Popen(["explorer", f"/select,{resolved}"])
        else:
            os.startfile(str(resolved))  # type: ignore[attr-defined]
    elif system == "Darwin":
        if resolved.is_file():
            subprocess.Popen(["open", "-R", str(resolved)])
        else:
            subprocess.Popen(["open", str(resolved)])
    else:
        folder = resolved if resolved.is_dir() else resolved.parent
        subprocess.Popen(["xdg-open", str(folder)])


def grab_clipboard_image(dest_png: Path) -> bool:
    """Save the current system clipboard image to dest_png. Returns True on success."""
    system = platform.system()
    if system == "Windows":
        ps = shutil.which("pwsh") or shutil.which("powershell")
        if not ps:
            raise SystemExit("Error: PowerShell not found to read Windows clipboard.")
        # Avoid injection by passing path via env var
        env = os.environ.copy()
        env["UPSCAYL_CLIP_OUT"] = str(dest_png)
        script = (
            "Add-Type -AssemblyName System.Windows.Forms; "
            "Add-Type -AssemblyName System.Drawing; "
            "$img = [System.Windows.Forms.Clipboard]::GetImage(); "
            "if ($null -eq $img) { exit 2 }; "
            "$img.Save($env:UPSCAYL_CLIP_OUT, [System.Drawing.Imaging.ImageFormat]::Png); "
            "$img.Dispose()"
        )
        proc = subprocess.run([ps, "-NoProfile", "-STA", "-Command", script], env=env, capture_output=True, text=True)
        return proc.returncode == 0 and dest_png.is_file()

    if system == "Darwin":
        if shutil.which("pngpaste"):
            proc = subprocess.run(["pngpaste", str(dest_png)], capture_output=True)
            return proc.returncode == 0 and dest_png.is_file()
        script = (
            f'set outFile to POSIX file "{dest_png}"\n'
            "try\n"
            "  set imgData to the clipboard as «class PNGf»\n"
            "  set f to open for access outFile with write permission\n"
            "  set eof of f to 0\n"
            "  write imgData to f\n"
            "  close access f\n"
            "on error\n"
            "  error number 1\n"
            "end try"
        )
        proc = subprocess.run(["osascript", "-e", script], capture_output=True)
        return proc.returncode == 0 and dest_png.is_file()

    # Linux (Wayland wl-paste or X11 xclip)
    if shutil.which("wl-paste"):
        proc = subprocess.run(["wl-paste", "--type", "image/png"], capture_output=True)
        if proc.returncode == 0 and proc.stdout:
            dest_png.write_bytes(proc.stdout)
            return True
    if shutil.which("xclip"):
        proc = subprocess.run(["xclip", "-selection", "clipboard", "-t", "image/png", "-o"], capture_output=True)
        if proc.returncode == 0 and proc.stdout:
            dest_png.write_bytes(proc.stdout)
            return True
    return False


def put_clipboard_image(image_path: Path) -> bool:
    """Copy an image file onto the system clipboard."""
    system = platform.system()
    if system == "Windows":
        ps = shutil.which("pwsh") or shutil.which("powershell")
        if not ps:
            return False
        env = os.environ.copy()
        env["UPSCAYL_CLIP_IN"] = str(image_path)
        script = (
            "Add-Type -AssemblyName System.Windows.Forms; "
            "Add-Type -AssemblyName System.Drawing; "
            "$img = [System.Drawing.Image]::FromFile($env:UPSCAYL_CLIP_IN); "
            "[System.Windows.Forms.Clipboard]::SetImage($img); "
            "$img.Dispose()"
        )
        proc = subprocess.run([ps, "-NoProfile", "-STA", "-Command", script], env=env, capture_output=True)
        return proc.returncode == 0

    if system == "Darwin":
        script = f'set the clipboard to (read (POSIX file "{image_path}") as «class PNGf»)'
        return subprocess.run(["osascript", "-e", script], capture_output=True).returncode == 0

    if shutil.which("wl-copy"):
        with image_path.open("rb") as f:
            return subprocess.run(["wl-copy", "--type", "image/png"], stdin=f, capture_output=True).returncode == 0
    if shutil.which("xclip"):
        return (
            subprocess.run(
                ["xclip", "-selection", "clipboard", "-t", "image/png", "-i", str(image_path)], capture_output=True
            ).returncode
            == 0
        )
    return False


# ---------------------------------------------------------------------------
# Core upscayl-bin execution engine
# ---------------------------------------------------------------------------


def build_upscayl_cmd(
    bin_path: Path,
    input_path: Path,
    output_path: Path,
    model: ModelInfo,
    *,
    scale: int | None = None,
    model_scale: int | None = None,
    resize: str | None = None,
    width: str | None = None,
    fmt: str | None = None,
    compression: int | None = None,
    tile_size: int | None = None,
    gpu: str | None = None,
    threads: str | None = None,
    tta: bool = False,
    verbose: bool = False,
) -> list[str]:
    cmd = [
        str(bin_path),
        "-i",
        str(input_path),
        "-o",
        str(output_path),
        "-m",
        str(model.directory),
        "-n",
        model.name,
        "-z",
        str(model_scale if model_scale is not None else model.native_scale),
    ]
    if resize:
        cmd.extend(["-r", resize])
    elif width:
        cmd.extend(["-w", str(width)])
    elif scale is not None:
        cmd.extend(["-s", str(scale)])

    if fmt:
        cmd.extend(["-f", fmt])
    if compression is not None:
        cmd.extend(["-c", str(compression)])
    if tile_size is not None and tile_size != 0:
        cmd.extend(["-t", str(tile_size)])
    if gpu is not None and str(gpu).lower() != "auto":
        cmd.extend(["-g", str(gpu)])
    if threads:
        cmd.extend(["-j", str(threads)])
    if tta:
        cmd.append("-x")
    if verbose:
        cmd.append("-v")
    return cmd


def run_upscayl_pass(
    cmd: list[str],
    *,
    label: str = "",
    verbose: bool = False,
    quiet: bool = False,
) -> float:
    """Execute upscayl-bin with live progress rendering and return elapsed seconds."""
    start = time.perf_counter()
    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
        bufsize=1,
    )

    pct_re = re.compile(r"^\s*(\d+(?:\.\d+)?)%?\s*$")
    captured_errors: list[str] = []
    last_pct = ""
    is_tty = sys.stdout.isatty()

    assert proc.stdout is not None
    for raw_line in proc.stdout:
        line = raw_line.strip()
        if not line:
            continue
        if verbose:
            print(line)
            continue

        m = pct_re.match(line)
        if m:
            pct_val = float(m.group(1))
            if 0.0 <= pct_val <= 100.0:
                last_pct = f"{pct_val:5.1f}%"
                if not quiet and is_tty:
                    prefix = f"{label} " if label else ""
                    sys.stdout.write(f"\r{prefix}[{last_pct}]")
                    sys.stdout.flush()
                continue

        if not line.startswith("[") and "Upscayled Successfully" not in line:
            captured_errors.append(line)

    returncode = proc.wait()
    elapsed = time.perf_counter() - start

    if not verbose and not quiet and is_tty and last_pct:
        prefix = f"{label} " if label else ""
        sys.stdout.write(f"\r{prefix}[100.0%] ({elapsed:.2f}s)\n")
        sys.stdout.flush()

    if returncode != 0:
        detail = "\n".join(captured_errors[-10:]) if captured_errors else "(no error output)"
        raise RuntimeError(f"upscayl-bin exited with code {returncode}:\n{detail}")

    return elapsed


def infer_format(output_path: Path | None, explicit_fmt: str | None, cfg: dict[str, Any]) -> str:
    if explicit_fmt:
        fmt = explicit_fmt.lower().lstrip(".")
        if fmt == "jpeg":
            fmt = "jpg"
        if fmt not in VALID_FORMATS:
            raise SystemExit(f"Error: Unsupported format '{explicit_fmt}'. Choose from: png, jpg, webp.")
        return fmt
    if output_path and output_path.suffix:
        ext = output_path.suffix.lower().lstrip(".")
        if ext == "jpeg":
            ext = "jpg"
        if ext in VALID_FORMATS:
            return ext
    cfg_fmt = effective_opt(None, None, cfg, "format", "png")
    return str(cfg_fmt)


def default_output_for_file(
    input_file: Path,
    model: ModelInfo,
    scale: int,
    double: bool,
    fmt: str,
    width: str | None = None,
    output_dir: Path | None = None,
) -> Path:
    if width:
        tag = f"_upscayl_{width}px_{model.name}"
    else:
        effective_scale = scale * scale if double else scale
        tag = f"_upscayl_{effective_scale}x_{model.name}"
    target_dir = output_dir if output_dir else input_file.parent
    return target_dir / f"{input_file.stem}{tag}.{fmt}"


def collect_images(folder: Path, recursive: bool, exts: set[str] | None = None) -> list[Path]:
    allowed = exts if exts else IMAGE_EXTENSIONS
    it: Iterable[Path] = folder.rglob("*") if recursive else folder.iterdir()
    return sorted(p for p in it if p.is_file() and p.suffix.lower() in allowed)


def check_windows_path_length(output_file: Path, quiet: bool = False) -> None:
    if platform.system() == "Windows" and len(str(output_file.resolve())) >= 255 and not quiet:
        print(
            f"Warning: Output path is {len(str(output_file.resolve()))} chars (>=255); "
            "Windows MAX_PATH limits may apply. Consider a shorter -o path.",
            file=sys.stderr,
        )


def resolve_runtime_settings(args: argparse.Namespace, cfg: dict[str, Any]) -> dict[str, Any]:
    cli_comp = getattr(args, "compression", None)
    cli_qual = getattr(args, "quality", None)
    if cli_comp is not None and cli_qual is not None:
        raise SystemExit("Error: Pass either --compression (-c) or --quality, not both.")
    if cli_comp is not None and not (0 <= cli_comp <= 100):
        raise SystemExit("Error: --compression must be between 0 (best quality) and 100 (max compression).")
    if cli_qual is not None:
        if not (0 <= cli_qual <= 100):
            raise SystemExit("Error: --quality must be between 0 (lowest) and 100 (best).")
        cli_comp = 100 - cli_qual

    return {
        "scale": int(effective_opt(getattr(args, "scale", None), None, cfg, "scale", 4)),
        "model_scale": getattr(args, "model_scale", None),
        "resize": getattr(args, "resize", None),
        "width": effective_opt(getattr(args, "width", None), None, cfg, "custom_width", None),
        "compression": effective_opt(cli_comp, None, cfg, "compression", None),
        "tile_size": effective_opt(getattr(args, "tile_size", None), None, cfg, "tile_size", None),
        "gpu": effective_opt(getattr(args, "gpu", None), "UPSCAYL_GPU", cfg, "gpu", None),
        "threads": effective_opt(getattr(args, "threads", None), None, cfg, "threads", None),
        "tta": bool(getattr(args, "tta", False) or effective_opt(None, None, cfg, "tta", False)),
        "copy_metadata": bool(
            getattr(args, "copy_metadata", False) or effective_opt(None, None, cfg, "copy_metadata", False)
        ),
        "overwrite": bool(getattr(args, "overwrite", False) or effective_opt(None, None, cfg, "overwrite", False)),
        "output_dir": effective_opt(None, None, cfg, "output_dir", None),
    }


def upscale_single_file(
    bin_path: Path,
    input_file: Path,
    output_file: Path,
    model: ModelInfo,
    settings: dict[str, Any],
    fmt: str,
    *,
    double: bool = False,
    model2: ModelInfo | None = None,
    dry_run: bool = False,
    verbose: bool = False,
    quiet: bool = False,
    label: str = "",
) -> float:
    if output_file.exists() and not settings["overwrite"] and not dry_run:
        raise SystemExit(
            f"Error: Output already exists: {output_file}\n"
            "Pass --overwrite (-y) to replace it, or choose a different -o path."
        )

    check_windows_path_length(output_file, quiet=quiet)

    if not dry_run:
        output_file.parent.mkdir(parents=True, exist_ok=True)

    if not double:
        cmd = build_upscayl_cmd(
            bin_path,
            input_file,
            output_file,
            model,
            scale=settings["scale"],
            model_scale=settings["model_scale"],
            resize=settings["resize"],
            width=settings["width"],
            fmt=fmt,
            compression=settings["compression"],
            tile_size=settings["tile_size"],
            gpu=settings["gpu"],
            threads=settings["threads"],
            tta=settings["tta"],
            verbose=verbose,
        )
        if dry_run:
            print("DRY RUN:", subprocess.list2cmdline(cmd))
            return 0.0
        elapsed = run_upscayl_pass(cmd, label=label, verbose=verbose, quiet=quiet)
    else:
        second_model = model2 or model
        with tempfile.TemporaryDirectory(prefix="upscayl-double-") as td:
            mid_file = Path(td) / "pass1.png"
            cmd1 = build_upscayl_cmd(
                bin_path,
                input_file,
                mid_file,
                model,
                scale=settings["scale"],
                model_scale=settings["model_scale"],
                fmt="png",
                tile_size=settings["tile_size"],
                gpu=settings["gpu"],
                threads=settings["threads"],
                tta=False,  # Matches Upscayl Desktop: TTA & compression on final pass
                verbose=verbose,
            )
            cmd2 = build_upscayl_cmd(
                bin_path,
                mid_file,
                output_file,
                second_model,
                scale=settings["scale"],
                model_scale=None if model2 else settings["model_scale"],
                resize=settings["resize"],
                width=settings["width"],
                fmt=fmt,
                compression=settings["compression"],
                tile_size=settings["tile_size"],
                gpu=settings["gpu"],
                threads=settings["threads"],
                tta=settings["tta"],
                verbose=verbose,
            )
            if dry_run:
                print("DRY RUN (Pass 1/2):", subprocess.list2cmdline(cmd1))
                print("DRY RUN (Pass 2/2):", subprocess.list2cmdline(cmd2))
                return 0.0
            t1 = run_upscayl_pass(cmd1, label=f"{label} (pass 1/2)".strip(), verbose=verbose, quiet=quiet)
            t2 = run_upscayl_pass(cmd2, label=f"{label} (pass 2/2)".strip(), verbose=verbose, quiet=quiet)
            elapsed = t1 + t2

    if not dry_run and settings["copy_metadata"] and output_file.is_file():
        copy_image_metadata(input_file, output_file, quiet=quiet)

    return elapsed


# ---------------------------------------------------------------------------
# Subcommand handlers
# ---------------------------------------------------------------------------


def _require_bin_and_models(args: argparse.Namespace, cfg: dict[str, Any]) -> tuple[Path, list[ModelInfo]]:
    bin_path = find_upscayl_bin(getattr(args, "bin", None), cfg)
    if not bin_path:
        raise SystemExit(
            "Error: Could not locate upscayl-bin.\n"
            "Install Upscayl Desktop, run inside a cloned Upscayl repo, or set UPSCAYL_BIN / --bin."
        )
    models = discover_models(bin_path, getattr(args, "models_dir", None), cfg)
    if not models:
        raise SystemExit("Error: No valid NCNN models (.param + .bin) found. Pass --models-dir.")
    return bin_path, models


def cmd_upscale(args: argparse.Namespace) -> int:
    cfg = load_config()
    bin_path, models = _require_bin_and_models(args, cfg)
    model = resolve_model(args.model, models) if args.model else pick_default_model(models, cfg)
    settings = resolve_runtime_settings(args, cfg)

    input_path = Path(args.input).expanduser()
    if not input_path.exists():
        raise SystemExit(f"Error: Input path does not exist: {input_path}")

    if input_path.is_dir():
        return _run_batch(bin_path, input_path, model, settings, args, cfg, native=False, skip_existing=False, exts=None)

    default_out_dir = Path(settings["output_dir"]).expanduser() if settings["output_dir"] else None
    if args.output:
        out_arg = Path(args.output).expanduser()
        if out_arg.is_dir() or str(args.output).endswith(("/", "\\")):
            fmt = infer_format(None, args.format, cfg)
            output_file = default_output_for_file(
                input_path, model, settings["scale"], args.double, fmt, settings["width"], out_arg
            )
        else:
            fmt = infer_format(out_arg, args.format, cfg)
            output_file = out_arg
    else:
        fmt = infer_format(None, args.format, cfg)
        output_file = default_output_for_file(
            input_path, model, settings["scale"], args.double, fmt, settings["width"], default_out_dir
        )

    if not args.quiet:
        mode = "Double Upscayl" if args.double else "Upscayl"
        print(f"{mode}: {input_path.name} -> {output_file}  [model={model.name} ({model.source})]")

    elapsed = upscale_single_file(
        bin_path,
        input_path,
        output_file,
        model,
        settings,
        fmt,
        double=args.double,
        dry_run=args.dry_run,
        verbose=args.verbose,
        quiet=args.quiet,
        label=input_path.name,
    )
    if not args.dry_run:
        record_last_output(output_file)
        if not args.quiet:
            size_kb = output_file.stat().st_size / 1024 if output_file.exists() else 0
            print(f"Done in {elapsed:.2f}s -> {output_file} ({size_kb:.1f} KB)")
        if args.open:
            open_in_file_manager(output_file)
    return 0


def cmd_double(args: argparse.Namespace) -> int:
    cfg = load_config()
    bin_path, models = _require_bin_and_models(args, cfg)
    model = resolve_model(args.model, models) if args.model else pick_default_model(models, cfg)
    model2 = resolve_model(args.model2, models) if args.model2 else None
    settings = resolve_runtime_settings(args, cfg)

    input_file = Path(args.input).expanduser()
    if not input_file.is_file():
        raise SystemExit(f"Error: Input image does not exist: {input_file}")

    default_out_dir = Path(settings["output_dir"]).expanduser() if settings["output_dir"] else None
    if args.output:
        out_arg = Path(args.output).expanduser()
        if out_arg.is_dir() or str(args.output).endswith(("/", "\\")):
            fmt = infer_format(None, args.format, cfg)
            output_file = default_output_for_file(
                input_file, model, settings["scale"], True, fmt, settings["width"], out_arg
            )
        else:
            fmt = infer_format(out_arg, args.format, cfg)
            output_file = out_arg
    else:
        fmt = infer_format(None, args.format, cfg)
        output_file = default_output_for_file(
            input_file, model, settings["scale"], True, fmt, settings["width"], default_out_dir
        )

    if not args.quiet:
        m_desc = f"{model.name} -> {model2.name}" if model2 else model.name
        print(f"Double Upscayl: {input_file.name} -> {output_file}  [model={m_desc}]")

    elapsed = upscale_single_file(
        bin_path,
        input_file,
        output_file,
        model,
        settings,
        fmt,
        double=True,
        model2=model2,
        dry_run=args.dry_run,
        verbose=args.verbose,
        quiet=args.quiet,
        label=input_file.name,
    )
    if not args.dry_run:
        record_last_output(output_file)
        if not args.quiet:
            size_kb = output_file.stat().st_size / 1024 if output_file.exists() else 0
            print(f"Done in {elapsed:.2f}s -> {output_file} ({size_kb:.1f} KB)")
        if args.open:
            open_in_file_manager(output_file)
    return 0


def _run_batch(
    bin_path: Path,
    input_dir: Path,
    model: ModelInfo,
    settings: dict[str, Any],
    args: argparse.Namespace,
    cfg: dict[str, Any],
    *,
    native: bool,
    skip_existing: bool,
    exts: set[str] | None,
) -> int:
    fmt = infer_format(None, args.format, cfg)
    width = settings["width"]
    scale = settings["scale"]
    default_folder_name = f"upscayl_{fmt}_{model.name}_{f'{width}px' if width else f'{scale}x'}"

    if args.output:
        out_root = Path(args.output).expanduser()
    elif settings["output_dir"]:
        out_root = Path(settings["output_dir"]).expanduser() / default_folder_name
    else:
        out_root = input_dir / default_folder_name

    # Native upscayl-bin folder mode (fastest for flat folders without --double/--recursive/--ext)
    if native and not args.recursive and not args.double and not exts and not skip_existing:
        if not args.dry_run:
            out_root.mkdir(parents=True, exist_ok=True)
        cmd = build_upscayl_cmd(
            bin_path,
            input_dir,
            out_root,
            model,
            scale=scale,
            model_scale=settings["model_scale"],
            resize=settings["resize"],
            width=width,
            fmt=fmt,
            compression=settings["compression"],
            tile_size=settings["tile_size"],
            gpu=settings["gpu"],
            threads=settings["threads"],
            tta=settings["tta"],
            verbose=args.verbose,
        )
        if args.dry_run:
            print("DRY RUN (native batch):", subprocess.list2cmdline(cmd))
            return 0
        if not args.quiet:
            print(f"Batch Upscayl (native): {input_dir} -> {out_root}  [model={model.name}]")
        elapsed = run_upscayl_pass(cmd, label="Batch", verbose=args.verbose, quiet=args.quiet)
        if settings["copy_metadata"]:
            for orig in collect_images(input_dir, recursive=False):
                out_f = out_root / f"{orig.stem}.{fmt}"
                if out_f.is_file():
                    copy_image_metadata(orig, out_f, quiet=args.quiet)
        record_last_output(out_root)
        if not args.quiet:
            print(f"Batch complete in {elapsed:.2f}s -> {out_root}")
        if args.open:
            open_in_file_manager(out_root)
        return 0

    images = collect_images(input_dir, recursive=args.recursive, exts=exts)
    # Exclude images inside out_root if out_root is nested inside input_dir
    try:
        resolved_out = out_root.resolve()
        images = [p for p in images if resolved_out not in p.resolve().parents]
    except OSError:
        pass

    if not images:
        raise SystemExit(f"Error: No supported images found in {input_dir}")

    if not args.quiet:
        print(f"Batch upscaling {len(images)} image(s) with {model.name} -> {out_root}")

    total_elapsed = 0.0
    processed = 0
    skipped = 0
    for idx, img in enumerate(images, start=1):
        rel = img.relative_to(input_dir)
        out_file = (out_root / rel).with_suffix(f".{fmt}")
        if out_file.exists() and skip_existing and not settings["overwrite"]:
            skipped += 1
            if not args.quiet:
                print(f"[{idx}/{len(images)}] Skipping existing: {rel}")
            continue
        label = f"[{idx}/{len(images)}] {rel}"
        elapsed = upscale_single_file(
            bin_path,
            img,
            out_file,
            model,
            settings,
            fmt,
            double=args.double,
            dry_run=args.dry_run,
            verbose=args.verbose,
            quiet=args.quiet,
            label=label,
        )
        total_elapsed += elapsed
        processed += 1
        if not args.dry_run and not args.quiet and not sys.stdout.isatty():
            print(f"{label} -> {out_file} ({elapsed:.2f}s)")

    if not args.dry_run:
        record_last_output(out_root)
        if not args.quiet:
            skip_note = f", {skipped} skipped" if skipped else ""
            print(f"Batch complete: {processed} upscaled{skip_note} in {total_elapsed:.2f}s -> {out_root}")
        if args.open:
            open_in_file_manager(out_root)
    return 0


def cmd_batch(args: argparse.Namespace) -> int:
    cfg = load_config()
    bin_path, models = _require_bin_and_models(args, cfg)
    model = resolve_model(args.model, models) if args.model else pick_default_model(models, cfg)
    settings = resolve_runtime_settings(args, cfg)

    input_dir = Path(args.folder).expanduser()
    if not input_dir.is_dir():
        raise SystemExit(f"Error: Input folder does not exist: {input_dir}")

    exts = None
    if args.ext:
        exts = {f".{e.lower().lstrip('.')}" for e in args.ext}

    return _run_batch(
        bin_path,
        input_dir,
        model,
        settings,
        args,
        cfg,
        native=args.native,
        skip_existing=args.skip_existing,
        exts=exts,
    )


def cmd_paste(args: argparse.Namespace) -> int:
    cfg = load_config()
    bin_path, models = _require_bin_and_models(args, cfg)
    model = resolve_model(args.model, models) if args.model else pick_default_model(models, cfg)
    settings = resolve_runtime_settings(args, cfg)

    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    default_out_dir = Path(settings["output_dir"]).expanduser() if settings["output_dir"] else Path.cwd()

    if args.output:
        out_arg = Path(args.output).expanduser()
        if out_arg.is_dir() or str(args.output).endswith(("/", "\\")):
            fmt = infer_format(None, args.format, cfg)
            output_file = out_arg / f"clipboard_{stamp}_upscayl_{model.name}.{fmt}"
        else:
            fmt = infer_format(out_arg, args.format, cfg)
            output_file = out_arg
    else:
        fmt = infer_format(None, args.format, cfg)
        output_file = default_out_dir / f"clipboard_{stamp}_upscayl_{model.name}.{fmt}"

    with tempfile.TemporaryDirectory(prefix="upscayl-paste-") as td:
        clip_in = Path(td) / f"clipboard_{stamp}.png"
        if not args.dry_run:
            if not grab_clipboard_image(clip_in):
                raise SystemExit(
                    "Error: No image found on the system clipboard.\n"
                    "Copy an image or take a screenshot first, then run `upscayl paste`."
                )
            info = read_image_info(clip_in)
            if not args.quiet:
                dims = f"{info['width']}x{info['height']}" if info["width"] else "unknown size"
                print(f"Clipboard image ({dims}) -> {output_file}  [model={model.name}]")

        elapsed = upscale_single_file(
            bin_path,
            clip_in,
            output_file,
            model,
            settings,
            fmt,
            double=args.double,
            dry_run=args.dry_run,
            verbose=args.verbose,
            quiet=args.quiet,
            label="clipboard",
        )

    if not args.dry_run:
        record_last_output(output_file)
        if not args.quiet:
            size_kb = output_file.stat().st_size / 1024 if output_file.exists() else 0
            print(f"Done in {elapsed:.2f}s -> {output_file} ({size_kb:.1f} KB)")
        if args.copy_back:
            ok = put_clipboard_image(output_file)
            if not args.quiet:
                print("Copied upscaled image back to clipboard." if ok else "Warning: Failed to copy back to clipboard.")
        if args.open:
            open_in_file_manager(output_file)
    return 0


def cmd_compare(args: argparse.Namespace) -> int:
    cfg = load_config()
    bin_path, all_models = _require_bin_and_models(args, cfg)
    settings = resolve_runtime_settings(args, cfg)

    input_file = Path(args.input).expanduser()
    if not input_file.is_file():
        raise SystemExit(f"Error: Input image does not exist: {input_file}")

    if args.all:
        selected = list(all_models)
    elif args.all_custom:
        selected = [m for m in all_models if m.source == "custom"]
    elif args.all_builtin:
        selected = [m for m in all_models if m.source == "built-in"]
    elif args.models:
        selected = [resolve_model(name, all_models) for name in args.models]
    else:
        raise SystemExit("Error: Specify --models <m1> <m2> ..., --all-custom, --all-builtin, or --all.")

    if not selected:
        raise SystemExit("Error: No models matched your selection.")

    fmt = infer_format(None, args.format, cfg)
    out_dir = (
        Path(args.output).expanduser()
        if args.output
        else input_file.parent / f"{input_file.stem}_compare"
    )
    if not args.dry_run:
        out_dir.mkdir(parents=True, exist_ok=True)

    results: list[tuple[str, str, float, Path]] = []
    for idx, model in enumerate(selected, start=1):
        out_file = out_dir / f"{input_file.stem}_{model.name}.{fmt}"
        label = f"[{idx}/{len(selected)}] {model.name}"
        elapsed = upscale_single_file(
            bin_path,
            input_file,
            out_file,
            model,
            settings,
            fmt,
            double=False,
            dry_run=args.dry_run,
            verbose=args.verbose,
            quiet=args.quiet,
            label=label,
        )
        results.append((model.name, model.source, elapsed, out_file))

    if not args.dry_run:
        record_last_output(out_dir)
        print(f"\nComparison outputs saved to: {out_dir}")
        name_w = max(len("MODEL"), *(len(r[0]) for r in results))
        print(f"{'MODEL':<{name_w}}  {'SOURCE':<8}  {'TIME':>8}  OUTPUT")
        print("-" * (name_w + 42))
        for name, source, elapsed, out_file in results:
            print(f"{name:<{name_w}}  {source:<8}  {elapsed:>7.2f}s  {out_file.name}")
        if args.open:
            open_in_file_manager(out_dir)
    return 0


def cmd_watch(args: argparse.Namespace) -> int:
    cfg = load_config()
    bin_path, models = _require_bin_and_models(args, cfg)
    model = resolve_model(args.model, models) if args.model else pick_default_model(models, cfg)
    settings = resolve_runtime_settings(args, cfg)

    watch_dir = Path(args.folder).expanduser()
    if not watch_dir.is_dir():
        raise SystemExit(f"Error: Watch folder does not exist: {watch_dir}")

    fmt = infer_format(None, args.format, cfg)
    out_dir = Path(args.output).expanduser() if args.output else watch_dir / f"upscayled_{model.name}"
    out_dir.mkdir(parents=True, exist_ok=True)
    resolved_out = out_dir.resolve()

    seen: set[Path] = set()
    if not args.existing:
        for p in collect_images(watch_dir, recursive=False):
            if resolved_out not in p.resolve().parents:
                seen.add(p.resolve())

    if not args.quiet:
        print(f"Watching {watch_dir} -> {out_dir}  [model={model.name}, interval={args.interval}s]")
        if not args.once:
            print("Press Ctrl+C to stop.")

    while True:
        current = [
            p.resolve()
            for p in collect_images(watch_dir, recursive=False)
            if resolved_out not in p.resolve().parents
        ]
        for img in current:
            if img in seen:
                continue
            # Wait briefly to avoid reading half-written files
            try:
                s1 = img.stat().st_size
                time.sleep(0.15)
                if not img.exists() or img.stat().st_size != s1 or s1 == 0:
                    continue
            except OSError:
                continue

            seen.add(img)
            out_file = out_dir / f"{img.stem}.{fmt}"
            if out_file.exists() and not settings["overwrite"]:
                if not args.quiet:
                    print(f"Skipping existing output: {out_file.name}")
                continue
            try:
                elapsed = upscale_single_file(
                    bin_path,
                    img,
                    out_file,
                    model,
                    settings,
                    fmt,
                    double=args.double,
                    dry_run=args.dry_run,
                    verbose=args.verbose,
                    quiet=args.quiet,
                    label=img.name,
                )
                if not args.dry_run:
                    record_last_output(out_file)
                    if not args.quiet:
                        print(f"Upscaled {img.name} -> {out_file.name} ({elapsed:.2f}s)")
            except RuntimeError as exc:
                print(f"Error upscaling {img.name}: {exc}", file=sys.stderr)

        if args.once:
            break
        time.sleep(args.interval)
    return 0


def cmd_models(args: argparse.Namespace) -> int:
    cfg = load_config()
    bin_path = find_upscayl_bin(args.bin, cfg)
    action = args.action or "list"

    if action == "add-dir":
        if not args.target:
            raise SystemExit("Error: Pass a directory path: `upscayl models add-dir <path>`.")
        target = Path(args.target).expanduser().resolve()
        if not target.is_dir():
            raise SystemExit(f"Error: Directory does not exist: {target}")
        if not _dir_has_models(target):
            print(f"Warning: No .param/.bin model pairs currently found in {target}. Saving anyway.")
        existing = [p for p in str(cfg.get("custom_models_dir", "")).split(os.pathsep) if p.strip()]
        if str(target) not in existing:
            existing.append(str(target))
        cfg["custom_models_dir"] = os.pathsep.join(existing)
        save_config(cfg)
        print(f"Added custom models directory: {target}")
        return 0

    models = discover_models(bin_path, args.models_dir, cfg)

    if action == "info":
        if not args.target:
            raise SystemExit("Error: Specify a model name: `upscayl models info <model>`.")
        m = resolve_model(args.target, models)
        meta = inspect_ncnn_model(m)
        digest = sha256_file(m.bin_path)
        payload = {**m.to_dict(), **meta, "sha256": digest}
        if args.json:
            print(json.dumps(payload, indent=2))
            return 0
        print(f"Model      : {m.name}")
        print(f"Source     : {m.source}")
        print(f"Scale      : {m.native_scale}x")
        print(f"Size       : {m.size_mb:.2f} MB ({m.size_bytes:,} bytes)")
        print(f"Precision  : {meta['precision']}")
        print(f"NCNN Graph : magic={meta['magic']}, layers={meta['layers']}, blobs={meta['blobs']}")
        print(f"Status     : {'VALID' if meta['valid'] else 'ISSUES: ' + '; '.join(meta['issues'])}")
        print(f"SHA-256    : {digest}")
        print(f"Files      : {m.bin_path}")
        print(f"             {m.param_path}")
        return 0 if meta["valid"] else 1

    if action == "verify":
        if not models:
            print("No models found.")
            return 1
        all_ok = True
        report = []
        for m in models:
            meta = inspect_ncnn_model(m)
            if not meta["valid"]:
                all_ok = False
            report.append({"name": m.name, "source": m.source, **meta})
        if args.json:
            print(json.dumps(report, indent=2))
            return 0 if all_ok else 1
        name_w = max(len("MODEL"), *(len(r["name"]) for r in report))
        print(f"{'MODEL':<{name_w}}  {'SOURCE':<8}  {'PREC':<6}  {'LAYERS':>6}  STATUS")
        print("-" * (name_w + 36))
        for r in report:
            status = "OK" if r["valid"] else "FAIL: " + "; ".join(r["issues"])
            print(f"{r['name']:<{name_w}}  {r['source']:<8}  {r['precision']:<6}  {r['layers']:>6}  {status}")
        return 0 if all_ok else 1

    if action == "remove":
        if not args.target:
            raise SystemExit("Error: Specify a custom model name: `upscayl models remove <model>`.")
        m = resolve_model(args.target, models)
        if m.source == "built-in":
            raise SystemExit(f"Error: Refusing to delete built-in model '{m.name}' in {m.directory}.")
        if not args.yes:
            raise SystemExit(
                f"Refusing to delete custom model '{m.name}' without confirmation.\n"
                f"Re-run with --yes (-y) to delete:\n  {m.bin_path}\n  {m.param_path}"
            )
        m.bin_path.unlink(missing_ok=True)
        m.param_path.unlink(missing_ok=True)
        print(f"Removed custom model: {m.name} ({m.directory})")
        return 0

    # Default action: list (or duplicates)
    if args.source != "all":
        models = [m for m in models if m.source == args.source]

    check_dups = args.check_duplicates or action == "duplicates"
    duplicates: dict[Path, list[str]] = {}
    if check_dups and models:
        by_hash: dict[str, list[ModelInfo]] = {}
        for m in models:
            by_hash.setdefault(sha256_file(m.bin_path), []).append(m)
        for group in by_hash.values():
            if len(group) > 1:
                for m in group:
                    duplicates[m.bin_path] = [f"{o.source}:{o.name}" for o in group if o.bin_path != m.bin_path]

    if action == "duplicates":
        models = [m for m in models if m.bin_path in duplicates]

    if args.json:
        payload = []
        for m in models:
            item = m.to_dict()
            if check_dups:
                item["duplicates"] = duplicates.get(m.bin_path, [])
            payload.append(item)
        print(json.dumps(payload, indent=2))
        return 0

    if not models:
        print("No duplicate models found." if action == "duplicates" else "No models found.")
        return 0 if action == "duplicates" else 1

    name_w = max(len("MODEL"), *(len(m.name) for m in models))
    src_w = max(len("SOURCE"), *(len(m.source) for m in models))
    header = f"{'MODEL':<{name_w}}  {'SOURCE':<{src_w}}  {'SCALE':<5}  {'SIZE':>8}  DIRECTORY"
    print(header)
    print("-" * len(header))
    for m in models:
        dup_note = f"  [DUPLICATE of {', '.join(duplicates[m.bin_path])}]" if m.bin_path in duplicates else ""
        print(
            f"{m.name:<{name_w}}  {m.source:<{src_w}}  {m.native_scale}x     "
            f"{m.size_mb:>6.1f}MB  {m.directory}{dup_note}"
        )
    print(f"\nTotal: {len(models)} model(s)")
    return 0


def cmd_config(args: argparse.Namespace) -> int:
    cfg = load_config()
    action = args.action or "show"

    if action == "path":
        print(CONFIG_PATH)
        return 0

    if action == "reset":
        if args.key:
            if args.key in cfg:
                del cfg[args.key]
                save_config(cfg)
                print(f"Reset '{args.key}'.")
            else:
                print(f"'{args.key}' was not set.")
        else:
            if CONFIG_PATH.exists():
                CONFIG_PATH.unlink()
            print(f"Reset all settings ({CONFIG_PATH} removed).")
        return 0

    if action == "get":
        if not args.key:
            raise SystemExit("Error: Specify a config key: `upscayl config get <key>`.")
        if args.key not in CONFIG_SCHEMA:
            raise SystemExit(f"Error: Unknown config key '{args.key}'.")
        val = cfg.get(args.key)
        print("" if val is None else val)
        return 0

    if action == "set":
        if not args.key or args.value is None:
            raise SystemExit("Error: Usage: `upscayl config set <key> <value>`.")
        parsed = parse_config_value(args.key, args.value)
        cfg[args.key] = parsed
        save_config(cfg)
        print(f"Set {args.key} = {parsed!r}  ({CONFIG_PATH})")
        return 0

    # show
    if args.json:
        print(json.dumps(cfg, indent=2))
        return 0
    print(f"Config file: {CONFIG_PATH}")
    key_w = max(len(k) for k in CONFIG_SCHEMA)
    for key in sorted(CONFIG_SCHEMA):
        _, desc = CONFIG_SCHEMA[key]
        val = cfg.get(key, "<default>")
        print(f"  {key:<{key_w}} = {val!s:<18} # {desc}")
    return 0


def cmd_info(args: argparse.Namespace) -> int:
    p = Path(args.image).expanduser()
    if not p.is_file():
        raise SystemExit(f"Error: Image file does not exist: {p}")
    info = read_image_info(p)
    w, h = info["width"], info["height"]
    projections: dict[str, str] = {}
    if w and h:
        for mult in (2, 3, 4, 16):
            label = "16x (double 4x)" if mult == 16 else f"{mult}x"
            projections[label] = f"{w * mult}x{h * mult} ({(w * mult * h * mult) / 1_000_000:.1f} MP)"
    info["projected"] = projections

    if args.json:
        print(json.dumps(info, indent=2))
        return 0

    print(f"File       : {info['path']}")
    print(f"Format     : {info['format']}")
    print(f"Size       : {info['size_kb']:.1f} KB ({info['size_bytes']:,} bytes)")
    if w and h:
        print(f"Dimensions : {w}x{h} ({(w * h) / 1_000_000:.2f} MP)")
        print("Projected output sizes:")
        for label, val in projections.items():
            print(f"  {label:<16} -> {val}")
    else:
        print("Dimensions : could not parse header")
    return 0


def cmd_gpus(args: argparse.Namespace) -> int:
    cfg = load_config()
    bin_path = find_upscayl_bin(args.bin, cfg)
    if not bin_path:
        raise SystemExit("Error: Could not locate upscayl-bin.")
    models = discover_models(bin_path, args.models_dir, cfg)
    gpus = probe_gpus(bin_path, models)
    if args.json:
        print(json.dumps(gpus, indent=2))
        return 0
    if not gpus:
        print("No Vulkan GPUs detected (or upscayl-bin did not report any).")
        return 1
    print("Available Vulkan GPUs:")
    for g in gpus:
        print(f"  --gpu {g['id']}  {g['name']}")
    return 0


def cmd_open(args: argparse.Namespace) -> int:
    cfg = load_config()
    target_arg = args.target or "last"

    if target_arg == "last":
        state = load_state()
        last = state.get("last_output_path") or state.get("last_output_dir")
        if not last or not Path(last).exists():
            raise SystemExit("Error: No recent output folder recorded yet. Run an upscale first or pass a path.")
        target = Path(last)
    elif target_arg == "models":
        bin_path = find_upscayl_bin(args.bin, cfg)
        dirs = discover_model_dirs(bin_path, args.models_dir, cfg)
        custom = [d for src, d in dirs if src == "custom"]
        target = custom[0] if custom else (dirs[0][1] if dirs else Path.home() / ".upscayl_models")
    elif target_arg == "config":
        target = CONFIG_PATH if CONFIG_PATH.exists() else CONFIG_PATH.parent
    else:
        target = Path(target_arg).expanduser()
        if not target.exists():
            raise SystemExit(f"Error: Path does not exist: {target}")

    print(f"Opening: {target}")
    open_in_file_manager(target)
    return 0


def cmd_doctor(args: argparse.Namespace) -> int:
    cfg = load_config()
    bin_path = find_upscayl_bin(args.bin, cfg)
    dirs = discover_model_dirs(bin_path, args.models_dir, cfg)
    models = discover_models(bin_path, args.models_dir, cfg)
    gpus = probe_gpus(bin_path, models) if bin_path else []
    exiftool = shutil.which("exiftool")

    ok = True
    print(f"Upscayl CLI v{__version__}")
    print(f"  OS / Python  : {platform.system()} {platform.release()} / Python {sys.version.split()[0]}")
    print(f"  Config file  : {CONFIG_PATH} ({'exists' if CONFIG_PATH.is_file() else 'not created yet'})")
    if bin_path:
        print(f"  upscayl-bin  : OK  ({bin_path})")
    else:
        print("  upscayl-bin  : MISSING (install Upscayl Desktop or set UPSCAYL_BIN)")
        ok = False

    print(f"  exiftool     : {'OK  (' + exiftool + ')' if exiftool else 'optional (not on PATH; needed only for --copy-metadata)'}")

    if dirs:
        print("  Model dirs   :")
        for source, d in dirs:
            count = sum(1 for m in models if m.directory == d)
            print(f"    - [{source}] {d} ({count} model(s))")
    else:
        print("  Model dirs   : NONE FOUND")
        ok = False

    if gpus:
        print("  Vulkan GPUs  :")
        for g in gpus:
            print(f"    - [{g['id']}] {g['name']}")
    else:
        print("  Vulkan GPUs  : NONE DETECTED")
        ok = False

    print(f"  Total models : {len(models)}")
    return 0 if ok else 1


# ---------------------------------------------------------------------------
# Argument parser
# ---------------------------------------------------------------------------


def add_common_discovery_args(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--bin", help="Explicit path to upscayl-bin executable (or env UPSCAYL_BIN)")
    parser.add_argument(
        "--models-dir",
        action="append",
        help="Additional folder containing .param/.bin models (repeatable, or env UPSCAYL_MODELS_DIR)",
    )


def add_upscayl_processing_args(parser: argparse.ArgumentParser, *, include_double: bool = True) -> None:
    parser.add_argument("-n", "--model", help="Model name (run `upscayl models` to list; default: config/auto)")
    parser.add_argument("-s", "--scale", type=int, choices=[2, 3, 4], help="Output scale (2, 3, or 4; default: 4)")
    parser.add_argument("-z", "--model-scale", type=int, choices=[2, 3, 4], help="Override native model scale")
    parser.add_argument("-r", "--resize", help="Force output dimensions WxH[:filter], e.g. 1920x1080:mitchell")
    parser.add_argument("-w", "--width", help="Force output width W[:filter], e.g. 3840 (like Custom Output Width)")
    parser.add_argument("-f", "--format", choices=["png", "jpg", "jpeg", "webp"], help="Output image format")
    parser.add_argument(
        "-c", "--compression", type=int, help="Output compression 0-100 (0 = highest quality, 100 = max compression)"
    )
    parser.add_argument(
        "--quality", type=int, help="Output quality 0-100 (100 = highest quality; shorthand for -c (100 - quality))"
    )
    parser.add_argument("-t", "--tile-size", type=int, help="Tile size (0=auto, >=32; lower if GPU runs out of VRAM)")
    parser.add_argument("-g", "--gpu", help="Vulkan GPU ID (run `upscayl gpus`, or 'auto'; env UPSCAYL_GPU)")
    parser.add_argument("-j", "--threads", help="Thread counts load:proc:save (default: 1:2:2)")
    parser.add_argument("-x", "--tta", action="store_true", help="Enable TTA mode (higher quality, ~8x slower)")
    if include_double:
        parser.add_argument("--double", action="store_true", help="Double Upscayl (run two sequential passes)")
    parser.add_argument("--copy-metadata", action="store_true", help="Copy EXIF/XMP metadata via exiftool")
    parser.add_argument("--open", action="store_true", help="Open output folder in OS file manager when done")
    parser.add_argument("-y", "--overwrite", action="store_true", help="Overwrite existing output files")
    parser.add_argument("--dry-run", action="store_true", help="Print upscayl-bin commands without running")
    parser.add_argument("-v", "--verbose", action="store_true", help="Show raw upscayl-bin output")
    parser.add_argument("-q", "--quiet", action="store_true", help="Suppress progress output")
    add_common_discovery_args(parser)


def build_parser() -> tuple[argparse.ArgumentParser, Any]:
    parser = argparse.ArgumentParser(
        prog="upscayl",
        description="Upscayl CLI — Zero-dependency command-line interface for all Upscayl features.",
        epilog=(
            "Examples:\n"
            "  upscayl photo.jpg -n ultrasharp-4x --gpu 0\n"
            "  upscayl double tiny.png -n upscayl-standard-4x --model2 remacri-4x\n"
            "  upscayl batch ./frames -o ./frames_4x -n remacri-4x --recursive --skip-existing\n"
            "  upscayl paste -n ultrasharp-4x --copy-back\n"
            "  upscayl compare photo.jpg --all-custom --gpu 0\n"
            "  upscayl watch ./inbox -o ./upscayled -n upscayl-standard-4x\n"
            "  upscayl models verify\n"
            "  upscayl config set gpu 0\n"
            "  upscayl info photo.jpg\n"
            "  upscayl open last\n"
            "  upscayl doctor\n"
            "  upscayl help batch"
        ),
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("-V", "--version", action="version", version=f"Upscayl CLI {__version__}")

    subparsers = parser.add_subparsers(title="commands", dest="command", metavar="<command>", required=True)

    # --- upscale ---
    p_up = subparsers.add_parser("upscale", help="Upscale a single image (or folder)")
    p_up.add_argument("input", help="Input image file or directory")
    p_up.add_argument("-o", "--output", help="Output file or directory (default: next to input)")
    p_up.add_argument("--recursive", action="store_true", help="Recurse into subdirectories if input is a folder")
    add_upscayl_processing_args(p_up, include_double=True)
    p_up.set_defaults(func=cmd_upscale)

    # --- double ---
    p_dbl = subparsers.add_parser("double", help="Double Upscayl an image (two sequential passes, up to 16x)")
    p_dbl.add_argument("input", help="Input image file")
    p_dbl.add_argument("-o", "--output", help="Output file or directory")
    p_dbl.add_argument("--model2", help="Optional different model for the 2nd pass")
    add_upscayl_processing_args(p_dbl, include_double=False)
    p_dbl.set_defaults(func=cmd_double)

    # --- batch ---
    p_bat = subparsers.add_parser("batch", help="Batch upscale a folder of images")
    p_bat.add_argument("folder", help="Input folder containing images")
    p_bat.add_argument("-o", "--output", help="Output directory (default: upscayl_<fmt>_<model>_<scale>x)")
    p_bat.add_argument("--recursive", action="store_true", help="Recurse into subdirectories")
    p_bat.add_argument("--native", action="store_true", help="Use upscayl-bin native folder mode (fastest for flat folders)")
    p_bat.add_argument("--skip-existing", action="store_true", help="Skip images whose output already exists")
    p_bat.add_argument("--ext", nargs="+", help="Filter input extensions, e.g. --ext jpg png")
    add_upscayl_processing_args(p_bat, include_double=True)
    p_bat.set_defaults(func=cmd_batch)

    # --- paste ---
    p_pst = subparsers.add_parser("paste", help="Upscale an image directly from the system clipboard")
    p_pst.add_argument("-o", "--output", help="Output file or directory (default: clipboard_<timestamp> in cwd)")
    p_pst.add_argument("--copy-back", action="store_true", help="Copy the upscaled result back onto the clipboard")
    add_upscayl_processing_args(p_pst, include_double=True)
    p_pst.set_defaults(func=cmd_paste)

    # --- compare ---
    p_cmp = subparsers.add_parser("compare", help="Run multiple models on one image for side-by-side comparison")
    p_cmp.add_argument("input", help="Input image file")
    p_cmp.add_argument("-n", "--models", nargs="+", help="Model names to compare")
    p_cmp.add_argument("--all-custom", action="store_true", help="Compare all discovered custom models")
    p_cmp.add_argument("--all-builtin", action="store_true", help="Compare all discovered built-in models")
    p_cmp.add_argument("--all", action="store_true", help="Compare every discovered model")
    p_cmp.add_argument("-o", "--output", help="Output directory (default: <stem>_compare)")
    p_cmp.add_argument("-s", "--scale", type=int, choices=[2, 3, 4], help="Output scale (default: 4)")
    p_cmp.add_argument("-r", "--resize", help="Force output dimensions WxH[:filter]")
    p_cmp.add_argument("-w", "--width", help="Force output width W[:filter]")
    p_cmp.add_argument("-f", "--format", choices=["png", "jpg", "jpeg", "webp"], help="Output format")
    p_cmp.add_argument(
        "-c", "--compression", type=int, help="Output compression 0-100 (0 = highest quality, 100 = max compression)"
    )
    p_cmp.add_argument(
        "--quality", type=int, help="Output quality 0-100 (100 = highest quality; shorthand for -c (100 - quality))"
    )
    p_cmp.add_argument("-t", "--tile-size", type=int, help="Tile size (0=auto, >=32)")
    p_cmp.add_argument("-g", "--gpu", help="Vulkan GPU ID (run `upscayl gpus`)")
    p_cmp.add_argument("-j", "--threads", help="Thread counts load:proc:save")
    p_cmp.add_argument("-x", "--tta", action="store_true", help="Enable TTA mode")
    p_cmp.add_argument("--copy-metadata", action="store_true", help="Copy EXIF/XMP metadata via exiftool")
    p_cmp.add_argument("--open", action="store_true", help="Open comparison folder when done")
    p_cmp.add_argument("-y", "--overwrite", action="store_true", help="Overwrite existing output files")
    p_cmp.add_argument("--dry-run", action="store_true", help="Print commands without running")
    p_cmp.add_argument("-v", "--verbose", action="store_true", help="Show raw upscayl-bin output")
    p_cmp.add_argument("-q", "--quiet", action="store_true", help="Suppress progress output")
    add_common_discovery_args(p_cmp)
    p_cmp.set_defaults(func=cmd_compare)

    # --- watch ---
    p_wch = subparsers.add_parser("watch", help="Watch a folder and auto-upscale newly added images")
    p_wch.add_argument("folder", help="Folder to watch for new images")
    p_wch.add_argument("-o", "--output", help="Output directory (default: <folder>/upscayled_<model>)")
    p_wch.add_argument("--interval", type=float, default=2.0, help="Polling interval in seconds (default: 2.0)")
    p_wch.add_argument("--existing", action="store_true", help="Also upscale images already in the folder on start")
    p_wch.add_argument("--once", action="store_true", help="Scan once and exit (useful for cron/scheduled tasks)")
    add_upscayl_processing_args(p_wch, include_double=True)
    p_wch.set_defaults(func=cmd_watch)

    # --- models ---
    p_mod = subparsers.add_parser(
        "models",
        help="Manage models: list (default), info <name>, verify, duplicates, add-dir <dir>, remove <name>",
    )
    p_mod.add_argument(
        "action",
        nargs="?",
        choices=["list", "info", "verify", "duplicates", "add-dir", "remove"],
        default="list",
        help="Action to perform (default: list)",
    )
    p_mod.add_argument("target", nargs="?", help="Model name (for info/remove) or directory path (for add-dir)")
    p_mod.add_argument("--source", choices=["all", "built-in", "custom"], default="all", help="Filter by model source")
    p_mod.add_argument("--check-duplicates", action="store_true", help="Flag identical SHA-256 .bin models")
    p_mod.add_argument("-y", "--yes", action="store_true", help="Confirm destructive actions like `models remove`")
    p_mod.add_argument("--json", action="store_true", help="Output machine-readable JSON")
    add_common_discovery_args(p_mod)
    p_mod.set_defaults(func=cmd_models)

    # --- config ---
    p_cfg = subparsers.add_parser(
        "config",
        help="Manage persistent default settings (~/.upscayl-cli.json): show, get, set, reset, path",
    )
    p_cfg.add_argument("action", nargs="?", choices=["show", "get", "set", "reset", "path"], default="show")
    p_cfg.add_argument("key", nargs="?", help="Setting key")
    p_cfg.add_argument("value", nargs="?", help="Setting value (for `config set`)")
    p_cfg.add_argument("--json", action="store_true", help="Output machine-readable JSON")
    p_cfg.set_defaults(func=cmd_config)

    # --- info ---
    p_inf = subparsers.add_parser("info", help="Inspect image dimensions, format, and projected upscaled sizes")
    p_inf.add_argument("image", help="Image file to inspect")
    p_inf.add_argument("--json", action="store_true", help="Output machine-readable JSON")
    p_inf.set_defaults(func=cmd_info)

    # --- gpus ---
    p_gpu = subparsers.add_parser("gpus", help="List Vulkan GPUs detected by upscayl-bin")
    p_gpu.add_argument("--json", action="store_true", help="Output machine-readable JSON")
    add_common_discovery_args(p_gpu)
    p_gpu.set_defaults(func=cmd_gpus)

    # --- open ---
    p_opn = subparsers.add_parser("open", help="Open last output folder, models folder, config, or a path")
    p_opn.add_argument("target", nargs="?", default="last", help="'last' (default), 'models', 'config', or a path")
    add_common_discovery_args(p_opn)
    p_opn.set_defaults(func=cmd_open)

    # --- doctor ---
    p_doc = subparsers.add_parser("doctor", help="Check upscayl-bin, models, Vulkan GPUs, exiftool, and config")
    add_common_discovery_args(p_doc)
    p_doc.set_defaults(func=cmd_doctor)

    # --- help ---
    p_hlp = subparsers.add_parser("help", help="Show this help message, or detailed help for a specific command")
    p_hlp.add_argument("topic", nargs="?", help="Command name to show detailed help for (e.g. batch, models)")
    p_hlp.set_defaults(func=None)

    return parser, subparsers


def main(argv: Sequence[str] | None = None) -> int:
    raw_args = list(sys.argv[1:] if argv is None else argv)
    parser, subparsers = build_parser()

    # Running `upscayl` with no arguments prints the full help & command list cleanly
    if not raw_args:
        parser.print_help()
        return 0

    # Shorthand: `upscayl photo.jpg -n ultrasharp-4x` routes directly to `upscale`
    if raw_args[0] not in SUBCOMMANDS and not raw_args[0].startswith("-"):
        raw_args = ["upscale", *raw_args]

    args = parser.parse_args(raw_args)

    if args.command == "help":
        if args.topic:
            sub = subparsers.choices.get(args.topic)
            if sub is None:
                suggestions = difflib.get_close_matches(args.topic, sorted(subparsers.choices), n=3, cutoff=0.4)
                msg = f"Error: Unknown command '{args.topic}'."
                if suggestions:
                    msg += f"\nDid you mean: {', '.join(suggestions)}?"
                msg += "\nRun `upscayl help` to see all commands."
                print(msg, file=sys.stderr)
                return 2
            sub.print_help()
            return 0
        parser.print_help()
        return 0

    try:
        return args.func(args)
    except KeyboardInterrupt:
        print("\nCancelled.", file=sys.stderr)
        return 130
    except RuntimeError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
