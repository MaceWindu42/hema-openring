# Raspberry Pi Touch Display 2 with a Raspberry Pi 5

Everything to print for one ring station on the **Raspberry Pi Touch Display 2 (7 inch)** with a **Raspberry Pi 5** on its back: the screen case (front and back) and the stand it clicks into.

**[Download this folder as one zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-touch-display-2-pi5.zip)**, or open each file below and use the download button.

![The Touch Display 2 case in its stand](../../images/front-td2.png)

## Print, in this order

| Order | File | Time | Filament | Supports |
|---|---|---|---|---|
| 1 | [1-fit-test.stl](1-fit-test.stl): 3 small pieces on one plate | 39 min | 14 g | None |
| 2 | [2-case-front.stl](2-case-front.stl): case front | 3 h 20 min | 81 g | None |
| 3 | [3-case-back.stl](3-case-back.stl): case back | 2 h 57 min | 72 g | None |
| 4 | [4-stand.stl](4-stand.stl): stand | 13 h 52 min | 346 g | None |
| 5 | One ring number plate (your ring's number) from [ring-numbers](../ring-numbers/) | 35 min | 12 g | None |
| | **Everything except the fit test** | **about 20 h 45 min** | **about 510 g** | |

Times and filament are estimates from the size of each part, not from a slicer; expect the slicer to differ by about 20 % either way.

**Print the fit test first** and try it on your screen, as [Fit test first](../../README.md#fit-test-first) in the main README shows. Only then print the big parts.

The case back and the stand are the same for a Pi 4 and a Pi 5; the fit test and the case front are not, so use the ones in this folder (for a Pi 4, use [touch-display-2-pi4](../touch-display-2-pi4/)). The Touch Display 2 sits a quarter turn round in the case, so set `touchscreen_rotation` to `left` or `right` (step 7 of [the assembly](../../README.md#assembly)).

## Settings

- **PETG**, not PLA (PLA goes soft in a hot car, and the clips need PETG's bend).
- 0.4 mm nozzle, 0.2 mm layers, 3 walls, 15 % gyroid infill, 4 top and 4 bottom layers.
- Textured PEI plate at 70 C (on a smooth plate, glue stick as a release layer). Nozzle 240 to 250 C, fan 30 to 50 %.
- **No supports**, for any file. Every file already lies the right way up: do not turn it in the slicer.

## Then

[The main README](../../README.md) has the rest: [what to buy](../../README.md#what-to-buy) (rubber feet, felt pads, a heatsink, and about 300 g of washers for the stand's weight pockets), [putting it together](../../README.md#assembly) and [using and storing it](../../README.md#using-and-storing-it).
