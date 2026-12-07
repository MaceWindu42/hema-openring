#!/bin/bash
# Runs inside the openring-pi-qemu-test container (see run-qemu-test.sh).
#
# Takes a copy of the built ring station image, adds settings the way
# Raspberry Pi Imager does (cloud-init user-data: name ring1, a user) and
# an openring.txt pointing at a stand-in server, then starts the image's
# own system in QEMU's generic arm64 machine with two virtual screens. The
# first screen stands in for the touchscreen (touchscreen=Virtual-1 in
# openring.txt), because QEMU has no DSI touchscreen.
#
# openring.txt also names the Touch Display 2 (screen=rpi-touch-2-7)
# instead of the Waveshare the card is built for, so the station must
# rewrite config.txt and restart once by itself. QEMU cannot show a DSI
# panel, so only that part is checked, not the panel.
#
# Checks: the card's config.txt has the Waveshare's lines, the quiet
# start-up's files are in place (disable_splash=1, cmdline.txt's words,
# the OpenRing Plymouth theme set), the station
# rewrites them for the Touch Display 2 and restarts once (and only once),
# the kiosk starts by itself, picks the screens, shows the waiting page and
# then asks the server for /start (and /board if QEMU shows a second
# screen), cloud-init applied the name and user, and openring.txt's Wi-Fi
# was saved and its password removed from the file.
# pass always succeeds, so "check && pass || fail" is safe.
# shellcheck disable=SC2015
set -u

version=$(sed -n 's/^  "version": "\([^"]*\)".*/\1/p' /work/package.json | head -n 1)
image=/work/installer/out/openring-ring-station-$version.img.xz
out=/work/installer/out
failures=0
pass() { echo "PASS: $*"; }
fail() { echo "FAIL: $*"; failures=$((failures + 1)); }
note() { echo "-- $(date +%H:%M:%S) $*"; }

[ -s "$image" ] || { echo "No image at $image" >&2; exit 1; }

attach() {
  loop=$(losetup --find --show --partscan /vm/pi.img)
  for part in /sys/block/"$(basename "$loop")"/"$(basename "$loop")"p*; do
    name=$(basename "$part")
    rm -f "/dev/$name"; mknod "/dev/$name" b "$(cut -d: -f1 "$part/dev")" "$(cut -d: -f2 "$part/dev")"
  done
  mkdir -p /vm/root /vm/boot
  mount "${loop}p2" /vm/root
  mount "${loop}p1" /vm/boot
}

detach() {
  umount /vm/boot /vm/root
  losetup -d "$loop"
}

note "Copying the image"
xz -dc "$image" > /vm/pi.img
truncate -s +3G /vm/pi.img
echo ", +" | sfdisk --quiet -N 2 /vm/pi.img
loop=$(losetup --find --show --partscan /vm/pi.img)
part=/sys/block/$(basename "$loop")/$(basename "$loop")p2
rm -f "${loop}p2"; mknod "${loop}p2" b "$(cut -d: -f1 "$part/dev")" "$(cut -d: -f2 "$part/dev")"
e2fsck -fy "${loop}p2" >/dev/null
resize2fs "${loop}p2" >/dev/null
losetup -d "$loop"

attach
note "Adding Debian's arm64 drivers, for the virtual machine only"
tar --keep-directory-symlink -xf /k/modules.tar -C /vm/root

note "Adding settings the way Raspberry Pi Imager does"
hash=$(openssl passwd -6 'qemu-test-only-password')
cat > /vm/boot/user-data <<EOF
#cloud-config
hostname: ring1
manage_etc_hosts: true
users:
  - name: tester
    groups: users,adm,dialout,audio,netdev,video,plugdev,input,render,sudo
    shell: /bin/bash
    lock_passwd: false
    passwd: $hash
EOF
sed -i \
  -e 's|^server=.*|server=http://10.0.2.2:18432|' \
  -e 's|^wifi_name=.*|wifi_name=Test scoring Wi-Fi|' \
  -e 's|^wifi_password=.*|wifi_password=qemu-test-only-wifi|' \
  -e 's|^wifi_country=.*|wifi_country=GB|' \
  -e 's|^touchscreen=.*|touchscreen=Virtual-1|' \
  -e 's|^screen=.*|screen=rpi-touch-2-7|' \
  /vm/boot/openring.txt
grep -E '^(server|wifi_|touchscreen|screen)' /vm/boot/openring.txt
if grep -qx 'dtoverlay=vc4-kms-dsi-waveshare-panel-v2,10_1_inch_a' /vm/boot/config.txt \
  && grep -qx 'display_auto_detect=0' /vm/boot/config.txt \
  && grep -q '^# ---- HEMA OpenRing touchscreen: end' /vm/boot/config.txt; then
  pass "the card's config.txt has the Waveshare's lines between OpenRing's marks"
