# Ring station stand, version 1 (Waveshare 10.1 inch only)

This folder keeps the first, screwed design of the ring station stand for the **Waveshare 10.1-DSI-TOUCH-A** screen with a Raspberry Pi 5 or Pi 4. It has not been converted to the newer two-piece case and stand in the folder above, because a one-piece case for this screen would be about 245 mm wide, too wide for a 256 mm printer bed with a safe margin; the case would have to be split and joined again, which is what the newer design avoids.

**What to print:** the folder for your board, numbered in print order, and one ring number plate:

| You have | Folder | Download |
|---|---|---|
| Waveshare 10.1 inch screen and a Raspberry Pi 4 | [print/waveshare-10.1in-pi4](print/waveshare-10.1in-pi4/) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-waveshare-10.1in-pi4.zip) |
| Waveshare 10.1 inch screen and a Raspberry Pi 5 | [print/waveshare-10.1in-pi5](print/waveshare-10.1in-pi5/) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-waveshare-10.1in-pi5.zip) |
| And for each stand: one ring number plate | [print/waveshare-10.1in-ring-numbers](print/waveshare-10.1in-ring-numbers/) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-waveshare-10.1in-ring-numbers.zip) |

It is unchanged from before: a split bezel, a split deck, a Pi pod, two struts, a weighted base with a screwed lid, a handle and a slide-in number plate, held together with M3 heat-set inserts and screws. **It has never been printed.**

| Path | What |
|---|---|
| `stand.scad` | The model (also still contains the old 7 inch Touch Display 2 version, which the newer design replaces) |
| `DIMENSIONS.md` | Every dimension used and its source |
| `print/` | The 10.1 inch parts, one folder per board (fit test, bezel halves, deck pieces, pod, struts, base, weight lid, handle, numbered in print order) and one for the number plates |
| `images/` | Pictures of the 10.1 inch stand |
| `build.sh` | Rebuilds the 10.1 inch files with OpenSCAD in Docker, straight into `print/` (`sh build.sh` from Git Bash) |

The full assembly guide for this version (the screws and inserts to buy, and how it goes together) is in [an older copy of the main README](https://github.com/MaceWindu42/hema-openring/blob/62b5bb69f1a3f344afaa2a7a191f9fa7a93562f6/hardware/ring-station-stand/README.md), from before the version 2 redesign.
