#!/bin/bash
# Tests ring station updates from the server, with a stand-in server and a
# pretend station (a folder holding the kiosk's files at version 0.1.0):
#
#  - the kiosk (openring-kiosk) asks the server, tells it its version, and
#    fetches a newer update signed with the release key; it leaves alone
#    the same version, an update signed with another key, a damaged one,
#    and any update while the server says a match is running here;
#  - openring-kiosk-update --apply (root's part) installs a good update,
#    keeps the files in use, and starts the session again; it refuses an
#    unsigned or wrongly signed one, an older one, one whose files do not
#    match, one with a file outside the kiosk's own places, and a link;
#  - openring-kiosk-update --trial: a new kiosk that says it started stays;
#    one that fails to start twice is replaced by the previous files;
#  - test versions: 0.3.0 to 0.4.0-test.3 to 0.4.0-test.10 to the release
#    0.4.0, and never back to an older test version.
#
# Run inside the openring-kiosk-test container (see run-tests.sh), as an
# ordinary user. Prints PASS or FAIL for each check and exits non-zero on
# any failure.
# pass always succeeds, so "check && pass || fail" is safe. The code run
# in the kiosk's own shell is in single quotes on purpose, so it expands
# there.
# shellcheck disable=SC2015,SC2016
set -u

FILES=/work/installer/pi/stage-openring/00-kiosk/files
UPDATE=$FILES/openring-kiosk-update
T=$(mktemp -d)
failures=0
server_pid=""

pass() { echo "PASS: $*"; }
fail() { echo "FAIL: $*"; failures=$((failures + 1)); }

openssl genpkey -algorithm ed25519 -out "$T/key.pem" 2>/dev/null
openssl genpkey -algorithm ed25519 -out "$T/other.pem" 2>/dev/null

# The pretend station: the kiosk's files where the image puts them, from
# the same list (kiosk-layout), at version 0.1.0, trusting key.pem.
R=$T/root
make_root() {
  rm -rf "$R"
  grep -v '^#' "$FILES/kiosk-layout" | while read -r source target mode; do
    [ -n "$source" ] || continue
    install -D -m "$mode" "$FILES/$source" "$R$target"
  done
  echo 0.1.0 > "$R/usr/local/share/openring-kiosk/VERSION"
  openssl pkey -in "$T/key.pem" -pubout -out "$R/usr/local/share/openring-kiosk/release-key.pub"
}

# make_update DIR VERSION KEY: an update as installer/make-bundles.sh makes
# it, whose openring-kiosk ends with a line naming the version.
make_update() {
  local dir=$1 version=$2 key=$3 stage=$1/stage
  rm -rf "$dir"
  mkdir -p "$stage"
  grep -v '^#' "$FILES/kiosk-layout" | while read -r source target mode; do
    [ -n "$source" ] || continue
    install -D -m "$mode" "$FILES/$source" "$stage$target"
  done
  echo "# test update $version" >> "$stage/usr/local/bin/openring-kiosk"
  echo "$version" > "$stage/usr/local/share/openring-kiosk/VERSION"
  tar --owner=0 --group=0 -C "$stage" -czf "$dir/kiosk.tar.gz" .
  rm -rf "$stage"
  sign_update "$dir" "$version" "$key"
}

# sign_update DIR VERSION KEY: the manifest for DIR/kiosk.tar.gz, signed.
sign_update() {
  {
    echo "openring-update 1"
    echo "kind ring-station"
    echo "version $2"
    echo "min-from 0.1.0"
    echo "built 2026-11-25T10:00:00Z"
    echo "part $(sha256sum "$1/kiosk.tar.gz" | cut -d' ' -f1) kiosk.tar.gz"
  } > "$1/manifest"
  openssl pkeyutl -sign -inkey "$3" -rawin -in "$1/manifest" -out "$1/manifest.sig"
}

port=18461
# serve DIR [busy]: the stand-in server offering the update in DIR.
serve() {
  [ -n "$server_pid" ] && kill "$server_pid" 2>/dev/null && wait "$server_pid" 2>/dev/null
  : > "$T/server.log"
  FAKE_STATION_DIR=$1 FAKE_BUSY=${2:-no} python3 /work/installer/pi/test/fake-server.py "$port" "$T/server.log" &
  server_pid=$!
  for _ in $(seq 1 30); do curl -fs -o /dev/null "http://127.0.0.1:$port/favicon.ico" && break; sleep 0.3; done
}

