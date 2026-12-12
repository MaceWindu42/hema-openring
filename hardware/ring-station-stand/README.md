# Ring station case and stand

## Which folder do I need?

Find the screen and the Raspberry Pi you have. Its folder holds exactly the files to print for one ring station, numbered in the order to print them, with a short README (times, filament, settings). Download the whole folder with the zip link.

| You have | Folder | Download |
|---|---|---|
| Hosyond 7 inch screen and a Raspberry Pi 4 | [print/hosyond-7in-pi4](print/hosyond-7in-pi4/) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-hosyond-7in-pi4.zip) |
| Hosyond 7 inch screen and a Raspberry Pi 5 | [print/hosyond-7in-pi5](print/hosyond-7in-pi5/) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-hosyond-7in-pi5.zip) |
| Hosyond 7 inch screen and a Raspberry Pi 4, **compact stand** | [print/hosyond-7in-pi4-compact](print/hosyond-7in-pi4-compact/) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-hosyond-7in-pi4-compact.zip) |
| Hosyond 7 inch screen and a Raspberry Pi 5, **compact stand** | [print/hosyond-7in-pi5-compact](print/hosyond-7in-pi5-compact/) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-hosyond-7in-pi5-compact.zip) |
| Raspberry Pi Touch Display 2 (7 inch) and a Raspberry Pi 4 | [print/touch-display-2-pi4](print/touch-display-2-pi4/) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-touch-display-2-pi4.zip) |
| Raspberry Pi Touch Display 2 (7 inch) and a Raspberry Pi 5 | [print/touch-display-2-pi5](print/touch-display-2-pi5/) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-touch-display-2-pi5.zip) |
| **And for each standard stand:** one ring number plate (01 to 12). The compact stand has no place for one | [print/ring-numbers](print/ring-numbers/) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-ring-numbers.zip) |
| Waveshare 10.1 inch screen and a Raspberry Pi 4 (old screwed stand) | [waveshare-10.1in-pi4](v1-waveshare-10.1/print/waveshare-10.1in-pi4/) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-waveshare-10.1in-pi4.zip) |
| Waveshare 10.1 inch screen and a Raspberry Pi 5 (old screwed stand) | [waveshare-10.1in-pi5](v1-waveshare-10.1/print/waveshare-10.1in-pi5/) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-waveshare-10.1in-pi5.zip) |
| **And for each Waveshare stand:** one of its own ring number plates | [waveshare-10.1in-ring-numbers](v1-waveshare-10.1/print/waveshare-10.1in-ring-numbers/) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-waveshare-10.1in-ring-numbers.zip) |

Not bought a screen yet? Get the **Hosyond 7 inch**: this design was made for it first.

**Standard or compact?** For the Hosyond there are two stands for the same case. The standard stand (below) is one block with a handle, a ring number plate and room for the leads, and the case stores inside it: 3.4 litres. The [compact stand](compact-stand/README.md) is a low cradle plus a tail that covers the glass in storage: about a third less room (2.15 litres, in two pieces), twice as hard to tip over, but 5 cm deeper on the table, with no handle, number plate or place for the leads. The Waveshare 10.1 inch stand is older, held together with screws and heat-set inserts, and only worth printing if you already have that screen.

To get just one file, open it on GitHub and use the download button. Everything else in this folder (`stand.scad`, `build.sh`, `tools/`, `images/`) is for changing the design, not for printing.

## About the design

A 3D-printable case and desk stand for a HEMA OpenRing ring station: a 7 inch touchscreen with a Raspberry Pi screwed to its back, on the scorekeeper's table at a ring.

There are only **two things**:

- the **screen case**: a front and a back that snap together round the screen and the Pi;
- the **stand**: one printed piece.

The case slides down into the stand and clicks in. To pack up, lift it out, turn it round so the screen faces the stand, and slide it back in: the screen is then protected inside a closed block that you carry by its handle.

