#!/bin/bash
# Tests the OpenRing server stick in virtual PCs. Runs inside the
# openring-qemu-test container (see run-vm-tests.sh).
#
#   vm-test.sh stick      run from the stick, with a blank drive beside it:
#                         OpenRing answers quickly on the first start (the
#                         app is already in Docker), setup works, the data
#                         survives a clean restart and a power cut, the
#                         drive stays blank. The secure address (https)
#                         answers for openring.local and the number with a
#                         certificate from the stick's own authority, which
#                         /certificate offers, and the authority is the
#                         same after the restart and the power cut
#   vm-test.sh install    the install choice, with no network, from the
#                         stick used in "stick" when there is one: the drive
#                         then starts OpenRing on its own, empty, with no
#                         app file to load, and a new certificate authority
#                         of its own for the secure address
#   vm-test.sh copy       the copy choice, using the stick from "stick": the
#                         drive starts with the stick's event data, and the
#                         stick's certificate authority
#   vm-test.sh update     using the stick from "stick": sign in over SSH with
#                         the first-time password (a wrong one first, then
#                         changing it), check the first start loaded
#                         nothing, a reset code for the organiser
#                         password on the screen (asked for by the sign-in
#                         page, used once, in no log) and from
#                         sudo openring-reset-password, then
#                         openring-update from a second USB
#                         stick and back (the secure address keeps its
#                         certificate authority), and what the screen says while
#                         setting up, starting, running and failing, and
#                         with a damaged app image that keeps stopping
#   vm-test.sh bundle     using the stick from "stick", with a second USB stick
#                         of update files signed with the local test key
#                         (run-vm-tests.sh and make-test-bundles.sh make
#                         them): the desk's Updates tab (sign-in, the
#                         server's version, Check for updates with no
#                         internet, looking on the USB stick, refusing
#                         anything but its actions), the ring station update
#                         route (manifest, signature, files, also over
#                         https, the station's version on the desk), the
#                         screen's "Update available", a tampered and a
#                         damaged file refused, a signed file installed
#                         (data copied first, event and certificate
#                         authority kept, the new ring station update
#                         offered), a signed update that does not start
#                         undone by itself, --back, and installing from the
#                         USB stick and going back from the desk
#   vm-test.sh interrupted  a stick whose Docker lost the app, with the app's
#                         file to load: the power is pulled twice while it
#                         loads, and the third start must run OpenRing
#   vm-test.sh nodisk     the install choice on a PC with no drive: a
#                         screenshot of the message, for a person to read
#   vm-test.sh bios       run from the stick on an old BIOS PC
#   vm-test.sh secureboot run from the stick with UEFI Secure Boot on
#   vm-test.sh slow       run from a stick slowed to a cheap USB 2 stick's
#                         small-write speed, with three ring stations, an
#                         overview and the desk asking at once (slow-load.py),
#                         first at the pages' usual pace and then following
#                         the server's suggested pace: 99% of requests within
#                         1 second and none over 3 seconds. Also times the
#                         data file's commits with synchronous FULL and
#                         NORMAL. Results in installer/out/vm-slow-results.txt
#
# Screenshots go to /work/installer/out/vm-*.png. The virtual disks live in
# /vm (a Docker volume) and are deleted by run-vm-tests.sh.
# The test steps are called by name ("test_$what"), and QEMU takes
# comma-separated options, so these two checks do not apply here. pass
# always succeeds, so "check && pass || fail" is safe.
# shellcheck disable=SC2317,SC2054,SC2015
set -u
# "... | expect" counts its failures: the last part of a pipeline runs in
# this shell, not in a subshell.
shopt -s lastpipe

version=$(sed -n 's/^  "version": "\([^"]*\)".*/\1/p' /work/package.json | head -n 1)
# The version the update and bundle tests update to: the next patch,
# marked update-test (0.4.0 to 0.4.1-update-test), which the version order
# puts after this one, as a real update would be.
update_version=$(printf '%s\n' "${version%%-*}" | awk -F. '{ printf "%d.%d.%d-update-test", $1, $2, $3 + 1 }')
# OPENRING_VM_IMAGE tries another image, for example an older build kept
# to compare the slow stick test before and after a change.
image=${OPENRING_VM_IMAGE:-/work/installer/out/openring-server-$version.img.xz}
out=/work/installer/out
port=18400
# The virtual PC's port 443, the secure address (https), and its port 80,
# which sends a browser on to the plain address.
https_port=18443
http_port=18480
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
    user) args+=(-netdev "user,id=n0,restrict=on,hostfwd=tcp::$port-:3400,hostfwd=tcp::$https_port-:443,hostfwd=tcp::$http_port-:80,hostfwd=tcp::18422-:22" -device virtio-net-pci,netdev=n0,romfile=) ;;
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

