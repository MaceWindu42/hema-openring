#!/bin/bash
# Tests the server's updater (openring-update) without a server: the
# version order it uses, the choice of releases only or test versions too
# (kept, reported to the desk, asked for by the desk), which version
# GitHub's answer leads to with each choice, trying the next newest when a
# download does not check out, a server on a test version going on to the
# release and never back, and the order of update files on USB sticks.
#
# GitHub is a folder served over http, and the updater is its functions
# only (OPENRING_UPDATE_SOURCE_ONLY), with installing the checked update
# (apply_verified) replaced by a line saying which version it would be:
# nothing is installed and no root is needed. Loading the images and
# starting the new version is the VM test's "bundle" test
# (installer/pc/test/vm-test.sh).
#
# Run inside the openring-kiosk-test container (see
# installer/pi/test/run-tests.sh, test "server"), as an ordinary user.
# Prints PASS or FAIL for each check and exits non-zero on any failure.
# pass always succeeds, so "check && pass || fail" is safe. The code run
# in the updater's own shell is in single quotes on purpose, so it expands
# there.
# shellcheck disable=SC2015,SC2016
set -u

UPDATE=/work/installer/pc/rootfs/usr/local/sbin/openring-update
COMMON=/work/installer/pc/rootfs/usr/local/lib/openring/common.sh
T=$(mktemp -d)
failures=0
pass() { echo "PASS: $*"; }
fail() { echo "FAIL: $*"; failures=$((failures + 1)); }

openssl genpkey -algorithm ed25519 -out "$T/key.pem" 2>/dev/null
openssl genpkey -algorithm ed25519 -out "$T/other.pem" 2>/dev/null
mkdir -p "$T/keys"
openssl pkey -in "$T/key.pem" -pubout -out "$T/keys/release-key.pub"

# GitHub: the API and the release downloads, as files.
G=$T/github
mkdir -p "$G/repos/x/releases/tags" "$G/download"
port=18471
python3 -m http.server --bind 127.0.0.1 --directory "$G" "$port" >/dev/null 2>&1 &
server_pid=$!
for _ in $(seq 1 30); do curl -fs -o /dev/null "http://127.0.0.1:$port/" && break; sleep 0.3; done

# updater COMMANDS: runs COMMANDS in a shell holding openring-update's
# functions, with its folders in $T/server and GitHub at the stand-in.
S=$T/server
updater() {
  OPENRING_UPDATE_SOURCE_ONLY=1 OPENRING_UPDATE_COMMON=$COMMON sh -c '
    . "$0"
    OPENRING_DIR=$1/opt OPENRING_STATE=$1/state OPENRING_RUN=$1/run KEYS=$2 WORK=$1/work
    VERSIONS=$OPENRING_STATE/versions CHECK=$OPENRING_STATE/update-check CHANNEL_FILE=$OPENRING_STATE/update-channel
    STATUS=$OPENRING_DIR/update-status REQUESTS=$OPENRING_DIR/requests STATIONS=$OPENRING_DIR/station-updates
    BACKUPS=$OPENRING_DIR/backups LOG_FILE=$1/log
    API=$3/repos/x/releases/latest REPO_API=$3/repos/x LIST_API=$3/repos/x/releases-list.json DOWNLOADS=$3/download
    apply_verified() { echo "APPLY $version"; }
    mkdir -p "$OPENRING_DIR" "$OPENRING_STATE" "$OPENRING_RUN" "$REQUESTS"
    '"$1" "$UPDATE" "$S" "$T/keys" "http://127.0.0.1:$port" 2>> "$T/stderr"
}
# A server at VERSION, with nothing else.
server_at() { rm -rf "$S"; mkdir -p "$S/opt"; echo "$1" > "$S/opt/VERSION"; }
channel_file() { cat "$S/state/update-channel" 2>/dev/null; }

