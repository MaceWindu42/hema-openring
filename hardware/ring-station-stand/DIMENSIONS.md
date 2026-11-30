# Dimensions used in stand.scad

Every number the stand is built from, where it came from, and how sure it is.
All values are in millimetres.

**Status words**

- **drawing**: printed as a number on the maker's own dimension drawing.
- **derived**: worked out by adding or subtracting drawing numbers. The working is shown.
- **unverified**: read off a picture by measuring pixels, inferred from a photo, or a sensible guess. Check these with the fit-test pieces before printing the full stand.

## Coordinate system

All screen numbers below use the same frame as `stand.scad`:

- looking at the **front** of the screen, in landscape;
- X to the right, Y up, origin at the bottom-left corner of the glass;
- Z points **backwards**, away from the viewer: the glass front is Z = 0.

Pi board numbers use the Raspberry Pi drawing frame: `px` along the long edge from the
edge without USB or Ethernet (the SD card edge), `py` up from the edge with the USB-C and
micro-HDMI ports, as seen from the component side.

## Sources

| Key | Document |
|---|---|
| WS-PAGE | Waveshare product page, https://www.waveshare.com/10.1-dsi-touch-a.htm |
| WS-DRAW | Waveshare outline drawing on that page, `10.1-DSI-TOUCH-A-details-size.jpg` |
| WS-WIKI | Waveshare wiki, https://www.waveshare.com/wiki/10.1-DSI-TOUCH-A (interface layout image and the Pi 5 mounting photo) |
| PI5-DRAW | Raspberry Pi 5 mechanical drawing, RP-008347-DS-1, from https://pip.raspberrypi.com (category Raspberry Pi 5) |
| PI4-DRAW | Raspberry Pi 4 mechanical drawing, RP-008343-DS-1, from https://pip.raspberrypi.com (category Raspberry Pi 4 Model B) |
| COOL-DRAW | Raspberry Pi Active Cooler mechanical drawing, RP-008187-DS-1, from https://pip.raspberrypi.com (category Raspberry Pi Active Cooler) |
| TD2-BRIEF | Raspberry Pi Touch Display 2, 7 inch product brief, RP-010429-MM-3, page 4 "Physical specification", from https://pip.raspberrypi.com (category Raspberry Pi Touch Display 2) |
| TD2-DOCS | Raspberry Pi documentation, https://www.raspberrypi.com/documentation/accessories/touch-display-2.html |

Raspberry Pi's drawings say themselves that all dimensions are approximate and for reference.

## Waveshare 10.1-DSI-TOUCH-A (`screen = "waveshare-10.1"`)

Native landscape, 1280 x 800.

### Outline and thickness

| What | Value | Status | Source and working |
|---|---|---|---|
| Glass outline | 239.00 x 147.00 | drawing | WS-DRAW front view |
| Glass corner radius | 2.00 | drawing | WS-DRAW "R2.00" |
| Active area | 217.18 x 135.96 | drawing | WS-DRAW |
| Active area margin, left and right | 10.91 | derived | (239.00 - 217.18) / 2 = 10.91; WS-DRAW labels 10.91 on the left |
| Active area margin, top and bottom | 5.52 | derived | WS-DRAW labels 5.52 at the top; (147.00 - 135.96 - 5.52) = 5.52 at the bottom |
| Cover glass thickness | 1.10 | drawing | WS-DRAW side view |
| Glass front to back of the metal body | 6.60 | drawing, interpretation unverified | WS-DRAW side view "6.60". Read as glass front to the flat back plate; the zoomed side view supports this |
| Total thickness (glass front to the top of the studs and connectors on the back) | 10.80 | drawing | WS-DRAW "10.80"; WS-PAGE text says "the total thickness of the LCD is only 10.8mm" |
| Weight | 740 g | drawing | WS-PAGE "0.74 kg" |

### Back plate and mounting holes

