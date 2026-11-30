#!/bin/bash -e
# The OpenRing ring station: a kiosk that shows the scorekeeper page on the
# touchscreen and the scoreboard on the TV. See installer/README.md.

# The kiosk's own files, from the same list as the ring station update
# (installer/make-bundles.sh), so an updated station has what a new one has.
grep -v '^#' files/kiosk-layout | while read -r source target mode; do
  [ -n "$source" ] || continue
  install -D -m "$mode" "files/$source" "${ROOTFS_DIR}${target}"
done
# The version, and the public keys an update must be signed with (put in
# files/ by installer/pi/build.sh).
install -m 644 files/VERSION files/*.pub "${ROOTFS_DIR}/usr/local/share/openring-kiosk/"
# Root's own folder for installing updates and going back.
install -d -m 755 "${ROOTFS_DIR}/var/lib/openring-kiosk-updates"

# The settings file on the card's FAT partition, readable from any computer.
install -m 644 files/openring.txt "${ROOTFS_DIR}/boot/firmware/openring.txt"

# The touchscreen's lines in config.txt, for the screen named in
# openring.txt (the Waveshare 10.1-DSI-TOUCH-A unless changed there). The
# same script rewrites them at every start from the card's openring.txt.
OPENRING_TXT=files/openring.txt OPENRING_CONFIG_TXT="${ROOTFS_DIR}/boot/firmware/config.txt" \
  sh files/openring-kiosk-boot --config-txt
# A quiet screen at start-up.
if ! grep -q consoleblank "${ROOTFS_DIR}/boot/firmware/cmdline.txt"; then
  sed -i '1 s/$/ consoleblank=0 logo.nologo vt.global_cursor_default=0/' "${ROOTFS_DIR}/boot/firmware/cmdline.txt"
fi

on_chroot << 'EOF'
if ! id openring-kiosk >/dev/null 2>&1; then
  adduser --system --group --home /var/lib/openring-kiosk --shell /bin/bash openring-kiosk
fi
usermod -aG video,render,input,audio openring-kiosk
# openring-kiosk-boot.service, the server address and clock helpers, and
# the ring station updates (see enabled-units).
while read -r unit; do systemctl enable "$unit"; done < /usr/local/share/openring-kiosk/enabled-units
# The built-in account has a random password from the build; lock it.
passwd -l pi >/dev/null 2>&1 || true
# A kiosk shows no package change notes, and filling their database at the
# end of the build fetches changelogs one by one, which takes a very long
# time under arm64 emulation.
apt-get purge -y apt-listchanges >/dev/null 2>&1 || true
EOF

install -m 644 files/kiosk-profile "${ROOTFS_DIR}/var/lib/openring-kiosk/.profile"
on_chroot << 'EOF'
chown openring-kiosk:openring-kiosk /var/lib/openring-kiosk/.profile
EOF