waited=0
wait_http() {
  # wait_http SECONDS: true once OpenRing answers 200; sets waited
  local limit=$1 start
  start=$(date +%s)
  while [ $(( $(date +%s) - start )) -lt "$limit" ]; do
    if [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "http://127.0.0.1:$port/api/device/me")" = 200 ]; then
      waited=$(( $(date +%s) - start ))
      note "OpenRing answered after $waited seconds"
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

# The secure address's root certificate, as the server offers it to devices
# at /certificate: fetch_ca FILE
fetch_ca() { curl -fs --max-time 10 -o "$1" "http://127.0.0.1:$port/certificate/openring-ca.pem"; }
ca_fingerprint() { openssl x509 -in "$1" -noout -fingerprint -sha256 2>/dev/null | sed 's/^[^=]*=//'; }

# True when the secure address answers by its number with a certificate
# from the authority in FILE: https_by_number FILE. Curl sends no name for
# a number, so Caddy has to make the certificate for the address it was
# reached at. QEMU's network gives the virtual PC 10.0.2.15.
https_by_number() {
  curl -fs -o /dev/null --max-time 10 --cacert "$1" --connect-to "10.0.2.15:$https_port:127.0.0.1:$https_port" \
    "https://10.0.2.15:$https_port/api/device/me"
}
https_by_name() {
  curl -fs -o /dev/null --max-time 10 --cacert "$1" --resolve "openring.local:$https_port:127.0.0.1" \
    "https://openring.local:$https_port/api/device/me"
}

# check_https WHAT: the secure address works as it should, and its
# authority's fingerprint goes in /vm/ca-WHAT.txt for comparing later.
# Caddy starts after OpenRing, so this waits up to two minutes for it.
check_https() {
  local what=$1 ca=/vm/ca-$1.pem fingerprint page
  rm -f "$ca" "/vm/ca-$what.txt"
  for _ in $(seq 1 24); do
    fetch_ca "$ca" && https_by_number "$ca" && break
    sleep 5
  done
  if ! [ -s "$ca" ]; then fail "$what: /certificate/openring-ca.pem offers no certificate"; return 1; fi
  fingerprint=$(ca_fingerprint "$ca")
  [ -n "$fingerprint" ] && pass "$what: /certificate offers the root certificate ($fingerprint)" \
    || { fail "$what: /certificate/openring-ca.pem is not a certificate"; return 1; }
  echo "$fingerprint" > "/vm/ca-$what.txt"
  https_by_number "$ca" && pass "$what: https://10.0.2.15 answers with a certificate for the number, from the server's own authority" \
    || fail "$what: https by the number did not answer with a certificate from the server's authority"
  https_by_name "$ca" && pass "$what: https://openring.local answers with a certificate for the name, from the server's own authority" \
    || fail "$what: https by the name did not answer with a certificate from the server's authority"
  [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "http://127.0.0.1:$port/start")" = 200 ] \
    && pass "$what: the plain address on port 3400 still works" || fail "$what: the plain address stopped working"
  # A browser given the number or the name with no port goes to port 80.
  local by_number by_name
  by_number=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' --max-time 10 -H "Host: 10.0.2.15" "http://127.0.0.1:$http_port/start")
  by_name=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' --max-time 10 -H "Host: openring.local" "http://127.0.0.1:$http_port/start")
  [ "$by_number" = "302 http://10.0.2.15:3400/start" ] && [ "$by_name" = "302 http://openring.local:3400/start" ] \
    && pass "$what: port 80 sends the number and the name on to the plain address" \
    || fail "$what: port 80 answered \"$by_number\" and \"$by_name\""
  page=$(curl -s --max-time 10 "http://127.0.0.1:$port/certificate")
  printf '%s' "$page" | grep -qF "$(printf '%s' "$fingerprint" | cut -d: -f1-8)" \
    && printf '%s' "$page" | grep -q "openring-ca.crt" \
    && pass "$what: the /certificate page shows the fingerprint and offers the download" \
    || fail "$what: the /certificate page does not show the fingerprint"
  [ "$(curl -s -o /dev/null -w '%{content_type}' --max-time 10 "http://127.0.0.1:$port/certificate/openring-ca.crt")" = "application/x-x509-ca-cert" ] \
    && pass "$what: the certificate downloads as a certificate authority file" || fail "$what: openring-ca.crt has the wrong type"
}

# same_ca WHAT EARLIER: the secure address works, and its authority is
# still the one seen as EARLIER.
same_ca() {
  local before
  before=$(cat "/vm/ca-$2.txt" 2>/dev/null)
  check_https "$1" || return
  [ -n "$before" ] && [ "$(cat "/vm/ca-$1.txt")" = "$before" ] \
    && pass "$1: the secure address keeps the same certificate authority" \
    || fail "$1: the certificate authority changed (it was $before, it is $(cat "/vm/ca-$1.txt"))"
}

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
  (sleep 40 && shot stick stick-first-start) &
  if wait_http 1800; then pass "OpenRing answers from the stick, with no menu choice"; else fail "OpenRing did not answer from the stick"; shot stick stick-failed; stop_vm stick; return; fi
  # The app is already in the stick's Docker, so the first start only grows
  # the stick and makes the password. This counts from switching on, with
  # the start menu's 15 seconds.
  if [ "$accel" = kvm ]; then
    [ "$waited" -le 150 ] && pass "the first start took $waited seconds (no more than 150)" \
      || fail "the first start took $waited seconds (more than 150)"
  fi
  check_setup_page
  check_https stick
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
  same_ca stick-restart stick

  note "Pulling the power"
  stop_vm stick
  # shellcheck disable=SC2046
  start_vm stick uefi-keep user $(stick_args) $(drive_args drive.img d0)
  if wait_http 900 && device_info | grep -q 'Stick Test Open'; then
    pass "the event is still there after a power cut"
  else
    fail "the event was lost after a power cut: $(device_info)"
  fi
  same_ca stick-power-cut stick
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

# How many app files there are in /opt/openring/images on a disk image.
image_files() {
  debugfs -c -R "ls -l /opt/openring/images" "$1?offset=$(system_offset "$1")" 2>/dev/null | grep -c 'tar' || true
}

test_install() {
  # From a stick that has already run OpenRing, when there is one, so the
  # stick's own container and event must not come along.
  if [ -s /vm/stick-with-event.img ]; then
    note "Using the stick from the stick test"
    cp --sparse=always /vm/stick-with-event.img /vm/stick.img
  else
    fresh_stick
  fi
  [ "$(image_files /vm/stick.img)" = 0 ] && pass "the stick holds no app file to load" || fail "the stick still holds an app file"
  install_to_drive install home down ret || return
  if wait_http 1800; then pass "the installed server answers by itself after the restart"; else fail "the installed server did not answer"; shot install install-failed; stop_vm install; return; fi
  check_setup_page
  ssh_answers && pass "SSH answers on the installed server" || fail "SSH does not answer on the installed server"
  device_info | grep -q '"setUp":false' && pass "the installed server starts empty" || fail "the installed server is not empty: $(device_info)"
  if check_https install && [ -s /vm/ca-stick.txt ]; then
    [ "$(cat /vm/ca-install.txt)" != "$(cat /vm/ca-stick.txt)" ] \
      && pass "the fresh install made a certificate authority of its own" \
      || fail "the fresh install kept the stick's certificate authority"
  fi
  sleep 20
  shot install install-console
  stop_vm install
  # So it ran the app from Docker's data folder, copied from the stick.
  [ "$(image_files /vm/install.img)" = 0 ] && pass "the drive runs OpenRing from Docker's copied data folder, with no app file" \
    || fail "the drive has an app file in /opt/openring/images"
}

test_copy() {
  [ -s /vm/stick-with-event.img ] || { fail "run the stick test first"; return; }
  cp --sparse=always /vm/stick-with-event.img /vm/stick.img
  install_to_drive copy end ret || return
  if wait_http 1800 && device_info | grep -q 'Stick Test Open'; then
    pass "the drive starts OpenRing with the stick's event data"
  else
    fail "the copied drive does not have the stick's event: $(device_info)"
  fi
  same_ca copy stick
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

# What vm-screen-check.sh printed for one state: section NAME < output
section() {
  tr -d '\r' | awk -v name="== $1" '$0 == name { on = 1; next } $0 == "== end" { on = 0 } on'
}

# Runs vm-screen-check.sh from the update stick, as root: screen_check STATE
screen_check() {
  ssh_as "$new" "sudo mkdir -p /mnt/openring-test && sudo mount -o ro LABEL=UPDATE /mnt/openring-test && sudo sh /mnt/openring-test/vm-screen-check.sh $1; sudo umount /mnt/openring-test"
}

# expect TEXT WHAT < screen: pass when the screen has the text
expect() {
  if grep -qF -- "$1"; then pass "$2"; else fail "$2: the screen does not say \"$1\""; fi
}

# expect_address WHEN < screen: the address with numbers and port, and the
# name, at the top of the screen whatever the state. QEMU's network gives
# the virtual PC 10.0.2.15.
expect_address() {
  expect "Server address: http://10.0.2.15:3400   (also http://openring.local:3400)" "the screen shows the server's address $1"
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

# The code on the server's screen shown in it, or nothing.
screen_reset_code() {
  ssh_as "$new" "cat /etc/issue" | tr -d '\r' | sed -n 's/.*Organiser password reset code: \([A-Z0-9]\{4\}-[A-Z0-9]\{4\}\).*/\1/p' | head -n 1
}

# A forgotten organiser password, in the update test (signed in as the
# admin user with $new): the sign-in page asks the server's own screen for a
# reset code, which resets the stick test's organiser once, is in no log,
# and leaves the screen once used; sudo openring-reset-password makes one in
# the terminal.
reset_check() {
  local asked reset_code="" status logs
  asked=$(curl -s --max-time 10 -H 'Content-Type: application/json' -d '{}' "http://127.0.0.1:$port/api/auth/reset/screen")
  if printf '%s' "$asked" | grep -q '"until":null'; then
    pass "the sign-in page asks the server's screen for a reset code"
  else
    fail "asking the screen for a reset code answered: $asked"
  fi
  for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do
    sleep 5
    reset_code=$(screen_reset_code)
    [ -n "$reset_code" ] && break
  done
  if [ -z "$reset_code" ]; then
    fail "the server's screen showed no reset code within a minute"
  else
    pass "the server's screen shows a reset code"
    shot update update-console-reset-code
    logs=$(ssh_as "$new" "sudo journalctl -b --no-pager -o cat; sudo docker logs openring 2>&1")
    if printf '%s' "$logs" | grep -qF "$reset_code"; then fail "the reset code is in a log"; else pass "the reset code is in no log (the journal and the app's own)"; fi
    status=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 -H 'Content-Type: application/json' \
      -d "{\"code\":\"$reset_code\",\"name\":\"organiser\",\"password\":\"vm-test-reset-password\"}" "http://127.0.0.1:$port/api/auth/reset")
    [ "$status" = 200 ] && pass "the code resets the organiser's password" || fail "the reset answered $status"
    status=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 -H 'Content-Type: application/json' \
      -d "{\"code\":\"$reset_code\",\"name\":\"organiser\",\"password\":\"vm-test-other-password\"}" "http://127.0.0.1:$port/api/auth/reset")
    [ "$status" = 400 ] && pass "the code works only once" || fail "the code used a second time answered $status"
    status=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 -H 'Content-Type: application/json' \
      -d '{"name":"organiser","password":"vm-test-reset-password"}' "http://127.0.0.1:$port/api/auth/sign-in")
    [ "$status" = 200 ] && pass "the organiser signs in with the new password" || fail "signing in with the new password answered $status"
    sleep 15
    if [ -n "$(screen_reset_code)" ]; then fail "the screen still shows the used code"; else pass "the screen stops showing the code once it is used"; fi
  fi
  logs=$(ssh_as "$new" "sudo openring-reset-password")
  if printf '%s' "$logs" | grep -q "Organiser password reset code: [A-Z0-9]\{4\}-[A-Z0-9]\{4\}"; then
    pass "sudo openring-reset-password makes a code in the terminal"
  else
    fail "sudo openring-reset-password did not make a code: $logs"
  fi
}

test_update() {
  [ -s /vm/stick-with-event.img ] || { fail "run the stick test first"; return; }
  # A password a club might choose.
  local update first new=Longsword2026 out_log screen
  update=/work/installer/out/cache/openring-server-$update_version-amd64.tar.gz
  [ -s "$update" ] || { fail "no update file at $update (run-vm-tests.sh makes it)"; return; }
  cp --sparse=always /vm/stick-with-event.img /vm/stick.img
  # The first-time password, as the server's screen shows it.
  first=$(debugfs -c -R "cat /var/lib/openring/admin-password" "/vm/stick.img?offset=$(system_offset /vm/stick.img)" 2>/dev/null | tr -d '\r\n ')
  [ -n "$first" ] || { fail "could not read the first-time password from the stick"; return; }
  # A second USB stick holding the update file.
  rm -rf /vm/update-files /vm/update.img
  mkdir -p /vm/update-files
  cp "$update" /vm/update-files/
  cp /work/installer/pc/test/vm-screen-check.sh /vm/update-files/
  mke2fs -q -t ext4 -L UPDATE -d /vm/update-files /vm/update.img 1G
  # shellcheck disable=SC2046
  start_vm update uefi user $(stick_args) -drive if=none,id=upd,format=raw,file=/vm/update.img -device usb-storage,bus=xhci.0,drive=upd
  wait_http 900 || { fail "OpenRing did not answer"; stop_vm update; return; }

  # What the screen says about signing in, before the password is changed.
  screen=$(debugfs -c -R "cat /etc/issue" "/vm/stick.img?offset=$(system_offset /vm/stick.img)" 2>/dev/null | tr '\n' ' ' | tr -s ' ')
  printf '%s' "$screen" | expect "first asked for the first-time password again, then for a new password twice." "the screen explains the password change"
  printf '%s' "$screen" | expect "Choose at least 8 characters" "the screen gives the password length"

  # The mistake from the first real test: the new password typed where the
  # first-time one is asked for again.
  out_log=$(ssh_as "$first" true "Retype new password" "$new" "New password" "$new" "Current password" "$new")
  printf '%s' "$out_log" | expect "first type the current one" "the sign-in explains the steps before asking"
  printf '%s' "$out_log" | tr '\r\n' '  ' | tr -s ' ' | expect "what was typed there was not the current password" "a wrong first-time password at \"Current password\" is explained"

  out_log=$(ssh_as "$first" true "Retype new password" "$new" "New password" "$new" "Current password" "$first")
  if printf '%s' "$out_log" | grep -qi "updated successfully"; then
    pass "the first-time password signs in and must be changed at once, to $new"
  else
    fail "the first-time password did not work as expected: $out_log"
  fi
  sleep 15
  shot update update-console-password-changed

  # The stick's first start (in the stick test) loaded nothing into Docker.
  out_log=$(ssh_as "$new" "sudo journalctl -u openring-setup.service -o cat --no-pager")
  if ! printf '%s' "$out_log" | grep -q "Making room for event data"; then
    fail "the journal does not reach back to the first start: $out_log"
  elif printf '%s' "$out_log" | grep -q "Loading"; then
    fail "the first start loaded the app into Docker: $(printf '%s' "$out_log" | grep Loading)"
  else
    pass "the first start loaded nothing into Docker (no \"Loading\" in openring-setup's journal)"
  fi
  screen=$(screen_check running)
  printf '%s' "$screen" | section running | expect "OpenRing is running." "the screen says OpenRing is running"
  printf '%s' "$screen" | section running | expect_address "while running"
  printf '%s' "$screen" | section running | expect "Secure address: https://10.0.2.15   (also https://openring.local)" "the screen shows the secure address"
  printf '%s' "$screen" | section running | expect "To trust it on a device, open http://10.0.2.15:3400/certificate" "the screen says where devices get the certificate"
  printf '%s' "$screen" | section running | expect "Certificate fingerprint begins: $(cut -d: -f1-8 /vm/ca-stick.txt 2>/dev/null)" "the screen shows the start of the certificate's fingerprint"
  reset_check
  screen=$(screen_check storage)
  if printf '%s' "$screen" | section storage | grep -q '^overlay2 ' && ! printf '%s' "$screen" | section storage | grep -q 'containerd'; then
    pass "the stick's Docker uses overlay2, as set in /etc/docker/daemon.json"
  else
    fail "the stick's Docker does not use the overlay2 storage: $(printf '%s' "$screen" | section storage)"
  fi
  if printf '%s' "$screen" | section running | grep -q "First-time password"; then
    fail "the screen still shows the first-time password"
  else
    pass "the screen stopped showing the first-time password"
  fi

  out_log=$(ssh_as "$new" "sudo openring-update")
  printf '%s\n' "$out_log" | tail -n 5
  printf '%s' "$out_log" | grep -q "Your event data was kept" && pass "openring-update loaded the update from a USB stick" || fail "openring-update did not finish"
  ssh_as "$new" "sudo docker inspect --format '{{.Config.Image}}' openring" | grep -q update-test \
    && pass "OpenRing now runs the updated image" || fail "OpenRing is not running the updated image"
  device_info | grep -q 'Stick Test Open' && pass "the event is still there after the update" || fail "the event was lost in the update"
  same_ca update stick

  screen=$(screen_check starting)
  printf '%s' "$screen" | section starting | expect "OpenRing is starting." "the screen says OpenRing is starting while its container starts"
  printf '%s' "$screen" | section starting | expect_address "while starting"
  if printf '%s' "$screen" | section starting | grep -q "Restart"; then fail "the screen suggests a restart while starting"; fi

  screen=$(screen_check stopping)
  printf '%s' "$screen" | section check | expect "refused" "the image check refuses an app image with no node user"
  printf '%s' "$screen" | section stopping | expect "OpenRing keeps stopping." "the screen says when OpenRing keeps stopping"
  printf '%s' "$screen" | section stopping | expect "Restart the computer once" "and to restart once"
  printf '%s' "$screen" | section stopping | expect_address "while it keeps stopping"
  printf '%s' "$screen" | section logs | expect "this copy of the OpenRing app is damaged" "the app's log says plainly that the image is damaged"
  wait_http 300 || fail "OpenRing did not come back after the damaged image"

  note "Taking the app image out of Docker, as on a stick whose Docker lost it"
  screen=$(screen_check setup)
  printf '%s\n' "$screen" | section setup
  printf '%s' "$screen" | section setup | expect "Setting up for the first time. This can take up to 20 minutes on a slow USB stick." "the screen says it is setting up, and how long it can take"
  printf '%s' "$screen" | section setup | expect "Do not switch off." "the screen says not to switch off while setting up"
  printf '%s' "$screen" | section setup | expect_address "while setting up"
  printf '%s' "$screen" | section setup | expect "Now: Loading the OpenRing app into Docker" "the screen says what setup is doing"
  printf '%s' "$screen" | section setup | expect "since the computer started." "the screen says how long it has been"
  if printf '%s' "$screen" | section setup | grep -q "Restart"; then fail "the screen suggests a restart while setting up"; fi
  printf '%s' "$screen" | section "setup journal" | expect "Loading the OpenRing app into Docker" "openring-setup loads a missing app image from /opt/openring/images"
  if wait_http 600 && device_info | grep -q 'Stick Test Open'; then
    pass "OpenRing answers again after loading the image, with the event"
  else
    fail "OpenRing did not come back after loading the image"
  fi

  out_log=$(ssh_as "$new" "sudo openring-update --back")
  printf '%s' "$out_log" | grep -q "Your event data was kept" && pass "openring-update --back went back" || fail "openring-update --back did not finish"
  device_info | grep -q 'Stick Test Open' && pass "the event is still there after going back" || fail "the event was lost going back"

  screen=$(screen_check failed)
  printf '%s\n' "$screen" | section failed
  printf '%s' "$screen" | section failed | expect "Something went wrong while starting OpenRing." "the screen says when setup has failed"
  printf '%s' "$screen" | section failed | expect "Restart the computer once" "the screen then says to restart once"
  printf '%s' "$screen" | section failed | expect_address "after a failure"
  printf '%s' "$screen" | section failed | expect "write the USB stick again or try another stick," "and what to do if it happens again"
  printf '%s' "$screen" | section failed | grep -q "Something went wrong" || printf '%s\n' "$screen" | section "failed details"
  screen=$(screen_check diskerror)
  printf '%s' "$screen" | section diskerror | expect "The USB stick has a problem: write it again or use another stick." "the screen reports disk errors on the stick"
  screen=$(screen_check readonly)
  printf '%s' "$screen" | section readonly | expect "The USB stick has a problem: write it again or use another stick." "the screen reports a read-only stick, written straight to the screen"
  sleep 3
  shot update update-console-read-only
  stop_vm update
}

# ---- The bundle test: signed update files, the desk's Updates tab, and
# ring stations' updates --------------------------------------------------

# The desk's API, signed in as the organiser with a cookie.
desk() { curl -s --max-time 20 -b /vm/desk-cookies -c /vm/desk-cookies "$@"; }
desk_updates() { desk "http://127.0.0.1:$port/api/desk/updates"; }
# A value from JSON on stdin: json_get updates.server.version
json_get() {
  python3 -c '
import json, sys
try:
    value = json.load(sys.stdin)
    for key in sys.argv[1].split("."):
        value = value[int(key)] if isinstance(value, list) else value.get(key)
except Exception:
    value = None
if isinstance(value, bool):
    print("true" if value else "false")
elif isinstance(value, (dict, list)):
    print(json.dumps(value))
elif value is not None:
    print(value)
' "$1"
}

# desk_ask ACTION [FILE] [TRIES]: asks the server's updater from the desk,
# then waits (5 seconds a try, 120 tries) for that request to be done or to
# have failed, and prints which, or "refused" or "timeout".
desk_ask() {
  local body id json state
  body="{\"action\":\"$1\"${2:+,\"file\":$2}}"
  id=$(desk -H 'Content-Type: application/json' -d "$body" "http://127.0.0.1:$port/api/desk/updates" | json_get id)
  [ -n "$id" ] || { echo refused; return; }
  for _ in $(seq 1 "${3:-120}"); do
    sleep 5
    json=$(desk_updates) || continue
    [ "$(printf '%s' "$json" | json_get updates.status.id)" = "$id" ] || continue
    state=$(printf '%s' "$json" | json_get updates.status.state)
    case $state in done|failed) echo "$state"; return ;; esac
  done
  echo timeout
}

