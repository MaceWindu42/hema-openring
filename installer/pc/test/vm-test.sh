#!/bin/bash
# Tests the OpenRing server stick in virtual PCs. Runs inside the
# openring-qemu-test container (see run-vm-tests.sh).
#
#   vm-test.sh stick      run from the stick, with a blank drive beside it:
#                         OpenRing answers, setup works, the data survives a
#                         clean restart and a power cut, the drive stays blank
#   vm-test.sh install    the install choice, with no network: the drive
#                         then starts OpenRing on its own
#   vm-test.sh copy       the copy choice, using the stick from "stick": the
#                         drive starts with the stick's event data
#   vm-test.sh update     using the stick from "stick": sign in over SSH with
#                         the first-time password (and change it), then
#                         openring-update from a second USB stick and back
#   vm-test.sh nodisk     the install choice on a PC with no drive: a
#                         screenshot of the message, for a person to read
#   vm-test.sh bios       run from the stick on an old BIOS PC
#   vm-test.sh secureboot run from the stick with UEFI Secure Boot on
#
# Screenshots go to /work/installer/out/vm-*.png. The virtual disks live in
# /vm (a Docker volume) and are deleted by run-vm-tests.sh.
# The test steps are called by name ("test_$what"), and QEMU takes
# comma-separated options, so these two checks do not apply here. pass
# always succeeds, so "check && pass || fail" is safe.
# shellcheck disable=SC2317,SC2054,SC2015
set -u

version=$(sed -n 's/^  "version": "\([^"]*\)".*/\1/p' /work/package.json | head -n 1)
image=/work/installer/out/openring-server-$version.img.xz
out=/work/installer/out
port=18400
failures=0
qemu_pid=""

pass() { echo "PASS: $*"; }
fail() { echo "FAIL: $*"; failures=$((failures + 1)); }
note() { echo "-- $(date +%H:%M:%S) $*"; }

if [ -w /dev/kvm ]; then accel=kvm; cpu=host; else accel=tcg; cpu=max; fi
note "Using $accel"

fresh_stick() {
  note "Writing the image to a 16 GB virtual stick"
  xz -dc "$image" > /vm/stick.img
  truncate -s 16G /vm/stick.img
}

blank_drive() {
  rm -f "/vm/$1"
  truncate -s 32G "/vm/$1"
}

# start_vm NAME FIRMWARE NETWORK [extra qemu arguments]
#   FIRMWARE: uefi, uefi-keep (reuse this name's UEFI settings), secureboot, bios
#   NETWORK: none, or user (no internet, port 3400 forwarded to $port)
start_vm() {
  local name=$1 firmware=$2 network=$3
  shift 3
  local args=(-m 4096 -smp 4 -cpu "$cpu" -display none -vga std
    -monitor "unix:/vm/$name.sock,server,nowait" -device qemu-xhci,id=xhci)
  case $firmware in
    uefi|uefi-keep)
      [ "$firmware" = uefi ] && cp /usr/share/OVMF/OVMF_VARS_4M.fd "/vm/$name-vars.fd"
      args+=(-machine "q35,accel=$accel"
        -drive if=pflash,format=raw,readonly=on,file=/usr/share/OVMF/OVMF_CODE_4M.fd
        -drive "if=pflash,format=raw,file=/vm/$name-vars.fd") ;;
    secureboot)
      cp /usr/share/OVMF/OVMF_VARS_4M.ms.fd "/vm/$name-vars.fd"
      args+=(-machine "q35,smm=on,accel=$accel" -global driver=cfi.pflash01,property=secure,value=on
        -drive if=pflash,format=raw,unit=0,readonly=on,file=/usr/share/OVMF/OVMF_CODE_4M.secboot.fd
        -drive "if=pflash,format=raw,unit=1,file=/vm/$name-vars.fd") ;;
    bios) args+=(-machine "pc,accel=$accel") ;;
  esac
  case $network in
    none) args+=(-nic none) ;;
    user) args+=(-netdev "user,id=n0,restrict=on,hostfwd=tcp::$port-:3400,hostfwd=tcp::18422-:22" -device virtio-net-pci,netdev=n0,romfile=) ;;
  esac
  rm -f "/vm/$name.sock"
  qemu-system-x86_64 "${args[@]}" "$@" > "/vm/$name-qemu.log" 2>&1 &
  qemu_pid=$!
  note "Started $name (firmware $firmware, network $network)"
}

