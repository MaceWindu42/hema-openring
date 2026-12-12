#!/bin/sh
# Build the compact stand (option E: cradle and tail cover) with OpenSCAD in
# Docker: its two print folders, pictures, collision checks, then the sizes
# and the statics against the standard stand. Run ../build.sh first: the
# print folders take the case files from the standard kits.
# Needs Docker. On Windows run it from Git Bash: sh build.sh
set -u
cd "$(dirname "$0")"
HERE=$(cd .. && (pwd -W 2>/dev/null || pwd))
MSYS_NO_PATHCONV=1 docker run --rm --name openring-cradle-build -v "$HERE:/w" openscad/openscad:dev sh /w/compact-stand/build-inside.sh
rc=$?
PY=$(command -v python3 || command -v python || true)
if [ -n "$PY" ]; then
  "$PY" ../tools/stl_report.py ../print/hosyond-7in-pi4-compact/*.stl || rc=1
  echo "Check volumes (contacts show as 0.00):"
  "$PY" ../tools/stl_report.py build/echeck*.stl | sed 's/ fits=.*//'
  "$PY" statics.py build || rc=1
fi
exit $rc
