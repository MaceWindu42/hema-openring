#!/bin/sh
# Builds the status screen's program in Docker, runs its tests on a PC and
# draws a preview of each screen, so the layout can be checked with no
# board. Needs only Docker (on Windows, run it in Git Bash). From the
# repository folder:
#
#   sh firmware/status-screen/build.sh
#
# Results, in firmware/status-screen/out/ (git-ignored):
#   openring-status-screen-VERSION.bin       the whole program in one file,
#                                            written at address 0 (see
#                                            docs/setup/status-screen.md)
#   openring-status-screen-VERSION-app.bin   the program part alone
#   screens/*.png                            the preview of each screen
#
# VERSION is the version in package.json. Downloads (the compiler and the
# libraries, all pinned in platformio.ini) are kept in the Docker volume
# openring-status-screen-cache; remove it to start fresh.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)
export MSYS_NO_PATHCONV=1
if pwd -W >/dev/null 2>&1; then repo_for_docker=$(cd "$repo" && pwd -W); else repo_for_docker=$repo; fi

version=$(sed -n 's/^  "version": "\([^"]*\)".*/\1/p' "$repo/package.json" | head -n 1)
[ -n "$version" ] || { echo "Could not read the version from package.json" >&2; exit 1; }

docker build -q -t openring-status-screen-builder "$repo_for_docker/firmware/status-screen" >/dev/null
docker run --rm --name openring-status-screen-build \
  -v openring-status-screen-cache:/cache -v "$repo_for_docker:/work" \
  -e OPENRING_FW_VERSION="$version" \
  openring-status-screen-builder sh /work/firmware/status-screen/host/inside-docker.sh
