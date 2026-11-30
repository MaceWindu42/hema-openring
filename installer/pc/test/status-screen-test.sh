#!/bin/sh
# Tests for the status screen's server side (openring-status-screen, its
# unit and udev rule) with made-up network, OpenRing and board, in a
# throwaway container. From the repository folder (Git Bash on Windows):
#
#   sh installer/pc/test/status-screen-test.sh
#
# It checks:
#   - the address choice (openring_addresses in common.sh, which the
#     server's own screen uses too): Docker's cards left out, 169.254 last;
#   - the messages: exactly the lines the screen's PC preview draws
#     (firmware/status-screen/host/examples.txt), each state of the
#     server's own screen, OpenRing not answering, an old server with no
#     version in its answer, the event's clock kept while OpenRing is
#     away, and text that needs escaping;
#   - the service: nothing written and nothing made with no board, a line
#     at once when a board appears and again when it is plugged in again,
#     a line on a change and every SEND seconds, carrying on when the board
#     is unplugged or stops reading, and "off" when it is stopped;
#   - the update: every status screen file is one an update may write (the
#     same checks openring-update makes), the unit is in enabled-units, and
#     make-bundles.sh puts them all, with the screen's program, in the
#     server update.
# shellcheck disable=SC2016 # wait_for is given code to run later, in single quotes on purpose
set -eu

if [ "${1:-}" != --inside ]; then
  here=$(cd "$(dirname "$0")" && pwd)
  repo=$(cd "$here/../../.." && pwd)
  export MSYS_NO_PATHCONV=1
  if pwd -W >/dev/null 2>&1; then repo_for_docker=$(cd "$repo" && pwd -W); else repo_for_docker=$repo; fi
  # The PC builder image: Debian 13 with the same shell tools as the server,
  # and openssl for make-bundles.sh.
  docker build -q -t openring-pc-builder "$repo_for_docker/installer/pc" >/dev/null
  exec docker run --rm --name openring-status-screen-test -v "$repo_for_docker:/repo:ro" \
    openring-pc-builder sh /repo/installer/pc/test/status-screen-test.sh --inside
fi

repo=/repo
rootfs=$repo/installer/pc/rootfs
failures=0
pass() { printf 'ok    %s\n' "$*"; }
fail() { printf 'FAIL  %s\n' "$*"; failures=$((failures + 1)); }
check() {
  name=$1
  shift
  if "$@"; then pass "$name"; else fail "$name"; fi
}
same() {
  if [ "$2" = "$3" ]; then pass "$1"; else fail "$1"; printf '      wanted: %s\n      got:    %s\n' "$3" "$2"; fi
}

# ---- A pretend server ---------------------------------------------------------
install -D -m 644 "$rootfs/usr/local/lib/openring/common.sh" /usr/local/lib/openring/common.sh
install -D -m 644 "$rootfs/usr/local/lib/openring/openring-status-screen.rules" /usr/local/lib/openring/openring-status-screen.rules
install -D -m 755 "$rootfs/usr/local/sbin/openring-status-screen" /usr/local/sbin/openring-status-screen
mkdir -p /opt/openring /var/lib/openring /run/openring /tmp/fake
echo 0.2.0 > /opt/openring/VERSION

# Made-up commands, first on the PATH: ip prints /tmp/fake/ip, curl prints
# /tmp/fake/health (or fails like curl with no answer when it is missing),
# and date answers "now" from /tmp/fake/now when it is there.
cat > /tmp/fake/ip <<'EOF'
#!/bin/sh
cat /tmp/fake/ip-output 2>/dev/null
EOF
cat > /tmp/fake/curl <<'EOF'
#!/bin/sh
[ -f /tmp/fake/health ] || exit 7
cat /tmp/fake/health
EOF
cat > /tmp/fake/date <<'EOF'
#!/bin/sh
if [ -s /tmp/fake/now ]; then
  now=$(cat /tmp/fake/now)
  case "$*" in
    "+%s") echo "$now"; exit 0 ;;
    "+%H:%M") exec /bin/date -u -d "@$now" +%H:%M ;;
  esac
