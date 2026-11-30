# The status screen (optional)

A small e-paper screen on the front of the server rack that always shows the server's address. When "openring.local" does not work on a ring station (it happens when a station lands on a different network), a volunteer reads the address off the rack and types it into the station.

![The status screen while OpenRing runs](../screenshots/status-screen-ready.png)

It plugs into a USB port on the server and needs nothing else. The server sends it news every 30 seconds and whenever something changes. E-paper keeps its picture with no power, so the screen also says when it last heard from the server.

**No real board has been tested yet.** The program was built and its screens drawn on a PC (the pictures on this page), and the server's side was tested with a pretend board. See [What was tested](../TESTING.md#the-status-screen).

## What to buy

Prices in US dollars, checked in November 2026. They change often.

| Part | What to get | About |
|---|---|---|
| Screen | [Waveshare 2.9 inch e-Paper Module](https://www.waveshare.com/2.9inch-e-paper-module.htm), black and white, 296 by 128 (Waveshare part 12956). It comes with an 8-wire cable with plug-on ends | $22 |
| Board | [Seeed Studio XIAO ESP32S3, pre-soldered](https://www.seeedstudio.com/Seeed-Studio-XIAO-ESP32S3-Pre-Soldered-p-6334.html) (Seeed part 102010634), also sold by DigiKey and on Amazon. Get the **pre-soldered** one: its pins are already fitted, so the screen's cable plugs straight on with no soldering | $8.50 |
| Cable | A USB-A to USB-C cable, about 30 cm, that carries data (not a charge-only cable). Use USB-C to USB-C if the server has a free USB-C port | $5 |
| Panel | The 1U status display panel from the [server rack](../../hardware/server-rack/README.md), printed, and four M2 screws for its standoffs | Filament |

About $36 in all.

Why these: the XIAO ESP32S3 has a USB-C port wired straight to its chip (no separate USB chip or driver), is easy to buy in the US, and comes with pins fitted. The server sees it as a plain serial port. The screen is the module the rack's panel was drawn for.

**Check the screen's version.** Look for a label on the back of the screen: **V2** or **V3** both work (V3 is the same panel with its partial refresh table built in, and the program drives both the same way). Waveshare's own pages list V2 as the current one. The first version, **V1**, will not work with this program.

## Wiring

Plug each wire of the screen's cable onto the board's pin in the table. The wires are labelled on the screen's end. Seen from the top with the USB-C port pointing up, the board's pins are (check against [Seeed's pin picture](https://wiki.seeedstudio.com/xiao_esp32s3_getting_started/)):

```
            USB-C
  D0  o               o  5V
  D1  o               o  GND
  D2  o               o  3V3
  D3  o               o  D10
  D4  o               o  D9
  D5  o               o  D8
  D6  o               o  D7
```

| Screen wire | Board pin | What it is |
|---|---|---|
| VCC | 3V3 | Power, 3.3 V. Not 5V |
| GND | GND | Ground |
| DIN | D10 | Data to the screen (GPIO 9) |
| CLK | D8 | Clock (GPIO 7) |
| CS | D1 | Chip select (GPIO 2) |
| DC | D3 | Data or command (GPIO 4) |
| RST | D4 | Reset (GPIO 5) |
| BUSY | D5 | The screen is busy (GPIO 6) |

D0, D2, D6, D7, D9 and 5V stay free. Fix the screen to the panel's four M2 standoffs, tuck the board behind it with a dab of hot glue or a strip of tape so no pins touch metal, and run the USB cable to a USB port on the server.

## Putting the program on the board

Do this once, at home, on any laptop with internet. You need the program file, `openring-status-screen-VERSION.bin` (VERSION is the OpenRing version, for example `0.2.1`), from the [release page](https://github.com/MaceWindu42/hema-openring/releases). The server also keeps a copy at `/usr/local/lib/openring/openring-status-screen.bin`.

**The easy way, in the browser** (Chrome or Edge, not Safari or Firefox):

1. Plug the board into the laptop with the USB cable.
2. Open Espressif's own flasher page, [espressif.github.io/esptool-js](https://espressif.github.io/esptool-js/).
3. Press **Connect** and pick the port named "USB JTAG/serial debug unit" (or similar).
4. Under **Program**, set the flash address to `0x0` and choose the `.bin` file.
5. Press **Program** and wait for it to finish (under a minute). Unplug the board.

**The command line way** (any computer with Python):

```
python -m pip install esptool
python -m esptool --chip esp32s3 write_flash 0x0 openring-status-screen-VERSION.bin
```

**If the board is not found:** hold the small **B** (BOOT) button on the board while you plug it in, then let go, and try again. After writing, unplug it and plug it in again.

A flasher page on the OpenRing server itself is on the [list of things not built yet](../ROADMAP.md).

## On the server

Plug the board into any USB port on the server. That is all: the server finds it by itself, and the screen changes within a few seconds, whether it was plugged in before or after the server started, and finds it again if it is unplugged and plugged back in. A server with no screen plugged in is not affected.

The server needs an OpenRing version newer than 0.2.0. An older 0.2.x server gets it by updating (Settings, Updates on the organiser desk), not by writing the stick again.

## What the screen says

| The screen shows | What it means | What to do |
|---|---|---|
| ![Ready](../screenshots/status-screen-ready.png) | **Ready.** OpenRing is running. The big number is the address to type into a ring station. The QR code opens the front page on a phone or tablet | Nothing |
| ![Two addresses](../screenshots/status-screen-two-addresses.png) | The server has more than one address (for example a second network card). The large one is the main one, the same as the first on the server's own screen | Use the large one, unless your station is on the other network |
| ![Starting](../screenshots/status-screen-starting.png) | **Starting.** OpenRing is starting, or the server is setting up (the first start can take up to 20 minutes on a slow USB stick) | Leave it on and wait |
| ![Problem](../screenshots/status-screen-problem.png) | **Problem**, with the reason: the stick or drive has a problem, something went wrong, no progress for 30 minutes, or OpenRing keeps stopping. The server's own screen says the same, at more length | Look at the server's own screen. Usually: restart the server once |
| ![No word](../screenshots/status-screen-no-word.png) | **No word from the server since HH:MM.** Nothing for 2 minutes: the server is off or stuck, or the cable is out. The address shown may be old | Check the server is on and the cable is in |
| ![Off](../screenshots/status-screen-off.png) | The server was switched off properly at that time. The screen keeps this picture until the server is back | Nothing |
| ![No address](../screenshots/status-screen-no-address.png) | The server has no network address | Plug in the server's network cable |
| ![Waiting](../screenshots/status-screen-waiting.png) | The board has just started and has not heard from the server yet | Wait a minute |
| ![No word yet](../screenshots/status-screen-no-word-yet.png) | The board has been on for 2 minutes and heard nothing | Is the board plugged into the server? Is OpenRing on the server newer than 0.2.0? |
| ![Too new](../screenshots/status-screen-too-new.png) | The server speaks a newer kind of message than this program reads | Put the program from the server's own release on the board again |

Times are on the 24-hour clock, in the event's time zone (the server itself runs on UTC; OpenRing tells it the event's). The screen does a full refresh, a black and white flash of about two seconds, when the picture changes a lot and after every 10 small changes, which clears faint ghosts. Small changes, such as the time, update without the flash.

**Why the QR code opens the front page:** it is the server's signpost to every screen (ring start-up, the organiser desk, the scoreboards), so it suits anyone who scans it at the rack. The desk alone needs the organiser sign-in, and spectators get the live page from posters, not from the rack. It uses the plain address with the number (`http://192.168.10.112:3400/`), which every phone opens without a certificate or "openring.local".

## For developers

### The messages

The server sends one line of JSON at a time over the USB serial port (115200 baud, ending with a newline, at most 600 bytes):

```
{"v":1,"state":"ready","reason":"OpenRing is running","addr":["192.168.10.112","10.42.0.1"],"name":"openring.local","port":3400,"qr":"http://192.168.10.112:3400/","version":"0.2.1","time":"14:05"}
```

| Field | Meaning |
|---|---|
| `v` | The message version, now 1. A server may add fields without changing it; it only goes up when a field changes its meaning. A screen that sees a higher number shows "Update this screen's program" |
| `state` | `ready`, `starting`, `problem` or `off` (sent when the server switches off) |
| `reason` | A short line for under the state. Printable ASCII; anything else shows as `?` |
| `addr` | The server's IPv4 addresses, main one first. Anything that is not an address is left out |
| `name`, `port` | The `.local` name and the port, shown and used for the QR code |
| `qr` | What the QR code holds. If missing, `http://ADDRESS:PORT/` from the first address |
| `version` | The OpenRing version |
| `time` | `HH:MM`, the event's clock when the message was sent. Shown as "updated HH:MM" and in "No word from the server since HH:MM" (the board has no clock of its own) |

The board answers each line with one of its own, for anyone watching with a serial monitor; the server does not read it:

```
{"v":1,"screen":"openring-status","fw":"0.2.1","result":"ok"}
```

### The parts

- **The board's program**: [firmware/status-screen](../../firmware/status-screen/) (PlatformIO, Arduino, GxEPD2 `GxEPD2_290_T94_V2`, ArduinoJson, QRCode; every version pinned in `platformio.ini`). The drawing and message code in `lib/screen` has no Arduino calls, so the same code also builds on a PC.
- **On the server**: `openring-status-screen` and `openring-status-screen.service` on the server stick. It reads the address the way the server's own screen does (`openring_addresses`), the state the server's screen worked out (`openring-console`), and the version and the event's clock from OpenRing's `/api/server-health`. A udev rule names the board `/dev/openring-status` (USB id `303a:1001`, Espressif's own USB serial). See [Building the images](../../installer/README.md#the-status-screen).

### Building and checking it

With Docker only (Git Bash on Windows), from the repository folder:

```
sh firmware/status-screen/build.sh               # the program, its tests, and a PNG of each screen
sh installer/pc/test/status-screen-test.sh       # the server's side, with a pretend board
```

The program goes to `firmware/status-screen/out/openring-status-screen-VERSION.bin`, the pictures to `firmware/status-screen/out/screens/`. `sh installer/build.sh pc` builds the program too, and puts it on the stick and in the server update. To try a change to the screens, edit `firmware/status-screen/host/examples.txt` or `lib/screen/layout.cpp` and build again.
