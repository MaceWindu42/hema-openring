#!/bin/bash
# Builds the Raspberry Pi ring station image with pi-gen, the tool that
# builds Raspberry Pi OS itself: Raspberry Pi OS Lite (64-bit, trixie) plus
# a small X11 kiosk from installer/pi/stage-openring.
#
# Run by installer/build.sh inside the openring-pi-builder container, as
# root and privileged (pi-gen needs loop devices and arm64 emulation).
#   /work   the repository
#   /cache  a Docker volume kept between builds
#
# Output: /work/installer/out/openring-ring-station-$OPENRING_VERSION.img.xz,
#         a .sha256 file and a Raspberry Pi Imager manifest next to it.
set -euo pipefail

version=${OPENRING_VERSION:?set OPENRING_VERSION}
# The pi-gen release that built the current Raspberry Pi OS (64-bit).
pi_gen_ref=${PI_GEN_REF:-2026-10-06-raspios-trixie-arm64}
# Where the release files will be downloadable, for the Imager manifest.
release_base=${OPENRING_RELEASE_URL:-https://github.com/MaceWindu42/hema-openring/releases/download/v$version}
out=/work/installer/out
pigen=/cache/pi-gen
name=openring-ring-station-$version
started=$(date +%s)

log() { printf '\n== %s\n' "$*"; }

# ---- Arm64 emulation -------------------------------------------------------
if [ ! -e /proc/sys/fs/binfmt_misc/register ]; then
  mount -t binfmt_misc binfmt_misc /proc/sys/fs/binfmt_misc
fi
if ! arch-test arm64 >/dev/null 2>&1; then
  log "Turning on arm64 emulation"
  update-binfmts --enable qemu-aarch64 || true
fi
arch-test arm64

# ---- pi-gen ------------------------------------------------------------------
log "Getting pi-gen $pi_gen_ref"
if [ ! -d "$pigen/.git" ]; then
  git clone --quiet https://github.com/RPi-Distro/pi-gen.git "$pigen"
fi
git -C "$pigen" fetch --quiet --tags origin
git -C "$pigen" checkout --quiet --force "$pi_gen_ref"
git -C "$pigen" clean --quiet -fdx -e work -e deploy

rm -rf "$pigen/stage-openring"
cp -r /work/installer/pi/stage-openring "$pigen/stage-openring"
printf '%s\n' "$version" > "$pigen/stage-openring/00-kiosk/files/VERSION"
# The public keys a ring station update must be signed with, chosen by
# installer/make-bundles.sh (installer/build.sh pi runs it first).
ls "$out"/signing/trusted/*.pub >/dev/null 2>&1 || { echo "Missing installer/out/signing/trusted (run installer/build.sh pi)" >&2; exit 1; }
cp "$out"/signing/trusted/*.pub "$pigen/stage-openring/00-kiosk/files/"
chmod +x "$pigen/stage-openring/prerun.sh" "$pigen/stage-openring/00-kiosk/01-run.sh"
# Only our stage makes an image, not the plain Lite one.
touch "$pigen/stage2/SKIP_IMAGES"

cat > "$pigen/config" <<EOF
IMG_NAME=$name
PI_GEN_RELEASE="HEMA OpenRing ring station (built on Raspberry Pi OS)"
RELEASE=trixie
DEPLOY_COMPRESSION=xz
COMPRESSION_LEVEL=6
TARGET_HOSTNAME=openring-ring
ENABLE_CLOUD_INIT=1
ENABLE_SSH=0
# No first-start wizard asking for a user on the screen, which would stop
# the kiosk until someone typed at it. The user for looking after a station
# comes from Raspberry Pi Imager's settings. The built-in "pi" account gets
# a random password nobody knows, and stage-openring locks it.
FIRST_USER_NAME=pi
FIRST_USER_PASS=$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9')
DISABLE_FIRST_BOOT_USER_RENAME=1
STAGE_LIST="stage0 stage1 stage2 stage-openring"
WORK_DIR=$pigen/work
DEPLOY_DIR=$pigen/deploy
EOF

log "Running pi-gen (an hour or more under emulation)"
rm -rf "$pigen/deploy"
(cd "$pigen" && ./build.sh -c config)

image=$(find "$pigen/deploy" -name "*$name*.img.xz" | head -n 1)
[ -n "$image" ] || { echo "pi-gen made no image" >&2; exit 1; }
cp "$image" "$out/$name.img.xz"
(cd "$out" && sha256sum "$name.img.xz" > "$name.img.xz.sha256")

log "Writing the Raspberry Pi Imager manifest"
extract_size=$(xz --robot --list "$out/$name.img.xz" | awk '$1 == "totals" { print $5 }')
extract_sha256=$(xz -dc "$out/$name.img.xz" | sha256sum | cut -d' ' -f1)
download_size=$(stat -c %s "$out/$name.img.xz")
download_sha256=$(cut -d' ' -f1 "$out/$name.img.xz.sha256")
python3 - "$out/$name.rpi-imager-manifest" <<EOF
import json, sys
entry = {
    "name": "HEMA OpenRing ring station $version",
    "description": "HEMA OpenRing ring station (built on Raspberry Pi OS). The scorekeeper page on the touchscreen and the scoreboard on the TV.",
    "icon": "https://downloads.raspberrypi.com/raspios_lite_arm64/Raspberry_Pi_OS_(64-bit).png",
    "url": "$release_base/$name.img.xz",
    "extract_size": $extract_size,
    "extract_sha256": "$extract_sha256",
    "image_download_size": $download_size,
    "image_download_sha256": "$download_sha256",
    "release_date": "$(date -u +%Y-%m-%d)",
    "init_format": "cloudinit-rpi",
    "devices": ["pi5-64bit", "pi4-64bit"],
    "capabilities": ["user_required"],
    "architecture": "armv8",
}
with open(sys.argv[1], "w") as f:
    json.dump({"os_list": [entry]}, f, indent=2)
EOF
ls -l "$out/$name".*
log "Finished in $(( ($(date +%s) - started) / 60 )) minutes"