| What | Value | Status | Source and working |
|---|---|---|---|
| Metal back plate | 230.70 x 145.10 | drawing | WS-DRAW back view |
| Corner holes, thread | M2.5 | drawing | WS-DRAW "M2.50" |
| Corner hole spacing | 218.10 x 133.00 | drawing | WS-DRAW |
| Corner hole to back plate edge, sideways | 6.30 | drawing | WS-DRAW; 6.30 + 218.10 + 6.30 = 230.70 checks |
| Corner hole to back plate edge, up and down | 6.05 | drawing | WS-DRAW; 6.05 + 133.00 + 6.05 = 145.10 checks |
| Corner hole to glass edge, on the connector side | 7.67 | drawing, interpretation unverified | WS-DRAW "7.67". Read as hole to glass edge, because 7.67 - 6.30 = 1.37 matches the thin glass strip seen on that side of the back view |
| Corner hole to glass edge, on the far side | 13.23 | derived | 239.00 - 7.67 - 218.10 = 13.23. Matches the wider glass strip seen on that side of the back view |
| Corner hole to glass edge, top and bottom | 7.00 | drawing, interpretation unverified | WS-DRAW "7.00" next to "6.05"; 7.00 - 6.05 = 0.95 of glass beyond the plate, and 147.00 - 133.00 - 7.00 = 7.00 at the top checks |
| Corner holes in stand.scad frame | (13.23, 7.00), (231.33, 7.00), (13.23, 140.00), (231.33, 140.00) | derived | The back view is mirrored when seen from the front, so the 7.67 side is on the right |
| Back plate in stand.scad frame | X 6.93 to 237.63, Y 0.95 to 146.05 | derived | from the rows above |
| Height of the studs at the corner holes (top at Z = 10.80) | 4.20 above the plate | unverified | the side view shows parts reaching the 10.80 line at the extreme ends, where the corner holes are. Parameter `ws_stud_top_z` |

### Raspberry Pi mounting on the back

| What | Value | Status | Source and working |
|---|---|---|---|
| Pi hole pattern | 58.00 x 49.00 | drawing | WS-DRAW; same as the Pi drawing |
| First Pi hole from the connector-side corner hole | 70.05 sideways, 42.00 up | drawing | WS-DRAW |
| Pi holes in stand.scad frame | X 103.28 and 161.28, Y 49.00 and 98.00 | derived | X = 231.33 - 70.05 = 161.28, minus 58 = 103.28; Y = 7.00 + 42.00 = 49.00, plus 49 = 98.00 |
| Pi orientation | component side facing back, USB and Ethernet pointing to the screen's left (seen from the front), USB-C and HDMI pointing down, SD card edge pointing right, towards the screen connectors | unverified | WS-WIKI Pi 5 mounting photo |
| Pi board origin in stand.scad frame | X = 164.78 - px, Y = 45.50 + py | derived | hole px 3.5 lands on X 161.28; hole py 3.5 lands on Y 49.00 |
| Copper pillars supplied | M2.5 x 25, hexagonal, 4 off | drawing | WS-PAGE package list |
| Pillar base (top of the Pi-hole studs) | Z = 10.80 | unverified | assumed the same height as the corner studs (the photo shows a short stud at a Pi hole). Parameter `ws_pi_base_z`. **The biggest single unknown: checked by the port fit-test piece** |
| Pi board underside | Z = 35.80 | derived | 10.80 + 25 |

### Connectors on the back

| What | Value | Status | Source and working |
|---|---|---|---|
| 22-pin DSI connector, centre | 40.80 in from the connector-side corner hole, 47.20 up from the bottom corner hole | drawing | WS-DRAW |
| DSI connector in stand.scad frame | (190.53, 54.20) | derived | X = 231.33 - 40.80; Y = 7.00 + 47.20 |
| 2-pin power connector (5V, GND) | 44.00 above the DSI connector | drawing | WS-DRAW; WS-WIKI interface image confirms which is which |
| Power connector in stand.scad frame | (190.5, 98.2) | derived, X unverified | X read as the same column as the DSI connector |
| Raised connector cover | X 184 to 230, Y 35 to 112, about 2 mm proud | unverified | measured off WS-DRAW back view and side view |
| Cable for Pi 5 | FFC 22-pin, 200 mm, opposite direction | drawing | WS-WIKI |
| Cable for Pi 4 | "DSI-Cable-12cm" to the Pi 4's 15-pin DSI port | drawing | WS-WIKI |
| Power lead | from the screen's power connector to the Pi's 5V and GND header pins | drawing | WS-WIKI |

## Raspberry Pi Touch Display 2, 7 inch (`screen = "rpi-touch-2-7"`)

A 720 x 1280 portrait panel. The stand uses it in landscape: seen from the back, the portrait
drawing is turned a quarter turn anticlockwise, which puts the Pi's HDMI ports at the bottom
and its USB ports on the left (seen from the front), the same as the Waveshare layout.

### Outline and thickness (portrait numbers, as drawn)

