#!/bin/sh
# Starts the app as an ordinary user, not as the administrator.
#
# The data folder is shared with the computer running Docker. On Linux and on
# a Raspberry Pi that folder may have been created by the administrator, so
# it is handed to the app's user first. On Windows and macOS this step does
# nothing and is not needed.
set -e

if [ "$(id -u)" = "0" ]; then
  mkdir -p "$DATA_DIR"
  chown -R node:node "$DATA_DIR" 2>/dev/null || true
  exec setpriv --reuid=node --regid=node --init-groups "$@"
fi

exec "$@"
