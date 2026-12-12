#!/bin/bash
# Rebuilds every app icon from an Apple Icon Composer file. macOS with Xcode 26+ only.
# Usage: npm run update-icon -- [path/to/file.icon]
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
source="${1:-$root/build/icon.icon}"
ictool="$(xcode-select -p)/../Applications/Icon Composer.app/Contents/Executables/ictool"

[[ -f "$source/icon.json" ]] || { echo "Not an Icon Composer file: $source" >&2; exit 1; }
[[ -x "$ictool" ]] || { echo "Icon Composer not found. Install Xcode 26 or newer." >&2; exit 1; }

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

mkdir -p "$root/build"
if [[ ! "$source" -ef "$root/build/icon.icon" ]]; then
  rm -rf "$root/build/icon.icon"
  cp -R "$source" "$root/build/icon.icon"
fi

"$ictool" "$root/build/icon.icon" --export-image --output-file "$tmp/render.png" \
  --platform macOS --rendition Default --width 1024 --height 1024 --scale 1 >/dev/null

resize() { sips -z "$2" "$2" "$1" --out "$3" >/dev/null; }

# Apple's icon grid: the shape fills 824 of 1024 pixels.
resize "$tmp/render.png" 824 "$tmp/shape.png"
sips -p 1024 1024 "$tmp/shape.png" --out "$tmp/master.png" >/dev/null

cp -f "$tmp/master.png" "$root/build/icon.png"
resize "$tmp/master.png" 512 "$root/resources/icons/512x512.png"
resize "$tmp/master.png" 128 "$root/resources/icons/128x128.png"
resize "$tmp/master.png" 512 "$root/renderer/public/icon.png"

mkdir "$tmp/icon.iconset"
for size in 16 32 128 256 512; do
  resize "$tmp/master.png" "$size" "$tmp/icon.iconset/icon_${size}x${size}.png"
  resize "$tmp/master.png" $((size * 2)) "$tmp/icon.iconset/icon_${size}x${size}@2x.png"
done
iconutil -c icns "$tmp/icon.iconset" -o "$root/build/icon.icns"

echo "Icons updated from $source"
