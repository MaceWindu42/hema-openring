#!/bin/sh
# A pretend NetworkManager command line for the ring station's unit tests:
# just the commands openring-kiosk-boot uses, kept in a folder ($FAKE_NM):
#   profiles/NAME/   one folder per saved network: ssid, psk, autoconnect,
#                    priority
#   active           the name of the profile in use, if any
#   visible          the networks in range, one name per line
#   radio            "disabled" when NetworkManager's Wi-Fi is off
#   device-state     wlan0's state for "device show" when set (such as
#                    "50 (connecting (configuring))"); otherwise connected
#                    while a profile is in use, disconnected when not
#   calls            every command line it was given (and, in the same
#                    file, the pretend raspi-config and rfkill's)
# A network connects when it is in range and its password is not
# "wrong-password".
set -u
F=${FAKE_NM:?}
mkdir -p "$F/profiles"
echo "nmcli $*" >> "$F/calls"
field=""
while :; do
  case ${1:-} in
    -g) field=$2; shift 2 ;;
    -f|--wait) shift 2 ;;
    -t) shift ;;
    *) break ;;
  esac
done
active=$(cat "$F/active" 2>/dev/null)

# The profile named after "id NAME" or "uuid uuid-NAME".
profile_of() {
  case $1 in
    uuid) echo "${2#uuid-}" ;;
    *) echo "$2" ;;
  esac
}

case "${1:-} ${2:-}" in
  "connection show")
    if [ "${3:-}" = --active ]; then
      [ -n "$active" ] && echo "uuid-$active:802-11-wireless:$active"
    elif [ "${3:-}" = uuid ]; then
      cat "$F/profiles/${4#uuid-}/ssid" 2>/dev/null
    elif [ "${3:-}" = id ]; then
      [ -d "$F/profiles/${4:-}" ] || exit 10
      case $field in
        connection.autoconnect) cat "$F/profiles/$4/autoconnect" ;;
        *) cat "$F/profiles/$4/ssid" ;;
      esac
    else
      ls "$F/profiles"
    fi
    ;;
  "device wifi")
    # list (with --rescan yes or no) or rescan; both see what is in range.
    [ "${3:-}" = rescan ] || cat "$F/visible" 2>/dev/null
    ;;
  "device ")
    echo wifi
    ;;
  "device show")
    if [ -s "$F/device-state" ]; then cat "$F/device-state"
    elif [ -n "$active" ]; then echo "100 (connected)"
    else echo "30 (disconnected)"
    fi
    ;;
  "radio wifi")
    case ${3:-} in
      on) echo enabled > "$F/radio" ;;
      off) echo disabled > "$F/radio" ;;
      *) cat "$F/radio" 2>/dev/null || echo enabled ;;
    esac
    ;;
  "connection add")
    shift 2
    name="" ssid="" psk="" auto="yes" priority=0
    while [ $# -ge 2 ]; do
      case $1 in
        con-name) name=$2 ;;
        ssid) ssid=$2 ;;
        wifi-sec.psk) psk=$2 ;;
        connection.autoconnect) auto=$2 ;;
        connection.autoconnect-priority) priority=$2 ;;
      esac
      shift 2
    done
    [ -n "$name" ] || exit 2
    [ ! -e "$F/profiles/$name" ] || exit 2
    mkdir -p "$F/profiles/$name"
    printf '%s\n' "$ssid" > "$F/profiles/$name/ssid"
    printf '%s\n' "$psk" > "$F/profiles/$name/psk"
    printf '%s\n' "$auto" > "$F/profiles/$name/autoconnect"
    printf '%s\n' "$priority" > "$F/profiles/$name/priority"
    ;;
  "connection delete")
    name=$(profile_of "$3" "$4")
    [ -d "$F/profiles/$name" ] || exit 10
    rm -rf "${F:?}/profiles/$name"
    if [ "$active" = "$name" ]; then : > "$F/active"; fi
    ;;
  "connection up")
    name=$(profile_of "$3" "$4")
    [ -d "$F/profiles/$name" ] || exit 10
    ssid=$(cat "$F/profiles/$name/ssid")
    if grep -qxF -- "$ssid" "$F/visible" 2>/dev/null && [ "$(cat "$F/profiles/$name/psk")" != wrong-password ]; then
      echo "$name" > "$F/active"
    else
      # NetworkManager leaves the device with nothing when a network fails.
      : > "$F/active"
      exit 4
    fi
    ;;
  "connection modify")
    name=$(profile_of "$3" "$4")
    [ -d "$F/profiles/$name" ] || exit 10
    shift 4
    while [ $# -ge 2 ]; do
      case $1 in
        connection.id)
          mv "$F/profiles/$name" "$F/profiles/$2"
          if [ "$active" = "$name" ]; then echo "$2" > "$F/active"; active=$2; fi
          name=$2 ;;
        connection.autoconnect) printf '%s\n' "$2" > "$F/profiles/$name/autoconnect" ;;
        connection.autoconnect-priority) printf '%s\n' "$2" > "$F/profiles/$name/priority" ;;
      esac
      shift 2
    done
    ;;
  *)
    exit 2
    ;;
esac
exit 0