# release VERSION KEY [prerelease]: a release on the stand-in GitHub, with
# a server update file signed with KEY and the release's SHA256SUMS.
release() {
  local v=$1 key=$2 dir=$T/bundle-$1
  rm -rf "$dir"
  mkdir -p "$dir" "$G/download/v$v"
  for part in app-image.tar.gz caddy-image.tar.gz system.tar.gz station-update.tar.gz; do
    echo "$part of $v" > "$dir/$part"
  done
  {
    echo "openring-update 1"
    echo "kind server"
    echo "version $v"
    echo "min-from 0.1.1"
    echo "built 2026-12-01T10:00:00Z"
    echo "app-image openring-server:$v"
    echo "caddy-image caddy:2.10.0"
    for part in app-image.tar.gz caddy-image.tar.gz system.tar.gz station-update.tar.gz; do
      echo "part $(sha256sum "$dir/$part" | cut -d' ' -f1) $part"
    done
  } > "$dir/manifest"
  openssl pkeyutl -sign -inkey "$key" -rawin -in "$dir/manifest" -out "$dir/manifest.sig"
  tar -C "$dir" -czf "$G/download/v$v/openring-server-update-$v.tar.gz" \
    manifest manifest.sig app-image.tar.gz caddy-image.tar.gz system.tar.gz station-update.tar.gz
  (cd "$G/download/v$v" && sha256sum "openring-server-update-$v.tar.gz" > SHA256SUMS)
  printf '{\n  "tag_name": "v%s",\n  "name": "%s",\n  "prerelease": %s,\n  "body": "Notes for %s",\n  "html_url": "https://github.com/x/releases/tag/v%s"\n}\n' \
    "$v" "$v" "${3:-false}" "$v" "$v" > "$G/repos/x/releases/tags/v$v"
}
# latest VERSION: what GitHub calls the latest release (never a pre-release).
latest() { cp "$G/repos/x/releases/tags/v$1" "$G/repos/x/releases/latest"; }

# The list of releases, pre-releases included, as GitHub gives it: newest
# first, pretty printed. "print-files" is the 3D print files' pre-release
# (.github/workflows/print-files.yml), not a version: no "v" tag and only
# zips. 0.4.0-test.13 has no server update file (only the ring station's),
# and the notes of 0.4.0-test.12 name a version and a file that are not
# releases, inside the JSON string.
list() {
  cat > "$G/repos/x/releases-list.json" <<'EOF'
[
  {
    "tag_name": "print-files",
    "name": "3D print files",
    "prerelease": true,
    "body": "**Not a version of OpenRing.** This page only holds the 3D print files.",
    "assets": [
      {
        "name": "openring-print-hosyond-7in-pi4.zip"
      },
      {
        "name": "openring-print-ring-numbers.zip"
      }
    ]
  },
  {
    "tag_name": "v0.4.0-test.13",
    "name": "Test version 0.4.0-test.13 (not for events)",
    "prerelease": true,
    "body": "Only the ring station's file.",
    "assets": [
      {
        "name": "openring-ring-station-update-0.4.0-test.13.tar.gz"
      }
    ]
  },
  {
    "tag_name": "v0.4.0-test.12",
    "name": "Test version 0.4.0-test.12 (not for events)",
    "prerelease": true,
    "body": "Not a release: \"tag_name\": \"v9.9.9\" and \"name\": \"openring-server-update-9.9.9.tar.gz\"",
    "assets": [
      {
        "name": "openring-server-update-0.4.0-test.12.tar.gz"
      },
      {
        "name": "SHA256SUMS"
      }
    ]
  },
  {
    "tag_name": "v0.4.0-test.9",
    "name": "Test version 0.4.0-test.9 (not for events)",
    "prerelease": true,
    "body": "",
    "assets": [
      {
        "name": "openring-server-update-0.4.0-test.9.tar.gz"
      },
      {
        "name": "SHA256SUMS"
      }
    ]
  },
  {
    "tag_name": "v0.3.0",
    "name": "HEMA OpenRing 0.3.0",
    "prerelease": false,
    "body": "",
    "assets": [
      {
        "name": "openring-server-update-0.3.0.tar.gz"
      },
      {
        "name": "SHA256SUMS"
      }
    ]
  }
]
EOF
}

release 0.3.0 "$T/key.pem"
release 0.4.0-test.9 "$T/key.pem" true
release 0.4.0-test.12 "$T/key.pem" true
latest 0.3.0
list

echo "== The version order the updater uses"
got=$(updater 'newer 0.4.0 0.4.0-test.12 && ! newer 0.4.0-test.12 0.4.0 && newer 0.4.0-test.10 0.4.0-test.3 \
  && newer 0.4.0-test.1 0.3.0 && newer 0.4.1 0.4.0 && ! newer 0.4.0 0.4.0 && echo done')
[ "$got" = "done" ] && pass "newer: 0.4.0-test.3 < 0.4.0-test.10 < 0.4.0 < 0.4.1, and 0.3.0 < 0.4.0-test.1" || fail "newer: $got"

echo "== The choice of releases only or test versions too"
server_at 0.3.0
got=$(updater 'update_channel')
[ "$got" = releases ] && [ -z "$(channel_file)" ] && pass "a server starts on releases only" || fail "first choice: $got"
updater 'set_channel test; server_status' > /dev/null
[ "$(updater 'update_channel')" = test ] && [ "$(channel_file)" = test ] && grep -q '"channel": "test"' "$S/opt/update-status/server.json" \
  && pass "test versions too is kept on the server and reported to the desk" || fail "set test: $(channel_file) $(cat "$S/opt/update-status/server.json" 2>&1)"
