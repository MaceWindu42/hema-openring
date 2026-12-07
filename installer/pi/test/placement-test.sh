#!/bin/bash
# Tests the ring station kiosk script (openring-kiosk) on a virtual X
# screen split into two pretend monitors: a 1280x800 touchscreen on the
# left and a 1920x1080 TV on the right (and, in part 7b, a 1280x720 one,
# like the Raspberry Pi Touch Display 2 turned to landscape). Uses the same window manager and
# browser as the Pi, and a stand-in server. Part 5c types the server
# address with no keyboard, by clicking the waiting page's own keys. Part
# 8 checks the secure
# address in the real browser: a stand-in server with a throwaway
# certificate authority, trusted on first contact, then a new one accepted
# with the keyboard, with no certificate warning at any point. Part 9
# checks that the screen says "Updating this station" while a ring station
# update from the server is installed. Part 10 checks the station settings
# screen: that every step fits the six screen sizes with nothing to
# scroll (settings-fit.py), and on an 800x480 touchscreen with a TV, that
# it opens from its button on the waiting page and when the server says a
# page asked for it, that it asks for no event code (even with one stored
# from an older version), that a new Wi-Fi and the screens are chosen with
# taps only and left for root to apply, and that tv=off takes
# the scoreboard off the TV with no restart. On the Wi-Fi step, with no
# country known, the country comes first and is saved at once; root's
# answer to the search ends "Searching"; Search again asks root for a
# search; and an open network from the list skips the password. Part 11 checks Station
# settings in the touchscreen's corner when the server stops answering
# under the scorekeeper page: that the corner window fits at every
# touchscreen's size, comes only after the server has been silent for a
# while, stays on top of the scorekeeper page when that is tapped, opens
# the settings screen with no server, and goes when the server answers
# again, the scorekeeper window never closing.
#
# Run inside the openring-kiosk-test container (see run-tests.sh), as an
# ordinary user. Prints PASS or FAIL for each check and exits non-zero on
# any failure.
# pass always succeeds, so "check && pass || fail" is safe.
# shellcheck disable=SC2015
set -u

KIOSK=/work/installer/pi/stage-openring/00-kiosk/files/openring-kiosk
FILES=/work/installer/pi/stage-openring/00-kiosk/files
T=$(mktemp -d)
export DISPLAY=:99
failures=0
port=18431
address=$(hostname -i | awk '{ print $1 }')

pass() { echo "PASS: $*"; }
fail() { echo "FAIL: $*"; failures=$((failures + 1)); }

# The Wi-Fi networks the pretend station sees (nmcli's terse list).
printf '*:72:WPA2:Riverside Hall\n :64::RiversideGuest\n :58:WPA2 WPA3:Longsword Club 5G\n' > "$T/wifi-list"

Xvfb :99 -screen 0 3200x1080x24 -nolisten tcp >/dev/null 2>&1 &
sleep 2
openbox --config-file "$FILES/openbox-rc.xml" >/dev/null 2>&1 &
sleep 1

# The browser, as on the Pi, but able to run inside a container. In part
# 5c only (while $T/debug exists) it also has a debugging port, so the test
# can ask where the on-screen keys are (see key-places.py); the keys are
# then pressed with real clicks.
# In part 4b only (while $T/stray exists), just before the scoreboard opens,
# another window of the same browser opens too, as a pop-up or a dialog
# of the browser's own might.
cat > "$T/chromium" <<EOF
#!/bin/sh
case "\$*" in
  */board*)
    if [ -e "$T/stray" ]; then
      for arg in "\$@"; do case \$arg in --user-data-dir=*) profile=\$arg ;; esac; done
      chromium --no-sandbox --disable-dev-shm-usage --disable-gpu "\$profile" --ozone-platform=x11 \\
        --app="data:text/html,<title>stray window</title>A stray window" >/dev/null 2>&1 &
      sleep 2
    fi
    ;;
esac
if [ -e "$T/debug" ]; then
  exec chromium --no-sandbox --disable-dev-shm-usage --disable-gpu --remote-debugging-port=9333 "\$@"
fi
exec chromium --no-sandbox --disable-dev-shm-usage --disable-gpu "\$@"
EOF
chmod +x "$T/chromium"

# The virtual screen is a fixed 3200x1080. On the Pi, xrandr shrinks the
# screen to fit the screens that are on, so a full-screen window fills its
# screen. Here, the part not used by a pretend screen is marked as a
# "SPARE" area that the kiosk never hears about, to the same effect.
monitors() {
  for name in $(xrandr --listmonitors | awk 'NR > 1 { name = $2; gsub(/[+*]/, "", name); print name }'); do
    xrandr --delmonitor "$name" >/dev/null 2>&1
  done
  for spec in "$@"; do
    xrandr --setmonitor "${spec%%=*}" "${spec#*=}" none 2>/dev/null
  done
}

# What "xrandr --current" would print on the Pi.
screens() {
  {
    echo "Screen 0: minimum 320 x 200, current 3200 x 1080, maximum 8192 x 8192"
    for line in "$@"; do echo "$line"; done
  } > "$T/screens"
}

# The window showing a page whose title contains $1, as "X Y W H".
where() {
  for win in $(xdotool search --onlyvisible --name "$1" 2>/dev/null); do
    eval "$(xdotool getwindowgeometry --shell "$win")"
    echo "$X $Y $WIDTH $HEIGHT"
    return 0
  done
  return 1
}

wait_for() {
  # wait_for SECONDS COMMAND...: true once the command succeeds.
  local limit=$1; shift
  for _ in $(seq 1 "$limit"); do
    if "$@" >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  return 1
}

expect_at() {
  # expect_at TITLE "X Y W H" WHAT
  local got=""
  for _ in $(seq 1 60); do
    got=$(where "$1" || echo nowhere)
    if [ "$got" = "$2" ]; then
      pass "$3 ($2)"
      return
    fi
    sleep 1
  done
  fail "$3: wanted $2, got $got"
}

