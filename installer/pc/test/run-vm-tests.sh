#!/bin/sh
# Tests the PC server stick image in virtual PCs. From the repository folder:
#
#   sh installer/pc/test/run-vm-tests.sh                 every test
#   sh installer/pc/test/run-vm-tests.sh stick install   only these
#
# Uses KVM when Docker offers it, which is much faster; otherwise QEMU's
# own emulation, which works but is slow. OpenRing inside the virtual PC is
# also reachable from this computer at http://localhost:18401 while a test
# runs. The virtual disks are deleted at the end.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../../.." && pwd)
export MSYS_NO_PATHCONV=1
if pwd -W >/dev/null 2>&1; then repo_for_docker=$(cd "$repo" && pwd -W); else repo_for_docker=$repo; fi
tests=${*:-stick install copy update bundle interrupted nodisk bios secureboot slow}
version=$(sed -n 's/^  "version": "\([^"]*\)".*/\1/p' "$repo/package.json" | head -n 1)
# The version the update and bundle tests update to: the next patch,
# marked update-test (0.4.0 to 0.4.1-update-test), which the version order
# puts after this one, as a real update would be.
update_version=$(printf '%s\n' "${version%%-*}" | awk -F. '{ printf "%d.%d.%d-update-test", $1, $2, $3 + 1 }')

# The update and bundle tests need an "update": the same app under a new name.
case " $tests " in
  *" update "*|*" bundle "*)
    update="$repo/installer/out/cache/openring-server-$update_version-amd64.tar.gz"
    if [ ! -s "$update" ]; then
      docker tag "openring-server:$version" "openring-server:$update_version"
      docker save "openring-server:$update_version" | gzip -1 > "$update"
      docker rmi "openring-server:$update_version" >/dev/null
    fi
    ;;
esac
# The bundle test needs update files signed with this computer's test key
# (the one the image was built to trust): a good one with that app, and the
# tampered, damaged and broken ones make-test-bundles.sh makes from it.
case " $tests " in
  *" bundle "*)
    rm -rf "$repo/installer/out/test-bundles"
    OPENRING_BUNDLE_VERSION="$update_version" OPENRING_BUNDLE_APP_IMAGE="openring-server:$update_version" \
    OPENRING_BUNDLE_APP_IMAGE_FILE="/work/installer/out/cache/openring-server-$update_version-amd64.tar.gz" \
    OPENRING_BUNDLE_OUT=/work/installer/out/test-bundles \
      sh "$repo/installer/build.sh" bundles
    docker run --rm --name openring-test-bundles -v "$repo_for_docker:/work" -e OPENRING_VERSION="$version" \
      openring-pc-builder sh /work/installer/pc/test/make-test-bundles.sh
    ;;
esac

kvm=""
if docker run --rm --device /dev/kvm debian:trixie test -w /dev/kvm >/dev/null 2>&1; then
  kvm="--device /dev/kvm"
fi

docker build -q -t openring-qemu-test "$repo_for_docker/installer/pc/test" >/dev/null
status=0
# shellcheck disable=SC2086 # $kvm and $tests are lists of words
docker run --rm --name openring-qemu-test $kvm -p 127.0.0.1:18401:18500 -e OPENRING_VM_HOLD -e OPENRING_VM_IMAGE \
  -e OPENRING_SLOW_MINUTES -e OPENRING_SLOW_PHASES -e OPENRING_SLOW_BPS_WR -e OPENRING_SLOW_IOPS_WR -e OPENRING_SLOW_BPS_RD \
  -v "$repo_for_docker:/work" -v openring-vm:/vm \
  openring-qemu-test sh -c 'cp /work/installer/pc/test/vm-test.sh /tmp/vm-test.sh && exec bash /tmp/vm-test.sh "$@"' vm-test $tests || status=$?
docker volume rm openring-vm >/dev/null
exit "$status"
