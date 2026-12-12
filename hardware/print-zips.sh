#!/bin/sh
# Makes one zip per print folder, so each can be downloaded in one go:
#   sh hardware/print-zips.sh OUTDIR
# writes OUTDIR/openring-print-NAME.zip for every folder in the list below.
# Each zip holds one folder, NAME, with that folder's files (the STLs and
# its README.md). The zips are the same every time for the same files (a
# fixed date and order), so a run with nothing changed changes nothing.
#
# .github/workflows/print-files.yml puts them on the "print-files"
# pre-release, and installers.yml on each release, so the READMEs can link
#   https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-NAME.zip
#
# It stops with an error if a folder in the list is missing or holds no STL,
# or if a print folder (ring-station-stand/print/*,
# ring-station-stand/v1-waveshare-10.1/print/*) is not in the list.
set -eu
out=${1:?"Where to put the zips: sh hardware/print-zips.sh OUTDIR"}
mkdir -p "$out"
out=$(cd "$out" && pwd)
cd "$(dirname "$0")"
PY=$(command -v python3 || command -v python || true)
[ -n "$PY" ] || { echo "print-zips: needs Python 3" >&2; exit 1; }

# NAME  folder (from hardware/)
KITS="
hosyond-7in-pi4                ring-station-stand/print/hosyond-7in-pi4
hosyond-7in-pi5                ring-station-stand/print/hosyond-7in-pi5
hosyond-7in-pi4-compact        ring-station-stand/print/hosyond-7in-pi4-compact
hosyond-7in-pi5-compact        ring-station-stand/print/hosyond-7in-pi5-compact
touch-display-2-pi4            ring-station-stand/print/touch-display-2-pi4
touch-display-2-pi5            ring-station-stand/print/touch-display-2-pi5
ring-numbers                   ring-station-stand/print/ring-numbers
waveshare-10.1in-pi4           ring-station-stand/v1-waveshare-10.1/print/waveshare-10.1in-pi4
waveshare-10.1in-pi5           ring-station-stand/v1-waveshare-10.1/print/waveshare-10.1in-pi5
waveshare-10.1in-ring-numbers  ring-station-stand/v1-waveshare-10.1/print/waveshare-10.1in-ring-numbers
ap-mount                       server-rack/ap-mount/stl
"

fail=0
for d in ring-station-stand/print/*/ ring-station-stand/v1-waveshare-10.1/print/*/; do
  [ -d "$d" ] || continue
  d=${d%/}
  case $KITS in
    *" $d
"*) ;;
    *) echo "print-zips: $d is not in the list in hardware/print-zips.sh" >&2; fail=1 ;;
  esac
done
[ "$fail" = 0 ] || exit 1

echo "$KITS" | while read -r name dir; do
  [ -n "$name" ] || continue
  if ! ls "$dir"/*.stl >/dev/null 2>&1; then
    echo "print-zips: $dir is missing or holds no STL" >&2
    exit 1
  fi
  zip="$out/openring-print-$name.zip"
  rm -f "$zip"
  "$PY" - "$zip" "$name" "$dir" <<'EOF'
import os, sys, zipfile
zip_path, name, folder = sys.argv[1:4]
files = sorted(f for f in os.listdir(folder) if os.path.isfile(os.path.join(folder, f)))
with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for f in files:
        info = zipfile.ZipInfo(name + "/" + f, date_time=(2026, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = 0o644 << 16
        with open(os.path.join(folder, f), "rb") as src:
            z.writestr(info, src.read(), compresslevel=9)
print(f"{os.path.basename(zip_path)}: {len(files)} files, {os.path.getsize(zip_path) // 1024} KB")
EOF
done
