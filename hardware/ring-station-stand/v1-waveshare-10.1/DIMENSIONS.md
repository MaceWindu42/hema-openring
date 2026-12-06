# Dimensions used, and where they came from

Every number the stand depends on is listed here with its source. Values marked **unverified** were read off a picture, inferred from how a drawing is laid out, or guessed; each one is a named parameter at the top of `stand.scad`, so it can be corrected after the fit test without touching the rest of the model.

All sizes are in millimetres.

## Sources

| Key | Source |
|---|---|
| W1 | Waveshare product page, 10.1-DSI-TOUCH-A: https://www.waveshare.com/10.1-dsi-touch-a.htm |
| W2 | Waveshare dimension drawing on that page: https://www.waveshare.com/img/devkit/LCD/10.1-DSI-TOUCH-A/10.1-DSI-TOUCH-A-details-size.jpg |
| W3 | Waveshare wiki, 10.1-DSI-TOUCH-A: https://www.waveshare.com/wiki/10.1-DSI-TOUCH-A (interface picture, Pi 5 mounting photo, cable list) |
| R5 | Raspberry Pi 5 mechanical drawing RP-008347-DS-1: https://pip-assets.raspberrypi.com/categories/892-raspberry-pi-5/documents/RP-008347-DS-1-raspberry-pi-5-mechanical-drawing.pdf |
| AC | Raspberry Pi Active Cooler mechanical drawing RP-008187-DS-1: https://pip-assets.raspberrypi.com/categories/993-raspberry-pi-active-cooler/documents/RP-008187-DS-1-raspberry-pi-active-cooler-mechanical-drawing.pdf |
| R4 | Raspberry Pi 4 Model B mechanical drawing RP-008343-DS-1: https://pip-assets.raspberrypi.com/categories/545-raspberry-pi-4-model-b/documents/RP-008343-DS-1-raspberry-pi-4-mechanical-drawing.pdf |
| T2 | Raspberry Pi Touch Display 2, 7 inch product brief RP-010429-MM-3, "Physical specification" page: https://pip-assets.raspberrypi.com/categories/1083-raspberry-pi-touch-display-2/documents/RP-010429-MM-3-touch-display-2-7-inch-product-brief.pdf |
| T2D | Raspberry Pi documentation, Touch Display 2: https://www.raspberrypi.com/documentation/accessories/touch-display-2.html |

Raspberry Pi's drawings say themselves that all dimensions are approximate and for reference. Waveshare also publishes a DWG drawing and a 3D model of the screen as zip files on the wiki (W3). They were not used; opening the DWG would be the quickest way to confirm the values marked unverified below.

## How the model is laid out

Positions on the screens are given in the model's own frame: X to the right and Y up **as seen from the back of the screen**, origin at the lower corner of the glass on the left as seen from the back, Z pointing backwards out of the glass (Z = 0 is the front face of the glass). Seen this way, the Pi sits on both screens in the same orientation as in the Raspberry Pi drawings: USB and Ethernet to the right, power and HDMI along the bottom, SD card on the left, component side facing you.

A point (px, py) on the Pi drawing lands at (`pi_o.x` + px, `pi_o.y` + py).

## Waveshare 10.1-DSI-TOUCH-A

