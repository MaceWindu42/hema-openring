#!/bin/sh
# Makes the update files the "bundle" VM test needs, from the good one that
# installer/make-bundles.sh made with the local test key
# (openring-server-update-NEXT-update-test.tar.gz in
# installer/out/test-bundles):
#
#   ...-tampered.tar.gz      the manifest changed after it was signed
#   ...-damaged.tar.gz       a part changed, the signed manifest not
#   ...-update-test2.tar.gz  properly signed, but its Compose file puts
#                            OpenRing on another port, so it never answers
#                            and the server must go back by itself
#   SHA256SUMS               all of them, as on a release page
#
# Run by run-vm-tests.sh in the openring-pc-builder container (openssl).
set -eu
version=${OPENRING_VERSION:?set OPENRING_VERSION}
# The version the update and bundle tests update to: the next patch,
# marked update-test (0.4.0 to 0.4.1-update-test), which the version order
# puts after this one, as a real update would be.
update_version=$(printf '%s\n' "${version%%-*}" | awk -F. '{ printf "%d.%d.%d-update-test", $1, $2, $3 + 1 }')
dir=/work/installer/out/test-bundles
key=/work/installer/out/signing/test-release.key
good=$dir/openring-server-update-$update_version.tar.gz
[ -s "$good" ] || { echo "Missing $good" >&2; exit 1; }
[ -s "$key" ] || { echo "Missing the test signing key $key" >&2; exit 1; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

unpack() { rm -rf "$work/b"; mkdir -p "$work/b"; tar -xzf "$good" -C "$work/b"; }
repack() {
  (cd "$work/b" && tar -cf - manifest manifest.sig app-image.tar.gz caddy-image.tar.gz system.tar.gz station-update.tar.gz) \
    | gzip -1 > "$dir/openring-server-update-$1.tar.gz"
}

unpack
sed -i 's/^min-from .*/min-from 0.0.1/' "$work/b/manifest"
repack "$version-tampered"

unpack
printf 'x' >> "$work/b/caddy-image.tar.gz"
repack "$version-damaged"

unpack
mkdir -p "$work/s"
tar -xzf "$work/b/system.tar.gz" -C "$work/s"
sed -i 's/"3400:3400"/"3401:3400"/' "$work/s/opt/openring/compose.yaml"
grep -q '"3401:3400"' "$work/s/opt/openring/compose.yaml"
tar --sort=name --owner=0 --group=0 --numeric-owner -C "$work/s" -czf "$work/b/system.tar.gz" .
sum=$(sha256sum "$work/b/system.tar.gz" | cut -d' ' -f1)
sed -i "s/^version .*/version ${update_version}2/; s/^part [0-9a-f]* system.tar.gz$/part $sum system.tar.gz/" "$work/b/manifest"
openssl pkeyutl -sign -inkey "$key" -rawin -in "$work/b/manifest" -out "$work/b/manifest.sig"
repack "${update_version}2"

cd "$dir"
sha256sum openring-server-update-*.tar.gz > SHA256SUMS
cat SHA256SUMS
