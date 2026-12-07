# Upscayl CLI (`upscayl-cli`)

A zero-dependency, cross-platform command-line interface for [Upscayl](https://github.com/upscayl/upscayl), bringing full Upscayl Desktop feature parity to the terminal by wrapping `upscayl-bin`.

Works out of the box **either directly from a clone of this repository** (using the bundled `resources/<os>/bin/upscayl-bin` and `resources/models/`) **or alongside an installed Upscayl Desktop app** (and any custom NCNN models in `~/.upscayl_models`).

## Command Overview (13 Commands)

| Command | Upscayl Desktop Feature | Description |
|---|---|---|
| `upscayl upscale <input>` | Single Image Upscayl | Upscale a single image or folder (also default shorthand: `upscayl photo.jpg`) |
| `upscayl double <image>` | Double Upscayl | Two sequential passes (up to 16×), with optional `--model2` for pass 2 |
| `upscayl batch <folder>` | Batch Upscayl | Batch upscale folders (`--recursive`, `--native`, `--skip-existing`, `--ext`) |
| `upscayl paste` | Paste Image | Grab an image directly from the clipboard, upscale it, and optionally `--copy-back` |
| `upscayl compare <image>` | Model Comparison | Run multiple models side-by-side (`--models`, `--all-custom`, `--all-builtin`, `--all`) with timings |
| `upscayl watch <folder>` | Auto-Upscale Workflow | Watch a folder and automatically upscale new images dropped into it (`--once` for cron) |
| `upscayl models [...]` | Model & Custom Models Manager | `list`, `info <name>`, `verify` (NCNN header check), `duplicates` (SHA-256), `add-dir <dir>`, `remove <name>` |
| `upscayl config [...]` | Settings Tab | Save persistent defaults (`show`, `get`, `set`, `reset`, `path`) in `~/.upscayl-cli.json` |
| `upscayl info <image>` | Image Preview Dimensions | Pure-Python header parser showing resolution, format, and projected 2×/3×/4×/16× output sizes |
| `upscayl gpus` | GPU ID Selector | Detect available Vulkan GPUs and their `--gpu` IDs (`--json` supported) |
| `upscayl open [target]` | Open Output Folder | Open `last` output, `models` folder, `config`, or any path in your OS file manager |
| `upscayl doctor` | System & Specs Check | Verify `upscayl-bin`, model directories, Vulkan GPUs, `exiftool`, and config |
| `upscayl help [command]` | Built-in Help | List all commands (same as bare `upscayl` or `--help`) or inspect flags for a specific command |

## Requirements

- **Python 3.10+** (standard library only — zero `pip` dependencies)
- **Vulkan-compatible GPU** (same requirement as Upscayl Desktop)
- Either a clone of this repository **or** an installed copy of [Upscayl Desktop](https://github.com/upscayl/upscayl/releases/latest)
- Optional: [`exiftool`](https://exiftool.org/) on `PATH` if you use `--copy-metadata`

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

### Option 2: Install globally onto your PATH (`uv` or `pip`)

```bash
# Recommended (works cleanly on PEP 668 / uv-managed Python):
uv tool install -e ./upscayl-cli

# Or with pip (inside a venv or standard Python):
pip install -e ./upscayl-cli
```

Once installed, `upscayl` works from any directory:

```bash
upscayl                       # list all commands and examples
upscayl help batch            # detailed help for any specific command
upscayl doctor
upscayl models
upscayl photo.jpg -n ultrasharp-4x
```

## Usage & Examples

### 1. Single Image Upscaling (`upscale` or shorthand)

```bash
# Default 4x PNG saved next to the input file
upscayl photo.jpg

# Specify model, GPU, format, quality, metadata copy, and open folder when done
upscayl photo.jpg -n ultrasharp-4x --gpu 0 -f webp --quality 90 --copy-metadata --open

# Custom Output Width or exact resolution + filter
upscayl photo.jpg -n remacri-4x -w 3840 -o photo_4k.png
upscayl photo.jpg -n remacri-4x -r 1920x1080:mitchell -o photo_1080p.png

# Preview the exact upscayl-bin command without running
upscayl photo.jpg -n upscayl-standard-4x --dry-run
```

### 2. Double Upscayl (`double`)

```bash
# Two sequential 4x passes (up to 16x total)
upscayl double tiny_icon.png -n digital-art-4x

# Chain two different models (e.g., restoration first, then sharpening)
upscayl double blurry.jpg -n uniscale_restore --model2 4xNomos8kSC --gpu 0
```

### 3. Batch Folder Upscaling (`batch`)

```bash
# Fast native upscayl-bin directory mode (flat folder)
upscayl batch ./photos --native -n upscayl-standard-4x --gpu 0

# Recursive folder upscale with extension filter & resume support
upscayl batch ./album -o ./album_4x -n remacri-4x --recursive --ext jpg png --skip-existing -f webp --quality 90
```

### 4. Clipboard Upscaling (`paste`)

```bash
# Upscale whatever image/screenshot is currently on your clipboard
upscayl paste -n ultrasharp-4x

# Upscale from clipboard and put the result right back onto your clipboard
upscayl paste -n ultrasharp-4x --copy-back --open
```

### 5. Side-by-Side Model Comparison (`compare`)

```bash
# Compare specific models with a timing table
upscayl compare photo.jpg --models upscayl-standard-4x ultrasharp-4x remacri-4x --gpu 0

# Compare every custom or built-in model
upscayl compare photo.jpg --all-custom --gpu 0
upscayl compare photo.jpg --all-builtin --gpu 0
```

### 6. Folder Watcher (`watch`)

```bash
# Automatically upscale any new image dropped into ./inbox
upscayl watch ./inbox -o ./inbox_4x -n upscayl-standard-4x --gpu 0

# Process existing images once and exit (great for scheduled tasks / cron)
upscayl watch ./inbox -o ./inbox_4x --existing --once
```

### 7. Model Management (`models`)

```bash
# List all built-in + custom models
upscayl models
upscayl models --source custom --json

# Check for byte-for-byte duplicate .bin files across built-in & custom folders
upscayl models duplicates
upscayl models --check-duplicates

# Inspect a model's NCNN graph header, FP16/FP32 precision, layers, and SHA-256
upscayl models info ultrasharp-4x

# Validate every model's .param/.bin headers (flags corrupt or suspicious binaries)
upscayl models verify

# Save a custom models folder permanently (like Settings -> Add Custom Models)
upscayl models add-dir "C:\path\to\my-models"

# Remove an unwanted custom model (protected by -y confirmation; never deletes built-ins)
upscayl models remove old-model -y
```

### 8. Persistent Settings (`config`)

All Upscayl Desktop Settings preferences can be saved persistently in `~/.upscayl-cli.json` (precedence: CLI flag > env var > config file > default):

```bash
upscayl config show
upscayl config set model 4xNomos8kSC
upscayl config set gpu 0
upscayl config set format webp
upscayl config set compression 10     # 0 = highest quality, 100 = max compression
upscayl config set copy_metadata true
upscayl config set tile_size 256
upscayl config reset gpu
upscayl config reset          # reset all settings
```

### 9. Image Info, GPUs, Open & Doctor

```bash
upscayl info photo.jpg        # dimensions, format, and projected 2x/3x/4x/16x sizes
upscayl gpus                  # Vulkan GPU IDs (--gpu 0, --gpu 1, ...)
upscayl open last             # open the last upscaled output in Explorer / Finder
upscayl open models           # open your custom models folder
upscayl doctor                # full installation & GPU health check
```

## Processing Flags Reference

Available across `upscale`, `double`, `batch`, `paste`, `watch` (and most of `compare`):

| Flag | Description |
|---|---|
| `-o, --output <path>` | Output file or directory |
| `-n, --model <name>` | Model name (built-in or custom; case-insensitive with typo suggestions) |
| `-s, --scale <2\|3\|4>` | Output scale factor (default: `4`) |
| `-z, --model-scale <2\|3\|4>` | Override auto-detected native model scale |
| `-w, --width <W[:filter]>` | Custom Output Width (keeps aspect ratio) |
| `-r, --resize <WxH[:filter]>` | Exact output dimensions (`default`, `box`, `triangle`, `cubicbspline`, `catmullrom`, `mitchell`, `pointsample`) |
| `-f, --format <png\|jpg\|webp>` | Output image format |
| `-c, --compression <0-100>` | Output compression (`0` = highest quality / lossless, `100` = max compression) |
| `--quality <0-100>` | Output quality (`100` = highest quality; automatically translates to `-c (100 - quality)`) |
| `-t, --tile-size <int>` | Tile size (`0` = auto, `>=32`; lower if running out of VRAM) |
| `-g, --gpu <id>` | Vulkan GPU ID from `upscayl gpus`, or `auto` |
| `-j, --threads <L:P:S>` | Thread counts `load:proc:save` (default: `1:2:2`) |
| `-x, --tta` | Enable Test-Time Augmentation (higher quality, ~8× slower) |
| `--double` | Enable Double Upscayl (two sequential passes) |
| `--copy-metadata` | Copy EXIF/IPTC/XMP metadata via `exiftool` |
| `--open` | Open output folder in OS file manager when done |
| `-y, --overwrite` | Allow replacing existing output files |
| `--dry-run` | Print exact `upscayl-bin` command(s) without running |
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
