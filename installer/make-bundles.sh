#!/bin/sh
# Makes the signed update bundles, from the same files as the images:
#
#   openring-ring-station-update-VERSION.tar.gz   the ring station's own
#       files (the kiosk scripts, the waiting page, the helper, the systemd
#       units, the openbox settings), for ring stations to fetch from the
#       server
#   openring-server-update-VERSION.tar.gz         the app image, Caddy's
#       image, the server's own files ("system": /usr/local/sbin/openring-*,
#       /usr/local/lib/openring, the systemd units, the Compose files, the
#       Caddyfile, the status screen's program) and the ring station bundle
#       above
#
# Each bundle is a tar file holding a manifest (its version, the oldest
# version it can update, and the SHA-256 of each part), the manifest's
# Ed25519 signature (manifest.sig) and the parts. The server and the ring
# stations check the signature against the public key built into them
# (release-key.pub) before they use anything in a bundle.
#
# Run by installer/build.sh inside the openring-pc-builder container (it
# needs tar, gzip, sha256sum and openssl):
#
#   sh /work/installer/make-bundles.sh keys      choose the signing key only
#   sh /work/installer/make-bundles.sh station   the ring station bundle
#   sh /work/installer/make-bundles.sh all       both bundles
#
# The signing key, the first of:
#   OPENRING_SIGNING_KEY        the key itself (PEM), as the release workflow
#                               passes it from its secret
#   OPENRING_SIGNING_KEY_FILE   a file holding it
#   a test key in installer/out/signing/test-release.key, made the first
#                               time; refused when GITHUB_ACTIONS is set,
#                               unless OPENRING_TEST_KEY_OK=1 (the test
#                               versions workflow on a fork with no secret:
#                               the files are built to check they can be,
#                               and never published)
#
# The public keys the images trust go to installer/out/signing/trusted/:
# release-key.pub is installer/release-key.pub when it is there (the real
# release key), else the test key's. A build signed with the test key while
# the real one is known also trusts the test key (test-key.pub), so that
# updates made on this computer can be tried on its own images.
#
# For the tests only:
#   OPENRING_BUNDLE_VERSION          another version number for the bundles
#   OPENRING_BUNDLE_APP_IMAGE_FILE   another app image file (docker save)
#   OPENRING_BUNDLE_APP_IMAGE        the image name that file holds
#   OPENRING_BUNDLE_OUT              another folder for the bundles
set -eu

what=${1:-all}
repo=/work
out=$repo/installer/out
signing=$out/signing
version=${OPENRING_VERSION:?set OPENRING_VERSION}
bundle_version=${OPENRING_BUNDLE_VERSION:-$version}
bundle_out=${OPENRING_BUNDLE_OUT:-$out}
caddy_image=${OPENRING_CADDY_IMAGE:-}
app_image=${OPENRING_BUNDLE_APP_IMAGE:-openring-server:$bundle_version}
app_image_file=${OPENRING_BUNDLE_APP_IMAGE_FILE:-$out/cache/openring-server-$version-amd64.tar.gz}
caddy_image_file=$out/cache/openring-caddy-amd64.tar.gz
# The oldest server or ring station version these bundles can update. The
# update bundles began with this version: older servers have an
# openring-update that only takes the app image file, and older ring
# stations do not look for updates.
min_from=0.1.1
built=$(date -u +%Y-%m-%dT%H:%M:%SZ)

say() { printf '%s\n' "$*"; }
die() { say "make-bundles: $*" >&2; exit 1; }

case $bundle_version in
  *[!A-Za-z0-9.+-]*|"") die "the version \"$bundle_version\" has characters a version cannot have" ;;
esac

# ---- The signing key ---------------------------------------------------------
mkdir -p "$signing/trusted"
chmod 700 "$signing"
key=$signing/signing.key
work=""
# The copy of the key is removed again at the end, however it ends.
trap 'rm -f "$key"; [ -z "$work" ] || rm -rf "$work"' EXIT
umask 077
if [ -n "${OPENRING_SIGNING_KEY:-}" ]; then
  printf '%s\n' "$OPENRING_SIGNING_KEY" > "$key"
  key_kind=release