| What | Value | Status | Source and working |
|---|---|---|---|
| Unit size | 120.24 x 189.32 | drawing | TD2-BRIEF; the brief's table says 120.2 x 189.3; TD2-DOCS says 120 x 189.5 |
| Glass corner radius | 8 | drawing | TD2-BRIEF "R 8" |
| Active area | 86.94 x 154.56 | drawing | TD2-BRIEF |
| Active area margin, short sides | 16.65 | drawing | TD2-BRIEF |
| Active area margin, long sides | 17.38 | drawing | TD2-BRIEF |
| Glass front to the end of the Pi standoffs | 14.92 | drawing | TD2-BRIEF "14.92 (not including protective film)"; TD2-DOCS gives depth 15 |
| Standoffs beyond the back plate | 8.5 | drawing, interpretation unverified | TD2-BRIEF side view |
| Clip blocks beyond the back plate | 3.0 | drawing, interpretation unverified | TD2-BRIEF side view |
| Glass front to the back plate | 6.42 | derived | 14.92 - 8.5 |
| Glass front to the clip block faces (the corner mounting holes) | 9.42 | derived | 6.42 + 3.0 |

### Back plate, holes and connectors (portrait rear view, u right and v down from the plate's top-left corner)

| What | Value | Status | Source and working |
|---|---|---|---|
| Back plate | 99.71 x 168.55 | drawing | TD2-BRIEF |
| Plate to glass edge, sides | 10.265 | drawing | TD2-BRIEF "10.265 +/- 0.5"; (120.24 - 99.71) / 2 = 10.265 checks |
| Plate to glass edge, top | 6.45 | drawing | TD2-BRIEF "6.45 +/- 0.5" |
| Plate to glass edge, bottom | 14.32 | derived | 189.32 - 168.55 - 6.45 |
| Corner mounting holes (on the clip blocks) | spacing 70.71 x 140; 14.5 in from each side; first row 18.21 below the plate top | drawing | TD2-BRIEF |
| Pi standoffs, outside diameter | 5.0 | drawing | TD2-BRIEF "diameter 5.0" |
| Pi standoffs | spacing 49 x 58; 25.355 in from each side; first row 68 below the plate top | drawing | TD2-BRIEF |
| Rails top edge | 7.34 below the plate top | drawing, interpretation unverified | TD2-BRIEF |
| DSI connector line | 98.21 below the rails top, so 105.55 below the plate top | derived, interpretation unverified | TD2-BRIEF |
| DSI connector centre across the plate | u about 51.8 | unverified | measured off TD2-BRIEF |
| Power connector | u about 27, v about 90 | unverified | measured off TD2-BRIEF |
| Pi orientation on the back | USB and Ethernet face down in portrait | drawing | TD2-DOCS ("USB and Ethernet face down" during GPIO cable attachment) |
| Cable for Pi 5 | 22-way to 15-way "Standard to Mini" FFC | drawing | TD2-DOCS |
| Cable for Pi 4 | 15-way to 15-way FFC | drawing | TD2-DOCS |
| M2.5 screws supplied | 8 | drawing | TD2-BRIEF |

### Converted to the stand.scad landscape frame

Working: X = 182.87 - v, Y = u + 10.265 (glass bottom-left is the origin; 182.87 = 168.55 + 14.32).

| What | Value | Status |
|---|---|---|
| Glass outline | 189.32 x 120.24 | drawing |
| Back plate | X 14.32 to 182.87, Y 10.265 to 109.975 | derived |
| Active area | X 17.38 to 171.94, Y 16.65 to 103.59 | derived |
| Corner holes | (24.66, 24.765), (164.66, 24.765), (24.66, 95.475), (164.66, 95.475) | derived |
| Pi standoffs | X 56.87 and 114.87, Y 35.62 and 84.62 | derived |
| Pi board origin | X = 118.37 - px, Y = 32.12 + py | derived, orientation unverified |
| DSI connector | about (77.3, 62.1), under the Pi | derived from unverified u |
| Power connector | about (93.1, 37.3), under the Pi | unverified |

## Raspberry Pi 5 (`board = "pi5"`)

| What | Value | Status | Source |
|---|---|---|---|
| Board | 85 x 56, corner radius 3 | drawing | PI5-DRAW |
| Mounting holes | (3.5, 3.5), (61.5, 3.5), (3.5, 52.5), (61.5, 52.5), 2.7 diameter | drawing | PI5-DRAW |
| USB-C power, centre | px 11.2 | drawing | PI5-DRAW |
| Micro-HDMI 0 (next to the power socket), centre | px 25.8 | drawing | PI5-DRAW |
| Micro-HDMI 1, centre | px 39.2 | drawing | PI5-DRAW |
| Ethernet, centre | py 10.2 | drawing | PI5-DRAW |
| USB stacks, centres | py 29.1 and 47.0 | drawing | PI5-DRAW |
| USB and Ethernet beyond the board edge | 3 | drawing | PI5-DRAW side view |
| USB-C and micro-HDMI heights above the board | about 3.2 and 3.4 | unverified | PI5-DRAW side view labels, meaning not stated |
| Tallest part (USB stack) above the board | 16 | unverified | measured off PI5-DRAW side view; same as the Pi 4 drawing's Z = 16.0 |
| Board thickness | 1.6 | unverified | typical; not dimensioned |
| microSD socket | underside, SD card edge, centre about py 28, card sticks out about 2.5 | unverified | not dimensioned on PI5-DRAW. Parameter `sd_py`, `sd_out` |
| Display/camera FPC connectors (22-pin) | about px 47.5 to 55.5, py 1 to 15 | unverified | measured off PI5-DRAW |
| Power button | SD card edge, about py 19 | unverified | measured off PI5-DRAW. Not exposed by the stand |

