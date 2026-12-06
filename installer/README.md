# Building the ready-made images

This folder builds the two images that let a club set up OpenRing by writing one file to a USB stick or an SD card, and the signed update files that bring a server and its ring stations up to date later without writing them again:

| Image | File | Built on |
|---|---|---|
| HEMA OpenRing server (built on Debian) | `installer/out/openring-server-VERSION.img.xz` | Debian 13 (trixie), amd64 |
| HEMA OpenRing ring station (built on Raspberry Pi OS) | `installer/out/openring-ring-station-VERSION.img.xz` | Raspberry Pi OS Lite (64-bit), trixie |
| Server update | `installer/out/openring-server-update-VERSION.tar.gz` | The same files as the server image |
| Ring station update | `installer/out/openring-ring-station-update-VERSION.tar.gz` | The same files as the ring station image |

VERSION is the `version` in `package.json`. Both images carry it, and the organiser desk shows it at the bottom of the page.

How people use the images is in [the easy install guide](../docs/setup/0-easy-install.md). This page is for whoever builds them.

## What you need

Docker, and nothing else: Docker Desktop on Windows or macOS, Docker Engine on Linux. About 40 GB of free disk space and a good internet connection for the first build. On Windows, run the commands in Git Bash.

## Build

From the repository folder:

```
sh installer/build.sh pc        # the PC server stick image, and both update files
sh installer/build.sh pi        # the Raspberry Pi ring station image
sh installer/build.sh all       # both
sh installer/build.sh bundles   # only the update files, from what a pc build left
```

