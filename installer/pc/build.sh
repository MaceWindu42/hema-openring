#!/bin/bash
# Builds the PC server stick image: a complete Debian 13 (trixie) amd64
# system with Docker and OpenRing, as a raw disk image that balenaEtcher or
# Raspberry Pi Imager writes to a USB stick.
#
# Run by installer/build.sh inside the openring-pc-builder container, as
# root and privileged (it needs loop devices). Expects:
#   /work                          the repository
#   /work/installer/out/cache/openring-server-$OPENRING_VERSION-amd64.tar.gz
#                                  (loaded into the stick's Docker data folder)
#   /work/installer/out/openring-ring-station-update-$OPENRING_VERSION.tar.gz
#   /work/installer/out/signing/trusted/*.pub
#                                  (from installer/make-bundles.sh: the ring
#                                  station update the server offers, and the
#                                  keys updates must be signed with)
#   /cache                         a Docker volume kept between builds
#
# Output: /work/installer/out/openring-server-$OPENRING_VERSION.img.xz
#         and a .sha256 file next to it.
set -euo pipefail

version=${OPENRING_VERSION:?set OPENRING_VERSION}
out=/work/installer/out
app_image_file=$out/cache/openring-server-$version-amd64.tar.gz
# Caddy, for the secure address (https), saved by installer/build.sh.
caddy_image=${OPENRING_CADDY_IMAGE:?set OPENRING_CADDY_IMAGE}
caddy_image_file=$out/cache/openring-caddy-amd64.tar.gz
here=/work/installer/pc
build=/cache/build
rootfs=$build/rootfs
disk=$build/openring-server-$version.img
mnt=$build/mnt
suite=trixie
started=$(date +%s)

log() { printf '\n== %s\n' "$*"; }

[ -s "$app_image_file" ] || { echo "Missing $app_image_file (run installer/build.sh pc)" >&2; exit 1; }
[ -s "$caddy_image_file" ] || { echo "Missing $caddy_image_file (run installer/build.sh pc)" >&2; exit 1; }
station_update=$out/openring-ring-station-update-$version.tar.gz
[ -s "$station_update" ] || { echo "Missing $station_update (run installer/build.sh pc)" >&2; exit 1; }
[ -s "$out/signing/trusted/release-key.pub" ] || { echo "Missing the release key (run installer/build.sh pc)" >&2; exit 1; }

cleanup() {
  set +e
  if [ -n "${dockerd_pid:-}" ]; then kill "$dockerd_pid"; wait "$dockerd_pid"; fi
  for dir in "$rootfs" "$mnt"; do
    for fs in sys/firmware/efi/efivars dev/pts dev proc sys run boot/efi; do
      mountpoint -q "$dir/$fs" 2>/dev/null && umount -l "$dir/$fs"
    done
  done
  mountpoint -q "$mnt" && umount -l "$mnt"
  mountpoint -q "$rootfs" && umount -l "$rootfs"
  [ -n "${loop:-}" ] && losetup -d "$loop"
}
trap cleanup EXIT

# OPENRING_REUSE_SYSTEM=1 keeps the Debian system from the last build and
# only redoes the OpenRing files and the disk image. For working on the
# scripts; release builds always start fresh.
if [ "${OPENRING_REUSE_SYSTEM:-0}" = 1 ] && [ -x "$rootfs/usr/bin/dockerd" ]; then
  reuse=1
  rm -f "$disk"
else
  reuse=0
  rm -rf "$build"
fi
mkdir -p "$build" "$mnt" /cache/apt-archives

# ---- Docker's own Debian repository, checked against its published key ----
log "Fetching Docker's repository key"
docker_key=$build/docker.gpg
curl -fsSL https://download.docker.com/linux/debian/gpg | gpg --dearmor > "$docker_key"
# Docker's release key, as published at docs.docker.com/engine/install/debian
expected=9DC858229FC7DD38854AE2D88D81803C0EBFCD88
actual=$(gpg --show-keys --with-colons "$docker_key" | awk -F: '$1 == "fpr" { print $10; exit }')
[ "$actual" = "$expected" ] || { echo "Docker key fingerprint mismatch: $actual" >&2; exit 1; }
# apt reads the key from the same path outside and inside the new system.
install -D -m 644 "$docker_key" /etc/apt/keyrings/docker.gpg