fi
exec /bin/date "$@"
EOF
chmod 755 /tmp/fake/*
export PATH="/tmp/fake:$PATH"

addresses() {
  : > /tmp/fake/ip-output
  index=2
  for pair in "$@"; do
    card=${pair%%=*} address=${pair#*=}
    printf '%s: %s    inet %s/24 brd 0.0.0.0 scope global dynamic %s\\       valid_lft 86000sec preferred_lft 86000sec\n' \
      "$index" "$card" "$address" "$card" >> /tmp/fake/ip-output
    index=$((index + 1))
  done
}
# console STATE FIRST_TIME: what the server's own screen worked out, written now.
console() {
  printf '%s %s\n' "$1" "$2" > /run/openring/console-state
  if [ -s /tmp/fake/now ]; then touch -d "@$(cat /tmp/fake/now)" /run/openring/console-state; fi
}
health() { printf '{"storage":"fast","writeMs":3,"stallMs":null,"pollMs":{"score":2000},"version":"%s","utcOffsetMinutes":%s}' "$1" "$2" > /tmp/fake/health; }
# at HH:MM OFFSET: makes "now" the moment it is HH:MM on a clock OFFSET
# minutes from UTC, on 29 November 2026.
at() {
  hour=$(echo "$1" | cut -d: -f1 | sed 's/^0//') minute=$(echo "$1" | cut -d: -f2 | sed 's/^0//')
  echo $(($(/bin/date -u -d 2026-11-29 +%s) + (hour * 60 + minute - $2) * 60)) > /tmp/fake/now
}
line() { openring-status-screen --line; }
example() { awk -F '\t' -v name="$1" '$1 == name { print $3 }' "$repo/firmware/status-screen/host/examples.txt"; }

# ---- The address choice -----------------------------------------------------------
echo "== The address choice"
# shellcheck source=SCRIPTDIR/../rootfs/usr/local/lib/openring/common.sh
. /usr/local/lib/openring/common.sh
addresses eno1=192.168.10.112 docker0=172.17.0.1 br-1a2b=172.18.0.1 veth9=172.19.0.1 wlp2s0=10.42.0.1
same "Docker's own cards are left out; the first card's address comes first" \
  "$(openring_addresses | tr '\n' ' ')" "192.168.10.112 10.42.0.1 "
addresses eno1=169.254.7.7 enx00e0=192.168.1.5 wlp2s0=169.254.9.9
same "169.254 addresses come last, in their order" "$(openring_addresses | tr '\n' ' ')" "192.168.1.5 169.254.7.7 169.254.9.9 "
addresses
same "no address: nothing" "$(openring_addresses)" ""

# ---- The messages -----------------------------------------------------------------------
echo "== The messages"
health 0.2.1 -300
addresses eno1=192.168.10.112
at 14:05 -300; console running 0
same "ready: the preview's line exactly" "$(line)" "$(example ready)"
addresses eno1=192.168.10.112 wlp2s0=10.42.0.1
same "two addresses: the preview's line exactly" "$(line)" "$(example two-addresses)"
addresses
at 08:30 -300; console running 0
same "no address: the preview's line exactly" "$(line)" "$(example no-address)"
addresses eno1=10.0.0.5
at 09:12 -300; console setup 1
same "setting up for the first time: the preview's line exactly" "$(line)" "$(example starting)"
addresses eno1=192.168.1.23
at 11:47 -300; console stopping 0
same "keeps stopping: the preview's line exactly" "$(line)" "$(example problem)"

addresses eno1=192.168.10.112
at 14:05 -300
state_of() { line | sed -n 's/.*"state":"\([a-z]*\)","reason":"\([^"]*\)".*/\1: \2/p'; }
console disk 0;     same "disk problem (on a drive)" "$(state_of)" "problem: The drive has a problem"
console failed 0;   same "failed" "$(state_of)" "problem: Something went wrong. Restart once."
console stuck 0;    same "stuck" "$(state_of)" "problem: Stuck for 30 minutes. Restart once."
console setup 0;    same "getting ready after the first time" "$(state_of)" "starting: Getting ready. Leave it on."
console starting 0; same "starting, but OpenRing answers" "$(state_of)" "ready: OpenRing is running"
rm -f /tmp/fake/health
console running 0;  same "running, but OpenRing does not answer now" "$(state_of)" "starting: OpenRing is starting"
health 0.2.1 -300
console failed 0
echo $(($(cat /tmp/fake/now) + 120)) > /tmp/fake/now
same "the server's screen has not said for 2 minutes: OpenRing's answer decides" "$(state_of)" "ready: OpenRing is running"
rm -f /run/openring/console-state
same "no word from the server's screen at all: OpenRing's answer decides" "$(state_of)" "ready: OpenRing is running"

