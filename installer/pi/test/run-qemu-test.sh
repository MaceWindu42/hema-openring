#!/bin/sh
# Starts the built ring station image in a generic arm64 virtual machine
# and checks that the kiosk starts and asks for the right pages. From the
# repository folder, after building the image:
#
#   sh installer/pi/test/run-qemu-test.sh
#
# OPENRING_QEMU_KIOSK=tree runs the working tree's openring-kiosk in the
# image instead of its own, to try a change to it without building the
# image again (see qemu-test.sh).
#
# Slow: everything is emulated. Allow 30 to 60 minutes.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../../.." && pwd)
export MSYS_NO_PATHCONV=1
if pwd -W >/dev/null 2>&1; then repo_for_docker=$(cd "$repo" && pwd -W); else repo_for_docker=$repo; fi

# Debian's arm64 kernel, its start-up helper and its drivers, made once.
if ! docker run --rm -v openring-pi-qemu-kernel:/k debian:trixie test -s /k/modules.tar; then
  echo "== Preparing a Debian arm64 kernel (once, under emulation)"
  docker run --rm --platform linux/arm64 --name openring-pi-kernel --security-opt "seccomp=$repo_for_docker/installer/no-global-sync.json" -v openring-pi-qemu-kernel:/k debian:trixie sh -c '
    set -e
    apt-get update -qq
    DEBIAN_FRONTEND=noninteractive apt-get install -y -qq linux-image-arm64 >/dev/null
    cp -L /boot/vmlinuz-* /k/vmlinuz
    cp -L /boot/initrd.img-* /k/initrd.img
    tar -C / -cf /k/modules.tar lib/modules
  '
fi

docker build -q -t openring-pi-qemu-test -f "$repo_for_docker/installer/pi/test/qemu.Dockerfile" "$repo_for_docker/installer/pi/test" >/dev/null
status=0
docker run --rm --privileged --name openring-pi-qemu-test --security-opt "seccomp=$repo_for_docker/installer/no-global-sync.json" \
  -v "$repo_for_docker:/work" -v openring-pi-qemu-kernel:/k -v openring-pi-vm:/vm \
  -e OPENRING_QEMU_KIOSK="${OPENRING_QEMU_KIOSK:-image}" \
  openring-pi-qemu-test sh -c "cp /work/installer/pi/test/qemu-test.sh /tmp/qemu-test.sh && exec bash /tmp/qemu-test.sh" || status=$?
docker volume rm openring-pi-vm >/dev/null
exit "$status"