| What | Value | Source | Status |
|---|---|---|---|
| Glass outline | 239.00 x 147.00 | W2 | dimensioned |
| Glass corner radius | 2.00 | W2 | dimensioned |
| Active area | 217.18 x 135.96, centred: 10.91 border left and right, 5.52 top and bottom | W2 | dimensioned (bottom border by symmetry, consistent with the total) |
| Overall thickness | 10.80 | W1 text, W2 side view | dimensioned |
| Cover glass | 1.10 | W2 side view | dimensioned |
| Glass front to the flat metal back | 6.60 | W2 side view | **unverified**: the 6.60 dimension is read as front of glass to the back plate; the 10.80 line is read as the tops of the studs and connectors |
| Metal back plate | 230.70 x 145.10 | W2 back view | dimensioned |
| Corner mounting holes | M2.5, spacing 218.10 x 133.00 | W2 | dimensioned |
| Corner hole to plate edge | 6.30 sideways, 6.05 up and down | W2 | dimensioned (6.30 + 218.10 + 6.30 = 230.70 and 6.05 + 133.00 + 6.05 = 145.10 check) |
| Corner hole to glass edge | 7.67 on the connector side, 7.00 top and bottom | W2 | dimensioned |
| Corner hole to glass edge, far side | 13.23 (239.00 - 7.67 - 218.10) | derived | **unverified**: depends on reading 7.67 as measured to the glass edge and 6.30 to the plate edge. The asymmetry (glass sticks out about 6.9 past the plate on one side, 1.4 on the other) matches the photos. The fit test checks it |
| Corner hole positions used | (7.67, 7), (225.77, 7), (7.67, 140), (225.77, 140) | derived from the above | see above |
| Height of the stud tops at the corner holes | 10.80 from glass front | W2 side view | **unverified** (`hole_top_z`) |
| Pi mounting holes on the back | 58.00 x 49.00 pattern, first hole 70.05 across and 42.00 up from the lower corner hole on the connector side | W2 | dimensioned |
| Pi stud tops | 10.80 from glass front | W2 side view, W3 photo | **unverified** (`pi_seat_z`); the biggest single unknown in the stack |
| Pi standoffs | M2.5 x 25 hex copper pillars, 4 supplied | W1 package list | listed |
| Pi PCB underside | 10.80 + 25 = 35.80 from glass front | derived | **unverified** (follows the two lines above) |
| DSI connector (22 pin) | 40.80 across from the corner hole, 47.20 up from the lower hole: (48.47, 54.2) | W2, identified with the W3 interface picture | dimensioned |
| Power connector (2 pin, 5 V and GND) | 44.00 above the DSI connector: (48.5, 98.2) | W2, W3 | dimensioned (across position assumed the same column) |
| Raised connector cover | about x 9 to 55, y 35 to 112, top about 9.2 from glass front | read off W2 | **unverified** (`w_cover`, stand-in only) |
| Pi orientation on the back | USB and Ethernet towards the far side, USB-C and HDMI pointing down, ribbon to the left | W3 mounting photo | read off a photo |
| Pi origin used | `pi_o` = (74.22, 45.5) | derived from the hole positions | follows the drawing |
| Ribbon, Pi 5 | FFC 22 pin, 200 mm, opposite direction | W3 | listed |
| Ribbon, Pi 4 | "DSI-Cable-12cm" to the Pi 4's 15 pin DSI port | W3 | listed |
| Screen power | GPIO lead from the Pi's 5 V and GND pins to the 2 pin header | W3 | listed |
| Weight | 0.74 kg | W1 | listed |

## Raspberry Pi Touch Display 2, 7 inch

The drawing (T2) shows the panel in portrait. The stand uses it in landscape, turned so that, seen from the back, the top of the portrait panel is on the left. With the Pi mounted as the documentation describes (USB and Ethernet facing down in portrait), this puts the Pi's power and HDMI ports pointing down and its USB ports to the side, the same as on the 10.1 inch screen. The picture is then rotated in software (see the README).

Working from the portrait rear view (u to the right and v down from the top-left corner of the metal back): X = v + 6.45, Y = u + 10.265.

| What | Value | Source | Status |
|---|---|---|---|
| Glass outline | 120.24 x 189.32 (portrait), so 189.32 x 120.24 in landscape | T2 | dimensioned |
| Glass corner radius | 8 | T2 | dimensioned |
| Active area | 86.94 x 154.56, borders 16.65 and 17.38 | T2 | dimensioned |
| Viewing area | 87.74 x 155.36 | T2 | dimensioned |
| Overall depth | 14.92 without the protective film (documentation table: 15) | T2, T2D | dimensioned |
| Glass front to the flat back | 14.92 - 8.50 = 6.42 | T2 side view | **unverified**: 8.50 is read as how far the Pi standoffs stand out from the back, so the Pi PCB sits 14.92 from the glass front |
| Mounting clips at the four holes | stand out 3.0 from the back, so their tops are 9.42 from the glass front | T2 side view | **unverified** reading of the 3.0 dimension (`hole_top_z`) |
| Mounting clip footprint | about 8.6 x 14.8 (landscape) | read off T2 | **unverified** (`td2_clip`) |
| Cover glass | 1.1 | none found | **unverified** guess (`glass_t`, stand-in only) |
| Metal back | 99.71 x 168.55 (portrait) | T2 | dimensioned |
| Glass beyond the back | 10.265 +/- 0.5 each side, 6.45 +/- 0.5 at the portrait top, so 14.32 at the bottom | T2, bottom derived | dimensioned |
| Mounting holes | 70.71 x 140 pattern, 14.5 from the sides of the back and 18.21 from its top | T2 | dimensioned |
| Mounting hole positions used | (24.66, 24.765), (164.66, 24.765), (24.66, 95.475), (164.66, 95.475) | derived | follows the drawing |
| Pi standoffs | 49 x 58 pattern, 25.355 from the sides of the back, 68 below its top, 5.0 diameter | T2 | dimensioned |
| Pi origin used | `pi_o` = (70.95, 32.12) | derived | follows the drawing |
| Pi orientation | USB and Ethernet face down in portrait, GPIO header along the side | T2D (GPIO step and picture) | **unverified**: the documentation says it in passing; check against the real screen |
| DSI connector | 7.34 + 98.21 = 105.55 below the top of the back, roughly centred across: (112.0, 62.07) in landscape, under the Pi | T2 | **unverified** reading of which lines the 7.34 and 98.21 run from |
| Power connector | about 27 from the left of the back, 90 below its top: (96.25, 37.27), under the Pi | read off T2 | **unverified** |
| Ribbon, Pi 5 | 22 way to 15 way "Standard to Mini" FFC (small end to the Pi) | T2D | listed |
| Ribbon, Pi 4 | 15 way to 15 way FFC | T2D | listed |
| Screws supplied | eight M2.5 | T2 | listed |

