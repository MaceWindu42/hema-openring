HEMA OpenRing server

  compose.yaml      how OpenRing is started (Docker Compose)
  .env              which version of the app runs
  VERSION           this server's version
  data/             everything entered: the data file, logos, the sign-in secret
  images/           the app images this server can load
  https/            the secure address (https): Caddy, started after OpenRing
  caddy/            Caddy's folder, with this server's certificate authority.
                    Never delete it, or every device must trust a new one.
  backups/          a copy of the data file from before each update (the last 5)
  station-updates/  the ring station update the stations fetch from this server
  requests/         where the organiser desk asks for updates
  update-status/    what the updates did, for the organiser desk

Useful commands (sign in as openring first):

  sudo systemctl status openring     is it running?
  sudo docker logs --tail 100 openring
  sudo systemctl status openring-https    is the secure address running?
  sudo docker logs --tail 100 openring-caddy
  sudo openring-update --check       is there a newer version? (needs internet)
  sudo openring-update --install     install it (needs internet)
  sudo openring-update               update from a USB stick
  sudo openring-update --back        go back to the version before the last update
  sudo openring-reset-password       a one-time code to reset a forgotten organiser
                                     password (also on this screen from the sign-in
                                     page: Forgot the password?)
  sudo poweroff                      shut down safely

Update at home before an event, not in the hall. See openring-update --help.

Devices trust the secure address from http://THIS-SERVER:3400/certificate.
