# 2. The server

**The easy way:** write the ready-made server image to a USB stick and start the PC from it. See [Ready-made images](0-easy-install.md). This page is the manual way, and the fallback.

The server runs OpenRing in Docker on Ubuntu Server. Once set up, it starts OpenRing by itself whenever it is switched on, so on event day you only plug it in.

This page uses a small office PC. A Raspberry Pi 5 can also be the server (see the end of this page), but that has not been tried yet.

Time needed: about an hour, most of it waiting.

## What you need

- The PC, with a keyboard and monitor for the first hour only.
- A USB stick of 8 GB or more (it will be wiped).
- A network cable to your home router, so the PC can download things during setup.
- Another computer to prepare the USB stick.

## 1. Make the installer stick

1. Download **Ubuntu Server**, the current LTS (long-term support) release, from [ubuntu.com/download/server](https://ubuntu.com/download/server).
2. Write it to the USB stick with [balenaEtcher](https://etcher.balena.io/) (Windows, macOS, Linux) or [Rufus](https://rufus.ie/) (Windows).

## 2. Set the PC to switch itself on

In the PC's firmware settings, turn on the option that starts the PC when power returns. Then plugging in the rack is all it takes to start the server, and it comes back by itself after a power cut.

- On a Dell OptiPlex: press **F2** at the Dell logo, then look under **Power Management** for **AC Recovery** and set it to **Power On**.
- On other makes, look for "AC power recovery", "Restore on AC power loss" or "After power failure".

While you are there, check the PC boots from USB (Dell: press **F12** at the logo for the boot menu).

## 3. Install Ubuntu Server

Boot from the USB stick and follow the installer. Choose:

- **Use the entire disk.** This wipes the PC.
- **Your name, server name and user name.** Call the server `openring`. Write the user name and password down and keep them with the kit.
- **Install OpenSSH server**: yes. It lets you look after the server from a laptop later.
- **Featured snaps**: none. In particular, do not tick Docker here: it is installed properly in the next step.

When it finishes, remove the stick and let it restart. Sign in with your user name and password.

## 4. Install Docker, git and the network name service

Type these one line at a time:

```
sudo apt update && sudo apt full-upgrade -y
sudo apt install -y git avahi-daemon
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh
sudo usermod -aG docker $USER
```

Then sign out (`exit`) and sign back in, so the last line takes effect. Check Docker works:

```
docker run --rm hello-world
```

`avahi-daemon` lets ring stations find the server by the name `openring.local` instead of a number. The Docker install script is Docker's own; [Docker's install guide](https://docs.docker.com/engine/install/ubuntu/) explains other ways if you prefer.

## 5. Download and start OpenRing

```
git clone https://github.com/MaceWindu42/hema-openring.git
cd hema-openring
docker compose up -d --build
```

While the repository is private, `git clone` asks you to sign in. GitHub no longer accepts your account password there: use a [personal access token](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens) with read access to the repository as the password.

The first build takes several minutes. When it is done:

```
docker compose ps
```

should show `openring` as `running` and, after a few seconds, `healthy`.

OpenRing now starts by itself whenever the server starts (the compose file says `restart: unless-stopped`, and Docker starts with the system).

## 6. First check

From another computer on the same network, open:

```
http://openring.local:3400
```

If that name does not open, find the server's number with `hostname -I` on the server and open `http://<that number>:3400` instead.

You should see the OpenRing setup page. **Do not fill it in yet** if this server is going to an event: do that on event day, or the evening before, with the real event name and code. To have a look now, fill it in with made-up values, then reset the server as shown below before the event.

## The secure address (optional)

OpenRing works fully at the plain address, `http://openring.local:3400`. A secure address, `https://openring.local` (or `https://` and the server's number), can run beside it. Today every page works the same at both; the secure address is for what browsers only allow on a secure address, which later versions will use: the scorekeeper page opening again with no connection, and the check-in page using a phone's camera. The ready-made server stick has it built in. This section sets up the same thing on a server you made by hand.

It uses [Caddy](https://caddyserver.com/), in its own container, in front of OpenRing. The first time Caddy starts, it makes a small certificate authority of its own, and from then on it makes a certificate for whatever address a browser used: one of the server's numbers, `openring.local` or `localhost`. When the server's number changes, the certificate follows by itself. Caddy renews everything by itself, with no internet; the authority's root lasts 10 years.

Caddy shares the server's own network (Docker's host network), so that it sees which of the server's numbers each browser used. That works on Linux, which this page uses. (Docker Desktop on Windows or macOS needs host networking turned on in its settings first.) Port 443 must be free on the server.

1. From `~/hema-openring`, start OpenRing with the `https` profile:

   ```
   docker compose --profile https up -d
   ```

   The plain address keeps working as before. Use the same command after updating, so Caddy keeps running.

2. If the server has a firewall, allow port 443 as well as 3400 (with ufw: `sudo ufw allow 443/tcp`).
3. Check it: `docker compose --profile https ps` shows `openring-caddy` running, and on another computer `http://openring.local:3400/certificate` shows a certificate and its fingerprint.
4. On each device that needs the secure address, open `http://openring.local:3400/certificate` (or with the server's number), download the certificate and follow the steps for that device on the page. Ring stations made from the ready-made card do this by themselves.

To check the fingerprint on the server itself:

```
openssl x509 -in caddy/public/openring-ca.pem -noout -fingerprint -sha256
```

**Keep the `caddy` folder** next to `docker-compose.yml`. It holds the certificate authority, and if it is deleted, Caddy makes a new one and every device has to trust the new one. Copy it along with `data` when you move the server. It also holds the authority's private key: anyone with that file could make certificates your devices would believe, so keep it as safe as the server itself.

Other ports: `OPENRING_HTTPS_PORT=8443 docker compose --profile https up -d` puts the secure address on port 8443; `OPENRING_PORT` changes the plain one, as before, and Caddy follows it.

A certificate that no device warns about, for a domain you own, is described in [The network: the secure address](3-network.md#the-secure-address-https). It is not built in.

## Where things are on the server

| What | Where |
|---|---|
| The app | `~/hema-openring` |
| Everything entered (the data file, logos, the sign-in secret) | `~/hema-openring/data` |
| Automatic copies made before an upgrade | `~/hema-openring/data/backups` |
| The secure address's certificate authority (with the `https` profile) | `~/hema-openring/caddy` |

## Useful commands

Run these from `~/hema-openring`.

| To | Type |
|---|---|
| See whether it is running | `docker compose ps` |
| See its log | `docker compose logs --tail 100` |
| Stop it | `docker compose stop` |
| Start it | `docker compose start` |
| Shut the server down safely | `sudo shutdown now` |
| Start again with nothing in it (for example after trying it out) | `docker compose down`, then `rm -rf data`, then `docker compose up -d` |

The last one deletes everything entered. Download a backup first if there is anything you want to keep (see [Updates and backups](8-updates-and-backups.md)).

## Looking after it from a laptop

With OpenSSH installed, you can type the commands above from a laptop on the same network instead of plugging in a keyboard:

```
ssh <your user name>@openring.local
```

Windows 10 and 11, macOS and Linux all have `ssh` built in.

## The spare drive

Make the spare drive the same way: fit it in the PC, repeat this page, then put the main drive back. If the main drive fails at an event, swap drives and restore the latest backup (see [Updates and backups](8-updates-and-backups.md)).

## Using a Raspberry Pi 5 as the server instead

Not tried yet. The same steps should work on **Raspberry Pi OS Lite (64-bit)**, written to an SD card or better a USB solid-state drive with [Raspberry Pi Imager](https://www.raspberrypi.com/software/): install git and Docker the same way, then clone and start. The first build is slow on a Pi. Report how it goes.

## Without Docker

To run OpenRing straight from the source instead, see [Without Docker](../DEVELOPING.md#without-docker). Docker is the recommended way, because it is the way that is tested.
