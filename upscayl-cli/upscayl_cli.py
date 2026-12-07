#!/usr/bin/env python3
"""
upscayl-cli — A zero-dependency CLI wrapper for Upscayl (https://github.com/upscayl/upscayl).

Wraps Upscayl's bundled `upscayl-bin` NCNN executable with:
- Automatic discovery of `upscayl-bin`, built-in models, and custom models
  (works both with an installed Upscayl Desktop app AND directly inside a cloned Upscayl repo)
- Unified model lookup by name (built-in + custom) with fuzzy suggestions
- Single-image and recursive batch folder upscaling
- Double Upscayl (--double) two-pass mode
- Side-by-side multi-model comparison (`compare`)
- Model listing with optional SHA-256 duplicate detection (`models`)
- Vulkan GPU discovery (`gpus`) and environment diagnostics (`doctor`)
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
import subprocess
import sys
import tempfile
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, Sequence

__version__ = "1.0.0"

IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".bmp"}
VALID_FORMATS = {"png", "jpg", "webp"}
SUBCOMMANDS = {"upscale", "models", "gpus", "compare", "doctor"}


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

    def to_dict(self) -> dict:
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


def detect_native_scale(model_name: str) -> int:
    """Match Upscayl's convention of inferring model scale from its filename."""
    lower = model_name.lower()
    if re.search(r"(?:^|[^0-9])(2x|x2)(?:$|[^0-9])", lower):
        return 2
    if re.search(r"(?:^|[^0-9])(3x|x3)(?:$|[^0-9])", lower):
        return 3
    return 4


def find_upscayl_bin(explicit_path: str | None = None) -> Path | None:
    """Locate the Upscayl native CLI backend (`upscayl-bin` / `upscayl-bin.exe`)."""
    candidates: list[Path] = []

    if explicit_path:
        p = Path(explicit_path).expanduser()
        if p.is_file():
            return p.resolve()
        return None

    env_bin = os.environ.get("UPSCAYL_BIN")
    if env_bin:
        candidates.append(Path(env_bin).expanduser())

    which_hit = shutil.which("upscayl-bin") or shutil.which("upscayl-bin.exe")
    if which_hit:
        candidates.append(Path(which_hit))

    system = platform.system()
    script_dir = Path(__file__).resolve().parent
    repo_root = script_dir.parent

    # Check repo-local resources/<os>/bin first (works directly from a cloned Upscayl repo)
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
) -> list[tuple[str, Path]]:
    """
    Return ordered list of (source, Path) model directories.
    Duplicates by resolved path are omitted.
    """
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

    # 2. Environment variable UPSCAYL_MODELS_DIR (supports OS path separator)
    env_dirs = os.environ.get("UPSCAYL_MODELS_DIR", "")
    if env_dirs:
        for part in env_dirs.split(os.pathsep):
            if part.strip():
                add("custom", Path(part.strip()))

    # 3. Built-in models relative to upscayl-bin:
    #    - Installed app: <resources>/bin/upscayl-bin -> <resources>/models
    #    - Cloned repo:   <resources>/<os>/bin/upscayl-bin -> <resources>/models
    if bin_path:
        add("built-in", bin_path.parent.parent / "models")
        add("built-in", bin_path.parent.parent.parent / "models")

    # 4. Repo-local resources/models or sibling ../models relative to this CLI script
    script_dir = Path(__file__).resolve().parent
    add("built-in", script_dir.parent / "resources" / "models")
    add("custom", script_dir.parent / "models")

    # 5. Upscayl Desktop saved custom models folder
    add("custom", _read_upscayl_desktop_custom_dir())

    # 6. Standard ~/.upscayl_models locations (direct or up to 2 levels deep)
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
) -> list[ModelInfo]:
    """Scan all discovered directories for valid NCNN (.param + .bin) model pairs."""
    models: list[ModelInfo] = []
    dirs = discover_model_dirs(bin_path, extra_dirs)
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


