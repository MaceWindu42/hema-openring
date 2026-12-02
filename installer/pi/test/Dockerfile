# A Linux desktop in a box for testing the ring station kiosk script: a
# virtual X screen split into two pretend monitors, the same window manager
# and browser as the Pi, shellcheck, the tools for the secure address
# tests (a throwaway certificate authority, and the browser's own list of
# trusted ones), and python3-websocket, for asking the test's browser
# where the on-screen keys are (key-places.py). The browser is whatever
# Debian ships when the image is built; the kiosk finds its windows by
# name, so a newer one needs no change (see open_window in openring-kiosk).
FROM debian:trixie
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    xvfb x11-xserver-utils x11-utils xinput xdotool wmctrl openbox \
    chromium fonts-dejavu-core python3 python3-websocket shellcheck procps imagemagick ca-certificates curl \
    libnss3-tools openssl \
  && rm -rf /var/lib/apt/lists/*
RUN useradd --create-home tester