mkdir -p "$T/home" "$T/run"
printf 'server=http://127.0.0.1:%s\n' "$port" > "$T/conf"
# The kiosk's functions, as on the pretend station.
kiosk() {
  OPENRING_KIOSK_SOURCE_ONLY=1 OPENRING_KIOSK_CONF=$T/conf OPENRING_KIOSK_HOME=$T/home OPENRING_KIOSK_RUN=$T/run \
  OPENRING_KIOSK_SHARE=$R/usr/local/share/openring-kiosk OPENRING_KIOSK_UPDATE_RESULT=$T/state/result \
    sh -c '. "$0"; mkdir -p "$UPDATE_DIR"; '"$1" "$FILES/openring-kiosk"
}
fresh_look() { rm -rf "$T/home/update"; : > "$T/home/kiosk.log"; }

echo "== The kiosk asks the server for its update"
make_root
make_update "$T/v2" 0.2.0 "$T/key.pem"
serve "$T/v2"
fresh_look
got=$(kiosk 'check_station_update; echo "$UPDATING"')
if [ "$got" = 1 ] && [ -e "$T/home/update/ready" ] && cmp -s "$T/home/update/kiosk.tar.gz" "$T/v2/kiosk.tar.gz" \
  && cmp -s "$T/home/update/manifest" "$T/v2/manifest"; then
  pass "a newer update signed with the release key is fetched and left for root to install"
else
  fail "the newer update was not fetched: $got, $(ls "$T/home/update" 2>&1), $(cat "$T/home/kiosk.log")"
fi
grep -q "Updating this station from 0.1.0 to 0.2.0" "$T/home/kiosk.log" && pass "the kiosk's log says it is updating" || fail "nothing in the log about updating"
grep -Eq "^/station-update/manifest\?station=[A-Za-z0-9-]+&version=0\.1\.0$" "$T/server.log" \
  && pass "the station tells the server its name and version" || fail "the server was not told the version: $(cat "$T/server.log")"

make_update "$T/same" 0.1.0 "$T/key.pem"
serve "$T/same"
fresh_look
got=$(kiosk 'check_station_update; echo "$UPDATING $((NEXT_UPDATE_CHECK - $(date +%s)))"')
[ "${got%% *}" = 0 ] && [ ! -e "$T/home/update/ready" ] && ! grep -q kiosk.tar.gz "$T/server.log" \
  && pass "the same version is left alone, without fetching anything" || fail "the same version: $got"
[ "${got#* }" -ge 3590 ] && pass "and the station looks again in an hour" || fail "the next look is in ${got#* } seconds"

make_update "$T/wrongkey" 0.2.0 "$T/other.pem"
serve "$T/wrongkey"
fresh_look
got=$(kiosk 'check_station_update; echo "$UPDATING"')
[ "$got" = 0 ] && [ ! -e "$T/home/update/ready" ] && grep -q "not signed by the OpenRing release key" "$T/home/kiosk.log" \
  && pass "an update signed with another key is not fetched" || fail "a wrongly signed update: $got $(cat "$T/home/kiosk.log")"

serve "$T/v2" yes
fresh_look
got=$(kiosk 'check_station_update; echo "$UPDATING"')
[ "$got" = 0 ] && [ ! -e "$T/home/update/ready" ] && grep -q "a match is running on this station" "$T/home/kiosk.log" \
  && pass "never while the server says a match is running on this station" || fail "updated mid-match: $got $(cat "$T/home/kiosk.log")"

cp -r "$T/v2" "$T/damaged"
printf 'x' >> "$T/damaged/kiosk.tar.gz"
serve "$T/damaged"
fresh_look
got=$(kiosk 'check_station_update; echo "$UPDATING"')
[ "$got" = 0 ] && [ ! -e "$T/home/update/ready" ] && pass "a damaged download is not left for root" || fail "a damaged download: $got"

