# A virtual PC for testing the OpenRing server stick: QEMU with UEFI
# firmware (with and without Secure Boot) and the classic BIOS.
FROM debian:trixie
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    qemu-system-x86 qemu-utils ovmf seabios socat curl xz-utils python3 imagemagick ca-certificates \
  && rm -rf /var/lib/apt/lists/*
