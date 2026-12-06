# 6. Rack, cases and packing

Venues are usually borrowed, so the kit is built to arrive, run and leave in a day, with nothing fixed to a wall.

## The rack

A 10 inch rack (about 254 mm wide) is the small cousin of a server rack and suits this gear well. Everything stays cabled inside it between events, so setting up is: put the rack down, plug it into one wall socket, run one cable to the access point.

| Slot | What goes in it | Mount |
|---|---|---|
| 1 | The server and its power brick | A 10 inch mount for your PC model |
| 2 | The UniFi gateway | A 10 inch mount for the gateway |
| 3 | PoE adapter, travel router, hotspot puck | A plain shelf with cradles |
| 4 | Power strip and spare leads | A plain shelf or a blank panel with cable holes |

The battery backup is too heavy for a printed rack. It travels beside it in the tote, and the rack plugs into it.

### Printing it

- **Print in PETG, not PLA.** PLA softens at about the temperature of a parked car in summer, and the gateway and PC run warm.
- The frame can be printed, or built from four lengths of aluminium extrusion with printed corners, which is stiffer and better for carrying.
- A 254 mm part just fits a 256 mm print bed. If your slicer refuses it, many designs come split in two.

### Designs to look at

These were found by search but have not been checked. Look at the fit and the licence on each listing before printing.

| For | Search for | Check |
|---|---|---|
| Small office PC | "OptiPlex Micro 10 inch rack mount" on Printables or MakerWorld (similar searches for Lenovo Tiny and HP Mini) | That it fits your exact model: measure |
| UniFi Cloud Gateway Ultra | "UCG-Ultra 10 inch rack mount" on Printables | Print in PETG: these gateways run hot |
| The frame | "Modular 10 inch rack" on Printables | How it is braced, and whether it is meant to be carried |
| Pi and 10.1 inch screen | "Waveshare 10.1 DSI case" on Printables or MakerWorld | That it is for the 10.1-DSI-TOUCH-A and the HDMI ports stay reachable |

## Ring station stand

The Pi screws to the back of the Waveshare screen, so the case is really a back cover and a stand. A good stand:

- holds the screen at a low angle on a table, steady under a jabbing finger;
- leaves the Pi's HDMI and power ports reachable;
- lets the cooler breathe;
- gives the power and TV leads something to grip, so a tug does not pull a plug;
- carries a large ring number on the back, facing the hall.

Design or choose it with the real screen in hand, not from a drawing.

An original printable case and stand is in [hardware/ring-station-stand](../../hardware/ring-station-stand/README.md): a two-piece case that clicks together round the screen and the Pi, and a one-piece stand it slides into and latches. For storage the case comes off, turns round and latches face down into the stand, so the glass is protected. It fits the Hosyond 7 inch DSI screen (800 x 480) or the official 7 inch Touch Display 2, with a Pi 4 or Pi 5; the only screws are the four that hold the Pi on the screen. The older screwed design for the Waveshare 10.1 inch is kept beside it. None of it has been printed yet, so print the fit test first. [Things to 3D print](../../hardware/README.md#which-folder-do-i-need) says which folder of files to print for your screen and Pi, and has a one-click download for each.

## Packing list

**The rack case:** server, gateway, PoE adapter, travel router, battery backup, power strip, cabled and labelled. A **setup card** in the lid with:

- where each thing plugs in;
- the scoring Wi-Fi name and password;
- the spectator Wi-Fi name;
- the server's address and `openring.local`;
- the server's user name (not the password);
- the order to switch things on (see [Event day](7-event-day.md)).

**The access point:** on a speaker or lighting tripod, with the long network lead.

**One tote per ring**, numbered to match its Pi: Pi and touchscreen on their stand, power supply, TV lead, a short extension lead, paper score sheets and pens.

**TVs:** in their boxes or padded bags, with stands or a table each.

**Power:** a long extension and a power strip per ring, gaffer tape, cable covers for anything crossing a walkway.

**Spares:** one complete ring kit, two written SD cards, spare HDMI and power leads, two USB sticks for backups, the spare server drive and a screwdriver.

**Posters:** for the door and each ring (see [Overview screens and spectators' phones](5-screens-and-phones.md)).