else
  fail "the card's config.txt does not have the Waveshare's lines: $(tail -n 12 /vm/boot/config.txt)"
fi
# The quiet start-up with the OpenRing logo. Only the files are checked:
# this test starts the system with its own kernel line, not cmdline.txt,
# and QEMU's screens show no Plymouth.
grep -qx 'disable_splash=1' /vm/boot/config.txt && pass "the card's config.txt turns off the rainbow square" || fail "no disable_splash=1 in config.txt"
cmdline_words=" $(head -n 1 /vm/boot/cmdline.txt) "
missing_words=""
for word in quiet splash plymouth.ignore-serial-consoles logo.nologo vt.global_cursor_default=0 loglevel=3 consoleblank=0 root=; do
  case $cmdline_words in *" $word"*) ;; *) missing_words="$missing_words $word" ;; esac
done
[ -z "$missing_words" ] && [ "$(grep -c '' /vm/boot/cmdline.txt)" = 1 ] \
  && pass "the card's cmdline.txt is one line with the quiet start-up words" || fail "cmdline.txt lacks$missing_words: $(cat /vm/boot/cmdline.txt)"
[ -s /vm/root/usr/share/plymouth/themes/openring/openring-logo.png ] && grep -q '^Theme=openring' /vm/root/etc/plymouth/plymouthd.conf 2>/dev/null \
  && [ -s /vm/root/etc/systemd/system/plymouth-quit.service.d/openring.conf ] \
  && pass "Plymouth's theme is OpenRing's, and it keeps the logo up until the kiosk starts" || fail "the Plymouth theme is not set up"
# For this test copy only: keep Chromium's own messages, to see what it
# did, and give the kiosk this browser instead of the plain one. Under full
# emulation Chromium's helper processes start too slowly to connect within
# its 15-second limit, and the virtual graphics card has no 3D, so here it
# runs as one process (which needs the sandbox off) without the graphics
# card. A real Pi needs none of this.
cat > /vm/root/usr/local/bin/chromium-test-logged <<'EOF'
#!/bin/sh
exec chromium --enable-logging=stderr --disable-gpu --single-process --no-zygote --no-sandbox "$@" >> /var/lib/openring-kiosk/chromium-test.log 2>&1
EOF
chmod 755 /vm/root/usr/local/bin/chromium-test-logged
sed -i '1i export OPENRING_KIOSK_BROWSER=/usr/local/bin/chromium-test-logged' /vm/root/var/lib/openring-kiosk/.profile
# OPENRING_QEMU_KIOSK=tree: this copy runs the working tree's kiosk script
# instead of the image's, to try a change to it with the image's own
# Chromium without building the image again.
if [ "${OPENRING_QEMU_KIOSK:-image}" = tree ]; then
  install -m 755 /work/installer/pi/stage-openring/00-kiosk/files/openring-kiosk /vm/root/usr/local/bin/openring-kiosk
  note "Using the working tree's openring-kiosk"
fi
detach

rm -f /vm/requests.log
python3 /work/installer/pi/test/fake-server.py 18432 /vm/requests.log &
server_pid=$!

note "Starting the virtual machine (everything is emulated: this is slow)"
qemu-system-aarch64 -M virt -cpu max -smp 4 -m 3072 \
  -kernel /k/vmlinuz -initrd /k/initrd.img \
  -append "root=/dev/vda2 rootfstype=ext4 rw console=tty1 console=ttyAMA0 consoleblank=0 systemd.default_device_timeout_sec=900" \
  -drive file=/vm/pi.img,if=virtio,format=raw \
  -device virtio-gpu-pci,id=gpu,max_outputs=2 \
  -netdev user,id=n0 -device virtio-net-pci,netdev=n0,romfile= \
  -device qemu-xhci -device usb-kbd \
  -serial file:/vm/serial.log -display none \
  -monitor unix:/vm/mon.sock,server,nowait > /vm/qemu.log 2>&1 &
qemu_pid=$!
monitor() { echo "$1" | socat - UNIX-CONNECT:/vm/mon.sock >/dev/null 2>&1; }
shot() {
  monitor "screendump /vm/shot.ppm gpu $1"
  sleep 2
  convert /vm/shot.ppm "$out/pi-qemu-$2.png" 2>/dev/null && note "Screenshot: installer/out/pi-qemu-$2.png"
}

# QEMU only shows its second virtual screen as plugged in when a display
# window is open, which a test in a container has none of. So this test
# usually sees the touchscreen alone; the two-screen case is covered by the
# placement test. /board is still checked when a second screen does show.
start=$(date +%s)
got_start=0
while [ $(( $(date +%s) - start )) -lt 4200 ]; do
  grep -qx /start /vm/requests.log 2>/dev/null && { got_start=1; break; }
  kill -0 $qemu_pid 2>/dev/null || break
  sleep 15
