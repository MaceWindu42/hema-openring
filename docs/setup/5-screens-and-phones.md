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

**Not tested yet.** Set the Pi up as in [Ring stations](4-ring-stations.md), steps 2 and 3, without a touchscreen. For the start-up script, use only one page:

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

The page time and the scorecard time are set once for the whole event on the desk.

## Spectators' phones

Spectators open the live page: scores, what is up next, results, pool tables, brackets and **Find a fighter**. It is read only and needs no sign-in.

The address is `http://<server address>:3400/live`, using the server's **number**, not `openring.local`, because names do not cross from the spectator Wi-Fi to the scoring network.

### Posters

Put a poster at the door and by each ring with:

1. **A QR code that joins the spectator Wi-Fi.** Most phones understand a QR code containing
   `WIFI:T:WPA;S:Live scores;P:the-password;;`
   (for a network with no password: `WIFI:T:nopass;S:Live scores;;`). Change the name and password to yours.
2. **A QR code that opens the live page**, containing `http://<server address>:3400/live`.
3. **One line of advice:** "Scores only. Stay connected when your phone says there is no internet."

Make the QR codes with any QR code maker before the event, and test them with two different phones on the spectator Wi-Fi.

### If you have no spectator Wi-Fi

With the link to a club website turned on and an internet connection in the hall, spectators can follow on the club's website over their own mobile data instead, and so can people at home. See [Connecting to a club website](../USER-GUIDE.md#connecting-to-a-club-website).

## The organiser's desk and check-in

The organiser desk (`/desk`) and the check-in page (`/desk/check-in`) work on any laptop on the scoring Wi-Fi. Check-in also fits a phone. Both need the organiser sign-in.