kill "$server_pid" 2>/dev/null
wait "$server_pid" 2>/dev/null
server_pid=""
fresh_look
got=$(kiosk 'check_station_update; echo "$UPDATING $((NEXT_UPDATE_CHECK - $(date +%s)))"')
[ "${got%% *}" = 0 ] && [ "${got#* }" -le 60 ] && pass "with no server, it looks again within a minute" || fail "no server: $got"

mkdir -p "$T/state"
got=$(kiosk 'UPDATING=1; UPDATING_SINCE=$(($(date +%s) - 5)); echo "2026-11-25T10:00:00Z refused: test" > "$OPENRING_KIOSK_UPDATE_RESULT"; watch_update; echo "$UPDATING"')
[ "$got" = 0 ] && grep -q "The update was not installed: refused: test" "$T/home/kiosk.log" \
  && pass "when root refuses the update, the kiosk carries on and says why" || fail "a refused update: $got"

echo "== Root installs it"
# Stand-ins for systemctl and for starting the screen session again.
cat > "$T/systemctl" <<EOF
#!/bin/sh
echo "\$*" >> "$T/systemctl.log"
EOF
cat > "$T/restart" <<EOF
#!/bin/sh
echo restarted >> "$T/restart.log"
EOF
chmod +x "$T/systemctl" "$T/restart"
apply() {
  : > "$T/systemctl.log"
  : > "$T/restart.log"
  OPENRING_KIOSK_UPDATE_ROOT=$R OPENRING_KIOSK_UPDATE_STATE=$T/state OPENRING_KIOSK_UPDATE_INCOMING=$T/incoming \
  OPENRING_KIOSK_UPDATE_STARTED=$T/run/started OPENRING_KIOSK_UPDATE_SYSTEMCTL=$T/systemctl \
  OPENRING_KIOSK_UPDATE_RESTART=$T/restart OPENRING_KIOSK_UPDATE_TRIAL_SECONDS=${TRIAL:-4} \
    sh "$UPDATE" "$@" > "$T/apply.log" 2>&1
}
# leave DIR: what the kiosk leaves for root.
leave() {
  rm -rf "$T/incoming"
  mkdir -p "$T/incoming"
  cp "$1/manifest" "$1/manifest.sig" "$1/kiosk.tar.gz" "$T/incoming/"
  : > "$T/incoming/ready"
}
kiosk_version() { cat "$R/usr/local/share/openring-kiosk/VERSION"; }
untouched() { [ "$(kiosk_version)" = 0.1.0 ] && ! grep -q "test update" "$R/usr/local/bin/openring-kiosk"; }
result() { cut -d' ' -f2- "$T/state/result" 2>/dev/null; }

make_root
rm -rf "$T/state"
leave "$T/wrongkey"
apply --apply
untouched && [ "$(result)" = "refused: the update is not signed by the OpenRing release key" ] \
  && pass "root refuses an update signed with another key" || fail "wrong key: $(result) $(cat "$T/apply.log")"

leave "$T/v2"
rm "$T/incoming/manifest.sig"
apply --apply
untouched && [ "$(result)" = "refused: the update was incomplete" ] && pass "root refuses an update with no signature" || fail "no signature: $(result)"

leave "$T/same"
apply --apply
untouched && [ "$(result)" = "refused: 0.1.0 is not newer than 0.1.0" ] && pass "root refuses the same version" || fail "same version: $(result)"

make_update "$T/older" 0.0.9 "$T/key.pem"
leave "$T/older"
apply --apply
untouched && [ "$(result)" = "refused: 0.0.9 is not newer than 0.1.0" ] && pass "root refuses an older version" || fail "older version: $(result)"

leave "$T/v2"
printf 'x' >> "$T/incoming/kiosk.tar.gz"
apply --apply
untouched && [ "$(result)" = "refused: kiosk.tar.gz does not match the signed manifest" ] && pass "root refuses files that do not match the signed manifest" || fail "damaged: $(result)"