done
note "Waited $(( ($(date +%s) - start) / 60 )) minutes"
[ $got_start = 1 ] && pass "the kiosk opened /start on the touchscreen" || fail "the kiosk never asked for /start"
grep -qx /favicon.ico /vm/requests.log 2>/dev/null && pass "the waiting page looked for the server first" || fail "the waiting page never looked for the server"
sleep 60
shot 0 touchscreen
shot 1 tv

note "Shutting down"
monitor system_powerdown
for _ in $(seq 1 180); do kill -0 $qemu_pid 2>/dev/null || break; sleep 2; done
kill -0 $qemu_pid 2>/dev/null && { monitor quit; sleep 3; }
kill "$server_pid" 2>/dev/null

attach
cp /vm/root/var/lib/openring-kiosk/kiosk.log "$out/pi-qemu-kiosk.log" 2>/dev/null
cp /vm/root/var/lib/openring-kiosk/chromium-test.log "$out/pi-qemu-chromium.log" 2>/dev/null
cp /vm/root/var/lib/openring-kiosk/.local/share/xorg/Xorg.0.log "$out/pi-qemu-xorg.log" 2>/dev/null
cp /vm/serial.log "$out/pi-qemu-serial.log"
kiosk_log=/vm/root/var/lib/openring-kiosk/kiosk.log
if grep -q 'Screens: touchscreen=Virtual-1 tv=Virtual-2' "$kiosk_log" 2>/dev/null; then
  pass "the kiosk took Virtual-1 as the touchscreen and Virtual-2 as the TV"
  grep -qx /board /vm/requests.log && pass "the kiosk opened /board on the TV" || fail "the kiosk never asked for /board"
elif grep -q 'Screens: touchscreen=Virtual-1 tv=none' "$kiosk_log" 2>/dev/null; then
  pass "the kiosk took Virtual-1 as the touchscreen (QEMU showed no second screen)"
  grep -qx /board /vm/requests.log && fail "a scoreboard opened with no TV" || pass "no scoreboard window without a TV"
else
  fail "the kiosk log does not show the screens it found"
fi
grep -q "Opened http://10.0.2.2:18432/start for Virtual-1 (window [0-9]" "$kiosk_log" 2>/dev/null \
  && pass "the kiosk log shows /start opened on the touchscreen" || fail "the kiosk log does not show /start opened"
grep -q "does not name its windows by page" "$kiosk_log" 2>/dev/null \
  && fail "the image's Chromium does not name its windows by page, so the kiosk fell back to taking any new window" \
  || pass "the kiosk did not need to fall back to taking any new window"
[ "$(cat /vm/root/etc/hostname)" = ring1 ] && pass "cloud-init set the name ring1" || fail "the name is $(cat /vm/root/etc/hostname)"
grep -q '^tester:' /vm/root/etc/passwd && pass "cloud-init made the user" || fail "cloud-init did not make the user"
grep -q '^wifi_password=(saved)' /vm/boot/openring.txt && pass "the Wi-Fi password was taken out of openring.txt" || fail "the Wi-Fi password is still in openring.txt"
[ -e /vm/root/etc/NetworkManager/system-connections/openring-wifi.nmconnection ] \
  && pass "the Wi-Fi from openring.txt was saved" || fail "the Wi-Fi from openring.txt was not saved"
grep -q qemu-test-only-wifi /vm/root/etc/NetworkManager/system-connections/openring-wifi.nmconnection 2>/dev/null \
  && pass "the saved Wi-Fi has its password" || fail "the saved Wi-Fi has no password"
if grep -qx 'dtoverlay=vc4-kms-dsi-ili9881-7inch' /vm/boot/config.txt && ! grep -q 'waveshare' /vm/boot/config.txt; then
  pass "screen=rpi-touch-2-7 put the Touch Display 2's overlay in config.txt in place of the Waveshare's"
else
  fail "config.txt was not rewritten for the Touch Display 2: $(tail -n 12 /vm/boot/config.txt)"
fi
# The mark of a restart is removed again by the start after it, once
# config.txt is as wanted; it only stays when the restart did not take.
[ ! -e /vm/root/var/lib/openring-kiosk/screen-restarted ] \
  && pass "after the restart the station found config.txt as wanted" \
  || fail "the restart did not take: $(cat /vm/root/var/lib/openring-kiosk/screen-restarted)"
boots=$(grep -c 'Linux version' /vm/serial.log)
[ "$boots" = 2 ] && pass "it started twice: once to write config.txt, once with it" || fail "the system started $boots time(s), not 2"
detach
rm -f /vm/pi.img

echo
echo "Pages asked for: $(sort /vm/requests.log 2>/dev/null | uniq -c | tr '\n' ' ')"
echo "$failures failure(s)"
exit "$failures"