stick_args() { echo -drive if=none,id=stick,format=raw,file=/vm/stick.img -device usb-storage,bus=xhci.0,drive=stick,bootindex=1; }
drive_args() { echo -drive "if=none,id=$2,format=raw,file=/vm/$1" -device "virtio-blk-pci,drive=$2,bootindex=2"; }

monitor() { echo "$2" | socat - "UNIX-CONNECT:/vm/$1.sock" >/dev/null 2>&1; }

shot() {
  monitor "$1" "screendump /vm/shot.ppm"
  sleep 1
  convert /vm/shot.ppm "$out/vm-$2.png" 2>/dev/null && note "Screenshot: installer/out/vm-$2.png"
}

stop_vm() {
  monitor "$1" quit
  wait "$qemu_pid" 2>/dev/null
  qemu_pid=""
}

wait_exit() {
  # wait_exit SECONDS: true if QEMU ended by itself in time
  local limit=$1
  for _ in $(seq 1 "$limit"); do
    kill -0 "$qemu_pid" 2>/dev/null || { wait "$qemu_pid" 2>/dev/null; qemu_pid=""; return 0; }
    sleep 1
  done
  return 1
}

wait_http() {
  # wait_http SECONDS: true once OpenRing answers 200
  local limit=$1 start
  start=$(date +%s)
  while [ $(( $(date +%s) - start )) -lt "$limit" ]; do
    if [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "http://127.0.0.1:$port/api/device/me")" = 200 ]; then
      note "OpenRing answered after $(( $(date +%s) - start )) seconds"
      return 0
    fi
    sleep 5
  done
  return 1
}

# True when the server's SSH service answers with its greeting.
ssh_answers() {
  local greeting
  greeting=$(timeout 10 bash -c 'exec 3<>/dev/tcp/127.0.0.1/18422; head -c 7 <&3' 2>/dev/null)
  [ "$greeting" = "SSH-2.0" ]
}

device_info() { curl -s --max-time 10 "http://127.0.0.1:$port/api/device/me"; }

check_setup_page() {
  local code body
  code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/setup")
  body=$(curl -s "http://127.0.0.1:$port/setup")
  if [ "$code" = 200 ] && printf '%s' "$body" | grep -qi 'OpenRing'; then
    pass "the setup page loads (HTTP 200)"
  else
    fail "the setup page did not load (HTTP $code)"
  fi
}

# Presses keys on the stick's start menu once it is showing. The first
# entry is chosen by itself after 15 seconds, so this waits for the menu.
choose() {
  local name=$1; shift
  sleep "${MENU_DELAY:-12}"
  for key in "$@"; do monitor "$name" "sendkey $key"; sleep 0.5; done
  sleep 2
  shot "$name" "$name-menu"
}

drive_is_blank() {
  # A sparse file that nothing has written to uses no space at all.
  [ "$(du -k "/vm/$1" | cut -f1)" = 0 ]
}

