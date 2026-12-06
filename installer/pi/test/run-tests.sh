#!/bin/sh
# Runs shellcheck on every installer script (and the secure address's
# caddy-run), then the ring station's unit tests (the server address typed
# on the station, the different network hint, the browser profile's in-use
# marks, the secure address and the clock), its update tests (updates from
# the server, installing them, going back) and its window placement test,
# and the server updater's own tests (installer/pc/test/update-unit-test.sh:
# the version order, releases only or test versions too), in a throwaway
# container. From the repository folder:
#
#   sh installer/pi/test/run-tests.sh
#
# OPENRING_PI_TESTS=unit,update runs only those (unit, update, placement,
# server).
# OPENRING_PI_TEST_IMAGE names the test image (openring-kiosk-test), for
# keeping a second one, say with another Chromium, beside it.
set -eu
image=${OPENRING_PI_TEST_IMAGE:-openring-kiosk-test}
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../../.." && pwd)
export MSYS_NO_PATHCONV=1
if pwd -W >/dev/null 2>&1; then repo_for_docker=$(cd "$repo" && pwd -W); else repo_for_docker=$repo; fi
mkdir -p "$repo/installer/out"

docker build -q -t "$image" "$repo_for_docker/installer/pi/test" >/dev/null
docker run --rm --name "$image" --shm-size=1g -v "$repo_for_docker:/work" \
  -e OPENRING_PI_TESTS="${OPENRING_PI_TESTS:-unit,update,placement,server}" \
  "$image" sh -c '
    cd /work/installer
    status=0
    echo "== shellcheck"
    if shellcheck -x \
      build.sh make-bundles.sh pc/build.sh pc/grub-stick-menu pi/build.sh \
      pc/rootfs/usr/local/sbin/openring-* \
      pc/rootfs/usr/local/lib/openring/common.sh \
      pc/test/*.sh \
      pi/stage-openring/prerun.sh pi/stage-openring/00-kiosk/00-run-chroot.sh pi/stage-openring/00-kiosk/01-run.sh \
      pi/stage-openring/00-kiosk/files/openring-kiosk \
      pi/stage-openring/00-kiosk/files/openring-kiosk-session \
      pi/stage-openring/00-kiosk/files/openring-kiosk-boot \
      pi/stage-openring/00-kiosk/files/openring-kiosk-update \
      pi/test/*.sh \
      ../docker/https/caddy-run
    then echo "shellcheck: no problems"
    else echo "shellcheck: problems found, see above"; status=1
    fi
    echo "== the ring station helper and the test scripts (python)"
    for script in pi/stage-openring/00-kiosk/files/openring-kiosk-helper pi/test/settings-fit.py pi/test/key-places.py pi/test/fake-server.py; do
      python3 -c "import ast, sys; ast.parse(open(sys.argv[1]).read())" "$script" || status=1
    done && echo "python: no problems"
    for test in unit update placement server; do
      case ",$OPENRING_PI_TESTS," in *",$test,"*) ;; *) continue ;; esac
      case $test in
        server) cp /work/installer/pc/test/update-unit-test.sh "/tmp/$test-test.sh"; echo "== the server updater (openring-update)" ;;
        *) cp "/work/installer/pi/test/$test-test.sh" "/tmp/$test-test.sh" ;;
      esac
      su tester -c "bash /tmp/$test-test.sh" || status=1
    done
    exit $status
  '