# Signed properly, but with a file outside the kiosk's own places.
mkdir -p "$T/evil/stage/etc" "$T/evil/stage/usr/local/share/openring-kiosk"
echo "evil" > "$T/evil/stage/etc/passwd"
echo 0.3.0 > "$T/evil/stage/usr/local/share/openring-kiosk/VERSION"
tar -C "$T/evil/stage" -czf "$T/evil/kiosk.tar.gz" .
sign_update "$T/evil" 0.3.0 "$T/key.pem"
leave "$T/evil"
apply --apply
untouched && [ ! -e "$R/etc/passwd" ] && [ "$(result)" = "refused: etc/passwd is not a ring station file" ] \
  && pass "root refuses a signed update with a file outside the kiosk's places" || fail "a file outside: $(result)"

mkdir -p "$T/link/stage/usr/local/bin"
ln -s /etc/shadow "$T/link/stage/usr/local/bin/openring-kiosk"
tar -C "$T/link/stage" -czf "$T/link/kiosk.tar.gz" .
sign_update "$T/link" 0.3.0 "$T/key.pem"
leave "$T/link"
apply --apply
untouched && [ ! -L "$R/usr/local/bin/openring-kiosk" ] && pass "root refuses a link in the update" || fail "a link: $(result)"

leave "$T/v2"
apply --apply
if [ "$(kiosk_version)" = 0.2.0 ] && grep -q "test update 0.2.0" "$R/usr/local/bin/openring-kiosk" && [ -x "$R/usr/local/bin/openring-kiosk" ] \
  && [ "$(result)" = "installed: 0.2.0 (it had 0.1.0)" ]; then
  pass "root installs a good update"
else
  fail "the good update was not installed: $(result) $(cat "$T/apply.log")"
fi
[ ! -e "$T/incoming/ready" ] && pass "the ready mark is taken" || fail "the ready mark is still there"
[ "$(cat "$T/state/previous/VERSION")" = 0.1.0 ] && tar -tf "$T/state/previous/files.tar" | grep -qx usr/local/bin/openring-kiosk \
  && pass "the files in use are kept for going back" || fail "nothing kept for going back"
grep -q "^daemon-reload" "$T/systemctl.log" && grep -q "^enable openring-kiosk-update.path" "$T/systemctl.log" \
  && grep -q "^start --no-block openring-kiosk-trial.service" "$T/systemctl.log" \
  && pass "systemd reads the units again, turns on the listed ones and starts the check after an update" || fail "systemctl: $(cat "$T/systemctl.log")"
grep -q restarted "$T/restart.log" && pass "the kiosk's session is started again" || fail "the session was not started again"
grep -q "^version=0.2.0" "$T/state/trial" && pass "the new version is on trial" || fail "no trial: $(cat "$T/state/trial" 2>&1)"

echo "== The new version starts"
rm -f "$T/run/started"
(sleep 1; echo 0.2.0 > "$T/run/started") &
apply --trial
[ ! -e "$T/state/trial" ] && [ "$(kiosk_version)" = 0.2.0 ] && [ "$(result)" = "started: 0.2.0" ] && ! grep -q restarted "$T/restart.log" \
  && pass "a new kiosk that says it started stays" || fail "started: $(result) $(cat "$T/apply.log")"

echo "== The new version fails to start twice"
make_root
rm -rf "$T/state"
leave "$T/v2"
apply --apply
[ "$(kiosk_version)" = 0.2.0 ] || fail "the update for the rollback test was not installed"
rm -f "$T/run/started"
TRIAL=2 apply --trial
if untouched && [ ! -e "$T/state/trial" ] && [ "$(grep -c restarted "$T/restart.log")" = 2 ] \
  && [ "$(result)" = "went back: 0.2.0 did not start twice, so the station went back to 0.1.0" ]; then
  pass "after two failed starts the station goes back to the previous version by itself"
else
  fail "no rollback: $(result), $(kiosk_version), restarts $(grep -c restarted "$T/restart.log") $(cat "$T/apply.log")"
fi
cmp -s "$R/usr/local/bin/openring-kiosk" "$FILES/openring-kiosk" && pass "the previous kiosk script is back, byte for byte" || fail "the kiosk script is not the previous one"

echo "== A first failed start, then a good one"
make_root
rm -rf "$T/state"
leave "$T/v2"
apply --apply
rm -f "$T/run/started"
(sleep 6; echo 0.2.0 > "$T/run/started") &
TRIAL=3 apply --trial
[ "$(kiosk_version)" = 0.2.0 ] && [ "$(result)" = "started: 0.2.0" ] && [ "$(grep -c restarted "$T/restart.log")" = 1 ] \
  && pass "one failed start is tried again, and the new version stays when it starts" || fail "one failure: $(result) $(cat "$T/apply.log")"