No glue, no heat-set inserts, and no screws other than the four that hold the Pi onto the screen (they come with the screen).

It is designed first for the **Hosyond 7 inch DSI touchscreen (800 x 480) with a Raspberry Pi 4**. The same files also cover a Pi 5 on that screen, and the Raspberry Pi Touch Display 2 (7 inch) with a Pi 4 or Pi 5. The older, screwed stand for the Waveshare 10.1 inch screen is kept in [v1-waveshare-10.1](v1-waveshare-10.1/): that screen is too wide for a one-piece case on a 256 mm printer bed.

It is an original design, written from scratch in OpenSCAD (`stand.scad`) and fully adjustable.

## Status: not printed yet

**The standard stand and the case have not been printed or fitted to a real screen yet.** (The compact stand's test plate has: see [the compact stand](compact-stand/README.md).) The Hosyond numbers come from its user manual's drawing and the owner's own measurement; a few were read off photos. Every number and its source is in [DIMENSIONS.md](DIMENSIONS.md), with the uncertain ones marked "unverified". **Print the 40 minute fit test first** (below) and correct anything it shows before printing the big parts.

What has been checked, in software only: stand-in models of the screen, the Pi, its ribbon, a heatsink, and plugs and leads in the power, HDMI and USB ports were placed in the model, and no printed part touches any of them, in use or in storage; the printed parts touch each other only where they are meant to (seams, the case standing on the stand, the number plate in its pocket); every file is a closed solid; and every part fits the Bambu Lab A1 bed with at least 10 mm to spare.

## Pictures

In use, from the scorekeeper's side, from the hall, and from the side:

![In use, front](images/front.png)
![In use, back](images/back.png)
![In use, side](images/side.png)

Stored: the case is turned round and slid in screen first. The cut-away shows the glass facing the open windows of the stand, with nothing near it:

![Stored](images/storage.png)
![Stored, cut through](images/storage-section.png)

The parts, pulled apart (case front, screen with the Pi on it, case back, stand with the ring number):

![Exploded](images/exploded.png)

## What to print

For the **Hosyond 7 inch screen with a Pi 4**, the folder [print/hosyond-7in-pi4](print/hosyond-7in-pi4/) holds:

| | Part | File | Time | Filament |
|---|---|---|---|---|
| 1st | Fit test (3 small pieces, one plate) | `1-fit-test.stl` | 39 min | 14 g |
| 2 | Case front | `2-case-front.stl` | 2 h 29 min | 60 g |
| 3 | Case back | `3-case-back.stl` | 2 h 16 min | 54 g |
| 4 | Stand | `4-stand.stl` | 12 h 59 min | 324 g |
| 5 | Ring number plate (pick your number, 01 to 12) | `ring-number-01.stl` in [print/ring-numbers](print/ring-numbers/) | 35 min | 12 g |
| | **Everything except the fit test** | | **about 18 h 20 min** | **about 450 g** |

These are **estimates** from the size and surface of each part (`tools/stl_report.py`), not from a slicer: 0.2 mm layers, 3 walls, 15 % infill, PETG. Expect the slicer to differ by about 20 % either way.

The other folders hold the same four files, made for their screen and board (see [Which folder do I need?](#which-folder-do-i-need)). The case back and the stand are the same for a Pi 4 and a Pi 5 on one screen, so they are simply in both folders; the fit test and the case front differ. The Touch Display 2 parts are bigger: case front 3 h 20 min and 81 g, case back 2 h 57 min and 72 g, stand 15 h 48 min and 395 g.

![The Touch Display 2 version](images/front-td2.png)

The number plates fit every stand in this design.

## Print settings (PETG on a Bambu Lab A1)

- **PETG**, not PLA: PLA goes soft in a hot car, and PETG bends without snapping, which the clips need.
- 0.4 mm nozzle, 0.2 mm layers, at least 3 walls, 15 % gyroid infill, 4 top and bottom layers.
- Textured PEI plate at 70 C (on a smooth plate use glue stick as a release layer). Nozzle 240 to 250 C, fan 30 to 50 %. Dry the filament if it has been out for a while.
- **No supports.** Every file is already lying the right way up; do not turn it. The case front prints lip down, the case back outside face down, the stand standing on its base, the number plate face up.
- Number plate: add a colour change (pause) at 2.0 mm for a bold number.

The parts that bend are sized for PETG so that they bend by about 1 to 2 % of their thickness, well inside what PETG takes again and again (it yields at about 4 %):

| Bending part | Size | Bends by |
|---|---|---|
| Glass clips in the case side walls (8) | 24 long, 2.4 thick | 1.5 |
| Catches on the case back (6) | 14 long, 1.8 thick | 1.4 |
| Brightness push tab (9) | 18 long, 2.4 thick | about 1 |
| Stand latch arm (A) | 32 long, 2.5 thick | 2 at the tooth |

All of them are 2.4 mm or thinner, so with 3 walls they print solid.

## What to buy

- 4 self-adhesive rubber feet, 12.7 mm round.
- 4 thin self-adhesive felt pads, about 10 mm round and 1 mm thick.
- A stick-on heatsink for the Pi 4 (recommended: the case is vented but closed).
- About 300 g of M12 steel washers (24 mm across) or 24 mm coins, for weight. Not optional: the stand is kept shallow for storage and relies on them to stay put.
- Optional: a short USB extension lead to leave in the Pi for a keyboard.

## The screws

There are **four**, and they come with the screen: the four M2.5 x 4 screws that hold the Pi on the screen's copper standoffs, exactly as the screen's manual shows. Nothing else is screwed. The screen's own corner holes are not used; the case holds the screen with clips and with four posts on the back that rest on its corner pillars.

## Measure before you print

Most numbers come from the Hosyond manual's drawing, and the owner has already measured the Pi's height (8 mm off the back of the screen). With a ruler or calipers, please check these few against your screen before the full print. If one is off, change the named setting at the top of `stand.scad` and run `sh build.sh`.

| Check | Expected | Setting |
|---|---|---|
| The screen's circuit board, outside size | 164.9 x 102.0 | `gw`, `gh` |
| Front of the glass to the back of the circuit board (the board's edge) | 8.25 | `hos_back_z` |
| Where the brightness button is: it sits on the edge that the Pi's power and HDMI ports point at; measure from the corner on the Pi's USB side to the middle of the button | 20.5 | `hos_btn_x` (= 164.9 minus your number) |
| Height of the brass corner pillars above the back of the board | 4 | the `lumps` line |
| Where the picture starts: lit area to the board edge, along the short sides and the long sides | about 3 and 7 on the short sides, 4 and 11 on the long sides | `active` |

## Fit test first

`1-fit-test.stl` in your print folder (39 minutes, no supports; this picture is the Hosyond one with a Pi 4) has three pieces:

![Fit test](images/fit-test.png)

1. **Corner piece** (front left): a bottom corner of the case front with the lip and one glass clip. Press it onto the matching corner of your screen, glass side into the lip.
   - The screen should drop in with a little play (about 0.3 mm a side) and not rock.
   - The clip should click over the back edge of the circuit board and hold it, without the screen rattling.
   - Turn the screen on: the lip must not hide any of the picture.
2. **Port gauge** (the long L): the bottom and side walls of the case round the Pi's ports, cut off at the front of the glass. Lay the screen face down on the table, Pi up, and stand the gauge on the table round the matching corner, its walls touching the screen's edges.
   - Plug in your USB-C power lead and your micro-HDMI lead (HDMI 0, the one next to the power socket) through the big opening: both should go straight in without the gauge pushing on them.
   - A USB plug should go into the upper USB port through the side window.
   - The tab with the U-shaped slot should sit right in front of the brightness button: press it and the backlight should change (short press, 10 % brighter).
3. **Latch piece** (middle): a slice of the stand with the latch. Slide the gauge's side wall down past the latch (like the case going in): the tooth should click into the small notch in the wall, and pressing the tab on top of the latch arm downwards should free it.

If something is off, change the setting, run `sh build.sh`, and print the fit test again.

## Assembly

![Every hole in the case](images/holes-case.png)

The case, from behind and below. Every hole and opening:

| | This hole is for |
|---|---|
| 1 | The Pi's power (USB-C) and HDMI plugs. The leads go down from here into the stand. |
| 2 | A USB keyboard, in the Pi's upper USB port. |
| 3 | Reaching the microSD card (with tweezers; ease the display ribbon aside), and seeing the ribbon. |
| 4 | Air: slots over the Pi, in the top wall and in the bottom wall. Warm air rises out of the top. |
| 5 | The stand's latch clicks in here. There is one on each side, so the case latches either way round. |
| 6 | The two catches that hold the back on. Press both in with a pen or fingernail to open the case. |
| 7 | The two tongues of the back hook in here. |
| 8 | The four glass clips that hold the screen in the front before the back goes on. |
| 9 | Push tab for the screen's brightness button. |

![The stand from the front](images/holes-stand-front.png)
![The stand from behind](images/holes-stand-back.png)
![The stand from underneath](images/holes-stand-under.png)

| | This part or hole is for |
|---|---|
| A | The latch. It clicks into notch 5 on the case. Press its tab down to release the case. |
| B | Four recesses for the felt pads. |
| C | The leads drop down here and run back under the arch. |
| D | The leads come out of the back of the stand here. Inside there are two grips that hold them. |
| E | Weight pockets, open underneath: press in M12 washers or 24 mm coins. |
| F | Recesses for the rubber feet. |
| G | The handle: put your fingers in the gap and hold the top bar. |
| H | Pocket for the ring number plate. |
| I | Two big windows: air for the Pi in use, and nothing near the glass in storage. |
| J | Finger notches, so you can reach the brightness tab (9) with the case in the stand. |

1. **Pi on the screen**, as the screen's manual shows: the four copper standoffs, the Pi with its four M2.5 x 4 screws, and the short (5 cm) ribbon from the screen's display connector to the Pi's DISPLAY connector. No power wires: spring pins on the screen touch the Pi's 5 V pins from underneath. Peel off the screen's protective film (or at least its pull tab, which sticks out past the edge).
2. **Screen into the case front.** Lay the front lip down on a soft cloth. Lower the screen in, glass down, with the Pi's power and HDMI ports towards the big opening (1). Press the edges of the board down until the four clips (8) click over it.
3. **Back on.** Hook the two tongues on one long edge of the back into the slots (7), swing the back down, and press until both catches (6) click.
4. **Stand.** Stick the rubber feet into (F) and the felt pads into (B). Press in any weights (E). Slide the number plate down into its pocket (H) from the handle gap (G) until it clicks.
5. **Leads.** Plug the USB-C power lead and the micro-HDMI lead (HDMI 0, next to the power socket) into the Pi through the opening (1): push each plug straight in, it goes about 3 cm deep. Lay the leads into the stand: down into (C), back under the arch, through the two grips inside, and out at (D).
6. **Case into the stand.** Screen towards you, slide the case down between the side walls until the latch (A) clicks.
7. **Turn the picture over.** The case holds the screen upside down (so that the Pi's ports point down at the stand), so tell the station once: in `openring.txt` on the card's `bootfs` drive, set `touchscreen_rotation=inverted`. The ring station turns the picture and the touch together; tap a corner to check. (The Touch Display 2 is turned a quarter turn instead: `left` or `right`, whichever is upright.)

## Using and storing it

- **Take the case out:** press the latch tab (A) down with your thumb and lift the case up out of the stand.
- **Store it:** unplug the leads, coil them and push them into the stand through the big windows (I), so they lie on the floor inside. Turn the case round so the screen faces the stand and slide it in exactly as before until the latch clicks. Only the case's rim rests on the felt pads; the glass faces the open windows. Carry it by the handle (G).
- **Brightness:** press tab (9), on the bottom edge of the case, through the finger notch (J): a short press makes it 10 % brighter (it wraps round to 10 % after 100 %), holding it for 3 seconds turns the backlight off, and a short press turns it back on. If the touchscreen ever goes completely dark while the station carries on, this is the first thing to try: the button is easy to hold by accident while carrying or adjusting the screen.
- **microSD card:** through hole (3) with tweezers, or open the back (press the two catches 6).

## How it works

- **The case.** The front is a tray with a 2 mm lip that covers only the black border round the picture. The screen drops in glass down and four clips in the side walls click over the back edge of its circuit board. The back covers everything, including the Pi, the ribbon and the spring power pins; four posts on its inside stop just short of the screen's brass corner pillars, so a hard jab on the glass is carried straight into the back and the stand. The power and HDMI opening and the keyboard window are open towards the back edge and closed by the back, so they print without any overhang.
- **Sliding in and latching.** The stand has a ledge the case stands on, a backboard it leans on at 20 degrees from vertical (comfortable for a seated scorekeeper; `tilt` changes it), and two short side walls with lips that hold the case's edges. The latch is a printed spring arm in the right-hand side wall with a small tooth; the case's rounded corner pushes it aside on the way in, and it clicks into notch 5. Pressing its tab down bends the arm outwards and lets the case go.
- **Storage.** The case is the same thickness front to back and has a latch notch in both side walls, so it fits the same slot either way round. Turned round, its rim rests on four felt pads and the glass faces the two big windows: the nearest anything gets to the visible glass is the backboard's middle bar, about 2.7 mm away, and the check `check_id = 6` confirms nothing of the stand comes within 2.5 mm.
- **Stability.** A rough estimate from the model (stand about 0.29 kg, case 0.13 kg, screen about 0.25 kg, Pi 0.06 kg): with about 300 g of washers in the pockets, a push square to the glass at the very top of the picture needs about 7.4 N (0.75 kg) to start tipping it backwards, and roughly twice that in the middle of the screen; a firm tap is 1 to 3 N. Without the washers it is about 4.9 N at the top, which is why they are part of the build. Rubber feet stop it sliding. The rear panel leans 10 degrees from vertical (`rear_beta`): more lean is steadier but deeper to store. At 25 degrees, as first designed, the stand was 41 mm deeper (4.5 litres stored instead of 3.4).
- **Air.** Air comes in through the port opening and the bottom slots, rises past the Pi and leaves through the top slots and the back.

## Files

| Path | What |
|---|---|
| `stand.scad` | The model. The main settings are at the top: `screen`, `board`, `tilt`, `clr` (0.3 mm sliding clearance per side), the wall thicknesses, the clip sizes, and the Hosyond measurements |
| `DIMENSIONS.md` | Every dimension used, with its source, and which ones are unverified |
| `build.sh` | Makes every STL (straight into the `print/` folders) and picture with OpenSCAD in Docker (`openscad/openscad:dev`), runs the collision checks and prints the size and estimate table. Run it from Git Bash on Windows: `sh build.sh` |
| `tools/build-inside.sh` | The part of the build that runs inside the container |
| `tools/stl_report.py` | Size, bed fit, volume and print estimates for STL files |
| `print/` | Every printable part, already the right way up: one folder per screen and board, and one for the ring number plates (see [Which folder do I need?](#which-folder-do-i-need)) |
| `images/` | The pictures |
| `v1-waveshare-10.1/` | The older screwed stand, kept for the Waveshare 10.1 inch screen |

To change something, edit the setting in `stand.scad` (or pass it with `-D`, for example `-D 'tilt=25'`) and run `sh build.sh`.

## Licence

MIT, the same as the rest of HEMA OpenRing: see [LICENSE](../../LICENSE).