updater 'set_channel releases' > /dev/null
[ "$(updater 'update_channel')" = releases ] && pass "and back to releases only" || fail "set releases: $(channel_file)"
updater 'set_channel nightly; echo still here' > "$T/out"
[ "$(channel_file)" = releases ] && ! grep -q "still here" "$T/out" && pass "anything else is refused and nothing changes" || fail "set nightly: $(channel_file) $(cat "$T/out")"
echo bogus > "$S/state/update-channel"
[ "$(updater 'update_channel')" = releases ] && pass "a damaged choice counts as releases only" || fail "damaged choice"

echo "== Releases only"
server_at 0.2.0
got=$(updater 'check_latest && echo "$latest"; cat "$CHECK/candidates"' | tr '\n' ' ')
[ "$got" = "0.3.0 0.3.0 " ] && grep -q '"channel": "releases"' "$S/opt/update-status/check.json" && grep -q '"available": true' "$S/opt/update-status/check.json" \
  && pass "releases only asks for the latest release (0.3.0), never a test version" || fail "releases only: $got $(cat "$S/opt/update-status/check.json" 2>&1)"
got=$(updater 'install_latest' | grep '^APPLY')
[ "$got" = "APPLY 0.3.0" ] && pass "and installs it" || fail "install 0.3.0: $got $(cat "$S/log")"

echo "== Test versions too"
server_at 0.3.0
updater 'set_channel test' > /dev/null
got=$(updater 'check_latest && echo "$latest"; cat "$CHECK/candidates"' | tr '\n' ' ')
[ "$got" = "0.4.0-test.12 0.4.0-test.12 0.4.0-test.9 0.3.0 " ] \
  && pass "the newest test version with a server update file (0.4.0-test.12), not 0.4.0-test.13 (no server file), 9.9.9 (in the notes) nor print-files (the print files' pre-release)" \
  || fail "test versions too: $got"
grep -q '"Notes for 0.4.0-test.12"' "$S/opt/update-status/release.json" && grep -q '"available": true' "$S/opt/update-status/check.json" \
  && grep -q '"channel": "test"' "$S/opt/update-status/check.json" \
  && pass "the desk gets that test version's own notes" || fail "release.json: $(cat "$S/opt/update-status/release.json" 2>&1)"
got=$(updater 'check' | tail -n 1)
case $got in *"Update available: OpenRing 0.4.0-test.12 (this server has 0.3.0)"*) pass "check says a test version is available" ;; *) fail "check: $got" ;; esac
got=$(updater 'install_latest' | grep '^APPLY')
[ "$got" = "APPLY 0.4.0-test.12" ] && pass "install takes the newest test version" || fail "install test.12: $got $(tail -n 5 "$S/log")"

# The newest is signed with another key: the next newest is installed.
release 0.4.0-test.12 "$T/other.pem" true
server_at 0.3.0
updater 'set_channel test' > /dev/null
got=$(updater 'install_latest' | grep '^APPLY')
[ "$got" = "APPLY 0.4.0-test.9" ] && grep -q "not signed with the OpenRing release key" "$S/log" && grep -q "Trying the next newest" "$S/log" \
  && pass "a test version whose file does not check out is skipped for the next newest" || fail "skip a bad one: $got $(cat "$S/log")"
# A damaged download (SHA256SUMS does not match) is skipped too.
release 0.4.0-test.12 "$T/key.pem" true
echo x >> "$G/download/v0.4.0-test.12/openring-server-update-0.4.0-test.12.tar.gz"
server_at 0.3.0
updater 'set_channel test' > /dev/null
got=$(updater 'install_latest' | grep '^APPLY')
[ "$got" = "APPLY 0.4.0-test.9" ] && grep -q "does not match the release's SHA256SUMS" "$S/log" \
  && pass "a damaged download is skipped for the next newest" || fail "skip a damaged one: $got $(cat "$S/log")"
# None checks out: it stops, and says why.
release 0.4.0-test.9 "$T/other.pem" true
release 0.3.0 "$T/other.pem"
server_at 0.2.0
updater 'set_channel test' > /dev/null
got=$(updater 'install_latest; echo "exit=$?"')
case $got in *APPLY*) fail "installed a file that does not check out: $got" ;; *) pass "when none checks out, nothing is installed" ;; esac
release 0.3.0 "$T/key.pem"
release 0.4.0-test.9 "$T/key.pem" true
release 0.4.0-test.12 "$T/key.pem" true