test_stick() {
  fresh_stick
  blank_drive drive.img
  # shellcheck disable=SC2046
  start_vm stick uefi user $(stick_args) $(drive_args drive.img d0)
  if wait_http 1800; then pass "OpenRing answers from the stick, with no menu choice"; else fail "OpenRing did not answer from the stick"; shot stick stick-failed; stop_vm stick; return; fi
  check_setup_page
  ssh_answers && pass "SSH answers, for looking after the server" || fail "SSH does not answer"
  # The relay must answer from outside this container too, which is how
  # http://localhost:18401 on the computer running Docker reaches it.
  outside=$(hostname -i | cut -d' ' -f1)
  [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "http://$outside:18500/setup")" = 200 ] \
    && pass "the setup page answers from outside the test container" || fail "the forwarded port only answers inside the test container"
  # OPENRING_VM_HOLD=SECONDS keeps the virtual PC up here, to look at it
  # from a browser on this computer.
  sleep "${OPENRING_VM_HOLD:-15}"
  shot stick stick-console
  local code
  code=$(curl -s -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' \
    -d '{"eventName":"Stick Test Open","organiserName":"organiser","password":"vm-test-only-password","eventCode":"VMTEST1"}' \
    "http://127.0.0.1:$port/api/setup")
  [ "$code" = 200 ] && pass "setup works" || fail "setup answered $code"

  note "Restarting cleanly"
  monitor stick system_powerdown
  wait_exit 300 || { fail "the clean shutdown did not finish"; stop_vm stick; }
  # shellcheck disable=SC2046
  start_vm stick uefi-keep user $(stick_args) $(drive_args drive.img d0)
  if wait_http 900 && device_info | grep -q '"setUp":true' && device_info | grep -q 'Stick Test Open'; then
    pass "the event is still there after a restart"
  else
    fail "the event was lost after a restart: $(device_info)"
  fi

  note "Pulling the power"
  stop_vm stick
  # shellcheck disable=SC2046
  start_vm stick uefi-keep user $(stick_args) $(drive_args drive.img d0)
  if wait_http 900 && device_info | grep -q 'Stick Test Open'; then
    pass "the event is still there after a power cut"
  else
    fail "the event was lost after a power cut: $(device_info)"
  fi
  sleep 20
  shot stick stick-after-power-cut
  stop_vm stick
  if drive_is_blank drive.img; then pass "the computer's own drive was not touched"; else fail "something was written to the computer's own drive"; fi
  # Kept for the copy test.
  cp --sparse=always /vm/stick.img /vm/stick-with-event.img
}

install_to_drive() {
  # install_to_drive NAME KEYS...: choose a menu entry, install with no network
  local name=$1; shift
  blank_drive "$name.img"
  # shellcheck disable=SC2046
  start_vm "$name" uefi none -no-reboot $(stick_args) $(drive_args "$name.img" d0)
  choose "$name" "$@"
  sleep 60
  shot "$name" "$name-installing"
  if wait_exit 2700; then
    pass "the installer finished and restarted the computer"
  else
    shot "$name" "$name-stuck"
    fail "the installer did not finish in 45 minutes"
    stop_vm "$name"
    return 1
  fi
  if drive_is_blank "$name.img"; then fail "nothing was written to the drive"; return 1; fi
  note "Starting the computer from its drive, with the stick taken out"
  # shellcheck disable=SC2046
  start_vm "$name" uefi-keep user $(drive_args "$name.img" d0)
}

test_install() {
  fresh_stick
  install_to_drive install home down ret || return
  if wait_http 1800; then pass "the installed server answers by itself after the restart"; else fail "the installed server did not answer"; shot install install-failed; stop_vm install; return; fi
  check_setup_page
  ssh_answers && pass "SSH answers on the installed server" || fail "SSH does not answer on the installed server"
  device_info | grep -q '"setUp":false' && pass "the installed server starts empty" || fail "the installed server is not empty: $(device_info)"
  sleep 20
  shot install install-console
  stop_vm install
}

test_copy() {
  [ -s /vm/stick-with-event.img ] || { fail "run the stick test first"; return; }
  cp --sparse=always /vm/stick-with-event.img /vm/stick.img
  install_to_drive copy end ret || return
  if wait_http 1800 && device_info | grep -q 'Stick Test Open'; then
    pass "the drive starts with the stick's event data"
  else
    fail "the copied drive does not have the stick's event: $(device_info)"
  fi
  sleep 20
  shot copy copy-console
  stop_vm copy
}

# Signs in over SSH as the admin user: ssh_as PASSWORD COMMAND [PROMPT ANSWER]...
ssh_as() {
  local password=$1 command=$2
  shift 2
  python3 /work/installer/pc/test/ssh-drive.py 18422 openring "$command" "$@" "password" "$password"
}

# The byte where the stick's system partition starts (the third GPT entry).
system_offset() {
  python3 - "$1" <<'EOF'
import struct, sys
with open(sys.argv[1], "rb") as disk:
    disk.seek(1024 + 2 * 128 + 32)
    print(struct.unpack("<Q", disk.read(8))[0] * 512)
EOF
}

test_update() {
  [ -s /vm/stick-with-event.img ] || { fail "run the stick test first"; return; }
  local update first new=vm-test-New-pass-4821 out_log
  update=/work/installer/out/cache/openring-server-$version-update-test-amd64.tar.gz
  [ -s "$update" ] || { fail "no update file at $update (run-vm-tests.sh makes it)"; return; }
  cp --sparse=always /vm/stick-with-event.img /vm/stick.img
  # The first-time password, as the server's screen shows it.
  first=$(debugfs -R "cat /var/lib/openring/admin-password" "/vm/stick.img?offset=$(system_offset /vm/stick.img)" 2>/dev/null | tr -d '\r\n ')
  [ -n "$first" ] || { fail "could not read the first-time password from the stick"; return; }
  # A second USB stick holding the update file.
  rm -rf /vm/update-files /vm/update.img
  mkdir -p /vm/update-files
  cp "$update" /vm/update-files/
  mke2fs -q -t ext4 -L UPDATE -d /vm/update-files /vm/update.img 1G
  # shellcheck disable=SC2046
  start_vm update uefi user $(stick_args) -drive if=none,id=upd,format=raw,file=/vm/update.img -device usb-storage,bus=xhci.0,drive=upd
  wait_http 900 || { fail "OpenRing did not answer"; stop_vm update; return; }

  out_log=$(ssh_as "$first" true "Retype new password" "$new" "New password" "$new" "Current password" "$first")
  if printf '%s' "$out_log" | grep -qi "updated successfully"; then
    pass "the first-time password signs in and must be changed at once"
  else
    fail "the first-time password did not work as expected: $out_log"
  fi
  sleep 15
  shot update update-console-password-changed

  out_log=$(ssh_as "$new" "sudo openring-update")
  printf '%s\n' "$out_log" | tail -n 5
  printf '%s' "$out_log" | grep -q "Your event data was kept" && pass "openring-update loaded the update from a USB stick" || fail "openring-update did not finish"
  ssh_as "$new" "sudo docker inspect --format '{{.Config.Image}}' openring" | grep -q update-test \
    && pass "OpenRing now runs the updated image" || fail "OpenRing is not running the updated image"
  device_info | grep -q 'Stick Test Open' && pass "the event is still there after the update" || fail "the event was lost in the update"

  out_log=$(ssh_as "$new" "sudo openring-update --back")
  printf '%s' "$out_log" | grep -q "Your event data was kept" && pass "openring-update --back went back" || fail "openring-update --back did not finish"
  device_info | grep -q 'Stick Test Open' && pass "the event is still there after going back" || fail "the event was lost going back"
  stop_vm update
}

test_nodisk() {
  fresh_stick
  # shellcheck disable=SC2046
  start_vm nodisk uefi none $(stick_args)
  choose nodisk home down ret
  sleep 120
  shot nodisk nodisk-message
  stop_vm nodisk
  echo "LOOK: installer/out/vm-nodisk-message.png should say there is no drive to install on"
}

test_bios() {
  fresh_stick
  # shellcheck disable=SC2046
  start_vm bios bios user $(stick_args)
  if wait_http 1800; then pass "OpenRing runs from the stick on a BIOS computer"; else fail "no answer on a BIOS computer"; fi
  shot bios bios-console
  stop_vm bios
}

test_secureboot() {
  fresh_stick
  # shellcheck disable=SC2046
  start_vm secureboot secureboot user $(stick_args)
  if wait_http 1800; then pass "OpenRing runs from the stick with Secure Boot on"; else fail "no answer with Secure Boot on"; fi
  shot secureboot secureboot-console
  stop_vm secureboot
}

[ -s "$image" ] || { echo "No image at $image: build it first" >&2; exit 1; }
# QEMU's isolated network ("restrict=on", so the virtual PC has no
# internet) only accepts forwarded connections from inside this container.
# This relay passes port 18500, published by run-vm-tests.sh, on to it.
socat TCP-LISTEN:18500,fork,reuseaddr "TCP:127.0.0.1:$port" &
for what in "$@"; do
  echo "== $what"
  "test_$what"
done
echo
echo "$failures failure(s)"
exit "$failures"
