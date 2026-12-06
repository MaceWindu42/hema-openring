# Waveshare 10.1 inch screen with a Raspberry Pi 4 (old screwed stand)

Everything to print for one ring station on the **Waveshare 10.1-DSI-TOUCH-A** screen with a **Raspberry Pi 4**, in the older, screwed design (version 1). **It has never been printed.** If you have not bought a screen yet, choose one of the 7 inch screens in [the newer design](../../../README.md#which-folder-do-i-need) instead: it needs no screws, glue or heat-set inserts.

**[Download this folder as one zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-waveshare-10.1in-pi4.zip)**, or open each file below and use the download button.

![The stand, from the scorekeeper's side](../../images/front.png)

## Print, in this order

| Order | File | Part | Time | Filament | Supports |
|---|---|---|---|---|---|
| 01 | [01-fit-test.stl](01-fit-test.stl) | fit test: 5 small pieces on one plate | 34 min | 12 g | None |
| 02 | [02-bezel-left.stl](02-bezel-left.stl) | bezel, left half | 1 h 08 min | 26 g | None |
| 03 | [03-bezel-right.stl](03-bezel-right.stl) | bezel, right half | 1 h 07 min | 26 g | None |
| 04 | [04-deck-left.stl](04-deck-left.stl) | deck, left piece | 2 h 21 min | 57 g | None |
| 05 | [05-deck-right.stl](05-deck-right.stl) | deck, right piece | 1 h 47 min | 43 g | None |
| 06 | [06-pod.stl](06-pod.stl) | pod (the cover over the Pi 4) | 2 h 45 min | 67 g | **Yes**, under the SD card tunnel only (see Settings) |
| 07 | [07-strut-left.stl](07-strut-left.stl) | strut, left | 56 min | 21 g | None |
| 08 | [08-strut-right.stl](08-strut-right.stl) | strut, right | 56 min | 21 g | None |
| 09 | [09-base.stl](09-base.stl) | base | 8 h 32 min | 212 g | None |
| 10 | [10-weight-lid.stl](10-weight-lid.stl) | weight lid | 2 h 09 min | 51 g | None |
| 11 | [11-handle.stl](11-handle.stl) | handle | 45 min | 16 g | None |
| 12 | One plate from [waveshare-10.1in-ring-numbers](../waveshare-10.1in-ring-numbers/) | ring number plate | 39 min | 14 g | None |
| | **Everything except the fit test** | | **about 23 h** | **about 555 g** | |

Times and filament are estimates, not from a slicer; expect about 20 % either way. Every part except the fit test and the pod is the same for a Pi 4 and a Pi 5 (for a Pi 5, use [waveshare-10.1in-pi5](../waveshare-10.1in-pi5/)).

**Print the fit test first** and try it on your screen and Pi before the rest.

## Settings

- **PETG**, 0.4 mm nozzle, 0.2 mm layers, 4 top and 4 bottom layers, nozzle 240 to 250 C, textured PEI plate at 70 C.
- 3 walls and 15 % gyroid infill; **4 walls and 30 % infill for the struts (07, 08) and the handle (11)**.
- Every file already lies the right way up: do not turn it.
- **Supports:** none, except for `06-pod.stl`: it needs support under the ceiling of the SD card tunnel. Use support on the build plate only, and paint it (or use a support enforcer) just there.
- Number plate: a colour change (pause) at 2.0 mm gives a bold number.

## Then

This design is held together with M3 heat-set inserts and screws. The list of screws and inserts and the assembly steps are in [the version 1 guide](https://github.com/MaceWindu42/hema-openring/blob/62b5bb69f1a3f344afaa2a7a191f9fa7a93562f6/hardware/ring-station-stand/README.md) (an older copy of the main README, from before the newer design): see "Hardware" and "Assembly" there. More about this version: [v1-waveshare-10.1](../../README.md).
