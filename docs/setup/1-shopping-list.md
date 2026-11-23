# 1. Shopping list

Prices are in US dollars, checked in November 2026, and change often. Raspberry Pi prices roughly doubled during 2026 because memory became expensive. Check each one before you buy.

**Start small.** Buy the server pieces and one ring first, run a club night with it, then buy the rest. You can start with no new hardware at all: an old laptop and a TV make a working ring.

## The server and network (one set, travels to every event)

| Part | What to get | Why | About |
|---|---|---|---|
| Server | A small office PC such as a Dell OptiPlex Micro, Lenovo ThinkCentre Tiny or HP EliteDesk Mini, with 8 GB of memory and a solid-state drive. Second-hand is fine | Runs OpenRing. It needs very little: about 200 MB of memory | $0 to $150 second-hand |
| Gateway | [UniFi Cloud Gateway Ultra](https://store.ui.com/us/en/products/ucg-ultra), or any home router | Hands out addresses and runs the two Wi-Fi networks | $130 |
| Access point | [UniFi U7 Lite](https://store.ui.com/us/en/products/u7-lite) (or the older [U6+](https://store.ui.com/us/en/products/u6-plus)) | One covers an open gym with three rings and about 50 spectators | $99 |
| Access point power | The PoE adapter listed on the access point's own page | Power and data down one cable, so the access point needs no socket | $8 to $19 |
| Battery backup | A 600 VA unit, for example APC Back-UPS BE600M1 | A kicked plug must not lose the event | $70 to $90 |
| Spare server drive | Any 2.5 inch or M.2 solid-state drive the PC takes, 240 GB or more | A ready copy of the server, swapped in with a screwdriver | $30 |
| Backup sticks | Two USB sticks | Copies of the data during and after the event | $20 |
| Cables | Short patch leads, one long network lead for the access point, a power strip, a 15 m extension lead | | $30 to $40 |
| Internet (optional) | A UniFi travel router, a mobile hotspot puck or a Starlink Mini | Only for the link to a club website | Varies |

A home router you already own works instead of the UniFi gear. You lose the easy guest network for spectators, and you must find your router's way of giving the server a fixed address.

## Each ring

| Part | What to get | About |
|---|---|---|
| Computer | [Raspberry Pi 5](https://www.raspberrypi.com/products/raspberry-pi-5/), 4 GB. The 2 GB model may be enough: prove it on one before buying three | $110 (4 GB), $78 (2 GB) |
| Power | [Raspberry Pi 27 W USB-C power supply](https://www.raspberrypi.com/products/27w-power-supply/). It also powers the touchscreen | $13 |
| Cooling | [Raspberry Pi Active Cooler](https://www.raspberrypi.com/products/active-cooler/) | $8 |
| Storage | [Raspberry Pi SD card](https://www.raspberrypi.com/products/sd-cards/), 32 GB, plus a spare per ring | $12 each |
| Touchscreen | [Waveshare 10.1-DSI-TOUCH-A](https://www.waveshare.com/10.1-dsi-touch-a.htm), 10.1 inch, joined to the Pi by a ribbon cable | $60 |
| TV lead | [Micro HDMI to HDMI cable](https://www.raspberrypi.com/products/micro-hdmi-to-standard-hdmi-a-cable/), 2 m. For a TV further away, add an ordinary HDMI lead and a joiner | $9 |
| TV | Any TV with an HDMI input. Bigger is better across a hall | Owned |
| Stand | Printed, see [Rack, cases and packing](6-rack-and-packing.md) | Filament |

That is about $210 a ring with the 4 GB Pi.

### Does it have to be a Raspberry Pi 5?

No. A ring station is only two web pages on two screens. Anything with a current Chrome or Firefox will do.

| Option | Works? | Notes |
|---|---|---|
| Raspberry Pi 5, 4 GB | Yes | The kit this guide is written around |
| Raspberry Pi 5, 2 GB | Probably | Two simple pages should fit. Try one first |
| Raspberry Pi 4, 4 GB | Yes | Saves little if bought new; good if you already own some |
| Raspberry Pi 3 or Zero | No | Too little memory for two browser pages |
| An old laptop | Yes, and free | Its own screen is the scorekeeper page, the TV is the scoreboard. A mouse does the tapping |
| A second-hand mini PC | Yes | Needs a USB touch monitor for a touchscreen |

Tablets, phones used as scorekeepers, and the browsers built into TVs are not supported.

## Overview screens

Each overview screen is a TV and anything that runs a browser: a Raspberry Pi (a 2 GB Pi 5 is plenty for one page), an old laptop, or a mini PC. About $120 with a new Pi, power supply, cooler, card and lead.

## Spares to carry

One complete ring kit, two SD cards already written, spare HDMI and power leads, gaffer tape, cable covers for anything crossing a walkway, and paper score sheets for every table.