elif [ -n "${OPENRING_SIGNING_KEY_FILE:-}" ]; then
  cp "$OPENRING_SIGNING_KEY_FILE" "$key"
  key_kind=release
elif [ -n "${GITHUB_ACTIONS:-}" ] && [ "${OPENRING_TEST_KEY_OK:-0}" != 1 ]; then
  die "the signing key is missing. Add the repository secret OPENRING_RELEASE_SIGNING_KEY (see installer/README.md, \"Signing the updates\")."
else
  if [ ! -s "$signing/test-release.key" ]; then
    say "== Making a test signing key in installer/out/signing (never used for releases)"
    openssl genpkey -algorithm ed25519 -out "$signing/test-release.key"
  fi
  cp "$signing/test-release.key" "$key"
  key_kind="test"
fi
umask 022
openssl pkey -in "$key" -pubout -out "$signing/signing.pub" 2>/dev/null \
  || die "the signing key is not a key openssl can read (it must be an Ed25519 private key in PEM form)"
openssl pkey -in "$key" -noout -text 2>/dev/null | grep -q 'ED25519' \
  || die "the signing key is not an Ed25519 key"

rm -f "$signing/trusted/"*.pub
if [ -s "$repo/installer/release-key.pub" ]; then
  cp "$repo/installer/release-key.pub" "$signing/trusted/release-key.pub"
  if ! cmp -s "$signing/signing.pub" "$repo/installer/release-key.pub"; then
    if [ "$key_kind" = release ]; then
      die "the signing key does not match installer/release-key.pub. Use the key that public key was made from."
    fi
    # A local build: trust this computer's test key as well.
    cp "$signing/signing.pub" "$signing/trusted/test-key.pub"
    say "== Signing with the test key; the images trust it as well as the release key"
  fi
else
  if [ -n "${GITHUB_ACTIONS:-}" ]; then
    die "installer/release-key.pub is missing. Commit the release key's public half (see installer/README.md, \"Signing the updates\")."
  fi
  cp "$signing/signing.pub" "$signing/trusted/release-key.pub"
  say "== There is no installer/release-key.pub yet, so the images trust the $key_kind key only"
fi
[ "$what" = keys ] && exit 0

# ---- Helpers -------------------------------------------------------------------
work=$(mktemp -d)
mkdir -p "$bundle_out"

sha() { sha256sum "$1" | cut -d' ' -f1; }

# A tar file of the folder DIR, owned by root, the same on every build.
pack() {
  tar --sort=name --owner=0 --group=0 --numeric-owner --mtime="@0" -C "$1" -czf "$2" .
}

# sign DIR: signs DIR/manifest into DIR/manifest.sig, and checks the result.
sign() {
  openssl pkeyutl -sign -inkey "$key" -rawin -in "$1/manifest" -out "$1/manifest.sig"
  openssl pkeyutl -verify -pubin -inkey "$signing/signing.pub" -rawin -in "$1/manifest" -sigfile "$1/manifest.sig" >/dev/null \
    || die "the signature just made does not check"
}

# bundle DIR NAME: the outer tar file, manifest first, and its .sha256.
bundle() {
  # shellcheck disable=SC2046 # one word per part, on purpose
  (cd "$1" && tar --owner=0 --group=0 --numeric-owner -cf - manifest manifest.sig $(sed -n 's/^part [0-9a-f]* //p' manifest)) \
    | gzip -1 > "$bundle_out/$2.partial"
  mv "$bundle_out/$2.partial" "$bundle_out/$2"
  (cd "$bundle_out" && sha256sum "$2" > "$2.sha256")
  say "Made $bundle_out/$2 ($(du -h "$bundle_out/$2" | cut -f1))"
}

