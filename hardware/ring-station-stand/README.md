# Ring station stand

A 3D-printable desk stand and back cover for a HEMA OpenRing ring station: a Raspberry Pi screwed to the back of a DSI touchscreen, sitting on the scorekeeper's table at a ring. It holds the screen at a comfortable angle for someone sitting down, stays put when the screen is jabbed, keeps the cables gripped, and carries a large ring number on the back for the hall to see.

It is an original design, written from scratch in OpenSCAD (`stand.scad`), and fully parametric. It comes in four versions from the same file:

| Screen | Board | Files |
|---|---|---|
| Waveshare 10.1-DSI-TOUCH-A (10.1 inch, 1280 x 800) | Raspberry Pi 5 | `stl/*.stl` without `-7in`, pod and fit test ending `-pi5` |
| Waveshare 10.1-DSI-TOUCH-A | Raspberry Pi 4 Model B | the same, pod and fit test ending `-pi4` |
| Raspberry Pi Touch Display 2, 7 inch | Raspberry Pi 5 | files with `-7in`, pod and fit test ending `-7in-pi5` |
| Raspberry Pi Touch Display 2, 7 inch | Raspberry Pi 4 Model B | files with `-7in`, pod and fit test ending `-7in-pi4` |

## Status: not printed yet

**This stand was designed from the makers' published drawings and has never been printed or fitted to a real screen.** Several numbers it depends on were read off pictures rather than taken from a printed dimension; they are all listed as "unverified" in [DIMENSIONS.md](DIMENSIONS.md) and are named parameters at the top of `stand.scad`. Print the fit test first (below) and correct any parameter it shows to be wrong before printing the full stand.

