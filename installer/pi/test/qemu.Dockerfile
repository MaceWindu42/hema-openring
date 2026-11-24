# A generic arm64 virtual machine for starting the ring station image's own
# system. A Raspberry Pi 5 cannot be emulated, so this uses QEMU's "virt"
# machine and Debian's arm64 kernel (prepared by run-qemu-test.sh).
FROM debian:trixie
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    qemu-system-arm qemu-utils xz-utils e2fsprogs fdisk util-linux python3 socat \
    imagemagick openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
