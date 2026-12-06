#!/bin/bash
# Tests the parts of the ring station scripts that need no screen: the
# server address typed on the station (tidying it, saving it through the
# helper, writing it into openring.txt), the "different network" hint, the
# station's addresses for the waiting page, clearing the browser profile's
# in-use marks, and the secure address (trusting the server's certificate
# on first contact, a changed certificate, accepting it, falling back to
# the plain address) and the station's clock, with stand-in servers.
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
want=$(printf '[all]\ndisplay_auto_detect=0\ndtoverlay=vc4-kms-dsi-waveshare-panel-v2,10_1_inch_a')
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
want=$(printf '[all]\ndisplay_auto_detect=0\ndtoverlay=vc4-kms-dsi-ili9881-7inch')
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
want=$(printf '[all]\ndisplay_auto_detect=0\n[pi5]\ndtoverlay=vc4-kms-dsi-ili9881-7inch,dsi0\n[pi4]\ndtoverlay=vc4-kms-dsi-ili9881-7inch\n[all]')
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
want=$(printf '[all]\ndisplay_auto_detect=0\ndtoverlay=vc4-kms-dsi-7inch')
[ "$(block)" = "$want" ] && pass "screen=rpi-touch-7 writes the original 7 inch display's overlay" || fail "rpi-touch-7 block: $(block)"
restarted && pass "and a Pi 4 restarts once to load it" || fail "no restart for rpi-touch-7"
grep -qx 'screen=rpi-touch-7' "$T/screen/boot.conf" && pass "the kiosk's settings name rpi-touch-7" || fail "boot.conf: $(cat "$T/screen/boot.conf")"
setting_line screen_connector 0
screenboot pi5
want=$(printf '[all]\ndisplay_auto_detect=0\n[pi5]\ndtoverlay=vc4-kms-dsi-7inch,dsi0\n[pi4]\ndtoverlay=vc4-kms-dsi-7inch\n[all]')
[ "$(block)" = "$want" ] && pass "rpi-touch-7 on a Pi 5's connector 0 gets dsi0, and a Pi 4 its only connector" || fail "rpi-touch-7 connector 0 block: $(block)"
setting_line screen_connector 1

# auto: no line, the firmware looks by itself.
setting_line screen auto
screenboot pi5
[ "$(block)" = "$(printf '[all]\ndisplay_auto_detect=1')" ] && ! grep -q '^dtoverlay=vc4-kms-dsi' "$T/screen/config.txt" \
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
[ "$(block)" = "$(printf '[all]\ndisplay_auto_detect=0\ndtoverlay=vc4-kms-dsi-waveshare-panel-v2,10_1_inch_a')" ] \
  && [ "$(grep -c '^dtoverlay=vc4-kms-dsi-waveshare' "$T/screen/config.txt")" = 1 ] && ! grep -q 'ring station ----' "$T/screen/config.txt" \
  && pass "the first builds' lines are replaced by OpenRing's marked ones" || fail "old lines: $(cat "$T/screen/config.txt")"
! restarted && pass "with no restart, since the overlay is the same" || fail "it restarted for the same overlay"
{ cat "$T/config.base"
  printf '# ---- HEMA OpenRing ring station ----\n# A note.\ndtoverlay=vc4-kms-dsi-waveshare-panel-v2,10_1_inch_a,dsi0\n'
} > "$T/screen/config.txt"
screenboot pi5
block | grep -qx 'dtoverlay=vc4-kms-dsi-waveshare-panel-v2,10_1_inch_a,dsi0' && ! restarted \
  && pass "an old card set to connector 0 by hand keeps connector 0, with no restart" || fail "old connector 0: $(block)"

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

echo
echo "$failures failure(s)"
exit "$failures"