The update files are signed (see [Signing the updates](#signing-the-updates)). A build on your own computer signs them with a test key it makes the first time, in `installer/out/signing/test-release.key` (git-ignored, never committed), and the images it builds trust that key; when `installer/release-key.pub` is in the repository they trust the release key as well. To sign with the release key instead, set `OPENRING_SIGNING_KEY_FILE` to the key file.

Everything runs in containers named `openring-...`. The build containers are privileged (they need loop devices) and run with a filter, `installer/no-global-sync.json`, that turns the whole-machine `sync()` call into a no-op: some tools in the builds (debootstrap, sgdisk) call it, and inside Docker Desktop it can wait forever on Docker Desktop's own file sharing. To work on the PC scripts without rebuilding the Debian system each time, set `OPENRING_REUSE_SYSTEM=1`. Download caches are kept in the Docker volumes `openring-pc-cache` and `openring-pi-cache`, so later builds are quicker. To start completely fresh: `docker volume rm openring-pc-cache openring-pi-cache`.

Times and sizes are in [Sizes and build times](#sizes-and-build-times) below.

Nothing in `installer/out/` is ever committed (it is git-ignored).

## The PC server image

`installer/pc/build.sh` runs in the `openring-pc-builder` container. It:

1. builds the OpenRing app image for `linux/amd64` from this repository (`openring-server:VERSION`) and saves it with `docker save`, because there is no registry yet, and saves Caddy's official image (`linux/amd64`, the version named in the `https` profile of `docker-compose.yml`) for the secure address the same way;
2. builds a complete Debian 13 system with `mmdebstrap` from Debian's own archive and Docker's official Debian repository (`packages.txt`). apt checks every package against the Debian archive keys, and the script checks Docker's key fingerprint;
3. adds the OpenRing files from `installer/pc/rootfs`;
4. loads the app image into the new system's own Docker data folder (`/var/lib/docker`), by starting the new system's own `dockerd` in a chroot with the new system's `/etc/docker/daemon.json`, so the layout is exactly what the stick's Docker expects. That file pins Docker's classic `overlay2` storage on ext4 (not the containerd image store that Docker 29 uses by default, which 0.1.0 used because its `daemon.json` set no storage), which keeps everything in one folder and the layers stored once. A throwaway container then checks the image (the `node` user and `/app/server.js` must be there), and its ID goes in `/var/lib/openring/image-checked`. No network and no firewall rules are set up for this; Docker's identity and network state are removed afterwards, so each server makes its own. The stick then needs no app file of its own. Caddy's image is loaded the same way and checked with a throwaway container that must run `caddy version`;
5. makes a GPT disk image (BIOS boot, EFI, and the system), installs GRUB for UEFI (with Secure Boot, through Debian's signed shim and GRUB) and for older BIOS computers, and compresses it with xz.

### Why a disk image and not an installer ISO

The stick has to do two jobs: **run OpenRing straight from the stick**, keeping event data on it, and **install OpenRing on a computer's drive**. A disk image does both with one system:

- Running from the stick is simply a normal Debian system on an ext4 partition, with journaling, so it survives power cuts like an installed one. On first start it grows to fill the stick.
- Installing to a drive copies that same system to the drive, Docker's data folder with the app included, and makes the drive start by itself. It needs no network, because everything is already on the stick, and nothing is loaded on the drive's first start. A fresh install takes no containers from the stick (Compose makes a new one).
- "Copy everything on this stick to this computer's drive" is the same copy with the event data and Docker's images included, so a club can start on the stick and move to a drive later.

An ISO with the Debian installer could only install; running from it would have needed a second, live system with its own way of keeping data.

### The start menu

```
Run OpenRing from this USB stick (nothing on this computer is changed)    <- chosen after 15 seconds
Install the OpenRing server on this computer's drive (erases it)
Copy everything on this stick to this computer's drive (erases it)
```

Leaving the menu alone runs from the stick, which changes nothing on the computer. Choosing an install entry is the one confirmation. The installer then shows which drive it will erase (its make, size and name) and counts down 20 seconds, so it can still be stopped by switching off. It never installs to the stick it started from or to any USB device, and if the computer has no other drive of 16 GB or more it says so in plain words and changes nothing.

After installing, it asks for the stick to be taken out and restarts by itself when it is (or after two minutes). On UEFI computers the drive is also put first in the start order.

### What is on the server

| What | Where |
|---|---|
| OpenRing's Compose file and version | `/opt/openring/compose.yaml`, `/opt/openring/.env`, `/opt/openring/VERSION` |
| Event data, logos, the sign-in secret | `/opt/openring/data` |
| The secure address (Caddy): its Compose file, Caddyfile and `caddy-run` | `/opt/openring/https` |
| Caddy's folder: this server's certificate authority, and its root certificate for the app (`public/openring-ca.pem`) | `/opt/openring/caddy` |
| The app image | In Docker (`/var/lib/docker`), put there when the image is built |
| App files to load if Docker ever loses the app image (empty on a new stick) | `/opt/openring/images` |
| Scripts | `/usr/local/sbin/openring-*`, `/usr/local/lib/openring/common.sh` |
| The public keys updates must be signed with | `/usr/local/lib/openring/release-key.pub` (and `test-key.pub` on a build made with a test key) |
| The server's own files, as an update sees them | `/usr/local/lib/openring/system-files` (which files), `/usr/local/lib/openring/enabled-units` (which units are on) |
| A copy of the data file from before each update (the last 5) | `/opt/openring/backups` |
| The version before the last update, for `--back` | `/var/lib/openring/versions/previous` |
| The ring station update the stations fetch | `/opt/openring/station-updates` |
| The desk's update requests, and what the updates did | `/opt/openring/requests` (the app may write here), `/opt/openring/update-status` (the app reads) |

- **Name**: `openring`, announced by avahi as `openring.local`. Wired network cards ask for an address (systemd-networkd) and fall back to a 169.254 address when there is no router.
- **Start-up**: `openring-setup.service` grows the stick and makes the admin password the first time, and checks Docker has the app image named in `.env`. An image not yet checked on this server (its ID is not in `/var/lib/openring/image-checked`) is checked with a throwaway container that must find the `node` user and `/app/server.js`. Only if the image is missing or damaged is it removed and loaded from a file in `/opt/openring/images`, checked again, and loaded once more if it is still damaged (what a load cut short by switching off left behind can spoil the first try). If that fails too, setup fails with a plain sentence for the screen. `openring-update` checks a loaded image the same way before it switches to it. Then `openring.service` runs `docker compose up -d`. The Compose file also says `restart: unless-stopped`, so Docker restarts the app if it ever stops. Both together: systemd makes sure it starts at boot even after someone ran `docker compose stop`, and Docker looks after crashes.
- **Docker repair**: a power cut while Docker writes can damage one of its small record files so that `dockerd` stops at once at every start (seen in the VM test after the power was pulled during a load: a damaged build cache file). When `docker.service` fails after its own three tries, `openring-docker-repair.service` (through `OnFailure=` in `/etc/systemd/system/docker.service.d/openring-repair.conf`) clears the records Docker or Compose rebuild (build cache, networks, the volume list, the containers and their layers), starts Docker again and then OpenRing. It runs at most once per start. App images and `/opt/openring/data` are not touched.
- **Ports**: 3400 (the plain address, the app itself) and 443 (the secure address, Caddy).
- **Screen**: `openring-console` writes `/etc/issue` every 10 seconds. At the top, whatever the state, it shows every address the computer has with the port (`Server address: http://192.168.1.23:3400   (also http://openring.local:3400)`), or that it has none yet. Below it, once the secure address answers with the server's own certificate, the same addresses as `https://`, where devices get the certificate (`http://...:3400/certificate`) and the first 8 pairs of its SHA-256 fingerprint; while OpenRing runs and the secure address does not answer, one line saying so. Below that it says, most important first: that the stick (or drive) has a problem, when the system has become read-only or the kernel logged I/O errors on it (written straight to the screen if `/etc/issue` cannot be written); that something went wrong, with "restart once, and if it comes back write the stick again or try another stick", only when `openring-setup` or `openring.service` failed or nothing moved on for 30 minutes; "Setting up for the first time. This can take up to 20 minutes on a slow USB stick. Do not switch off.", with what `openring-setup` is doing (from `/run/openring/setup-step`) and the minutes since the computer started; "OpenRing is running"; "OpenRing keeps stopping" with the same restart advice, when Docker has restarted the container three times or more and it does not answer; or "OpenRing is starting". The app's entrypoint also stops with a plain message if the image has no `node` user, instead of a puzzling `setpriv` error.
- **Quiet start**: the kernel runs with `loglevel=3` (on the stick's menu and in `/etc/default/grub` on a drive), so harmless firmware warnings such as `DMAR: [Firmware Bug]` or `SGX disabled` stay off the screen. They are still in the journal. Critical messages still show; ordinary disk errors do not, but `openring-console` looks for them itself.
- **Admin user**: `openring`, in the `sudo` and `docker` groups. Each server makes its own random password on first start, shows it on the server's own screen, and requires it to be changed at the first sign-in; after that the screen stops showing it. Changing it asks for the current (first-time) password again, then the new one twice. `pam_unix` is set to `minlen=8` in `/etc/pam.d/common-password` (its `obscure` checks in Debian 13 only refuse the same password again), and `pam_echo` explains the steps before the prompts and explains a wrong current password, which PAM otherwise only reports as "Authentication token manipulation error" (texts in `/usr/local/lib/openring/password-*.txt`). There is no shared default password. SSH keys and the machine identity are also made on first start, never baked into the image.
- **Offline**: nothing waits for the internet at start-up, and nothing needs it.
- **Updates**: see [Updates](#updates) below.

### The status screen

An optional e-paper screen on the front of the server rack, on a small ESP32 board plugged into a USB port, that always shows the server's address (see [The status screen](../docs/setup/status-screen.md)). On the server:

- `openring-status-screen.service` runs `openring-status-screen` at low priority. OpenRing does not depend on it; it is wanted by `openring.service` as well as `multi-user.target`, so an update, which restarts `openring.service`, starts it with no restart of the computer. With no board it only looks for one every 10 seconds.
- The board is found by a udev rule, `/usr/local/lib/openring/openring-status-screen.rules` (USB id `303a:1001`), as `/dev/openring-status`. The service copies the rule into `/run/udev/rules.d` when it starts and asks udev to look again at boards already plugged in, because an update may not write `/etc/udev`.
- It sends one JSON line on every change, every 30 seconds, at once when a board appears, and `off` when it stops. The address comes from `openring_addresses` (the same as the screen above the sign-in prompt, 169.254 addresses last), the state from `/run/openring/console-state` (which `openring-console` writes every 10 seconds), checked against `/api/server-health`, which also gives the version and the event's distance from UTC (kept in `/var/lib/openring/status-screen-offset` for when OpenRing is not answering). A write gives up after 5 seconds and never makes a file.
- The board's program is built by `firmware/status-screen/build.sh` (run by `build.sh pc`) and kept on the server at `/usr/local/lib/openring/openring-status-screen.bin`, in the stick image and in the server update.

`sh installer/pc/test/status-screen-test.sh` tests all of this with a pretend board, network and OpenRing in a container, including that every file is on the update's list and in the update.

### The secure address (https)

`openring-https.service` starts Caddy after OpenRing, as a separate Compose project (`/opt/openring/https`, project `openring-https`, container `openring-caddy`), so that if Caddy fails the app and port 3400 carry on. Its Caddyfile and `caddy-run` are copied from `docker/https/` in the repository, the same files the `https` profile of `docker-compose.yml` uses:

- **The certificate authority.** Caddy's `tls internal` makes a local certificate authority the first time it starts, in `/opt/openring/caddy/data` (root valid 10 years; the intermediate lasts 7 days and each address's certificate 12 hours, all renewed by Caddy with no internet). The image carries an empty folder, so every server makes its own: no two servers share a key, and no key is ever in a published image.
- **Certificates on demand.** Caddy uses the computer's own network (`network_mode: host`) and on-demand TLS. A browser that asks for a name gets a certificate for that name; one that asks by number sends no name, and Caddy makes the certificate for the address the connection arrived at, so a changed address needs nothing. Caddy first asks itself (`http://127.0.0.1:3409/allowed`, only on the loopback) whether the name is allowed: numbers, `localhost`, names with no dot, and names ending `.local`, `.lan`, `.home.arpa`, `.internal` or `.localdomain`. Anything else is refused, so nobody can fill the folder with certificates for made-up names. HTTP/3 is off, and Caddy's admin interface is off.
- **The root certificate for devices.** `caddy-run` starts Caddy and copies the root certificate (public) to `/opt/openring/caddy/public/openring-ca.pem` whenever it changes. The app has that folder read-only at `/certificate`, and serves it at `/certificate` (a page with steps for each kind of device and the fingerprint), `/certificate/openring-ca.crt` (DER, `application/x-x509-ca-cert`) and `/certificate/openring-ca.pem`. The private key stays in Caddy's own folder, which the app cannot see.
- **Install and copy.** "Copy everything" takes `/opt/openring/caddy` along, so devices that trust the stick trust the drive. A fresh install leaves it behind, and the drive makes its own authority at its first start, as a new server should; every device then has to trust the new one. An update (`openring-update`) never touches Caddy's folder, so the authority stays.
- **Clocks.** A certificate is only good from the moment it is made. The server keeps the PC's clock (and sets it from the internet when there is some); ring stations set theirs from the server's (below). A PC whose clock is badly wrong gives certificates that devices with the right time refuse.

### Updates

How people use them is in [Updates and backups](../docs/setup/8-updates-and-backups.md#updating-openring). Ring stations update from the server, never from the internet, and updates are meant for home, before an event.

**The update files.** `installer/make-bundles.sh` (run by `installer/build.sh` in the PC builder container) makes them from the same files as the images:

- `openring-server-update-VERSION.tar.gz`: `manifest`, `manifest.sig`, `app-image.tar.gz` (the app image, as `docker save` gives it), `caddy-image.tar.gz`, `system.tar.gz` (the server's own files: every file in `installer/pc/rootfs` that `/usr/local/lib/openring/system-files` names, the Caddyfile and `caddy-run`, and the public keys) and `station-update.tar.gz` (the ring station update below);
- `openring-ring-station-update-VERSION.tar.gz`: `manifest`, `manifest.sig` and `kiosk.tar.gz` (the kiosk's files, from the same list the image is built from, `installer/pi/stage-openring/00-kiosk/files/kiosk-layout`, with its version and the public keys).

The manifest is plain text: `openring-update 1`, then `kind server` or `kind ring-station`, `version`, `min-from` (the oldest version it can update: 0.1.1, the first with update files), `built`, for a server the two image names, and one `part SHA256 NAME` line per part. `manifest.sig` is its Ed25519 signature, made and checked with `openssl pkeyutl -rawin` (openssl is already on both images; Debian 13's `signify-openbsd` would have been a new package).

**Installing one on the server.** `openring-update` (see its `--help`) runs from a copy of itself, because it may replace itself, and one at a time (a lock in `/run/openring`). With an update file, from a path, a URL, the newest on a USB stick, or the release page (`--install`, which reads `https://api.github.com/repos/MaceWindu42/hema-openring/releases/latest` with no sign-in and also checks the download against the release's `SHA256SUMS`), it:

1. checks the signature against `/usr/local/lib/openring/release-key.pub` (or `test-key.pub`), that it is a server update, not older than this server, that this server is at least `min-from`, that the file holds exactly the parts named, and each part's SHA-256. Anything wrong: nothing changes, and it says what;
2. keeps this version (`.env`, `https/.env`, `VERSION` and a tar of the server's own files) in `/var/lib/openring/versions/rollback`;
3. copies the data file to `/opt/openring/backups` with `VACUUM INTO` inside the app's container (as the app's user), or copies the files when OpenRing is not running;
4. loads the app and Caddy images and checks them (the app with the usual throwaway container, Caddy by running `caddy version`);
5. installs the server's own files: every entry of `system.tar.gz` must be a plain file named by the update's own `system-files`, and in a place an update may write (never `.env`, `data`, `caddy`, `images`, `backups` or the shared folders), each written as a new file and renamed over the old one; then `systemctl daemon-reload` and turns on the units in `enabled-units`;
6. writes `.env`, `https/.env` and `VERSION`, restarts `openring.service` and `openring-https.service`, and waits for OpenRing to answer with the new image (five minutes, `OPENRING_UPDATE_WAIT` in the tests), and for the secure address if it answered before.

If step 5 or 6 fails, the version kept in step 2 is put back (files the update added are removed, its units turned off) and started, and it says so. On success it becomes `versions/previous`, which `--back` returns to (and `--back` again returns forward); the ring station update is unpacked into `/opt/openring/station-updates` (the newest only, after checking its own signature); and images that are neither in use nor kept for `--back` are removed. The app image file alone (`openring-server-VERSION-amd64.tar.gz`) still works from the command line for servers made before update files, changing only the app.

**The desk.** The app runs in a container and cannot run the host's updater. The organiser desk (Settings, Updates) asks through one narrow door: `/api/desk/updates` (organiser sign-in, same site only) accepts only `check`, `install`, `usb-list`, `usb-install` with the number of a file the last `usb-list` found, and `back`, and writes `action=...`, `id=...` and at most `file=NUMBER` to `/opt/openring/requests/request` (renamed into place). That folder, owned by the app's user (1000), is the only one the app can write. `openring-update-request.path` sees the file and runs `openring-update --request` as root, which reads at most 300 bytes of a plain file (not a link), keeps only letters, digits, `=` and `-`, removes it, and does only those five things. What it does is written to `/opt/openring/update-status` (root's, read-only in the app): `status.json` (the step, the state and the end of the log), `server.json`, `check.json` and `release.json` (the last look, with the release notes) and `usb.json`. The desk reads them every 2 seconds while the server works. A desk request may only install update files.

**Looking for a newer version.** `openring-update-check.timer` runs `openring-update --auto-check`, which asks GitHub at most once in 20 hours and gives up quietly at once with no internet (as at an event). The server's screen then says "Update available: OpenRing X". The desk's Check for updates asks at once.

**Ring stations.** The server offers its ring station update at `/station-update/manifest`, `/station-update/manifest.sig` and `/station-update/kiosk.tar.gz`, on the plain address and the secure one, with no sign-in (they are public, and signed). The station adds `?station=NAME&version=V`, which the app keeps for the desk (in memory and in `station-versions.json` beside the data file, never in it), and the answer says in `X-OpenRing-Busy` whether a match has started and not finished on a ring that a scorekeeper page at the station's address has scored in the last three minutes. See [Updates from the server](#updates-from-the-server) for the station's side.

### Signing the updates

The update files are signed with an Ed25519 key. Its private half is a GitHub Actions secret, `OPENRING_RELEASE_SIGNING_KEY`, and its public half is `installer/release-key.pub`, committed, and built into the server image (`/usr/local/lib/openring/release-key.pub`) and the ring station image (`/usr/local/share/openring-kiosk/release-key.pub`). The release workflow stops at once, with a plain message, if the secret is missing, if `installer/release-key.pub` is missing, or if they do not match.

To set it up, once, on a computer with `openssl` and the GitHub command line (`gh`), signed in to the repository, from the repository folder (Git Bash on Windows):

```
openssl genpkey -algorithm ed25519 -out openring-release.key
openssl pkey -in openring-release.key -pubout -out installer/release-key.pub
gh secret set OPENRING_RELEASE_SIGNING_KEY --repo MaceWindu42/hema-openring < openring-release.key
git add installer/release-key.pub
git commit -m "The release key's public half, for signed updates"
```

Then keep `openring-release.key` somewhere safe and private, off the repository folder (a password manager, or a USB stick in a drawer), and delete it from the computer. Never commit it. Anyone with it can make updates every OpenRing server and station will install. Losing it only means a new key: servers and stations built before then would then need their stick or card written again once, or an update signed with the old key that carries the new public key.

Images built before `installer/release-key.pub` existed trust only the test key they were built with.

### Testing it in virtual PCs

```
sh installer/pc/test/run-vm-tests.sh                   # all of them
sh installer/pc/test/run-vm-tests.sh stick install     # some
```

QEMU runs in the `openring-qemu-test` container, with KVM when Docker offers it. The `slow` test slows the virtual stick's writes to a cheap USB 2 stick's (3 MB/s and 80 writes a second, with QEMU's `block_set_io_throttle`, after the first start) and runs `installer/pc/test/slow-load.py` against it for 4 minutes: three ring stations (scorekeeper, scoreboard, and the TV window asking which ring), an overview and the desk, first at the pages' usual pace and then following the server's suggested pace (`X-Poll-Ms`). It passes when 99% of requests answer within 1 second and none takes over 3. It also times single-row commits on the slowed stick with `synchronous` FULL and NORMAL. The figures go to `installer/out/vm-slow-results.txt`. `OPENRING_VM_IMAGE=/work/installer/out/OTHER.img.xz` runs the tests on another image, for example an older build kept to compare against; `OPENRING_SLOW_MINUTES`, `OPENRING_SLOW_PHASES` (`plain`, `hints`) and `OPENRING_SLOW_BPS_WR` / `OPENRING_SLOW_IOPS_WR` change the load and the speed. OpenRing inside the virtual PC is forwarded to `http://localhost:18401` on this computer while a test runs. Screenshots of each virtual screen go to `installer/out/vm-*.png`. The virtual disks are deleted afterwards. See `installer/pc/test/vm-test.sh` for what each test checks. The secure address is checked in the `stick` test (https by `openring.local` and by number, port 443 forwarded to 18443 inside the test container, each answering with a certificate from the root that `/certificate` offers; the page shows the fingerprint and offers the download; plain http still works; the same authority after a clean restart and a power cut), in `update` (the screen shows the secure address, where to get the certificate and the start of the fingerprint; the same authority after `openring-update`), in `install` (a new authority of its own) and in `copy` (the stick's authority). The `update` and `interrupted` tests sign in over SSH and run `installer/pc/test/vm-screen-check.sh` inside the virtual PC (from a second virtual USB stick) to put the server into each state the screen describes; `interrupted` pulls the power twice during a load and damages Docker's records on purpose. The app file for `interrupted` is `installer/out/cache/openring-server-VERSION-amd64.tar.gz`, which `sh installer/build.sh pc` makes.

The `bundle` test checks updates. `run-vm-tests.sh` first makes update files signed with this computer's test key (the one the image trusts) into `installer/out/test-bundles`: a good one (`VERSION-update-test`, the same app under a new name), and from it, with `installer/pc/test/make-test-bundles.sh`, a tampered one (its manifest changed after signing), a damaged one (a part changed), a properly signed one that puts OpenRing on another port so it never answers (`VERSION-update-test2`), and their `SHA256SUMS`. On a second virtual USB stick, they are used to check: the desk's Updates tab (it needs the organiser sign-in, sees the server's version and the ring station update, says there is no internet when asked to look, finds the four files on the stick, refuses anything but its actions and a file number, and the request file is taken away); the ring station route (manifest, signature checked with the release key, files matching, also over https, the station's version listed on the desk); `--check` with no internet; "Update available" on the screen; the tampered and damaged files refused with nothing changed; the good file installed (the data file copied first, the new app and version, the version before kept, the event and the certificate authority kept, the new ring station update offered); the broken one undone by itself (the old version and Compose file back, OpenRing answering with the event); `--back`; and installing from the USB stick and going back from the desk, the file checked against the `SHA256SUMS` beside it.

## The Raspberry Pi ring station image

`installer/pi/build.sh` runs [pi-gen](https://github.com/RPi-Distro/pi-gen), the tool that builds Raspberry Pi OS itself, at the release tag of the current Raspberry Pi OS (64-bit) (`PI_GEN_REF` in the script), in the `openring-pi-builder` container. Arm64 programs run through the binfmt emulation that Docker Desktop provides (on Linux, install `qemu-user-binfmt`, or let the GitHub workflow's `docker/setup-qemu-action` do it). It builds stages 0 to 2 (Raspberry Pi OS Lite, with cloud-init so Raspberry Pi Imager's settings work), then `installer/pi/stage-openring`.

pi-gen rather than rpi-image-gen: pi-gen is what builds the official image, so the result is Raspberry Pi OS with the same first-start behaviour, cloud-init set-up and Imager support. rpi-image-gen is newer and aimed at custom products, wants a Raspberry Pi as the build computer, and is not formally supported in containers.

### What the stage adds

- A minimal X11 stack (no desktop): Xorg, openbox, Chromium, `unclutter-xfixes`, `xdotool`, `wmctrl`, `xinput`.
- A system user `openring-kiosk` that signs in by itself on the first screen (`getty@tty1` autologin) and runs `startx` with `openring-kiosk-session`. No sign-in prompt, no desktop, no panels, no update pop-ups, screen blanking off, pointer hidden until a mouse moves.
- `openring-kiosk`, the script that puts each page on its screen (below).
- `openring-kiosk-boot.service`, which reads `openring.txt` from the card's FAT partition at every start.
- `openring-kiosk-update`, `openring-kiosk-update.path` and `openring-kiosk-trial.service`, for updates from the server (below), and the release key's public half in `/usr/local/share/openring-kiosk/release-key.pub`.
- `openring-kiosk-helper`, a small Python program the kiosk starts as its own user, listening on 127.0.0.1:3499 only, that saves a server address typed on the waiting page (below) and what is chosen on the station settings screen, and asks the server for the station's settings; `openring-kiosk-server.path`, which writes a typed address into `openring.txt` as root; and `openring-kiosk-settings.path`, which applies settings from the desk or the screen as root (see [Settings from the desk or the station's own screen](#settings-from-the-desk-or-the-stations-own-screen)).
- `station-settings.html`, the station's own settings screen, by touch alone.
- An openbox shortcut, Ctrl+Alt+S, that opens the server address page.
- `certutil` (`libnss3-tools`) and `openssl`, for trusting the server's certificate in the browser's own list (below), and `openring-kiosk-clock.timer`, which sets the station's clock from the server's every minute while it has no internet time.
- The touchscreen's lines in `config.txt`, written by `openring-kiosk-boot --config-txt` from the default `openring.txt` (the Waveshare 10.1-DSI-TOUCH-A), and again at every start from the card's own (below).
- The system log kept in memory (`Storage=volatile`).

### Why X11 and not Wayland

Raspberry Pi OS now uses the labwc Wayland desktop. Under Wayland a program cannot place its own windows; only the compositor can, through window rules that match a window's title or app id when it first appears. Chromium's windows share one app id, and a page's title is not known when the window appears, so telling "the scorekeeper window" from "the scoreboard window" would be guesswork. With X11 the kiosk script finds each window by the name Chromium gives it (below), moves it to the right screen and makes it full screen there, and `xrandr` and `xinput map-to-output` turn the touchscreen to landscape and keep touches on the touchscreen. All of that can also be tested on an ordinary Linux computer, which a Pi 5 cannot be.

### How the screens are chosen

Every 3 seconds `openring-kiosk` reads `xrandr --current`:

| Screens connected | Touchscreen shows | TV shows |
|---|---|---|
| DSI screen with a touch device, and HDMI TV | `/start` (the scorekeeper page) | `/board` (follows the ring chosen on the touchscreen) |
| Touchscreen only | `/start` | |
| TV only (an overview station) | | `/start` (choose "Overview screen" once with a mouse) |

Both windows are windows of one Chromium with one profile (`/var/lib/openring-kiosk/browser`), so `/board` shares the touchscreen's sign-in and follows its ring. Until a ring is chosen, `/board` says it is waiting for the station to choose its ring, and to enter the code and tap the ring on the touchscreen.

The kiosk tells the windows apart by name. Each kind of window opens the waiting page through its own link in `/tmp/openring-kiosk`: `openring-main.html` (the scorekeeper page, or `/start` on a TV-only station), `openring-board.html`, `openring-settings.html` (the server address page) and `openring-updating.html`. Chromium names an app window after its page's path (its X11 `WM_CLASS`, for example `tmp_openring-kiosk_openring-board.html`) and keeps that name when the page moves on to the server, so the kiosk finds the window it just opened with `xdotool search --classname` and moves that one. Up to 0.3.0 every window had the same name and the kiosk took the first new browser window after opening a page, so any other browser window appearing at that moment (a pop-up or a dialog of Chromium's own) could be taken for the scorekeeper page or the scoreboard and put on the wrong screen. If a later Chromium stops naming windows this way, the kiosk waits 10 seconds and then takes the new window as before, and says so in its log ("does not name its windows by page").

When a TV is plugged in later, the scoreboard opens on it. When it is unplugged, the scoreboard window closes, so it cannot land on top of the scorekeeper page. The scorekeeper window is only closed by the script when the server address changes (below); entries still waiting are kept in the browser profile for the old address. A window that stops being full screen is put back. While the server cannot be reached, each window shows a local "Looking for the OpenRing server" page that opens the real page as soon as the server answers.

Before the browser starts (whenever it is not already running), the kiosk removes `SingletonLock`, `SingletonSocket` and `SingletonCookie` from the profile. Chromium writes the computer's name into them, so a station renamed after the image was built (by Imager or `openring.txt`), or switched off while the browser ran, would otherwise be told "The profile appears to be in use by another Chromium process ... on another computer". The kiosk is the profile's only user.

### The waiting page and the server address

Every few seconds the kiosk writes `/tmp/openring-kiosk/station.js` (in memory, and only when it changes): the station's own IPv4 addresses with "Wi-Fi" and the network's name or "cable", the server address in use, and whether that address is a number on a different /24 network from every address the station has. The waiting page reads it and shows "This station: ..." and, when the networks differ, "The server is on a different network from this station. Put both on the same network, or check the address."

After 20 seconds without the server, the page shows a **Server address** box with the current address, which has the keyboard, and a line of help above it; Enter saves. Under the box are keys of its own (digits, letters, `.`, `:`, `-` and `/`, with Clear, Delete and Save), so the address can be typed by touch alone: a key types at the cursor (replacing the address while it is still selected) and never takes the cursor out of the box. While they show, the rest of the page is made smaller so it all fits on a 1280x720 screen. They are not shown with a changed certificate (below), which needs a keyboard anyway. Ctrl+Alt+S (an openbox shortcut that leaves a request file for the kiosk) opens the same page over the scorekeeper page at any time, for a station that found the wrong server; pressed again, or **Close** on the page (`POST /close` to the helper, as **Not now** does), it closes it. Opening it that way needs a keyboard; by touch, the station settings screen (below) has the same server address step. The page is a local file and cannot save anything itself, so `openring-kiosk-helper` does it, which was chosen over other ways for being small and easy to check:

- it listens on 127.0.0.1 only, runs as the kiosk's user, and accepts one thing: `POST /server` with a random token the kiosk makes at each start (in `station.js`, which only local pages can read; a page from a server cannot) and the address, with `Host: 127.0.0.1:3499` (so a web page cannot reach it under another name);
- it accepts `192.168.1.10`, `192.168.1.10:3400`, a name, or a whole `http://` or `https://` address, fills in `http://` and `:3400`, drops any path, and refuses anything else with a reason for the screen;
- it saves the result in `/var/lib/openring-kiosk/server-address`, which counts before `openring.txt`; an empty box removes it.

The kiosk sees the new address within 3 seconds and opens its pages again there. `openring-kiosk-server.path` sees the file change and runs `openring-kiosk-boot --save-server` as root, which checks the address again and writes it into `openring.txt`'s `server=` line, so the card stays the truth. At the next start, if `openring.txt` holds a different address from the one last written there, someone changed the card by hand on a computer, and the card wins: the typed address is forgotten.

### Settings from the desk or the station's own screen

A station's settings (Wi-Fi, server address, touchscreen model and connector, which screen is the touchscreen, rotation, TV on or off, name) can be changed from the organiser desk's **Ring stations** page, or by touch on the station's own settings screen, as well as in `openring.txt`. Every way ends in `openring.txt`, which stays the record.

**The station asks the server.** `openring-kiosk-helper`, started by the kiosk with `--poll`, asks `POST /api/station/poll` every 5 seconds (the server may suggest another pace), at the address the kiosk uses: the secure one with the certificate the station trusts, when it has one, else the plain one. The first time, it makes an id and a random key (`/var/lib/openring-kiosk/station-id`, mode 600); the server keeps the id and a SHA-256 of the key, and answers only a station with that key as that station. It sends the station's version, name, addresses, Wi-Fi network, server address, screens, touch devices and settings (from `station.js`, which the kiosk writes; never a password), the number of the last change it collected (`got`) and what came of the last change (`result`). The answer may hold a numbered change from the desk (`settings`, in `openring.txt`'s own words), the event code's hash, and `openSettings`.

**A change from the desk.** The server keeps it in the Station table (`src/lib/server/stations.ts`), except a Wi-Fi password, which it keeps in memory only and forgets as soon as the station says it has the change (or when it restarts, and then the desk says to type it again). The helper checks the change by `openring.txt`'s rules; a server address it saves itself (the kiosk's `server-address`, which `openring-kiosk-server.path` writes into `openring.txt`, after telling the old server it has the change), and the rest it leaves in `/var/lib/openring-kiosk/settings-wanted` (mode 600) for root. It tells the server at once that it has the change.

**Applying it, as root.** `openring-kiosk-settings.path` sees the file and runs `openring-kiosk-boot --apply-settings`. Root trusts nothing from the kiosk's user: the file must be a plain file (not a link) of at most 4 KB; it is copied and removed at once (it may hold a password); every line must be a setting `openring.txt` has, with a value its rules allow, or nothing at all is changed. Each setting is then applied and written into `openring.txt` with the value given to `awk` through the environment (so a Wi-Fi name with any characters is safe), keeping the file's other lines and its Windows line endings; a Wi-Fi password only ever as `(saved)`. `/run/openring-kiosk.conf` is written again, and the kiosk, which reads it again whenever it changes, sets the screens up again with no restart. A new touchscreen model or connector goes into `config.txt` as at start-up, and the station restarts once, last. What came of it is left in `/var/lib/openring-kiosk/settings-result` (id, ok, a sentence), which the screen shows and the helper reports.

**Wi-Fi never strands a station.** OpenRing's own NetworkManager connections are `openring-wifi` (the station's own), `openring-wifi-old` (the one before, kept to go back to) and `openring-wifi-new` (added, not connected yet); one set up some other way (Raspberry Pi Imager's `preconfigured`) is never touched. A new network is added as `openring-wifi-new` with priority 20 and no autoconnect, beside the one in use. Not in range: autoconnect is turned on and the station stays where it is, joining it by itself later (NetworkManager prefers it). In range: it is tried at once (45 seconds). If it fails (a wrong password), it is removed and the connection the station was on is brought back up. From the desk, if the server answered before the change and does not answer on the new network within 40 seconds, the station goes back too. Only once the new one has connected does it become `openring-wifi`, the one before `openring-wifi-old`, and the old one before that is removed; `openring-kiosk-boot --clock` (every minute) and every start look for a new one that has connected by itself. A station whose card names a Wi-Fi and has none of OpenRing's connections yet (its first start) simply adds it as `openring-wifi`, as before.

**The settings screen** is `station-settings.html`, a local page like the waiting page, opened by the kiosk as its own kind of window (`openring-station.html`, so it is found by name) over the scorekeeper page on the touchscreen, or on the TV of a station without one, full screen. It is opened through the helper (`POST /station/open`, with the token): by the **Station settings** button on the waiting page, or when the server's answer says `openSettings`. A page served by the server (the start page, and the scorekeeper page while no match is on, show a small **Station settings** button only when the server says their address is a ring station's) cannot reach the helper, which only answers pages that know the token in `station.js`, and cannot open a file on the station either; so it asks the server (`POST /api/station/open-settings`), which marks the stations at the page's own address, and the station opens the screen the next time it asks, within 5 seconds. The screen never scrolls: each step (Wi-Fi network, name, password, country, server address, touchscreen, screens, confirm) shows all its buttons at once, with a large Back and Close and, where something is typed, the box above its own keys (letters, capitals, numbers and every symbol a password can hold). It is made for 800x480 and checked at 1280x720, 1280x800, 720x1280 and 800x1280.

**The event code.** Changing anything on the station's screen needs the code of the event the station last joined. The server gives the station a salted PBKDF2-SHA256 hash of it (100,000 rounds, a salt per station) once a screen admitted with the current code has been heard from at the station's address, and the helper keeps it in `/var/lib/openring-kiosk/event-code`. The helper checks a typed code against it (no spaces, capitals, as the server does), with no server needed, and waits a minute after five wrong codes. A station that has never joined an event has no hash, and its settings need no code; showing its status never does. The hash is not secret from the station's own user, so a short code could be guessed from it with time: it keeps passers-by out, as the event code does for scoring.

### The secure address on a station

The kiosk opens its pages at the server's secure address (`https://SERVER`) once it trusts the server's certificate, and at the plain one otherwise. It looks every 10 seconds, or every 60 while on the secure address:

- **First contact.** It fetches `/certificate/openring-ca.pem` over the plain address. If the station trusts no server certificate yet, it adds this one to Chromium's own list (`certutil -A -d sql:$HOME/.pki/nssdb -t C,,`, named "HEMA OpenRing server"), keeps a copy in `/var/lib/openring-kiosk/ca/trusted.pem`, and starts the browser again (it reads the list when it starts) with the pages at the secure address. This is trust on first use: the station believes the first OpenRing server it reaches on the scoring network. Anyone who can answer as that server on the scoring network at that moment could be believed instead; the scoring Wi-Fi's password is what keeps them out.
- **Which address.** The secure address is used while it answers (curl, with the trusted certificate and the usual public ones, so a real certificate for a domain works too). If it stops answering while the plain one works, the plain one is used after three looks in a row, or at once when the server offers a new certificate. If neither answers, nothing changes. Each change opens the pages again; entries waiting in the scorekeeper page stay in the browser profile under the address they were made at, and are sent when the pages next open there.
- **A changed certificate.** If the server offers a different certificate from the trusted one, the kiosk never trusts it by itself. It uses the plain address, logs both fingerprints, and opens the server address page over the scorekeeper page with "The server's certificate has changed" and both fingerprints (from `station.js`). Pressing Enter on a keyboard (the page only counts a click with no pointer, so a tap does not) sends the new fingerprint to `openring-kiosk-helper` (`POST /certificate`, with the token), which leaves it in `/tmp/openring-kiosk/ca-accept`. The kiosk trusts it only if it is the certificate the server offers at that moment, replaces the old one in the browser's list, and opens the pages at the secure address again. "Not now" (`POST /close`) closes the page; it shows again at the next start, and Ctrl+Alt+S shows it at any time.
- **The clock.** A Pi with no internet and no clock battery starts with the time it last saw, possibly days behind, and would refuse certificates made since. `openring-kiosk-boot --clock`, every minute from `openring-kiosk-clock.timer`, reads the `Date` line of the server's answer over the plain address and sets the clock when it differs by more than a minute, unless the clock is already set from the internet (`timedatectl`'s NTPSynchronized).
- **Addresses.** The box and `openring.txt` accept `https://` addresses; the plain address is then the same host on port 3400.

### Updates from the server

The station never fetches anything from the internet. Its own files (the kiosk scripts, the waiting page, the helper, the systemd units, the openbox settings) come from the server:

- **Asking.** At start-up, and every hour after the server has answered (every minute before), the kiosk asks `GET /station-update/manifest?station=NAME&version=V` over the plain address. A manifest for a newer version (`sort -V`) is checked against `release-key.pub` (and `test-key.pub` on a test build) with `openssl pkeyutl -verify -rawin`; then, unless the answer says `X-OpenRing-Busy: yes`, `kiosk.tar.gz` is fetched and checked against the manifest's SHA-256, and the three files are left in `/var/lib/openring-kiosk/update` with a `ready` mark. A window over the touchscreen (the waiting page with `updating=1`) says "Updating this station".
- **Installing, as root.** `openring-kiosk-update.path` sees the mark and runs `openring-kiosk-update --apply`. The kiosk's user is not trusted: the files are copied to root's own folder (`/var/lib/openring-kiosk-updates`) and checked again there (signature, a ring station update, newer than the station, `min-from`, SHA-256), and every entry of `kiosk.tar.gz` must be a plain file in one of the kiosk's own places (`/usr/local/bin/openring-kiosk*`, `/usr/local/share/openring-kiosk`, the `openring-kiosk-*` units, its getty, X and journald settings). The files in use are kept in `previous/`, the new ones written as new files and renamed into place, systemd reads its units again and turns on those in `enabled-units`, and the screen session is started again (`loginctl terminate-user openring-kiosk`, then `getty@tty1` again). If root refuses an update, it says why in `/var/lib/openring-kiosk-updates/result` and the kiosk carries on.
- **On trial.** `openring-kiosk-trial.service` waits up to 4 minutes for the new kiosk to write its version into `/tmp/openring-kiosk/started`, which it does after 30 seconds of running. If it does not, the session is started once more; after two failed starts, the previous files are put back and the session started again. A power cut during the trial carries on at the next start. `sudo openring-kiosk-update --back` goes back by hand.

Raspberry Pi OS itself is not updated by this: see [Updating a ring station's system](../docs/setup/8-updates-and-backups.md#updating-a-ring-stations-system).

### The touchscreen model

Three kinds of DSI touchscreen are supported, chosen with `screen=` in `openring.txt`:

| `screen=` | Screen | Overlay | Panel | On its side |
|---|---|---|---|---|
| `waveshare-10.1` (default) | Waveshare 10.1-DSI-TOUCH-A | `vc4-kms-dsi-waveshare-panel-v2,10_1_inch_a` | 800x1280 | 1280x800 |
| `rpi-touch-2-7` | Raspberry Pi Touch Display 2, 7 inch | `vc4-kms-dsi-ili9881-7inch` | 720x1280 | 1280x720 |
| `rpi-touch-7` | The original Raspberry Pi 7 inch display, and copies of it (for example Hosyond's 7 inch DSI screen) | `vc4-kms-dsi-7inch` | 800x480 | 800x480 already: `touchscreen_rotation=normal` |
| `auto` | An official Raspberry Pi screen, found by the firmware | none (`display_auto_detect=1`) | | |

Sources: the overlays' entries in Raspberry Pi's [overlay README](https://github.com/raspberrypi/linux/blob/rpi-6.12.y/arch/arm/boot/dts/overlays/README) and their `.dts` files; Raspberry Pi's [Touch Display 2 page](https://www.raspberrypi.com/documentation/accessories/touch-display-2.html) (the overlay, `,dsi0` for port 0, which cable goes to a Pi 5 and to a Pi 4); [Waveshare's 10.1-DSI-TOUCH-A page](https://www.waveshare.com/wiki/10.1-DSI-TOUCH-A).

The overlays drive DSI1 and its I2C bus (`i2c_csi_dsi`) unless given `dsi0`. On a Pi 5, DSI1 is the connector marked CAM/DISP 1 and DSI0 is CAM/DISP 0. A Pi 4 has one display connector, DISPLAY, which is DSI1, so the same line suits both; they only differ on connector 0, which a Pi 4 does not have. `screen_connector=0` therefore writes the line with `,dsi0` under `[pi5]` and without it under `[pi4]`. With a named screen the lines also set `display_auto_detect=0` (after Raspberry Pi OS's own `display_auto_detect=1`, so it wins), so the firmware loads only the overlay named, never one it guesses.

The overlays' own `rotation` parameter is not used. As for the Waveshare, the kiosk turns the picture with `xrandr --rotate` (`touchscreen_rotation=`, `right` by default) and ties the touch device to the touchscreen with `xinput map-to-output`, which turns the touches with it; the Touch Display 2's touch controller is a Goodix GT911 ("Goodix Capacitive TouchScreen"), and the original 7 inch display's, and its copies', an FT5x06 ("10-0038 generic ft5x06 (79)" or similar, with no "touch" in its name). The kiosk finds touch devices by what they are, not by their names: in `xinput list --long`, a pointer whose classes include direct touch ("Touch mode: direct"); a pointer with "touch" in its name counts as well. Up to 0.3.0 it only searched the names, so the ft5x06 was missed: with `touchscreen=auto` the station found no touchscreen at all, and with the screen named in `touchscreen=` the touches were never tied to it and spanned the TV as well. Every touch device found is tied to the touchscreen with `xinput map-to-output`, also when `touchscreen=` names the screen, again whenever the screens or the touch devices change, and the kiosk's log names each device and the screen it was tied to. `pick_touch` takes any connected `DSI-*` output with a touch device, whatever its number (a Pi 5 may call DSI1 `DSI-2`) and its size.

**Applying it.** `config.txt` is read by the firmware before Linux starts, so a change needs one restart. At every start `openring-kiosk-boot` (before `getty@tty1`, so before the screen session) works out the lines from `screen=` and `screen_connector=`, and if the block between `# ---- HEMA OpenRing touchscreen: start ----` and `... end ----` at the end of `config.txt` differs, writes it (a new file renamed over the old, then `sync`) and runs `systemctl --no-block reboot`. It restarts only when the overlay lines that this model of Pi uses changed (`[all]` and `[pi4]` or `[pi5]`, from `/proc/device-tree/model`), and at most once for the same setting (`/var/lib/openring-kiosk/screen-restarted`), so a card that cannot be written never restarts in a loop. An unknown `screen=` leaves `config.txt` alone, with a warning in the journal. Cards from the first builds have three lines under `# ---- HEMA OpenRing ring station ----` and no end mark: they are replaced by the marked block with no restart, since the overlay is the same, and a line given `,dsi0` by hand keeps connector 0.

**The scorekeeper page at 1280x720.** At 7 inches the panel has about 210 pixels per inch against about 150 for the 10.1 inch, so the same CSS sizes come out about 30% smaller. The page is not scaled up for it (a `--force-device-scale-factor` would scale the TV's window too, both being windows of one browser, and leave even less room); instead a screen 720 pixels tall or less gets a compact layout (see `src/components/scorekeeper/Scorekeeper.tsx`). `node scripts/scorekeeper-720.mjs URL` checks it against a fresh server.

### openring.txt

On the card's FAT partition (`bootfs`), readable from any computer. It holds the server address (default `http://openring.local:3400`), optional Wi-Fi name, password and country (for when Imager's settings were not used; the password is moved into NetworkManager at the next start and replaced by `(saved)`), an optional station name, the touchscreen model and connector (above), and the touchscreen settings. Each setting is explained by a comment inside the file.

### Raspberry Pi Imager

Imager 2 only offers its settings (Wi-Fi, station name, user, SSH) for an image when an OS list says how the image is customised. For a file chosen with "Use custom" it assumes the image cannot be customised. So the build also writes `openring-ring-station-VERSION.rpi-imager-manifest`, a one-entry OS list with `"init_format": "cloudinit-rpi"` (what current Raspberry Pi OS trixie images use) and the image's download address on the GitHub release. Opening it in Imager offers the image with the settings. That download address only works for a public release; while the repository is private, use "Use custom" and put the Wi-Fi in `openring.txt` instead.

### Power cuts and SD card wear

The scorekeeper page keeps entries that have not reached the server in the browser profile, so the root file system stays an ordinary read-write ext4 (with its journal), never a read-only overlay. To spare the card: the system log is kept in memory, the browser cache is in `/tmp` (a RAM disk on trixie), `noatime` is set by Raspberry Pi OS, and the kiosk writes one small log file per start. After a power cut the kiosk tells Chromium its last run ended normally, so no "restore pages" bubble appears. Use a good A2-rated card of a known brand.

### Testing it

```
sh installer/pi/test/run-tests.sh
```

runs shellcheck on every installer script, the unit and update tests (below) and the window placement test: Xvfb with a virtual screen split into a 1280x800 "touchscreen" and a 1920x1080 "TV", with openbox and Chromium as on the Pi and a stand-in server. It checks that each page lands on its screen, that a TV unplugged and plugged back in is handled, that a window taken out of full screen is put back, the TV-only and touch-only cases, and the waiting page. Part 4b opens a stray window of the same browser just before the scoreboard, and checks that the kiosk still finds the scoreboard by its name and puts it on the TV. The test image installs Debian's Chromium of the day it is built (`OPENRING_PI_TEST_IMAGE=name` builds and uses another image, for keeping one with an older Chromium beside it). Part 7b does the same with a 1280x720 touchscreen called `DSI-2` beside the TV, like a Touch Display 2 on its side (screenshot `installer/out/test-touch-display-2.png`). A screenshot goes to `installer/out/test-two-screens.png`.

`unit-test.sh` also finds touch devices in made-up `xinput list --long` texts (an ft5x06 with direct touch and no "touch" in its name, a mouse, a keyboard, a Goodix touchscreen with a keyboard of the same name, a pointer named for touch, and none), checks `touchscreen=auto` takes a DSI screen with the ft5x06, and that every touch device is tied to the touchscreen with a pretend `xinput`, also when `touchscreen=DSI-1` is named. It checks the touchscreen's lines in `config.txt` on a copy of Raspberry Pi OS's own: the build's lines for the default (the Waveshare, `display_auto_detect=0`, the rest kept), no change and no restart on an ordinary start, `rpi-touch-2-7` from a file saved with Windows line endings (the Touch Display 2's line, the Waveshare's gone, the block there once, one restart and none after it), `screen_connector=0` (`,dsi0` under `[pi5]`, the plain line under `[pi4]`, a restart on a Pi 5 and none on a Pi 4), never two restarts for the same setting, `rpi-touch-7` (on both connectors), `auto`, an unknown name left alone, and the first builds' lines replaced with no restart (keeping a hand-made `,dsi0`).

`unit-test.sh` also checks the station settings: the helper's requests from the settings screen (open and close, no code needed before an event was joined, the right code in any capitals and spacing, a wrong code, a minute's wait after five, a change left for root with mode 600, refusals with a reason for anything outside `openring.txt`'s rules, a server address alone saved for the kiosk, a password never in its log); `station.js` as JSON with the screens, touch devices, networks in range and settings; the poller against a stand-in server (its id and key, the status with no password, a change from the desk left for root and reported as collected at once, a new server address used after that, the event code's hash kept, the settings screen opened, a change against the rules reported as not used); and root applying settings with a pretend `nmcli` (`installer/pi/test/fake-nmcli.sh`): a new Wi-Fi in range joined, Imager's network kept, the password in neither `openring.txt`, the journal nor the result; a wrong password and a network where the server does not answer both going back to the network the station was on; a network out of range kept and later made the station's own; only the oldest of OpenRing's networks removed, after the new one connected; eight kinds of bad value refused with nothing changed, a file too long and a link refused; new screen settings in `openring.txt` (keeping Windows line endings), the kiosk's settings and `config.txt`, with one restart; a new name; the card's own Wi-Fi at the first start, and a card naming a network that does not connect; and `tv=off`.

Neither these tests nor QEMU can show a DSI panel: whether the firmware loads the overlay, the panel lights, the touch controller answers and the picture and touches turn the right way can only be checked on a real Pi with the real screen.

The placement test ends with the secure address in the real browser: a stand-in server with a throwaway certificate authority (`installer/pi/test/make-ca.sh`) offers its root certificate on its plain address and answers on its secure one. The station must trust it on first contact and open both pages at the secure address with no certificate warning (the secure server is asked for `/start` and `/board`, which a browser showing a warning never does); then, with a second authority on the same server, show the new certificate by itself and use the plain address, not trust it by itself, and after Enter open the pages at the secure address again with the new one. Screenshots go to `installer/out/test-https.png` and `installer/out/test-https-changed.png`.

`installer/pi/test/update-test.sh` checks the station's updates with a stand-in server and a pretend station (a folder with the kiosk's files): a newer update signed with the release key is fetched and the station reports its version; the same version, another key's signature, a damaged download and any update while the server says a match is running here are left alone; root refuses an update signed with another key or not at all, the same or an older version, files that do not match the manifest, a file outside the kiosk's places and a link, and installs a good one, keeping the old files; a new kiosk that starts stays, one that fails twice is replaced by the old files, byte for byte, and `--back` works. The placement test's last part shows "Updating this station" in the real browser (screenshot `installer/out/test-updating.png`).

Before the placement test, `installer/pi/test/unit-test.sh` checks the plain and secure forms of an address, trusting on first contact, a changed certificate (not trusted, the plain address, both fingerprints in `station.js`), accepting only the offered fingerprint, the browser's list holding only the new one afterwards, falling back to the plain address after three looks, the helper's new requests, and the clock (set when a day behind, left alone within a minute or with internet time). It also checks the address tidying (good and bad addresses), the station's addresses and the different network hint with made-up network commands, `station.js`, the profile marks being removed only while the browser is not running, the helper (wrong token, another Host, GET, a bad address, a good one, clearing) and `openring-kiosk-boot` writing the address into `openring.txt` and letting a hand-edited card win. The placement test also presses Ctrl+Alt+S, types a second stand-in server's address and Enter, and checks the pages open again there. Then, with no keyboard (part 5c), it starts the station at an address where nothing answers, waits for the box and its keys, types the right address by clicking the keys only and taps Save, checks the pages open there, and closes the page again with a click on **Close** (screenshot `installer/out/test-server-keys.png`). To find the keys it asks the test's browser where they are through a debugging port (`installer/pi/test/key-places.py`), which only the test's browser has, then clicks them with `xdotool`.

The placement test's part 10 checks the station settings screen: `installer/pi/test/settings-fit.py` shows every step, and each layer of its keys, in a headless Chromium at 800x480, 1280x720, 1280x800, 720x1280 and 800x1280, and fails on anything that scrolls, a button or line off the screen or cut off, a button under 48 pixels tall, or a box under its keys (pictures of the 800x480 steps go to `installer/out/test-settings-800x480-*.png`). Then, on an 800x480 touchscreen with a TV, all by clicks: **Station settings** on the waiting page opens the screen full screen, a touchscreen model and the TV are chosen and saved; the stand-in server's answer opens it over the scorekeeper page; the event code and a new Wi-Fi are typed on its keys; and `tv=off` added to the kiosk's settings takes the scoreboard off the TV with no restart.

`sh installer/pi/test/run-qemu-test.sh` starts the built image's own system in a generic arm64 virtual machine (QEMU `virt`, with Debian's arm64 kernel, since a Pi 5 cannot be emulated) to check that cloud-init applies Imager-style settings, that `openring.txt`'s Wi-Fi is saved and its password removed, and that the kiosk starts by itself, shows the waiting page and opens `/start` on the screen named as the touchscreen. It takes about 30 minutes, almost all of it emulation. In the test copy only, Chromium runs as one process without its sandbox or the graphics card, because under emulation its helper processes start too slowly to connect in time. QEMU shows no second screen without a display window, so the TV side is left to the placement test. `OPENRING_QEMU_KIOSK=tree` runs the working tree's `openring-kiosk` in a copy of the built image instead of the image's own, to try a change to the kiosk with Raspberry Pi OS's own Chromium without building the image again. The test also checks that the kiosk never had to fall back to taking any new window (see How the screens are chosen).

**The ring station image has never run on a real Raspberry Pi 5 or on the real Waveshare touchscreen.**

## Releases

`.github/workflows/installers.yml` builds both images when a tag like `v0.2.0` is pushed (it must match `package.json`), and attaches them to a GitHub Release, along with both signed update files, the app image alone for servers made before update files, the Imager manifest, a `.sha256` for each, and one `SHA256SUMS` made from those. It needs the signing key secret (see [Signing the updates](#signing-the-updates)) and checks it first. It can also be run by hand from the Actions tab, which leaves a draft release named "Test build ..." to inspect and then delete. Do that before every tag: see "Making a release" in [DEVELOPING](../docs/DEVELOPING.md#making-a-release).

## Sizes and build times

Measured on a 12-core Windows 11 PC with 16 GB of memory and Docker Desktop:

| Image | Download (.img.xz) | Written | Build time |
|---|---|---|---|
| PC server stick | 390 MB (0.1.1) | 2.4 GB, grows to fill the stick on first start | About 8 minutes with the download caches filled, about 20 the first time |
| Raspberry Pi ring station | 837 MB | 4.5 GB, grows to fill the card on first start | About 2 hours 50 minutes, almost all of it arm64 emulation (about 45 minutes of that was a changelog step the stage now removes, so expect a little over 2 hours) |

The PC tests take about 50 minutes with KVM. The ring station placement test takes about 10 minutes.

## What was tested

See [docs/TESTING.md](../docs/TESTING.md#ready-made-images).