# The id of a file the last look on the USB stick found, by its name.
usb_id() {
  desk_updates | python3 -c '
import json, sys
for item in json.load(sys.stdin)["updates"]["usb"]["files"]:
    if item["name"] == sys.argv[1]:
        print(item["id"])
' "$1"
}

test_bundle() {
  [ -s /vm/stick-with-event.img ] || { fail "run the stick test first"; return; }
  local dir=/work/installer/out/test-bundles new=Longsword2026 first out_log json state id manifest
  local good=$update_version
  local file=/mnt/updates/openring-server-update
  [ -s "$dir/SHA256SUMS" ] || { fail "no test update files (run-vm-tests.sh makes them)"; return; }
  cp --sparse=always /vm/stick-with-event.img /vm/stick.img
  first=$(debugfs -c -R "cat /var/lib/openring/admin-password" "/vm/stick.img?offset=$(system_offset /vm/stick.img)" 2>/dev/null | tr -d '\r\n ')
  [ -n "$first" ] || { fail "could not read the first-time password from the stick"; return; }
  # A second USB stick with the update files and the release's SHA256SUMS.
  rm -rf /vm/bundle-files /vm/bundles.img
  mkdir -p /vm/bundle-files
  cp "$dir"/openring-server-update-*.tar.gz "$dir/SHA256SUMS" /vm/bundle-files/
  mke2fs -q -t ext4 -L UPDATE -d /vm/bundle-files /vm/bundles.img 2G
  # shellcheck disable=SC2046
  start_vm bundle uefi user $(stick_args) -drive if=none,id=upd,format=raw,file=/vm/bundles.img -device usb-storage,bus=xhci.0,drive=upd
  wait_http 900 || { fail "OpenRing did not answer"; stop_vm bundle; return; }
  ssh_as "$first" true "Retype new password" "$new" "New password" "$new" "Current password" "$first" >/dev/null
  # as_root COMMAND: runs it as root with the update stick at /mnt/updates.
  as_root() {
    ssh_as "$new" "sudo mkdir -p /mnt/updates && sudo mount -o ro LABEL=UPDATE /mnt/updates; $1; echo \"exit=\$?\"; sudo umount /mnt/updates" | tr -d '\r'
  }

  note "The status screen service, with no board plugged in"
  out_log=$(as_root "systemctl is-active openring-status-screen.service; test -e /dev/openring-status && echo board-found; test -s /run/udev/rules.d/70-openring-status-screen.rules && echo rule-there; test -s /usr/local/lib/openring/openring-status-screen.bin && echo program-there; sudo openring-status-screen --line")
  printf '%s\n' "$out_log" | grep -qx active \
    && pass "bundle: the status screen service runs with no board" || fail "bundle: the status screen service is not running: $out_log"
  printf '%s\n' "$out_log" | grep -qx board-found \
    && fail "bundle: a status screen was found where there is none: $out_log" || pass "bundle: no status screen is found where there is none"
  printf '%s\n' "$out_log" | grep -qx rule-there \
    && pass "bundle: the status screen's udev rule is in place" || fail "bundle: no udev rule for the status screen: $out_log"
  printf '%s\n' "$out_log" | grep -qx program-there \
    && pass "bundle: the stick carries the status screen's program" || fail "bundle: the stick has no status screen program: $out_log"
  printf '%s\n' "$out_log" | grep -q "\"state\":\"ready\",\"reason\":\"OpenRing is running\",\"addr\":\[\"10.0.2.15\"\].*\"version\":\"$version\"" \
    && pass "bundle: the status screen's message says ready, with the address and version" || fail "bundle: the status screen's message: $out_log"

  note "The desk's Updates tab"
  rm -f /vm/desk-cookies
  [ "$(desk -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' -d '{"name":"organiser","password":"vm-test-only-password"}' "http://127.0.0.1:$port/api/auth/sign-in")" = 200 ] \
    && pass "bundle: the organiser signs in" || fail "bundle: the organiser could not sign in"
  [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/api/desk/updates")" = 401 ] \
    && pass "bundle: the Updates tab needs the organiser sign-in" || fail "bundle: the Updates tab answered without signing in"
  json=$(desk_updates)
  [ "$(printf '%s' "$json" | json_get updates.available)" = true ] && [ "$(printf '%s' "$json" | json_get updates.server.version)" = "$version" ] \
    && pass "bundle: the desk sees the server's updater and its version ($version)" || fail "bundle: the desk does not see the updater: $json"
  [ "$(printf '%s' "$json" | json_get updates.stationBundle.version)" = "$version" ] \
    && pass "bundle: the new stick offers the ring station update of its own version" || fail "bundle: the stick offers no ring station update: $json"

  note "The ring station update route"
  rm -rf /vm/station && mkdir -p /vm/station
  curl -s -D /vm/station/headers -o /vm/station/manifest "http://127.0.0.1:$port/station-update/manifest?station=ring-test&version=0.0.1"
  curl -s -o /vm/station/manifest.sig "http://127.0.0.1:$port/station-update/manifest.sig"
  curl -s -o /vm/station/kiosk.tar.gz "http://127.0.0.1:$port/station-update/kiosk.tar.gz"
  grep -qx "version $version" /vm/station/manifest && grep -qx "kind ring-station" /vm/station/manifest \
    && pass "bundle: /station-update/manifest serves the ring station manifest" || fail "bundle: the manifest: $(cat /vm/station/manifest)"
  grep -qi '^x-openring-busy: no' /vm/station/headers && pass "bundle: and says no match is running on the asking station" || fail "bundle: no busy answer: $(cat /vm/station/headers)"
  # A local build signs with this computer's test key and trusts it beside
  # the release key, so the signature must check with one of the trusted keys.
  signed_by=
  for pub in /work/installer/out/signing/trusted/*.pub; do
    if openssl pkeyutl -verify -pubin -inkey "$pub" -rawin -in /vm/station/manifest -sigfile /vm/station/manifest.sig >/dev/null 2>&1; then
      signed_by=$(basename "$pub")
      break
    fi
  done
  [ -n "$signed_by" ] && pass "bundle: its signature checks with a trusted key ($signed_by)" || fail "bundle: the manifest's signature does not check with any trusted key"
  [ "$(sha256sum /vm/station/kiosk.tar.gz | cut -d' ' -f1)" = "$(awk '$1 == "part" && $3 == "kiosk.tar.gz" { print $2 }' /vm/station/manifest)" ] \
    && pass "bundle: kiosk.tar.gz matches the manifest" || fail "bundle: kiosk.tar.gz does not match"
  [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 --cacert /vm/ca-stick.pem --resolve "openring.local:$https_port:127.0.0.1" "https://openring.local:$https_port/station-update/manifest")" = 200 ] \
    && pass "bundle: the station update is also served on the secure address" || fail "bundle: not on the secure address"
  desk_updates | json_get updates.stations | grep -q '"name": "ring-test", "address": "[^"]*", "version": "0.0.1"' \
    && pass "bundle: the desk lists the station and the version it reported" || fail "bundle: the station is not listed: $(desk_updates | json_get updates.stations)"

  note "Asking from the desk: look for a newer version (there is no internet) and look on the USB stick"
  state=$(desk_ask check)
  json=$(desk_updates)
  [ "$state" = "done" ] && [ "$(printf '%s' "$json" | json_get updates.check.online)" = false ] \
    && printf '%s' "$json" | json_get updates.check.message | grep -q "no internet" \
    && pass "bundle: Check for updates with no internet says so, and nothing fails" || fail "bundle: check with no internet: $state $(printf '%s' "$json" | json_get updates.check)"
  # Counted on the server: what ssh prints also holds its password prompt.
  ssh_as "$new" "echo requests=\$(ls -A /opt/openring/requests | wc -l)" | tr -d '\r' | grep -qx "requests=0" \
    && pass "bundle: the server took the request file away" || fail "bundle: the request file was left behind"
  state=$(desk_ask usb-list)
  json=$(desk_updates)
  [ "$state" = "done" ] && [ "$(printf '%s' "$json" | json_get updates.usb.files | grep -o '"name"' | wc -l)" = 4 ] \
    && pass "bundle: Look on the USB stick finds the four update files" || fail "bundle: the USB stick: $state $(printf '%s' "$json" | json_get updates.usb)"
  [ "$(desk -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' -d '{"action":"usb-install","file":"1; reboot"}' "http://127.0.0.1:$port/api/desk/updates")" = 400 ] \
    && pass "bundle: the desk refuses anything but a file number" || fail "bundle: the desk took a file that is not a number"
  [ "$(desk -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' -d '{"action":"shell"}' "http://127.0.0.1:$port/api/desk/updates")" = 400 ] \
    && pass "bundle: the desk refuses an unknown action" || fail "bundle: the desk took an unknown action"

  out_log=$(ssh_as "$new" "sudo openring-update --check; echo exit=\$?" | tr -d '\r')
  printf '%s' "$out_log" | grep -q "There is no internet just now" && printf '%s' "$out_log" | grep -q "exit=0" \
    && pass "bundle: openring-update --check with no internet says so and does not fail" || fail "bundle: --check offline: $out_log"
  out_log=$(ssh_as "$new" "echo latest=9.9.9 | sudo tee /var/lib/openring/update-check/result >/dev/null; sudo /usr/local/sbin/openring-console; sed 1d /etc/issue; sudo rm -f /var/lib/openring/update-check/result; sudo /usr/local/sbin/openring-console" | tr -d '\r')
  printf '%s' "$out_log" | expect "Update available: OpenRing 9.9.9." "bundle: the server's screen says when a newer version was found"

  note "Refused update files"
  out_log=$(as_root "sudo openring-update $file-$version-tampered.tar.gz")
  printf '%s' "$out_log" | grep -q "not signed with the OpenRing release key" && printf '%s' "$out_log" | grep -q "exit=1" \
    && pass "bundle: a tampered update file is refused" || fail "bundle: the tampered file: $out_log"
  out_log=$(as_root "sudo openring-update $file-$version-damaged.tar.gz")
  printf '%s' "$out_log" | grep -q "is damaged" && printf '%s' "$out_log" | grep -q "exit=1" \
    && pass "bundle: an update file with a damaged part is refused" || fail "bundle: the damaged file: $out_log"
  ssh_as "$new" "cat /opt/openring/VERSION" | tr -d '\r' | grep -qx "$version" && device_info | grep -q 'Stick Test Open' \
    && pass "bundle: after the refusals nothing changed" || fail "bundle: something changed after a refusal"

  note "Installing a signed update file"
  out_log=$(as_root "sudo openring-update $file-$good.tar.gz")
  printf '%s\n' "$out_log" | tail -n 4
  printf '%s' "$out_log" | grep -q "OpenRing is now version $good" && printf '%s' "$out_log" | grep -q "exit=0" \
    && pass "bundle: a signed update file installs (version $good)" || fail "bundle: the update did not install: $out_log"
  out_log=$(ssh_as "$new" "cat /opt/openring/VERSION; sudo docker inspect --format '{{.Config.Image}}' openring; sudo cat /var/lib/openring/versions/previous/VERSION; sudo ls /opt/openring/backups" | tr -d '\r')
  printf '%s' "$out_log" | grep -qx "$good" && printf '%s' "$out_log" | grep -qx "openring-server:$good" \
    && pass "bundle: the server now runs the new app and says the new version" || fail "bundle: after the update: $out_log"
  printf '%s' "$out_log" | grep -qx "$version" && pass "bundle: the version before is kept for going back" || fail "bundle: nothing kept for going back"
  printf '%s' "$out_log" | grep -q "^before-update-to-$good-" && pass "bundle: a copy of the data file was made first, in /opt/openring/backups" || fail "bundle: no copy of the data file"
  device_info | grep -q 'Stick Test Open' && pass "bundle: the event is still there after the update" || fail "bundle: the event was lost in the update"
  same_ca bundle-update stick
  manifest=$(curl -s "http://127.0.0.1:$port/station-update/manifest")
  printf '%s' "$manifest" | grep -qx "version $good" && pass "bundle: the server now offers ring stations the update's own station version" \
    || fail "bundle: the ring station update was not kept: $manifest"

  note "A signed update that does not start: the server goes back by itself"
  out_log=$(as_root "sudo env OPENRING_UPDATE_WAIT=60 openring-update $file-${update_version}2.tar.gz")
  printf '%s\n' "$out_log" | tail -n 4
  printf '%s' "$out_log" | grep -q "did not work, so OpenRing went back to $good" && printf '%s' "$out_log" | grep -q "exit=1" \
    && pass "bundle: an update that does not answer is undone by itself, and says so" || fail "bundle: no automatic rollback: $out_log"
  out_log=$(ssh_as "$new" "cat /opt/openring/VERSION; grep -c '3400:3400' /opt/openring/compose.yaml" | tr -d '\r')
  printf '%s' "$out_log" | grep -qx "$good" && printf '%s' "$out_log" | grep -qx 1 \
    && pass "bundle: the version and the server's own files are the ones from before" || fail "bundle: after the rollback: $out_log"
  if wait_http 120 && device_info | grep -q 'Stick Test Open'; then pass "bundle: OpenRing answers again with the event"; else fail "bundle: OpenRing did not come back after the rollback"; fi
  same_ca bundle-rollback stick

  note "Going back with openring-update --back"
  out_log=$(ssh_as "$new" "sudo openring-update --back; echo exit=\$?" | tr -d '\r')
  printf '%s' "$out_log" | grep -q "OpenRing is back on version $version" && printf '%s' "$out_log" | grep -q "exit=0" \
    && pass "bundle: --back goes back to the previous version" || fail "bundle: --back: $out_log"
  out_log=$(ssh_as "$new" "cat /opt/openring/VERSION; sudo docker inspect --format '{{.Config.Image}}' openring" | tr -d '\r')
  printf '%s' "$out_log" | grep -qx "$version" && printf '%s' "$out_log" | grep -qx "openring-server:$version" \
    && pass "bundle: the app and the version are the earlier ones again" || fail "bundle: after --back: $out_log"
  device_info | grep -q 'Stick Test Open' && pass "bundle: the event is still there after going back" || fail "bundle: the event was lost going back"
  same_ca bundle-back stick

  note "Installing from the USB stick and going back, from the desk"
  desk_ask usb-list >/dev/null
  id=$(usb_id "openring-server-update-$good.tar.gz")
  state=$(desk_ask usb-install "$id" 180)
  json=$(desk_updates)
  [ "$state" = "done" ] && [ "$(printf '%s' "$json" | json_get updates.server.version)" = "$good" ] \
    && pass "bundle: Install from the USB stick on the desk installs the update" || fail "bundle: the desk's USB install: $state $(printf '%s' "$json" | json_get updates.status)"
  printf '%s' "$json" | json_get updates.status.log | grep -q "matches the SHA256SUMS beside it" \
    && pass "bundle: the file was checked against the SHA256SUMS beside it" || fail "bundle: SHA256SUMS was not checked"
  device_info | grep -q 'Stick Test Open' && pass "bundle: the event is still there" || fail "bundle: the event was lost"
  state=$(desk_ask back)
  json=$(desk_updates)
  [ "$state" = "done" ] && [ "$(printf '%s' "$json" | json_get updates.server.version)" = "$version" ] \
    && pass "bundle: Go back to the previous version on the desk goes back" || fail "bundle: the desk's back: $state $(printf '%s' "$json" | json_get updates.status)"
  device_info | grep -q 'Stick Test Open' && pass "bundle: the event is still there at the end" || fail "bundle: the event was lost at the end"
  sleep 10
  shot bundle bundle-console
  stop_vm bundle
}

test_interrupted() {
  local base=/work/installer/out/cache/openring-server-$version-amd64.tar.gz
  local first new=Longsword2026 out_log step n caught files
  [ -s "$base" ] || { fail "no app file at $base (sh installer/build.sh pc makes it)"; return; }
  fresh_stick
  rm -rf /vm/files /vm/files.img
  mkdir -p /vm/files
  cp "$base" /work/installer/pc/test/vm-screen-check.sh /vm/files/
  mke2fs -q -t ext4 -L UPDATE -d /vm/files /vm/files.img 1G
  files="-drive if=none,id=upd,format=raw,file=/vm/files.img -device usb-storage,bus=xhci.0,drive=upd"
  # shellcheck disable=SC2046,SC2086
  start_vm interrupted uefi user $(stick_args) $files
  wait_http 900 || { fail "OpenRing did not answer"; stop_vm interrupted; return; }
  note "Switching off cleanly, to read the first-time password"
  monitor interrupted system_powerdown
  wait_exit 300 || stop_vm interrupted
  first=$(debugfs -c -R "cat /var/lib/openring/admin-password" "/vm/stick.img?offset=$(system_offset /vm/stick.img)" 2>/dev/null | tr -d '\r\n ')
  # shellcheck disable=SC2046,SC2086
  start_vm interrupted uefi-keep user $(stick_args) $files
  wait_http 900 || { fail "OpenRing did not answer"; stop_vm interrupted; return; }
  ssh_as "$first" true "Retype new password" "$new" "New password" "$new" "Current password" "$first" >/dev/null
  note "Taking the app out of Docker, putting its file in /opt/openring/images, and switching off"
  ssh_as "$new" "sudo mkdir -p /mnt/openring-test && sudo mount -o ro LABEL=UPDATE /mnt/openring-test && sudo sh /mnt/openring-test/vm-screen-check.sh wipe" >/dev/null
  wait_exit 300 || { fail "it did not switch itself off"; stop_vm interrupted; }

  for n in 1 2; do
    # shellcheck disable=SC2046,SC2086
    start_vm interrupted uefi-keep user $(stick_args) $files
    caught=""
    for _ in $(seq 1 300); do
      if ssh_answers; then
        step=$(ssh_as "$new" "cat /run/openring/setup-step 2>/dev/null; echo" 2>/dev/null | tr -d '\r')
        case $step in
          *Loading*) caught=loading; break ;;
          *"Checking the OpenRing app"*) caught=checking; break ;;
        esac
      fi
      if [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "http://127.0.0.1:$port/api/device/me")" = 200 ]; then
        caught=answered
        break
      fi
      sleep 1
    done
    case $caught in
      loading|checking)
        sleep $((n * 3))
        note "Pulling the power while openring-setup is $caught ($n of 2)"
        stop_vm interrupted
        [ "$caught" = loading ] && pass "the load into Docker was cut short by a power cut ($n of 2)" \
          || note "this start was checking an image the last load had finished; cut short anyway" ;;
      answered)
        note "OpenRing answered before a load could be cut short ($n of 2)"
        stop_vm interrupted ;;
      *)
        fail "openring-setup was never seen loading ($n of 2)"
        shot interrupted interrupted-not-loading
        stop_vm interrupted
        return ;;
    esac
  done

  # shellcheck disable=SC2046,SC2086
  start_vm interrupted uefi-keep user $(stick_args) $files
  if wait_http 1800; then
    pass "OpenRing runs after the power was pulled twice during its load"
  else
    fail "OpenRing did not answer after the power cuts"
    shot interrupted interrupted-failed
  fi
  out_log=$(ssh_as "$new" "sudo journalctl -u openring-docker-repair.service -u openring-setup.service -b -o cat --no-pager | tail -n 12; sudo docker exec openring id node")
  printf '%s\n' "$out_log" | grep -v -i password | tail -n 13
  printf '%s' "$out_log" | grep -q "uid=" && pass "the app in Docker is complete (it has its node user)" \
    || fail "the app in Docker is not complete"
  sleep 10
  shot interrupted interrupted-console

  # The other thing a power cut did in testing: a damaged Docker record
  # that stops dockerd every time. Docker must repair itself. The repair
  # runs at most once each time the computer starts, and the power cuts
  # above may already have needed it, so this starts from a clean restart.
  note "Restarting cleanly before damaging Docker's records"
  monitor interrupted system_powerdown
  wait_exit 300 || stop_vm interrupted
  # shellcheck disable=SC2046,SC2086
  start_vm interrupted uefi-keep user $(stick_args) $files
  wait_http 900 || fail "OpenRing did not answer after a clean restart"
  note "Damaging Docker's build cache records"
  ssh_as "$new" "sudo mkdir -p /mnt/openring-test && sudo mount -o ro LABEL=UPDATE /mnt/openring-test && sudo sh /mnt/openring-test/vm-screen-check.sh breakdocker" >/dev/null
  sleep 5
  if wait_http 600; then
    pass "OpenRing answers again after Docker's records were damaged"
  else
    fail "OpenRing did not come back after Docker's records were damaged"
    shot interrupted interrupted-docker-broken
  fi
  out_log=$(ssh_as "$new" "sudo journalctl -u openring-docker-repair.service -b -o cat --no-pager")
  printf '%s' "$out_log" | grep -q "Docker started again" && pass "openring-docker-repair cleared the damaged records and started Docker" \
    || fail "openring-docker-repair did not run: $out_log"
  stop_vm interrupted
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

# A stick as slow as a cheap USB 2 stick at small writes: about 3 MB/s and
# 80 write operations a second (reads about 25 MB/s). Set on QEMU's
# drive after the first start, so the start itself is not part of it.
SLOW_BPS_WR=${OPENRING_SLOW_BPS_WR:-3000000}
SLOW_IOPS_WR=${OPENRING_SLOW_IOPS_WR:-80}
SLOW_BPS_RD=${OPENRING_SLOW_BPS_RD:-25000000}

# What QEMU's monitor answers: monitor_out NAME COMMAND
monitor_out() { echo "$2" | socat -t 3 - "UNIX-CONNECT:/vm/$1.sock" 2>/dev/null | tr -d '\r' | grep -v '^(qemu)' ; }

# Times 100 single-row commits in the data folder with each "synchronous"
# setting, inside the app's own container, on the slowed stick.
SYNC_BENCH='
const Database = require("/app/node_modules/better-sqlite3");
const fs = require("node:fs");
for (const mode of ["FULL", "NORMAL"]) {
  const file = "/data/sync-bench-" + mode + ".db";
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = " + mode);
  db.exec("CREATE TABLE IF NOT EXISTS t (id INTEGER PRIMARY KEY, v TEXT)");
  const insert = db.prepare("INSERT INTO t (v) VALUES (?)");
  const took = [];
  for (let i = 0; i < 100; i++) {
    const start = process.hrtime.bigint();
    insert.run("x".repeat(200));
    took.push(Number(process.hrtime.bigint() - start) / 1e6);
  }
  db.close();
  for (const end of ["", "-wal", "-shm"]) fs.rmSync(file + end, { force: true });
  took.sort((a, b) => a - b);
  const at = (share) => took[Math.min(took.length - 1, Math.floor(share * took.length))].toFixed(1);
  console.log("SYNC " + mode + ": p50 " + at(0.5) + " ms, p90 " + at(0.9) + " ms, max " + took[took.length - 1].toFixed(1) + " ms per commit");
}
'

# load_phase LABEL [--follow-hints]: runs slow-load.py and judges it
load_phase() {
  local name=$1 result p99 max over
  shift
  note "Load: $name, ${OPENRING_SLOW_MINUTES:-4} minutes"
  python3 /work/installer/pc/test/slow-load.py "http://127.0.0.1:$port" "${OPENRING_SLOW_MINUTES:-4}" --label "$name" "$@" | tee "/vm/load-$name.txt"
  cat "/vm/load-$name.txt" >> "$out/vm-slow-results.txt"
  result=$(grep '^RESULT ' "/vm/load-$name.txt" | cut -d' ' -f2-)
  [ -n "$result" ] || { fail "$name: the load did not finish"; return; }
  p99=$(printf '%s' "$result" | python3 -c 'import json,sys; print(json.load(sys.stdin)["p99_ms"])')
  max=$(printf '%s' "$result" | python3 -c 'import json,sys; print(json.load(sys.stdin)["max_ms"])')
  over=$(printf '%s' "$result" | python3 -c 'import json,sys; print(json.load(sys.stdin)["over_3s"])')
  [ "$p99" -lt 1000 ] && pass "$name: 99% of requests answered within 1 second (p99 $p99 ms)" \
    || fail "$name: p99 was $p99 ms (should be under 1000)"
  [ "$over" = 0 ] && pass "$name: no request took over 3 seconds (longest $max ms)" \
    || fail "$name: $over request(s) took over 3 seconds (longest $max ms)"
}

test_slow() {
  fresh_stick
  # shellcheck disable=SC2046
  start_vm slow uefi user $(stick_args)
  wait_http 1800 || { fail "OpenRing did not answer from the stick"; stop_vm slow; return; }
  monitor slow "block_set_io_throttle stick 0 $SLOW_BPS_RD $SLOW_BPS_WR 0 0 $SLOW_IOPS_WR"
  note "Stick slowed: $(monitor_out slow 'info block stick' | grep -i 'throttl\|bps\|iops' | tr '\n' ' ')"
  {
    echo "== $(date -u +%Y-%m-%dT%H:%MZ) image $(basename "$image"), writes ${SLOW_BPS_WR} B/s and ${SLOW_IOPS_WR} a second"
  } >> "$out/vm-slow-results.txt"
  for phase in ${OPENRING_SLOW_PHASES:-plain hints}; do
    case $phase in
      plain) load_phase "$phase" ;;
      hints) load_phase "$phase" --follow-hints ;;
    esac
  done
  local health
  health=$(curl -s --max-time 10 "http://127.0.0.1:$port/api/server-health")
  case $health in "{"*) ;; *) health="(this version has no /api/server-health)" ;; esac
  note "Server health after the load: $health"
  echo "server-health: $health" >> "$out/vm-slow-results.txt"

  # The "synchronous" setting, measured on the slowed stick. Signs in with
  # the first-time password and changes it, as the update test does.
  local first new=Longsword2026 bench
  first=$(debugfs -c -R "cat /var/lib/openring/admin-password" "/vm/stick.img?offset=$(system_offset /vm/stick.img)" 2>/dev/null | tr -d '\r\n ')
  if [ -n "$first" ] && ssh_as "$first" true "Retype new password" "$new" "New password" "$new" "Current password" "$first" >/dev/null; then
    bench=$(printf '%s' "$SYNC_BENCH" | base64 -w0)
    ssh_as "$new" "echo $bench | base64 -d > /tmp/sync-bench.js && sudo docker cp /tmp/sync-bench.js openring:/tmp/sync-bench.js && sudo docker exec openring node /tmp/sync-bench.js" \
      | tr -d '\r' | grep '^SYNC' | tee -a "$out/vm-slow-results.txt"
  else
    echo "LOOK: could not sign in over SSH, so the synchronous setting was not measured"
  fi
  shot slow slow-console
  stop_vm slow
  note "Results: installer/out/vm-slow-results.txt"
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
