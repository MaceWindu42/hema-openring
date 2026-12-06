# Dimensions used, and where they came from

Every number the case and stand depend on is listed here with its source. Values marked **unverified** were read off a picture or a drawing without a printed dimension, or guessed. Each one is a named parameter in `stand.scad`, so it can be corrected after the fit test without touching the rest of the model.

All sizes are in millimetres.

## Sources

| Key | Source |
|---|---|
| HM | Hosyond 7inch DSI Display User Manual V1.1, dimensional drawing (page 2: front, side and rear views), hardware description and photos (pages 3 to 7). Supplied by the owner; not copied into this repository |
| OWN | The owner, measuring his own Hosyond screen: the Pi 4 sits 8 mm off the back of the screen on the supplied standoffs |
| HOS | Hosyond 7 inch IPS DSI listing (ASIN B0D3QB7X4Z), read from a reseller copy because Amazon blocks automated reading: https://ibspot.com/us/products/hosyond-7-inch-touchscreen-ips-dsi-display-compatible-with-raspberry-pi-5-4-3-800x480-pixel-capacitive-screen-mipi-driver-free-interface |
| T2 | Raspberry Pi Touch Display 2, 7 inch product brief RP-010429-MM-3, "Physical specification" page: https://pip-assets.raspberrypi.com/categories/1083-raspberry-pi-touch-display-2/documents/RP-010429-MM-3-touch-display-2-7-inch-product-brief.pdf |
| T2D | Raspberry Pi documentation, Touch Display 2: https://www.raspberrypi.com/documentation/accessories/touch-display-2.html |
| R5 | Raspberry Pi 5 mechanical drawing RP-008347-DS-1: https://pip-assets.raspberrypi.com/categories/892-raspberry-pi-5/documents/RP-008347-DS-1-raspberry-pi-5-mechanical-drawing.pdf |
| AC | Raspberry Pi Active Cooler mechanical drawing RP-008187-DS-1: https://pip-assets.raspberrypi.com/categories/993-raspberry-pi-active-cooler/documents/RP-008187-DS-1-raspberry-pi-active-cooler-mechanical-drawing.pdf |
| R4 | Raspberry Pi 4 Model B mechanical drawing RP-008343-DS-1: https://pip-assets.raspberrypi.com/categories/545-raspberry-pi-4-model-b/documents/RP-008343-DS-1-raspberry-pi-4-mechanical-drawing.pdf |

Raspberry Pi's drawings say themselves that all dimensions are approximate and for reference.

Before the manual arrived, the Hosyond was taken to be a copy of the original Raspberry Pi 7 inch Touch Display (192.96 x 110.76 glass). The manual shows it is not: it is a smaller module built on a circuit board. Nothing from the original display's drawing is used any more.

## How the model is laid out

Positions on a screen are given in the case's own frame: X to the right and Y up **as seen from the back of the screen, with the Pi's power and HDMI ports pointing down**, origin at the lower left corner of the outline seen that way, Z pointing backwards out of the glass (Z = 0 is the front face of the glass). The Pi then lies as in the Raspberry Pi drawings: USB to the right, power and HDMI along the bottom, SD card on the left, component side facing you. A point (px, py) on the Pi drawing lands at (`pi_o.x` + px, `pi_o.y` + py).

The case is always built with the Pi's power and HDMI ports at the bottom, because that is where the leads go down into the stand. On both screens that means the panel is used upside down or on its side, and the picture is turned in software (see the README).

On the Hosyond this frame is simply the manual's front view turned upside down: a point's case X is its distance from the left edge in the front view, and its case Y is its distance from the top edge in the front view.

## Hosyond 7 inch DSI Display (the owner's screen)

