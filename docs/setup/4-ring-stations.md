# 4. Ring stations

A ring station shows two pages:

- **The scorekeeper page** on the screen at the table, where the scorekeeper taps what the referee calls.
- **The scoreboard** on a TV facing the fighters and the crowd.

**The easy way:** write the ready-made ring station image to the Pi's SD card. See [Ready-made images](0-easy-install.md). The Pi steps on this page are the manual way, and the fallback.

There are two ways to build one: a laptop (works today, nothing to buy) or a Raspberry Pi 5 with a touchscreen (the neater kit, **not tested yet**).

## Option A: a laptop and a TV

Works with any laptop that runs a current Chrome or Firefox.

1. Join the laptop to the scoring Wi-Fi.
2. Plug the TV into the laptop's HDMI port. In the computer's display settings, choose **Extend** (not duplicate).
3. Open `http://openring.local:3400/start` (or the server's number instead of the name). Enter the event code, then choose the ring.
4. On the scorekeeper page, press **Open the scoreboard in a new window**. Drag that window onto the TV and press **Full screen** on it.

Do not use a private or incognito window: the scorekeeper page saves entries in the browser while the connection is down, and a private window throws them away.

## Option B: a Raspberry Pi 5 with a touchscreen

**Not tested yet.** The steps below are a reasonable starting point, written before the first Pi was in hand. Expect to adjust them, and please report what you changed. A ready-made SD card image is planned to replace this page.

### 1. Put it together

1. Fit the Active Cooler to the Pi.
2. Screw the Pi to the back of the screen and join them with the ribbon cable, following the screen's own instructions: [Waveshare's for the 10.1-DSI-TOUCH-A](https://www.waveshare.com/10.1-dsi-touch-a.htm), or [Raspberry Pi's for the Touch Display 2](https://www.raspberrypi.com/documentation/accessories/touch-display-2.html). On a Pi 5 use the connector marked CAM/DISP 1; a Pi 4 has one, marked DISPLAY. Each screen comes with a cable for each kind of Pi: see the [shopping list](1-shopping-list.md#which-touchscreen). The screen takes its power from the Pi's pins, with the short lead in its box.
3. Plug the TV into the Pi's HDMI port nearest the power socket (HDMI 0).

### 2. Write the SD card

Use [Raspberry Pi Imager](https://www.raspberrypi.com/software/) on another computer:

- **Device**: Raspberry Pi 5.
- **Operating system**: Raspberry Pi OS (64-bit), the version **with desktop**.
- **Settings** (Imager offers these before writing):
  - Hostname: `ring1` (then `ring2`, `ring3` for the others).
  - A user name and password. Write them down and keep them with the kit.
  - Wi-Fi: the **scoring** Wi-Fi's name and password, and your country.
  - Turn on SSH, so you can look after it from a laptop.

### 3. First start

Put the card in, power it on and wait for the desktop.

1. **Touchscreen.** If the touchscreen stays blank, add the line for your screen to the end of `/boot/firmware/config.txt` and restart:
   - Waveshare 10.1-DSI-TOUCH-A: `dtoverlay=vc4-kms-dsi-waveshare-panel-v2,10_1_inch_a`
   - Touch Display 2, 7 inch: `dtoverlay=vc4-kms-dsi-ili9881-7inch`

   On a Pi 5 with the cable in CAM/DISP 0, add `,dsi0` to the end of the line. A Pi 4 never needs it. Raspberry Pi OS usually finds the Touch Display 2 by itself, so for that screen the line may not be needed at all.
2. **Landscape.** Both screens are upright by nature. Open **Preferences, Screen Configuration**, choose the touchscreen (its name starts with DSI), set its orientation so it reads the right way round on its stand, and apply.
3. **Note where the screens sit.** In the same tool, note which screen is on the left and how wide it is (for either touchscreen on its side, 1280 pixels). The start-up script below needs that number.
4. **Never go blank.** Open a terminal and run `sudo raspi-config`. Under **Display Options**, turn **Screen Blanking** off.
5. **Use X11.** Still in `raspi-config`, under **Advanced Options**, look for the choice between Wayland and X11 and choose **X11**. With X11 the start-up script can put each page on its own screen. If your version of Raspberry Pi OS no longer offers X11, the script will need a different way of placing windows: report it.
6. Restart.

### 4. Start both pages by themselves

Open a terminal and create the start-up script:

```
mkdir -p ~/.config/autostart
nano ~/openring-ring.sh
```

Paste this, changing `RING` and, if the screens sit differently, `TOUCH_WIDTH`:

```sh
#!/bin/sh
# OpenRing ring station: the scorekeeper page on the touchscreen,
# the scoreboard on the TV.
RING=1
SERVER=http://openring.local:3400
TOUCH_WIDTH=1280

BROWSER=$(command -v chromium || command -v chromium-browser)
FLAGS="--kiosk --noerrdialogs --disable-session-crashed-bubble --disable-infobars --check-for-update-interval=31536000"

# Wait for the server to answer, so the pages do not open on an error.
until curl -s -o /dev/null "$SERVER/start"; do sleep 3; done

"$BROWSER" $FLAGS --user-data-dir="$HOME/.openring/scorekeeper" \
  --window-position=0,0 "$SERVER/start" &
sleep 5
"$BROWSER" $FLAGS --user-data-dir="$HOME/.openring/scoreboard" \
  --window-position=$TOUCH_WIDTH,0 "$SERVER/ring/$RING/board" &
```

Save (Ctrl+O, Enter, Ctrl+X). Then make it run at start-up:

```
chmod +x ~/openring-ring.sh
nano ~/.config/autostart/openring.desktop
```

Paste:

```
[Desktop Entry]
Type=Application
Name=OpenRing ring station
Exec=/home/YOUR-USER-NAME/openring-ring.sh
```

Change `YOUR-USER-NAME`, save, and restart the Pi.

Why two separate browser profiles: each page keeps its own settings, and the scorekeeper's waiting entries stay safe in its own profile across restarts.

The plain address works for everything. To use the server's secure address instead (see [The network: the secure address](3-network.md#the-secure-address-https)), open `http://openring.local:3400/certificate` on the Pi first and follow the Chromebook steps there in Chromium (`chrome://certificate-manager`, import it as an authority and trust it for websites), then change the two pages the script opens to `https://openring.local/start` and `https://openring.local/ring/$RING/board` (the `curl` line can stay on the plain address). The ready-made ring station card does all of this by itself.

### 5. Join the event

The first time, the scorekeeper page asks for the **event code** and then **which ring** it is. Tap the ring that matches `RING` in the script and the label on the case. It remembers both, so after a restart it goes straight back to scoring. The scoreboard needs no code: it only shows.

When the event code changes (a new event), every screen asks for the new code once.

### 6. Make the other rings

Write a card for each ring the same way, with hostname `ring2`, `ring3`, and `RING=2`, `RING=3` in the script. Label each Pi, its case, its power supply and its tote with the ring number.

A tested ready-made image will make this a matter of writing a card and choosing the ring on the screen. Until then, once one Pi works, you can copy its card (Raspberry Pi Imager and other tools can read a card into an image file), and change the hostname and `RING` on each copy.

## Which touchscreen

Two touchscreens are supported, on a Raspberry Pi 5 or a Pi 4, and the original Raspberry Pi 7 inch display with its copies works too (see the [shopping list](1-shopping-list.md#which-touchscreen) for the trade-offs and the cables):

| Screen | `screen=` in `openring.txt` | Picture on its side |
|---|---|---|
| Waveshare 10.1-DSI-TOUCH-A, 10.1 inch | `waveshare-10.1` (the default) | 1280 by 800 |
| Raspberry Pi Touch Display 2, 7 inch | `rpi-touch-2-7` | 1280 by 720 |
| The original Raspberry Pi 7 inch display, and copies such as Hosyond's 7 inch DSI screen | `rpi-touch-7` | 800 by 480, landscape already: set `touchscreen_rotation=normal` |

With the ready-made card, choose the screen in `openring.txt` on the card's **bootfs** drive, as in [Ready-made images: which touchscreen](0-easy-install.md#which-touchscreen). The station writes the matching lines into `config.txt` at every start, between two lines marked "HEMA OpenRing touchscreen", and restarts once by itself when they change, because the Pi only reads `config.txt` when it is switched on. `screen_connector=0` is for a Pi 5 whose ribbon cable is in CAM/DISP 0 instead of CAM/DISP 1.

What to check on a new station, whichever screen:

1. The start page fills the touchscreen, in landscape, the right way up. If it is upside down, change `touchscreen_rotation=right` to `left` in `openring.txt` (`normal` for the original 7 inch display).
2. Taps land under your finger, in all four corners, with the TV plugged in as well. The station ties every touch device to the touchscreen, found by what it is (a device that reports direct touch), whatever its chip is called.
3. With a TV plugged in, the scoreboard is on the TV and the scorekeeper page on the touchscreen, not the other way round.
4. On the scorekeeper page with a match on, the two corner buttons, the clock button and the row of Double, No exchange, Ring-out and Undo are all on the screen, with nothing cut off at the bottom. On the 7 inch screen the "Less often" buttons and Adjust clock sit in one row at the bottom, beside the last entry.

## Checking a ring station

- Tap a fighter on the scorekeeper page. The TV should follow within a second or two.
- Unplug the access point for half a minute. The scorekeeper page should say **Offline** and count waiting entries, then send them when it comes back.
- Pull the Pi's power and plug it back in. Both pages should come back by themselves on the same ring.

## On the desk

The organiser desk lists every screen that has entered the event code, which ring it claims, and whether it is connected. It warns when two screens claim the same ring.
