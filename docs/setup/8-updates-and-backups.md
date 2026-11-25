# 8. Updates and backups

## Backups

Everything entered for an event lives in one file on the server: `~/hema-openring/data/scoring.db`.

- **The easy way:** on the organiser desk, press **Download a backup copy**. Do this during the day and at the end, and copy the file to a USB stick.
- **From the server:** stop the app, copy the whole `data` folder, start it again.

  ```
  cd ~/hema-openring
  docker compose stop
  cp -r data ~/openring-backup-$(date +%Y-%m-%d)
  docker compose start
  ```

The `data` folder also holds the uploaded logos, the access code for the website link if you use one, and the secret that signs people in. Keep backups somewhere private.

### Putting a backup back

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

Update at home before an event, never at the venue. Download a backup first.

```
cd ~/hema-openring
git pull
docker compose up -d --build
```

The new version upgrades the data file by itself when it starts. It saves a copy of the old file in `data/backups` first, and leaves the file untouched if the upgrade fails. Then open the desk and check the event is as you left it.

This is still an early version. Upgrades are tested one version to the next, but the layout of the data file may still change, so keep a backup from before every update.

## Updating the server's system

Every month or two, and not in the week before an event:

```
sudo apt update && sudo apt full-upgrade -y
sudo reboot
```

OpenRing starts again by itself after the restart.

## Updating the ring stations

Not needed for OpenRing itself: the pages always come from the server, so updating the server updates every screen. Update a Pi's system now and then at home:

```
sudo apt update && sudo apt full-upgrade -y
sudo reboot
```
