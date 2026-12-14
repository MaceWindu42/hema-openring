# 8. Updates and backups

## Backups

Everything entered for an event lives in one file on the server: `~/hema-openring/data/scoring.db`.

- **The easy way:** on the organiser desk, press **Download a backup copy** (Settings, Backup). Do this at every break and at the end, and copy the file to a USB stick. The Backup tab says when the last copy was downloaded, and Today reminds you once results have waited over an hour for one.
- **From the server:** stop the app, copy the whole `data` folder, start it again.

  ```
  cd ~/hema-openring
  docker compose stop
  cp -r data ~/openring-backup-$(date +%Y-%m-%d)
  docker compose start
  ```

The `data` folder also holds the uploaded logos, the access code for the website link if you use one, and the secret that signs people in. Keep backups somewhere private.

### Putting a backup back

**From the organiser desk** (the usual way): **Settings**, **Backup**, **Restore from a backup**.

1. Press **Choose a backup file** and pick the file (`openring-backup-DATE-TIME.db`). Nothing changes yet: the server checks the file and shows what is in it: the event's name and dates, when the backup was made, how many divisions, people and finished matches it holds, and its data version.
2. Read what will happen, then type the **current** event's code (the one on **Settings**, **Event**) and press **Restore this backup**.

The server then swaps the files itself, while it runs. Screens pause for a moment and carry on with the restored event by themselves; nothing needs a restart.

- **Everything on the server is replaced** by the backup. Anything entered after the backup was made is lost: results, people, check-ins and changes at the desk. If a ring is scoring a match, the desk says so: wait until it is finished.
- **A safety copy** of what was on the server is kept in the data folder, named `scoring-before-restore-DATE-TIME.db` (`/opt/openring/data` on the ready-made server stick). To go back to it, put it back the same way (copy it to a computer first) or with the commands below.
- **Organiser sign-ins** come from the backup. If your sign-in is in it unchanged you stay signed in. Otherwise (for example on a new server, or after a password change) sign in again with an organiser name and password from the backup: the desk lists the names before you confirm.
- **Screens** that had entered the code when the backup was made carry on by themselves. A screen that joined after it asks for the event code again: the backup's code, which the desk shows if it differs from the current one. On a different server every screen asks for the code once, unless `data/secret.key` was copied across too.
- The desk refuses a file that is not an OpenRing backup, a damaged one, and one made by a **newer** version of OpenRing than the server has (update the server first). A backup from an **older** version is fine: it is brought up to date as it is put back, as at any start, and the desk says so. Backups up to 200 MB are taken, far more than a big event needs.
- On a **new server** (for example the spare drive), set it up with any event name and code first and sign in: the backup replaces that event.

**At the server**, when the desk itself cannot start:

```
cd ~/hema-openring
docker compose stop
rm -f data/scoring.db-wal data/scoring.db-shm
cp /path/to/your/backup/scoring.db data/scoring.db
docker compose start
```

The `rm` line matters after a power cut: OpenRing keeps recent changes in two helper files next to the data file (`scoring.db-wal` and `scoring.db-shm`). After a clean stop they are empty, but after a power cut they may still hold changes for the old file, which would spoil the restored copy. On the ready-made server stick, the data folder is `/opt/openring/data` instead of `~/hema-openring/data`.