# ---- The system --------------------------------------------------------------
packages=$(grep -v '^#' "$here/packages.txt" | tr -s ' \n' ',' | sed 's/^,//; s/,$//')
if [ "$reuse" = 0 ]; then
log "Building the Debian $suite system (packages are checked against the Debian archive keys)"
mmdebstrap --variant=minbase --arch=amd64 \
  --components="main contrib non-free-firmware" \
  --include="$packages" \
  --setup-hook="mkdir -p \"\$1/etc/apt/keyrings\" && cp $docker_key \"\$1/etc/apt/keyrings/docker.gpg\"" \
  --setup-hook="mkdir -p \"\$1/var/cache/apt/archives\" && cp -a /cache/apt-archives/. \"\$1/var/cache/apt/archives/\" 2>/dev/null || true" \
  --customize-hook="cp -a \"\$1/var/cache/apt/archives/.\" /cache/apt-archives/ 2>/dev/null || true" \
  --aptopt='APT::Keep-Downloaded-Packages "true"' \
  --dpkgopt='path-exclude=/usr/share/doc/*' --dpkgopt='path-include=/usr/share/doc/*/copyright' \
  --dpkgopt='path-exclude=/usr/share/man/*' --dpkgopt='path-exclude=/usr/share/locale/*' \
  "$suite" "$rootfs" \
  "deb http://deb.debian.org/debian $suite main contrib non-free-firmware" \
  "deb http://deb.debian.org/debian $suite-updates main contrib non-free-firmware" \
  "deb http://security.debian.org/debian-security $suite-security main contrib non-free-firmware" \
  "deb [signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/debian $suite stable"
fi

