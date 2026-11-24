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
# Checks: the kiosk starts by itself and asks the server for /start and
# /board, cloud-init applied the name and user, and openring.txt's Wi-Fi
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
  /vm/boot/openring.txt
grep -E '^(server|wifi_|touchscreen)' /vm/boot/openring.txt
# For this test copy only: keep Chromium's own messages, to see what it
# did, and give the kiosk this logging browser instead of the plain one.
cat > /vm/root/usr/local/bin/chromium-test-logged <<'EOF'
#!/bin/sh
exec chromium --enable-logging=stderr "$@" >> /var/lib/openring-kiosk/chromium-test.log 2>&1
EOF
chmod 755 /vm/root/usr/local/bin/chromium-test-logged
sed -i '1i export OPENRING_KIOSK_BROWSER=/usr/local/bin/chromium-test-logged' /vm/root/var/lib/openring-kiosk/.profile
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

start=$(date +%s)
got_start=0
got_board=0
while [ $(( $(date +%s) - start )) -lt 4200 ]; do
  grep -qx /start /vm/requests.log 2>/dev/null && got_start=1
  grep -qx /board /vm/requests.log 2>/dev/null && got_board=1
  [ $got_start = 1 ] && [ $got_board = 1 ] && break
  kill -0 $qemu_pid 2>/dev/null || break
  sleep 15
done
note "Waited $(( ($(date +%s) - start) / 60 )) minutes"
[ $got_start = 1 ] && pass "the kiosk opened /start on the touchscreen" || fail "the kiosk never asked for /start"
[ $got_board = 1 ] && pass "the kiosk opened /board on the TV" || fail "the kiosk never asked for /board"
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
grep -q 'Screens: touchscreen=Virtual-1 tv=Virtual-2' /vm/root/var/lib/openring-kiosk/kiosk.log 2>/dev/null \
  && pass "the kiosk took Virtual-1 as the touchscreen and Virtual-2 as the TV" \
  || fail "the kiosk log does not show the two screens"
[ "$(cat /vm/root/etc/hostname)" = ring1 ] && pass "cloud-init set the name ring1" || fail "the name is $(cat /vm/root/etc/hostname)"
grep -q '^tester:' /vm/root/etc/passwd && pass "cloud-init made the user" || fail "cloud-init did not make the user"
grep -q '^wifi_password=(saved)' /vm/boot/openring.txt && pass "the Wi-Fi password was taken out of openring.txt" || fail "the Wi-Fi password is still in openring.txt"
[ -e /vm/root/etc/NetworkManager/system-connections/openring-wifi.nmconnection ] \
  && pass "the Wi-Fi from openring.txt was saved" || fail "the Wi-Fi from openring.txt was not saved"
grep -q qemu-test-only-wifi /vm/root/etc/NetworkManager/system-connections/openring-wifi.nmconnection 2>/dev/null \
  && pass "the saved Wi-Fi has its password" || fail "the saved Wi-Fi has no password"
detach
rm -f /vm/pi.img

echo
echo "Pages asked for: $(sort /vm/requests.log 2>/dev/null | uniq -c | tr '\n' ' ')"
echo "$failures failure(s)"
exit "$failures"
