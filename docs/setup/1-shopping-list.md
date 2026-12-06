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
| Status screen (optional) | A Seeed Studio XIAO ESP32S3 (pre-soldered), Seeed's ePaper Driver Board for XIAO and 2.9 inch monochrome ePaper display, all from Seeed, and a USB cable: see [The status screen](status-screen.md) | Shows the server's address on the front of the rack, for when openring.local does not work. Not tested on a real board yet | $31 |

A home router you already own works instead of the UniFi gear. You lose the easy guest network for spectators, and you must find your router's way of giving the server a fixed address.

**Starting with no network gear at all?** One [UniFi Express 7](https://store.ui.com/us/en/products/ux7) (about $199) is a gateway and a Wi-Fi access point in one box, so it replaces the gateway, the access point and the PoE adapter above (about $245 together). The server plugs into its one network socket and an internet link, if you have one, into the other. It needs a mains socket where it stands, and it is made to stand on a table rather than hang high on a tripod, so coverage across a full hall may be weaker than an access point above head height. Buy one, not the "Whole Home WiFi" packs: extra units relay over Wi-Fi, which only helps across several rooms. Not tested with OpenRing yet.

## Each ring

| Part | What to get | About |
|---|---|---|
| Computer | [Raspberry Pi 5](https://www.raspberrypi.com/products/raspberry-pi-5/), 4 GB. The 2 GB model may be enough: prove it on one before buying three | $110 (4 GB), $78 (2 GB) |
| Power | [Raspberry Pi 27 W USB-C power supply](https://www.raspberrypi.com/products/27w-power-supply/). It also powers the touchscreen | $13 |
| Cooling | [Raspberry Pi Active Cooler](https://www.raspberrypi.com/products/active-cooler/) | $8 |
| Storage | [Raspberry Pi SD card](https://www.raspberrypi.com/products/sd-cards/), 32 GB, plus a spare per ring | $12 each |
| Touchscreen | [Waveshare 10.1-DSI-TOUCH-A](https://www.waveshare.com/10.1-dsi-touch-a.htm), 10.1 inch, joined to the Pi by a ribbon cable. Or the smaller [Raspberry Pi Touch Display 2, 7 inch](https://www.raspberrypi.com/products/touch-display-2/), easier to find in US shops: see [Which touchscreen?](#which-touchscreen) | $55 to $60 (Waveshare), $60 to $88 (Touch Display 2) |
| TV lead | [Micro HDMI to HDMI cable](https://www.raspberrypi.com/products/micro-hdmi-to-standard-hdmi-a-cable/), 2 m. For a TV further away, add an ordinary HDMI lead and a joiner | $9 |
| TV | Any TV with an HDMI input. Bigger is better across a hall | Owned |
| Stand | Printed, see [Rack, cases and packing](6-rack-and-packing.md) | Filament |

That is about $210 a ring with the 4 GB Pi, or up to about $240 with a Touch Display 2 bought from a US reseller.

### Which touchscreen?

The ring station image works with either of the two below, and with the original Raspberry Pi 7 inch display and the copies of it sold for the Pi (see the end of this section). Tell each station which one it has with the `screen=` line in `openring.txt` (see [Ready-made images](0-easy-install.md#which-touchscreen)), or on the station's own settings screen.

| | Waveshare 10.1-DSI-TOUCH-A | Raspberry Pi Touch Display 2, 7 inch |
|---|---|---|
| Size | 10.1 inch, 1280 by 800 | 7 inch, 1280 by 720 (made upright, 720 by 1280, and turned on its side by the station) |
| Price | About $55 from Waveshare | $60 list. In late 2026 US resellers mostly ask about $88 |
| Buying in the US | Mostly from Waveshare itself or Amazon, with shipping times to match | Sold by the usual Raspberry Pi resellers (Adafruit, PiShop, CanaKit, Micro Center and others) |
| Buttons on the screen | The size the scorekeeper page was designed for | About 30% smaller in real life. The page lays itself out for this screen so the scoring buttons stay at least 10 mm tall and the two big corner buttons at least 15 by 25 mm, but everything is smaller to read and to hit |
| `screen=` in `openring.txt` | `waveshare-10.1` (the default) | `rpi-touch-2-7` |
| Tested on a real station | Not yet | Not yet |

Pick the Waveshare if you can get it in time: the bigger buttons are easier to hit in a hurry. Pick the Touch Display 2 if you need the screens next week from a shop down the road. Use one kind for every ring if you can, so the stands and the spares are the same.

**The cables.** Both screens take their power from the Pi's pins with the short lead in the box, and their picture through a flat ribbon cable. The Pi 5 has a small 22-way display connector; the Pi 4 has a wider 15-way one, marked DISPLAY. Each box has the cable for both:

- **Touch Display 2 on a Pi 5:** the ribbon with one narrow end and one wide end (22-way to 15-way, "Standard to Mini"). The narrow end goes into the Pi, the wide end into the screen. Use the Pi's connector marked CAM/DISP 1.
- **Touch Display 2 on a Pi 4:** the ribbon with two wide ends (15-way to 15-way). Into the Pi's DISPLAY connector.
- **Waveshare on a Pi 5:** the 22-way ribbon cable (there are two in the box, one spare). Into the Pi's CAM/DISP 1 connector.
- **Waveshare on a Pi 4:** the short MIPI-DSI cable (12 cm) from the box, into the Pi's DISPLAY connector.

**A screen you already have: the original Raspberry Pi 7 inch display, or a copy of it.** The first Raspberry Pi Touch Display (7 inch, 800 by 480) and the many screens sold as copies of it for the Pi, for example Hosyond's 7 inch DSI screen, work with `screen=rpi-touch-7` and `touchscreen_rotation=normal` (they are landscape already). Buy one only if you have nothing else: at 800 by 480 the scorekeeper page is cramped, and only the Hosyond copy has been seen working with a station, not tested in full. Its cable goes into the Pi's DISPLAY connector on a Pi 4, or CAM/DISP 1 on a Pi 5 (a Pi 5 needs a 22-way to 15-way cable, which these screens often do not include).

The gold contacts face the way the pictures in the screen's own instructions show. If the screen stays black, the cable is in the wrong way round or not pushed fully home far more often than anything else.

### Does it have to be a Raspberry Pi 5?

No. A ring station is only two web pages on two screens. Anything with a current Chrome or Firefox will do.

| Option | Works? | Notes |
|---|---|---|
| Raspberry Pi 5, 4 GB | Yes | The kit this guide is written around |
| Raspberry Pi 5, 2 GB | Probably | Two simple pages should fit. Try one first |
| Raspberry Pi 4, 4 GB | Yes | Saves little if bought new; good if you already own some. Both touchscreens work on it, with the Pi 4 cable from the box (above) |
| Raspberry Pi 3 or Zero | No | Too little memory for two browser pages |
| An old laptop | Yes, and free | Its own screen is the scorekeeper page, the TV is the scoreboard. A mouse does the tapping |
| A second-hand mini PC | Yes | Needs a USB touch monitor for a touchscreen |

Tablets, phones used as scorekeepers, and the browsers built into TVs are not supported.

## Overview screens

Each overview screen is a TV and anything that runs a browser: a Raspberry Pi (a 2 GB Pi 5 is plenty for one page), an old laptop, or a mini PC. About $120 with a new Pi, power supply, cooler, card and lead.

## Spares to carry

One complete ring kit, two SD cards already written, spare HDMI and power leads, gaffer tape, cable covers for anything crossing a walkway, and paper score sheets for every table.
