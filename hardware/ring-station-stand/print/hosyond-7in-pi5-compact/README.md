# Hosyond 7 inch screen with a Raspberry Pi 5: the compact stand

Everything to print for one ring station on the **Hosyond 7 inch DSI touchscreen (800 x 480)** with a **Raspberry Pi 5**, with the **compact stand** (option E): the same screen case as the standard kit, a low cradle, and a tail that stands behind the cradle in use and covers the glass in storage. It stores in about a third less room than the [standard stand](../hosyond-7in-pi5/) (2.15 litres in two pieces, against 3.4), but has no handle, no ring number plate and nowhere to keep the leads, and is about 5 cm deeper on the table. More in [the compact stand](../../compact-stand/README.md).

**[Download this folder as one zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-hosyond-7in-pi5-compact.zip)**, or open each file below and use the download button.

![The compact stand in use](../../compact-stand/images/use.png)

## Print, in this order

| Order | File | Time | Filament | Supports |
|---|---|---|---|---|
| 1 | [1-fit-test.stl](1-fit-test.stl): the case's fit test, 3 small pieces on one plate | 39 min | 14 g | None |
| 2 | [2-fit-test-compact.stl](2-fit-test-compact.stl): the compact stand's fit test (the joint, and a corner of the cover) | 57 min | 21 g | None |
| 3 | [3-case-front.stl](3-case-front.stl): case front | 2 h 29 min | 60 g | None |
| 4 | [4-case-back.stl](4-case-back.stl): case back | 2 h 16 min | 54 g | None |
| 5 | [5-cradle.stl](5-cradle.stl): cradle | 6 h 27 min | 160 g | None |
| 6 | [6-tail-cover.stl](6-tail-cover.stl): tail, which is also the glass cover | 2 h 40 min | 64 g | None |
| | **Everything except the fit tests** | **about 13 h 50 min** | **about 340 g** | |

Times and filament are estimates from the size of each part, not from a slicer; expect the slicer to differ by about 20 % either way.

**Print both fit tests first.** The case's fit test is checked on your screen as [Fit test first](../../README.md#fit-test-first) shows; the compact stand's as [The test plate](../../compact-stand/README.md#the-test-plate) shows. The compact test plate was printed and fitted perfectly on 2026-12-11; a whole cradle and tail have not been printed yet, so check [the open points](../../compact-stand/README.md#open-points-and-risks) with your first one before printing a set.

The case back, the cradle and the tail are the same for a Pi 4 and a Pi 5; the case's fit test and the case front are not, so use the ones in this folder (for a Pi 4, use [hosyond-7in-pi4-compact](../hosyond-7in-pi4-compact/)).

## Settings

- **PETG**, not PLA (PLA goes soft in a hot car, and the clips need PETG's bend).
- 0.4 mm nozzle, 0.2 mm layers, 3 walls, 15 % gyroid infill, 4 top and 4 bottom layers.
- Textured PEI plate at 70 C (on a smooth plate, glue stick as a release layer). Nozzle 240 to 250 C, fan 30 to 50 %.
- **No supports**, for any file. Every file already lies the right way up: do not turn it in the slicer.

## Then

[The main README](../../README.md) has the rest: [what to buy](../../README.md#what-to-buy) (rubber feet, felt pads, a heatsink, and about 300 g of washers for the cradle's weight pockets: the cradle has the same six pockets as the standard stand) and [putting the case together](../../README.md#assembly). The tail slides into the back of the cradle for use, and onto the case's front, from the bottom edge, for storage: see [How it works](../../compact-stand/README.md#how-it-works).
