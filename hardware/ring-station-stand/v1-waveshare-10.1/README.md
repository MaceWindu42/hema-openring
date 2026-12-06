# Ring station stand, version 1 (Waveshare 10.1 inch only)

This folder keeps the first, screwed design of the ring station stand for the **Waveshare 10.1-DSI-TOUCH-A** screen with a Raspberry Pi 5 or Pi 4. It has not been converted to the newer two-piece case and stand in the folder above, because a one-piece case for this screen would be about 245 mm wide, too wide for a 256 mm printer bed with a safe margin; the case would have to be split and joined again, which is what the newer design avoids.

It is unchanged from before: a split bezel, a split deck, a Pi pod, two struts, a weighted base with a screwed lid, a handle and a slide-in number plate, held together with M3 heat-set inserts and screws. **It has never been printed.**

| Path | What |
|---|---|
| `stand.scad` | The model (also still contains the old 7 inch Touch Display 2 version, which the newer design replaces) |
| `DIMENSIONS.md` | Every dimension used and its source |
| `stl/` | The 10.1 inch parts as they were exported: bezel halves, deck pieces, pods for the Pi 5 and Pi 4, struts, base, weight lid, handle, number plates, fit tests |
| `images/` | Pictures of the 10.1 inch stand |
| `build.sh` | Rebuilds the 10.1 inch files with OpenSCAD in Docker (`sh build.sh` from Git Bash) |

The full assembly guide for this version is in the history of `hardware/ring-station-stand/README.md` (before the version 2 redesign).