The model has been checked in software: stand-in models of the screen, the Pi, its cooler, the SD card and straight plugs in every port were placed in the assembly, and no printed part touches them; the printed parts only meet each other at their mating faces; every STL is a closed solid (OpenSCAD's Manifold backend reports `NoError`); and every part fits the Bambu Lab A1 bed with at least 10 mm to spare.

## Pictures

Front (scorekeeper's side), back (hall side), side and exploded, 10.1 inch screen with a Pi 5:

![Front](images/front.png)
![Back](images/back.png)
![Side](images/side.png)
![Exploded](images/exploded.png)

The 7 inch version:

![Front, 7 inch](images/front-7in.png)
![Back, 7 inch](images/back-7in.png)
![Side, 7 inch](images/side-7in.png)
![Exploded, 7 inch](images/exploded-7in.png)

## How it works

- **Bezel.** A frame with a 2 mm lip that wraps the edge of the glass. The lip covers only the black border (3.5 mm over a 5.5 mm border on the 10.1 inch screen, 6 mm over a 16.6 mm border on the 7 inch), never the picture. It is printed lip down, so the lip is the first layers and nothing overhangs.
- **Deck.** A flat 4 mm back cover. It lies on the screen's back, is screwed into the bezel walls, and holds the screen with four M2.5 screws into the screen's own corner mounting holes. The screen is clamped between the lip and the deck. A cut-out lets the Pi, which is already screwed to the screen, come through.
- **Pod.** A ventilated cover over the Pi and the display ribbon. Its walls have windows, open down to the deck, for:
  - the power socket and both micro-HDMI ports on the bottom side (HDMI 0, next to the power socket, takes a normal straight or right-angle plug);
  - the USB and Ethernet ports on the side, so a keyboard can be plugged in to type the event code;
  - on the Pi 4, the audio jack too, with the bottom wall kept 4 mm off the board edge so the jack never presses on it.

  The roof is slotted over the whole Pi for the Active Cooler, with more slots above the GPIO header. For a Pi 4 the roof also has four holes for a 30 mm fan over the processor.
- **SD card access** without taking anything apart:
  - 10.1 inch with a Pi 5: an open channel in the side of the pod reaches the card;
  - 10.1 inch with a Pi 4: a short tunnel, because the Pi 4's display ribbon runs right over the card edge;
  - 7 inch: a notch in the pod wall beside the card. On this screen the display ribbon wraps round the SD card edge of the Pi, so you may need to ease the ribbon aside, or use tweezers. The fit test lets you check this before printing the full stand.
- **Ribbon protection.** The ribbon and the screen's power lead stay entirely under the pod.
- **Stand.** Two side struts bolt to the deck and to a weighted base. The screen leans back 20 degrees from vertical, which suits a seated scorekeeper (`tilt` changes it). The struts are printed lying flat, so the force of a tap runs along the layers, not across them.
- **Base.** Wide and low:
  - a front ridge and a shaped seat hold the bottom edge of the bezel;
  - underneath are cells for a steel weight or coins, closed by a screwed lid, and four recesses for rubber feet;
  - two clips on top grip the USB-C power lead and the micro-HDMI lead with an S bend, so a tug on the cable does not reach the plug;
  - a pocket stows a short micro-HDMI adapter.
- **Carry handle.** A bar across the back of the struts, with finger grooves underneath.
- **Ring number.** A plate slides down into a dovetail pocket on the back, facing the hall. A small bump on each edge holds it when the stand is carried. Plates for rings 1 to 12 are in `stl/`, in two sizes (10.1 inch and 7 inch). The number is raised 1.2 mm: change filament colour at that height for a bold number.

### Does it need splitting?

- **10.1 inch: yes.** The frame is 246 mm wide, which would leave only 5 mm on each side of the 256 mm bed. So:
  - the bezel is two halves, joined in the top and bottom walls by 24 mm overlapping laps, each with two M3 countersunk screws into heat-set inserts;
  - the deck is two pieces cut at a different place (150 mm from the left, seen from the back), so each deck piece bridges the bezel joint and the bezel bridges the deck joint;
  - the pod also bolts across the deck joint;
  - no joint relies on glue.
- **7 inch: no.** Every part prints in one piece (the bezel is 196 x 135 mm).

### Stability

Rough hand estimate for the 10.1 inch stand without added weight, about 1.35 kg in all:

- a hard poke in the middle of the screen, along the screen's surface normal, needs about 30 N (3 kg force) to start tipping it backwards;
- a poke at the very top edge needs about 11 N;
- 500 g of steel in the base raises those by about a third.

Rubber feet stop it sliding. Add the weight if your scorekeepers are heavy-handed.

## Fit test first

Print the fit test for your screen and board before anything else. Use one of these:

- `stl/fit-test.stl` (10.1 inch with a Pi 5);
- `stl/fit-test-pi4.stl`;
- `stl/fit-test-7in-pi5.stl`;
- `stl/fit-test-7in-pi4.stl`.

It takes about half an hour (estimated, see the parts table), and needs no supports. It has five small pieces:

1. **Two bezel corners** (bottom left and bottom right of the screen, seen from the back), printed lip down.
2. **Two deck corners** with the screen's corner screw holes, 2 mm thick.
3. **A port gauge:** an L-shaped slice of the pod walls round the bottom and side ports. Its legs stand on the screen's metal back where the deck would be.

![Fit test](images/fit-test.png)

Check, with the Pi screwed to the screen as it will be in use:

1. **Glass corner fit.** Press each bezel corner onto the matching bottom corner of the glass, lip on the front:
   - the glass should drop in with a slight play (about 0.3 mm a side) and not rock;
   - the lip should rest flat on the black border;
   - the lip must not cover any lit pixels: turn the screen on and look.
2. **Edge clearance.** The glass edge should not touch the bezel wall hard anywhere along the 20 mm of each side.
3. **Corner screw holes.** Hold a bezel corner on the glass corner, then lay the matching deck corner on the back of the screen with its outer edges flush with the outside of the bezel corner's walls (both have the same outline). The hole must sit over the screen's threaded corner hole closely enough that an M2.5 screw starts by hand. Do this at **both** bottom corners.

   On the 10.1 inch screen the two corners are different on purpose: the hole is about 7.7 mm from the glass edge on the side with the screen's connectors and about 13.2 mm on the other side. That reading of Waveshare's drawing is the one most worth confirming.
4. **Pi height.** Stand the port gauge on the back of the screen round the Pi, legs down, with its windows over the ports. The legs should touch the screen's metal back (or, on the 7 inch screen, the top of a mounting clip) at the same moment the windows line up with the ports. If the windows are too high or too low:
   - 10.1 inch: correct `pi_seat_z` (where the 25 mm pillars start);
   - 7 inch: correct `pi_standoff`.
5. **Port windows.** Plug the real leads through the gauge:
   - your USB-C power plug;
   - your micro-HDMI plug in HDMI 0 (straight or right-angle), and HDMI 1 if you use it;
   - a USB keyboard plug in each USB port;
   - on a Pi 4, an audio plug if you use one.

   Every plug should seat fully without the gauge pushing on it.
6. **Ribbon and SD card (7 inch especially).** With the ribbon fitted, check that you can get the microSD card out past it. The ribbon wraps round the card edge on this screen. If you cannot, note how far the ribbon stands off the board edge and raise `ribbon_room_7` in `stand.scad` to widen the pod on that side.

If anything is off, change the parameter in `stand.scad`, run `build.sh`, and print the fit test again.

## Parts and print estimates

The figures below are **estimates**, not slicer output: no slicer was run. They come from each STL's volume and surface area (`tools/stl_report.py`), assuming:

- 0.2 mm layers, 3 walls, 4 top and bottom layers, 15 % infill;
- an average flow of 5.5 mm3/s;
- 6 minutes of heating and levelling per plate;
- PETG at 1.27 g/cm3.

Expect the real times to differ by about 20 % either way. Every part fits the A1 bed with at least 10 mm to spare on each side.

**10.1 inch**

| Part | File | Size as printed (mm) | Est. PETG | Est. time |
|---|---|---|---|---|
| Bezel, left half | `stl/bezel-left.stl` | 135 x 162 x 13 | 26 g | 1 h 08 min |
| Bezel, right half | `stl/bezel-right.stl` | 135 x 162 x 13 | 26 g | 1 h 07 min |
| Deck, left piece | `stl/deck-left.stl` | 153 x 162 x 4 | 57 g | 2 h 21 min |
| Deck, right piece | `stl/deck-right.stl` | 92 x 162 x 4 | 43 g | 1 h 47 min |
| Pod, Pi 5 | `stl/pod-pi5.stl` | 130 x 90 x 45 | 67 g | 2 h 46 min |
| Pod, Pi 4 (instead of the Pi 5 pod) | `stl/pod-pi4.stl` | 130 x 90 x 45 | 67 g | 2 h 45 min |
| Strut, left | `stl/strut-left.stl` | 58 x 138 x 18 | 21 g | 56 min |
| Strut, right | `stl/strut-right.stl` | 58 x 138 x 18 | 21 g | 56 min |
| Base | `stl/base.stl` | 222 x 170 x 29 | 212 g | 8 h 32 min |
| Weight lid | `stl/weight-lid.stl` | 166 x 116 x 2 | 51 g | 2 h 09 min |
| Handle | `stl/handle.stl` | 194 x 14 x 12 | 16 g | 45 min |
| Ring number plate (one of 01 to 12) | `stl/ring-number-01.stl` | 47 x 114 x 3 | 14 g | 39 min |
| Fit test, Pi 5 | `stl/fit-test-pi5.stl` | 89 x 131 x 50 | 11 g | 33 min |
| Fit test, Pi 4 | `stl/fit-test-pi4.stl` | 89 x 131 x 50 | 12 g | 34 min |
| **Whole stand with a Pi 5 pod and one number plate** | | | **553 g** | **23 h 07 min** |

**7 inch**

| Part | File | Size as printed (mm) | Est. PETG | Est. time |
|---|---|---|---|---|
| Bezel | `stl/bezel-7in.stl` | 196 x 135 x 12 | 41 g | 1 h 43 min |
| Deck | `stl/deck-7in.stl` | 196 x 135 x 4 | 62 g | 2 h 34 min |
| Pod, Pi 5 | `stl/pod-7in-pi5.stl` | 101 x 90 x 25 | 37 g | 1 h 35 min |
| Pod, Pi 4 (instead of the Pi 5 pod) | `stl/pod-7in-pi4.stl` | 101 x 90 x 25 | 37 g | 1 h 35 min |
| Strut, left | `stl/strut-left-7in.stl` | 53 x 109 x 18 | 16 g | 44 min |
| Strut, right | `stl/strut-right-7in.stl` | 53 x 109 x 18 | 16 g | 44 min |
| Base | `stl/base-7in.stl` | 195 x 140 x 29 | 159 g | 6 h 26 min |
| Weight lid | `stl/weight-lid-7in.stl` | 139 x 87 x 2 | 33 g | 1 h 24 min |
| Handle | `stl/handle-7in.stl` | 167 x 14 x 12 | 14 g | 39 min |
| Ring number plate (one of 01 to 12) | `stl/ring-number-7in-01.stl` | 43 x 97 x 3 | 11 g | 31 min |
| Fit test, Pi 5 | `stl/fit-test-7in-pi5.stl` | 89 x 167 x 30 | 13 g | 37 min |
| Fit test, Pi 4 | `stl/fit-test-7in-pi4.stl` | 89 x 167 x 30 | 13 g | 38 min |
| **Whole stand with a Pi 5 pod and one number plate** | | | **388 g** | **16 h 20 min** |

Each time includes 6 minutes of heating, so several small parts on one plate take less than their sum. `stl/fit-test.stl` is the same file as `stl/fit-test-pi5.stl`.

## Print settings (PETG on a Bambu Lab A1)

Print everything in **PETG**, not PLA. PLA softens in a hot car.

- **Nozzle:** 0.4 mm.
- **Layers:** 0.2 mm; 3 walls (4 for the struts and the handle); 4 top and 4 bottom layers.
- **Infill:** 15 % gyroid; 30 % for the struts and the handle. More infill in the base only adds useful weight (and time).
- **Temperatures:**
  - nozzle 240 to 250 C;
  - bed 70 C on the textured PEI plate. On a smooth plate use glue stick as a release layer: PETG can bond to smooth PEI hard enough to tear it.
- **Fan:** 30 to 50 %.
- **Orientation:** every STL is already in its print orientation. Do not rotate them:
  - bezel: lip down;
  - deck: inner face down;
  - pod: roof down;
  - struts: lying flat;
  - base: bottom down;
  - number plates: face up.
- **Supports:**
  - none, except **`pod-pi4.stl` on the 10.1 inch screen**: it needs support under the ceiling of the SD card tunnel. Use support on the build plate only, and paint it or use a support enforcer just there.
  - The long windows in the pod are open at one end, so they do not need support.
  - The number pocket in the deck is printed open side up and needs none.
- **Number plates:** add a filament change (pause) at the height where the digits start (2.0 mm) for a contrasting number.
- **Dry the PETG** if it has been out for a while; wet PETG strings and makes weak layers.

## Hardware

Quantities for the 10.1 inch stand; the 7 inch figure follows where it differs.

| Item | Qty 10.1 in | Qty 7 in | Used for |
|---|---|---|---|
| M3 heat-set insert, short (M3 x 4 mm long, about 4.6 mm outside, 4.0 mm hole) | 34 | 26 | bezel walls (12 / 8), bezel lap joints (4 / 0), deck for the pod (4) and the struts (4), base for the struts (4) and the lid (4), handle ends (2) |
| M3 x 8 countersunk screw (ISO 10642) | 12 | 8 | deck to bezel walls |
| M3 x 6 countersunk screw | 8 | 4 | bezel lap joints (4 / 0), weight lid (4) |
| M3 x 10 countersunk screw | 2 | 2 | handle, through the struts |
| M3 x 8 button or pan head screw | 12 | 12 | pod tabs (4), struts to deck (4), struts to base (4) |
| M2.5 x 8 countersunk screw | 4 | 4 | deck into the screen's corner holes. Check the thread depth first and use M2.5 x 6 if 8 bottoms out. Never force it |
| Self-adhesive rubber feet, 12.7 mm round (they sit in 1.2 mm deep recesses) | 4 | 4 | base |
| Steel flat bar offcuts, washers or coins | up to about 0.9 kg | up to about 0.5 kg | weight cells, optional |
| 30 mm 5 V fan with 24 mm hole spacing, and 4 M3 x 10 screws | 1 | 1 | Pi 4 only, optional |

The Pi itself is mounted with whatever came with the screen: the four M2.5 x 25 pillars on the Waveshare screen, or the Touch Display 2's own standoffs and screws.

## Assembly

You need a soldering iron with an insert tip (or a plain conical tip) at about 230 C for the inserts, and a 2.5 mm and a 2 mm hex key or the right screwdrivers.

1. **Inserts.** Press the M3 inserts in while the parts are cool and clean:
   - bezel: the holes on the back edge of the top and bottom walls; on the 10.1 inch left half, also the two holes in the inner lap tabs, from the side that faces the other half;
   - deck: the four pod tab holes and the four strut holes, from the back;
   - base: the four strut holes on top and the four lid holes underneath;
   - handle: one in each end.

   Keep each insert square and flush, or slightly below the surface.
2. **Pi on the screen.** Mount the Pi and connect it as the screen maker describes:
   - **Waveshare 10.1 inch:** four 25 mm pillars, then the DSI ribbon and the 5 V and GND lead.
   - **Pi 4 on the 10.1 inch:** route the ribbon up from the screen connector first, then over to the Pi, so it passes above the SD card tunnel and not through it.
   - **Touch Display 2:** the Pi screws straight onto the display's standoffs, with USB and Ethernet towards the bottom of the portrait panel.
3. **Bezel** (10.1 inch). Put the two halves together and fit the four M3 x 6 countersunk screws through the top and bottom walls into the lap inserts.
4. **Screen in.** Lay the bezel lip down on a soft cloth and lower the screen into it, glass down.
5. **Deck.**
   - Lower the deck (both pieces on the 10.1 inch) over the back, with the Pi coming up through the opening.
   - Fit the M3 x 8 countersunk screws into the bezel walls.
   - Then fit the four M2.5 screws into the screen's corner holes, just snug: they only need to hold the screen against the lip.
6. **Pod.** Check that the ribbon and the power lead lie flat and that the SD card is reachable. Then set the pod on the deck and fit its four M3 x 8 screws through the tabs.
7. **Struts.** Screw each strut's front flange to the deck with two M3 x 8.
8. **Handle.** Put the handle bar between the struts, its ends in the shallow recesses, and fit an M3 x 10 countersunk screw through each strut into it.
9. **Base.**
   - Stand the screen in the base, the bottom of the bezel in the seat behind the front ridge.
   - Fit two M3 x 8 through each strut's foot into the base.
   - Add any weight to the cells, fit the lid with four M3 x 6 countersunk screws, and stick on the rubber feet.
10. **Ring number.** Slide the plate down into the pocket from the top edge until it clicks.
11. **Cables.**
    - Plug the USB-C power lead and the micro-HDMI lead (HDMI 0, next to the power socket) in through the bottom window.
    - Lead both down behind the screen and press them into the two clips on the base with an S bend between the clips.
    - A keyboard plugs into any USB port through the side window.
12. **7 inch only: rotate the picture.** The Touch Display 2 is a portrait panel.
    - In the Raspberry Pi desktop: Screen Configuration, choose Left or Right, whichever is upright in this stand.
    - Without a desktop: add `video=DSI-1:720x1280@60,rotate=90` (or `270`) to `/boot/firmware/cmdline.txt` and set the touch overlay to match, as Raspberry Pi's Touch Display 2 documentation describes.

## Files

| Path | What |
|---|---|
| `stand.scad` | The model. Key parameters are at the top: `screen`, `board`, `tilt`, `clr`, the wall thicknesses, the screen, Pi and cooler numbers, the screw and insert sizes |
| `DIMENSIONS.md` | Every dimension used, with its source, and which ones are unverified |
| `build.sh` | Exports every STL and picture with OpenSCAD in Docker (`openscad/openscad:dev`, Manifold backend), runs the collision checks and prints the size and estimate table. Run it from Git Bash on Windows |
| `tools/build-inside.sh` | The part of the build that runs inside the container |
| `tools/stl_report.py` | Size, bed fit, volume and print estimates for STL files |
| `stl/` | Every printable part, in print orientation |
| `images/` | The preview pictures |

To change something, edit the parameter in `stand.scad` (or pass it with `-D`, for example `-D 'tilt=25'`) and run `sh build.sh`.

## Licence

MIT, the same as the rest of HEMA OpenRing: see [LICENSE](../../LICENSE). This design was inspired by the general idea of Kbfly's "RPi-5 Touch Console Enclosure" on MakerWorld (a screen in a sleeve, ports open, a desk angle), but no part of that model was downloaded, copied or traced.
