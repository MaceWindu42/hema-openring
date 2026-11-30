# Status screen carrier

A small printed plate that lets the rack's "1U status display panel" (drawn by PrintableRacks for the Waveshare 2.9 inch e-Paper Module) hold the Seeed kit instead: Seeed's bare 2.9 inch screen on the front, Seeed's driver board with the XIAO on the back. It has the Waveshare board's outline (89.5 × 38 mm) and its four M2 holes, so it screws onto the panel's standoffs in the module's place. Original design, MIT licence. **Not printed or tried yet.**

![The carrier with the screen's outline on it](preview.png)

What to buy and how the status screen works: [The status screen](../../../docs/setup/status-screen.md).

## Print

[screen-carrier.stl](screen-carrier.stl), PETG or PLA, flat back on the bed, no supports, 0.2 mm layers. About 8 g and 20 minutes. The two guide edges are 0.6 mm wide, so turn off any "remove thin walls" setting in the slicer.

## Putting it together

1. Plug the XIAO into Seeed's driver board and clip the screen's ribbon into the driver board's connector (see the [status screen page](../../../docs/setup/status-screen.md#the-seeed-kit)).
2. Put a strip of thin double-sided tape on the carrier's front, between the guide edges.
3. Lay the screen on it face up, ribbon end at the notch, its ends on the two small marks in the front face. Press it down.
4. Fold the ribbon gently round the notch to the back. Do not crease it.
5. Stick the driver board to the carrier's back with two strips of 2 mm double-sided foam tape (the foam clears the pins under its socket), its ribbon connector near the notch and the XIAO's USB-C port pointing out past the carrier's edge.
6. Screw the carrier onto the panel's four M2 standoffs, screen towards the window, ribbon notch on the same side as the Waveshare module's ribbon would be (on PrintableRacks' pictures of the panel).

## Check the fit

Where the glass sits along the board was measured off Waveshare's picture of its module, not taken from a drawing, so it may be a millimetre or so out. Before taping the screen down for good:

- Screw the bare carrier onto the panel and look through the window from the front. The two marks on the carrier's **back** show where the screen's picture area will start and end: both should sit just inside the window.
- If the picture area would be cut off at one end, move the screen that way on the tape (the guide edges keep it straight), or change `glass_x` in [screen-carrier.scad](screen-carrier.scad) and print again.

Not checked yet: the real panel's standoffs and window, the length of Seeed's ribbon (it must reach round the notch to the driver board), and the driver board's size on the back.

## Changing it

Every size is a named number at the top of [screen-carrier.scad](screen-carrier.scad). To build it again, from this folder:

```
openscad -o screen-carrier.stl screen-carrier.scad
```