at 14:05 -300; console running 0
health 0.2.1 60
same "the event's clock from OpenRing's offset" "$(line | sed -n 's/.*"time":"\([0-9:]*\)".*/\1/p')" "20:05"
same "the offset is kept" "$(cat /var/lib/openring/status-screen-offset)" "60"
rm -f /tmp/fake/health
same "OpenRing away: the kept offset still gives the event's clock" "$(line | sed -n 's/.*"time":"\([0-9:]*\)".*/\1/p')" "20:05"
same "OpenRing away: the version from the server's own file" "$(line | sed -n 's/.*"version":"\([^"]*\)".*/\1/p')" "0.2.0"
rm -f /var/lib/openring/status-screen-offset
same "never an offset: the server's own clock" "$(line | sed -n 's/.*"time":"\([0-9:]*\)".*/\1/p')" "19:05"
printf '{"storage":"fast"}' > /tmp/fake/health
same "an older OpenRing with no version in its answer: the server's own file" \
  "$(line | sed -n 's/.*"version":"\([^"]*\)".*/\1/p')" "0.2.0"
printf '{"version":"0.2.1;rm","utcOffsetMinutes":99999}' > /tmp/fake/health
same "an odd version or offset is not used" "$(line | sed -n 's/.*"version":"\([^"]*\)","time":"\([0-9:]*\)".*/\1 \2/p')" "0.2.0 19:05"

(
  export OPENRING_STATUS_LIBRARY=1
  # shellcheck source=SCRIPTDIR/../rootfs/usr/local/sbin/openring-status-screen
  . /usr/local/sbin/openring-status-screen
  same "quotes, backslashes and control characters are escaped" \
    "$(json_string "$(printf 'a "b" \\c\td')")" '"a \"b\" \\cd"'
  same "a whole message with no addresses has no QR code" \
    "$(message off "" 1.0 18:32)" '{"v":1,"state":"off","reason":"","addr":[],"name":"openring.local","port":3400,"version":"1.0","time":"18:32"}'
)
rm -f /tmp/fake/now

# ---- The service ------------------------------------------------------------------------------
echo "== The service"
health 0.2.1 -300
# A still clock, so a new minute cannot count as a change.
at 14:05 -300
console running 0
addresses eno1=192.168.10.112
export OPENRING_STATUS_DEVICE=/tmp/board OPENRING_STATUS_RULES_DIR=/tmp/rules OPENRING_STATUS_LOOK=1 \
  OPENRING_STATUS_SEND=30 OPENRING_STATUS_WRITE_LIMIT=1
lines() { if [ -f /tmp/board ]; then wc -l < /tmp/board | tr -d ' '; else echo 0; fi; }
# wait_for TEST SECONDS: until TEST is true, at most SECONDS.
wait_for() {
  waited=0
  while ! eval "$1"; do
    waited=$((waited + 1))
    [ "$waited" -le "$2" ] || return 1
    sleep 1
  done
}
rm -f /tmp/board
openring-status-screen 2>/tmp/service.log &
service=$!
sleep 3
check "no board: still running" kill -0 "$service"
check "no board: nothing made where the board would be" test ! -e /tmp/board
check "the udev rule is put in place" cmp -s /tmp/rules/70-openring-status-screen.rules /usr/local/lib/openring/openring-status-screen.rules
: > /tmp/board
check "a board appears: a line at once" wait_for '[ "$(lines)" -ge 1 ]' 3
check "the line is the message" grep -qxF "$(line)" /tmp/board
sleep 3
same "nothing changed: nothing more sent before SEND seconds" "$(lines)" 1
health 0.2.2 -300
check "a change: sent at once" wait_for '[ "$(lines)" -ge 2 ] && tail -n 1 /tmp/board | grep -q 0.2.2' 3
rm -f /tmp/board
sleep 3
check "unplugged: still running" kill -0 "$service"
check "unplugged: nothing made where the board was" test ! -e /tmp/board
: > /tmp/board
check "plugged in again: a line at once" wait_for '[ "$(lines)" -ge 1 ]' 3
kill -TERM "$service"
check "stopped: it ends quickly" wait_for '! kill -0 "$service" 2>/dev/null' 4
check "stopped: it says off" sh -c 'tail -n 1 /tmp/board | grep -q "\"state\":\"off\""'
check "the log says when a board came and went" grep -q 'status screen unplugged' /tmp/service.log

# The real clock again, so seconds pass.
rm -f /tmp/fake/now /tmp/board
console running 0
: > /tmp/board
OPENRING_STATUS_SEND=2 openring-status-screen 2>/dev/null &
service=$!
check "every SEND seconds anyway" wait_for '[ "$(lines)" -ge 3 ]' 8
kill -TERM "$service"; wait "$service" 2>/dev/null || true

# A board that stops reading: the write is cut off, the service carries on.
rm -f /tmp/board
mkfifo /tmp/board
openring-status-screen 2>/dev/null &
service=$!
sleep 4
check "a board that does not read: still running" kill -0 "$service"
kill -TERM "$service"
check "a board that does not read: still stops quickly" wait_for '! kill -0 "$service" 2>/dev/null' 4
rm -f /tmp/board

# ---- The update ------------------------------------------------------------------------------
echo "== The update"
eval "$(sed -n '/^system_path_ok() {/,/^}/p; /^listed() {/,/^}/p' "$rootfs/usr/local/sbin/openring-update")"
for path in usr/local/sbin/openring-status-screen usr/local/lib/openring/openring-status-screen.rules \
    usr/local/lib/openring/openring-status-screen.bin etc/systemd/system/openring-status-screen.service; do
  check "an update may write $path" system_path_ok "$path"
  check "the server's file list names $path" listed "$path" "$rootfs/usr/local/lib/openring/system-files"
done
check "the unit is turned on by the image and by updates" grep -qx openring-status-screen.service "$rootfs/usr/local/lib/openring/enabled-units"

# make-bundles.sh in a copy of the repository, with stand-in images.
mkdir -p /tmp/work/firmware/status-screen/out /tmp/work/installer/out/cache
(cd "$repo" && tar -cf - --exclude=installer/out installer docker/https package.json) | tar -xf - -C /tmp/work
echo app > /tmp/work/installer/out/cache/openring-server-9.9.9-amd64.tar.gz
echo caddy > /tmp/work/installer/out/cache/openring-caddy-amd64.tar.gz
printf 'screen program' > /tmp/work/firmware/status-screen/out/openring-status-screen-9.9.9.bin
rm -f /work && ln -s /tmp/work /work
if OPENRING_VERSION=9.9.9 OPENRING_CADDY_IMAGE=caddy:2 OPENRING_SIGNING_KEY_FILE='' sh /work/installer/make-bundles.sh all >/tmp/bundles.log 2>&1; then
  pass "make-bundles.sh makes the update"
  mkdir -p /tmp/bundle /tmp/system
  tar -xzf /tmp/work/installer/out/openring-server-update-9.9.9.tar.gz -C /tmp/bundle
  tar -xzf /tmp/bundle/system.tar.gz -C /tmp/system
  for path in usr/local/sbin/openring-status-screen usr/local/lib/openring/openring-status-screen.rules \
      usr/local/lib/openring/openring-status-screen.bin etc/systemd/system/openring-status-screen.service; do
    check "the update carries $path" test -s "/tmp/system/$path"
  done
  same "the script is a program in the update" "$(stat -c %a /tmp/system/usr/local/sbin/openring-status-screen)" 755
  same "the screen's program in the update is the one built" "$(cat /tmp/system/usr/local/lib/openring/openring-status-screen.bin)" "screen program"
else
  fail "make-bundles.sh makes the update"
  cat /tmp/bundles.log
fi

echo
if [ "$failures" = 0 ]; then echo "Status screen tests: all passed"; else echo "Status screen tests: $failures failed"; fi
[ "$failures" = 0 ]