# start_kiosk [TOUCH DEVICES] [SERVER ADDRESS]
start_kiosk() {
  cat > "$T/conf" <<EOF
server=${2:-http://$address:$port}
touchscreen=auto
touchscreen_rotation=right
EOF
  OPENRING_KIOSK_CONF=$T/conf \
  OPENRING_KIOSK_HOME=$T/home \
  OPENRING_KIOSK_WAITING=$FILES/waiting.html \
  OPENRING_KIOSK_STATION_PAGE=$FILES/station-settings.html \
  OPENRING_KIOSK_OFFLINE_PAGE=$FILES/offline.html \
  OPENRING_KIOSK_OFFLINE_AFTER=${OFFLINE_AFTER:-30} \
  OPENRING_KIOSK_HELPER=$FILES/openring-kiosk-helper \
  OPENRING_KIOSK_SCREENS_COMMAND="cat $T/screens" \
  OPENRING_KIOSK_SET_UP_SCREENS=0 \
  OPENRING_KIOSK_TOUCH_DEVICES=${1:-7} \
  OPENRING_KIOSK_BROWSER=$T/chromium \
  OPENRING_KIOSK_INTERVAL=2 \
  OPENRING_KIOSK_SECURE_PORT=${SECURE_PORT:-} \
  OPENRING_KIOSK_CA_INTERVAL=3 \
  OPENRING_KIOSK_CA_SECURE_INTERVAL=5 \
  OPENRING_KIOSK_SHARE=${KIOSK_SHARE:-/usr/local/share/openring-kiosk} \
  OPENRING_KIOSK_UPDATE_RESULT=${KIOSK_RESULT:-$T/no-result} \
  OPENRING_KIOSK_WIFI_SCAN_COMMAND="cat $T/wifi-list" \
  OPENRING_KIOSK_WIFI_RESULT=$T/wifi-result \
  OPENRING_KIOSK_RFKILL_DIR=$T/no-rfkill \
    "$KIOSK" &
  kiosk_pid=$!
}

# The kiosk stops its helper when it stops, but only once the step it is
# in has finished (a look at the server can take ten seconds), so this
# waits for both to be gone: a helper left over still holds the helper's
# port, and the next part's helper could not start.
stop_kiosk() {
  kill "$kiosk_pid" 2>/dev/null
  pkill -f chromium 2>/dev/null
  waited=0
  while kill -0 "$kiosk_pid" 2>/dev/null && [ "$waited" -lt 30 ]; do sleep 1; waited=$((waited + 1)); done
  # "--serve": the running helper only, never a shell whose script names
  # the file (run-tests.sh's does).
  pkill -f "openring-kiosk-helper --serve" 2>/dev/null
  waited=0
  while pgrep -f "openring-kiosk-helper --serve" >/dev/null 2>&1 && [ "$waited" -lt 10 ]; do sleep 1; waited=$((waited + 1)); done
  sleep 2
}

mkdir -p "$T/home"
# The browser's own list of trusted authorities starts empty.
rm -rf "$HOME/.pki"

echo "== 1. Touchscreen and TV, server not answering yet"
monitors "DSI-1=1280/217x800/136+0+0" "HDMI-A-1=1920/510x1080/290+1280+0"
screens "DSI-1 connected primary 1280x800+0+0 right (normal left inverted right x axis y axis) 217mm x 136mm" \
        "HDMI-A-1 connected 1920x1080+1280+0 (normal left inverted right x axis y axis) 510mm x 290mm" \
        "HDMI-A-2 disconnected (normal left inverted right x axis y axis)"
start_kiosk
if wait_for 90 where "looking for the server"; then
  pass "a waiting page shows while the server is away"
else
  fail "no waiting page"
fi

echo "== 2. The server starts: each page goes to its own screen"
python3 /work/installer/pi/test/fake-server.py "$port" &
server_pid=$!
expect_at "fake start page" "0 0 1280 800" "the scorekeeper page fills the touchscreen"
expect_at "fake board page" "1280 0 1920 1080" "the scoreboard fills the TV"
grep -q "Opened http://$address:$port/start" "$T/home/kiosk.log" && pass "the log names /start" || fail "the log does not name /start"
grep -q "Opened http://$address:$port/board" "$T/home/kiosk.log" && pass "the log names /board" || fail "the log does not name /board"
import -window root "$T/two-screens.png" 2>/dev/null && cp "$T/two-screens.png" /work/installer/out/test-two-screens.png

echo "== 3. The TV is unplugged: the scoreboard goes, the scorekeeper stays"
monitors "DSI-1=1280/217x800/136+0+0" "SPARE=1920/510x1080/290+1280+0"
screens "DSI-1 connected primary 1280x800+0+0 right (normal left inverted right x axis y axis) 217mm x 136mm" \
        "HDMI-A-1 disconnected (normal left inverted right x axis y axis)"
if wait_for 30 sh -c "! xdotool search --onlyvisible --name 'fake board page'"; then
  pass "the scoreboard window closed"
else
  fail "the scoreboard window is still open"
fi
expect_at "fake start page" "0 0 1280 800" "the scorekeeper page is still on the touchscreen"

echo "== 4. The TV is plugged back in: the scoreboard comes back"
monitors "DSI-1=1280/217x800/136+0+0" "HDMI-A-1=1920/510x1080/290+1280+0"
screens "DSI-1 connected primary 1280x800+0+0 right (normal left inverted right x axis y axis) 217mm x 136mm" \
        "HDMI-A-1 connected 1920x1080+1280+0 (normal left inverted right x axis y axis) 510mm x 290mm"
expect_at "fake board page" "1280 0 1920 1080" "the scoreboard is back on the TV"
expect_at "fake start page" "0 0 1280 800" "the scorekeeper page did not move"
board_win=$(xdotool search --onlyvisible --name "fake board page" | head -n 1)
if xdotool search --onlyvisible --classname 'openring-board[.]html$' | grep -qx "$board_win"; then
  pass "the scoreboard window is named for what it shows"
else
  fail "the scoreboard window is not named openring-board.html: $(xprop -id "$board_win" WM_CLASS 2>/dev/null)"
fi

echo "== 4b. Another browser window appears while the scoreboard opens: the kiosk still finds the scoreboard"
# The kiosk used to take the first new browser window for the one it had
# just opened, so a stray one could be taken for the scoreboard and put on
# the TV, and the scoreboard itself left where the browser put it.
monitors "DSI-1=1280/217x800/136+0+0" "SPARE=1920/510x1080/290+1280+0"
screens "DSI-1 connected primary 1280x800+0+0 right (normal left inverted right x axis y axis) 217mm x 136mm" \
        "HDMI-A-1 disconnected (normal left inverted right x axis y axis)"
wait_for 30 sh -c "! xdotool search --onlyvisible --name 'fake board page'"
touch "$T/stray"
monitors "DSI-1=1280/217x800/136+0+0" "HDMI-A-1=1920/510x1080/290+1280+0"
screens "DSI-1 connected primary 1280x800+0+0 right (normal left inverted right x axis y axis) 217mm x 136mm" \
        "HDMI-A-1 connected 1920x1080+1280+0 (normal left inverted right x axis y axis) 510mm x 290mm"
if wait_for 30 xdotool search --onlyvisible --name "stray window"; then
  pass "a stray browser window opened just before the scoreboard"
else
  fail "the stray browser window did not open"
fi
expect_at "fake board page" "1280 0 1920 1080" "the scoreboard still fills the TV"
expect_at "fake start page" "0 0 1280 800" "the scorekeeper page still fills the touchscreen"
rm -f "$T/stray"
stray=$(xdotool search --onlyvisible --name "stray window" | head -n 1)
[ -n "$stray" ] && wmctrl -i -c "$stray"

echo "== 5. Someone takes a window out of full screen: it is put back"
win=$(xdotool search --onlyvisible --name "fake start page" | head -n 1)
wmctrl -i -r "$win" -b remove,fullscreen
xdotool windowmove "$win" 300 300
expect_at "fake start page" "0 0 1280 800" "the scorekeeper page went back to full screen"

echo "== 5b. Ctrl+Alt+S: the server address is changed on the station itself"
# A second stand-in server, at the address that will be typed.
python3 /work/installer/pi/test/fake-server.py 18432 "$T/second.log" &
second_pid=$!
xdotool key ctrl+alt+s
expect_at "OpenRing: server address" "0 0 1280 800" "Ctrl+Alt+S opens the server address page on the touchscreen"
sleep 2
# The box has the keyboard, with the old address selected: typing replaces
# it, and Enter saves.
xdotool type --delay 50 "$address:18432"
xdotool key Return
if wait_for 20 grep -qx "http://$address:18432" "$T/home/server-address"; then
  pass "the address typed in the box is saved, with http:// added"
else
  fail "the typed address was not saved: $(cat "$T/home/server-address" 2>/dev/null)"
fi
wait_for 20 grep -q "The server address is now http://$address:18432" "$T/home/kiosk.log"   && pass "the kiosk opens the pages again at the new address" || fail "the kiosk did not move to the new address"
if wait_for 30 sh -c "! xdotool search --onlyvisible --name 'OpenRing: server address'"; then
  pass "the server address page closed after saving"
else
  fail "the server address page is still open"
fi
expect_at "fake start page" "0 0 1280 800" "the scorekeeper page is back on the touchscreen"
wait_for 20 grep -qx /start "$T/second.log" && pass "and it comes from the new address" || fail "the new address was not asked for /start"
stop_kiosk
kill "$second_pid" 2>/dev/null
rm -f "$T/home/server-address"

echo "== 5c. No keyboard: the server address typed on the screen's own keys"
# The station starts with an address where nothing answers. After 20
# seconds the box shows with its keys; the right address is typed by
# clicking the keys only, as a finger would, and saved with the Save key.
monitors "DSI-1=1280/217x800/136+0+0" "SPARE=1920/510x1080/290+1280+0"
screens "DSI-1 connected primary 1280x800+0+0 right (normal left inverted right x axis y axis) 217mm x 136mm" \
        "HDMI-A-1 disconnected (normal left inverted right x axis y axis)"
touch "$T/debug"
start_kiosk 7 "http://$address:18433"
expect_at "looking for the server" "0 0 1280 800" "the waiting page fills the touchscreen"
# tap KEY: one click in the middle of that key.
tap() {
  local place
  place=$(grep -m 1 "^$(printf '%s' "$1" | sed 's/[.]/[.]/g') " "$T/keys") || return 1
  # shellcheck disable=SC2086
  xdotool mousemove ${place#* } click 1
  sleep 0.2
}
if wait_for 40 sh -c "python3 /work/installer/pi/test/key-places.py 9333 'looking for the server' > '$T/keys' && grep -q '^save ' '$T/keys'"; then
  pass "after 20 seconds the address box shows with keys to tap"
else
  fail "no keys on the waiting page: $(head -n 3 "$T/keys" 2>/dev/null)"
fi
sleep 1
typed=ok
tap clear || typed=no
for key in $(printf '%s' "$address:$port" | sed 's/./& /g'); do tap "$key" || typed=no; done
import -window root "$T/server-keys.png" 2>/dev/null && cp "$T/server-keys.png" /work/installer/out/test-server-keys.png
tap save || typed=no
[ "$typed" = ok ] && pass "the address was typed and saved with clicks only" || fail "a key to tap was missing: $(tr '\n' ' ' < "$T/keys")"
if wait_for 20 grep -qx "http://$address:$port" "$T/home/server-address"; then
  pass "the address typed on the keys is saved, with http:// added"
else
  fail "the address typed on the keys was not saved: $(cat "$T/home/server-address" 2>/dev/null); the kiosk log ends: $(tail -n 6 "$T/home/kiosk.log" | tr '\n' ' ')"
fi
expect_at "fake start page" "0 0 1280 800" "the start page opens at that address on the touchscreen"
# Close, also by a click: the server address page goes away unchanged.
xdotool key ctrl+alt+s
expect_at "OpenRing: server address" "0 0 1280 800" "the server address page is open again"
if wait_for 20 sh -c "python3 /work/installer/pi/test/key-places.py 9333 'OpenRing: server address' > '$T/keys' && grep -q '^close ' '$T/keys'" && tap close; then
  pass "Close is tapped"
else
  fail "no Close button to tap on the server address page"
fi
if wait_for 30 sh -c "! xdotool search --onlyvisible --name 'OpenRing: server address'"; then
  pass "Close shuts the server address page"
else
  fail "the server address page is still open after Close"
fi
grep -qx "http://$address:$port" "$T/home/server-address" && pass "and the address is as it was" || fail "Close changed the address"
stop_kiosk
rm -f "$T/home/server-address" "$T/debug"

echo "== 6. A TV and no touchscreen (an overview screen)"
monitors "HDMI-A-1=1920/510x1080/290+0+0" "SPARE=1280/217x1080/290+1920+0"
screens "HDMI-A-1 connected primary 1920x1080+0+0 (normal left inverted right x axis y axis) 510mm x 290mm" \
        "DSI-1 disconnected (normal left inverted right x axis y axis)"
start_kiosk ""
expect_at "fake start page" "0 0 1920 1080" "/start fills the TV"
if xdotool search --onlyvisible --name "fake board page" >/dev/null 2>&1; then
  fail "a scoreboard window opened with no touchscreen"
else
  pass "no scoreboard window without a touchscreen"
fi
stop_kiosk

echo "== 7. A DSI screen with no touch device counts as a plain screen"
monitors "DSI-1=1280/217x800/136+0+0" "SPARE=1920/510x1080/290+1280+0"
screens "DSI-1 connected primary 1280x800+0+0 right (normal left inverted right x axis y axis) 217mm x 136mm"
start_kiosk ""
expect_at "fake start page" "0 0 1280 800" "/start fills the only screen"
stop_kiosk

echo "== 7b. The Raspberry Pi Touch Display 2: a 1280x720 touchscreen and a TV"
# The 7 inch panel is 720x1280; turned to landscape it is 1280x720. A Pi 5
# may call it DSI-2 (connector 1). The strip under it is spare.
monitors "DSI-2=1280/155x720/87+0+0" "HDMI-A-1=1920/510x1080/290+1280+0" "SPARE=1280/155x360/43+0+720"
screens "DSI-2 connected primary 1280x720+0+0 right (normal left inverted right x axis y axis) 87mm x 155mm" \
        "HDMI-A-1 connected 1920x1080+1280+0 (normal left inverted right x axis y axis) 510mm x 290mm" \
        "DSI-1 disconnected (normal left inverted right x axis y axis)"
start_kiosk
expect_at "fake start page" "0 0 1280 720" "the scorekeeper page fills the 1280x720 touchscreen"
expect_at "fake board page" "1280 0 1920 1080" "the scoreboard fills the TV"
grep -q "Screens: touchscreen=DSI-2 tv=HDMI-A-1" "$T/home/kiosk.log" && pass "DSI-2 with a touch device counts as the touchscreen" || fail "the log does not name DSI-2 as the touchscreen"
import -window root "$T/touch-display-2.png" 2>/dev/null && cp "$T/touch-display-2.png" /work/installer/out/test-touch-display-2.png
stop_kiosk

echo "== 8. The secure address: trusted on first contact, no warning, a new certificate accepted with the keyboard"
sh /work/installer/pi/test/make-ca.sh "$T/ca1" "Test server one CA" "$address"
sh /work/installer/pi/test/make-ca.sh "$T/ca2" "Test server two CA" "$address"
fp1=$(openssl x509 -in "$T/ca1/ca.pem" -noout -fingerprint -sha256 | sed 's/^[^=]*=//')
fp2=$(openssl x509 -in "$T/ca2/ca.pem" -noout -fingerprint -sha256 | sed 's/^[^=]*=//')
plain_port=18441
secure_port=18442
# serve_secure N: a stand-in server offering authority N's root certificate
# on its plain address, and answering on its secure one with a certificate
# from authority N. Pages asked for are noted in plainN.log and secureN.log.
serve_secure() {
  [ -n "${plain_pid:-}" ] && kill "$plain_pid" "$secure_pid" 2>/dev/null
  sleep 1
  FAKE_CA_PEM=$T/ca$1/ca.pem python3 /work/installer/pi/test/fake-server.py "$plain_port" "$T/plain$1.log" &
  plain_pid=$!
  FAKE_TLS_CERT=$T/ca$1/leaf.pem FAKE_TLS_KEY=$T/ca$1/leaf.key \
    python3 /work/installer/pi/test/fake-server.py "$secure_port" "$T/secure$1.log" &
  secure_pid=$!
}
serve_secure 1
monitors "DSI-1=1280/217x800/136+0+0" "HDMI-A-1=1920/510x1080/290+1280+0"
screens "DSI-1 connected primary 1280x800+0+0 right (normal left inverted right x axis y axis) 217mm x 136mm" \
        "HDMI-A-1 connected 1920x1080+1280+0 (normal left inverted right x axis y axis) 510mm x 290mm"
SECURE_PORT=$secure_port start_kiosk 7 "http://$address:$plain_port"
wait_for 60 grep -q "Trusted the server's certificate on first contact: $fp1" "$T/home/kiosk.log" \
  && pass "the station trusts the server's certificate on first contact" || fail "the station did not trust the server's certificate"
expect_at "fake start page" "0 0 1280 800" "the scorekeeper page fills the touchscreen"
expect_at "fake board page" "1280 0 1920 1080" "the scoreboard fills the TV"
if wait_for 30 grep -qx /start "$T/secure1.log" && wait_for 30 grep -qx /board "$T/secure1.log"; then
  pass "the browser opened both pages at the secure address with no certificate warning"
else
  fail "the secure server was not asked for the pages (a warning page shows instead?)"
fi
grep -q "Opened https://$address:$secure_port/start" "$T/home/kiosk.log" && pass "the log names the secure address" || fail "the pages were not opened at the secure address"
if xdotool search --onlyvisible --name "Privacy error" >/dev/null 2>&1; then fail "a certificate warning page is showing"; else pass "no certificate warning page"; fi
import -window root "$T/https.png" 2>/dev/null && cp "$T/https.png" /work/installer/out/test-https.png

serve_secure 2
if wait_for 60 xdotool search --onlyvisible --name "OpenRing: new certificate"; then
  pass "a new certificate from the server shows on the station by itself"
else
  fail "the station did not show the new certificate"
fi
grep -q "The server's certificate has changed: this station trusts $fp1, the server offers $fp2" "$T/home/kiosk.log" \
  && pass "the log has the old and the new fingerprint" || fail "the log does not say the certificate changed"
wait_for 30 grep -qx /start "$T/plain2.log" && pass "meanwhile the pages use the plain address, which still works" || fail "the pages did not move to the plain address"
grep -q "accepted on the station" "$T/home/kiosk.log" && fail "the new certificate was accepted by itself"
sleep 4
import -window root "$T/https-changed.png" 2>/dev/null && cp "$T/https-changed.png" /work/installer/out/test-https-changed.png
notice=$(xdotool search --onlyvisible --name "OpenRing: new certificate" | head -n 1)
[ -n "$notice" ] && xdotool windowactivate --sync "$notice" 2>/dev/null
xdotool key Return
wait_for 30 grep -q "The server's new certificate was accepted on the station: $fp2" "$T/home/kiosk.log" \
  && pass "Enter on a keyboard accepts the new certificate" || fail "Enter did not accept the new certificate"
if wait_for 60 grep -qx /start "$T/secure2.log"; then
  pass "the pages open again at the secure address, with the new certificate and no warning"
else
  fail "the pages did not come back to the secure address after accepting"
fi
expect_at "fake start page" "0 0 1280 800" "the scorekeeper page is back on the touchscreen"
stop_kiosk
kill "$plain_pid" "$secure_pid" 2>/dev/null

echo "== 9. A ring station update from the server: the screen says the station is updating"
# A station at 0.1.0 trusting a throwaway key, and a server offering 0.2.0
# signed with it. This server has no secure address.
rm -rf "$T/home/ca"
mkdir -p "$T/share" "$T/update/stage/usr/local/share/openring-kiosk"
echo 0.1.0 > "$T/share/VERSION"
openssl genpkey -algorithm ed25519 -out "$T/update-key.pem" 2>/dev/null
openssl pkey -in "$T/update-key.pem" -pubout -out "$T/share/release-key.pub"
echo 0.2.0 > "$T/update/stage/usr/local/share/openring-kiosk/VERSION"
tar -C "$T/update/stage" -czf "$T/update/kiosk.tar.gz" .
printf 'openring-update 1\nkind ring-station\nversion 0.2.0\nmin-from 0.1.0\nbuilt 2026-11-25T10:00:00Z\npart %s kiosk.tar.gz\n' \
  "$(sha256sum "$T/update/kiosk.tar.gz" | cut -d' ' -f1)" > "$T/update/manifest"
openssl pkeyutl -sign -inkey "$T/update-key.pem" -rawin -in "$T/update/manifest" -out "$T/update/manifest.sig"
kill "$server_pid" 2>/dev/null
sleep 1
FAKE_STATION_DIR=$T/update python3 /work/installer/pi/test/fake-server.py "$port" "$T/update.log" &
server_pid=$!
# The kiosk asks for its update once at start, then a minute later if the
# server did not answer, so the stand-in must be answering first (a slow
# start of it on a busy computer failed this part now and then).
wait_for 30 curl -fs -o /dev/null "http://$address:$port/station-update/manifest" || fail "the stand-in server with the update did not start"
KIOSK_SHARE=$T/share KIOSK_RESULT=$T/update-result start_kiosk
expect_at "OpenRing: updating this station" "0 0 1280 800" "\"Updating this station\" fills the touchscreen while the update is installed"
[ -e "$T/home/update/ready" ] && cmp -s "$T/home/update/kiosk.tar.gz" "$T/update/kiosk.tar.gz" \
  && pass "the checked update is left for root to install" || fail "the update was not left for root"
sleep 2
import -window root "$T/updating.png" 2>/dev/null && cp "$T/updating.png" /work/installer/out/test-updating.png
# Root refuses it (in the real station openring-kiosk-update says so): the
# kiosk carries on as before.
echo "2026-11-25T10:00:00Z refused: a test" > "$T/update-result"
if wait_for 30 sh -c "! xdotool search --onlyvisible --name 'OpenRing: updating this station'"; then
  pass "when the update is refused, the station goes back to its pages"
else
  fail "\"Updating this station\" stayed after the update was refused"
fi
expect_at "fake start page" "0 0 1280 800" "the scorekeeper page is still on the touchscreen"
stop_kiosk
kill "$server_pid" 2>/dev/null
rm -rf "$T/share" "$T/update-result"

echo "== 10. The station settings screen fits every touchscreen, by touch alone"
# Every step of the screen, and each layer of its keys, at 800x480 (the
# smallest station screen), 1280x720, 1280x800, 720x1280 and 800x1280.
fit_failures=0
SETTINGS_FIT_SHOTS=/work/installer/out python3 /work/installer/pi/test/settings-fit.py "$FILES/station-settings.html" /work/installer/pi/test/settings-station.js 9335 > "$T/fit.log" 2>&1 || fit_failures=$?
grep -c '^PASS' "$T/fit.log" | sed 's/^/settings-fit checks passed: /'
grep '^FAIL' "$T/fit.log"
if [ "$fit_failures" = 0 ] && grep -q '^PASS' "$T/fit.log"; then
  pass "no step of the settings screen scrolls or hides a button, at any of the five sizes"
else
  fail "the settings screen does not fit: $(grep -c '^FAIL' "$T/fit.log") step(s), $(tail -n 3 "$T/fit.log")"
fi

echo "== 10b. An 800x480 touchscreen: Station settings tapped on the waiting page"
# Like the original Raspberry Pi 7 inch display (the TV comes in 10c). The
# server is away, so the waiting page shows, with its Station settings
# button. Everything is done with clicks, as a finger would.
monitors "DSI-1=800/154x480/86+0+0" "SPARE=2400/510x1080/290+800+0" "SPARE2=800/154x600/100+0+480"
screens "DSI-1 connected primary 800x480+0+0 (normal left inverted right x axis y axis) 154mm x 86mm"
touch "$T/debug"
rm -f "$T/home/settings-wanted" "$T/home/event-code"
start_kiosk 7 "http://$address:18439"
expect_at "looking for the server" "0 0 800 480" "the waiting page fills the 800x480 touchscreen"
if wait_for 30 sh -c "python3 /work/installer/pi/test/key-places.py 9333 'looking for the server' > '$T/keys' && grep -q '^station-settings ' '$T/keys'" && tap station-settings; then
  pass "Station settings is tapped on the waiting page"
else
  fail "no Station settings button on the waiting page: $(head -n 3 "$T/keys")"
fi
expect_at "OpenRing: station settings" "0 0 800 480" "the station settings screen fills the touchscreen"
# settle: the page reads station.js, then shows its home step.
sleep 3
places() { python3 /work/installer/pi/test/key-places.py 9333 "OpenRing: station settings" > "$T/keys"; }
# tap_on KEY: finds the keys on the settings screen as they are now, and taps one.
tap_on() { places && tap "$1"; }
done_ok=ok
for key in screens model-rpi-touch-7 next tv-off next; do tap_on "$key" || done_ok="no ($key)"; sleep 0.5; done
import -window root "$T/settings-confirm.png" 2>/dev/null && cp "$T/settings-confirm.png" /work/installer/out/test-settings-confirm.png
tap_on save || done_ok="no (save)"
[ "$done_ok" = ok ] && pass "the touchscreen model and the TV are chosen and saved with taps only" || fail "a button to tap was missing: $done_ok, $(tr '\n' ' ' < "$T/keys")"
if wait_for 10 grep -qx 'screen=rpi-touch-7' "$T/home/settings-wanted" && grep -qx 'touchscreen_rotation=normal' "$T/home/settings-wanted" \
    && grep -qx 'tv=off' "$T/home/settings-wanted" && grep -qx 'from=station' "$T/home/settings-wanted"; then
  pass "the change is left for root to apply, with the 7 inch display's way round chosen by itself"
else
  fail "settings-wanted: $(cat "$T/home/settings-wanted" 2>/dev/null)"
fi
sleep 1
tap_on "done" || true
if wait_for 20 sh -c "! xdotool search --onlyvisible --name 'OpenRing: station settings'"; then
  pass "Done closes the settings screen"
else
  fail "the settings screen is still open after Done"
fi
stop_kiosk

echo "== 10c. A page on the server asks for the settings screen; no event code is asked for"
# The server says so when the station's helper asks (here a stand-in
# answers once). The station has an event code's hash stored, as an older
# version kept it, and the screen still asks for no code.
# shellcheck disable=SC2016 # the dollar signs are part of the hash's text
python3 -c 'import hashlib; salt = "00112233445566778899aabbccddeeff"; print("pbkdf2-sha256$1000$" + salt + "$" + hashlib.pbkdf2_hmac("sha256", b"RING42", bytes.fromhex(salt), 1000).hex())' > "$T/home/event-code"
printf '{"pollSeconds": 2, "settings": null, "eventCode": null, "openSettings": true}' > "$T/poll-answer"
FAKE_POLL_LOG=$T/polls FAKE_POLL_ANSWER=$T/poll-answer python3 /work/installer/pi/test/fake-server.py "$port" "$T/poll-server.log" &
server_pid=$!
rm -f "$T/home/settings-wanted"
monitors "DSI-1=800/154x480/86+0+0" "HDMI-A-1=1920/510x1080/290+800+0" "SPARE=800/154x600/100+0+480" "SPARE2=480/80x1080/290+2720+0"
screens "DSI-1 connected primary 800x480+0+0 (normal left inverted right x axis y axis) 154mm x 86mm" \
        "HDMI-A-1 connected 1920x1080+800+0 (normal left inverted right x axis y axis) 510mm x 290mm"
start_kiosk
expect_at "fake start page" "0 0 800 480" "the scorekeeper page fills the 800x480 touchscreen"
expect_at "fake board page" "800 0 1920 1080" "the scoreboard fills the TV"
expect_at "OpenRing: station settings" "0 0 800 480" "the settings screen opens over the scorekeeper page when the server says a page asked for it"
[ -e "$T/poll-answer.sent" ] && pass "the station's helper asked the server" || fail "the helper never asked the server"
grep -q '"screens": \["DSI-1", "HDMI-A-1"\]' "$T/polls" && grep -q '"touchscreen": "DSI-1"' "$T/polls" && pass "and told it which screens it has" || fail "polls: $(tail -n 1 "$T/polls")"
sleep 3
done_ok=ok
tap_on wifi || done_ok="no (wifi)"
sleep 1
sleep 1
# No country known yet (openring.txt has none here): the Wi-Fi is off on a
# Pi until it has one, so the country comes first, as buttons.
places
grep -q '^country-US ' "$T/keys" && pass "with no country known, the Wi-Fi step asks for the country first, with buttons" || fail "no country buttons: $(tr '\n' ' ' < "$T/keys")"
import -window root "$T/settings-country.png" 2>/dev/null && cp "$T/settings-country.png" /work/installer/out/test-settings-country.png
tap country-GB || done_ok="no (country-GB)"
if wait_for 10 grep -qx 'wifi_country=GB' "$T/home/settings-wanted" && grep -qx 'from=station' "$T/home/settings-wanted"; then
  pass "a country tapped is saved at once, for root to set before the search"
else
  fail "the country was not saved: $(cat "$T/home/settings-wanted" 2>/dev/null)"
fi
# Root's part, by hand: it takes the change and answers the search that
# follows it with the change's number.
country_id=$(sed -n 's/^id=//p' "$T/home/settings-wanted")
rm -f "$T/home/settings-wanted"
sleep 1
station_text() { python3 /work/installer/pi/test/key-places.py 9333 "OpenRing: station settings" --text; }
station_text | grep -q "Searching for Wi-Fi" && pass "the Wi-Fi step says it is searching while root searches" || fail "no Searching: $(station_text | head -c 300)"
printf 'id=%s\nstate=done\ncountry=GB\nradio=on\nat=%s\n' "$country_id" "$(date +%s)" > "$T/wifi-result"
if wait_for 15 sh -c "python3 /work/installer/pi/test/key-places.py 9333 'OpenRing: station settings' --text | grep -q 'Country: GB' && ! python3 /work/installer/pi/test/key-places.py 9333 'OpenRing: station settings' --text | grep -q 'Searching'"; then
  pass "root's answer ends the search, and the step shows the country"
else
  fail "still searching after root's answer: $(station_text | head -c 300)"
fi
places
if grep -q '^network-RiversideGuest ' "$T/keys" && [ "$(grep '^network-' "$T/keys" | head -n 1 | cut -d ' ' -f 1)" = "network-Riverside" ]; then
  pass "the networks in range are listed, strongest first"
else
  fail "the list: $(grep '^network-' "$T/keys" | tr '\n' ' ')"
fi
import -window root "$T/settings-networks.png" 2>/dev/null && cp "$T/settings-networks.png" /work/installer/out/test-settings-networks.png
tap search-again || done_ok="no (search-again)"
if wait_for 10 grep -Eqx 'wifi-scan [0-9]+' "$T/home/root-request"; then
  pass "Search again asks root for a search, with the one fixed word"
else
  fail "no request for root: $(cat "$T/home/root-request" 2>/dev/null)"
fi
rm -f "$T/home/root-request"
sleep 0.5
tap_on type-name || done_ok="no (type-name)"
sleep 0.5
places
for key in h a l l enter; do tap "$key" || done_ok="no ($key)"; done
sleep 0.5
places
for key in h a l l p a s s 1 enter; do tap "$key" || done_ok="no ($key)"; done
sleep 0.5
import -window root "$T/settings-wifi.png" 2>/dev/null && cp "$T/settings-wifi.png" /work/installer/out/test-settings-wifi.png
tap_on save || done_ok="no (save)"
[ "$done_ok" = ok ] && pass "the country and a new Wi-Fi are chosen and typed with taps only, with no event code asked for" || fail "a key to tap was missing: $done_ok"
if wait_for 10 grep -qx 'wifi_name=hall' "$T/home/settings-wanted" && grep -qx 'wifi_password=hallpass1' "$T/home/settings-wanted"; then
  pass "the new Wi-Fi is left for root to apply"
else
  fail "settings-wanted: $(cat "$T/home/settings-wanted" 2>/dev/null)"
fi
# An open network from the list: straight to Save, with no password.
rm -f "$T/home/settings-wanted"
sleep 1
done_ok=ok
for key in again wifi network-RiversideGuest save; do tap_on "$key" || done_ok="no ($key)"; sleep 1; done
if [ "$done_ok" = ok ] && wait_for 10 grep -qx 'wifi_name=RiversideGuest' "$T/home/settings-wanted" && grep -qx 'wifi_password=' "$T/home/settings-wanted"; then
  pass "an open network from the list skips the password and is left for root with none"
else
  fail "open network: $done_ok $(cat "$T/home/settings-wanted" 2>/dev/null)"
fi
! grep -q hallpass1 "$T/home/kiosk.log" && pass "the password is not in the kiosk's log" || fail "the password is in the kiosk's log"
tap_on close || true
wait_for 20 sh -c "! xdotool search --onlyvisible --name 'OpenRing: station settings'" && pass "Close shuts the settings screen" || fail "the settings screen is still open after Close"

echo "== 10d. The TV turned off: the kiosk reads its settings again by itself"
# As root does after applying a change (openring-kiosk-boot --apply-settings).
printf 'tv=off\n' >> "$T/conf"
if wait_for 30 sh -c "! xdotool search --onlyvisible --name 'fake board page'"; then
  pass "with tv=off the scoreboard leaves the TV, with no restart"
else
  fail "the scoreboard is still on the TV after tv=off"
fi
expect_at "fake start page" "0 0 800 480" "the scorekeeper page stays on the touchscreen"
wait_for 30 grep -q "The station's settings changed" "$T/home/kiosk.log" && pass "the kiosk's log says the settings changed" || fail "nothing in the log about the settings"
stop_kiosk
rm -f "$T/debug" "$T/home/event-code"

echo "== 11. The server stops answering under the scorekeeper page: Station settings in the corner"
# The corner window (offline.html) at the size the kiosk gives it on each
# touchscreen, with nothing cut off.
SETTINGS_FIT_SHOTS=/work/installer/out python3 /work/installer/pi/test/settings-fit.py --offline "$FILES/offline.html" /work/installer/pi/test/settings-station.js 9336 > "$T/fit-offline.log" 2>&1 \
  && grep -q '^PASS' "$T/fit-offline.log" && pass "the corner window fits at every touchscreen's size: $(grep -c '^PASS' "$T/fit-offline.log") sizes" \
  || fail "the corner window does not fit: $(grep -v '^PASS' "$T/fit-offline.log" | head -n 5)"
# Then live, on an 800x480 touchscreen with a TV, by clicks only: the
# server goes away while the scorekeeper page shows (after 8 seconds here,
# 30 on a station), the corner window offers Station settings, which opens
# the settings screen with no server, the scorekeeper page staying open
# under it all; then the server comes back and the corner window goes.
kill "$server_pid" 2>/dev/null
sleep 1
python3 /work/installer/pi/test/fake-server.py "$port" "$T/offline-server.log" &
server_pid=$!
wait_for 30 curl -fs -o /dev/null "http://$address:$port/favicon.ico" || fail "the stand-in server did not start"
monitors "DSI-1=800/154x480/86+0+0" "HDMI-A-1=1920/510x1080/290+800+0" "SPARE=800/154x600/100+0+480" "SPARE2=480/80x1080/290+2720+0"
screens "DSI-1 connected primary 800x480+0+0 (normal left inverted right x axis y axis) 154mm x 86mm" \
        "HDMI-A-1 connected 1920x1080+800+0 (normal left inverted right x axis y axis) 510mm x 290mm"
touch "$T/debug"
OFFLINE_AFTER=8 start_kiosk
expect_at "fake start page" "0 0 800 480" "the scorekeeper page fills the 800x480 touchscreen"
expect_at "fake board page" "800 0 1920 1080" "the scoreboard fills the TV"
main_win=$(xdotool search --onlyvisible --name "fake start page" | head -n 1)
wait_for 20 test -s /tmp/openring-kiosk/server-answered && pass "the helper notes when the server last answered" || fail "no note of the server's last answer"
sleep 10
if xdotool search --onlyvisible --name "cannot reach the server" >/dev/null 2>&1; then
  fail "the corner window shows while the server answers"
else
  pass "no corner window while the server answers"
fi
kill "$server_pid" 2>/dev/null
expect_at "OpenRing: cannot reach the server" "520 0 280 56" "the server silent: Station settings in the touchscreen's top right corner, 280x56"
corner_win=$(xdotool search --onlyvisible --name "cannot reach the server" | head -n 1)
[ "$(xdotool search --onlyvisible --name 'cannot reach the server' | wc -l)" = 1 ] && pass "one corner window, on the touchscreen only, not the TV" || fail "corner windows: $(xdotool search --onlyvisible --name 'cannot reach the server' | wc -l)"
[ "$(xdotool getwindowname "$main_win" 2>/dev/null)" = "fake start page" ] && pass "the scorekeeper window stays open under it" || fail "the scorekeeper window is gone: $main_win"
expect_at "fake start page" "0 0 800 480" "and still fills the touchscreen"
xprop -id "$main_win" _NET_WM_STATE | grep -q MAXIMIZED_VERT && ! xprop -id "$main_win" _NET_WM_STATE | grep -q FULLSCREEN \
  && pass "maximized, not full screen, while the corner window shows" || fail "the scorekeeper window: $(xprop -id "$main_win" _NET_WM_STATE)"
# above A B: true when window A is stacked above window B.
above() {
  xprop -root _NET_CLIENT_LIST_STACKING | sed 's/^[^#]*#//' | tr ',' '\n' | tr -d ' ' \
    | awk -v a="$(printf '0x%x' "$1")" -v b="$(printf '0x%x' "$2")" '$0 == a { ia = NR } $0 == b { ib = NR } END { exit !(ia > ib && ib > 0) }'
}
xdotool mousemove 300 300 click 1
sleep 2
above "$corner_win" "$main_win" && pass "a tap on the scorekeeper page leaves the corner window on top" || fail "the corner window went under the scorekeeper page: $(xprop -root _NET_CLIENT_LIST_STACKING)"
import -window root "$T/offline-corner.png" 2>/dev/null && cp "$T/offline-corner.png" /work/installer/out/test-offline-corner.png
grep -q "The server has not answered for" "$T/home/kiosk.log" && pass "the kiosk's log says why the corner window opened" || fail "nothing in the log about the corner window"
if wait_for 20 sh -c "python3 /work/installer/pi/test/key-places.py 9333 'cannot reach the server' > '$T/keys' && grep -q '^station-settings ' '$T/keys'" && tap station-settings; then
  pass "Station settings is tapped in the corner window"
else
  fail "no Station settings to tap in the corner window: $(head -n 3 "$T/keys")"
fi
expect_at "OpenRing: station settings" "0 0 800 480" "the station settings screen opens with no server, filling the touchscreen"
wait_for 20 sh -c "! xdotool search --onlyvisible --name 'cannot reach the server'" && pass "the corner window closes while the settings screen is open" || fail "the corner window stayed over the settings screen"
[ "$(xdotool getwindowname "$main_win" 2>/dev/null)" = "fake start page" ] && pass "the scorekeeper window is still open under the settings screen" || fail "the scorekeeper window closed"
sleep 3
tap_on close || true
wait_for 20 sh -c "! xdotool search --onlyvisible --name 'OpenRing: station settings'" && pass "Close shuts the settings screen" || fail "the settings screen is still open after Close"
expect_at "OpenRing: cannot reach the server" "520 0 280 56" "the server still silent: the corner window comes back"
python3 /work/installer/pi/test/fake-server.py "$port" "$T/offline-server.log" &
server_pid=$!
wait_for 30 sh -c "! xdotool search --onlyvisible --name 'cannot reach the server'" && pass "the server answers again: the corner window goes by itself" || fail "the corner window stayed after the server came back"
wait_for 20 sh -c "xprop -id '$main_win' _NET_WM_STATE | grep -q FULLSCREEN" && pass "and the scorekeeper window is full screen again" || fail "the scorekeeper window is not full screen again: $(xprop -id "$main_win" _NET_WM_STATE)"
[ "$(xdotool getwindowname "$main_win" 2>/dev/null)" = "fake start page" ] && pass "the same scorekeeper window all along, never opened again" || fail "the scorekeeper window was replaced"
grep -q "The server answers again: closed the corner window" "$T/home/kiosk.log" && pass "the kiosk's log says the server answers again" || fail "nothing in the log about the server answering again"
stop_kiosk
rm -f "$T/debug"

kill "$server_pid" 2>/dev/null
echo
if [ "$failures" = 0 ]; then
  echo "All placement checks passed."
else
  echo "$failures placement check(s) failed. Kiosk log:"
  cat "$T/home/kiosk.log"
fi
exit "$failures"
