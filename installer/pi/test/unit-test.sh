#!/bin/bash
# Tests the parts of the ring station scripts that need no screen: the
# server address typed on the station (tidying it, saving it through the
# helper, writing it into openring.txt), the "different network" hint, the
# station's addresses for the waiting page, clearing the browser profile's
# in-use marks, and the secure address (trusting the server's certificate
# on first contact, a changed certificate, accepting it, falling back to
# the plain address) and the station's clock, with stand-in servers. Also
# the version order, the same in the server's and the station's scripts,
# and what a 0.3.0 server or station makes of a test version; and a
# restart and a diagnostics report asked for on the desk, through the
# helper and root's request unit (openring-kiosk-boot --request). And
# The settings screen asks for no event code: saving needs only the token,
# also with an old event code stored. Station settings in a corner of the
# touchscreen when the server stops
# answering: the helper's note of when the server last answered, and when
# the kiosk offers the corner window, where, and as which page. And
# searching for Wi-Fi from the settings screen: the kiosk's list (strongest
# first, merged, hidden ones dropped, escaped names), the radio's state,
# the helper's "wifi-scan" request (its gap, never in place of another),
# and root's part (the request word and nothing else, the country set
# before the radio is unblocked and before the search, its rate limit,
# Imager's country, a radio blocked by a switch), and open networks. And
# the quiet start-up with the OpenRing logo: disable_splash=1 in
# config.txt, the words added to cmdline.txt once (at the build and on an
# earlier station, with a copy first, never to a cmdline.txt that does not
# look right), and the icon and Plymouth theme files. And the logo an
# older card shows while it starts, with no Plymouth (openring-kiosk-splash):
# drawn on a stand-in screen of each kind, and not when Plymouth shows it.
# And joining the station's own Wi-Fi again, every minute, when
# NetworkManager has given up on it, and only then.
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
HELPER=$FILES/openring-kiosk-helper
T=$(mktemp -d)
failures=0

pass() { echo "PASS: $*"; }
fail() { echo "FAIL: $*"; failures=$((failures + 1)); }

echo "== The server address, as typed"
expect_address() {
  local got
  got=$(python3 "$HELPER" --normalise "$1" 2>/dev/null)
  [ "$got" = "$2" ] && pass "\"$1\" is $2" || fail "\"$1\" should be $2, got \"$got\""
}
expect_address "192.168.1.10" "http://192.168.1.10:3400"
expect_address " 192.168.1.10:3400 " "http://192.168.1.10:3400"
expect_address "http://192.168.1.10" "http://192.168.1.10:3400"
expect_address "http://192.168.1.10:3400/" "http://192.168.1.10:3400"
expect_address "http://192.168.1.10:3400/start" "http://192.168.1.10:3400"
expect_address "HTTP://OpenRing.local:3400" "http://openring.local:3400"
expect_address "openring.local" "http://openring.local:3400"
expect_address "192.168.1.10:8080" "http://192.168.1.10:8080"
expect_address "https://scores.example.org" "https://scores.example.org"
expect_address "[fd00::5]:3400" "http://[fd00::5]:3400"
expect_address "" ""
for bad in "192.168.10" "300.1.1.1" "192.168.1.10:99999" "ftp://192.168.1.10" "http://a b" \
  "192.168.1.10;reboot" "http://user@192.168.1.10" "http://192.168.1.10/?x=1" '"><script>' "-bad-.local"; do
  if python3 "$HELPER" --normalise "$bad" >/dev/null 2>"$T/why"; then
    fail "\"$bad\" was taken as an address"
  else
    [ -s "$T/why" ] && pass "\"$bad\" is refused, with a reason" || fail "\"$bad\" is refused without a reason"
  fi
done

echo "== This station's addresses and the different network hint"
# What the kiosk's functions see, with made-up network commands.
cat > "$T/ip" <<'EOF'
#!/bin/sh
cat <<'END'
2: eth0    inet 192.168.1.37/24 brd 192.168.1.255 scope global dynamic eth0\       valid_lft 86000sec preferred_lft 86000sec
3: wlan0    inet 192.168.20.14/24 brd 192.168.20.255 scope global dynamic noprefixroute wlan0\       valid_lft 86000sec preferred_lft 86000sec
END
EOF
printf '#!/bin/sh\necho "*:Home \\\\: \\"upstairs\\""\necho " :Neighbours"\n' > "$T/wifi"
chmod +x "$T/ip" "$T/wifi"
mkdir -p "$T/home" "$T/run"
printf 'server=http://192.168.30.5:3400\n' > "$T/conf"
kiosk() {
  OPENRING_KIOSK_SOURCE_ONLY=1 OPENRING_KIOSK_CONF=${KIOSK_CONF:-$T/conf} OPENRING_KIOSK_HOME=$T/home OPENRING_KIOSK_RUN=$T/run \
  OPENRING_KIOSK_ADDRESSES_COMMAND=$T/ip OPENRING_KIOSK_WIFI_COMMAND=$T/wifi \
    sh -c '. "$0"; '"$1" "$FILES/openring-kiosk"
}
got=$(kiosk 'station_addresses' | tr '\t' '|')
want=$(printf '192.168.1.37|cable\n192.168.20.14|Wi-Fi Home : "upstairs"')
[ "$got" = "$want" ] && pass "the station lists its cable and Wi-Fi addresses with the network's name" || fail "station addresses: $got"
expect_other() {
  local got
  got=$(kiosk "other_network '$1' '$2'")
  [ "$got" = "$3" ] && pass "server $1, station $2: different network is $3" || fail "server $1, station $2: wanted $3, got $got"
}
expect_other "http://192.168.1.10:3400" "192.168.20.14 192.168.1.37" no
expect_other "http://192.168.30.5:3400" "192.168.20.14 192.168.1.37" yes
expect_other "http://192.168.30.5" "192.168.30.200" no
expect_other "http://openring.local:3400" "192.168.20.14" no
expect_other "http://192.168.30.5:3400" "" no
kiosk 'TOKEN=abc; write_station'
if grep -qF '"addresses": "192.168.1.37 (cable) / 192.168.20.14 (Wi-Fi Home : \"upstairs\")"' "$T/run/station.js" \
  && grep -qF '"otherNetwork": true' "$T/run/station.js" && grep -qF '"server": "http://192.168.30.5:3400"' "$T/run/station.js"; then
  pass "station.js tells the waiting page this station's addresses, and that the server is on another network"
else
  fail "station.js: $(cat "$T/run/station.js")"
fi
before=$(stat -c %Y.%i "$T/run/station.js")
sleep 1.1
kiosk 'TOKEN=abc; write_station'
[ "$(stat -c %Y.%i "$T/run/station.js")" = "$before" ] && pass "station.js is only written when something changed" || fail "station.js was written again with nothing new"
echo "http://192.168.20.9:3400" > "$T/home/server-address"
[ "$(kiosk current_server)" = "http://192.168.20.9:3400" ] && pass "an address typed on the station counts before openring.txt" || fail "the typed address was not used: $(kiosk current_server)"
echo "http://bad address" > "$T/home/server-address"
[ "$(kiosk current_server)" = "http://192.168.30.5:3400" ] && pass "a damaged typed address is ignored" || fail "a damaged typed address was used"
rm -f "$T/home/server-address"

echo "== Touch devices, found by what they are"
# What "xinput list --long" prints, cut down: masters, the XTEST devices,
# then the devices of each test.
mkdir -p "$T/xinput"
xinput_head() {
  printf '⎡ Virtual core pointer                    \tid=2\t[master pointer  (3)]\n'
  printf '\tReporting 2 classes:\n\t\tClass originated from: 6. Type: XITouchClass\n\t\tTouch mode: direct\n\t\tMax number of touches: 10\n'
  printf '⎜   ↳ Virtual core XTEST pointer              \tid=4\t[slave  pointer  (2)]\n'
  printf '\tReporting 3 classes:\n\t\tClass originated from: 4. Type: XIButtonClass\n\t\tButtons supported: 10\n'
}
xinput_tail() {
  printf '⎣ Virtual core keyboard                   \tid=3\t[master keyboard (2)]\n'
  printf '\tReporting 1 classes:\n\t\tClass originated from: 9. Type: XIKeyClass\n'
  printf '    ↳ Virtual core XTEST keyboard             \tid=5\t[slave  keyboard (3)]\n'
  printf '\tReporting 1 classes:\n\t\tClass originated from: 5. Type: XIKeyClass\n'
}
# The original Raspberry Pi 7 inch display's touch chip (and its copies'):
# direct touch, and no "touch" in its name.
ft5x06() {
  printf '⎜   ↳ 10-0038 generic ft5x06 (79)            \tid=6\t[slave  pointer  (2)]\n'
  printf '\tReporting 4 classes:\n\t\tClass originated from: 6. Type: XIButtonClass\n\t\tButtons supported: 5\n'
  printf '\t\tClass originated from: 6. Type: XIValuatorClass\n\t\tDetail for Valuator 0:\n\t\t  Label: Abs MT Position X\n\t\t  Range: 0.000000 - 799.000000\n\t\t  Mode: absolute\n'
  printf '\t\tClass originated from: 6. Type: XITouchClass\n\t\tTouch mode: direct\n\t\tMax number of touches: 10\n\n'
}
mouse() {
  printf '⎜   ↳ Logitech USB Optical Mouse              \tid=8\t[slave  pointer  (2)]\n'
  printf '\tReporting 4 classes:\n\t\tClass originated from: 8. Type: XIButtonClass\n\t\tButtons supported: 7\n'
  printf '\t\tClass originated from: 8. Type: XIValuatorClass\n\t\tDetail for Valuator 0:\n\t\t  Label: Rel X\n\t\t  Mode: relative\n'
  printf '\t\tClass originated from: 8. Type: XIScrollClass\n\t\tScroll info for Valuator 2\n\t\t  type: 1 (vertical)\n'
}
keyboard() {
  printf '    ↳ Dell KB216 Wired Keyboard               \tid=9\t[slave  keyboard (3)]\n'
  printf '\tReporting 1 classes:\n\t\tClass originated from: 9. Type: XIKeyClass\n\t\tKeycodes supported: 248\n'
}
# The Touch Display 2's and the Waveshare's chip: a pointer named
# "TouchScreen", with a keyboard of the same name for its buttons.
goodix() {
  printf '⎜   ↳ Goodix Capacitive TouchScreen           \tid=7\t[slave  pointer  (2)]\n'
  printf '\tReporting 3 classes:\n\t\tClass originated from: 7. Type: XIButtonClass\n\t\tButtons supported: 5\n'
  printf '\t\tClass originated from: 7. Type: XITouchClass\n\t\tTouch mode: direct\n\t\tMax number of touches: 5\n'
}
goodix_keys() {
  printf '    ↳ Goodix Capacitive TouchScreen           \tid=11\t[slave  keyboard (3)]\n'
  printf '\tReporting 1 classes:\n\t\tClass originated from: 11. Type: XIKeyClass\n'
}
{ xinput_head; ft5x06; mouse; xinput_tail; keyboard; } > "$T/xinput/ft5x06"
{ xinput_head; mouse; goodix; xinput_tail; keyboard; goodix_keys; } > "$T/xinput/goodix"
{ xinput_head; mouse; xinput_tail; keyboard; } > "$T/xinput/none"
# A pointer with "touch" in its name but no direct touch reported still counts.
{ xinput_head; printf '⎜   ↳ eGalax Inc. USB TouchController         \tid=12\t[slave  pointer  (2)]\n\tReporting 1 classes:\n\t\tClass originated from: 12. Type: XIButtonClass\n'; xinput_tail; } > "$T/xinput/named"
touch_list() {
  OPENRING_KIOSK_XINPUT_LIST=$T/xinput/$1 kiosk 'touch_device_list' | tr '\t' '|'
}
[ "$(touch_list ft5x06)" = "6|10-0038 generic ft5x06 (79)" ] && pass "the ft5x06 (no \"touch\" in its name) is found by its direct touch, and the mouse and keyboard are not" \
  || fail "ft5x06: $(touch_list ft5x06)"
[ "$(touch_list goodix)" = "7|Goodix Capacitive TouchScreen" ] && pass "the Goodix touchscreen is found once, as a pointer, not as its keyboard" \
  || fail "goodix: $(touch_list goodix)"
[ -z "$(touch_list none)" ] && pass "a mouse and a keyboard alone are no touch device" || fail "none: $(touch_list none)"
[ "$(touch_list named)" = "12|eGalax Inc. USB TouchController" ] && pass "a pointer named for touch still counts without direct touch" || fail "named: $(touch_list named)"
[ "$(OPENRING_KIOSK_XINPUT_LIST=$T/xinput/ft5x06 kiosk 'touch_devices')" = 6 ] && pass "touch_devices gives the ids" || fail "touch_devices: $(OPENRING_KIOSK_XINPUT_LIST=$T/xinput/ft5x06 kiosk 'touch_devices')"
printf 'Screen 0: minimum 320 x 200, current 2720 x 1080, maximum 8192 x 8192\nDSI-1 connected primary 800x480+0+0 (normal left inverted right x axis y axis) 154mm x 86mm\nHDMI-A-1 connected 1920x1080+800+0 (normal left inverted right x axis y axis) 510mm x 290mm\n' > "$T/xrandr"
pick() {
  OPENRING_KIOSK_XINPUT_LIST=$T/xinput/$1 OPENRING_KIOSK_SCREENS_COMMAND="cat $T/xrandr" kiosk 'pick_touch'
}
[ "$(pick ft5x06)" = DSI-1 ] && pass "touchscreen=auto takes the 7 inch DSI screen with the ft5x06 as the touchscreen" || fail "auto with ft5x06: $(pick ft5x06)"
[ -z "$(pick none)" ] && pass "a DSI screen with no touch device is not a touchscreen" || fail "auto with no touch device: $(pick none)"
# Tying the touch devices to the touchscreen, with a pretend xinput that
# notes what it was asked.
printf '#!/bin/sh\necho "$*" >> %s\n' "$T/xinput/calls" > "$T/xinput/fake"
chmod +x "$T/xinput/fake"
tie() {
  rm -f "$T/xinput/calls" "$T/home/kiosk.log"
  printf 'server=http://192.168.30.5:3400\ntouchscreen=%s\n' "$2" > "$T/conf-touch"
  KIOSK_CONF=$T/conf-touch OPENRING_KIOSK_XINPUT_LIST=$T/xinput/$1 OPENRING_KIOSK_XINPUT=$T/xinput/fake \
    OPENRING_KIOSK_SCREENS_COMMAND="cat $T/xrandr" kiosk 'tie_touch "$(pick_touch)"'
}
tie ft5x06 DSI-1
[ "$(cat "$T/xinput/calls" 2>/dev/null)" = "map-to-output 6 DSI-1" ] && pass "with touchscreen=DSI-1 named in openring.txt, the ft5x06 is tied to DSI-1" || fail "tie with DSI-1: $(cat "$T/xinput/calls" 2>/dev/null)"
grep -q "Tied touch device 6 (10-0038 generic ft5x06 (79)) to DSI-1" "$T/home/kiosk.log" && pass "the log names the device and the screen" || fail "kiosk.log: $(cat "$T/home/kiosk.log")"
{ xinput_head; ft5x06; goodix; xinput_tail; } > "$T/xinput/both"
tie both auto
[ "$(sort "$T/xinput/calls" 2>/dev/null | tr '\n' '|')" = "map-to-output 6 DSI-1|map-to-output 7 DSI-1|" ] && pass "every touch device is tied to the touchscreen" || fail "tie both: $(cat "$T/xinput/calls" 2>/dev/null)"
tie none DSI-1
[ ! -e "$T/xinput/calls" ] && grep -q "No touch device found to tie to DSI-1" "$T/home/kiosk.log" && pass "with no touch device nothing is tied, and the log says so" || fail "tie none: $(cat "$T/home/kiosk.log")"

echo "== The browser profile's in-use marks"
profile=$T/home/browser
mkdir -p "$profile"
ln -s "openring-ring-1234" "$profile/SingletonLock"
ln -s "/tmp/gone/SingletonSocket" "$profile/SingletonSocket"
ln -s "/tmp/gone/SingletonCookie" "$profile/SingletonCookie"
# A browser with this profile is running: the marks are its own, so stay.
bash -c 'sleep 30; true' "--user-data-dir=$profile" &
browser=$!
sleep 0.5
kiosk clear_profile_lock
[ -L "$profile/SingletonLock" ] && pass "the marks stay while the browser runs" || fail "the marks were removed while the browser ran"
kill "$browser" 2>/dev/null
wait "$browser" 2>/dev/null
kiosk clear_profile_lock
if [ ! -e "$profile/SingletonLock" ] && [ ! -L "$profile/SingletonLock" ] && [ ! -L "$profile/SingletonSocket" ] && [ ! -L "$profile/SingletonCookie" ]; then
  pass "the marks left by another computer name are removed before the browser starts"
else
  fail "the marks are still there: $(ls -la "$profile")"
fi
grep -q "Removed the browser's old SingletonLock" "$T/home/kiosk.log" && pass "the kiosk's log says so" || fail "the log does not mention the marks"

