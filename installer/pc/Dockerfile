# The tools that build the PC server stick image. Used by installer/build.sh.
FROM debian:trixie
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    mmdebstrap ca-certificates curl gnupg debian-archive-keyring \
    gdisk fdisk dosfstools e2fsprogs mtools util-linux xz-utils pigz rsync \
    grub-efi-amd64-bin grub-pc-bin \
  && rm -rf /var/lib/apt/lists/*