| What | Value | Source | Status |
|---|---|---|---|
| Module outline (circuit board and backlight) | 164.90 x 102.00 (164.89 in the parameter table) | HM | dimensioned; the case walls fit round this (`gw`, `gh`) |
| Corner radius of the board | 0.5 assumed | none | **unverified**; the case's inside corners are 0.8 so a square corner fits |
| Cover glass outline | 164.28 x 99.17, flush with the top edge in the front view (so the bottom edge in the case), the board sticks out 2.83 below it | HM front view | dimensioned; the position is read off the drawing |
| Visible area | 154.68 x 87.02 (LCD active area 154.12 x 85.98), about 3.0 from the left edge and 4.1 from the top edge in the front view | HM | size dimensioned, position **unverified** (read off the drawing). The lip window is this area grown by 1 all round (`active`, `lip_margin`) |
| Glass and LCD together | 5.15 thick | HM side view ("5.15 (LCM+CTP)") | dimensioned |
| Gap, then circuit board | 1.50, then 1.60 board | HM side view | dimensioned |
| Front of the glass to the back of the circuit board | 8.25 +/- 0.3 | HM side view | dimensioned (`hos_back_z`); the glass clips hook just behind it |
| Overall thickness | 12.25, including parts on the back | HM | dimensioned |
| Corner holes | 4, 154.89 x 91.92 apart, 5.0 in from the sides and 5.04 from top and bottom, with brass pillars | HM rear view and photos | dimensioned; the pillars' height of 4 (to the 12.25 overall) is **unverified**. The lid posts stop 0.3 short of them |
| Pi standoffs | 4 x M2.5 copper pillars on the Pi's 58 x 49 pattern; the kit lists them as "M2.5 x 4+4" | HM, HOS | listed |
| Pi height | the Pi board's underside 8 above the back of the circuit board, so 8.25 + 8 = 16.25 from the front of the glass | OWN | **measured by the owner** (`hos_standoff`) |
| Pi position | Pi holes 58 apart along the board and 49 across; in the rear view the upper holes are 35.19 below the top edge and the right-hand holes 46.54 from the right edge, so in the case the Pi's SD card end is 43.04 from the left edge and its power and HDMI edge 31.69 from the bottom edge | HM rear view | dimensioned (`hos_pi_x`, `hos_pi_y`) |
| Pi orientation | in the rear view: USB and Ethernet to the left, SD card end to the right, power and HDMI towards the top edge, GPIO header along the bottom | HM photo of a mounted Pi 4 (Figure 5), and the 5 V pogo pins drawn just inside the lower right Pi hole, where a Pi's pins 4 and 6 are when it lies this way | shown in the manual |
| Screen's display connector (15 pin, 1.0 pitch) | 39.74 from the right edge and 42.36 from the bottom edge in the rear view, so (39.74, 59.64) in the case, beside the Pi's SD card end | HM rear view | dimensioned (stand-in for the ribbon only) |
| Ribbons supplied | 15 pin, 5 cm and 10 cm | HM, HOS | listed |
| Screen power | spring pogo pins on the screen board touch the Pi's 5 V and GND pins from below when the Pi is screwed on; the 2 pin 5 V connector and lead are only for a Pi that is not mounted on the screen | HM hardware description | listed; no jumper wires inside the case |
| Backlight button | a side-pressed switch on the top edge of the board in the rear view, about 20.5 from the left, so at (144.4, 0) in the case with its plunger facing the case's bottom wall. Short press: 10 % brighter (cycling); hold 3 s: backlight off | HM photos and text | position **unverified** (read off two photos, `hos_btn_x`) |
| Protective film tab | a pull tab sticks out past the board at one corner | HM photos | peel the film off or tuck the tab in before fitting the case |
| Screws supplied | 4 x M2.5 x 4 (Pi), 2 x M2.5 x 12 (for the two plastic support legs, not used) | HM packaging list | listed |
| Display rotation | the manual describes turning display and touch together with Raspberry Pi OS images from 2023-12-05 on | HM | listed |

## Raspberry Pi Touch Display 2, 7 inch

The drawing (T2) shows the panel in portrait. The case uses it in landscape, turned so that, seen from the back, the top of the portrait panel is on the left. With the Pi mounted as the documentation describes (USB and Ethernet facing down in portrait), this puts the Pi's power and HDMI ports pointing down and its USB ports to the side. The picture is then rotated in software.

Working from the portrait rear view (u to the right and v down from the top-left corner of the metal back): X = v + 6.45, Y = u + 10.265.

| What | Value | Source | Status |
|---|---|---|---|
| Glass outline | 120.24 x 189.32 (portrait), so 189.32 x 120.24 in landscape | T2 | dimensioned |
| Glass corner radius | 8 | T2 | dimensioned |
| Active area | 86.94 x 154.56, borders 16.65 and 17.38 | T2 | dimensioned |
| Overall depth | 14.92 without the protective film (documentation table: 15) | T2, T2D | dimensioned |
| Glass front to the flat back | 14.92 - 8.50 = 6.42 | T2 side view | **unverified**: 8.50 is read as how far the Pi standoffs stand out from the back, so the Pi board sits 14.92 from the glass front |
| Mounting clips at the four holes | stand out 3.0 from the back, so their tops are 9.42 from the glass front; about 8.6 x 14.8 | T2 side view, read off T2 | **unverified**; the four lid posts stop 0.3 short of them |
| Cover glass | 1.1 | none found | **unverified** guess; the glass clips hook just behind it |
| Metal back | 99.71 x 168.55 (portrait) | T2 | dimensioned |
| Glass beyond the back | 10.265 each side, 6.45 at the portrait top, so 14.32 at the bottom | T2, bottom derived | dimensioned |
| Mounting hole positions used | (24.66, 24.765), (164.66, 24.765), (24.66, 95.475), (164.66, 95.475) | derived from T2 | follows the drawing |
| Pi standoffs | 49 x 58 pattern, 25.355 from the sides of the back, 68 below its top | T2 | dimensioned |
| Pi origin used | `pi_o` = (70.95, 32.12) | derived | follows the drawing |
| Pi orientation | USB and Ethernet face down in portrait | T2D | **unverified** |
| Screen power | jumper from the Pi's 5 V and GND pins | T2D | listed |
| Ribbon, Pi 5 / Pi 4 | 22 way to 15 way / 15 way to 15 way | T2D | listed |

