#!/bin/bash -e
# Bring every package up to date here, before pi-gen measures the system
# to size the image. pi-gen's own last step (export-image/02-set-sources)
# also runs a dist-upgrade, but inside an image already sized for what was
# installed, with about 20% spare. If Raspberry Pi publishes a big update
# (a new Chromium, say) while the build runs, that step unpacks the old and
# new copies side by side and fills the image. Upgrading here means the
# size includes the new packages and the last step has little or nothing
# left to do.
apt-get update
apt-get -y dist-upgrade --auto-remove --purge
apt-get clean