echo "== From a test version back to releases only, and on to the release"
server_at 0.4.0-test.12
updater 'set_channel releases' > /dev/null
got=$(updater 'check' | tail -n 1)
case $got in
  *"runs test version 0.4.0-test.12"*"never goes back by itself"*) pass "releases only on a test version: says it stays until the next release" ;;
  *) fail "releases only on a test version: $got" ;;
esac
grep -q '"available": false' "$S/opt/update-status/check.json" && pass "and offers nothing (0.3.0 is older)" || fail "offered: $(cat "$S/opt/update-status/check.json")"
got=$(updater 'install_latest' | grep '^APPLY')
case $got in *APPLY*) fail "went back to 0.3.0: $got" ;; *) pass "install never goes back to the older release" ;; esac
release 0.4.0 "$T/key.pem"
latest 0.4.0
got=$(updater 'install_latest' | grep '^APPLY')
[ "$got" = "APPLY 0.4.0" ] && pass "when 0.4.0 comes out, a server on 0.4.0-test.12 takes it" || fail "test.12 to 0.4.0: $got $(cat "$S/log")"
server_at 0.4.0
updater 'set_channel test' > /dev/null
got=$(updater 'check_latest; echo "$latest $available"')
[ "$got" = "0.4.0-test.12 false" ] && pass "with test versions too, a server on 0.4.0 is not offered its own test versions" || fail "after the release: $got"
cp "$G/download/v0.4.0-test.12/openring-server-update-0.4.0-test.12.tar.gz" "$T/old.tar.gz"
got=$(updater "verify_bundle '$T/old.tar.gz' && echo verified || echo \"\$reason\"")
case $got in *"older than the 0.4.0 this server has"*) pass "a test version file on a USB stick is refused on its release" ;; *) fail "old test file: $got" ;; esac
rm -f "$G/repos/x/releases/latest"
latest 0.3.0
rm -rf "$G/download/v0.4.0" "$G/repos/x/releases/tags/v0.4.0"

echo "== The desk's request"
server_at 0.3.0
printf 'action=channel\nid=abc123\nchannel=test\n' > "$T/request"
updater 'cp '"'$T/request'"' "$REQUESTS/request"; request' > /dev/null
[ "$(channel_file)" = test ] && [ ! -e "$S/opt/requests/request" ] && grep -q '"state": "done"' "$S/opt/update-status/status.json" \
  && grep -q '"action": "channel"' "$S/opt/update-status/status.json" && grep -q "Update available: OpenRing 0.4.0-test.12" "$S/opt/update-status/status.json" \
  && grep -q '"channel": "test"' "$S/opt/update-status/server.json" \
  && pass "the desk's channel request sets the choice, looks at once and says what it found" || fail "desk request: $(cat "$S/opt/update-status/status.json" 2>&1)"
printf 'action=channel\nid=abc124\nchannel=nightly\n' > "$T/request"
updater 'cp '"'$T/request'"' "$REQUESTS/request"; request' > /dev/null
[ "$(channel_file)" = test ] && grep -q '"state": "failed"' "$S/opt/update-status/status.json" \
  && pass "a request for anything else is refused" || fail "bad request: $(channel_file)"

echo "== Update files on a USB stick, newest first"
got=$(printf '%s\n' \
  "/dev/sdb1|a/openring-server-update-0.4.0-test.9.tar.gz|openring-server-update-0.4.0-test.9.tar.gz|0.4.0-test.9|1M" \
  "/dev/sdb1|openring-server-0.9.0-amd64.tar.gz|openring-server-0.9.0-amd64.tar.gz|0.9.0|1M" \
  "/dev/sdb1|openring-server-update-0.4.0.tar.gz|openring-server-update-0.4.0.tar.gz|0.4.0|1M" \
  "/dev/sdb1|openring-server-update-0.4.0-test.10.tar.gz|openring-server-update-0.4.0-test.10.tar.gz|0.4.0-test.10|1M" \
  "/dev/sdb1|openring-server-update-0.3.0.tar.gz|openring-server-update-0.3.0.tar.gz|0.3.0|1M" \
  | updater 'sort_found' | cut -d'|' -f1,5 | tr '\n' ' ')
[ "$got" = "1|0.4.0 2|0.4.0-test.10 3|0.4.0-test.9 4|0.3.0 5|0.9.0 " ] \
  && pass "update files first, newest first by the version order, numbered" || fail "USB order: $got"

kill "$server_pid" 2>/dev/null
echo
echo "$failures failure(s)"
exit "$failures"
