# The compact stand (option E): a low cradle and a tail that covers the glass

The second stand for the Hosyond 7 inch screen, beside the standard one: it stores in about a third less room (two pieces, 2.15 litres, against the standard stand's 3.4), and the tail covers the glass in the bag. Choose it if storage matters most; choose the standard stand for a handle, a ring number plate and a place for the leads. The case is the same for both.

> **How far it is tested:** the test plate (see the end) was printed on 2026-12-11 and fitted perfectly: the joint and the cover's click. A whole cradle and tail have not been printed yet, so the open points below are still open. The numbers come from the model and rough sums.

**Print files:** [hosyond-7in-pi4-compact](../print/hosyond-7in-pi4-compact/) and [hosyond-7in-pi5-compact](../print/hosyond-7in-pi5-compact/), each with the case and both fit tests.

## What it is

The standard stand stores the case inside itself, so the stand is as big as the case's in-use pose. Option E splits it in two:

- the **cradle**: the front of the standard stand, unchanged: the two pedestals with their weight pockets, the cheeks and lips, the latch, the cable arch and bay, the finger notches for the brightness tab, and the rubber feet. The backboard is cut at 45 mm up the slope, and the top bar, side walls and rear panel are gone;
- the **tail**: a flat plate the size of the case front with two side skirts and a low end wall. **In use** it lies upside down behind the cradle, standing on its skirts, its front 20 mm slid into a dovetail at the back of the cradle, and gives the stand its depth. **In storage** it slides onto the front of the case, over the glass, and clicks into the case's two latch notches.

The **case is the standard stand's case, unchanged** (`stand.scad` is included, not changed). Only the Hosyond 7 inch is built here (the cradle and tail are the same for a Pi 4 and a Pi 5); the checks also pass for the Touch Display 2.

![In use](images/use.png)
![In use, from behind](images/use-back.png)
![In use, from the side](images/use-side.png)
![Stored: the cradle, and the case with the tail on its glass](images/storage.png)
![The two printed parts](images/parts.png)

## Against the standard stand, same scale

![In use, from the scorekeeper's side](images/compare-use.png)
![In use, from the side](images/compare-side.png)
![In use, from above](images/compare-top.png)
![Stored](images/compare-storage.png)

## Sizes

Bounding boxes from the STLs (`statics.py`), Hosyond 7 inch with a Pi 4:

| | Standard stand | Option E |
|---|---|---|
| Stored | one block, 185.4 x 123.8 x 148.8 mm, **3.41 L** | cradle 185.4 x 82.9 x 86.6 mm (1.33 L) and case with cover 174.9 x 109.7 x 42.8 mm (0.82 L): **2.15 L**, two pieces |
| In use (case and stand) | 185.4 x 123.8 x 148.8 mm, 3.41 L | 185.4 x 172.6 x 150.6 mm, 4.82 L: 49 mm deeper on the table |
| Printed parts | stand 286 g, 11 h 28 min | cradle 160 g, 6 h 27 min; tail 64 g, 2 h 40 min |
| Weight pockets | 6, about 0.32 kg of M12 washers when full | the same 6 |

Stored, option E is **63 % of the standard stand** (about a third less), not half. The cradle's box is mostly air: 1.33 L of box for 0.32 L of plastic, set by the cheeks (86.6 mm high, for the lips and the latch) and the pedestals (82.9 mm deep, for the pockets and the joint).

## Statics (rough)

Same method for both, by `statics.py`: printed parts from their STL at 15 % infill, case 0.13 kg, screen 0.25 kg, Pi 0.06 kg at the centres of their models, washers 300 g shared over the pockets. A push square to the glass (backwards and slightly down); it tips about the rearmost support (the standard stand: its rear feet; E: the far end of the tail). The standard stand's figures come out as the main README's (4.9 and 7.4 N at the top), which checks the method.

Push to tip it backwards (N):

| | No washers, middle | No washers, top | 300 g, middle | 300 g, top |
|---|---|---|---|---|
| Standard | 8.5 | 4.9 | 13.0 | 7.4 |
| **E, with the tail** | **21.5** | **10.0** | **32.7** | **15.3** |
| E, cradle alone (tail left off) | 2.9 | 1.8 | 4.9 | 3.0 |

Push to slide it backwards, at the top of the picture (N), friction 0.5 for rubber feet and 0.25 for bare PETG (both guesses):

| | No washers | 300 g |
|---|---|---|
| Standard, on its rubber feet | 4.6 | 6.5 |
| E, weight on the cradle's rubber feet | 4.2 | 6.2 |
| E, if the bare tail edges carry their share | 2.9 | 4.3 |

So with the tail, option E needs about twice the standard stand's push to tip it, but like the standard stand it **slides before it tips**, and sliding is no better than the standard stand. A firm tap is 1 to 3 N. The review's estimate was 11 N at the top; the model gives more because the tail reaches 90 mm behind the cradle (to 129 mm behind the ledge, against the standard stand's rear feet at 73 mm). **Without the tail it tips at 3 N**: the tail is not optional.

## How it works

- **The joint.** The cradle's pedestals are cut down behind the backboard to a floor 21.5 mm up, with a hook on each outer side whose 45 degree underside holds the tail's bevelled edges (a dovetail, printable without support). The tail's plain front 20 mm slides in from behind until it stops. When the screen is pushed back, the floor lifts the tail's front and the hooks press its edges down: the cradle and tail act as one piece, tipping only about the tail's far end. The tail stands on the rear ends of its skirts; their edges rise 4 mm towards the front and the floor is set 0.5 mm high (for rubber feet 2.3 mm proud), so it never rests on the front of its skirts.
- **The leads** drop into the bay, pass under the arch, through the grip on the cradle floor, and run out under the tail (17 mm clear under its end wall).
- **The cover.** The plate rests only on the flat of the case's front lip: over the lip window it is recessed 1 mm, so the glass is 3 mm away and nothing comes within 2.5 mm (check 7). The skirts hug the case's side walls; a finger in each skirt has a 45 degree bump that clicks into the latch notch (the same notch the cradle's latch uses in use). The end wall sits against the case's bottom edge below the brightness tab and the port opening. Slide it on from the bottom edge, unplugged.

## Checks

`build.sh` runs these for the Hosyond and the Touch Display 2, each with a Pi 4 and a Pi 5 (16 checks per screen):

| | Pair | Result |
|---|---|---|
| 0 | Cradle against the case in use (ledge, cheeks, lips, felt pads, latch tooth in its notch) | contact only, zero volume |
| 1 | Cradle against the screen, Pi, plugs and leads in use (the arch and bay) | empty |
| 2 | Tail in use against the cradle (the joint) | contact only: the tail's front resting on the floor |
| 3 | Tail in use against the case | empty |
| 4 | Tail in use against the stand-ins | empty |
| 5 | Cover against the case it sits on | contact only: the plate on the lip |
| 6 | Cover against the screen and Pi | empty |
| 7 | Cover against a 2.5 mm zone in front of the visible glass | empty |

The build also re-exports the standard Hosyond stand from `stand.scad` and confirms it is byte for byte the kit's `4-stand.stl`.

## What it gives up

- **The handle and the closed carry block.** Two loose pieces to pack; the case's back and edges are bare in storage (only the glass side is covered).
- **The ring number plate.** There is no rear panel; the backboard's back is 45 mm tall, too small for the standard 60 x 74 plate. A smaller plate or a sticker would be a new design.
- **Somewhere to keep the leads.** The standard stand keeps them coiled inside; here they go in the bag.
- **Table depth.** 49 mm deeper in use, and the scorekeeper cannot leave the tail out.
- One of the standard stand's two lead grips.

## Open points and risks

1. **Rubber foot height** (assumed 2.3 mm proud) sets how the tail sits. Taller feet tilt the tail nose up (harmless); with no feet the cradle's rear feet hover. Measure the real bumpers.
2. **Play in the joint.** 0.3 mm clearance over a 20 mm joint lets the screen top rock about 4 mm before the tail takes over, once the push passes the cradle's own 3 N limit. A tighter fit may be needed.
3. **Nothing locks the tail in.** A pull towards the scorekeeper can slide the cradle off it. May need a snap bump.
4. **Sliding.** The tail stands on bare PETG edges; a strip of rubber under the skirt ends would help.
5. **The cover's hold** is two 1 mm bumps on 6 mm fingers: the click force is unknown, and the bumps share the latch notches, so their wear matters.
6. **The short backboard** carries the case only up to 45 mm, with the upper felt pads at 38 mm. Untested for a hard jab at the top of the glass.
7. **Touch Display 2.** Checks pass, but no files are built: its cradle would be about 210 mm wide, which fits a 220 mm bed with little margin.

## The test plate

`2-fit-test-compact.stl` in each print folder (about 57 min, 21 g, no supports): (a) the right-hand hook and floor of the cradle's joint, (b) the matching front corner of the tail, (c) a bottom corner of the cover with its finger.

- Slide (b) into (a): it should slide in with a little drag, stop at the end, and not lift out or rock more than a fraction of a millimetre at the hook.
- Press (c) onto the matching corner of a printed **case front** (`3-case-front.stl`, slid on from the bottom edge): the finger should click into the latch notch and hold, and come off with a firm pull. Look along the glass: the plate must not touch it.

Printed and fitted perfectly on 2026-12-11. Print one cradle and tail and check the open points above on a real table before printing a set.

## Files

| Path | What |
|---|---|
| `cradle.scad` | The model. Includes `../stand.scad` unchanged; its own settings (`bb_cut`, `foot_proud`, `tp`, `L_ins`, `bev`, ...) and parts (`part="e-cradle"`, `"e-tail"`, `"e-fit"`, scenes, `"e-check"`) |
| `../print/hosyond-7in-pi4-compact/`, `../print/hosyond-7in-pi5-compact/` | The print folders: the case's fit test, the test plate, the case front and back (copied from the standard kit for that Pi), the cradle on its base and the tail outside face down |
| `images/` | The pictures above, plus `joint-section.png` (a cut across the joint) and `cover-section.png` (a cut across the covered case through the fingers) |
| `build.sh`, `build-inside.sh` | Build everything here in Docker (`openscad/openscad:dev`, container `openring-cradle-build`) and run the checks and `statics.py`: `sh build.sh` from Git Bash, after `../build.sh` (the print folders take the case files from the standard kits). Writes the two compact print folders and this folder, never the standard kits |
| `statics.py` | Sizes, masses and the tip and slide sums, from the STLs in `build/` |

![The joint, cut across, from behind](images/joint-section.png)
![The cover on the case, cut through the fingers](images/cover-section.png)
![The test plate](images/fit-test.png)
