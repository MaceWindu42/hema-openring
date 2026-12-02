# A Linux desktop in a box for testing the ring station kiosk script: a
# virtual X screen split into two pretend monitors, the same window manager
# and browser as the Pi, shellcheck, and the tools for the secure address
# tests (a throwaway certificate authority, and the browser's own list of
# trusted ones).
FROM debian:trixie
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    xvfb x11-xserver-utils x11-utils xinput xdotool wmctrl openbox \
    chromium fonts-dejavu-core python3 shellcheck procps imagemagick ca-certificates curl \
    libnss3-tools openssl \
  && rm -rf /var/lib/apt/lists/*
# For asking the test's browser where the on-screen keys are
# (key-places.py). A step of its own, so the browser above stays the same.
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3-websocket \
  && rm -rf /var/lib/apt/lists/*
RUN useradd --create-home tester