echo "== Saving an address through the helper"
port=18499
token=0123456789abcdef0123456789abcdef
printf '%s\n' "$token" > "$T/run/token"
python3 "$HELPER" --serve --port "$port" --token-file "$T/run/token" --state "$T/home" --run "$T/run" 2>"$T/helper.log" &
helper=$!
# Wait until it listens.
for _ in $(seq 1 30); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/server")" = 405 ] && break
  sleep 0.5
done
post() { curl -s -o "$T/answer" -w '%{http_code}' -H 'Content-Type: text/plain' -H 'Origin: null' "$@"; }
code=$(post --data-binary "wrong
192.168.1.10" "http://127.0.0.1:$port/server")
[ "$code" = 403 ] && [ ! -e "$T/home/server-address" ] && pass "a wrong token is refused" || fail "a wrong token answered $code"
code=$(post --data-binary "$token
192.168.1.10" -H "Host: evil.example:$port" "http://127.0.0.1:$port/server")
[ "$code" = 403 ] && pass "a request under another name is refused" || fail "another Host answered $code"
code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/server")
[ "$code" = 405 ] && pass "only saving is possible" || fail "GET answered $code"
code=$(post --data-binary "$token
192.168.10" "http://127.0.0.1:$port/server")
[ "$code" = 400 ] && grep -q "four parts" "$T/answer" && pass "a half address is refused with a reason" || fail "a half address answered $code: $(cat "$T/answer")"
code=$(post -D "$T/headers" --data-binary "$token
192.168.1.10" "http://127.0.0.1:$port/server")
if [ "$code" = 200 ] && [ "$(cat "$T/home/server-address")" = "http://192.168.1.10:3400" ] && grep -q '"server": "http://192.168.1.10:3400"' "$T/answer"; then
  pass "a good address is saved as http://192.168.1.10:3400"
else
  fail "saving answered $code: $(cat "$T/answer")"
fi
grep -qi '^Access-Control-Allow-Origin: null' "$T/headers" && pass "the waiting page (a local file) may read the answer" || fail "no Access-Control-Allow-Origin for the local page"
[ -s "$T/run/saved" ] && pass "the kiosk is told something was saved" || fail "no saved mark for the kiosk"
code=$(post --data-binary "$token
" "http://127.0.0.1:$port/server")
[ "$code" = 200 ] && [ ! -e "$T/home/server-address" ] && pass "an empty box goes back to openring.txt" || fail "clearing answered $code"
kill "$helper" 2>/dev/null

echo "== openring.txt and the typed address at start-up"
cp "$FILES/openring.txt" "$T/openring.txt"
printf 'http://192.168.1.10:3400\n' > "$T/home/server-address"
boot() {
  OPENRING_TXT=$T/openring.txt OPENRING_KIOSK_CONF=$T/boot.conf OPENRING_KIOSK_STATE=$T/home OPENRING_KIOSK_HELPER=$HELPER \
    sh "$FILES/openring-kiosk-boot" "$@" >"$T/boot.log" 2>&1
}
boot --save-server
grep -qx 'server=http://192.168.1.10:3400' "$T/openring.txt" && pass "the typed address is written into openring.txt's server line" || fail "openring.txt: $(grep '^server' "$T/openring.txt")"
[ "$(grep -c '^server=' "$T/openring.txt")" = 1 ] && grep -q "^# The OpenRing server" "$T/openring.txt" && pass "and the rest of the file is kept" || fail "openring.txt was spoiled"
boot
[ -e "$T/home/server-address" ] && grep -qx 'server=http://192.168.1.10:3400' "$T/boot.conf" && pass "at the next start the typed address is kept" || fail "the typed address was lost at start-up"
sed -i 's|^server=.*|server=192.168.40.2|' "$T/openring.txt"
boot
if [ ! -e "$T/home/server-address" ] && grep -qx 'server=http://192.168.40.2:3400' "$T/boot.conf"; then
  pass "openring.txt changed by hand on a computer wins over the typed address"
else
  fail "a hand-made change to openring.txt was ignored: $(cat "$T/boot.conf")"
fi
printf 'server=http://bad address\n' > "$T/openring.txt"
boot
grep -qx 'server=http://openring.local:3400' "$T/boot.conf" && pass "a damaged address in openring.txt falls back to openring.local" || fail "boot.conf: $(cat "$T/boot.conf")"

echo "== The touchscreen's lines in config.txt"
# A config.txt like Raspberry Pi OS's own, ending in [all].
cat > "$T/config.base" <<'END'
# For more options and information see
# http://rptl.io/configtxt
dtparam=audio=on
camera_auto_detect=1
display_auto_detect=1
auto_initramfs=1
dtoverlay=vc4-kms-v3d
max_framebuffers=2
disable_fw_kms_setup=1
arm_64bit=1
disable_overscan=1
arm_boost=1

[cm4]
otg_mode=1

[cm5]
dtoverlay=dwc2,dr_mode=host

[all]
END
mkdir -p "$T/screen"
printf 'Raspberry Pi 5 Model B Rev 1.0\0' > "$T/screen/pi5"
printf 'Raspberry Pi 4 Model B Rev 1.5\0' > "$T/screen/pi4"
# screenboot MODEL [--config-txt]: a start on that model, with openring.txt
# from $T/screen/openring.txt and config.txt in $T/screen/config.txt. A
# restart only leaves a mark.
screenboot() {
  local model=$1; shift
  rm -f "$T/screen/restarted"
  OPENRING_TXT=$T/screen/openring.txt OPENRING_KIOSK_CONF=$T/screen/boot.conf OPENRING_KIOSK_STATE=$T/screen/state \
  OPENRING_KIOSK_HELPER=$HELPER OPENRING_CONFIG_TXT=$T/screen/config.txt OPENRING_KIOSK_MODEL_FILE=$T/screen/$model \
  OPENRING_KIOSK_REBOOT_COMMAND="touch $T/screen/restarted" \
    sh "$FILES/openring-kiosk-boot" "$@" >"$T/screen/log" 2>&1
}
# OpenRing's lines in config.txt, without the notes.
block() {
  sed -n '/^# ---- HEMA OpenRing touchscreen: start/,/^# ---- HEMA OpenRing touchscreen: end/p' "$T/screen/config.txt" | grep -v '^#'
}
restarted() { [ -e "$T/screen/restarted" ]; }
# setting_line NAME VALUE: sets NAME=VALUE in openring.txt.
setting_line() {
  sed -i "s/^$1=.*/$1=$2/" "$T/screen/openring.txt"
}

# The image build: the default openring.txt gives the Waveshare's line.
cp "$FILES/openring.txt" "$T/screen/openring.txt"
cp "$T/config.base" "$T/screen/config.txt"
screenboot pi5 --config-txt
want=$(printf '[all]\ndisable_splash=1\ndisplay_auto_detect=0\ndtoverlay=vc4-kms-dsi-waveshare-panel-v2,10_1_inch_a')
[ "$(block)" = "$want" ] && pass "the build writes the Waveshare's overlay, and no guessed one" || fail "build block: $(block)"
head -n "$(wc -l < "$T/config.base")" "$T/screen/config.txt" | cmp -s - "$T/config.base" && pass "the rest of config.txt is kept" || fail "config.txt was spoiled: $(cat "$T/screen/config.txt")"
! restarted && pass "the build never restarts anything" || fail "the build asked for a restart"
cp "$T/screen/config.txt" "$T/screen/before"
screenboot pi5
cmp -s "$T/screen/config.txt" "$T/screen/before" && ! restarted && pass "a start with nothing changed leaves config.txt alone and does not restart" || fail "an ordinary start changed config.txt or restarted"
grep -qx 'screen=waveshare-10.1' "$T/screen/boot.conf" && pass "the kiosk's settings name the screen" || fail "boot.conf: $(cat "$T/screen/boot.conf")"

# Touch Display 2, written in Notepad (Windows line endings).
setting_line screen rpi-touch-2-7
sed -i 's/$/\r/' "$T/screen/openring.txt"
screenboot pi5
want=$(printf '[all]\ndisable_splash=1\ndisplay_auto_detect=0\ndtoverlay=vc4-kms-dsi-ili9881-7inch')
[ "$(block)" = "$want" ] && pass "screen=rpi-touch-2-7 writes the Touch Display 2's overlay (Windows line endings are fine)" || fail "Touch Display 2 block: $(block)"
[ "$(grep -c 'waveshare' "$T/screen/config.txt")" = 0 ] && pass "and the Waveshare's line is gone" || fail "the Waveshare's line is still there"
[ "$(grep -c 'HEMA OpenRing touchscreen: start' "$T/screen/config.txt")" = 1 ] && pass "OpenRing's lines are there once" || fail "OpenRing's lines are there more than once"
restarted && pass "the station restarts once to load it" || fail "no restart after the screen changed"
grep -q "Restarting once" "$T/screen/log" && pass "and says so in its journal" || fail "nothing said about the restart"
screenboot pi5
! restarted && pass "after the restart it starts as usual" || fail "it restarted again"

# Connector 0 on a Pi 5; a Pi 4 has only one connector.
setting_line screen_connector 0
screenboot pi5
want=$(printf '[all]\ndisable_splash=1\ndisplay_auto_detect=0\n[pi5]\ndtoverlay=vc4-kms-dsi-ili9881-7inch,dsi0\n[pi4]\ndtoverlay=vc4-kms-dsi-ili9881-7inch\n[all]')
[ "$(block)" = "$want" ] && pass "screen_connector=0 gives a Pi 5 the dsi0 line and a Pi 4 its only connector" || fail "connector 0 block: $(block)"
restarted && pass "a Pi 5 restarts for the other connector" || fail "a Pi 5 did not restart for the other connector"
setting_line screen_connector 1
screenboot pi4
! restarted && pass "a Pi 4 does not restart when only a Pi 5's connector changed" || fail "a Pi 4 restarted for a Pi 5's connector"

# A restart that did not take (the lines changed back by something else)
# is not repeated.
setting_line screen waveshare-10.1
screenboot pi5
restarted || fail "no restart for the Waveshare"
sed -i 's/waveshare-panel-v2,10_1_inch_a/ili9881-7inch/' "$T/screen/config.txt"
screenboot pi5
! restarted && grep -q "already restarted once" "$T/screen/log" && pass "the station never restarts twice for the same setting" || fail "it restarted again for the same setting: $(cat "$T/screen/log")"
grep -q 'waveshare-panel-v2' "$T/screen/config.txt" && pass "but the lines are written again" || fail "the lines were not written again"

# The original Raspberry Pi 7 inch display and its copies (rpi-touch-7).
rm -f "$T/screen/state/screen-restarted"
setting_line screen rpi-touch-7
setting_line screen_connector 1
screenboot pi4
want=$(printf '[all]\ndisable_splash=1\ndisplay_auto_detect=0\ndtoverlay=vc4-kms-dsi-7inch')
[ "$(block)" = "$want" ] && pass "screen=rpi-touch-7 writes the original 7 inch display's overlay" || fail "rpi-touch-7 block: $(block)"
restarted && pass "and a Pi 4 restarts once to load it" || fail "no restart for rpi-touch-7"
grep -qx 'screen=rpi-touch-7' "$T/screen/boot.conf" && pass "the kiosk's settings name rpi-touch-7" || fail "boot.conf: $(cat "$T/screen/boot.conf")"
setting_line screen_connector 0
screenboot pi5
want=$(printf '[all]\ndisable_splash=1\ndisplay_auto_detect=0\n[pi5]\ndtoverlay=vc4-kms-dsi-7inch,dsi0\n[pi4]\ndtoverlay=vc4-kms-dsi-7inch\n[all]')
[ "$(block)" = "$want" ] && pass "rpi-touch-7 on a Pi 5's connector 0 gets dsi0, and a Pi 4 its only connector" || fail "rpi-touch-7 connector 0 block: $(block)"
setting_line screen_connector 1

# auto: no line, the firmware looks by itself.
setting_line screen auto
screenboot pi5
[ "$(block)" = "$(printf '[all]\ndisable_splash=1\ndisplay_auto_detect=1')" ] && ! grep -q '^dtoverlay=vc4-kms-dsi' "$T/screen/config.txt" \
  && pass "screen=auto leaves the overlay to the Pi's own detection" || fail "auto block: $(block)"
restarted && pass "and restarts once for it" || fail "no restart for auto"

# Something we do not know: config.txt is left as it is.
cp "$T/screen/config.txt" "$T/screen/before"
setting_line screen hdmi-only
screenboot pi5
cmp -s "$T/screen/config.txt" "$T/screen/before" && ! restarted && grep -q "is not one of" "$T/screen/log" \
  && pass "an unknown screen= leaves config.txt alone, with a warning" || fail "an unknown screen changed config.txt"

# A card from the first builds (updated from the server): three lines with
# no end mark, and no screen= in openring.txt.
cp "$FILES/openring.txt" "$T/screen/openring.txt"
sed -i '/^screen/d' "$T/screen/openring.txt"
rm -f "$T/screen/state/screen-restarted"
{ cat "$T/config.base"
  printf '# ---- HEMA OpenRing ring station ----\n# The Waveshare 10.1-DSI-TOUCH-A touchscreen, on the display\n# connector marked 1 (CAM/DISP 1).\ndtoverlay=vc4-kms-dsi-waveshare-panel-v2,10_1_inch_a\n'
} > "$T/screen/config.txt"
screenboot pi5
[ "$(block)" = "$(printf '[all]\ndisable_splash=1\ndisplay_auto_detect=0\ndtoverlay=vc4-kms-dsi-waveshare-panel-v2,10_1_inch_a')" ] \
  && [ "$(grep -c '^dtoverlay=vc4-kms-dsi-waveshare' "$T/screen/config.txt")" = 1 ] && ! grep -q 'ring station ----' "$T/screen/config.txt" \
  && pass "the first builds' lines are replaced by OpenRing's marked ones" || fail "old lines: $(cat "$T/screen/config.txt")"
! restarted && pass "with no restart, since the overlay is the same" || fail "it restarted for the same overlay"
{ cat "$T/config.base"
  printf '# ---- HEMA OpenRing ring station ----\n# A note.\ndtoverlay=vc4-kms-dsi-waveshare-panel-v2,10_1_inch_a,dsi0\n'
} > "$T/screen/config.txt"
screenboot pi5
block | grep -qx 'dtoverlay=vc4-kms-dsi-waveshare-panel-v2,10_1_inch_a,dsi0' && ! restarted \
  && pass "an old card set to connector 0 by hand keeps connector 0, with no restart" || fail "old connector 0: $(block)"
# A card from before disable_splash=1: OpenRing's lines get it, with no
# restart, as the overlay is the same.
cp "$FILES/openring.txt" "$T/screen/openring.txt"
rm -f "$T/screen/state/screen-restarted"
{ cat "$T/config.base"
  printf '\n# ---- HEMA OpenRing touchscreen: start ----\n# A note.\n[all]\ndisplay_auto_detect=0\ndtoverlay=vc4-kms-dsi-waveshare-panel-v2,10_1_inch_a\n# ---- HEMA OpenRing touchscreen: end ----\n'
} > "$T/screen/config.txt"
screenboot pi5
[ "$(grep -c '^disable_splash=1$' "$T/screen/config.txt")" = 1 ] && ! restarted \
  && pass "a card from before gets disable_splash=1 (no rainbow square) once, with no restart" || fail "disable_splash on an old card: $(block)"
screenboot pi5
[ "$(grep -c '^disable_splash=1$' "$T/screen/config.txt")" = 1 ] && pass "and only once" || fail "disable_splash is there more than once"

echo "== A quiet start-up: cmdline.txt"
Q=$T/quiet
mkdir -p "$Q"
# A Raspberry Pi OS cmdline.txt, and one from an earlier OpenRing image.
pios='console=serial0,115200 console=tty1 root=PARTUUID=4e639091-02 rootfstype=ext4 fsck.repair=yes rootwait cfg80211.ieee80211_regdom=GB'
earlier="$pios consoleblank=0 logo.nologo vt.global_cursor_default=0"
words='quiet splash plymouth.ignore-serial-consoles logo.nologo vt.global_cursor_default=0 loglevel=3 consoleblank=0'
# quietboot [ARGS]: a start (or the build's --cmdline-txt) with cmdline.txt
# in $Q/cmdline.txt and the kiosk's folder in $Q/state.
quietboot() {
  cp "$FILES/openring.txt" "$Q/openring.txt"
  [ -f "$Q/config.txt" ] || cp "$T/config.base" "$Q/config.txt"
  OPENRING_TXT=$Q/openring.txt OPENRING_KIOSK_CONF=$Q/boot.conf OPENRING_KIOSK_STATE=$Q/state \
  OPENRING_KIOSK_HELPER=$HELPER OPENRING_CONFIG_TXT=$Q/config.txt OPENRING_CMDLINE_TXT=$Q/cmdline.txt \
  OPENRING_KIOSK_MODEL_FILE=$T/screen/pi5 OPENRING_KIOSK_REBOOT_COMMAND="touch $Q/restarted" \
    sh "$FILES/openring-kiosk-boot" "$@" >"$Q/log" 2>&1
}
# has_words LINE: true when every quiet word is in LINE once.
has_words() {
  for word in $words; do
    [ "$(printf ' %s ' "$1" | grep -o " $word " | wc -l)" = 1 ] || return 1
  done
}

# The image build.
printf '%s\n' "$pios" > "$Q/cmdline.txt"
quietboot --cmdline-txt
line=$(head -n 1 "$Q/cmdline.txt")
[ "$(grep -c '' "$Q/cmdline.txt")" = 1 ] && has_words "$line" && [ "${line#"$pios" }" != "$line" ] \
  && pass "the build adds every quiet start-up word to cmdline.txt's one line, keeping what was there first" || fail "build cmdline: $(cat "$Q/cmdline.txt")"
[ ! -e "$Q/cmdline.txt.openring-backup" ] && [ ! -e "$Q/state/quiet-start" ] \
  && pass "the build leaves no copy and no note" || fail "the build left a copy or a note"
cp "$Q/cmdline.txt" "$Q/before"
quietboot --cmdline-txt
cmp -s "$Q/cmdline.txt" "$Q/before" && pass "the build a second time changes nothing" || fail "a second build changed cmdline.txt: $(cat "$Q/cmdline.txt")"

# A station from an earlier image, at its first start after the update:
# its config.txt has OpenRing's lines from before disable_splash=1.
rm -rf "$Q/state"
printf '%s\n' "$earlier" > "$Q/cmdline.txt"
{ cat "$T/config.base"
  printf '\n# ---- HEMA OpenRing touchscreen: start ----\n[all]\ndisplay_auto_detect=0\ndtoverlay=vc4-kms-dsi-waveshare-panel-v2,10_1_inch_a\n# ---- HEMA OpenRing touchscreen: end ----\n'
} > "$Q/config.txt"
quietboot
[ "$(cat "$Q/cmdline.txt")" = "$earlier quiet splash plymouth.ignore-serial-consoles loglevel=3" ] \
  && pass "an earlier station gets only the words it lacked, at the end of the line" || fail "earlier station: $(cat "$Q/cmdline.txt")"
[ "$(cat "$Q/cmdline.txt.openring-backup" 2>/dev/null)" = "$earlier" ] && pass "after a copy of cmdline.txt as it was" || fail "no copy of the old cmdline.txt"
[ -s "$Q/state/quiet-start" ] && grep -q "Added quiet splash" "$Q/log" && pass "it notes that it is done, and says so in its journal" || fail "no note: $(cat "$Q/log")"
[ -e "$Q/state/.hushlogin" ] && pass "and the kiosk's sign-in shows no notes (.hushlogin)" || fail "no .hushlogin"
grep -qx 'disable_splash=1' "$Q/config.txt" && [ ! -e "$Q/restarted" ] && pass "config.txt gets disable_splash=1 at the same start, with no restart" || fail "config.txt: $(cat "$Q/config.txt")"
cp "$Q/cmdline.txt" "$Q/before"
rm -f "$Q/cmdline.txt.openring-backup"
quietboot
cmp -s "$Q/cmdline.txt" "$Q/before" && [ ! -e "$Q/cmdline.txt.openring-backup" ] && pass "the next start changes nothing" || fail "the next start changed cmdline.txt"
# Taken out by hand, to see the start-up text: not put back.
sed -i 's/ quiet / /' "$Q/cmdline.txt"
cp "$Q/cmdline.txt" "$Q/before"
quietboot
cmp -s "$Q/cmdline.txt" "$Q/before" && pass "\"quiet\" taken out by hand stays out (the words are added once)" || fail "quiet was put back: $(cat "$Q/cmdline.txt")"

# Words already there, one with another value.
rm -rf "$Q/state"
printf '%s quiet loglevel=7\n' "$pios" > "$Q/cmdline.txt"
quietboot
line=$(cat "$Q/cmdline.txt")
[ "$(printf ' %s ' "$line" | grep -o ' quiet ' | wc -l)" = 1 ] && printf ' %s ' "$line" | grep -q ' loglevel=7 ' && ! printf ' %s ' "$line" | grep -q ' loglevel=3 ' \
  && printf ' %s ' "$line" | grep -q ' splash ' && pass "a word already there is not added twice, and loglevel=7 is kept" || fail "words already there: $line"

# cmdline.txt that does not look right is never touched.
refused() {
  rm -rf "$Q/state" "$Q/cmdline.txt.openring-backup"
  cp "$Q/cmdline.txt" "$Q/before"
  quietboot
  if cmp -s "$Q/cmdline.txt" "$Q/before" && [ ! -e "$Q/state/quiet-start" ] && [ ! -e "$Q/cmdline.txt.openring-backup" ] \
    && grep -q "cmdline.txt is left as it is: $2" "$Q/log"; then
    pass "a cmdline.txt $1 is left as it is, saying why"
  else
    fail "a cmdline.txt $1: $(cat "$Q/cmdline.txt") / $(cat "$Q/log")"
  fi
}
printf '%s\n%s\n' "$pios" "quiet" > "$Q/cmdline.txt"; refused "of two lines" "it has 2 lines"
printf '%s\n\n' "$pios" > "$Q/cmdline.txt"; refused "with a blank line after it" "it has 2 lines"
printf 'console=tty1 rootwait\n' > "$Q/cmdline.txt"; refused "with no root=" "it has no root="
printf '%s\r\n' "$pios" > "$Q/cmdline.txt"; refused "with Windows line endings" "it has characters"
: > "$Q/cmdline.txt"; refused "that is empty" "it is empty"
{ printf '%s' "$pios"; head -c 1100 /dev/zero | tr '\0' 'x'; printf '\n'; } > "$Q/cmdline.txt"; refused "that is too long" "it is empty or too long"
rm -f "$Q/cmdline.txt"
printf '%s\n' "$pios" > "$Q/elsewhere.txt"
ln -s "$Q/elsewhere.txt" "$Q/cmdline.txt"
rm -rf "$Q/state"
quietboot
[ "$(cat "$Q/elsewhere.txt")" = "$pios" ] && [ -L "$Q/cmdline.txt" ] && [ ! -e "$Q/state/quiet-start" ] \
  && pass "a cmdline.txt that is a link is left as it is" || fail "a linked cmdline.txt was changed"
rm -f "$Q/cmdline.txt"
rm -rf "$Q/state"
quietboot
[ ! -e "$Q/cmdline.txt" ] && [ ! -e "$Q/state/quiet-start" ] && grep -q "there is no cmdline.txt" "$Q/log" \
  && pass "no cmdline.txt at all: nothing is made, and the start carries on" || fail "no cmdline.txt: $(cat "$Q/log")"
grep -q '^server=' "$Q/boot.conf" && pass "and the kiosk's settings are written all the same" || fail "boot.conf missing after a refused cmdline.txt"
# Refused once, done later: a fixed cmdline.txt gets the words.
printf '%s\n' "$pios" > "$Q/cmdline.txt"
quietboot
has_words "$(cat "$Q/cmdline.txt")" && pass "once cmdline.txt looks right again, the words are added" || fail "after a refusal: $(cat "$Q/cmdline.txt")"

echo "== The OpenRing logo and icon on the station"
grep -qx 'openring-icon.png /usr/local/share/openring-kiosk/openring-icon.png 644' "$FILES/kiosk-layout" \
  && pass "the icon is in the image and in ring station updates (kiosk-layout)" || fail "openring-icon.png is not in kiosk-layout"
got=$(OPENRING_KIOSK_WAITING=$FILES/waiting.html kiosk 'make_page_links; readlink "$RUN/openring-icon.png"')
[ "$got" = "$FILES/openring-icon.png" ] && [ -s "$got" ] && pass "the kiosk links the icon beside its pages" || fail "icon link: $got"
grep -q 'src="openring-icon.png"' "$FILES/station-settings.html" \
  && pass "the settings screen shows it" || fail "the settings screen does not show the icon"
grep -qx 'openring-logo.webp /usr/local/share/openring-kiosk/openring-logo.webp 644' "$FILES/kiosk-layout" \
  && pass "the badge is in the image and in ring station updates (kiosk-layout)" || fail "openring-logo.webp is not in kiosk-layout"
got=$(OPENRING_KIOSK_WAITING=$FILES/waiting.html kiosk 'make_page_links; readlink "$RUN/openring-logo.webp"')
[ "$got" = "$FILES/openring-logo.webp" ] && [ -s "$got" ] && pass "the kiosk links the badge beside its pages" || fail "badge link: $got"
grep -q 'url("openring-logo.webp")' "$FILES/waiting.html" && grep -q 'id="backdrop"' "$FILES/waiting.html" \
  && pass "the waiting page shows the badge faint behind its words" || fail "the waiting page does not show the badge"
grep -q "xsetroot -solid '#0a0c10'" "$FILES/openring-kiosk-session" && grep -q 'SetBackgroundTopColor(0.039, 0.047, 0.063)' "$FILES/plymouth-openring/openring.script" \
  && pass "the start-up screen and the kiosk's background are the same dark colour" || fail "the background colours differ"
for file in openring.plymouth openring.script openring-logo.png plymouth-quit-openring.conf; do
  [ -s "$FILES/plymouth-openring/$file" ] || fail "plymouth-openring/$file is missing"
done
grep -q '^ModuleName=script$' "$FILES/plymouth-openring/openring.plymouth" && grep -q 'Image("openring-logo.png")' "$FILES/plymouth-openring/openring.script" \
  && pass "the Plymouth theme names its script and the logo" || fail "the Plymouth theme is incomplete"
grep -q -- '--retain-splash' "$FILES/plymouth-openring/plymouth-quit-openring.conf" && pass "Plymouth leaves the logo up until the kiosk starts" || fail "no --retain-splash"
grep -qw plymouth "$FILES/../00-packages" && pass "the image installs Plymouth" || fail "plymouth is not in 00-packages"

echo "== The logo while an older card starts (openring-kiosk-splash)"
SPLASH=$FILES/openring-kiosk-splash
for line in 'openring-kiosk-splash /usr/local/bin/openring-kiosk-splash 755' \
  'openring-splash.bin /usr/local/share/openring-kiosk/openring-splash.bin 644' \
  'openring-kiosk-splash.service /etc/systemd/system/openring-kiosk-splash.service 644'; do
  grep -qxF "$line" "$FILES/kiosk-layout" || fail "kiosk-layout lacks: $line"
done
grep -qx 'openring-kiosk-splash.service' "$FILES/enabled-units" \
  && pass "the logo program, its picture and its unit are in the image and in ring station updates, and the unit is turned on" || fail "openring-kiosk-splash.service is not in enabled-units"
grep -qx 'ExecStart=/usr/local/bin/openring-kiosk-splash' "$FILES/openring-kiosk-splash.service" \
  && grep -qx 'ConditionPathExists=/usr/local/share/openring-kiosk/openring-splash.bin' "$FILES/openring-kiosk-splash.service" \
  && ! grep -q '^Before=' "$FILES/openring-kiosk-splash.service" \
  && pass "the unit runs the program when the picture is there, and nothing waits for it" || fail "openring-kiosk-splash.service is not as expected"
[ "$(head -n 1 "$FILES/openring-splash.bin")" = "OPENRING-SPLASH 1" ] && [ "$(sed -n 2p "$FILES/openring-splash.bin")" = "640 640" ] \
  && pass "the picture is the 640 logo (scripts/make-icons.mjs)" || fail "openring-splash.bin header: $(head -n 2 "$FILES/openring-splash.bin" | tr '\n' ' ')"
SP=$T/splash
mkdir -p "$SP/proc" "$SP/run"
splash() {
  OPENRING_SPLASH_SHARE=$FILES OPENRING_SPLASH_PROC=$SP/proc OPENRING_SPLASH_PLYMOUTH_PID=$SP/run/plymouth-pid \
    OPENRING_SPLASH_PLYMOUTH_THEME=$SP/theme.plymouth python3 "$SPLASH" "$@" 2>"$SP/log"
}
# pixel FILE OFFSET BYTES: those bytes of the picture, in hex.
pixel() { od -An -tx1 -j "$2" -N "$3" "$1" | tr -d ' \n'; }
printf 'console=tty1 root=PARTUUID=1 quiet\n' > "$SP/proc/cmdline"
: > "$SP/fb"
splash --fb "$SP/fb" --size 800 480 32; status=$?
[ "$status" = 0 ] && [ "$(stat -c %s "$SP/fb")" = $((800 * 480 * 4)) ] \
  && pass "an older card's 800x480 screen gets a whole picture" || fail "800x480x32: status $status, $(stat -c %s "$SP/fb") bytes, $(cat "$SP/log")"
[ "$(pixel "$SP/fb" 0 4)" = "100c0aff" ] && [ "$(pixel "$SP/fb" $(((479 * 800 + 799) * 4)) 4)" = "100c0aff" ] \
  && pass "its corners are the kiosk's dark background (blue, green, red, spare)" || fail "corners: $(pixel "$SP/fb" 0 4)"
middle=$(pixel "$SP/fb" $(((240 * 800 + 400) * 4)) 4)
[ "$middle" != "100c0aff" ] && pass "the logo is in the middle ($middle)" || fail "nothing drawn in the middle"
# The logo is at most 70% of the shorter side: 336 of 480, from x 232.
[ "$(pixel "$SP/fb" $(((240 * 800 + 231) * 4)) 4)" = "100c0aff" ] && [ "$(pixel "$SP/fb" $(((240 * 800 + 568) * 4)) 4)" = "100c0aff" ] \
  && pass "and no wider than 70% of the screen's height" || fail "the logo spills past 336 pixels"
: > "$SP/fb"
splash --fb "$SP/fb" --size 800 480 32 --offsets 0 8 16
[ "$(pixel "$SP/fb" 0 4)" = "0a0c10ff" ] && pass "red first where the screen wants it so" || fail "RGB order: $(pixel "$SP/fb" 0 4)"
: > "$SP/fb"
splash --fb "$SP/fb" --size 800 480 16
# #0a0c10 in 5-6-5 bits is 0x0862, low byte first.
[ "$(stat -c %s "$SP/fb")" = $((800 * 480 * 2)) ] && [ "$(pixel "$SP/fb" 0 2)" = "6208" ] \
  && pass "a 16-bit screen gets its own kind of pixels" || fail "800x480x16: $(stat -c %s "$SP/fb") bytes, corner $(pixel "$SP/fb" 0 2)"
: > "$SP/fb"
splash --fb "$SP/fb" --size 800 480 32 --stride 3328
[ "$(stat -c %s "$SP/fb")" = $((3328 * 480)) ] && [ "$(pixel "$SP/fb" 3328 4)" = "100c0aff" ] && [ "$(pixel "$SP/fb" 3200 4)" = "00000000" ] \
  && pass "rows further apart than the screen is wide are kept apart" || fail "stride: $(stat -c %s "$SP/fb") bytes"
: > "$SP/fb"
splash --fb "$SP/fb" --size 800 480 8; status=$?
[ "$status" = 0 ] && [ ! -s "$SP/fb" ] && grep -q "is not a kind this draws on" "$SP/log" \
  && pass "an 8-bit screen is left alone, and the station starts all the same" || fail "8 bits: status $status, $(cat "$SP/log")"
for case in pid process theme; do
  rm -rf "$SP/proc/123" "$SP/run/plymouth-pid" "$SP/theme.plymouth"
  printf 'console=tty1 root=PARTUUID=1 quiet splash\n' > "$SP/proc/cmdline"
  case $case in
    pid) : > "$SP/run/plymouth-pid" ;;
    process) mkdir -p "$SP/proc/123"; echo plymouthd > "$SP/proc/123/comm" ;;
    theme) : > "$SP/theme.plymouth" ;;
  esac
  : > "$SP/fb"
  splash --fb "$SP/fb" --size 800 480 32; status=$?
  [ "$status" = 0 ] && [ ! -s "$SP/fb" ] && grep -q "Plymouth is showing" "$SP/log" \
    && pass "Plymouth showing the logo ($case): nothing is drawn" || fail "Plymouth ($case): status $status, $(stat -c %s "$SP/fb") bytes"
done
rm -f "$SP/theme.plymouth"
: > "$SP/fb"
splash --fb "$SP/fb" --size 800 480 32
[ -s "$SP/fb" ] && pass "\"splash\" in cmdline.txt with no OpenRing theme (an older card): the logo is drawn" || fail "older card with splash: $(cat "$SP/log")"
: > "$SP/theme.plymouth"
printf 'console=tty1 root=PARTUUID=1 quiet\n' > "$SP/proc/cmdline"
: > "$SP/fb"
splash --fb "$SP/fb" --size 800 480 32
[ -s "$SP/fb" ] && pass "the theme but no \"splash\" (Plymouth not asked for): the logo is drawn" || fail "theme without splash: $(cat "$SP/log")"
rm -f "$SP/theme.plymouth"
: > "$SP/fb"
OPENRING_SPLASH_SHARE=$SP OPENRING_SPLASH_PROC=$SP/proc python3 "$SPLASH" --fb "$SP/fb" --size 800 480 32 2>"$SP/log"; status=$?
[ "$status" = 0 ] && [ ! -s "$SP/fb" ] && grep -q "no logo to show" "$SP/log" \
  && pass "no picture: nothing drawn, and the station starts all the same" || fail "no picture: status $status"
printf 'OPENRING-SPLASH 1\n640 640\nnot zlib\n' > "$SP/openring-splash.bin"
OPENRING_SPLASH_SHARE=$SP OPENRING_SPLASH_PROC=$SP/proc python3 "$SPLASH" --fb "$SP/fb" --size 800 480 32 2>"$SP/log"; status=$?
[ "$status" = 0 ] && [ ! -s "$SP/fb" ] && pass "a damaged picture: the same" || fail "damaged picture: status $status, $(cat "$SP/log")"
mkdir -p "$SP/dev"
OPENRING_SPLASH_SHARE=$FILES OPENRING_SPLASH_PROC=$SP/proc OPENRING_SPLASH_DEV=$SP/dev timeout 20 python3 "$SPLASH" 2>"$SP/log"; status=$?
[ "$status" = 0 ] && grep -q "no screen appeared" "$SP/log" \
  && pass "no screen at all: it gives up after 10 seconds, and the station starts all the same" || fail "no screen: status $status, $(cat "$SP/log")"

echo "== The secure address: plain and secure forms of an address"
expect_form() {
  local got
  got=$(kiosk "$1 '$2'")
  [ "$got" = "$3" ] && pass "$1 $2 is $3" || fail "$1 $2 should be $3, got $got"
}
expect_form plain_address "http://192.168.1.10:3400" "http://192.168.1.10:3400"
expect_form plain_address "https://192.168.1.10" "http://192.168.1.10:3400"
expect_form plain_address "https://[fd00::5]:8443" "http://[fd00::5]:3400"
expect_form secure_address "http://192.168.1.10:3400" "https://192.168.1.10"
expect_form secure_address "http://openring.local:3400" "https://openring.local"
expect_form secure_address "http://[fd00::5]:3400" "https://[fd00::5]"
expect_form secure_address "https://scores.example.org" "https://scores.example.org"

echo "== The secure address: trust on first contact, a changed certificate, accepting it"
sh /work/installer/pi/test/make-ca.sh "$T/ca1" "Test server one CA" 127.0.0.1
sh /work/installer/pi/test/make-ca.sh "$T/ca2" "Test server two CA" 127.0.0.1
fp1=$(openssl x509 -in "$T/ca1/ca.pem" -noout -fingerprint -sha256 | sed 's/^[^=]*=//')
fp2=$(openssl x509 -in "$T/ca2/ca.pem" -noout -fingerprint -sha256 | sed 's/^[^=]*=//')
export fp1 fp2
plain_port=18451
secure_port=18452
# start_servers N: the plain server offering authority N's certificate, and
# the secure one answering with a certificate from authority N.
start_servers() {
  [ -n "${plain_pid:-}" ] && kill "$plain_pid" "$secure_pid" 2>/dev/null && wait "$plain_pid" "$secure_pid" 2>/dev/null
  FAKE_CA_PEM=$T/ca$1/ca.pem python3 /work/installer/pi/test/fake-server.py "$plain_port" &
  plain_pid=$!
  FAKE_TLS_CERT=$T/ca$1/leaf.pem FAKE_TLS_KEY=$T/ca$1/leaf.key python3 /work/installer/pi/test/fake-server.py "$secure_port" &
  secure_pid=$!
  for _ in $(seq 1 30); do
    curl -fs -o /dev/null "http://127.0.0.1:$plain_port/favicon.ico" && curl -ks -o /dev/null "https://127.0.0.1:$secure_port/favicon.ico" && break
    sleep 0.3
  done
}
secure() {
  OPENRING_KIOSK_NSSDB=$T/nssdb OPENRING_KIOSK_SECURE_PORT=$secure_port kiosk \
    "SERVER=http://127.0.0.1:$plain_port; BASE=\$(first_base \"\$SERVER\"); write_bundle; $1"
}
rm -rf "$T/home/ca" "$T/nssdb"
start_servers 1
got=$(secure 'check_secure; echo "$BASE|$CA_PENDING|$RESTART_BROWSER"')
[ "$got" = "https://127.0.0.1:$secure_port||1" ] && pass "on first contact the station trusts the server's certificate and opens the secure address" \
  || fail "first contact: $got"
[ "$(openssl x509 -in "$T/home/ca/trusted.pem" -noout -fingerprint -sha256 2>/dev/null | sed 's/^[^=]*=//')" = "$fp1" ] \
  && pass "the trusted certificate is kept on the station" || fail "the trusted certificate was not kept"
certutil -L -d "sql:$T/nssdb" -n "HEMA OpenRing server" >/dev/null 2>&1 && certutil -L -d "sql:$T/nssdb" | grep -q "HEMA OpenRing server *C,," \
  && pass "it is in the browser's list as a trusted authority (C,,)" || fail "the browser's list: $(certutil -L -d "sql:$T/nssdb" 2>&1)"
grep -q "Trusted the server's certificate on first contact: $fp1" "$T/home/kiosk.log" && pass "the log says so, with the fingerprint" || fail "nothing in the log about trusting it"
got=$(secure 'check_secure; echo "$BASE"')
[ "$got" = "https://127.0.0.1:$secure_port" ] && pass "at the next start the station goes straight to the secure address" || fail "next start: $got"

start_servers 2
got=$(secure 'check_secure; echo "$BASE|$CA_PENDING|$CA_NOTICE"; write_station')
[ "$got" = "http://127.0.0.1:$plain_port|$fp2|1" ] && pass "a changed certificate is not trusted: the station uses the plain address and shows the new one" \
  || fail "changed certificate: $got"
grep -qF "\"certificate\": {\"trusted\": \"$fp1\", \"offered\": \"$fp2\"}" "$T/run/station.js" \
  && pass "station.js gives the waiting page the old and the new fingerprint" || fail "station.js: $(cat "$T/run/station.js")"
[ "$(openssl x509 -in "$T/home/ca/trusted.pem" -noout -fingerprint -sha256 | sed 's/^[^=]*=//')" = "$fp1" ] \
  && pass "the old certificate stays trusted until someone accepts the new one" || fail "the trusted certificate changed by itself"
got=$(secure 'check_secure; echo "$fp1" > "$RUN/ca-accept"; accept_certificate; echo "$CA_PENDING"')
[ "$got" = "$fp2" ] && grep -q "Ignored a request to accept a certificate" "$T/home/kiosk.log" \
  && pass "accepting any other fingerprint than the one offered is ignored" || fail "a wrong fingerprint: $got"
got=$(secure 'check_secure; echo "$CA_PENDING" > "$RUN/ca-accept"; accept_certificate; NEXT_CA_CHECK=0; check_secure; echo "$BASE|$CA_PENDING"')
[ "$got" = "https://127.0.0.1:$secure_port|" ] && pass "accepting the new one trusts it, and the secure address is used again" || fail "accepting: $got"
[ "$(certutil -L -d "sql:$T/nssdb" | grep -c "HEMA OpenRing server")" = 1 ] \
  && [ "$(certutil -L -d "sql:$T/nssdb" -n "HEMA OpenRing server" -a | openssl x509 -noout -fingerprint -sha256 | sed 's/^[^=]*=//')" = "$fp2" ] \
  && pass "the browser's list now has only the new certificate" || fail "the browser's list: $(certutil -L -d "sql:$T/nssdb" 2>&1)"

# A secure address that stops answering while the plain one works: the
# plain one after three looks, not at once.
kill "$secure_pid" 2>/dev/null
got=$(secure 'check_secure; a=$BASE; NEXT_CA_CHECK=0; check_secure; b=$BASE; NEXT_CA_CHECK=0; check_secure; echo "$a|$b|$BASE"')
[ "$got" = "https://127.0.0.1:$secure_port|https://127.0.0.1:$secure_port|http://127.0.0.1:$plain_port" ] \
  && pass "when only the secure address stops answering, the plain one is used after three looks" || fail "secure address gone: $got"
kill "$plain_pid" 2>/dev/null
got=$(secure 'check_secure; echo "$BASE"')
[ "$got" = "https://127.0.0.1:$secure_port" ] && pass "when nothing answers, the station keeps the address it had" || fail "nothing answers: $got"
plain_pid=""

echo "== The helper: accepting a certificate and closing the page"
python3 "$HELPER" --serve --port "$port" --token-file "$T/run/token" --state "$T/home" --run "$T/run" 2>"$T/helper.log" &
helper=$!
for _ in $(seq 1 30); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/server")" = 405 ] && break
  sleep 0.5
done
rm -f "$T/run/ca-accept" "$T/run/settings-request"
code=$(post --data-binary "wrong
$fp2" "http://127.0.0.1:$port/certificate")
[ "$code" = 403 ] && [ ! -e "$T/run/ca-accept" ] && pass "accepting with a wrong token is refused" || fail "a wrong token answered $code"
code=$(post --data-binary "$token
not a fingerprint" "http://127.0.0.1:$port/certificate")
[ "$code" = 400 ] && [ ! -e "$T/run/ca-accept" ] && pass "something that is not a fingerprint is refused" || fail "a bad fingerprint answered $code"
code=$(post --data-binary "$token
$fp2" "http://127.0.0.1:$port/certificate")
[ "$code" = 200 ] && [ "$(cat "$T/run/ca-accept")" = "$fp2" ] && pass "a fingerprint is passed on to the kiosk" || fail "accepting answered $code"
code=$(post --data-binary "$token
" "http://127.0.0.1:$port/close")
[ "$code" = 200 ] && [ -e "$T/run/settings-request" ] && pass "Not now closes the page, as Ctrl+Alt+S does" || fail "closing answered $code"
kill "$helper" 2>/dev/null

echo "== The station's clock, from the server"
mkdir -p "$T/clock"
printf 'server=http://127.0.0.1:%s\n' "$plain_port" > "$T/clock/conf"
FAKE_DATE_OFFSET=86400 python3 /work/installer/pi/test/fake-server.py "$plain_port" &
plain_pid=$!
for _ in $(seq 1 30); do curl -fs -o /dev/null "http://127.0.0.1:$plain_port/favicon.ico" && break; sleep 0.3; done
cat > "$T/clock/set" <<EOF
#!/bin/sh
echo "\$@" > "$T/clock/set-to"
EOF
chmod +x "$T/clock/set"
clock() {
  OPENRING_KIOSK_CONF=$T/clock/conf OPENRING_KIOSK_STATE=$T/clock OPENRING_KIOSK_HELPER=$HELPER \
  OPENRING_KIOSK_SYNCED_COMMAND="echo $1" OPENRING_KIOSK_SET_CLOCK=$T/clock/set \
    sh "$FILES/openring-kiosk-boot" --clock > "$T/clock/log" 2>&1
}
rm -f "$T/clock/set-to"
clock no
want=$(( $(date +%s) + 86400 ))
set_to=$(sed 's/^@//' "$T/clock/set-to" 2>/dev/null)
if [ -n "$set_to" ] && [ $((set_to - want)) -le 5 ] && [ $((want - set_to)) -le 5 ]; then
  pass "a station whose clock is a day behind the server's takes the server's time"
else
  fail "the clock was not set from the server: $(cat "$T/clock/log") $(cat "$T/clock/set-to" 2>/dev/null)"
fi
grep -q "Setting this station's clock from the server" "$T/clock/log" && pass "and says so in its journal" || fail "nothing said about the clock"
rm -f "$T/clock/set-to"
clock yes
[ ! -e "$T/clock/set-to" ] && pass "a clock already set from the internet is left alone" || fail "the clock was changed although it had internet time"
kill "$plain_pid" 2>/dev/null
FAKE_DATE_OFFSET=20 python3 /work/installer/pi/test/fake-server.py "$plain_port" &
plain_pid=$!
for _ in $(seq 1 30); do curl -fs -o /dev/null "http://127.0.0.1:$plain_port/favicon.ico" && break; sleep 0.3; done
clock no
[ ! -e "$T/clock/set-to" ] && pass "a clock within a minute of the server's is left alone" || fail "the clock was changed for 20 seconds"
kill "$plain_pid" 2>/dev/null

echo "== The station settings screen's requests (the helper)"
# A salted hash of an event code, as the server gives it (fewer rounds,
# for speed): code_hash CODE.
code_hash() {
  python3 -c 'import hashlib, sys; salt = "00112233445566778899aabbccddeeff"; print("pbkdf2-sha256$1000$" + salt + "$" + hashlib.pbkdf2_hmac("sha256", sys.argv[1].encode(), bytes.fromhex(salt), 1000).hex())' "$1"
}
S=$T/st
mkdir -p "$S/home" "$S/run"
printf '%s\n' "$token" > "$S/run/token"
sport=18498
start_helper() {
  python3 "$HELPER" --serve --port "$sport" --token-file "$S/run/token" --state "$S/home" --run "$S/run" 2>>"$S/helper.log" &
  shelper=$!
  for _ in $(seq 1 30); do
    [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$sport/server")" = 405 ] && break
    sleep 0.3
  done
}
# spost WHAT BODY: a request from the settings screen, with the token.
spost() {
  curl -s -o "$T/answer" -w '%{http_code}' -H 'Content-Type: text/plain' -H 'Origin: null' --data-binary "$token
$2" "http://127.0.0.1:$sport/station/$1"
}
start_helper
code=$(spost open "")
[ "$code" = 200 ] && [ "$(cat "$S/run/station-request")" = open ] && pass "Station settings on the waiting page asks the kiosk to open the settings screen" || fail "open answered $code"
code=$(spost close "")
[ "$code" = 200 ] && [ "$(cat "$S/run/station-request")" = close ] && pass "Close on the settings screen asks the kiosk to close it" || fail "close answered $code"
code=$(curl -s -o /dev/null -w '%{http_code}' -H 'Origin: null' --data-binary "wrong
" "http://127.0.0.1:$sport/station/open")
[ "$code" = 403 ] && pass "without the token, nothing opens" || fail "a wrong token answered $code"
code=$(spost code "anything")
[ "$code" = 403 ] && pass "there is no event code to check any more (/station/code is refused)" || fail "/station/code answered $code"
code=$(spost save '{"settings": {"touchscreen_rotation": "normal", "tv": "off", "screen": "rpi-touch-7"}}')
if [ "$code" = 200 ] && grep -qx 'from=station' "$S/home/settings-wanted" && grep -qx 'touchscreen_rotation=normal' "$S/home/settings-wanted" \
    && grep -qx 'tv=off' "$S/home/settings-wanted" && grep -qx 'screen=rpi-touch-7' "$S/home/settings-wanted" && grep -q '^id=s[0-9]*$' "$S/home/settings-wanted"; then
  pass "settings saved on the screen are left for root to apply"
else
  fail "save answered $code: $(cat "$T/answer") $(cat "$S/home/settings-wanted" 2>/dev/null)"
fi
[ "$(stat -c %a "$S/home/settings-wanted")" = 600 ] && pass "only the kiosk's user (and root) can read them" || fail "settings-wanted is $(stat -c %a "$S/home/settings-wanted")"
grep -q '"root": true' "$T/answer" && pass "the screen is told root is applying them" || fail "answer: $(cat "$T/answer")"
rm -f "$S/home/settings-wanted"
for bad in '{"settings": {"touchscreen": "DSI-1; reboot"}}' '{"settings": {"evil": "1"}}' '{"settings": {"wifi_name": "Hall"}}' \
    '{"settings": {"wifi_name": "Hall", "wifi_password": "short"}}' '{"settings": {"screen": "hdmi"}}' '{"settings": {"hostname": "ring 1"}}' '{"settings": {}}' 'not json'; do
  code=$(spost save "$bad")
  if [ "$code" = 400 ] && [ ! -e "$S/home/settings-wanted" ] && grep -q '"error": "[A-Z]' "$T/answer"; then
    pass "refused with a reason: $bad"
  else
    fail "$bad answered $code: $(cat "$T/answer")"
  fi
done
code=$(spost save '{"settings": {"server": "192.168.1.77"}}')
if [ "$code" = 200 ] && [ "$(cat "$S/home/server-address")" = "http://192.168.1.77:3400" ] && [ ! -e "$S/home/settings-wanted" ] && grep -q '^ok=yes' "$S/home/settings-result"; then
  pass "a server address alone is saved for the kiosk straight away, with nothing for root"
else
  fail "server alone answered $code: $(cat "$T/answer")"
fi
code=$(spost save '{"settings": {"wifi_name": "Hall network", "wifi_password": "a secret hall pass", "wifi_country": "gb"}}')
grep -qx 'wifi_password=a secret hall pass' "$S/home/settings-wanted" && grep -qx 'wifi_country=GB' "$S/home/settings-wanted" && pass "a new Wi-Fi is left for root with its password" || fail "Wi-Fi answered $code: $(cat "$S/home/settings-wanted" 2>/dev/null)"
! grep -q 'secret hall pass' "$S/helper.log" && pass "the password is never in the helper's log" || fail "the password is in the helper's log"
rm -f "$S/home/settings-wanted"
# A station that kept an event code's hash from an older version (up to
# 0.4.0-test.6 the screen asked for it) still saves with no code.
code_hash RING42 > "$S/home/event-code"
code=$(spost save '{"settings": {"tv": "off"}}')
[ "$code" = 200 ] && grep -qx 'tv=off' "$S/home/settings-wanted" && pass "with an old event code stored, saving needs no code" || fail "saving with an old code stored answered $code: $(cat "$T/answer")"
rm -f "$S/home/settings-wanted"
code=$(spost save '{"code": "WRONG1", "settings": {"tv": "on"}}')
[ "$code" = 200 ] && grep -qx 'tv=on' "$S/home/settings-wanted" && pass "and a code sent by an older page is ignored, right or wrong" || fail "a code sent answered $code: $(cat "$T/answer")"
rm -f "$S/home/settings-wanted"
code=$(curl -s -o /dev/null -w '%{http_code}' -H 'Origin: null' --data-binary "wrong
{\"settings\": {\"tv\": \"off\"}}" "http://127.0.0.1:$sport/station/save")
[ "$code" = 403 ] && [ ! -e "$S/home/settings-wanted" ] && pass "saving still needs the token only the station's own pages can read" || fail "save with a wrong token answered $code"
kill "$shelper" 2>/dev/null
wait "$shelper" 2>/dev/null

echo "== Asking the server for settings (the helper's poller)"
P=$T/poll
mkdir -p "$P/home" "$P/run"
poll_port=18461
FAKE_POLL_LOG=$P/asked FAKE_POLL_ANSWER=$P/answer python3 /work/installer/pi/test/fake-server.py "$poll_port" &
poll_pid=$!
for _ in $(seq 1 30); do curl -fs -o /dev/null "http://127.0.0.1:$poll_port/favicon.ico" && break; sleep 0.3; done
# What the kiosk writes about the station, made by the kiosk's own function.
printf '#!/bin/sh\necho " :70:WPA2:Hall"\necho "*:40:WPA2:Club"\necho " :20:WPA2:Hall"\n' > "$P/scan"
chmod +x "$P/scan"
printf 'server=http://127.0.0.1:%s\ntouchscreen=auto\ntouchscreen_rotation=normal\ntv=on\nscreen=rpi-touch-7\nscreen_connector=1\nwifi_name=Club\nwifi_country=GB\nhostname=ring1\n' "$poll_port" > "$P/conf"
KIOSK_CONF=$P/conf OPENRING_KIOSK_XINPUT_LIST=$T/xinput/ft5x06 OPENRING_KIOSK_SCREENS_COMMAND="cat $T/xrandr" OPENRING_KIOSK_WIFI_SCAN_COMMAND=$P/scan \
  kiosk 'MY_VERSION=0.4.0; SERVER=http://127.0.0.1:'"$poll_port"'; BASE=$SERVER; TOKEN=abc; TOUCH_NOW=DSI-1; TV_NOW=HDMI-A-1; write_station'
cp "$T/run/station.js" "$P/run/station.js"
if python3 - "$P/run/station.js" <<'EOF'
import json, re, sys
text = open(sys.argv[1]).read().strip()
station = json.loads(re.sub(r"^window\.openringStation\s*=\s*", "", text).rstrip(";"))
assert station["screens"] == ["DSI-1", "HDMI-A-1"], station["screens"]
assert station["touchDevices"] == ["10-0038 generic ft5x06 (79)"], station["touchDevices"]
assert [n["name"] for n in station["networks"]] == ["Hall", "Club"] and station["networks"][1]["inUse"] is True, station["networks"]
assert station["settings"]["touchscreen_rotation"] == "normal" and station["settings"]["screen"] == "rpi-touch-7"
assert station["touchscreen"] == "DSI-1" and station["tvScreen"] == "HDMI-A-1" and "codeNeeded" not in station
assert station["list"][0]["how"] == "cable" and station["version"] == "0.4.0"
EOF
then
  pass "station.js holds the station's screens, touch devices, networks in range and settings, as JSON"
else
  fail "station.js: $(cat "$P/run/station.js")"
fi
pollonce() {
  python3 "$HELPER" --poll-once --state "$P/home" --run "$P/run" --version 0.4.0 2>>"$P/helper.log"
}
pollonce
if python3 - "$P/asked" <<'EOF'
import json, sys
asked = json.loads(open(sys.argv[1]).read().splitlines()[-1])
assert len(asked["id"]) == 32 and len(asked["key"]) == 64 and asked["version"] == "0.4.0"
assert asked["status"]["screens"] == ["DSI-1", "HDMI-A-1"] and asked["status"]["touchscreen"] == "DSI-1"
assert asked["got"] == 0 and "password" not in json.dumps(asked)
EOF
then
  pass "the helper tells the server who it is and how the station is, with no password"
else
  fail "asked: $(tail -n 1 "$P/asked")"
fi
[ "$(stat -c %a "$P/home/station-id")" = 600 ] && pass "its id and key are kept where only it can read them" || fail "station-id is $(stat -c %a "$P/home/station-id")"
first_id=$(head -n 1 "$P/home/station-id")
stored=$(code_hash RING42)
printf '{"pollSeconds": 5, "settings": {"rev": 3, "lines": {"tv": "off", "wifi_name": "Hall", "wifi_password": "hall password 1", "wifi_country": "GB", "server": "192.168.1.77"}}, "eventCode": "%s", "openSettings": true}' "$stored" > "$P/answer"
pollonce
if grep -qx 'id=desk3' "$P/home/settings-wanted" && grep -qx 'from=desk' "$P/home/settings-wanted" && grep -qx 'tv=off' "$P/home/settings-wanted" \
    && grep -qx 'wifi_password=hall password 1' "$P/home/settings-wanted" && ! grep -q '^server=' "$P/home/settings-wanted"; then
  pass "a change from the desk is checked and left for root"
else
  fail "settings-wanted: $(cat "$P/home/settings-wanted" 2>/dev/null)"
fi
[ "$(cat "$P/home/settings-rev")" = 3 ] && grep -q '"got": 3' "$P/asked" && pass "and the server is told at once that the station has it" || fail "got: $(tail -n 1 "$P/asked")"
[ "$(cat "$P/home/server-address")" = "http://192.168.1.77:3400" ] && pass "a new server address is used after telling the old server" || fail "server-address: $(cat "$P/home/server-address" 2>/dev/null)"
[ ! -e "$P/home/event-code" ] && pass "the event code's hash the server still sends (for older stations) is not kept: the screen asks for no code" || fail "event-code was kept: $(cat "$P/home/event-code" 2>/dev/null)"
[ "$(cat "$P/run/station-request" 2>/dev/null)" = open ] && pass "a page on the server asking for the settings screen opens it" || fail "no request to open the settings screen"
[ "$(head -n 1 "$P/home/station-id")" = "$first_id" ] && pass "the station keeps the same id" || fail "the id changed"
! grep -q 'hall password' "$P/helper.log" "$P/asked" && pass "the password is never in the helper's log or sent back" || fail "the password was logged or sent back"
rm -f "$P/home/settings-wanted"
printf '{"pollSeconds": 5, "settings": {"rev": 4, "lines": {"touchscreen": "DSI-1; reboot"}}, "eventCode": null, "openSettings": false}' > "$P/answer"
cp "$T/run/station.js" "$P/run/station.js"
pollonce
[ ! -e "$P/home/settings-wanted" ] && grep -qx 'id=desk4' "$P/home/settings-result" && grep -qx 'ok=no' "$P/home/settings-result" && grep -q '^text=Not used' "$P/home/settings-result" \
  && pass "a change against the rules is not used, and the server is told why" || fail "bad change: $(cat "$P/home/settings-result" 2>/dev/null)"
pollonce
grep -q '"result": {"rev": "4", "ok": false' "$P/asked" && pass "what came of a change is reported by its number" || fail "result: $(tail -n 1 "$P/asked")"
kill "$poll_pid" 2>/dev/null

echo "== When the server last answered (the helper's note for the kiosk)"
# The helper notes in RUN/server-answered the whole seconds the station has
# been running each time the server answers, which the kiosk reads to
# offer Station settings in a corner when the server stops answering.
N=$T/answered
mkdir -p "$N/home" "$N/run"
python3 /work/installer/pi/test/fake-server.py 18473 &
answer200_pid=$!
FAKE_POLL_STATUS=404 python3 /work/installer/pi/test/fake-server.py 18471 &
answer404_pid=$!
FAKE_POLL_STATUS=503 python3 /work/installer/pi/test/fake-server.py 18472 &
answer503_pid=$!
for answering in 18471 18472 18473; do
  for _ in $(seq 1 30); do curl -fs -o /dev/null "http://127.0.0.1:$answering/favicon.ico" && break; sleep 0.3; done
done
# noted_after ADDRESS: asks once with the server at ADDRESS; true when the
# helper noted an answer.
noted_after() {
  printf 'window.openringStation = {"plain": "%s", "secure": "", "list": []};\n' "$1" > "$N/run/station.js"
  rm -f "$N/run/server-answered"
  python3 "$HELPER" --poll-once --state "$N/home" --run "$N/run" --version 0.4.0 2>>"$N/helper.log"
  [ -s "$N/run/server-answered" ]
}
if noted_after "http://127.0.0.1:18473"; then
  noted=$(cat "$N/run/server-answered")
  up=$(cut -d. -f1 /proc/uptime)
  if printf '%s' "$noted" | grep -Eqx '[0-9]+' && [ "$noted" -le "$up" ] && [ $((up - noted)) -le 5 ]; then
    pass "an answer from the server is noted, in seconds since the station started ($noted)"
  else
    fail "server-answered holds \"$noted\", the station has run $up seconds"
  fi
else
  fail "an answer from the server was not noted: $(tail -n 3 "$N/helper.log")"
fi
noted_after "http://127.0.0.1:18471" && pass "an error page from the server (404, as from a server from before the poll) counts as an answer" || fail "a 404 was not noted as an answer"
noted_after "http://127.0.0.1:18472" && fail "a 503 (a proxy whose server is down) was noted as an answer" || pass "a 503 from a proxy whose server is down is not an answer"
noted_after "http://127.0.0.1:18479" && fail "no server at all was noted as an answer" || pass "no answer at all is not noted"
kill "$answer404_pid" "$answer503_pid" "$answer200_pid" 2>/dev/null

echo "== Restart and diagnostics from the desk"
D=$T/desk
mkdir -p "$D/home" "$D/run"
dport=18463
FAKE_POLL_ANSWER=$D/answer FAKE_DIAGNOSTICS_LOG=$D/sent python3 /work/installer/pi/test/fake-server.py "$dport" &
dpid=$!
for _ in $(seq 1 30); do curl -fs -o /dev/null "http://127.0.0.1:$dport/favicon.ico" && break; sleep 0.3; done
dtoken=abcdef0123456789abcdef0123456789
printf '%s\n' "$dtoken" > "$D/run/token"
printf 'window.openringStation = {"plain": "http://127.0.0.1:%s", "server": "http://127.0.0.1:%s", "token": "%s", "version": "0.4.1"};\n' "$dport" "$dport" "$dtoken" > "$D/run/station.js"
seq 1 300 | sed 's/^/kiosk log line /' > "$D/home/kiosk.log"
printf 'server=http://192.168.1.2:3400\r\nwifi_name=Hall\r\nwifi_password=hunter2 hall pass\r\n' > "$D/openring.txt"
printf '[all]\n# ---- HEMA OpenRing touchscreen: start ----\ndtoverlay=vc4-kms-dsi-7inch\n# ---- HEMA OpenRing touchscreen: end ----\n' > "$D/config.txt"
echo "2026-12-05T10:00:00Z installed: 0.4.1 (it had 0.4.0)" > "$D/result"
# Pretend systemctl (an update is being installed while $D/updating is
# there) and journalctl (a line holding a password, which must not leave).
cat > "$D/systemctl" <<EOF
#!/bin/sh
echo "\$*" >> "$D/systemctl.log"
case "\$1" in
  is-active) [ -e "$D/updating" ] ;;
  --failed) echo "made-up.service loaded failed failed A made-up service" ;;
esac
EOF
cat > "$D/journalctl" <<EOF
#!/bin/sh
echo "2026-12-05T10:00:00 ring1 openring-kiosk-boot[1]: Settings desk3: Joined Hall"
echo "2026-12-05T10:00:01 ring1 test[2]: wifi_password=leaked from the journal"
EOF
chmod +x "$D/systemctl" "$D/journalctl"
rootreq() {
  OPENRING_KIOSK_STATE=$D/home OPENRING_KIOSK_DIAGNOSTICS_OUT=$D/root-out OPENRING_KIOSK_SYSTEMCTL=$D/systemctl \
  OPENRING_KIOSK_JOURNALCTL=$D/journalctl OPENRING_KIOSK_REBOOT_COMMAND="touch $D/rebooted" OPENRING_KIOSK_UPDATE_WAIT=5 \
  OPENRING_TXT=$D/openring.txt OPENRING_KIOSK_CONF=$D/conf \
    sh "$FILES/openring-kiosk-boot" --request > "$D/root.log" 2>&1
}
dpoll() {
  OPENRING_KIOSK_DIAGNOSTICS_OUT=$D/root-out OPENRING_KIOSK_DIAGNOSTICS_WAIT=10 OPENRING_TXT=$D/openring.txt \
  OPENRING_CONFIG_TXT=$D/config.txt OPENRING_KIOSK_UPDATE_RESULT=$D/result OPENRING_KIOSK_CONF=$D/conf \
    python3 "$HELPER" --poll-once --state "$D/home" --run "$D/run" --version 0.4.1 2>>"$D/helper.log"
}
desk_answer() { printf '{"pollSeconds": 5, "settings": null, "eventCode": null, "openSettings": false, "updateVersion": "0.4.1", "updateNow": false, "restart": %s, "diagnostics": %s}' "$1" "$2" > "$D/answer"; }

desk_answer true false
dpoll
grep -Eqx 'restart [0-9]+' "$D/home/root-request" && [ "$(stat -c %a "$D/home/root-request")" = 600 ] \
  && pass "a restart in the poll answer is handed to root as one line, readable only by the kiosk's user and root" \
  || fail "root-request: $(cat "$D/home/root-request" 2>&1)"
rootreq
[ -e "$D/rebooted" ] && [ ! -e "$D/home/root-request" ] && grep -q "Restarting this station, as the organiser desk asked" "$D/root.log" \
  && pass "root restarts the station the usual way (systemctl reboot) and takes the request" || fail "no restart: $(cat "$D/root.log")"
expect_no_restart() {
  rm -f "$D/rebooted"
  rootreq
  [ ! -e "$D/rebooted" ] && [ ! -e "$D/home/root-request" ] && pass "root refuses $1" || fail "root restarted for $1: $(cat "$D/root.log")"
}
printf 'restart 1; reboot\n' > "$D/home/root-request"; expect_no_restart "a request with more after the number"
printf 'restart\n' > "$D/home/root-request"; expect_no_restart "a request with no number"
printf 'poweroff 12\n' > "$D/home/root-request"; expect_no_restart "a request it does not know"
printf 'restart $(reboot)\n' > "$D/home/root-request"; expect_no_restart "a command in the request"
printf 'restart 1%0120d\n' 0 > "$D/home/root-request"; expect_no_restart "a request too long"
printf 'restart 7\n' > "$D/home/root-request"; touch -d '10 minutes ago' "$D/home/root-request"; expect_no_restart "a request left from long ago"
printf 'restart 8\n' > "$D/real-request"
ln -sf "$D/real-request" "$D/home/root-request"
rm -f "$D/rebooted"
rootreq
[ ! -e "$D/rebooted" ] && pass "root refuses a request that is a link" || fail "root followed a link"
rm -f "$D/home/root-request"
touch "$D/updating"
printf 'restart 9\n' > "$D/home/root-request"
rm -f "$D/rebooted"
began=$(date +%s)
rootreq
[ -e "$D/rebooted" ] && [ $(($(date +%s) - began)) -ge 5 ] && grep -q "An update is being installed" "$D/root.log" \
  && pass "while an update is being installed, root waits for it before restarting" || fail "restart during an update: $(cat "$D/root.log")"
rm -f "$D/updating" "$D/rebooted"

desk_answer false true
rm -f "$D/sent" "$D/root-out"
( i=0; while [ ! -e "$D/home/root-request" ] && [ $i -lt 80 ]; do sleep 0.25; i=$((i + 1)); done; rootreq ) &
runner=$!
dpoll
wait "$runner"
[ -e "$D/root-out" ] && [ "$(stat -c %a "$D/root-out")" = 644 ] && pass "root leaves its part of the diagnostics where the kiosk's user can read it" \
  || fail "root-out: $(ls -l "$D/root-out" 2>&1) $(cat "$D/root.log")"
[ ! -e "$D/rebooted" ] && pass "diagnostics never restart the station" || fail "diagnostics restarted the station"
if [ -s "$D/sent" ] && python3 - "$D/sent" "$D/home/station-id" "$dtoken" <<'EOF'
import json, sys
sent = json.load(open(sys.argv[1]))
station_id, key = open(sys.argv[2]).read().split()[:2]
token = sys.argv[3]
assert sent["id"] == station_id and sent["key"] == key
text = sent["text"]
lines = text.splitlines()
for title in ("OpenRing ring station diagnostics", "Raspberry Pi model", "Operating system", "Running for", "Disk space", "Network addresses",
              "Screens (xrandr --current)", "openring.txt", "config.txt, the OpenRing lines", "The last update", "The kiosk", "From root"):
    assert any(line.startswith("== " + title) for line in lines), title
assert "OpenRing version: 0.4.1" in text
assert "wifi_name=Hall" in text and "wifi_password=(removed)" in text and "hunter2" not in text
assert "dtoverlay=vc4-kms-dsi-7inch" in text
assert "installed: 0.4.1 (it had 0.4.0)" in text
assert "kiosk log line 300" in lines and "kiosk log line 101" in lines and "kiosk log line 100" not in lines
assert "made-up.service" in text and "Joined Hall" in text and "leaked from the journal" not in text
assert key not in text and token not in text
assert len(text.encode("utf-8")) <= 256 * 1024
EOF
then
  pass "the report has each part, with root's, the last 200 lines of the log, and no password, key or token"
else
  fail "the report: $(head -c 3000 "$D/sent" 2>&1) $(cat "$D/helper.log")"
fi
if python3 -B - "$HELPER" <<'EOF'
import importlib.machinery, importlib.util, sys
loader = importlib.machinery.SourceFileLoader("helper", sys.argv[1])
helper = importlib.util.module_from_spec(importlib.util.spec_from_loader("helper", loader))
loader.exec_module(helper)
secret = "k" * 64
text = helper.redact("wifi_password=abc12345\n# wifi_password=(saved)\nPSK: x y z\nwifi_name=Hall\nkey " + secret + "\nhash pbkdf2-sha256$1000$00ff$abcd\n", (secret,))
assert "wifi_password=(removed)" in text and "abc12345" not in text, text
assert "# wifi_password=(saved)" in text and "PSK: (removed)" in text and "wifi_name=Hall" in text
assert secret not in text and "pbkdf2" not in text
long = helper.cap("é" * 200000)
assert len(long.encode("utf-8")) <= 256 * 1024 and "cut short" in long
assert helper.cap("short") == "short"
EOF
then
  pass "the helper takes passwords, the key and the code hash out, and cuts a report to 256 KB on a whole character"
else
  fail "the helper's redaction or size cap"
fi
kill "$dpid" 2>/dev/null

echo "== Applying settings as root"
A=$T/apply
mkdir -p "$A/state" "$A/nm/profiles"
cp /work/installer/pi/test/fake-nmcli.sh "$A/nmcli"
chmod +x "$A/nmcli"
cp "$FILES/openring.txt" "$A/openring.txt"
cp "$T/config.base" "$A/config.txt"
printf 'server=http://192.168.1.2:3400\n' > "$A/conf"
printf '127.0.0.1\tlocalhost\n127.0.1.1\tring1\n' > "$A/hosts"
printf '#!/bin/sh\necho "$1" > %s\n' "$A/hostname-set" > "$A/sethost"
chmod +x "$A/sethost"
# The server answers on the networks listed in server-nets.
cat > "$A/server-check" <<EOF
#!/bin/sh
active=\$(cat "$A/nm/active" 2>/dev/null)
[ -n "\$active" ] && grep -qxF -- "\$(cat "$A/nm/profiles/\$active/ssid")" "$A/server-nets"
EOF
chmod +x "$A/server-check"
# A station on Imager's network, "Club".
mkdir -p "$A/nm/profiles/preconfigured"
echo Club > "$A/nm/profiles/preconfigured/ssid"
echo club-password > "$A/nm/profiles/preconfigured/psk"
echo preconfigured > "$A/nm/active"
printf 'Club\nHall\nHall 2\nOther Net\n' > "$A/nm/visible"
printf 'Club\nHall\nNext Venue\n' > "$A/server-nets"
rootapply() {
  OPENRING_TXT=$A/openring.txt OPENRING_KIOSK_CONF=$A/conf OPENRING_KIOSK_STATE=$A/state OPENRING_KIOSK_HELPER=$HELPER \
  OPENRING_CONFIG_TXT=$A/config.txt OPENRING_KIOSK_MODEL_FILE=$T/screen/pi5 OPENRING_KIOSK_REBOOT_COMMAND="touch $A/restarted" \
  OPENRING_KIOSK_NMCLI=$A/nmcli FAKE_NM=$A/nm OPENRING_KIOSK_WIFI_WAIT=1 OPENRING_KIOSK_SERVER_WAIT=4 \
  OPENRING_KIOSK_SERVER_CHECK=$A/server-check OPENRING_KIOSK_SET_HOSTNAME=$A/sethost OPENRING_KIOSK_HOSTS=$A/hosts \
  OPENRING_KIOSK_SYNCED_COMMAND="echo yes" OPENRING_KIOSK_WIFI_OUT=$A/wifi-out OPENRING_KIOSK_RFKILL=$A/no-rfkill \
  OPENRING_KIOSK_RFKILL_DIR=$A/no-rfkill OPENRING_KIOSK_RASPI_CONFIG=$A/no-raspi-config OPENRING_KIOSK_WIFI_SCAN_TIME=5 \
    sh "$FILES/openring-kiosk-boot" "$@" > "$A/log" 2>&1
}
wanted_lines() { printf '%s\n' "$@" > "$A/state/settings-wanted"; }
said() { sed -n 's/^text=//p' "$A/state/settings-result"; }
okay() { sed -n 's/^ok=//p' "$A/state/settings-result"; }
active() { cat "$A/nm/active"; }
profiles() { find "$A/nm/profiles" -mindepth 1 -maxdepth 1 -printf '%f '; }
txt() { tr -d '\r' < "$A/openring.txt" | sed -n "s/^$1=//p"; }

wanted_lines id=desk1 from=desk "wifi_name=Hall" "wifi_password=hall password 1" wifi_country=gb
rootapply --apply-settings
if [ "$(okay)" = yes ] && [ "$(said)" = 'Joined "Hall".' ] && [ "$(active)" = openring-wifi ] && [ "$(cat "$A/nm/profiles/openring-wifi/ssid")" = Hall ]; then
  pass "a new Wi-Fi from the desk, in range with the right password, is joined"
else
  fail "Hall: $(okay) $(said) active=$(active) profiles=$(profiles)"
fi
[ -d "$A/nm/profiles/preconfigured" ] && pass "Imager's network is kept" || fail "Imager's network was removed"
[ "$(txt wifi_name)" = Hall ] && [ "$(txt wifi_password)" = "(saved)" ] && [ "$(txt wifi_country)" = GB ] && pass "openring.txt holds the new network, its password only as (saved)" || fail "openring.txt: $(grep wifi_ "$A/openring.txt")"
[ ! -e "$A/state/settings-wanted" ] && pass "the file holding the password is removed" || fail "settings-wanted is still there"
! grep -q 'hall password' "$A/openring.txt" "$A/log" "$A/state/settings-result" && pass "the password is in neither openring.txt, the journal nor the result" || fail "the password leaked"

wanted_lines id=desk2 from=desk "wifi_name=Hall 2" "wifi_password=wrong-password"
rootapply --apply-settings
if [ "$(okay)" = no ] && said | grep -q 'Could not join "Hall 2": check the password. The station stays on "Hall".' && [ "$(active)" = openring-wifi ] && [ ! -d "$A/nm/profiles/openring-wifi-new" ]; then
  pass "a wrong password: the new network is removed and the station goes back to the one it was on"
else
  fail "wrong password: $(okay) $(said) active=$(active) profiles=$(profiles)"
fi
[ "$(txt wifi_name)" = Hall ] && pass "and openring.txt still names the network in use" || fail "openring.txt changed: $(txt wifi_name)"

wanted_lines id=desk3 from=desk "wifi_name=Next Venue" "wifi_password=next venue pass"
rootapply --apply-settings
if [ "$(okay)" = yes ] && said | grep -q 'not in range here, so the station stays on "Hall"' && [ "$(active)" = openring-wifi ] \
    && [ "$(cat "$A/nm/profiles/openring-wifi-new/autoconnect")" = yes ]; then
  pass "a network not in range is kept, to join by itself later, and the station stays where it is"
else
  fail "not in range: $(okay) $(said) active=$(active) profiles=$(profiles)"
fi
# At the next venue it connects by itself; the next look makes it the station's own.
echo "Next Venue" >> "$A/nm/visible"
echo openring-wifi-new > "$A/nm/active"
rootapply --clock
if [ "$(active)" = openring-wifi ] && [ "$(cat "$A/nm/profiles/openring-wifi/ssid")" = "Next Venue" ] && [ "$(cat "$A/nm/profiles/openring-wifi-old/ssid")" = Hall ] && [ -d "$A/nm/profiles/preconfigured" ]; then
  pass "once it has connected, it becomes the station's own, and the one before is kept to go back to"
else
  fail "promote: active=$(active) profiles=$(profiles) $(cat "$A/log")"
fi

wanted_lines id=desk4 from=desk "wifi_name=Other Net" "wifi_password=other net pass"
rootapply --apply-settings
if [ "$(okay)" = no ] && said | grep -q 'the OpenRing server did not answer there, so the station went back to "Next Venue"' && [ "$(active)" = openring-wifi ] && [ ! -d "$A/nm/profiles/openring-wifi-new" ]; then
  pass "from the desk, a network where the server does not answer is left again, so the desk never loses the station"
else
  fail "no server there: $(okay) $(said) active=$(active) profiles=$(profiles)"
fi
wanted_lines id=s5 from=station "wifi_name=Other Net" "wifi_password=other net pass"
rootapply --apply-settings
if [ "$(okay)" = yes ] && [ "$(cat "$A/nm/profiles/openring-wifi/ssid")" = "Other Net" ] && [ "$(cat "$A/nm/profiles/openring-wifi-old/ssid")" = "Next Venue" ] && [ ! -d "$A/nm/profiles/openring-wifi-older" ]; then
  pass "on the station's own screen the person there decides: it joins, and only the oldest of OpenRing's networks goes"
else
  fail "from the station: $(okay) $(said) profiles=$(profiles)"
fi
[ "$(find "$A/nm/profiles" -mindepth 1 -maxdepth 1 -name 'openring-wifi*' | wc -l)" = 2 ] && pass "Hall, from two changes ago, was removed only after the new one connected" || fail "profiles: $(profiles)"

cp "$A/openring.txt" "$A/openring.before"
for bad in "touchscreen=DSI-1;reboot" "evil=1" "wifi_name=Hall" "screen=hdmi" "tv=maybe" "hostname=-ring" "touchscreen_rotation=sideways" "wifi_country=GBR"; do
  wanted_lines id=desk6 from=desk "$bad"
  rootapply --apply-settings
  if [ "$(okay)" = no ] && said | grep -q '^Nothing was changed' && cmp -s "$A/openring.txt" "$A/openring.before" && [ ! -e "$A/state/settings-wanted" ]; then
    pass "root refuses $bad, and changes nothing"
  else
    fail "root and $bad: $(okay) $(said)"
  fi
done
head -c 5000 /dev/zero | tr '\0' 'x' > "$A/state/settings-wanted"
rootapply --apply-settings
[ "$(okay)" = no ] && [ ! -e "$A/state/settings-wanted" ] && pass "root refuses a file too long to be settings" || fail "a long file: $(okay) $(said)"
ln -s /etc/passwd "$A/state/settings-wanted"
rootapply --apply-settings
[ -L "$A/state/settings-wanted" ] && grep -q '^id=unknown' "$A/state/settings-result" && pass "root ignores a link in place of the file" || fail "a link was read: $(cat "$A/state/settings-result")"
rm -f "$A/state/settings-wanted"

# The screens, from a file saved with Windows line endings.
sed -i 's/$/\r/' "$A/openring.txt"
rm -f "$A/restarted"
wanted_lines id=desk7 from=desk screen=rpi-touch-7 touchscreen_rotation=normal tv=off touchscreen=DSI-1
rootapply --apply-settings
if [ "$(okay)" = yes ] && [ "$(txt screen)" = rpi-touch-7 ] && [ "$(txt touchscreen_rotation)" = normal ] && [ "$(txt tv)" = off ] && [ "$(txt touchscreen)" = DSI-1 ]; then
  pass "new screen settings are written into openring.txt"
else
  fail "screens: $(okay) $(said) $(grep -E '^(screen|touch|tv)' "$A/openring.txt")"
fi
[ "$(grep -c $'\r$' "$A/openring.txt")" = "$(wc -l < "$A/openring.txt")" ] && pass "keeping the file's Windows line endings" || fail "the line endings were changed"
grep -qx 'tv=off' "$A/conf" && grep -qx 'touchscreen_rotation=normal' "$A/conf" && grep -qx 'touchscreen=DSI-1' "$A/conf" && grep -qx 'screen=rpi-touch-7' "$A/conf" \
  && grep -qx 'server=http://192.168.1.2:3400' "$A/conf" && pass "and into the kiosk's settings, which it reads again by itself" || fail "conf: $(cat "$A/conf")"
grep -q 'dtoverlay=vc4-kms-dsi-7inch' "$A/config.txt" && [ -e "$A/restarted" ] && said | grep -q 'restarts once' \
  && pass "a new touchscreen goes into config.txt, and the station restarts once, saying so" || fail "screen change: $(said) $(block)"
wanted_lines id=desk8 from=desk hostname=ring7
rootapply --apply-settings
[ "$(cat "$A/hostname-set" 2>/dev/null)" = ring7 ] && [ "$(txt hostname)" = ring7 ] && grep -q 'ring7' "$A/hosts" && pass "a new name is set and written into openring.txt" || fail "hostname: $(said)"

# The card's own Wi-Fi at start-up, on a station with none of OpenRing's.
rm -rf "$A/nm" && mkdir -p "$A/nm/profiles"
printf 'Club\n' > "$A/nm/visible"
cp "$FILES/openring.txt" "$A/openring.txt"
sed -i 's/^wifi_name=.*/wifi_name=Club/; s/^wifi_password=.*/wifi_password=club password 9/' "$A/openring.txt"
rootapply
[ -d "$A/nm/profiles/openring-wifi" ] && [ "$(active)" = openring-wifi ] && [ "$(txt wifi_password)" = "(saved)" ] && pass "openring.txt's Wi-Fi is saved and joined at start-up, and its password taken out" || fail "card Wi-Fi: $(profiles) $(cat "$A/log")"
sed -i 's/^wifi_name=.*/wifi_name=Hall 2/; s/^wifi_password=.*/wifi_password=wrong-password/' "$A/openring.txt"
echo "Hall 2" >> "$A/nm/visible"
rootapply
[ "$(active)" = openring-wifi ] && [ "$(txt wifi_password)" = wrong-password ] && [ ! -d "$A/nm/profiles/openring-wifi-new" ] \
  && pass "a card changed to a network that does not connect leaves the station on the one it had" || fail "card wrong password: active=$(active) $(profiles)"

echo "== Joining the station's own Wi-Fi again when NetworkManager has given up (--clock)"
R=$T/rejoin
mkdir -p "$R/state" "$R/nm/profiles"
cp /work/installer/pi/test/fake-nmcli.sh "$R/nmcli"
chmod +x "$R/nmcli"
# A pretend systemctl: "is-active UNIT" answers what $R/units/UNIT holds.
mkdir -p "$R/units"
printf '#!/bin/sh\n[ "$1" = is-active ] && cat "%s/units/$2" 2>/dev/null\nexit 0\n' "$R" > "$R/systemctl"
chmod +x "$R/systemctl"
printf 'server=http://127.0.0.1:1\n' > "$R/conf"
# profile NAME SSID AUTOCONNECT [PSK]
profile() {
  mkdir -p "$R/nm/profiles/$1"
  echo "$2" > "$R/nm/profiles/$1/ssid"
  echo "${4:-right-password}" > "$R/nm/profiles/$1/psk"
  echo "$3" > "$R/nm/profiles/$1/autoconnect"
}
rejoin() {
  : > "$R/nm/calls"
  FAKE_NM=$R/nm OPENRING_KIOSK_NMCLI=$R/nmcli OPENRING_KIOSK_SYSTEMCTL=$R/systemctl \
  OPENRING_KIOSK_CONF=$R/conf OPENRING_KIOSK_STATE=$R/state OPENRING_KIOSK_HELPER=$HELPER \
  OPENRING_KIOSK_SYNCED_COMMAND="echo yes" \
    sh "$FILES/openring-kiosk-boot" --clock > "$R/log" 2>&1
}
ups() { grep -c "connection up" "$R/nm/calls"; }
profile openring-wifi "Hall" yes
profile openring-wifi-old "Club" yes
printf 'Hall\nClub\n' > "$R/nm/visible"
: > "$R/nm/active"
rejoin
[ "$(cat "$R/nm/active")" = openring-wifi ] && grep -q 'Joined the Wi-Fi "Hall" again' "$R/log" \
  && pass "on no Wi-Fi with its own network in range: joined again, and said so" || fail "rejoin: active=$(cat "$R/nm/active") $(cat "$R/log")"
rejoin
[ "$(ups)" = 0 ] && [ ! -s "$R/log" ] && pass "on its Wi-Fi already: nothing is done" || fail "on Wi-Fi: $(cat "$R/nm/calls")"
: > "$R/nm/active"
echo "50 (connecting (configuring))" > "$R/nm/device-state"
rejoin
[ "$(ups)" = 0 ] && pass "while NetworkManager is joining a network itself: left to it" || fail "connecting: $(cat "$R/nm/calls")"
echo "20 (unavailable)" > "$R/nm/device-state"
rejoin
[ "$(ups)" = 0 ] && pass "with the Wi-Fi switched off: left alone" || fail "unavailable: $(cat "$R/nm/calls")"
rm -f "$R/nm/device-state"
for unit in openring-kiosk-settings.service openring-kiosk-boot.service; do
  echo activating > "$R/units/$unit"
  rejoin
  [ "$(ups)" = 0 ] && pass "while $unit is running (it may be joining a network): left alone" || fail "busy $unit: $(cat "$R/nm/calls")"
  rm -f "$R/units/$unit"
done
printf 'Club\n' > "$R/nm/visible"
rejoin
[ "$(cat "$R/nm/active")" = openring-wifi-old ] && pass "its own network out of range: the one before is joined (it is in range)" || fail "old: active=$(cat "$R/nm/active") $(cat "$R/log")"
: > "$R/nm/active"
: > "$R/nm/visible"
rejoin
[ "$(ups)" = 0 ] && [ ! -s "$R/log" ] && pass "no saved network in range: nothing tried, nothing said" || fail "none visible: $(cat "$R/nm/calls") $(cat "$R/log")"
printf 'Hall\nClub\n' > "$R/nm/visible"
echo no > "$R/nm/profiles/openring-wifi/autoconnect"
echo no > "$R/nm/profiles/openring-wifi-old/autoconnect"
rejoin
[ "$(ups)" = 0 ] && pass "a network not set to join by itself (one being tried from the settings screen) is never joined" || fail "autoconnect no: $(cat "$R/nm/calls")"
echo yes > "$R/nm/profiles/openring-wifi/autoconnect"
echo wrong-password > "$R/nm/profiles/openring-wifi/psk"
rejoin
[ "$(ups)" = 1 ] && [ -z "$(cat "$R/nm/active")" ] && grep -q 'Could not join the Wi-Fi "Hall" again' "$R/log" \
  && pass "a network that fails is tried once a minute, no more, and said so" || fail "failing: ups=$(ups) $(cat "$R/log")"
rm -rf "$R/nm/profiles/openring-wifi" "$R/nm/profiles/openring-wifi-old"
profile openring-wifi-new "Hall" yes
rejoin
[ "$(cat "$R/nm/active")" = openring-wifi ] && [ -d "$R/nm/profiles/openring-wifi" ] && [ ! -d "$R/nm/profiles/openring-wifi-new" ] \
  && pass "a network saved to join when in range is joined, and becomes the station's own" || fail "new: active=$(cat "$R/nm/active") profiles=$(find "$R/nm/profiles" -mindepth 1 -maxdepth 1 -printf '%f ')"

echo "== Searching for Wi-Fi: the list for the settings screen (the kiosk)"
# nmcli's terse list (IN-USE:SIGNAL:SECURITY:SSID): a network on 2.4 and
# 5 GHz, an escaped colon and backslash, an open one, a hidden one (no
# name), unicode, spaces around a name, and a line that is not a network.
cat > "$T/wifi-list" <<'EOF'
 :80:WPA2:Riverside Hall
*:65:WPA2:Riverside Hall
 :40::Open Lobby
 :90:WPA1 WPA2:Club\:Upstairs
 :30:--:Café Ünïcode ☕
 :55:WPA2:
 :20:WPA2:  spaced name
 :70:WPA2 802.1X:back\\slash
 :xx:WPA2:Bad signal line
just a line
EOF
printf '#!/bin/sh\ncat %s\n' "$T/wifi-list" > "$T/wifi-scan"
chmod +x "$T/wifi-scan"
got=$(OPENRING_KIOSK_WIFI_SCAN_COMMAND=$T/wifi-scan kiosk 'wifi_networks' | tr '\t' '|')
want=$(printf '90|1|0|Club:Upstairs\n80|1|1|Riverside Hall\n70|1|0|back\\slash\n40|0|0|Open Lobby\n30|0|0|Café Ünïcode ☕\n20|1|0|  spaced name')
[ "$got" = "$want" ] && pass "networks are listed strongest first, each once with its best signal, hidden ones and broken lines left out, colons and backslashes unescaped" \
  || fail "wifi_networks: $(printf '%s' "$got" | tr '\n' '/')"
if OPENRING_KIOSK_WIFI_SCAN_COMMAND=$T/wifi-scan kiosk 'wifi_networks_js' | python3 -c '
import json, sys
networks = json.loads(sys.stdin.read())
assert [n["name"] for n in networks] == ["Club:Upstairs", "Riverside Hall", "back\\slash", "Open Lobby", "Café Ünïcode ☕", "  spaced name"], networks
assert networks[1] == {"name": "Riverside Hall", "signal": 80, "secure": True, "inUse": True}, networks[1]
assert networks[3]["secure"] is False and networks[4]["secure"] is False and networks[0]["secure"] is True
'; then
  pass "station.js gets them as JSON: name, signal, whether it has a password, whether it is in use"
else
  fail "wifi_networks_js: $(OPENRING_KIOSK_WIFI_SCAN_COMMAND=$T/wifi-scan kiosk 'wifi_networks_js')"
fi
seq 1 30 | sed 's/^\(.*\)$/ :\1:WPA2:Hall \1/' > "$T/wifi-list"
[ "$(OPENRING_KIOSK_WIFI_SCAN_COMMAND=$T/wifi-scan kiosk 'wifi_networks' | wc -l)" = 16 ] && pass "at most 16 networks, the strongest" || fail "too many networks listed"
printf '#!/bin/sh\nexit 1\n' > "$T/wifi-scan"
[ "$(OPENRING_KIOSK_WIFI_SCAN_COMMAND=$T/wifi-scan kiosk 'wifi_networks_js')" = "[]" ] && pass "no Wi-Fi to list: an empty list" || fail "no Wi-Fi: $(OPENRING_KIOSK_WIFI_SCAN_COMMAND=$T/wifi-scan kiosk 'wifi_networks_js')"
# The radio, as the kernel has it, and root's answer to the last search.
mkdir -p "$T/rfkill/rfkill0" "$T/rfkill/rfkill1"
printf 'bluetooth\n' > "$T/rfkill/rfkill0/type"; printf '1\n' > "$T/rfkill/rfkill0/soft"; printf '0\n' > "$T/rfkill/rfkill0/hard"
printf 'wlan\n' > "$T/rfkill/rfkill1/type"; printf '1\n' > "$T/rfkill/rfkill1/soft"; printf '0\n' > "$T/rfkill/rfkill1/hard"
radio() { OPENRING_KIOSK_RFKILL_DIR=$T/rfkill kiosk 'wifi_radio'; }
[ "$(radio)" = blocked ] && pass "a Wi-Fi radio blocked by rfkill (as before a country is set) is seen as blocked" || fail "radio: $(radio)"
printf '0\n' > "$T/rfkill/rfkill1/soft"
[ "$(radio)" = on ] && pass "and unblocked as on (the Bluetooth radio does not count)" || fail "radio: $(radio)"
printf '1\n' > "$T/rfkill/rfkill1/hard"
[ "$(radio)" = hard ] && pass "and blocked by a switch as hard" || fail "radio: $(radio)"
[ -z "$(OPENRING_KIOSK_RFKILL_DIR=$T/nothing kiosk 'wifi_radio')" ] && pass "with no radio to see, nothing" || fail "no radio"
printf 'id=1733500000000\nstate=done\ncountry=GB\nradio=on\nat=1733500000\n' > "$T/wifi-result"
[ "$(OPENRING_KIOSK_WIFI_RESULT=$T/wifi-result kiosk 'wifi_scan_js')" = '{"id": "1733500000000", "state": "done", "country": "GB"}' ] \
  && pass "root's answer to the last search goes into station.js" || fail "wifi_scan_js: $(OPENRING_KIOSK_WIFI_RESULT=$T/wifi-result kiosk 'wifi_scan_js')"
printf 'id=1"; alert(1)\nstate=done\n' > "$T/wifi-result"
[ "$(OPENRING_KIOSK_WIFI_RESULT=$T/wifi-result kiosk 'wifi_scan_js')" = null ] && pass "an answer that is not root's form is left out" || fail "a bad answer was used"

echo "== Searching for Wi-Fi: asking from the settings screen (the helper)"
W=$T/wscan
mkdir -p "$W/home" "$W/run" "$W/sys-rfkill/rfkill0"
printf '%s\n' "$token" > "$W/run/token"
wport=18497
OPENRING_KIOSK_WIFI_SCAN_GAP=2 python3 "$HELPER" --serve --port "$wport" --token-file "$W/run/token" --state "$W/home" --run "$W/run" 2>>"$W/helper.log" &
whelper=$!
for _ in $(seq 1 60); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$wport/server")" = 405 ] && break
  sleep 0.5
done
wpost() {
  curl -s -o "$T/answer" -w '%{http_code}' -H 'Origin: null' --data-binary "${2:-$token}
$1" "http://127.0.0.1:$wport/station/$3"
}
scan_id() { python3 -c 'import json, sys; print(json.load(open(sys.argv[1])).get("id", ""))' "$T/answer"; }
code=$(wpost "" wrong wifi-scan)
[ "$code" = 403 ] && [ ! -e "$W/home/root-request" ] && pass "without the token, no search is asked for" || fail "a wrong token answered $code"
code=$(wpost "" "" wifi-scan)
first=$(scan_id)
if [ "$code" = 200 ] && [ -n "$first" ] && [ "$(cat "$W/home/root-request")" = "wifi-scan $first" ] && [ "$(stat -c %a "$W/home/root-request")" = 600 ]; then
  pass "Search again hands root one line, \"wifi-scan\" and a number, readable only by the kiosk's user and root"
else
  fail "wifi-scan answered $code: $(cat "$T/answer") $(cat "$W/home/root-request" 2>&1)"
fi
rm -f "$W/home/root-request"
wpost "" "" wifi-scan >/dev/null
[ "$(scan_id)" = "$first" ] && [ ! -e "$W/home/root-request" ] && pass "asked again within the gap, the screen waits for the same search and root is not asked twice" || fail "asked twice: $(cat "$T/answer")"
sleep 2.2
printf 'diagnostics 5\n' > "$W/home/root-request"
code=$(wpost "" "" wifi-scan)
[ "$(cat "$W/home/root-request")" = "diagnostics 5" ] && grep -q '"ok": false' "$T/answer" && grep -q 'busy' "$T/answer" \
  && pass "a search never takes the place of a diagnostics or restart request waiting for root" || fail "pending request: $(cat "$W/home/root-request") $(cat "$T/answer")"
touch -d '1 minute ago' "$W/home/root-request"
code=$(wpost "" "" wifi-scan)
second=$(scan_id)
[ -n "$second" ] && [ "$second" != "$first" ] && [ "$(cat "$W/home/root-request")" = "wifi-scan $second" ] && pass "but one left over that root never took is replaced" || fail "stale request: $(cat "$W/home/root-request") $(cat "$T/answer")"
rm -f "$W/home/root-request"
code=$(wpost '{"code": "", "settings": {"wifi_name": "Open Lobby", "wifi_password": ""}}' "" save)
if [ "$code" = 200 ] && grep -qx 'wifi_name=Open Lobby' "$W/home/settings-wanted" && grep -qx 'wifi_password=' "$W/home/settings-wanted"; then
  pass "an open network chosen on the screen is left for root with an empty password"
else
  fail "open network answered $code: $(cat "$T/answer") $(cat "$W/home/settings-wanted" 2>/dev/null)"
fi
rm -f "$W/home/settings-wanted"
code=$(wpost '{"code": "", "settings": {"wifi_name": "Hall", "wifi_password": "short"}}' "" save)
[ "$code" = 400 ] && [ ! -e "$W/home/settings-wanted" ] && pass "a password of 1 to 7 characters is still refused" || fail "short password answered $code"
kill "$whelper" 2>/dev/null
wait "$whelper" 2>/dev/null

echo "== Searching for Wi-Fi: root sets the country, unblocks the radio, then searches"
mkdir -p "$W/nm/profiles"
cp /work/installer/pi/test/fake-nmcli.sh "$W/nmcli"
cp "$FILES/openring.txt" "$W/openring.txt"
printf 'server=http://192.168.1.2:3400\n' > "$W/conf"
printf 'Riverside Hall\nOpen Lobby\n' > "$W/nm/visible"
# A pretend raspi-config (the country it set, or none) and rfkill, writing
# into the same log as the pretend nmcli, and the Pi 4's Wi-Fi radio,
# blocked as Raspberry Pi OS keeps it until a country is set.
cat > "$W/raspi-config" <<EOF
#!/bin/sh
echo "raspi-config \$*" >> "$W/nm/calls"
case "\$2" in
  do_wifi_country) echo "\$3" > "$W/country" ;;
  get_wifi_country) cat "$W/country" 2>/dev/null || exit 1 ;;
esac
EOF
cat > "$W/rfkill" <<EOF
#!/bin/sh
echo "rfkill \$*" >> "$W/nm/calls"
[ "\$*" = "unblock wifi" ] && echo 0 > "$W/sys-rfkill/rfkill0/soft"
exit 0
EOF
chmod +x "$W/nmcli" "$W/raspi-config" "$W/rfkill"
printf 'wlan\n' > "$W/sys-rfkill/rfkill0/type"; printf '1\n' > "$W/sys-rfkill/rfkill0/soft"; printf '0\n' > "$W/sys-rfkill/rfkill0/hard"
echo disabled > "$W/nm/radio"
wroot() {
  OPENRING_TXT=$W/openring.txt OPENRING_KIOSK_CONF=$W/conf OPENRING_KIOSK_STATE=$W/home OPENRING_KIOSK_HELPER=$HELPER \
  OPENRING_CONFIG_TXT=$W/config.txt OPENRING_KIOSK_NMCLI=$W/nmcli FAKE_NM=$W/nm OPENRING_KIOSK_WIFI_OUT=$W/wifi-out \
  OPENRING_KIOSK_RASPI_CONFIG=$W/raspi-config OPENRING_KIOSK_RFKILL=$W/rfkill OPENRING_KIOSK_RFKILL_DIR=$W/sys-rfkill \
  OPENRING_KIOSK_WIFI_SCAN_GAP=${GAP:-10} OPENRING_KIOSK_WIFI_SCAN_TIME=5 OPENRING_KIOSK_COUNTRIES=$W/iso3166.tab \
  OPENRING_KIOSK_SYNCED_COMMAND="echo yes" \
    sh "$FILES/openring-kiosk-boot" "$@" > "$W/log" 2>&1
}
printf '#\n#code\tname\nGB\tBritain (UK)\nUS\tUnited States\nDE\tGermany\nNZ\tNew Zealand\n' > "$W/iso3166.tab"
out() { sed -n "s/^$1=//p" "$W/wifi-out"; }
calls() { cat "$W/nm/calls" 2>/dev/null; }
rescans() { if [ -e "$W/nm/calls" ]; then grep -c 'device wifi list --rescan yes' "$W/nm/calls"; else echo 0; fi; }
wtxt() { tr -d '\r' < "$W/openring.txt" | sed -n "s/^$1=//p"; }
printf 'wifi-scan 101\n' > "$W/home/root-request"
wroot --request
if [ "$(out id)" = 101 ] && [ "$(out state)" = no-country ] && ! calls | grep -q 'unblock\|radio wifi on\|rescan'; then
  pass "with no country known, root leaves the radio off as Raspberry Pi OS keeps it, and says no-country so the screen asks for it"
else
  fail "no country: $(cat "$W/wifi-out" 2>&1) $(calls | tr '\n' '/')"
fi
[ "$(stat -c %a "$W/wifi-out")" = 644 ] && [ ! -e "$W/home/root-request" ] && pass "root's answer can be read by the kiosk's user, and the request is taken" || fail "wifi-out mode $(stat -c %a "$W/wifi-out")"
rm -f "$W/wifi-out" "$W/nm/calls"
for bad in 'wifi-scan' 'wifi-scan 1; reboot' 'wifi-scan $(reboot)' 'wifiscan 3' 'wifi-scan 1 2' 'wifi-scan ../../etc' 'wifi-scan 12 GB'; do
  printf '%s\n' "$bad" > "$W/home/root-request"
  wroot --request
  [ ! -e "$W/wifi-out" ] && [ ! -e "$W/home/root-request" ] && ! calls | grep -q . && pass "root refuses \"$bad\", running nothing" || fail "root and \"$bad\": $(cat "$W/wifi-out" 2>&1) $(calls)"
done
printf '%s\n' "id=s200" "from=station" "wifi_country=gb" > "$W/home/settings-wanted"
wroot --apply-settings
order=$(calls | grep -n 'do_wifi_country GB\|rfkill unblock wifi\|nmcli radio wifi on\|nmcli device wifi rescan\|device wifi list --rescan yes' | cut -d: -f1 | tr '\n' ' ')
first_of() { calls | grep -n -m 1 "$1" | cut -d: -f1; }
if [ -n "$(first_of 'do_wifi_country GB')" ] && [ "$(first_of 'do_wifi_country GB')" -lt "$(first_of 'rfkill unblock wifi')" ] \
    && [ "$(first_of 'rfkill unblock wifi')" -lt "$(first_of 'nmcli radio wifi on')" ] && [ "$(first_of 'nmcli radio wifi on')" -lt "$(first_of 'nmcli device wifi rescan')" ] \
    && [ "$(first_of 'nmcli device wifi rescan')" -lt "$(first_of 'device wifi list --rescan yes')" ]; then
  pass "a country from the screen: root sets it, then unblocks the radio, then searches, in that order"
else
  fail "order ($order): $(calls | tr '\n' '/')"
fi
if [ "$(out id)" = s200 ] && [ "$(out state)" = "done" ] && [ "$(out country)" = GB ] && [ "$(wtxt wifi_country)" = GB ] && grep -q '^ok=yes' "$W/home/settings-result" \
    && [ "$(cat "$W/sys-rfkill/rfkill0/soft")" = 0 ] && [ "$(cat "$W/nm/radio")" = enabled ]; then
  pass "and answers with the change's number, so the screen knows the search is done, with the country in openring.txt"
else
  fail "country then search: $(cat "$W/wifi-out" 2>&1) $(cat "$W/home/settings-result") $(wtxt wifi_country)"
fi
before=$(rescans)
printf 'wifi-scan 102\n' > "$W/home/root-request"
wroot --request
[ "$(out id)" = 102 ] && [ "$(out state)" = recent ] && [ "$(rescans)" = "$before" ] && pass "asked again within 10 seconds, root answers at once with no new search" || fail "rate limit: $(cat "$W/wifi-out") rescans $(rescans) was $before"
sleep 1.1
printf 'wifi-scan 103\n' > "$W/home/root-request"
GAP=1 wroot --request
[ "$(out id)" = 103 ] && [ "$(out state)" = "done" ] && [ "$(rescans)" = $((before + 1)) ] && pass "and searches again once the gap is over" || fail "after the gap: $(cat "$W/wifi-out") rescans $(rescans)"
printf '%s\n' "id=s201" "from=station" "wifi_country=QQ" > "$W/home/settings-wanted"
wroot --apply-settings
grep -q '^ok=no' "$W/home/settings-result" && grep -q "not a country" "$W/home/settings-result" && [ "$(wtxt wifi_country)" = GB ] \
  && pass "two letters that are not a country are refused, and the country stays" || fail "QQ: $(cat "$W/home/settings-result")"
# A country Raspberry Pi Imager set, with none in openring.txt.
sed -i 's/^wifi_country=.*/wifi_country=/' "$W/openring.txt"
echo NZ > "$W/country"
echo 1 > "$W/sys-rfkill/rfkill0/soft"
printf 'wifi-scan 104\n' > "$W/home/root-request"
GAP=0 wroot --request
[ "$(out state)" = "done" ] && [ "$(out country)" = NZ ] && [ "$(wtxt wifi_country)" = NZ ] && grep -qx 'wifi_country=NZ' "$W/conf" && [ "$(cat "$W/sys-rfkill/rfkill0/soft")" = 0 ] \
  && pass "a country set by Imager counts, is written into openring.txt for the screen, and the blocked radio is turned on" || fail "Imager's country: $(cat "$W/wifi-out") $(wtxt wifi_country)"
sed -i 's/^wifi_country=.*/wifi_country=/' "$W/openring.txt"
echo US > "$W/country"
wroot
[ "$(wtxt wifi_country)" = US ] && grep -qx 'wifi_country=US' "$W/conf" && pass "at start-up, too, Imager's country is written into an empty wifi_country= line" || fail "start-up: $(wtxt wifi_country) $(cat "$W/log")"
echo 1 > "$W/sys-rfkill/rfkill0/hard"
rm -f "$W/nm/calls"
printf 'wifi-scan 105\n' > "$W/home/root-request"
GAP=0 wroot --request
[ "$(out state)" = hard ] && [ "$(rescans)" = 0 ] && pass "a radio blocked by a switch is reported as such, with no search" || fail "hard block: $(cat "$W/wifi-out")"
echo 0 > "$W/sys-rfkill/rfkill0/hard"
printf 'restart 106\n' > "$W/home/root-request"
OPENRING_KIOSK_REBOOT_COMMAND="touch $W/rebooted" OPENRING_KIOSK_SYSTEMCTL=/bin/false wroot --request
[ -e "$W/rebooted" ] && pass "a restart still works beside the new word" || fail "restart: $(cat "$W/log")"
# An open network from the list: no password, no security.
printf '%s\n' "id=s300" "from=station" "wifi_name=Open Lobby" "wifi_password=" > "$W/home/settings-wanted"
wroot --apply-settings
if grep -q '^ok=yes' "$W/home/settings-result" && [ "$(cat "$W/nm/active")" = openring-wifi ] && [ "$(cat "$W/nm/profiles/openring-wifi/ssid")" = "Open Lobby" ] \
    && calls | grep 'connection add' | grep -q 'Open Lobby' && ! calls | grep 'connection add' | grep 'Open Lobby' | grep -q 'wifi-sec' \
    && [ "$(wtxt wifi_name)" = "Open Lobby" ] && [ -z "$(wtxt wifi_password)" ]; then
  pass "an open network is joined with no security, and openring.txt keeps no password for it"
else
  fail "open network: $(cat "$W/home/settings-result") $(calls | grep 'connection add')"
fi
printf '%s\n' "id=s301" "from=station" "wifi_name=Open Lobby" > "$W/home/settings-wanted"
wroot --apply-settings
grep -q '^ok=no' "$W/home/settings-result" && pass "a Wi-Fi name with no password line at all is still refused" || fail "name alone: $(cat "$W/home/settings-result")"

echo "== The kiosk and its settings"
printf 'server=http://192.168.1.2:3400\ntouchscreen=auto\ntv=off\n' > "$T/conf-tv"
got=$(KIOSK_CONF=$T/conf-tv OPENRING_KIOSK_SCREENS_COMMAND="cat $T/xrandr" kiosk 'pick_tv DSI-1')
[ -z "$got" ] && pass "tv=off: no TV while there is a touchscreen" || fail "tv=off gave $got"
got=$(KIOSK_CONF=$T/conf-tv OPENRING_KIOSK_SCREENS_COMMAND="cat $T/xrandr" kiosk 'pick_tv ""')
[ "$got" = HDMI-A-1 ] && pass "tv=off: a station with no touchscreen still uses its TV" || fail "tv=off with no touchscreen gave $got"
got=$(KIOSK_CONF=$T/conf-tv kiosk 'echo "$TV_SETTING"; printf "tv=on\n" > "$OPENRING_KIOSK_CONF"; read_screen_settings; echo "$TV_SETTING"' | tr '\n' ' ')
[ "$got" = "off on " ] && pass "the kiosk reads its settings again when they change" || fail "read again: $got"

echo "== When the server stops answering: Station settings in a corner of the touchscreen"
printf '12345.67 99999.12\n' > "$T/uptime"
got=$(OPENRING_KIOSK_UPTIME_FILE=$T/uptime kiosk 'uptime_now')
[ "$got" = 12345 ] && pass "the station's running time is read in whole seconds" || fail "uptime_now gave $got"
printf 'not a number\n' > "$T/uptime-bad"
got=$(OPENRING_KIOSK_UPTIME_FILE=$T/uptime-bad kiosk 'uptime_now')
[ "$got" = 0 ] && pass "an unreadable running time counts as 0" || fail "uptime_now with nonsense gave $got"
# quiet ANSWERED QUIET_FROM: server_quiet_for with the station running 1000
# seconds and the helper's note ANSWERED ("none" for no note).
printf '1000.50 2000.00\n' > "$T/uptime"
quiet() {
  rm -f "$T/run/server-answered"
  [ "$1" = none ] || printf '%s\n' "$1" > "$T/run/server-answered"
  OPENRING_KIOSK_UPTIME_FILE=$T/uptime kiosk "QUIET_FROM=$2; server_quiet_for"
}
[ "$(quiet 990 0)" = 10 ] && pass "the server last answered 10 seconds ago" || fail "quiet 990: $(quiet 990 0)"
[ "$(quiet 990 995)" = 5 ] && pass "pages opened since then count from when they opened" || fail "quiet 990 from 995: $(quiet 990 995)"
[ "$(quiet none 400)" = 600 ] && pass "with no answer yet, it counts from when the pages opened" || fail "quiet none: $(quiet none 400)"
[ "$(quiet '12; reboot' 400)" = 600 ] && pass "a note that is not a number is ignored" || fail "quiet nonsense: $(quiet '12; reboot' 400)"
[ "$(quiet 5000 0)" = 0 ] && pass "a note from later than now (another start) counts as just now" || fail "quiet future: $(quiet 5000 0)"
rm -f "$T/run/server-answered"
# offline_wanted, with the windows and the server's silence made up: the
# windows open are those in OPEN, and the main window's title is TITLE
# (through a pretend xdotool, which shows_waiting asks).
mkdir -p "$T/bin"
printf '#!/bin/sh\n[ "$1" = getwindowname ] && printf "%%s\\n" "$TITLE"\n' > "$T/bin/xdotool"
chmod +x "$T/bin/xdotool"
# wanted QUIET OPEN [TITLE [SETTINGS...]]: "yes" or "no".
wanted() {
  local quiet_now=$1 open=$2 title=${3:-fake start page}
  if [ $# -ge 3 ]; then shift 3; else shift $#; fi
  PATH=$T/bin:$PATH TITLE=$title kiosk "alive() { case \" $open \" in *\" \$1 \"*) [ -n \"\$1\" ] ;; *) return 1 ;; esac; }
    server_quiet_for() { echo $quiet_now; }
    TOUCH_NOW=DSI-1; MAIN_WIN=11; STATION_WIN=12; SETTINGS_WIN=13; UPDATE_WIN=14; UPDATING=0; $*
    if offline_wanted; then echo yes; else echo no; fi"
}
[ "$(wanted 31 11)" = yes ] && pass "the server silent for 31 seconds while the touchscreen shows its page: the corner window is wanted" || fail "silent 31: $(wanted 31 11)"
[ "$(wanted 29 11)" = no ] && pass "not after only 29 seconds (a short Wi-Fi blip)" || fail "silent 29: $(wanted 29 11)"
[ "$(wanted 3 11)" = no ] && pass "not once the server answers again" || fail "silent 3: $(wanted 3 11)"
[ "$(wanted 31 11 'fake start page' 'TOUCH_NOW=')" = no ] && pass "not on a station with no touchscreen (only a TV)" || fail "no touchscreen: wanted"
[ "$(wanted 31 '11 12')" = no ] && pass "not while the station settings screen is open" || fail "station settings open: wanted"
[ "$(wanted 31 '11 13')" = no ] && pass "not while the server address page is open" || fail "server address page open: wanted"
[ "$(wanted 31 '11 14')" = no ] && pass "not while \"Updating this station\" shows" || fail "updating window: wanted"
[ "$(wanted 31 11 'fake start page' 'UPDATING=1')" = no ] && pass "not while an update is being installed" || fail "updating: wanted"
[ "$(wanted 31 '')" = no ] && pass "not without a main window" || fail "no main window: wanted"
[ "$(wanted 600 11 'OpenRing: looking for the server')" = no ] && pass "not while the touchscreen shows the waiting page, which has its own button" || fail "waiting page: wanted"
[ "$(wanted 31 11 'Ring 1: HEMA OpenRing')" = yes ] && pass "but over any page of the server's, or the browser's own error page" || fail "server page: not wanted"
expect_corner() {
  local got
  got=$(kiosk "offline_geometry $1")
  [ "$got" = "$2" ] && pass "on a $1 screen the corner window is $2" || fail "offline_geometry $1 gave $got, wanted $2"
}
expect_corner 800x480+0+0 280x56+520+0
expect_corner 480x800+0+0 200x56+280+0
expect_corner 1280x720+0+0 300x56+980+0
expect_corner 1280x800+0+0 300x56+980+0
expect_corner 720x1280+0+0 252x56+468+0
expect_corner 800x1280+0+0 280x56+520+0
expect_corner 1024x600+1920+0 300x56+2644+0
got=$(OPENRING_KIOSK_OFFLINE_PAGE=$FILES/offline.html kiosk 'make_page_links; readlink "$RUN/openring-offline.html"; waiting_url offline http://192.168.1.2:3400/start')
want=$(printf '%s\nfile://%s/openring-offline.html?station=%s/station.js' "$FILES/offline.html" "$T/run" "$T/run")
[ "$got" = "$want" ] && pass "the corner window opens offline.html under a name of its own, with only station.js" || fail "offline page: $got"
grep -qx 'offline.html /usr/local/share/openring-kiosk/offline.html 644' "$FILES/kiosk-layout" \
  && pass "offline.html is in the image and in ring station updates (kiosk-layout)" || fail "offline.html is not in kiosk-layout"

echo "== The version order (installer/version-order-cases.txt)"
# The block is the same, word for word, in the three scripts that cannot
# share a file; the app's compareVersions runs the same cases.
COMMON=/work/installer/pc/rootfs/usr/local/lib/openring/common.sh
block() { sed -n '/^# ---- The version order/,/^# ---- End of the version order/p' "$1"; }
block "$COMMON" > "$T/order-common"
block "$FILES/openring-kiosk" > "$T/order-kiosk"
block "$FILES/openring-kiosk-update" > "$T/order-kiosk-update"
[ -s "$T/order-common" ] && cmp -s "$T/order-common" "$T/order-kiosk" && cmp -s "$T/order-common" "$T/order-kiosk-update" \
  && pass "the version order block is the same in common.sh, openring-kiosk and openring-kiosk-update" \
  || fail "the version order blocks differ: $(diff "$T/order-common" "$T/order-kiosk"; diff "$T/order-common" "$T/order-kiosk-update")"
# order SCRIPT A B: <, = or > by the "newer" function a script uses.
order() {
  if sh -c "$1" order "$2" "$3"; then echo ">"
  elif sh -c "$1" order "$3" "$2"; then echo "<"
  else echo "="
  fi
}
# The function each script calls, as it calls it.
uses_common='. "'"$COMMON"'"; openring_newer "$1" "$2"'
uses_kiosk='OPENRING_KIOSK_SOURCE_ONLY=1 OPENRING_KIOSK_CONF='"$T"'/conf OPENRING_KIOSK_HOME='"$T"'/home OPENRING_KIOSK_RUN='"$T"'/run . "'"$FILES"'/openring-kiosk"; newer_version "$1" "$2"'
uses_update='. "'"$T"'/order-kiosk-update"; eval "$(sed -n "/^newer() {/p" "'"$FILES"'/openring-kiosk-update")"; newer "$1" "$2"'
cases=0
wrong=""
while read -r a want b; do
  case $a in ""|"#"*) continue ;; esac
  cases=$((cases + 1))
  for name in common kiosk update; do
    case $name in
      common) script=$uses_common ;;
      kiosk) script=$uses_kiosk ;;
      *) script=$uses_update ;;
    esac
    got=$(order "$script" "$a" "$b")
    [ "$got" = "$want" ] || wrong="$wrong [$name: $a $got $b, wanted $want]"
  done