def pick_default_model(models: Sequence[ModelInfo]) -> ModelInfo:
    env_default = os.environ.get("UPSCAYL_DEFAULT_MODEL")
    if env_default:
        return resolve_model(env_default, models)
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


def probe_gpus(bin_path: Path, models: Sequence[ModelInfo] | None = None) -> list[dict]:
    """
    Query Vulkan GPUs reported by upscayl-bin by running a lightweight 1x1 probe.
    upscayl-bin validates model paths before initializing Vulkan, so we pick the
    smallest discovered model when available.
    """
    with tempfile.TemporaryDirectory(prefix="upscayl-gpu-probe-") as td:
        dummy_in = Path(td) / "probe.png"
        # Minimal valid 1x1 black PNG (67 bytes)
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

    gpus: dict[int, dict] = {}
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
    if tile_size is not None:
        cmd.extend(["-t", str(tile_size)])
    if gpu is not None and gpu.lower() != "auto":
        cmd.extend(["-g", str(gpu)])
    if threads:
        cmd.extend(["-j", threads])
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


def infer_format(output_path: Path | None, explicit_fmt: str | None) -> str:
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
    return "png"


def default_output_for_file(input_file: Path, model: ModelInfo, scale: int, double: bool, fmt: str) -> Path:
    effective_scale = scale * scale if double else scale
    suffix_tag = f"_upscayl_{effective_scale}x_{model.name}"
    return input_file.with_name(f"{input_file.stem}{suffix_tag}.{fmt}")


def collect_images(folder: Path, recursive: bool) -> list[Path]:
    it: Iterable[Path] = folder.rglob("*") if recursive else folder.iterdir()
    files = [p for p in it if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS]
    return sorted(files)


def upscale_single_file(
    bin_path: Path,
    input_file: Path,
    output_file: Path,
    model: ModelInfo,
    args: argparse.Namespace,
    fmt: str,
    label: str = "",
) -> float:
    if output_file.exists() and not args.overwrite and not args.dry_run:
        raise SystemExit(
            f"Error: Output already exists: {output_file}\n"
            "Pass --overwrite (-y) to replace it, or choose a different -o path."
        )

    if not args.dry_run:
        output_file.parent.mkdir(parents=True, exist_ok=True)

    gpu = args.gpu if args.gpu is not None else os.environ.get("UPSCAYL_GPU")

    if not args.double:
        cmd = build_upscayl_cmd(
            bin_path,
            input_file,
            output_file,
            model,
            scale=args.scale,
            model_scale=args.model_scale,
            resize=args.resize,
            width=args.width,
            fmt=fmt,
            compression=args.compression,
            tile_size=args.tile_size,
            gpu=gpu,
            threads=args.threads,
            tta=args.tta,
            verbose=args.verbose,
        )
        if args.dry_run:
            print("DRY RUN:", subprocess.list2cmdline(cmd))
            return 0.0
        return run_upscayl_pass(cmd, label=label, verbose=args.verbose, quiet=args.quiet)

    with tempfile.TemporaryDirectory(prefix="upscayl-double-") as td:
        mid_file = Path(td) / "pass1.png"
        cmd1 = build_upscayl_cmd(
            bin_path,
            input_file,
            mid_file,
            model,
            scale=args.scale,
            model_scale=args.model_scale,
            fmt="png",
            tile_size=args.tile_size,
            gpu=gpu,
            threads=args.threads,
            tta=args.tta,
            verbose=args.verbose,
        )
        cmd2 = build_upscayl_cmd(
            bin_path,
            mid_file,
            output_file,
            model,
            scale=args.scale,
            model_scale=args.model_scale,
            resize=args.resize,
            width=args.width,
            fmt=fmt,
            compression=args.compression,
            tile_size=args.tile_size,
            gpu=gpu,
            threads=args.threads,
            tta=args.tta,
            verbose=args.verbose,
        )
        if args.dry_run:
            print("DRY RUN (Pass 1/2):", subprocess.list2cmdline(cmd1))
            print("DRY RUN (Pass 2/2):", subprocess.list2cmdline(cmd2))
            return 0.0

        t1 = run_upscayl_pass(cmd1, label=f"{label} (pass 1/2)".strip(), verbose=args.verbose, quiet=args.quiet)
        t2 = run_upscayl_pass(cmd2, label=f"{label} (pass 2/2)".strip(), verbose=args.verbose, quiet=args.quiet)
        return t1 + t2


