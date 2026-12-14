# 5. Overview screens and spectators' phones

## Overview screens

An overview screen is a TV away from the rings showing every ring at once. It turns its own pages to pool tables and brackets, and pops up each result as a scorecard. It needs no clicks once it is running.

Any computer with a browser and an HDMI port will do: a Raspberry Pi, an old laptop or a mini PC.

### With a laptop or any computer

1. Join it to the **scoring** Wi-Fi.
2. Plug in the TV and set the display to show only the TV, or extend onto it.
3. Open `http://openring.local:3400/start`, enter the event code, and choose **Overview screen**.
4. Make the browser full screen (F11 on most computers).

### With a Raspberry Pi

**The easy way:** write the ready-made ring station SD card for it, named `overview1`, and use a Pi with only a TV: see [An overview screen from the same card](0-easy-install.md#an-overview-screen-from-the-same-card). Enter the event code once with a mouse and choose **Overview screen**; after that it starts as an overview screen by itself.

**By hand** (not tried as written): set the Pi up as in [Ring stations](4-ring-stations.md), steps 2 and 3, without a touchscreen. For the start-up script, use only one page:

```sh
#!/bin/sh
SERVER=http://openring.local:3400
BROWSER=$(command -v chromium || command -v chromium-browser)
until curl -s -o /dev/null "$SERVER/start"; do sleep 3; done
"$BROWSER" --kiosk --noerrdialogs --disable-session-crashed-bubble --disable-infobars \
  --user-data-dir="$HOME/.openring/overview" "$SERVER/start"
```

The first time, plug in a mouse or keyboard to enter the event code and choose **Overview screen**. With only a mouse, click **Show the keypad** and click the code on the screen's keys. After that it starts by itself.

### Telling each screen what to show

On the organiser desk, every overview screen is listed with its own setting: everything, chosen rings only, chosen divisions only, or one section of a bracket. Two or three TVs around the hall can each show a different part. The screen picks up a change within a few seconds, so nobody needs to touch the TV.

To tell the TVs apart ("Screen 4", "Screen 5"), press **Show its name** beside one on the desk's **Rings and screens** page: that TV shows its name large for about 10 seconds. **Rename** gives it a name you will recognise, such as "TV by the door".

The page time and the scorecard time are set once for the whole event on the desk.

## Spectators' phones

Spectators open the live page: scores, what is up next, results, pool tables, brackets and **Find a fighter**. It is read only and needs no sign-in.

The address is `http://<server address>:3400/live`, using the server's **number**, not `openring.local`: names do not cross from the spectator Wi-Fi to the scoring network, and many phones do not look up `.local` names at all. Use plain `http://`, not the secure `https://` address, which warns on every phone that has not trusted the server.

### Posters

On the desk's **Rings and screens** page, under **Screens for everyone**, press **Make a poster with a QR code**. It makes a one-page poster in the browser, with no internet: the event's name, a line for the spectator Wi-Fi's name (type it on the page, or leave it empty and write it on), the live page's address in large letters and a QR code that opens it, and "Scores only, no internet. Stay connected when your phone asks." Print it, or save it as a PDF. The address is the server's number: the page fills it in when you opened the desk at the number, or when a phone or a screen has reached the server by its number; otherwise type the number from the server's own screen.

Put one at the door and by each ring, and test the QR code with two different phones on the spectator Wi-Fi. The printed **Fighter schedule** carries the same address and QR code at the top.

If you also want a QR code that joins the spectator Wi-Fi, most phones understand one containing `WIFI:T:WPA;S:Live scores;P:the-password;;` (for a network with no password: `WIFI:T:nopass;S:Live scores;;`). OpenRing does not make that one: it would put the Wi-Fi password on the server.

### If you have no spectator Wi-Fi

With the link to a club website turned on and an internet connection in the hall, spectators can follow on the club's website over their own mobile data instead, and so can people at home. See [Connecting to a club website](../USER-GUIDE.md#connecting-to-a-club-website).

## The organiser's desk and check-in

The organiser desk (`/desk`) and the check-in page (`/desk/check-in`) work on any laptop on the scoring Wi-Fi. Check-in also fits a phone. The desk needs an organiser sign-in. For a volunteer's phone at the door, add a **check-in helper** under **Settings**, **Organisers** and sign the phone in with that instead: it can only check people in, check gear and look at Today, so it cannot change divisions or settings.