echo "== Going back by hand"
apply --back
untouched && [ "$(result)" = "went back: from 0.2.0 to 0.1.0, by hand" ] && pass "openring-kiosk-update --back puts the previous version back" || fail "back: $(result)"

echo "== Test versions, and the release after them"
# station_at VERSION: the pretend station, at that version.
station_at() { make_root; rm -rf "$T/state"; echo "$1" > "$R/usr/local/share/openring-kiosk/VERSION"; }
# fetches: 1 when the kiosk fetched the update the server offers.
fetches() { fresh_look; kiosk 'check_station_update; echo "$UPDATING"'; }

make_update "$T/test3" 0.4.0-test.3 "$T/key.pem"
make_update "$T/test10" 0.4.0-test.10 "$T/key.pem"
make_update "$T/release" 0.4.0 "$T/key.pem"

station_at 0.3.0
serve "$T/test3"
[ "$(fetches)" = 1 ] && pass "a station on 0.3.0 fetches the server's test version 0.4.0-test.3" || fail "0.3.0 to 0.4.0-test.3: $(cat "$T/home/kiosk.log")"
leave "$T/test3"
apply --apply
[ "$(kiosk_version)" = 0.4.0-test.3 ] && [ "$(result)" = "installed: 0.4.0-test.3 (it had 0.3.0)" ] \
  && pass "root installs test version 0.4.0-test.3 over 0.3.0" || fail "install 0.4.0-test.3: $(result)"

serve "$T/test10"
[ "$(fetches)" = 1 ] && pass "a station on 0.4.0-test.3 fetches 0.4.0-test.10 (numbers compare as numbers)" || fail "test.3 to test.10: $(cat "$T/home/kiosk.log")"
leave "$T/test10"
apply --apply
[ "$(kiosk_version)" = 0.4.0-test.10 ] && [ "$(result)" = "installed: 0.4.0-test.10 (it had 0.4.0-test.3)" ] \
  && pass "root installs 0.4.0-test.10 over 0.4.0-test.3" || fail "install 0.4.0-test.10: $(result)"

serve "$T/test3"
[ "$(fetches)" = 0 ] && pass "a station on 0.4.0-test.10 leaves 0.4.0-test.3 alone" || fail "test.10 took test.3"
leave "$T/test3"
apply --apply
[ "$(kiosk_version)" = 0.4.0-test.10 ] && [ "$(result)" = "refused: 0.4.0-test.3 is not newer than 0.4.0-test.10" ] \
  && pass "root refuses an older test version" || fail "older test version: $(result)"

serve "$T/release"
[ "$(fetches)" = 1 ] && pass "a station on 0.4.0-test.10 fetches the release 0.4.0" || fail "test.10 to 0.4.0: $(cat "$T/home/kiosk.log")"
grep -q "Updating this station from 0.4.0-test.10 to 0.4.0" "$T/home/kiosk.log" && pass "and says so in its log" || fail "no log line for test.10 to 0.4.0"
leave "$T/release"
apply --apply
[ "$(kiosk_version)" = 0.4.0 ] && [ "$(result)" = "installed: 0.4.0 (it had 0.4.0-test.10)" ] \
  && pass "root installs the release 0.4.0 over test version 0.4.0-test.10" || fail "install 0.4.0 over a test version: $(result)"

serve "$T/test10"
[ "$(fetches)" = 0 ] && pass "a station on 0.4.0 leaves the test version 0.4.0-test.10 alone" || fail "0.4.0 took test.10"
leave "$T/test10"
apply --apply
[ "$(kiosk_version)" = 0.4.0 ] && [ "$(result)" = "refused: 0.4.0-test.10 is not newer than 0.4.0" ] \
  && pass "root refuses a test version older than the release it has" || fail "test version after its release: $(result)"

[ -n "$server_pid" ] && kill "$server_pid" 2>/dev/null
echo
echo "$failures failure(s)"
exit "$failures"
