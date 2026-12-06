#!/bin/sh
# Export every STL and picture of the ring station case and stand with OpenSCAD
# in Docker, run the collision checks, then print a size, bed fit and estimate
# table. The STLs go straight into the print folders (print/<kit>/), named in
# the order to print them. Needs Docker. On Windows run it from Git Bash.
set -u
cd "$(dirname "$0")"
HERE=$(pwd -W 2>/dev/null || pwd)
IMAGE=openscad/openscad:dev
MSYS_NO_PATHCONV=1 docker run --rm --name openring-cad-build -v "$HERE:/w" "$IMAGE" sh /w/tools/build-inside.sh
rc=$?
PY=$(command -v python3 || command -v python || true)
if [ -n "$PY" ]; then
  "$PY" tools/stl_report.py print/*/*.stl || rc=1
  echo "Check volumes (contacts show as 0.00):"
  ls build/check*.stl >/dev/null 2>&1 && "$PY" tools/stl_report.py build/check*.stl | sed 's/ fits=.*//'
fi
exit $rc
