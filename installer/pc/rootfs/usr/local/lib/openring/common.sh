# Shared by the OpenRing server scripts. Sourced, not run.
# shellcheck shell=sh

# Used by the scripts that source this file.
# shellcheck disable=SC2034
OPENRING_DIR=/opt/openring
# shellcheck disable=SC2034
OPENRING_STATE=/var/lib/openring
OPENRING_PORT=3400

# How this computer was started:
#   stick    running from the USB stick
#   install  the stick's "install on this computer's drive" choice
#   copy     the stick's "copy everything to this computer's drive" choice
#   drive    an installed server, started from its own drive
openring_mode() {
  read -r cmdline < /proc/cmdline
  for word in $cmdline; do
    case $word in
      openring.mode=*) echo "${word#openring.mode=}"; return 0 ;;
    esac
  done
  echo drive
}

# The image the server runs, from /opt/openring/.env.
openring_image() {
  sed -n 's/^OPENRING_IMAGE=//p' "$OPENRING_DIR/.env" | head -n 1
}

openring_version() {
  cat "$OPENRING_DIR/VERSION" 2>/dev/null || echo unknown
}

# The first IPv4 address on a wired or wireless network card, or nothing.
openring_address() {
  ip -4 -o addr show scope global 2>/dev/null \
    | awk '$2 !~ /^(docker|br-|veth)/ { sub(/\/.*/, "", $4); print $4; exit }'
}

# The disk that holds the running system, for example /dev/sdb.
openring_boot_disk() {
  root_part=$(findmnt -n -o SOURCE /)
  parent=$(lsblk -n -o PKNAME "$root_part" 2>/dev/null | head -n 1)
  [ -n "$parent" ] && echo "/dev/$parent"
}

# Answers 0 when OpenRing replies on its port.
openring_answers() {
  curl -fsS -o /dev/null --max-time 5 "http://127.0.0.1:$OPENRING_PORT/api/device/me"
}
