HEMA OpenRing server

  compose.yaml   how OpenRing is started (Docker Compose)
  .env           which version of the app runs
  data/          everything entered: the data file, logos, the sign-in secret
  images/        the app images this server can load
  https/         the secure address (https): Caddy, started after OpenRing
  caddy/         Caddy's folder, with this server's certificate authority.
                 Never delete it, or every device must trust a new one.

Useful commands (sign in as openring first):

  sudo systemctl status openring     is it running?
  sudo docker logs --tail 100 openring
  sudo systemctl status openring-https    is the secure address running?
  sudo docker logs --tail 100 openring-caddy
  sudo openring-update               update from a USB stick (see openring-update --help)
  sudo poweroff                      shut down safely

Devices trust the secure address from http://THIS-SERVER:3400/certificate.
