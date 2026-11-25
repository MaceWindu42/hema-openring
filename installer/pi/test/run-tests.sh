#!/bin/sh
# Runs shellcheck on every installer script (and the secure address's
# caddy-run), then the ring station's unit tests (the server address typed
# on the station, the different network hint, the browser profile's in-use
# marks, the secure address and the clock) and its window placement test,
# in a throwaway container. From the repository folder:
#
#   sh installer/pi/test/run-tests.sh
set -eu
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../../.." && pwd)
export MSYS_NO_PATHCONV=1
if pwd -W >/dev/null 2>&1; then repo_for_docker=$(cd "$repo" && pwd -W); else repo_for_docker=$repo; fi
mkdir -p "$repo/installer/out"

docker build -q -t openring-kiosk-test "$repo_for_docker/installer/pi/test" >/dev/null
docker run --rm --name openring-kiosk-test --shm-size=1g -v "$repo_for_docker:/work" \
  openring-kiosk-test sh -c '
    cd /work/installer
    status=0
    echo "== shellcheck"
    if shellcheck -x \
      build.sh pc/build.sh pc/grub-stick-menu pi/build.sh \
      pc/rootfs/usr/local/sbin/openring-* \
      pc/rootfs/usr/local/lib/openring/common.sh \
      pc/test/*.sh \
      pi/stage-openring/prerun.sh pi/stage-openring/00-kiosk/01-run.sh \
      pi/stage-openring/00-kiosk/files/openring-kiosk \
      pi/stage-openring/00-kiosk/files/openring-kiosk-session \
      pi/stage-openring/00-kiosk/files/openring-kiosk-boot \
      pi/test/*.sh \
      ../docker/https/caddy-run
    then echo "shellcheck: no problems"
    else echo "shellcheck: problems found, see above"; status=1
    fi
    echo "== the ring station helper (python)"
    python3 -c "import ast, sys; ast.parse(open(sys.argv[1]).read())" pi/stage-openring/00-kiosk/files/openring-kiosk-helper && echo "helper: no problems" || status=1
    cp /work/installer/pi/test/unit-test.sh /tmp/unit-test.sh
    su tester -c "bash /tmp/unit-test.sh" || status=1
    cp /work/installer/pi/test/placement-test.sh /tmp/placement-test.sh
    su tester -c "bash /tmp/placement-test.sh" || status=1
    exit $status
  '
