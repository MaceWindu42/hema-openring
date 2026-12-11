# The status screen (optional)

A small e-paper screen on the front of the server rack that always shows the server's address. When "openring.local" does not work on a ring station (it happens when a station lands on a different network), a volunteer reads the address off the rack and types it into the station.

![The status screen while OpenRing runs](../screenshots/status-screen-ready.png)

It plugs into a USB port on the server and needs nothing else. The server sends it news every 30 seconds and whenever something changes. E-paper keeps its picture with no power, so the screen also says when it last heard from the server.

**Tried on one real board so far** (2026-12-10): a XIAO ESP32S3 with Seeed's driver board and 2.9 inch screen, plugged into a server on 0.4.0-test.13, showed the address and Ready at once. The printed carrier and the rack panel have not been tried yet. The pictures on this page are drawn on a PC from the same program. See [What was tested](../TESTING.md#the-status-screen).

## What to buy

Prices in US dollars, checked in November 2026. They change often.

**The Seeed kit (recommended): everything from one shop, no loose wires.** All three come from [Seeed Studio](https://www.seeedstudio.com/), the screen and driver board from its California warehouse, so it is one order and one shipping charge.

| Part | What to get | About |
|---|---|---|
| Board | [Seeed Studio XIAO ESP32S3, **pre-soldered**](https://www.seeedstudio.com/Seeed-Studio-XIAO-ESP32S3-Pre-Soldered-p-6334.html) (Seeed part 102010634). It has the USB-C port. The pre-soldered one is easiest. The plain one works too but comes with loose pins: solder them on first ([Soldering the pins on a plain XIAO](#soldering-the-pins-on-a-plain-xiao)) | $8.50 |
| Driver board | [ePaper Driver Board for Seeed Studio XIAO](https://www.seeedstudio.com/ePaper-breakout-Board-for-XIAO-V2-p-6374.html). It has the screen's ribbon connector and a socket the XIAO plugs into | $7 |
| Screen | [2.9" Monochrome ePaper Display, 296x128](https://www.seeedstudio.com/2-9-Monochrome-ePaper-Display-with-296x128-Pixels-p-5782.html) (SSD1680 controller, 24-pin ribbon) | $11 |
| Cable | A USB-A to USB-C cable, about 30 cm, that carries data (not a charge-only cable). Use USB-C to USB-C if the server has a free USB-C port | $5 |
| Panel | The 1U status display panel from the [server rack](../../hardware/server-rack/README.md), the printed [screen carrier](../../hardware/server-rack/screen-carrier/README.md), four M2 screws, thin double-sided tape and 2 mm double-sided foam tape | Filament |

About $31 in all, plus shipping.

The XIAO and the driver board are two halves of one stack: neither works alone. The XIAO's pins push into the driver board's socket, the screen's ribbon clips into the driver board, and the USB-C cable goes from the server into the XIAO, which powers both. The driver board's ON/OFF switch and BAT plug are for a battery only: leave them alone.

**Or the Waveshare module**, if you already have one: the [Waveshare 2.9 inch e-Paper Module](https://www.waveshare.com/2.9inch-e-paper-module.htm) (part 12956, about $22, sold by Waveshare, not by Seeed) wired to the same XIAO (pre-soldered, or with its pins soldered on) with the 8-wire cable in its box. It screws straight onto the rack panel with no carrier. Look for a label on its back: **V2** or **V3** both work; the first version, **V1**, does not.

Why the XIAO ESP32S3: its USB-C port is wired straight to its chip (no separate USB chip or driver), so the server sees it as a plain serial port, and it is easy to buy in the US.

## Putting it together

### The Seeed kit

1. Push the XIAO into the driver board's socket, USB-C port at the board's edge, as in Seeed's picture ("connect XIAO" on [the driver board's page](https://wiki.seeedstudio.com/xiao_eink_expansion_board_v2/)).
2. Open the latch of the driver board's ribbon connector, slide the screen's ribbon in with its contacts the way Seeed's picture shows, and close the latch. Handle the ribbon gently: it is the weak point.
3. Stick the screen face up onto the [screen carrier](../../hardware/server-rack/screen-carrier/README.md) between its guide edges, ribbon end at the notch, with thin double-sided tape. Fold the ribbon round the notch to the back without creasing it, and stick the driver board to the back of the carrier with two strips of 2 mm double-sided foam tape (the foam keeps the pins under its socket off the carrier), its ribbon connector near the notch and the XIAO's USB-C port pointing out past the carrier's edge.
4. Screw the carrier onto the rack panel's four M2 standoffs, screen towards the window, and run the USB cable to a USB port on the server.

There is nothing to wire: the driver board joins the XIAO to the screen on these pins, which the program uses.

| Screen | XIAO pin |
|---|---|
| RST | D0 (GPIO 1) |
| CS | D1 (GPIO 2) |
| BUSY | D2 (GPIO 3) |
| DC | D3 (GPIO 4) |
| CLK | D8 (GPIO 7) |
| DIN | D10 (GPIO 9) |

### Soldering the pins on a plain XIAO

Skip this if your XIAO is the pre-soldered one (two rows of pins already sticking out underneath). The plain XIAO ESP32S3 comes with two loose strips of 7 pins. They must be soldered on before the XIAO fits the driver board's socket (or takes the Waveshare module's wires). You need a soldering iron with a fine tip, thin solder (0.5 to 0.8 mm, with flux in it), and a solderless breadboard to hold the pins straight. Work in a room with air moving.

**Which way round.** The pins stick out of the **underside**, the flat side with the gold pads. The side with the metal shield, the USB-C port and the small B and R buttons faces **up**. The long ends of the pins point down; the short ends poke up through the XIAO's edge holes and are soldered from the top.

```
Side view, as it is soldered (the breadboard holds the pins straight)

    USB-C       metal shield        B R
   [=====]  [=================]     . .     <- the XIAO, components UP
  ===o=====o=====o=====o=====o=====o=====o== <- 7 pins a side, each soldered
     |     |     |     |     |     |     |      here, on the top
     |     |     |     |     |     |     |   <- long ends of the pins
  ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~ <- breadboard
```

```
Top view: the 14 holes to solder (USB-C at the top)

            USB-C
  D0  (o)             (o)  5V
  D1  (o)             (o)  GND
  D2  (o)             (o)  3V3
  D3  (o)             (o)  D10
  D4  (o)             (o)  D9
  D5  (o)             (o)  D8
  D6  (o)             (o)  D7
```

1. Hold the XIAO over the breadboard to find two rows of holes as far apart as its two rows of edge holes, then push both pin strips, long ends down, into those rows (7 pins each). [Seeed's getting started page](https://wiki.seeedstudio.com/xiao_esp32s3_getting_started/) has pictures of the board from both sides.
2. Lay the XIAO on them, components up, so every short end comes through a hole. It should sit flat.
3. Solder one corner pin, check the XIAO is still flat and square, then the opposite corner, then all the rest: hold the iron on the pin and the pad together for about 2 seconds, feed in a little solder until it flows round the pin into a small shiny cone, take the solder away, then the iron.
4. Look at each joint: a small cone, not a ball, and **no solder joining two neighbouring pins**. If two are joined, heat them and pull the iron away along the gap, or use desoldering wick.
5. Keep the iron off the metal shield and the USB-C port, and do not put solder on the pads in the middle of the underside: they are extra connections (the battery's among them) that the status screen does not use.
6. Let it cool, then lift it out of the breadboard by its edges, rocking gently.

Then carry on from step 1 of [the Seeed kit](#the-seeed-kit) (or wire it to the Waveshare module below). Nothing else on the XIAO needs soldering. If a small antenna came in the box, leave it off: the status screen does not use Wi-Fi.

### The Waveshare module

Plug each wire of the module's cable onto the board's pin in the table. The wires are labelled on the module's end. Seen from the top with the USB-C port pointing up, the board's pins are (check against [Seeed's pin picture](https://wiki.seeedstudio.com/xiao_esp32s3_getting_started/)):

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
| RST | D0 | Reset (GPIO 1) |
| BUSY | D2 | The screen is busy (GPIO 3) |

D4, D5, D6, D7, D9 and 5V stay free. These are the same pins the Seeed driver board uses, so one program works with both. Fix the module to the panel's four M2 standoffs, tuck the board behind it with a dab of hot glue or a strip of tape so no pins touch metal, and run the USB cable to a USB port on the server.

## Putting the program on the board

Do this once, at home, on any laptop with internet. You need the program file, `openring-status-screen-VERSION.bin` (VERSION is the OpenRing version, for example `0.3.0`), from the [release page](https://github.com/MaceWindu42/hema-openring/releases). The server also keeps a copy at `/usr/local/lib/openring/openring-status-screen.bin`.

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

The server needs OpenRing 0.3.0 or newer. A 0.2.0 server gets it by updating (Settings, Updates on the organiser desk), not by writing the stick again.

## What the screen says

| The screen shows | What it means | What to do |
|---|---|---|
| ![Ready](../screenshots/status-screen-ready.png) | **Ready.** OpenRing is running. At the top, the server's name, `openring.local`, which opens OpenRing in a browser on most networks, and under it the server's number, which always works. A ring station looks for the name by itself, so a station that cannot find the server needs the number ("No server? Type the number."). The QR code opens the front page on a phone or tablet | Nothing |
| ![Two addresses](../screenshots/status-screen-two-addresses.png) | The server has more than one address (for example a second network card). The large one is the main one, the same as the first on the server's own screen | Use the large one, unless your station is on the other network |
| ![Starting](../screenshots/status-screen-starting.png) | **Starting.** OpenRing is starting, or the server is setting up (the first start can take up to 20 minutes on a slow USB stick) | Leave it on and wait |
| ![Problem](../screenshots/status-screen-problem.png) | **Problem**, with the reason: the stick or drive has a problem, something went wrong, no progress for 30 minutes, or OpenRing keeps stopping. The server's own screen says the same, at more length | Look at the server's own screen. Usually: restart the server once |
| ![No word](../screenshots/status-screen-no-word.png) | **No word from the server since HH:MM.** Nothing for 2 minutes: the server is off or stuck, or the cable is out. The address shown may be old | Check the server is on and the cable is in |
| ![Off](../screenshots/status-screen-off.png) | The server was switched off properly at that time. The screen keeps this picture until the server is back | Nothing |
| ![No address](../screenshots/status-screen-no-address.png) | The server has no network address | Plug in the server's network cable |
| ![Waiting](../screenshots/status-screen-waiting.png) | The board has just started and has not heard from the server yet | Wait a minute |
| ![No word yet](../screenshots/status-screen-no-word-yet.png) | The board has been on for 2 minutes and heard nothing | Is the board plugged into the server? Is OpenRing on the server 0.3.0 or newer? |
| ![Too new](../screenshots/status-screen-too-new.png) | The server speaks a newer kind of message than this program reads | Put the program from the server's own release on the board again |

Times are on the 24-hour clock, in the event's time zone (the server itself runs on UTC; OpenRing tells it the event's). The screen does a full refresh, a black and white flash of about two seconds, when the picture changes a lot and after every 10 small changes, which clears faint ghosts. Small changes, such as the time, update without the flash.

**Why the QR code opens the front page:** it is the server's signpost to every screen (ring start-up, the organiser desk, the scoreboards), so it suits anyone who scans it at the rack. The desk alone needs the organiser sign-in, and spectators get the live page from posters, not from the rack. It uses the plain address with the number (`http://192.168.10.112:3400/`), which every phone opens without a certificate or "openring.local".

## For developers

### The messages

The server sends one line of JSON at a time over the USB serial port (115200 baud, ending with a newline, at most 600 bytes):

```
{"v":1,"state":"ready","reason":"OpenRing is running","addr":["192.168.10.112","10.42.0.1"],"name":"openring.local","port":3400,"qr":"http://192.168.10.112:3400/","version":"0.3.0","time":"14:05"}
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
{"v":1,"screen":"openring-status","fw":"0.3.0","result":"ok"}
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
