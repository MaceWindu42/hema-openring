Ready-made images and update files for HEMA OpenRing. What is new: [the changelog](https://github.com/MaceWindu42/hema-openring/blob/main/CHANGELOG.md). How to use them, step by step: [the easy install guide](https://github.com/MaceWindu42/hema-openring/blob/main/docs/setup/0-easy-install.md), and for updating, [updates and backups](https://github.com/MaceWindu42/hema-openring/blob/main/docs/setup/8-updates-and-backups.md).

| File | What it is |
|---|---|
| `openring-server-VERSION.img.xz` | **The server.** Write it to a USB stick with balenaEtcher or Raspberry Pi Imager. Start a PC from the stick to run OpenRing from the stick, or to install it on the PC's drive. HEMA OpenRing server (built on Debian). |
| `openring-ring-station-VERSION.img.xz` | **A ring station.** Write it to a Raspberry Pi's SD card with Raspberry Pi Imager. HEMA OpenRing ring station (built on Raspberry Pi OS). |
| `openring-ring-station-VERSION.rpi-imager-manifest` | Open this in Raspberry Pi Imager to write the ring station with Imager's Wi-Fi, name and user settings. |
| `openring-server-update-VERSION.tar.gz` | **The update** for a server you already have, at home before an event. With internet, the organiser desk finds and installs it by itself (Settings, Updates). With no internet, put this file on a USB stick, plug it into the server and choose Update from a USB stick. The ring stations then update themselves from the server. Signed with the OpenRing release key. |
| `openring-ring-station-update-VERSION.tar.gz` | The ring station update alone. It is already inside the server update: ring stations fetch it from the server, never from the internet. |
| `openring-server-VERSION-amd64.tar.gz` | The app alone, for servers from before the update files: put it on a USB stick and run `sudo openring-update`. |
| `openring-status-screen-VERSION.bin` | The program for the optional status screen on the front of the server rack, written to the board at address 0. See [the status screen guide](https://github.com/MaceWindu42/hema-openring/blob/main/docs/setup/status-screen.md). |
| `openring-print-NAME.zip` | The 3D print files, one zip for each thing you own (a screen and Raspberry Pi, the ring numbers, the access point mount). Which one you need: [the 3D print files](https://github.com/MaceWindu42/hema-openring/blob/main/hardware/README.md). |
| `SHA256SUMS`, `*.sha256` | Checksums, to check a download is complete. |

The ring station has run on a real Raspberry Pi 4 with a Hosyond 7 inch screen and a TV, but never on a real Raspberry Pi 5, the Touch Display 2 or the Waveshare 10.1 inch screen. Try it at a club night before an event depends on it.

Debian is a registered trademark of Software in the Public Interest, Inc. Raspberry Pi is a trademark of Raspberry Pi Ltd. These images are not made or endorsed by either.
