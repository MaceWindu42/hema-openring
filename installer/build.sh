#!/bin/sh
# Builds the OpenRing images on any computer with Docker: Windows (Git Bash),
# macOS or Linux. Nothing else needs installing.
#
#   sh installer/build.sh pc        the PC server stick image, the
#                                   signed update files (server and ring
#                                   station) and the status screen's
#                                   program
#   sh installer/build.sh pi        the Raspberry Pi ring station image
#   sh installer/build.sh all       both
#   sh installer/build.sh bundles   only the signed update files, from the
#                                   app and Caddy files a pc build left
#   sh installer/build.sh app       only the app image and Caddy's, saved
#                                   for the update files (no stick image)
#   sh installer/build.sh updates   the update files and nothing else: the
#                                   app, Caddy, the status screen's program
#                                   and the bundles, as for a test version
#                                   (.github/workflows/test-versions.yml)
#
# Each uses the version in package.json; a test version's build sets it
# there first (npm version 0.4.0-test.12 --no-git-tag-version).
#
# Results go to installer/out/. See installer/README.md.
#
# The update files are signed with the key in OPENRING_SIGNING_KEY (the key
# itself, as the release workflow passes it) or OPENRING_SIGNING_KEY_FILE
# (a file holding it), or else with a test key made in installer/out/signing
# the first time (see installer/make-bundles.sh).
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

if [ -z "${OPENRING_SIGNING_KEY:-}" ] && [ -n "${OPENRING_SIGNING_KEY_FILE:-}" ]; then
  OPENRING_SIGNING_KEY=$(cat "$OPENRING_SIGNING_KEY_FILE")
  export OPENRING_SIGNING_KEY
fi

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

# make_bundles keys|station|all: the signing key and the signed update
# files, made in the PC builder container (it has tar, openssl and
# sha256sum). See installer/make-bundles.sh.
make_bundles() {
  docker build -q -t openring-pc-builder "$repo_for_docker/installer/pc" >/dev/null
  docker run --rm --name openring-bundles -v "$repo_for_docker:/work" \
    -e OPENRING_VERSION="$version" -e OPENRING_CADDY_IMAGE="$caddy_image" \
    -e OPENRING_SIGNING_KEY -e GITHUB_ACTIONS -e OPENRING_TEST_KEY_OK \
    -e OPENRING_BUNDLE_VERSION -e OPENRING_BUNDLE_APP_IMAGE -e OPENRING_BUNDLE_APP_IMAGE_FILE -e OPENRING_BUNDLE_OUT \
    openring-pc-builder sh /work/installer/make-bundles.sh "$1"
}

# The app image and Caddy's, saved where the stick and the bundles take
# them from.
build_app() {
  echo "== Building the OpenRing app image for PCs (linux/amd64), version $version"
  docker build --platform linux/amd64 -t "openring-server:$version" "$repo_for_docker"
  echo "== Saving it for the stick and the update file"
  docker save "openring-server:$version" | gzip -1 > "$repo/installer/out/cache/openring-server-$version-amd64.tar.gz"
  echo "== Getting Caddy ($caddy_image, linux/amd64) for the secure address"
  docker pull --platform linux/amd64 "$caddy_image"
  docker save --platform linux/amd64 "$caddy_image" | gzip -1 > "$repo/installer/out/cache/openring-caddy-amd64.tar.gz"
}

build_updates() {
  build_app
  echo "== Building the status screen's program (firmware/status-screen)"
  sh "$repo/firmware/status-screen/build.sh"
  echo "== Making the signed update files"
  make_bundles all
}

build_pc() {
  build_updates
  echo "== Building the stick image (this takes a while)"
  docker build -t openring-pc-builder "$repo_for_docker/installer/pc"
  # The script is copied first, so editing it during a build is harmless.
  run_builder openring-pc-build -v openring-pc-cache:/cache \
    openring-pc-builder sh -c "cp /work/installer/pc/build.sh /tmp/build.sh && exec bash /tmp/build.sh"
}

build_pi() {
  echo "== Choosing the key ring station updates must be signed with"
  make_bundles keys
  echo "== Building the ring station image, version $version"
  docker build -t openring-pi-builder "$repo_for_docker/installer/pi"
  run_builder openring-pi-build -v openring-pi-cache:/cache \
    openring-pi-builder sh -c "cp /work/installer/pi/build.sh /tmp/build.sh && exec bash /tmp/build.sh"
}

case $what in
  pc) build_pc ;;
  pi) build_pi ;;
  all) build_pc; build_pi ;;
  bundles) make_bundles all ;;
  app) build_app ;;
  updates) build_updates ;;
  *) echo "Usage: sh installer/build.sh pc|pi|all|bundles|app|updates" >&2; exit 2 ;;
esac
echo "== Done. Look in installer/out/"
