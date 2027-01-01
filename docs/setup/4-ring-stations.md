# 4. Ring stations

A ring station shows two pages:

- **The scorekeeper page** on the screen at the table, where the scorekeeper taps what the referee calls.
- **The scoreboard** on a TV facing the fighters and the crowd.

**The easy way:** write the ready-made ring station image to the Pi's SD card. See [Ready-made images](0-easy-install.md). The Pi steps on this page are the manual way, and the fallback.

**Setting up on the day:** on the organiser desk, **Rings and screens**, **Set up the rings** talks you through it ring by ring, with drawings and cards to print.

There are two ways to build one: a laptop (works today, nothing to buy) or a Raspberry Pi 5 with a touchscreen (the neater kit, **not tested yet**).

## Option A: a laptop and a TV

Works with any laptop that runs a current Chrome or Firefox.

1. Join the laptop to the scoring Wi-Fi.
2. Plug the TV into the laptop's HDMI port. In the computer's display settings, choose **Extend** (not duplicate).
3. Open `http://openring.local:3400/start` (or the server's number instead of the name). Enter the event code, then choose the ring.
4. On the scorekeeper page, press **Open the scoreboard in a new window**. Drag that window onto the TV and press **Full screen** on it.

Do not use a private or incognito window: the scorekeeper page saves entries in the browser while the connection is down, and a private window throws them away.

## Option B: a Raspberry Pi 5 with a touchscreen

**Use the ready-made SD card instead if you can**: [The easy way: ready-made images](0-easy-install.md#a-ring-station-raspberry-pi) writes one file to the card and needs no commands. The hand-built steps below were written before the first Pi was in hand and have not been tried as written. Expect to adjust them, and please report what you changed.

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

With the [ready-made SD card](0-easy-install.md#a-ring-station-raspberry-pi) this is a matter of writing a card for each ring and choosing the ring on its screen. Building by hand, once one Pi works, you can copy its card (Raspberry Pi Imager and other tools can read a card into an image file), and change the hostname and `RING` on each copy.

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
4. On the scorekeeper page with a match on, the two corner buttons, the clock button, the row of Double, No exchange, Ring-out and Undo, and the row of Adjust clock, Penalty and Medical hold are all on the screen, with nothing cut off at the bottom and nothing to scroll. Tap a corner button: the step takes over the whole screen, with the scores and the clock in a strip along the top and Cancel at the top right.

The scorekeeper page also fits other screens with no scrolling: cheap 7 inch screens at 800 by 480 or 1024 by 600, and 800 by 480 turned to portrait (480 by 800). The ready-made card has no `screen=` setting for them, so they need their own `config.txt` lines; only the page itself has been checked at those sizes, in a desktop browser, not on a Pi.

## What you see at start-up

A station made from the ready-made card shows the OpenRing logo on a dark screen while it starts, with no rainbow square and no lines of computer text, and then goes straight to the "Looking for the OpenRing server" screen (with the OpenRing icon) or the scorekeeper page. On a touchscreen that is upright by nature, such as the Waveshare 10.1 inch, the logo shows turned on its side, as the Pi's own start-up pictures did, because the picture is only turned the right way once the kiosk starts. A TV shows the same logo.

A station written from an older card gets this from its next update too, with no new card: from the start after the update, no rainbow square and no start-up text, and the same logo on the same dark screen. It shows a few seconds later than on a newer card, after a moment of black, because an older card shows it with a small program the update brings rather than with the one a newer card has (Plymouth, which an update cannot add without the internet). If an older station's screen is a kind that program cannot draw on, it stays dark until the kiosk starts, and the station works the same.

To see the start-up text again, for example to find out why a station does not start: on the card's **bootfs** drive, open `cmdline.txt` in Notepad or TextEdit and take out the word `quiet` (keep everything on its one line). The station never puts it back. The file as it was before the station changed it is kept beside it as `cmdline.txt.openring-backup`.

## Changing a station's settings

A station made from the ready-made card keeps its settings in `openring.txt` on the card: the Wi-Fi, the server address, the touchscreen and how the screens are used. There are three ways to change them, and all three end up in that file:

1. **From the organiser desk**, while the station reaches the server: **Ring stations**, under More. Every station that has reached the server is listed, with its ring, when it was last heard from, its version, its network, the screens and touch devices it found, and its settings. Change its Wi-Fi, its screens, its server address or its name there; the station collects the change within a few seconds and the page says what came of it. A Wi-Fi password typed there is sent once and never shown again.
2. **On the station itself**, by touch: tap **Station settings** (top right of the "Looking for the OpenRing server" screen, or **Settings** in the top bar of the scorekeeper page, beside Change ring, at any time, or small at the bottom of the start page). This is the way in when the station cannot reach the server, for example on the wrong Wi-Fi at a new venue. If the station loses the server while it shows the scorekeeper page (the Wi-Fi changed, the router's password changed, the server moved), it offers **Station settings** itself after about half a minute: a small window in the top right corner of the touchscreen saying **Cannot reach the server**. Tap it. The scorekeeper page stays open underneath with everything entered kept, and the small window goes by itself once the server answers again. It never shows on the TV. It asks for no event code: a station that cannot reach the server may not know the current one, and anyone at the station could change `openring.txt` on its SD card anyway. Nothing changes until you tap **Save**.
3. **On the card**, in any computer: see [Ready-made images: changing a station's settings later](0-easy-install.md#changing-a-stations-settings-later).

What each setting means:

| Setting | What it is |
|---|---|
| Wi-Fi name, password and country | The network the station joins to reach the server, exactly as phones list it; its password (8 to 63 characters); and your country as two letters (GB, US, DE, AU), so the Wi-Fi uses only the channels allowed there. |
| Server address | Where the station finds the server: usually `http://openring.local:3400`, or the number on the server's own screen. |
| Touchscreen | Which screen is fitted: the Waveshare 10.1 inch, the Touch Display 2, the original Raspberry Pi 7 inch display (or a copy), or "let the Pi find it". A change restarts the station once. |
| Ribbon cable socket | On a Pi 5, which socket the screen's flat cable is in: 1 (CAM/DISP 1, the usual one) or 0. A Pi 4 has one: leave it at 1. |
| Scorekeeper screen | Which screen shows the scorekeeper page and takes taps: found by itself, a screen by name (`DSI-1` is the ribbon cable, `HDMI-A-1` and `HDMI-A-2` the HDMI sockets), or none, so the TV shows it. |
| Picture | Which way round the touchscreen picture is: turned right (the Waveshare and Touch Display 2), turned left, as it comes (the original 7 inch display), or upside down. |
| TV | Whether a TV plugged in shows the scoreboard, or stays dark. |

**A new Wi-Fi never leaves a station with none.** It is added beside the network the station is on. If it is in range, the station tries it at once; with a wrong password it goes back to the network it was on, and from the desk it also goes back if the server does not answer on the new network. If it is not in range, the station keeps it and joins it by itself when it is, for example at the next venue. The network before is kept to go back to.

**Finding the Wi-Fi on the station's own screen.** Tap **Wi-Fi** on the station settings screen. The station searches for networks each time this step opens, and again when you tap **Search again**; it says "Searching for Wi-Fi..." until the search is done (a few seconds). The networks are listed strongest first, with four bars for the signal, a lock on those that need a password, and **in use** on the one the station is on. A network on both 2.4 and 5 GHz is listed once. A hidden network is not listed: tap **Another: type its name**. An open network (no password) goes straight to **Save**. If nothing is found, check that the network is switched on and near the station, then tap **Search again**.

**The country comes first.** A Raspberry Pi keeps its Wi-Fi switched off until it knows which country it is in, so it uses only the channels allowed there. If you did not choose a country in Raspberry Pi Imager or in `openring.txt`, the Wi-Fi step asks for it first: tap your country (the United States is first; **Other** types any other's two letters). The country is set straight away, which switches the Wi-Fi on, and the station then searches. **Country** on the Wi-Fi step changes it later. A country set in Raspberry Pi Imager is written into `openring.txt` at the next start, so the screen knows it.

## Updating and restarting a station from the desk

A station made from the ready-made card updates itself from the server, never from the internet. Once the server is updated, each station hears of it within a few seconds and updates within a minute or two. Stations update when no match is running on their ring. A station in the middle of a match updates as soon as the match ends.

On **Ring stations**, under More:

- **Update now** on a station that is behind, or **Update all stations** at the top, asks it to start straight away. It still waits for a match on its ring.
- **Restart** restarts it (it asks first). While a match is running on its ring it is refused, with **Restart anyway** for when you must.
- **Diagnostics** fetches a report on the station (version, Pi model, screens, network, recent log, settings, never a password) to copy or save as a text file.

The page shows each station's progress: up to date, behind, waiting for its match to end, updating, or failed with the reason.

**A station on 0.3.0 or older** cannot be reached by these buttons. The page lists it under **Other ring stations and screens**: switch it off and on when no match is running on its ring, and it updates itself from the server (otherwise within the hour). From then on it shows with its settings like the others.

## Checking a ring station

- Tap a fighter on the scorekeeper page. The TV should follow within a second or two.
- Unplug the access point for half a minute. The scorekeeper page should say **Offline** and count waiting entries, then send them when it comes back.
- Pull the Pi's power and plug it back in. Both pages should come back by themselves on the same ring.

## When something goes wrong

- **The touchscreen goes completely dark (no glow at all), but the TV and the station carry on.** The screen's backlight has been switched off. Many 7 inch screens, the Hosyond DSI screen among them, have a small brightness button on the board's top edge: a short press makes the picture brighter, and **holding it for about 3 seconds switches the backlight off**. It is easy to press by accident while holding the screen or tapping near its edge. Give the button one short press and the picture comes back; nothing on the station needs restarting. In the printed case it is pressed through the tab on the case's bottom edge (see the stand's README). If that does not bring it back, press **Diagnostics** for the station on the desk's **Ring stations** page: "Screen power and backlight" says whether the backlight is on and whether the screen was put to sleep.
- **The station is not on its Wi-Fi after a restart, or drops off it.** It keeps its network, and tries it again by itself every minute while the network is in range, so wait a minute or two first. If it still is not on it, join it again with **Station settings**, then press **Diagnostics**: "Saved networks when the station started" and the NetworkManager lines show what happened. If it keeps dropping off every few minutes, check the scoring Wi-Fi's security: a Raspberry Pi 4 is unreliable on a WPA3-only network. Set it to WPA2 or WPA2/WPA3 (see [The scoring Wi-Fi](3-network.md#3-the-scoring-wi-fi)).
- **Settings says "Could not reach the server" instead of "takes up to 5 seconds".** The settings screen is opened through the server, so the button needs the station to be on the network. That message means it is not, usually because its Wi-Fi has dropped. Wait for the station's own **Station settings** button in the top right corner of its screen (within a minute) and use that, for example to join the Wi-Fi again.
- **The TV does not show the scoreboard.** Check that `tv=on` in the station's settings, then restart the station from the desk. If it still does not, press **Diagnostics** while it is wrong: "Screens" shows whether the station sees the TV, and the kiosk's log where it put the scoreboard.
- **Anything else odd.** **Diagnostics** from the desk shows the station's screens, network, settings and recent log, with passwords taken out.

## On the desk

The organiser desk lists every screen that has entered the event code, which ring it claims, and whether it is connected. It warns when two screens claim the same ring. **Ring stations**, under More, lists the Raspberry Pi stations themselves, with their settings (see [Changing a station's settings](#changing-a-stations-settings)), and older stations and other ring screens it knows of (see [Updating and restarting a station from the desk](#updating-and-restarting-a-station-from-the-desk)).
