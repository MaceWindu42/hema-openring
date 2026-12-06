# Shared by the OpenRing server scripts. Sourced, not run.
# shellcheck shell=sh

# Used by the scripts that source this file.
# shellcheck disable=SC2034
OPENRING_DIR=/opt/openring
# shellcheck disable=SC2034
OPENRING_STATE=/var/lib/openring
# Notes that last until the computer is switched off (a RAM disk).
# shellcheck disable=SC2034
OPENRING_RUN=/run/openring
OPENRING_PORT=3400
# The secure address's root certificate (public), copied out of Caddy's
# folder by caddy-run (see /opt/openring/https).
OPENRING_CERTIFICATE=/opt/openring/caddy/public/openring-ca.pem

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

# Every IPv4 address on the wired and wireless network cards (not
# Docker's own), one per line, or nothing. The first is the main one, which
# this computer's screen and the status screen on the rack show first.
# 169.254 addresses (made up by a card when no router answers) come last,
# since they only work for a device cabled straight to this one.
openring_addresses() {
  ip -4 -o addr show scope global 2>/dev/null \
    | awk '$2 !~ /^(docker|br-|veth)/ {
             sub(/\/.*/, "", $4)
             if ($4 ~ /^169\.254\./) late = late $4 "\n"; else print $4
           }
           END { printf "%s", late }'
}

# The disk that holds the running system, for example /dev/sdb.
openring_boot_disk() {
  root_part=$(findmnt -n -o SOURCE /)
  parent=$(lsblk -n -o PKNAME "$root_part" 2>/dev/null | head -n 1)
  [ -n "$parent" ] && echo "/dev/$parent"
}

# Answers 0 when OpenRing replies on its port.
openring_answers() {
  curl -fs -o /dev/null --max-time 5 "http://127.0.0.1:$OPENRING_PORT/api/device/me"
}

# Whole seconds since the computer started.
openring_uptime() {
  cut -d. -f1 /proc/uptime
}

# Docker's ID for an image, or nothing when Docker does not have it.
openring_image_id() {
  docker image inspect --format '{{.Id}}' "$1" 2>/dev/null
}

# Checks that an app image is complete, by starting a throwaway container
# from it: the app's user must exist and the app must be there. Answers
# 0 when it is, 1 when it is damaged, and 2 when Docker could not start
# the check at all (which says nothing about the image).
openring_check_image() {
  docker run --rm --network none --entrypoint /bin/sh "$1" \
    -c 'id node >/dev/null && test -f /app/server.js' >/dev/null 2>&1
  case $? in
    0) return 0 ;;
    125) return 2 ;;
    *) return 1 ;;
  esac
}

# The SHA-256 fingerprint of the secure address's root certificate, as
# devices show it ("3F:A2:17:..."), or nothing when there is none yet.
openring_ca_fingerprint() {
  [ -s "$OPENRING_CERTIFICATE" ] || return 1
  openssl x509 -in "$OPENRING_CERTIFICATE" -noout -fingerprint -sha256 2>/dev/null | sed -n 's/^[^=]*=//p'
}

# Answers 0 when the secure address answers, with a certificate from this
# server's own certificate authority.
openring_https_answers() {
  [ -s "$OPENRING_CERTIFICATE" ] || return 1
  curl -fs -o /dev/null --max-time 5 --cacert "$OPENRING_CERTIFICATE" "https://127.0.0.1/api/device/me"
}

# ---- The version order ---------------------------------------------------
# The same block, word for word, is in the server's common.sh, the ring
# station's openring-kiosk and openring-kiosk-update (they cannot share a
# file). installer/pi/test/unit-test.sh checks they match and runs the
# cases in installer/version-order-cases.txt on each, as the app's own
# compareVersions (src/lib/updates-view.ts) does.
#
# Numbers compare as numbers (0.10.0 is after 0.9.2). A version with a
# pre-release part after "-" comes before the same version without one,
# as in semver: 0.4.0-test.3, 0.4.0-test.10, 0.4.0, 0.4.1. In that part,
# numbers come before words, and fewer parts first. Anything after "+" is
# only looked at when all else is equal.
VERSION_ORDER_AWK='
function vnum(s) { return s ~ /^[0-9]+$/ }
function vpart(x, y, words_first) {
  if (vnum(x) && vnum(y)) return (x + 0 < y + 0) ? -1 : (x + 0 > y + 0)
  if (vnum(x) != vnum(y)) return (vnum(x) == words_first) ? 1 : -1
  return ((x "") < (y "")) ? -1 : ((x "") > (y ""))
}
function vcmp(a, b,   a0, b0, pa, pb, xa, xb, na, nb, i, r) {
  a0 = a ""; b0 = b ""
  sub(/\+.*/, "", a); sub(/\+.*/, "", b)
  pa = ""; pb = ""
  i = index(a, "-"); if (i > 0) { pa = substr(a, i + 1); a = substr(a, 1, i - 1) }
  i = index(b, "-"); if (i > 0) { pb = substr(b, i + 1); b = substr(b, 1, i - 1) }
  na = split(a, xa, "."); nb = split(b, xb, ".")
  for (i = 1; i <= na || i <= nb; i++) {
    r = vpart((i <= na) ? xa[i] : "0", (i <= nb) ? xb[i] : "0", 1)
    if (r != 0) return r
  }
  if (pa != pb) {
    if (pa == "") return 1
    if (pb == "") return -1
    na = split(pa, xa, "."); nb = split(pb, xb, ".")
    for (i = 1; i <= na && i <= nb; i++) { r = vpart(xa[i], xb[i], 0); if (r != 0) return r }
    if (na != nb) return (na < nb) ? -1 : 1
  }
  return (a0 < b0) ? -1 : (a0 > b0)
}'

# True when version A is newer than version B.
version_newer() {
  LC_ALL=C awk -v a="$1" -v b="$2" "$VERSION_ORDER_AWK"'
BEGIN { exit !(vcmp(a, b) > 0) }'
}
# ---- End of the version order --------------------------------------------

# True when version A is newer than version B (0.2.0 is newer than 0.1.10,
# and 0.4.0 than 0.4.0-test.12).
openring_newer() { version_newer "$1" "$2"; }