done < /work/installer/version-order-cases.txt
[ "$cases" -gt 20 ] && [ -z "$wrong" ] && pass "all $cases cases hold in the server's and the station's scripts" || fail "the version order:$wrong"

# What a server or station from before the version order (0.3.0 and
# older, sort -V) does with a test version: it must take 0.4.0-test.N as
# newer than itself, so the first test version reaches it by USB stick.
old_newer() { [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | tail -n 1)" = "$1" ]; }
old_newer 0.4.0-test.1 0.3.0 && old_newer 0.4.0-test.12 0.3.0 && old_newer 0.4.0-test.100 0.3.0 && ! old_newer 0.3.0 0.4.0-test.12 \
  && pass "0.3.0's own order (sort -V) takes 0.4.0-test.N as newer than 0.3.0" || fail "0.3.0 would refuse a test version"
# Its USB search: the name filter, and the version taken from the name.
name=openring-server-update-0.4.0-test.12.tar.gz
version=${name#openring-server-update-}
version=${version%.tar.gz}
case $name in
  *[!A-Za-z0-9._+-]*) fail "0.3.0's USB search would skip $name" ;;
  openring-server-update-*.tar.gz) [ "$version" = 0.4.0-test.12 ] && pass "0.3.0's USB search lists $name as 0.4.0-test.12" || fail "0.3.0 reads $name as $version" ;;
esac

echo
echo "$failures failure(s)"
exit "$failures"
