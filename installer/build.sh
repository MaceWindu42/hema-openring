#!/bin/sh
# Builds the OpenRing images on any computer with Docker: Windows (Git Bash),
# macOS or Linux. Nothing else needs installing.
#
#   sh installer/build.sh pc     the PC server stick image
#   sh installer/build.sh pi     the Raspberry Pi ring station image
#   sh installer/build.sh all    both
#
# Results go to installer/out/. See installer/README.md.
set -eu

what=${1:-all}
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/.." && pwd)

# Git Bash on Windows rewrites paths that start with a slash. Docker needs
# them as they are, and it needs the Windows form of the repository path.
export MSYS_NO_PATHCONV=1
if pwd -W >/dev/null 2>&1; then
  repo_for_docker=$(cd "$repo" && pwd -W)
else
  repo_for_docker=$repo
fi

version=$(sed -n 's/^  "version": "\([^"]*\)".*/\1/p' "$repo/package.json" | head -n 1)
[ -n "$version" ] || { echo "Could not read the version from package.json" >&2; exit 1; }
# Caddy, for the secure address (https): the version chosen for the
# "https" profile in docker-compose.yml, so both use the same one.
caddy_image=$(sed -n 's/^ *image: \(caddy:[^ ]*\)$/\1/p' "$repo/docker-compose.yml" | head -n 1)
[ -n "$caddy_image" ] || { echo "Could not read Caddy's image from docker-compose.yml" >&2; exit 1; }
mkdir -p "$repo/installer/out/cache"

# Both builds run privileged (they need loop devices), with a filter that
# turns whole-machine sync() into a no-op: see installer/no-global-sync.json.
run_builder() {
  name=$1
  shift
  docker run --rm --privileged --name "$name" \
    --security-opt "seccomp=$repo_for_docker/installer/no-global-sync.json" \
    -v "$repo_for_docker:/work" \
    -e OPENRING_VERSION="$version" \
    -e OPENRING_CADDY_IMAGE="$caddy_image" \
    -e OPENRING_REUSE_SYSTEM \
    -e OPENRING_RELEASE_URL \
    -e PI_GEN_REF \
    "$@"
}

build_pc() {
  echo "== Building the OpenRing app image for PCs (linux/amd64), version $version"
  docker build --platform linux/amd64 -t "openring-server:$version" "$repo_for_docker"
  echo "== Saving it for the stick"
  docker save "openring-server:$version" | gzip -1 > "$repo/installer/out/cache/openring-server-$version-amd64.tar.gz"
  echo "== Getting Caddy ($caddy_image, linux/amd64) for the secure address"
  docker pull --platform linux/amd64 "$caddy_image"
  docker save --platform linux/amd64 "$caddy_image" | gzip -1 > "$repo/installer/out/cache/openring-caddy-amd64.tar.gz"
  echo "== Building the stick image (this takes a while)"
  docker build -t openring-pc-builder "$repo_for_docker/installer/pc"
  # The script is copied first, so editing it during a build is harmless.
  run_builder openring-pc-build -v openring-pc-cache:/cache \
    openring-pc-builder sh -c "cp /work/installer/pc/build.sh /tmp/build.sh && exec bash /tmp/build.sh"
}

build_pi() {
  echo "== Building the ring station image, version $version"
  docker build -t openring-pi-builder "$repo_for_docker/installer/pi"
  run_builder openring-pi-build -v openring-pi-cache:/cache \
    openring-pi-builder sh -c "cp /work/installer/pi/build.sh /tmp/build.sh && exec bash /tmp/build.sh"
}

case $what in
  pc) build_pc ;;
  pi) build_pi ;;
  all) build_pc; build_pi ;;
  *) echo "Usage: sh installer/build.sh pc|pi|all" >&2; exit 2 ;;
esac
echo "== Done. Look in installer/out/"
