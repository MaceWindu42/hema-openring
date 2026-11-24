Ready-made images for HEMA OpenRing. How to use them, step by step: [the easy install guide](https://github.com/MaceWindu42/hema-openring/blob/main/docs/setup/0-easy-install.md).

| File | What it is |
|---|---|
| `openring-server-VERSION.img.xz` | **The server.** Write it to a USB stick with balenaEtcher or Raspberry Pi Imager. Start a PC from the stick to run OpenRing from the stick, or to install it on the PC's drive. HEMA OpenRing server (built on Debian). |
| `openring-ring-station-VERSION.img.xz` | **A ring station.** Write it to a Raspberry Pi's SD card with Raspberry Pi Imager. HEMA OpenRing ring station (built on Raspberry Pi OS). |
| `openring-ring-station-VERSION.rpi-imager-manifest` | Open this in Raspberry Pi Imager to write the ring station with Imager's Wi-Fi, name and user settings. |
| `openring-server-VERSION-amd64.tar.gz` | The app alone, to update a server you already have: put it on a USB stick and run `sudo openring-update`. |
| `*.sha256` | Checksums, to check a download is complete. |

The ring station image has never run on a real Raspberry Pi 5 or on the real touchscreen yet. Try it at a club night before an event depends on it.

Debian is a registered trademark of Software in the Public Interest, Inc. Raspberry Pi is a trademark of Raspberry Pi Ltd. These images are not made or endorsed by either.