### Active Cooler

| What | Value | Status | Source |
|---|---|---|---|
| Footprint | 63.50 x 42.50 | drawing | COOL-DRAW |
| Fan | 30 x 30 | drawing | COOL-DRAW |
| Overall height including the push pins under the board | 13.70 | drawing | COOL-DRAW |
| Height used above the board top | 13.70 | unverified, deliberately cautious | the whole 13.70 is taken as above the board, which leaves a margin |

## Raspberry Pi 4 Model B (`board = "pi4"`)

| What | Value | Status | Source |
|---|---|---|---|
| Board, holes | as Pi 5 | drawing | PI4-DRAW |
| USB-C power, centre | px 11.2 | derived | PI4-DRAW 3.5 + 7.7 |
| Micro-HDMI 0, centre | px 26.0 | derived | 11.2 + 14.8 |
| Micro-HDMI 1, centre | px 39.5 | derived | 26.0 + 13.5 |
| Camera (CSI) connector | about px 47 | derived | 39.5 + 7.5 |
| 3.5 mm audio jack, centre | px 54.0 | derived | 47 + 7 (PI4-DRAW chain); commonly quoted as 53.5. The window allows either |
| Audio jack height (Z) | 6.0 | drawing | PI4-DRAW "Z=6.0" |
| Audio jack beyond the board edge | 2.5 | unverified | it stands proud of the edge, which is the known reason a Pi 4 will not sit flush in a corner. Parameter `pi4_bottom_overhang` |
| USB 2 stack, centre | py 9.0 | drawing | PI4-DRAW |
| USB 3 stack, centre | py 27.0 | drawing | PI4-DRAW |
| Ethernet, centre | py 45.75 | drawing | PI4-DRAW |
| USB stack height / Ethernet height | 16.0 / 13.5 | drawing | PI4-DRAW "Z=16.0", "Z=13.5" |
| GPIO header height | 8.5 | drawing | PI4-DRAW "Z=8.5" |
| 15-pin DSI connector, centre | about px 4, py 28.4 | unverified | read off the PI4-DRAW centre mark |
| microSD socket | underside, SD card edge, centre about py 28 | unverified | not dimensioned |
| Cooling envelope above the board | 18 (a heatsink with a 30 mm fan, or the official case fan) | unverified, a chosen envelope | parameter `pi4_cool_h` |

## Hardware the design assumes

| Part | Value | Status |
|---|---|---|
| M2.5 countersunk screw head | 5.0 diameter, 1.5 deep | typical ISO 10642 |
| M3 countersunk screw head | 6.0 diameter, 1.7 deep | typical ISO 10642 |
| M3 heat-set insert, short | 4.0 long, about 4.6 across, needs a 4.0 hole | typical; parameter `insert_d` |
| Rubber feet | 12.7 diameter self-adhesive bumpons | choice |
| micro-HDMI plug body | 11 x 7.5 | unverified, typical |
| USB-C plug body (official 27 W supply) | 12.5 x 7 | unverified, typical |
| USB-A plug body | 16 x 8.5 | unverified, typical |

## Values that are parameters because nothing reliable was found

| Parameter | Default | Why |
|---|---|---|
| `ws_stud_top_z` | 10.8 | height of the Waveshare corner studs |
| `ws_pi_base_z` | 10.8 | where the 25 mm pillars start; sets the height of every Pi port window |
| `sd_py`, `sd_out` | 28, 2.5 | microSD position on both Pi boards |
| `pi5_fpc` | [51.5, 8] | Pi 5 display connector, for cable room only |
| `pi4_dsi` | [4, 28.4] | Pi 4 display connector, for cable room only |
| `td2_dsi`, `td2_pwr` | see above | Touch Display 2 connector positions, for cable room only |
| `pi4_bottom_overhang` | 2.5 | how far the Pi 4 audio jack sticks out |
| `cable_d_power`, `cable_d_hdmi` | 4.0, 5.0 | cable diameters for the strain relief combs |