## Raspberry Pi 5

| What | Value | Source | Status |
|---|---|---|---|
| Board | 85 x 56, mounting holes 3.5 in from the edges, 58 x 49 pattern, holes 2.7 | R5 | dimensioned |
| USB-C power, HDMI 0, HDMI 1 (centres from the left edge, on the bottom edge) | 11.2, 25.8, 39.2 | R5 | dimensioned |
| Ethernet, USB, USB (centres from the bottom edge, on the right edge) | 10.2, 29.1, 47.0 | R5 | dimensioned |
| USB and Ethernet stick out past the board edge | 3 | R5 | dimensioned |
| Port heights above the PCB (Ethernet about 13.5, stacked USB about 16, HDMI 3.5, USB-C 3.3) | as listed | read off the R5 side view and common connector sizes | **unverified**; the windows have 2 to 3 mm of margin |
| Display and camera (MIPI, 22 pin) connector used for the ribbon | about (51.5, 8) | read off R5 | **unverified** (`pi_dsi`, only used to leave room for the ribbon) |
| Power button | on the SD card edge, about 19 up | read off R5 | **unverified**; not exposed by the stand |
| microSD card | underneath, on the left edge, centre about 28 up, sticks out about 2.5 | none found on R5 | **unverified** (`sd_y`, `sd_tip`); the SD openings are 18 to 24 wide to allow for this |
| PCB thickness | 1.6 | common value, not on R5 | **unverified** (`pcb_t`) |

### Active Cooler

| What | Value | Source | Status |
|---|---|---|---|
| Outline | 63.50 x 42.50, fan 30 x 30 | AC | dimensioned |
| Overall height | 13.70, including the push pins under the board | AC | dimensioned; the model keeps 13.7 clear above the PCB, which is more than needed |
| Position on the board | treated as an envelope over most of the board | none | **unverified**; the whole Pi area of the cover roof is vented |

## Raspberry Pi 4 Model B

| What | Value | Source | Status |
|---|---|---|---|
| Board | 85 x 56, corner radius 3, holes as the Pi 5 | R4 | dimensioned |
| USB-C, HDMI 0, HDMI 1 | 3.5 + 7.7 = 11.2, + 14.8 = 26.0, + 13.5 = 39.5 from the left edge | R4 | dimensioned |
| 3.5 mm audio jack | 54.0 from the left edge, about 6 high | read off R4 (39.5 + 7.5 + 7) | **unverified** (commonly quoted as 53.5); the window is 10 wide |
| Audio jack overhang past the board edge | 2.5 | none | **unverified** (`ovh_b`); the cover's bottom wall is kept 4 mm off the board edge so the jack never touches it |
| USB, USB, Ethernet (centres from the bottom edge) | 9, 27, 45.75 | R4 | dimensioned |
| Heights above the PCB | USB 16.0, Ethernet 13.5, GPIO 8.5, audio 6.0 | R4 ("Z=" labels) | dimensioned |
| DSI connector (15 pin) | about (4, 28.4), next to the SD card edge | read off R4 | **unverified** |
| SoC centre (fan position) | 29.2 across (read off), 32.5 up (dimensioned) | R4 | partly unverified |
| Cooling | no cooler by default; the cover leaves 18 above the PCB for a heatsink plus a 30 mm fan, with four fan holes (24 mm square pattern) in the roof over the SoC | owner's choice | parameter `pi4_fan_mount` |

## Values chosen for the stand (not from a drawing)

| What | Value | Parameter |
|---|---|---|
| Tilt back from vertical | 20 degrees | `tilt` |
| Clearance around the glass and between parts | 0.3 | `clr` |
| Gap between lap joint halves | 0.15 | `joint_clr` |
| Front lip over the glass border | 3.5 (10.1 inch, border 5.52), 6 (7 inch, border 16.65) | `lip_w` |
| Wall, frame side wall, top and bottom wall, deck | 2.4, 3, 7, 4 | `wall`, `side_wall`, `tb_wall`, `deck_t` |
| Space above the Pi PCB inside the cover | 18 | `env_h` |
| M3 heat-set inserts | 4.0 hole, 4 long, about 4.6 across | `insert_d`, `insert_len` |
| Plug bodies used for the clearance check | USB-C 12.5 x 7, micro-HDMI 11.5 x 7.5, USB-A 16 x 8.5, Ethernet 16 x 14, audio 7 x 7, all 30 to 35 long | stand-ins in `stand.scad` |
| Power and HDMI lead diameters for the clips | 4.0 and 5.2 | `power_cable_d`, `hdmi_cable_d` |
| Print bed | 256 x 256 x 256 with a 10 mm margin | `bed`, `bed_margin` |
