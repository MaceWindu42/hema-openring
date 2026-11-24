# The tools that build the Raspberry Pi ring station image with pi-gen.
# Used by installer/build.sh. Arm64 programs run through the binfmt
# emulation that Docker Desktop (or qemu-user-binfmt on Linux) provides.
FROM debian:trixie
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    coreutils quilt parted qemu-user-binfmt debootstrap zerofree zip dosfstools \
    e2fsprogs libcap2-bin grep rsync xz-utils file git curl bc gpg pigz xxd \
    arch-test bmap-tools kmod ca-certificates fdisk python3 libarchive-tools \
  && rm -rf /var/lib/apt/lists/*