# ---------------------------------------------------------------------------
# Subcommand handlers
# ---------------------------------------------------------------------------


def cmd_upscale(args: argparse.Namespace) -> int:
    bin_path = find_upscayl_bin(args.bin)
    if not bin_path:
        raise SystemExit(
            "Error: Could not locate upscayl-bin.\n"
            "Install Upscayl Desktop, run inside a cloned Upscayl repo, or set UPSCAYL_BIN / --bin."
        )

    models = discover_models(bin_path, args.models_dir)
    if not models:
        raise SystemExit("Error: No valid NCNN models (.param + .bin) found. Pass --models-dir.")

    model = resolve_model(args.model, models) if args.model else pick_default_model(models)

    input_path = Path(args.input).expanduser()
    if not input_path.exists():
        raise SystemExit(f"Error: Input path does not exist: {input_path}")

    if input_path.is_file():
        if args.output:
            out_arg = Path(args.output).expanduser()
            if out_arg.is_dir() or str(args.output).endswith(("/", "\\")):
                fmt = infer_format(None, args.format)
                output_file = out_arg / default_output_for_file(
                    input_path, model, args.scale, args.double, fmt
                ).name
            else:
                fmt = infer_format(out_arg, args.format)
                output_file = out_arg
        else:
            fmt = infer_format(None, args.format)
            output_file = default_output_for_file(input_path, model, args.scale, args.double, fmt)

        if not args.quiet:
            mode = "Double Upscayl" if args.double else "Upscayl"
            print(f"{mode}: {input_path.name} -> {output_file}  [model={model.name} ({model.source})]")

        elapsed = upscale_single_file(bin_path, input_path, output_file, model, args, fmt, label=input_path.name)
        if not args.dry_run and not args.quiet:
            size_kb = output_file.stat().st_size / 1024 if output_file.exists() else 0
            print(f"Done in {elapsed:.2f}s -> {output_file} ({size_kb:.1f} KB)")
        return 0

    if input_path.is_dir():
        images = collect_images(input_path, recursive=args.recursive)
        if not images:
            raise SystemExit(f"Error: No supported images found in {input_path}")

        fmt = infer_format(None, args.format)
        out_root = (
            Path(args.output).expanduser()
            if args.output
            else input_path.with_name(f"{input_path.name}_upscayled_{model.name}")
        )

        if not args.quiet:
            print(f"Batch upscaling {len(images)} image(s) with {model.name} -> {out_root}")

        total_elapsed = 0.0
        for idx, img in enumerate(images, start=1):
            rel = img.relative_to(input_path)
            out_file = (out_root / rel).with_suffix(f".{fmt}")
            label = f"[{idx}/{len(images)}] {rel}"
            elapsed = upscale_single_file(bin_path, img, out_file, model, args, fmt, label=label)
            total_elapsed += elapsed
            if not args.dry_run and not args.quiet and not sys.stdout.isatty():
                print(f"{label} -> {out_file} ({elapsed:.2f}s)")

        if not args.dry_run and not args.quiet:
            print(f"Batch complete: {len(images)} image(s) in {total_elapsed:.2f}s -> {out_root}")
        return 0

    raise SystemExit(f"Error: Unsupported input path: {input_path}")


