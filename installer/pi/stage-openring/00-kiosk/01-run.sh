#!/bin/bash -e
# The OpenRing ring station: a kiosk that shows the scorekeeper page on the
# touchscreen and the scoreboard on the TV. See installer/README.md.

install -d "${ROOTFS_DIR}/usr/local/share/openring-kiosk"
install -m 755 files/openring-kiosk files/openring-kiosk-session files/openring-kiosk-boot files/openring-kiosk-helper "${ROOTFS_DIR}/usr/local/bin/"
install -m 644 files/waiting.html files/openbox-rc.xml files/VERSION "${ROOTFS_DIR}/usr/local/share/openring-kiosk/"
install -m 644 files/openring-kiosk-boot.service files/openring-kiosk-server.path files/openring-kiosk-server.service \
  files/openring-kiosk-clock.service files/openring-kiosk-clock.timer "${ROOTFS_DIR}/etc/systemd/system/"
install -d "${ROOTFS_DIR}/etc/systemd/system/getty@tty1.service.d"
install -m 644 files/getty-autologin.conf "${ROOTFS_DIR}/etc/systemd/system/getty@tty1.service.d/openring-kiosk.conf"
install -d "${ROOTFS_DIR}/etc/X11/xorg.conf.d"
install -m 644 files/99-openring-vc4.conf "${ROOTFS_DIR}/etc/X11/xorg.conf.d/"
install -d "${ROOTFS_DIR}/etc/systemd/journald.conf.d"
install -m 644 files/journald-openring.conf "${ROOTFS_DIR}/etc/systemd/journald.conf.d/openring.conf"

# The settings file on the card's FAT partition, readable from any computer.
install -m 644 files/openring.txt "${ROOTFS_DIR}/boot/firmware/openring.txt"

# The touchscreen, and a quiet screen at start-up.
cat files/config-txt >> "${ROOTFS_DIR}/boot/firmware/config.txt"
if ! grep -q consoleblank "${ROOTFS_DIR}/boot/firmware/cmdline.txt"; then
  sed -i '1 s/$/ consoleblank=0 logo.nologo vt.global_cursor_default=0/' "${ROOTFS_DIR}/boot/firmware/cmdline.txt"
fi

on_chroot << 'EOF'
if ! id openring-kiosk >/dev/null 2>&1; then
  adduser --system --group --home /var/lib/openring-kiosk --shell /bin/bash openring-kiosk
fi
usermod -aG video,render,input,audio openring-kiosk
systemctl enable openring-kiosk-boot.service
systemctl enable openring-kiosk-server.path
systemctl enable openring-kiosk-clock.timer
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
