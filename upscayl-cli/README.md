# Upscayl CLI (`upscayl-cli`)

A zero-dependency, cross-platform command-line interface for [Upscayl](https://github.com/upscayl/upscayl), wrapping Upscayl's bundled `upscayl-bin` NCNN Vulkan executable.

Works out of the box **either directly from a cloned Upscayl repository** (using the bundled `resources/<os>/bin/upscayl-bin` and `resources/models/`) **or alongside an installed Upscayl Desktop app** (and any custom NCNN models in `~/.upscayl_models`).

## Features

- **Zero dependencies** — Uses only the Python 3.10+ standard library.
- **Auto-discovery** — Automatically locates `upscayl-bin`, built-in models, Upscayl Desktop's configured custom models folder, and `~/.upscayl_models`.
- **Unified model lookup** — Pass `-n ultrasharp-4x` or `-n 4xNomos8kSC` without specifying model directories; includes case-insensitive lookup and fuzzy typo suggestions.
- **Single-image & batch upscaling** — Upscale a single file or a folder (with `--recursive` preserving subfolder structure).
- **Double Upscayl (`--double`)** — Runs two sequential passes via an auto-cleaned temporary file, matching Upscayl Desktop's Double Upscayl workflow.
- **Multi-model comparison (`compare`)** — Benchmark and compare multiple models on one image with a timing table.
- **Diagnostics & safety rails** — `doctor`, `gpus`, `models --check-duplicates` (SHA-256 duplicate detection), `--dry-run`, and overwrite protection (requires `-y` / `--overwrite` to replace existing files).

## Requirements

- **Python 3.10+**
- **Vulkan-compatible GPU** (same requirement as Upscayl Desktop)
- Either a clone of this repository **or** an installed copy of [Upscayl Desktop](https://github.com/upscayl/upscayl/releases/latest)

## Installation

### Option 1: Run directly from this repository (no install)

```bash
git clone --depth 1 https://github.com/travissavard/upscayl-cli.git
cd upscayl-cli
```

Windows (PowerShell / CMD):
```powershell
.\upscayl-cli\upscayl.cmd doctor
.\upscayl-cli\upscayl.cmd photo.jpg -n upscayl-standard-4x
```

macOS / Linux:
```bash
chmod +x ./upscayl-cli/upscayl ./resources/*/bin/upscayl-bin
./upscayl-cli/upscayl doctor
./upscayl-cli/upscayl photo.jpg -n upscayl-standard-4x
```

### Option 2: Install globally onto your PATH with pip

```bash
pip install -e ./upscayl-cli
```

Once installed, `upscayl` is available from any directory:

```bash
upscayl doctor
upscayl models
upscayl photo.jpg -n ultrasharp-4x
```

## Usage & Examples

### Check setup, models, and GPUs

```bash
# Verify upscayl-bin, model directories, and Vulkan GPUs
upscayl doctor

# List all built-in + custom models (and flag SHA-256 duplicates)
upscayl models --check-duplicates

# Machine-readable JSON output for scripting
upscayl models --json
upscayl gpus --json

# List Vulkan GPU IDs (helpful on laptops with both discrete + integrated GPUs)
upscayl gpus
```

### Upscale a single image

Passing an image path directly routes to the `upscale` subcommand automatically:

```bash
# Default 4x PNG output next to the input file
upscayl photo.jpg

# Specify model, GPU, format, and output path
upscayl photo.jpg -n ultrasharp-4x --gpu 0 -o photo_4x.webp -c 90

# Force an exact width or resolution with a filter
upscayl photo.jpg -n remacri-4x -w 3840 -o photo_4k.png
upscayl photo.jpg -n remacri-4x -r 1920x1080:mitchell -o photo_1080p.png

# Double Upscayl (2 sequential passes -> up to 16x)
upscayl tiny_icon.png --double -n digital-art-4x

# Preview the exact upscayl-bin command without running it
upscayl photo.jpg -n upscayl-standard-4x --dry-run
```

### Batch upscale a folder

```bash
# Upscale all supported images (png, jpg, jpeg, webp, bmp) in a folder
upscayl upscale ./frames -o ./frames_4x -n upscayl-standard-4x --gpu 0

# Include nested subdirectories (preserves directory layout)
upscayl upscale ./album -o ./album_4x -n remacri-4x --recursive -f jpg -c 92
```

### Compare multiple models side-by-side

```bash
# Compare specific models on a single test image
upscayl compare photo.jpg --models upscayl-standard-4x ultrasharp-4x remacri-4x --gpu 0

# Compare all custom or all built-in models
upscayl compare photo.jpg --all-custom --gpu 0
upscayl compare photo.jpg --all-builtin --gpu 0
```

## Subcommands & Flags Reference

| Subcommand | Description |
|---|---|
| `upscale <input>` | Upscale an image file or folder (also the default when `<input>` is passed directly) |
| `models` | List discovered built-in & custom models (`--source`, `--check-duplicates`, `--json`) |
| `gpus` | List Vulkan GPUs detected by `upscayl-bin` (`--json`) |
| `compare <image>` | Run multiple models on one image and print a timing comparison table |
| `doctor` | Diagnose `upscayl-bin`, model directories, and Vulkan GPU availability |

### Key `upscale` Flags

| Flag | Description |
|---|---|
| `-o, --output <path>` | Output file or directory (default: `<stem>_upscayl_<scale>x_<model>.<ext>`) |
| `-n, --model <name>` | Model name (built-in or custom; case-insensitive) |
| `-s, --scale <2\|3\|4>` | Output scale factor (default: `4`) |
| `-z, --model-scale <2\|3\|4>` | Override auto-detected native model scale |
| `-r, --resize <WxH[:filter]>` | Force exact output dimensions (filters: `default`, `box`, `triangle`, `cubicbspline`, `catmullrom`, `mitchell`, `pointsample`) |
| `-w, --width <W[:filter]>` | Force output width while keeping aspect ratio |
| `-f, --format <png\|jpg\|webp>` | Output format (inferred from `-o` extension when omitted) |
| `-c, --compression <0-100>` | Compression level for `jpg` / `webp` |
| `-t, --tile-size <int>` | Tile size (`0` = auto, `>=32`; lower if running out of VRAM) |
| `-g, --gpu <id>` | Vulkan GPU ID from `upscayl gpus`, or `auto` |
| `-j, --threads <L:P:S>` | Thread counts for `load:proc:save` (default: `1:2:2`) |
| `-x, --tta` | Enable Test-Time Augmentation (higher quality, ~8x slower) |
| `--double` | Double Upscayl (run two sequential passes) |
| `--recursive` | Process subdirectories in batch folder mode |
| `-y, --overwrite` | Allow replacing existing output files |
| `--dry-run` | Print exact `upscayl-bin` command(s) without executing |
| `--bin <path>` | Explicit path to `upscayl-bin` executable |
| `--models-dir <dir>` | Extra directory containing `.param`/`.bin` models (repeatable) |

## Environment Variables

| Variable | Purpose |
|---|---|
| `UPSCAYL_BIN` | Explicit path to `upscayl-bin` / `upscayl-bin.exe` |
| `UPSCAYL_MODELS_DIR` | Additional custom model directory (or OS path-separator delimited list) |
| `UPSCAYL_DEFAULT_MODEL` | Default model when `-n` is omitted |
| `UPSCAYL_GPU` | Default Vulkan GPU ID (e.g., `0`) |

## License

Licensed under **AGPL-3.0**, matching the upstream [Upscayl](https://github.com/upscayl/upscayl) repository (`../LICENSE`).