def cmd_models(args: argparse.Namespace) -> int:
    bin_path = find_upscayl_bin(args.bin)
    models = discover_models(bin_path, args.models_dir)

    if args.source != "all":
        models = [m for m in models if m.source == args.source]

    duplicates: dict[Path, list[str]] = {}
    if args.check_duplicates and models:
        by_hash: dict[str, list[ModelInfo]] = {}
        for m in models:
            by_hash.setdefault(sha256_file(m.bin_path), []).append(m)
        for group in by_hash.values():
            if len(group) > 1:
                for m in group:
                    others = [f"{o.source}:{o.name}" for o in group if o.bin_path != m.bin_path]
                    duplicates[m.bin_path] = others

    if args.json:
        payload = []
        for m in models:
            item = m.to_dict()
            if args.check_duplicates:
                item["duplicates"] = duplicates.get(m.bin_path, [])
            payload.append(item)
        print(json.dumps(payload, indent=2))
        return 0

    if not models:
        print("No models found.")
        return 1

    name_w = max(len("MODEL"), *(len(m.name) for m in models))
    src_w = max(len("SOURCE"), *(len(m.source) for m in models))
    header = f"{'MODEL':<{name_w}}  {'SOURCE':<{src_w}}  {'SCALE':<5}  {'SIZE':>8}  DIRECTORY"
    print(header)
    print("-" * len(header))
    for m in models:
        dup_note = ""
        if m.bin_path in duplicates:
            dup_note = f"  [DUPLICATE of {', '.join(duplicates[m.bin_path])}]"
        print(
            f"{m.name:<{name_w}}  {m.source:<{src_w}}  {m.native_scale}x     "
            f"{m.size_mb:>6.1f}MB  {m.directory}{dup_note}"
        )
    print(f"\nTotal: {len(models)} model(s)")
    return 0


def cmd_gpus(args: argparse.Namespace) -> int:
    bin_path = find_upscayl_bin(args.bin)
    if not bin_path:
        raise SystemExit("Error: Could not locate upscayl-bin.")
    models = discover_models(bin_path, args.models_dir)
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


def cmd_compare(args: argparse.Namespace) -> int:
    bin_path = find_upscayl_bin(args.bin)
    if not bin_path:
        raise SystemExit("Error: Could not locate upscayl-bin.")

    all_models = discover_models(bin_path, args.models_dir)
    if not all_models:
        raise SystemExit("Error: No models found.")

    input_file = Path(args.input).expanduser()
    if not input_file.is_file():
        raise SystemExit(f"Error: Input image does not exist: {input_file}")

    if args.all_custom:
        selected = [m for m in all_models if m.source == "custom"]
    elif args.all_builtin:
        selected = [m for m in all_models if m.source == "built-in"]
    elif args.models:
        selected = [resolve_model(name, all_models) for name in args.models]
    else:
        raise SystemExit("Error: Specify --models <m1> <m2> ... or --all-custom / --all-builtin.")

    if not selected:
        raise SystemExit("Error: No models matched your selection.")

    fmt = infer_format(None, args.format)
    out_dir = (
        Path(args.output).expanduser()
        if args.output
        else input_file.parent / f"{input_file.stem}_compare"
    )
    if not args.dry_run:
        out_dir.mkdir(parents=True, exist_ok=True)

    run_ns = argparse.Namespace(
        scale=args.scale,
        model_scale=None,
        resize=args.resize,
        width=args.width,
        compression=args.compression,
        tile_size=args.tile_size,
        gpu=args.gpu,
        threads=args.threads,
        tta=args.tta,
        double=False,
        overwrite=args.overwrite,
        dry_run=args.dry_run,
        verbose=args.verbose,
        quiet=args.quiet,
    )

    results: list[tuple[str, float, Path]] = []
    for idx, model in enumerate(selected, start=1):
        out_file = out_dir / f"{input_file.stem}_{model.name}.{fmt}"
        label = f"[{idx}/{len(selected)}] {model.name}"
        elapsed = upscale_single_file(bin_path, input_file, out_file, model, run_ns, fmt, label=label)
        results.append((model.name, elapsed, out_file))

    if not args.dry_run:
        print(f"\nComparison outputs saved to: {out_dir}")
        name_w = max(len("MODEL"), *(len(r[0]) for r in results))
        print(f"{'MODEL':<{name_w}}  {'TIME':>8}  OUTPUT")
        print("-" * (name_w + 30))
        for name, elapsed, out_file in results:
            print(f"{name:<{name_w}}  {elapsed:>7.2f}s  {out_file.name}")
    return 0