log "Adding the OpenRing files"
cp -a "$here/rootfs/." "$rootfs/"
# Files checked out on Windows arrive with every permission set, so set
# them properly: folders and scripts 755, everything else 644, all root's.
(cd "$here/rootfs" && find . -type d) | while read -r dir; do chmod 755 "$rootfs/$dir"; done
(cd "$here/rootfs" && find . -type f) | while read -r file; do chmod 644 "$rootfs/$file"; done
chown -R root:root "$rootfs/opt/openring" "$rootfs/usr/local"
chmod 755 "$rootfs"/usr/local/sbin/openring-*
printf '%s\n' "$version" > "$rootfs/opt/openring/VERSION"
printf 'OPENRING_IMAGE=openring-server:%s\n' "$version" > "$rootfs/opt/openring/.env"
# The app image goes straight into Docker's data folder (below), so the
# stick needs no copy of the file.
mkdir -p "$rootfs/opt/openring/images" "$rootfs/opt/openring/data"
rm -f "$rootfs"/opt/openring/images/*
# The secure address (https): the same Caddyfile and caddy-run as the
# repository's own docker-compose.yml. Caddy's folder starts empty: each
# server makes its own certificate authority the first time it starts, so
# no two servers share one, and none is ever in a published image.
install -m 644 /work/docker/https/Caddyfile "$rootfs/opt/openring/https/Caddyfile"
install -m 755 /work/docker/https/caddy-run "$rootfs/opt/openring/https/caddy-run"
printf 'OPENRING_CADDY_IMAGE=%s\n' "$caddy_image" > "$rootfs/opt/openring/https/.env"
# Updates: the public keys an update must be signed with, and the ring
# station update this version offers to ring stations (as openring-update
# keeps it). The folders the app shares with the server for the desk's
# Updates tab: requests belongs to the app's user (1000).
rm -f "$rootfs"/usr/local/lib/openring/*.pub
install -m 644 "$out"/signing/trusted/*.pub "$rootfs/usr/local/lib/openring/"
rm -rf "$rootfs/opt/openring/station-updates"
mkdir -p "$rootfs/opt/openring/station-updates" "$rootfs/opt/openring/requests" \
  "$rootfs/opt/openring/update-status" "$rootfs/opt/openring/backups"
tar -xzf "$station_update" -C "$rootfs/opt/openring/station-updates" manifest manifest.sig kiosk.tar.gz
cp "$station_update" "$rootfs/opt/openring/station-updates/"
# The status screen's program (firmware/status-screen/build.sh), kept on
# the server for flashing a board, as an update brings it.
status_program=/work/firmware/status-screen/out/openring-status-screen-$version.bin
rm -f "$rootfs/usr/local/lib/openring/openring-status-screen.bin"
if [ -s "$status_program" ]; then
  install -m 644 "$status_program" "$rootfs/usr/local/lib/openring/openring-status-screen.bin"
else
  echo "No status screen program in firmware/status-screen/out, so the stick carries none"
fi
chmod 644 "$rootfs"/opt/openring/station-updates/*
chown 1000:1000 "$rootfs/opt/openring/requests"
chmod 700 "$rootfs/opt/openring/backups"
rm -rf "$rootfs/opt/openring/caddy"
mkdir -p "$rootfs/opt/openring/caddy/data" "$rootfs/opt/openring/caddy/config" "$rootfs/opt/openring/caddy/public"
echo openring > "$rootfs/etc/hostname"
cat > "$rootfs/etc/hosts" <<'EOF'
127.0.0.1	localhost
127.0.1.1	openring
::1		localhost ip6-localhost ip6-loopback
EOF
echo 'LANG=C.UTF-8' > "$rootfs/etc/default/locale"
ln -sf /usr/share/zoneinfo/Etc/UTC "$rootfs/etc/localtime"
echo Etc/UTC > "$rootfs/etc/timezone"
cat > "$rootfs/etc/os-release.openring" <<EOF
HEMA OpenRing server $version (built on Debian $suite)
EOF

log "Setting up the system"
for fs in dev dev/pts proc sys run; do mkdir -p "$rootfs/$fs"; mount --bind "/$fs" "$rootfs/$fs"; done
chroot "$rootfs" /bin/bash -euo pipefail <<'EOF'
id openring >/dev/null 2>&1 || useradd --create-home --shell /bin/bash --groups sudo,docker --comment "OpenRing admin" openring
passwd -l openring >/dev/null
passwd -l root >/dev/null
systemctl enable systemd-networkd systemd-resolved avahi-daemon ssh docker containerd >/dev/null
# OpenRing's own units, from the same list openring-update uses.
while read -r unit; do systemctl enable "$unit" >/dev/null; done < /usr/local/lib/openring/enabled-units
# Changing the admin password: at least 8 characters (Debian's pam_unix
# alone asks for 6, and its "obscure" checks only refuse the same password
# again), with a plain explanation before the prompts and another when the
# current password was not right, which otherwise only says "Authentication
# token manipulation error". The texts are in /usr/local/lib/openring.
sed -i -E 's|^password\s+\[success=1 default=ignore\]\s+pam_unix\.so obscure yescrypt$|password\toptional\t\t\tpam_echo.so file=/usr/local/lib/openring/password-help.txt\npassword\t[success=2 default=ignore]\tpam_unix.so obscure yescrypt minlen=8\npassword\toptional\t\t\tpam_echo.so file=/usr/local/lib/openring/password-not-changed.txt|' /etc/pam.d/common-password
grep -q 'pam_unix.so obscure yescrypt minlen=8' /etc/pam.d/common-password
grep -q 'password-not-changed.txt' /etc/pam.d/common-password
# Offline first: nothing waits for the internet at start-up.
systemctl mask systemd-networkd-wait-online.service apt-daily.timer apt-daily-upgrade.timer >/dev/null
# The image carries no SSH keys and no machine identity: each copy makes its own.
rm -f /etc/ssh/ssh_host_*
: > /etc/machine-id
rm -f /var/lib/dbus/machine-id
# Debian's resolver link, so names work when there is internet.
ln -sf ../run/systemd/resolve/stub-resolv.conf /etc/resolv.conf
update-initramfs -u -k all >/dev/null
apt-get clean
rm -rf /var/lib/apt/lists/*
EOF
for fs in run sys proc dev/pts dev; do umount -l "$rootfs/$fs"; done

# ---- The app, already in Docker ------------------------------------------------
# Loading the app image on a slow USB stick took over ten minutes, so it is
# loaded here instead, into the stick's own Docker data folder. This uses
# the stick's own dockerd with the stick's own settings
# (/etc/docker/daemon.json: overlay2 on ext4, as on the stick), so the
# folder is laid out exactly as the stick's Docker expects. No network and
# no firewall rules: it only loads an image.
log "Putting the OpenRing app into the stick's Docker data folder"
rm -rf "$rootfs/var/lib/docker"
# docker load unpacks layers in a private copy of the mounts, which needs
# the system's / to be a mount point of its own.
mount --bind "$rootfs" "$rootfs"
for fs in dev dev/pts proc; do mount --bind "/$fs" "$rootfs/$fs"; done
mount --rbind /sys "$rootfs/sys"
mount -t tmpfs tmpfs "$rootfs/run"
build_sock=unix:///run/openring-build-docker.sock
chroot "$rootfs" /usr/bin/dockerd --host "$build_sock" \
  --bridge=none --iptables=false --ip6tables=false --ip-forward=false \
  > "$build/dockerd.log" 2>&1 &
dockerd_pid=$!
build_docker() { chroot "$rootfs" /usr/bin/docker --host "$build_sock" "$@"; }
for _ in $(seq 1 60); do build_docker version >/dev/null 2>&1 && break; sleep 1; done
build_docker version --format 'Docker {{.Server.Version}} on the stick'
driver=$(build_docker info --format '{{.Driver}} {{.DriverStatus}}')
echo "Storage: $driver"
case $driver in
  "overlay2 "*) ;;
  *) echo "The stick's Docker did not use overlay2: $driver" >&2; tail -n 20 "$build/dockerd.log" >&2; exit 1 ;;
esac
build_docker load < "$app_image_file"
build_docker image inspect --format 'Loaded {{index .RepoTags 0}}, {{.Size}} bytes' "openring-server:$version"
# The same check as openring_check_image in common.sh: a throwaway
# container must find the app's user and the app. Its ID is kept, so the
# stick does not check it again on its first start.
build_docker run --rm --network none --entrypoint /bin/sh "openring-server:$version" \
  -c 'id node && test -f /app/server.js'
mkdir -p "$rootfs/var/lib/openring"
build_docker image inspect --format '{{.Id}}' "openring-server:$version" > "$rootfs/var/lib/openring/image-checked"
echo "The app image works: $(cat "$rootfs/var/lib/openring/image-checked")"
# Caddy, for the secure address, the same way: loaded, and checked with a
# throwaway container (it must run and say its version).
build_docker load < "$caddy_image_file"
build_docker run --rm --network none --entrypoint caddy "$caddy_image" version
build_docker image inspect --format "Loaded $caddy_image, {{.Size}} bytes" "$caddy_image"
kill "$dockerd_pid"
wait "$dockerd_pid" || true
dockerd_pid=
for fs in run sys proc dev/pts dev; do umount -l "$rootfs/$fs"; done
umount -l "$rootfs"
# Things each server makes for itself: Docker's identity, its networks,
# and the state of the containerd that dockerd started for this load (the
# stick uses the system's own containerd).
rm -rf "$rootfs/var/lib/docker/engine-id" "$rootfs/var/lib/docker/network" \
  "$rootfs/var/lib/docker/containerd" "$rootfs/var/lib/docker/buildkit" \
  "$rootfs/var/lib/docker/runtimes" "$rootfs/var/lib/docker/tmp"
du -sh "$rootfs/var/lib/docker"

# ---- The disk image ------------------------------------------------------------
used_mb=$(du -sm "$rootfs" | cut -f1)
root_mb=$(( used_mb + used_mb / 5 + 600 ))
total_mb=$(( root_mb + 1 + 512 + 2 ))
log "Making a ${total_mb} MB disk image (the system uses ${used_mb} MB)"
truncate -s "${total_mb}M" "$disk"
# sfdisk, not sgdisk: sgdisk calls sync() for the whole machine, which can
# hang inside Docker Desktop.
sfdisk --quiet "$disk" <<'EOF'
label: gpt
start=1MiB, size=1MiB, type=21686148-6449-6E6F-744E-656564454649, name=bios
size=512MiB, type=C12A7328-F81F-11D2-BA4B-00A0C93EC93B, name=efi
type=0FC63DAF-8483-4772-8E79-3D69D8477DE4, name=openring
EOF

loop=$(losetup --find --show --partscan "$disk")
# In a container the partition device files do not appear by themselves.
for part in /sys/block/"$(basename "$loop")"/"$(basename "$loop")"p*; do
  name=$(basename "$part")
  rm -f "/dev/$name"; mknod "/dev/$name" b "$(cut -d: -f1 "$part/dev")" "$(cut -d: -f2 "$part/dev")"
done
mkfs.vfat -F 32 -n OPENRINGEFI "${loop}p2" >/dev/null
root_uuid=$(cat /proc/sys/kernel/random/uuid)
mkfs.ext4 -q -F -L openring-root -U "$root_uuid" "${loop}p3"
efi_uuid=$(blkid -s UUID -o value "${loop}p2")

mount "${loop}p3" "$mnt"
log "Copying the system into the image"
# Every extended attribute, not only tar's default user.* ones: Docker's
# overlay2 layers need trusted.overlay.*, and some programs their
# security.capability.
(cd "$rootfs" && tar --numeric-owner --xattrs --xattrs-include='*' --acls -cf - .) \
  | (cd "$mnt" && tar --numeric-owner --xattrs --xattrs-include='*' --acls -xf -)
mkdir -p "$mnt/boot/efi"
mount "${loop}p2" "$mnt/boot/efi"
cat > "$mnt/etc/fstab" <<EOF
# The OpenRing USB stick.
UUID=$root_uuid  /          ext4  errors=remount-ro,noatime  0  1
UUID=$efi_uuid   /boot/efi  vfat  umask=0077,nofail          0  2
EOF

log "Making the stick start on UEFI and older BIOS computers"
for fs in dev dev/pts proc sys run; do mkdir -p "$mnt/$fs"; mount --bind "/$fs" "$mnt/$fs"; done
chroot "$mnt" grub-install --target=x86_64-efi --efi-directory=/boot/efi --removable --no-nvram
chroot "$mnt" grub-install --target=x86_64-efi --efi-directory=/boot/efi --bootloader-id=debian --no-nvram
chroot "$mnt" grub-install --target=i386-pc --boot-directory=/boot "$loop"

# The stick's own menu, made by update-grub from /etc/grub.d/05_openring_stick
# so that a later kernel update keeps it. "Run from the stick" is first and
# is chosen by itself after the countdown, because it changes nothing on
# the computer. The installer puts Debian's usual menu back on a drive.
sed "s/@VERSION@/$version/" "$here/grub-stick-menu" > "$mnt/etc/grub.d/05_openring_stick"
chmod 755 "$mnt/etc/grub.d/05_openring_stick"
chmod -x "$mnt/etc/grub.d/10_linux" "$mnt/etc/grub.d/30_uefi-firmware" 2>/dev/null || true
chroot "$mnt" update-grub
grep -c menuentry "$mnt/boot/grub/grub.cfg"
# The UEFI loaders read a small file that points at the menu above.
for dir in "$mnt/boot/efi/EFI/BOOT" "$mnt/boot/efi/EFI/debian"; do
  cat > "$dir/grub.cfg" <<EOF
search --no-floppy --fs-uuid --set=root $root_uuid
set prefix=(\$root)/boot/grub
configfile \$prefix/grub.cfg
EOF
done
ls -R "$mnt/boot/efi"

for fs in run sys proc dev/pts dev boot/efi; do umount -l "$mnt/$fs"; done
umount "$mnt"
e2fsck -fy "${loop}p3" >/dev/null || true
losetup -d "$loop"
loop=

log "Compressing"
name=openring-server-$version.img.xz
xz -T0 -6 -c "$disk" > "$out/$name.partial"
mv "$out/$name.partial" "$out/$name"
(cd "$out" && sha256sum "$name" > "$name.sha256")
rm -f "$disk"
ls -l "$out/$name"
log "Finished in $(( ($(date +%s) - started) / 60 )) minutes"