# ---- The ring station bundle ---------------------------------------------------
station_name=openring-ring-station-update-$bundle_version.tar.gz
make_station() {
  files=$repo/installer/pi/stage-openring/00-kiosk/files
  stage=$work/station-files
  rm -rf "$stage"
  mkdir -p "$stage"
  # The same list the image is built from (01-run.sh).
  grep -v '^#' "$files/kiosk-layout" | while read -r source target mode; do
    [ -n "$source" ] || continue
    install -D -m "$mode" "$files/$source" "$stage$target"
  done
  printf '%s\n' "$bundle_version" > "$stage/usr/local/share/openring-kiosk/VERSION"
  for pub in "$signing/trusted/"*.pub; do
    install -m 644 "$pub" "$stage/usr/local/share/openring-kiosk/$(basename "$pub")"
  done
  dir=$work/station
  rm -rf "$dir"
  mkdir -p "$dir"
  pack "$stage" "$dir/kiosk.tar.gz"
  {
    echo "openring-update 1"
    echo "kind ring-station"
    echo "version $bundle_version"
    echo "min-from $min_from"
    echo "built $built"
    echo "part $(sha "$dir/kiosk.tar.gz") kiosk.tar.gz"
  } > "$dir/manifest"
  sign "$dir"
  bundle "$dir" "$station_name"
}

# ---- The server bundle -----------------------------------------------------------
server_name=openring-server-update-$bundle_version.tar.gz
make_server() {
  [ -s "$app_image_file" ] || die "missing $app_image_file (run installer/build.sh pc)"
  [ -s "$caddy_image_file" ] || die "missing $caddy_image_file (run installer/build.sh pc)"
  [ -n "$caddy_image" ] || die "set OPENRING_CADDY_IMAGE"
  rootfs=$repo/installer/pc/rootfs
  stage=$work/system-files
  rm -rf "$stage"
  mkdir -p "$stage"
  # Every file of the server's own that the list names. Never .env, data,
  # Caddy's folder or images: those belong to the server.
  (cd "$rootfs" && find . -type f | sed 's|^\./||' | sort) | while read -r path; do
    keep=0
    while read -r pattern; do
      case $pattern in ""|"#"*) continue ;; esac
      # shellcheck disable=SC2254 # the pattern is a pattern on purpose
      case $path in $pattern) keep=1; break ;; esac
    done < "$rootfs/usr/local/lib/openring/system-files"
    [ "$keep" = 1 ] || continue
    case $path in usr/local/sbin/*) mode=755 ;; *) mode=644 ;; esac
    install -D -m "$mode" "$rootfs/$path" "$stage/$path"
  done
  # The status screen's program (firmware/status-screen/build.sh), kept on
  # the server for flashing a board, as on the stick. A release must have
  # it; a build on this computer only says when it is missing.
  status_program=$repo/firmware/status-screen/out/openring-status-screen-$version.bin
  if [ -s "$status_program" ]; then
    install -D -m 644 "$status_program" "$stage/usr/local/lib/openring/openring-status-screen.bin"
  elif [ -n "${GITHUB_ACTIONS:-}" ]; then
    die "missing $status_program (run firmware/status-screen/build.sh)"
  else
    say "== No status screen program in firmware/status-screen/out, so the server update carries none"
  fi
  # The secure address's files, from docker/https as for the stick.
  install -D -m 644 "$repo/docker/https/Caddyfile" "$stage/opt/openring/https/Caddyfile"
  install -D -m 755 "$repo/docker/https/caddy-run" "$stage/opt/openring/https/caddy-run"
  for pub in "$signing/trusted/"*.pub; do
    install -m 644 "$pub" "$stage/usr/local/lib/openring/$(basename "$pub")"
  done
  dir=$work/server
  rm -rf "$dir"
  mkdir -p "$dir"
  pack "$stage" "$dir/system.tar.gz"
  cp "$app_image_file" "$dir/app-image.tar.gz"
  cp "$caddy_image_file" "$dir/caddy-image.tar.gz"
  cp "$bundle_out/$station_name" "$dir/station-update.tar.gz"
  {
    echo "openring-update 1"
    echo "kind server"
    echo "version $bundle_version"
    echo "min-from $min_from"
    echo "built $built"
    echo "app-image $app_image"
    echo "caddy-image $caddy_image"
    for part in app-image.tar.gz caddy-image.tar.gz system.tar.gz station-update.tar.gz; do
      echo "part $(sha "$dir/$part") $part"
    done
  } > "$dir/manifest"
  sign "$dir"
  bundle "$dir" "$server_name"
}

case $what in
  station) make_station ;;
  all) make_station; make_server ;;
  *) die "usage: make-bundles.sh keys|station|all" ;;
esac