def cmd_doctor(args: argparse.Namespace) -> int:
    bin_path = find_upscayl_bin(args.bin)
    dirs = discover_model_dirs(bin_path, args.models_dir)
    models = discover_models(bin_path, args.models_dir)
    gpus = probe_gpus(bin_path, models) if bin_path else []

    ok = True
    print(f"upscayl-cli v{__version__}")
    print(f"  Python       : {sys.version.split()[0]} ({sys.executable})")
    if bin_path:
        print(f"  upscayl-bin  : OK  ({bin_path})")
    else:
        print("  upscayl-bin  : MISSING (install Upscayl Desktop or set UPSCAYL_BIN)")
        ok = False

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


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="upscayl",
        description="Zero-dependency CLI wrapper for Upscayl (upscayl-bin).",
        epilog=(
            "Examples:\n"
            "  upscayl photo.jpg -n upscayl-standard-4x\n"
            "  upscayl upscale ./frames -o ./frames_4x -n ultrasharp-4x --gpu 0\n"
            "  upscayl upscale small.png --double -n remacri-4x -f webp -c 90\n"
            "  upscayl compare photo.jpg --models upscayl-standard-4x ultrasharp-4x remacri-4x\n"
            "  upscayl models --check-duplicates\n"
            "  upscayl gpus\n"
            "  upscayl doctor"
        ),
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("-V", "--version", action="version", version=f"upscayl-cli {__version__}")

    subparsers = parser.add_subparsers(dest="command", required=True)

    # --- upscale ---
    p_up = subparsers.add_parser("upscale", help="Upscale a single image or a folder of images")
    p_up.add_argument("input", help="Input image file or directory")
    p_up.add_argument("-o", "--output", help="Output file or directory (default: next to input)")
    p_up.add_argument("-n", "--model", help="Model name (run `upscayl models` to list; default: auto)")
    p_up.add_argument("-s", "--scale", type=int, choices=[2, 3, 4], default=4, help="Output scale (default: 4)")
    p_up.add_argument("-z", "--model-scale", type=int, choices=[2, 3, 4], help="Override native model scale")
    p_up.add_argument("-r", "--resize", help="Force output dimensions WxH[:filter], e.g. 1920x1080:mitchell")
    p_up.add_argument("-w", "--width", help="Force output width W[:filter], e.g. 3840")
    p_up.add_argument("-f", "--format", choices=["png", "jpg", "jpeg", "webp"], help="Output image format")
    p_up.add_argument("-c", "--compression", type=int, help="Output compression 0-100 (for jpg/webp)")
    p_up.add_argument("-t", "--tile-size", type=int, help="Tile size (0=auto, >=32; lower if GPU runs out of VRAM)")
    p_up.add_argument("-g", "--gpu", help="Vulkan GPU ID (run `upscayl gpus`, or 'auto'; env UPSCAYL_GPU)")
    p_up.add_argument("-j", "--threads", help="Thread counts load:proc:save (default: 1:2:2)")
    p_up.add_argument("-x", "--tta", action="store_true", help="Enable TTA mode (higher quality, ~8x slower)")
    p_up.add_argument("--double", action="store_true", help="Double Upscayl (run two sequential passes)")
    p_up.add_argument("--recursive", action="store_true", help="Recurse into subdirectories in folder mode")
    p_up.add_argument("-y", "--overwrite", action="store_true", help="Overwrite existing output files")
    p_up.add_argument("--dry-run", action="store_true", help="Print upscayl-bin commands without running")
    p_up.add_argument("-v", "--verbose", action="store_true", help="Show raw upscayl-bin output")
    p_up.add_argument("-q", "--quiet", action="store_true", help="Suppress progress output")
    add_common_discovery_args(p_up)
    p_up.set_defaults(func=cmd_upscale)

    # --- models ---
    p_mod = subparsers.add_parser("models", help="List available built-in and custom models")
    p_mod.add_argument(
        "--source", choices=["all", "built-in", "custom"], default="all", help="Filter by model source"
    )
    p_mod.add_argument(
        "--check-duplicates", action="store_true", help="Compute SHA-256 hashes to flag identical .bin models"
    )
    p_mod.add_argument("--json", action="store_true", help="Output machine-readable JSON")
    add_common_discovery_args(p_mod)
    p_mod.set_defaults(func=cmd_models)

    # --- gpus ---
    p_gpu = subparsers.add_parser("gpus", help="List Vulkan GPUs detected by upscayl-bin")
    p_gpu.add_argument("--json", action="store_true", help="Output machine-readable JSON")
    add_common_discovery_args(p_gpu)
    p_gpu.set_defaults(func=cmd_gpus)

    # --- compare ---
    p_cmp = subparsers.add_parser("compare", help="Run multiple models on one image for side-by-side comparison")
    p_cmp.add_argument("input", help="Input image file")
    p_cmp.add_argument("-n", "--models", nargs="+", help="Model names to compare")
    p_cmp.add_argument("--all-custom", action="store_true", help="Run all discovered custom models")
    p_cmp.add_argument("--all-builtin", action="store_true", help="Run all discovered built-in models")
    p_cmp.add_argument("-o", "--output", help="Output directory (default: <stem>_compare)")
    p_cmp.add_argument("-s", "--scale", type=int, choices=[2, 3, 4], default=4, help="Output scale (default: 4)")
    p_cmp.add_argument("-r", "--resize", help="Force output dimensions WxH[:filter]")
    p_cmp.add_argument("-w", "--width", help="Force output width W[:filter]")
    p_cmp.add_argument("-f", "--format", choices=["png", "jpg", "jpeg", "webp"], default="png", help="Output format")
    p_cmp.add_argument("-c", "--compression", type=int, help="Output compression 0-100")
    p_cmp.add_argument("-t", "--tile-size", type=int, help="Tile size (0=auto, >=32)")
    p_cmp.add_argument("-g", "--gpu", help="Vulkan GPU ID (run `upscayl gpus`)")
    p_cmp.add_argument("-j", "--threads", help="Thread counts load:proc:save")
    p_cmp.add_argument("-x", "--tta", action="store_true", help="Enable TTA mode")
    p_cmp.add_argument("-y", "--overwrite", action="store_true", help="Overwrite existing output files")
    p_cmp.add_argument("--dry-run", action="store_true", help="Print commands without running")
    p_cmp.add_argument("-v", "--verbose", action="store_true", help="Show raw upscayl-bin output")
    p_cmp.add_argument("-q", "--quiet", action="store_true", help="Suppress progress output")
    add_common_discovery_args(p_cmp)
    p_cmp.set_defaults(func=cmd_compare)

    # --- doctor ---
    p_doc = subparsers.add_parser("doctor", help="Check upscayl-bin, model folders, and Vulkan GPU setup")
    add_common_discovery_args(p_doc)
    p_doc.set_defaults(func=cmd_doctor)

    return parser


def main(argv: Sequence[str] | None = None) -> int:
    raw_args = list(sys.argv[1:] if argv is None else argv)

    # Shorthand: `upscayl photo.jpg -n upscayl-standard-4x` routes directly to `upscale`
    if raw_args and raw_args[0] not in SUBCOMMANDS and not raw_args[0].startswith("-"):
        raw_args = ["upscale", *raw_args]

    parser = build_parser()
    args = parser.parse_args(raw_args)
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
