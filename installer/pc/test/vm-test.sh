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
#                         nothing, then openring-update from a second USB
#                         stick and back (the secure address keeps its
#                         certificate authority), and what the screen says while
#                         setting up, starting, running and failing, and
#                         with a damaged app image that keeps stopping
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
# OPENRING_VM_IMAGE tries another image, for example an older build kept
# to compare the slow stick test before and after a change.
image=${OPENRING_VM_IMAGE:-/work/installer/out/openring-server-$version.img.xz}
out=/work/installer/out
port=18400
# The virtual PC's port 443, the secure address (https).
https_port=18443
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
    user) args+=(-netdev "user,id=n0,restrict=on,hostfwd=tcp::$port-:3400,hostfwd=tcp::$https_port-:443,hostfwd=tcp::18422-:22" -device virtio-net-pci,netdev=n0,romfile=) ;;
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

test_update() {
  [ -s /vm/stick-with-event.img ] || { fail "run the stick test first"; return; }
  # A password a club might choose.
  local update first new=Longsword2026 out_log screen
  update=/work/installer/out/cache/openring-server-$version-update-test-amd64.tar.gz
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
  # that stops dockerd every time. Docker must repair itself.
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
