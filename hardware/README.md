# Things to 3D print

Everything here is an original design, MIT licence. Only test pieces have been printed so far (the compact stand's test plate fitted perfectly), not a whole stand or case: print each fit test first.

## Which folder do I need?

Find the thing you want to print. Each folder holds exactly the files to print for it, numbered in the order to print them, with a short README (times, filament, settings). Download the whole folder with the zip link.

**A ring station** (the case and stand for the scorekeeper's touchscreen). Pick your screen and Raspberry Pi; more in [ring-station-stand](ring-station-stand/README.md).

| You have | Folder | Download |
|---|---|---|
| Hosyond 7 inch screen and a Raspberry Pi 4 | [hosyond-7in-pi4](ring-station-stand/print/hosyond-7in-pi4/) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-hosyond-7in-pi4.zip) |
| Hosyond 7 inch screen and a Raspberry Pi 5 | [hosyond-7in-pi5](ring-station-stand/print/hosyond-7in-pi5/) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-hosyond-7in-pi5.zip) |
| Hosyond 7 inch screen and a Raspberry Pi 4, **compact stand** (stores smaller, no handle or number plate) | [hosyond-7in-pi4-compact](ring-station-stand/print/hosyond-7in-pi4-compact/) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-hosyond-7in-pi4-compact.zip) |
| Hosyond 7 inch screen and a Raspberry Pi 5, **compact stand** | [hosyond-7in-pi5-compact](ring-station-stand/print/hosyond-7in-pi5-compact/) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-hosyond-7in-pi5-compact.zip) |
| Raspberry Pi Touch Display 2 (7 inch) and a Raspberry Pi 4 | [touch-display-2-pi4](ring-station-stand/print/touch-display-2-pi4/) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-touch-display-2-pi4.zip) |
| Raspberry Pi Touch Display 2 (7 inch) and a Raspberry Pi 5 | [touch-display-2-pi5](ring-station-stand/print/touch-display-2-pi5/) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-touch-display-2-pi5.zip) |
| **And for each standard stand:** one ring number plate (01 to 12). The compact stand has no place for one | [ring-numbers](ring-station-stand/print/ring-numbers/) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-ring-numbers.zip) |
| Waveshare 10.1 inch screen and a Raspberry Pi 4 (old screwed stand) | [waveshare-10.1in-pi4](ring-station-stand/v1-waveshare-10.1/print/waveshare-10.1in-pi4/) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-waveshare-10.1in-pi4.zip) |
| Waveshare 10.1 inch screen and a Raspberry Pi 5 (old screwed stand) | [waveshare-10.1in-pi5](ring-station-stand/v1-waveshare-10.1/print/waveshare-10.1in-pi5/) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-waveshare-10.1in-pi5.zip) |
| **And for each Waveshare stand:** one of its own ring number plates | [waveshare-10.1in-ring-numbers](ring-station-stand/v1-waveshare-10.1/print/waveshare-10.1in-ring-numbers/) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-waveshare-10.1in-ring-numbers.zip) |

Not bought a screen yet? Get the Hosyond 7 inch: the stand was made for it first. For the Hosyond there are two stands for the same case. The **standard** stand is one block with a handle, a ring number plate and room for the leads, and the case stores inside it (3.4 litres). The **compact** stand is a low cradle plus a tail that covers the glass in storage: about a third less room (2.15 litres in two pieces), but 5 cm deeper on the table, with no handle or number plate. See [the compact stand](ring-station-stand/compact-stand/README.md). The Waveshare 10.1 inch stand is older, held together with screws and heat-set inserts, and only worth printing if you already have that screen.

**The server rack** (optional: a 10 inch rack that carries the server and network gear to events). More in [server-rack](server-rack/README.md).

| You want | Where | Download |
|---|---|---|
| The rack itself: frame, shelf, gateway and PC mounts, status display panel | Not in this project: the free PrintableRacks builder, linked from [server-rack](server-rack/README.md#print) | From the builder |
| A mount for the UniFi U7 Lite access point (on the rack or a light stand) | [ap-mount/stl](server-rack/ap-mount/stl/) (4 files) | [zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-ap-mount.zip) |
| The carrier for the status screen (the Seeed 2.9 inch e-paper kit) | [screen-carrier](server-rack/screen-carrier/README.md) (1 file) | [screen-carrier.stl](https://github.com/MaceWindu42/hema-openring/raw/main/hardware/server-rack/screen-carrier/screen-carrier.stl) |

## About the downloads

GitHub cannot download a single folder from its folder page, so each folder is also kept as a zip on the [3D print files](https://github.com/MaceWindu42/hema-openring/releases/tag/print-files) page, which is updated by itself whenever these files change on main (`.github/workflows/print-files.yml`, using `print-zips.sh`). Each release of OpenRing carries the same zips too. A zip unpacks to one folder with the files and that folder's README.

To get just one file, open it on GitHub and use the download button.
