# Server rack

A first design for a printed 10 inch rack that carries the server and the network gear to every event. It was planned in the free [PrintableRacks builder](https://printableracks.com/build/). Nothing here has been printed yet.

**[Open this rack in the builder](https://printableracks.com/build/#b=eyJ2ZXJzaW9uIjoxLCJyYWNrIjp7InN5c3RlbUlkIjoicHJpbnRhYmxlcmFja3MtcjIiLCJ1Ijo0LCJkZXB0aE1tIjoyMzAsImNvbG9yIjoiI2JkYjVhNCIsImFjY2VudENvbG9yIjoiIzJiMmQzMCIsInNpZGVQYW5lbHMiOmZhbHNlLCJ0b3BQYW5lbCI6dHJ1ZSwiZmVldCI6InJ1YmJlciIsIm5hbWUiOiJPcGVuUmluZyBzZXJ2ZXIgcmFjayJ9LCJwbGFjZW1lbnRzIjpbeyJpZCI6InBsX214Mm93czV0XzEiLCJwYXJ0SWQiOiJmaXQtdWNnLXVsdHJhLTF1LTEwaW4iLCJ1IjozLCJmYWNlIjoiZnJvbnQifSx7ImlkIjoicGxfbXgyb3gyZHdfMiIsInBhcnRJZCI6InVuaWZpLXVjZy11bHRyYSIsInUiOjMsImZhY2UiOiJmcm9udCIsInBhcmVudElkIjoicGxfbXgyb3dzNXRfMSIsInNsb3QiOjB9LHsiaWQiOiJwbF9teDJveGNsd18zIiwicGFydElkIjoicHgtZGVsbC03MDIwLTF1IiwidSI6MiwiZmFjZSI6ImZyb250In0seyJpZCI6InBsX214Mm94djZqXzQiLCJwYXJ0SWQiOiJzaGVsZi0xdS0xMGluIiwidSI6NCwiZmFjZSI6ImZyb250In0seyJpZCI6InBsX214Mm95M2pkXzUiLCJwYXJ0SWQiOiJwZHUtMTBpbi00IiwidSI6MSwiZmFjZSI6InJlYXIifSx7ImlkIjoicGxfbXgycDk2eHlfMSIsInBhcnRJZCI6ImRpc3BsYXktMXUtMTBpbiIsInUiOjEsImZhY2UiOiJmcm9udCJ9XX0)**. The same design is in [openring-server-rack.json](openring-server-rack.json): in the builder, use the "..." menu to load it.

## The rack

PrintableRacks R2 frame, 10 inch, 4U tall, 230 mm deep. About 262 × 230 × 224 mm outside and 0.9 kg empty.

| Slot | Part | Holds |
|---|---|---|
| U4 | 1U shelf, tray 190 × 168 mm (PrintableRacks) | The access point's PoE adapter, and a travel router or hotspot puck if you use one |
| U3 | 1U mount for UniFi Cloud Gateway Ultra (PrintableRacks) | The gateway |
| U2 | Dell OptiPlex 7020 Micro mount (by Mixmeister, on MakerWorld) | A Dell OptiPlex Micro server. The 7050 Micro has the same case size, about 182 × 178 × 36 mm |
| U1, back | 10 inch 1U 4-outlet power strip (Tupavco, bought), on the rear rails with its sockets facing out | Power for everything in the rack. The plugs stay at the back, away from the front |
| U1, front | 1U status display panel (PrintableRacks), about 40 g | A 2.9 inch e-paper screen that shows the server's address, see [Status screen](#status-screen) |

## Print

About 1.25 kg of PETG in all.

| Part | Filament | Where |
|---|---|---|
| R2 frame, 4U: 9 parts on 5 plates, about 26 hours | 765 g | The builder's parts list ("Download print kit", needs a free account on that site) |
| Gateway mount | 161 g | Print file link in the builder's parts list |
| OptiPlex Micro mount | 115 g | MakerWorld, linked from the builder's parts list |
| 1U shelf | 151 g | Print file link in the builder's parts list |
| 1U status display panel | 40 g | Print file link in the builder's parts list |

The access point mount and the status screen carrier are in this project: see [Things to 3D print](../README.md#which-folder-do-i-need).

The frame parts were sliced for a 256 mm bed. Print the builder's small test piece first: the frame is a first draft its makers have not printed yet.

## Buy

- The 10 inch 1U 4-outlet power strip
- 16 M6 × 12 button-head screws (ISO 7380): 8 for the top and base plates, 8 for the gear
- 56 M6 square nuts, DIN 557, 10 × 10 × 5 mm
- 4 stick-on rubber feet, 12 mm

## Status screen

A small screen on the front of the rack shows the server's address, so a ring station can be pointed at it by hand when "openring.local" does not work (for example when a station lands on a different network). The panel was drawn for a Waveshare 2.9 inch e-Paper module (89.5 × 38 mm board) on four M2 standoffs. The recommended Seeed kit (a XIAO ESP32S3 on Seeed's ePaper driver board, with Seeed's 2.9 inch screen) goes on the same standoffs on a printed [screen carrier](screen-carrier/README.md) with the Waveshare board's outline and holes. What to buy, the wiring, putting the program on the board and what each screen means are in [The status screen](../../docs/setup/status-screen.md). Not tested on a real board yet.

E-paper keeps its picture with no power, so the screen also says when it was last updated and whether OpenRing is running.

## Access point

The access point is not in the rack. A printed mount in [ap-mount/](ap-mount/) puts a UniFi U7 Lite on top of the rack for small rooms, or hangs it face down from a light stand at events.

## Check before printing everything

- **The server's power brick** has no place of its own. With the PoE adapter on the top shelf as well, the shelf gets crowded. Strap the brick to the back of the shelf, or choose a taller frame with a second shelf.
- **Cable room at the back**: 230 mm frame minus a 182 mm PC leaves about 48 mm for the power plug and network leads. Right-angle plugs help.
- **The OptiPlex mount** was drawn for the 7020 Micro. Print it first and check your PC slides in, its rear ports are reachable and its vents stay clear. Take the PC's rubber feet off first.
- **Outside the rack**: the battery backup is too big for a 10 inch rack and sits beside it. The access point goes on a stand near the rings (see [Access point](#access-point)).

See also [Rack, cases and packing](../../docs/setup/6-rack-and-packing.md) and the [ring station stand](../ring-station-stand/).