## Raspberry Pi 4 Model B

| What | Value | Source | Status |
|---|---|---|---|
| Board | 85 x 56, corner radius 3, holes 3.5 in from the edges, 58 x 49 pattern | R4 | dimensioned |
| USB-C, HDMI 0, HDMI 1 (centres from the SD card end, on the bottom edge) | 11.2, 26.0, 39.5 | R4 | dimensioned |
| 3.5 mm audio jack | 54.0, about 6 high | read off R4 | **unverified**; it stays inside the case, well clear of the walls |
| USB, USB, Ethernet (centres from the bottom edge, on the USB end) | 9, 27, 45.75 | R4 | dimensioned |
| Heights above the board | USB 16.0, Ethernet 13.5, GPIO 8.5 | R4 | dimensioned |
| DISPLAY connector (15 pin) | about (4, 28.4), at the SD card end | read off R4 | **unverified** (ribbon stand-in only) |
| SoC centre | 29.2, 32.5 | R4 | partly unverified (heatsink stand-in only) |
| microSD card | underneath, at the SD card end, centre about 28 up, sticks out about 2.5 | none found | **unverified** (`sd_y`, `sd_tip`); the SD hole in the lid is 24 long to allow for this |
| Board thickness | 1.6 | common value | **unverified** (`pcb_t`) |

## Raspberry Pi 5

| What | Value | Source | Status |
|---|---|---|---|
| Board | 85 x 56, holes as the Pi 4 | R5 | dimensioned |
| USB-C power, HDMI 0, HDMI 1 | 11.2, 25.8, 39.2 | R5 | dimensioned |
| Ethernet, USB, USB | 10.2, 29.1, 47.0 | R5 | dimensioned |
| USB and Ethernet stick out past the board edge | 3 | R5 | dimensioned |
| Active Cooler | 63.5 x 42.5, 13.7 high | AC | dimensioned; the case keeps 17.5 clear above the board |

## Values chosen for the case and stand (not from a drawing)

| What | Value | Parameter |
|---|---|---|
| Tilt back from vertical in use | 20 degrees | `tilt` |
| Clearance for every sliding fit, per side | 0.3 | `clr` |
| Case wall, lip, lid | 2.4, 2.0, 2.4 | `wall`, `lip_t`, `lid_t` |
| Room above the Pi board | 17.5 | `env_h` |
| Glass clips: length, height, hook, slot | 24, 4.5, 1.8, 1.0 | `gs_len`, `gs_h`, `gs_hook`, `gs_slot` |
| Brightness push tab: width, length, gap to the button | 8, 18, 0.5 | `bt_w`, `bt_z`, `btn_gap` |
| Lid catches: leg length, thickness, barb | 14, 1.8, 1.2 | `lh_len`, `lh_t`, `lh_barb` |
| Stand latch arm: length, thickness, width, tooth | 32 (u 4 to 36), 2.5, 7, 1.5 | `la_u`, `la_t`, `la_w`, `la_tooth` |
| Lid posts: diameter, gap to the screen | 8, 0.3 | `post_d`, `post_gap` |
| Felt pads: stand proud of the backboard | 0.4 (pads about 1 mm thick in 0.6 deep recesses) | `felt_proud`, `felt_rec` |
| Weight pockets | 24.8 bore with four ribs to 23.8, for 24 mm coins or M12 washers | `coin_d`, `coin_rib` |
| Plug bodies used for the clearance check | USB-C 12.5 x 7 x 30, micro-HDMI 11.5 x 7.5 x 30, USB-A 16 x 8.5 x 38, leads 4.5 | stand-ins in `stand.scad` |
| Print bed | 256 x 256 x 256 with a 10 mm margin | `bed`, `bed_margin` |