The backup holds the event code that was set when it was made. A screen that entered a different code, or that joined after the backup was made, asks for the code again. On a different server (for example the spare drive), also copy `data/secret.key` from a whole-folder backup (the desk's download holds only the data file), or every screen and the organiser will need to enter the code and sign in again.

## Updating OpenRing

### Do it at home, before an event

Update at home, a few days before an event, never in the hall:

- an update needs a few minutes in which every screen loses the connection;
- with internet at home, the server finds and downloads the update by itself, and the hall usually has none;
- if something is not right, there is time to go back or to ask for help.

An update never changes the event data. The server keeps a copy of the data file from before each update anyway (in `/opt/openring/backups`, the last five), and you can always go back to the version you had. Download a backup copy on the desk first all the same: it is quick.

Nothing about an update needs the internet at the event: once updated, the server and the ring stations carry on with no internet, as before.

### From the organiser desk (the ready-made server stick)

Connect the server to a network with internet (for example your home router, with a cable), then on the organiser desk open **Settings** and the **Updates** tab:

1. **Check for updates (needs internet).** The server asks the OpenRing release page for the newest version and shows what is new. With no internet it says so, and nothing else happens. The server also looks by itself once a day when it has internet, and its own screen then says "Update available".
2. **Install the update.** The server downloads it, checks it, keeps a copy of the event data, installs it and starts again. The tab shows each step. Every screen loses the connection for a minute or two and comes back by itself. If the new version does not start, the server goes back to the version it had by itself, and the tab says so.

The tab also shows this server's version, the version before the last update, and which ring stations have updated.

### From a USB stick, with no internet

1. On any computer with internet, download `openring-server-update-VERSION.tar.gz` from the [release page](https://github.com/MaceWindu42/hema-openring/releases/latest), and `SHA256SUMS` too if you like (the server then checks the file against it as well).
2. Copy them onto any USB stick, not the server's own stick, into the top folder or one folder down.
3. Plug the stick into the server. On the desk, **Settings**, **Updates**, press **Look on the USB stick**, then **Install this one** next to the version you want.

The server copies the file off the stick first, so the stick can be taken out once the tab says "Copied".

### From the server's own screen

Sign in on the server's screen (or over SSH) as `openring`:

| Command | What it does |
|---|---|
| `sudo openring-update --check` | Is there a newer version? Needs internet; with none it says so. |
| `sudo openring-update --install` | Download the newest version and install it. |
| `sudo openring-update` | Install the newest update file on a USB stick plugged in. |
| `sudo openring-update FILE` | Install that update file. |
| `sudo openring-update --back` | Go back to the version before the last update. |
| `sudo openring-update --channel` | Say whether the server offers releases only or test versions too. |
| `sudo openring-update --channel test` | Offer test versions too (not for events), then look. `--channel releases` goes back to releases only. |

### Test versions

Between releases there are test versions of the next one (such as 0.4.0-test.12), on the [releases page](https://github.com/MaceWindu42/hema-openring/releases) marked "Pre-release" and named "Test version ... (not for events)". They are for trying new features and sending feedback, never for event days. A server offers them only when **Settings**, **Updates**, **Which versions to offer** is set to **Also test versions**; then Check for updates and Install work as for a release. Any server also takes a test version's `openring-server-update-VERSION.tar.gz` from a USB stick, as above. Switching back to releases only never goes back to an older version by itself: the server stays on its test version until the next release comes out, or until you press **Go back to the previous version**. Only the newest five test versions are kept on the releases page. See [Trying test versions](../USER-GUIDE.md#trying-test-versions).

### How the ring stations follow

Ring stations never use the internet. Each server update carries the ring station update for the same version, and the server keeps it for the stations. Each station asks the server for it when it starts, and once an hour after that, but never while a match is running on it. From 0.4.0 on, a station also hears within a few seconds that the server holds a newer one and asks for it straight away (never more than once a minute); while a match is running on its ring it waits, and updates within a minute of the match ending. A newer one is fetched, checked against the OpenRing release key built into the station, and installed while the screen says "Updating this station". Then the station starts its screen again by itself, in about a minute.

So after updating the server, leave the stations switched on with the server running: stations from 0.4.0 on follow within a minute or two. Switch a station on 0.3.0 or older off and on again once (or wait up to an hour). The desk's **Ring stations** page shows each station's progress and has **Update now**, **Update all stations** and **Restart** (see [Updating, restarting and checking a ring station from the desk](../USER-GUIDE.md#updating-restarting-and-checking-a-ring-station-from-the-desk)); the Updates tab lists each station that has asked, with its version, and says which are still older.

If an updated station's screen fails to start twice in a row, the station goes back to the version it had by itself.

### Going back

- **The server:** **Go back to the previous version** on the Updates tab, or `sudo openring-update --back`. The app and the server's own files go back to the version before the last update. The event data stays as it is. Pressing it again goes forward again.
- **A ring station:** it goes back by itself if the new version does not start. To go back by hand, sign in on the station (with a keyboard, or over SSH if you set a user in Raspberry Pi Imager) and run `sudo openring-kiosk-update --back`.

A newer version may have changed the layout of the data file (it keeps a copy of the old file in `data/backups` when it does). The older version normally carries on with it. If it does not, put back the copy the update made, as described in [Putting a backup back](#putting-a-backup-back): it is in `/opt/openring/backups`, named after the version it was made before.

### What an update does

An update file holds a manifest, signed with the OpenRing release key, that lists each part with its SHA-256. Nothing in a file is used unless the signature matches the key built into the server and every part matches, so a damaged or changed download is refused and nothing changes. Then, in this order:

1. a copy of the data file goes to `/opt/openring/backups`;
2. the new app and Caddy (the secure address) are loaded into Docker and checked;
3. the server's own files (its scripts, settings for systemd and Docker Compose) are installed, and the ones in use kept for going back;
4. OpenRing and the secure address start again;
5. OpenRing must answer within five minutes, and the secure address too if it worked before. If not, everything from step 3 is put back as it was.

An update never changes the event data, the logos, the sign-in secret, the secure address's certificate authority (devices keep trusting the server) or the admin password.

### Installed by hand (git and Docker Compose)

```
cd ~/hema-openring
git pull
docker compose up -d --build
```

The new version upgrades the data file by itself when it starts. It saves a copy of the old file in `data/backups` first, and leaves the file untouched if the upgrade fails. Then open the desk and check the event is as you left it.

This is still an early version. Upgrades are tested one version to the next, but the layout of the data file may still change, so keep a backup from before every update.

## Updating the server's system

The OpenRing update brings OpenRing's own parts. Debian itself (the system under it) is updated separately, at home with internet, every few months and not in the week before an event. Sign in on the server's screen as `openring`:

```
sudo apt update && sudo apt full-upgrade -y
sudo reboot
```

OpenRing starts again by itself after the restart. This is never done by itself.

## Updating a ring station's system

Optional, and never done by itself. OpenRing's own parts on the station come from the server (above). Now and then, at home, a station can update Raspberry Pi OS: connect it to a network with internet (the station's Wi-Fi in `openring.txt` or Raspberry Pi Imager, or a cable), sign in with the user set in Raspberry Pi Imager, and run:

```
sudo apt update && sudo apt full-upgrade -y
sudo reboot
```
