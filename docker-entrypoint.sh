#!/bin/sh
# Starts the app as an ordinary user, not as the administrator.
#
# The data folder is shared with the computer running Docker. On Linux and on
# a Raspberry Pi that folder may have been created by the administrator, so
# it is handed to the app's user first. On Windows and macOS this step does
# nothing and is not needed.
set -e

if [ "$(id -u)" = "0" ]; then
  # The image always has this user. If it is missing, the image is damaged
  # (for example a load into Docker was cut short), and nothing below would
  # work: say so plainly instead of failing with a puzzling message.
  if ! id node >/dev/null 2>&1; then
    echo "OpenRing cannot start: this copy of the OpenRing app is damaged (it has no 'node' user)." >&2
    echo "Load the app image again, or on a server stick, write the stick again." >&2
    exit 78
  fi
  mkdir -p "$DATA_DIR"
  chown -R node:node "$DATA_DIR" 2>/dev/null || true
  exec setpriv --reuid=node --regid=node --init-groups "$@"
fi

exec "$@"
