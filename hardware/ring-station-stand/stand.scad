// HEMA OpenRing ring station: screen case and stand (version 2)
// Two printed assemblies: a SCREEN CASE (front tray plus back lid, which snap
// together) holding the touchscreen with the Raspberry Pi already screwed to
// its back, and a one-piece STAND the case slides into. For storage the case is
// turned round and slid in face first, so the glass faces the stand.
// No screws, no heat-set inserts, no glue. Original design, MIT licence (see
// LICENSE at the root of the repository).
//
// Every dimension that comes from a drawing is listed with its source in
// DIMENSIONS.md. Values marked "unverified" there were read off a picture or
// a drawing without a printed dimension, or guessed; they are parameters below so they
// can be corrected after the fit test.
//
// Coordinates
//   "Case" coordinates are used for everything in the screen case: X to the
//   right and Y up AS SEEN FROM THE BACK, with Y = 0 at the edge of the glass
//   that is at the BOTTOM in use (the edge the Pi's power and HDMI ports point
//   at), Z pointing backwards out of the glass, Z = 0 at the front face of the
//   glass. The Pi then lies as in the Raspberry Pi drawings: USB to +X, power
//   and HDMI to -Y, SD card to -X, component side facing +Z.
//   "Channel" coordinates (x, u, n) are used for the slot in the stand that
//   holds the case: x across, u up the slope (u = 0 is the ledge the case
//   stands on), n out of the backboard towards the scorekeeper (n = 0 is the
//   front face of the backboard).
//   "World" coordinates: Z up from the table, the scorekeeper on the +Y side,
//   X to the scorekeeper's left (the right as seen from the hall). Channel x
//   runs the other way (x = -X), which keeps (x, u, n) right-handed.
//
// Run with OpenSCAD 2025 or later (Manifold backend), for example:
//   openscad --backend=Manifold -D 'part="stand"' -o stand.stl stand.scad
// The build script build.sh exports every part, picture and check.

/* [What to show] */
// Screen model
screen = "hosyond7"; // [hosyond7, td2]
// Raspberry Pi model
board = "pi4"; // [pi4, pi5]
// Part to render (print parts come out in their print orientation)
part = "assembly"; // [assembly, storage, storage-section, exploded, front, back, stand, ring-number, fit-test, labels-case, labels-stand-front, labels-stand-back, labels-under, check, info]
// Number on the ring plate
ring_number = 1;
// Show stand-in screen, Pi and plugs in the assembly views
show_dummies = true;
// Which pair to intersect in part="check" (see check_pair below)
check_id = 0;

/* [Fit] */
// Clearance for every sliding fit, per side
clr = 0.3;
// Screen tilt back from vertical in use, degrees (about 20 suits a seated scorekeeper)
tilt = 20;

/* [Screen case] */
// Case wall thickness
wall = 2.4;
// Front lip thickness (in front of the glass)
lip_t = 2.0;
// The lip window is the screen's active area grown by this much each side
lip_margin = 1.0;
// Back lid thickness
lid_t = 2.4;
// Room kept above the Pi board inside the case (USB stack 16, Pi 5 Active Cooler 13.7)
env_h = 17.5;
// Lid posts that stop the panel being pushed back: diameter and gap to the panel
post_d = 8;
post_gap = 0.3;
// Glass clips (side walls): length, height, hook depth, slot width
gs_len = 24;
gs_h = 4.5;
gs_hook = 1.8;
gs_slot = 1.0;
// Lid catches (top edge): leg length, thickness, barb depth, width
lh_len = 14;
lh_t = 1.8;
lh_barb = 1.2;
lh_w = 10;
// Stand latch notches in both case side walls, case Y range
notch_y = [20, 26];

/* [Stand] */
// Height of the ledge the case stands on, at the backboard face
zl = 34;
// Backboard thickness and the width of its rim behind the case edge
bb_t = 4;
bb_rail = 11;
// Side cheeks: thickness and height up the slope
cheek_t = 3;
cheek_h = 40;
// Lips on the cheeks that hold the case: thickness and overlap onto the case
lipc_t = 3;
lipc_ov = 3.5;
// Felt pads on the backboard: how far they stand proud, pad diameter, recess depth
felt_proud = 0.4;
felt_d = 10.5;
felt_rec = 0.6;
// How far the backboard and its top bar reach above the case
top_extra = 14;
// Floor, side wall and rear panel thickness
base_t = 3;
side_t = 2.4;
rp_t = 2.4;
// Rear panel lean from vertical, degrees. 10 keeps the stand 41 mm
// shallower than 25 did (4.5 to 3.4 litres stored), with the weight
// pockets filled for the stability lost.
rear_beta = 10;
// Gap between the rear panel and the top bar for your fingers
hand_gap = 34;
// Weight pockets (coins or M12 washers, about 24 mm): bore and crush rib height
coin_d = 24.8;
coin_rib = 0.5;
// Rubber feet: recess diameter and depth (12.7 mm self-adhesive bumpers)
foot_d = 13.2;
foot_rec = 1.2;
// Latch arm in the right cheek: root and tip (u), width, thickness, tooth depth, tab length
la_u = [4, 36];
la_w = 7;
la_t = 2.5;
la_tooth = 1.5;
la_tab = 9;
// Cable leads for the grips
power_cable_d = 4.0;
hdmi_cable_d = 5.2;

/* [Hosyond 7 inch] */
// Front of the glass to the back face of the screen's circuit board (8.25, drawing)
hos_back_z = 8.25;
// Standoffs between that face and the underside of the Pi board (8, measured by the owner)
hos_standoff = 8;
// Pi position, seen from the back with the Pi's power and HDMI ports pointing
// down: left edge of the screen board to the Pi board's SD card end, and bottom
// edge of the screen board to the Pi board's power and HDMI edge (drawing)
hos_pi_x = 43.04;
hos_pi_y = 31.69;
// Backlight button: centre along the bottom edge (read off a photo, unverified)
hos_btn_x = 144.4;
// Gap between the button and the inside of the push tab in front of it
btn_gap = 0.5;

/* [Print bed] */
bed = [256, 256, 256];
bed_margin = 10;

$fn = 40;

// ---------------------------------------------------------------- screen data
IS_H = screen == "hosyond7";
PI5 = board == "pi5";

// Outline the case walls fit round (Hosyond: the circuit board and backlight,
// the glass is a little smaller), corner radius, glass thickness (stand-in)
gw = IS_H ? 164.90 : 189.32;
gh = IS_H ? 102.00 : 120.24;
gr = IS_H ? 0.5 : 8.0;
glass_t = 1.1;
// Hosyond cover glass [x0, y0, x1, y1] (164.28 x 99.17, flush with the bottom edge in the case)
lens = [0.31, 0, 164.59, 99.17];
// LCD module behind the glass [x0, y0, x1, y1] and its back face (stand-in)
body = IS_H ? [0, 0, gw, gh] : [6.45, 10.265, 175.00, 109.975];
body_back_z = IS_H ? 5.15 : 6.42;
// Face the glass clips hook behind: the back of the circuit board (Hosyond) or of the glass (TD2)
clip_z = IS_H ? hos_back_z : glass_t;
// Active area [x0, y0, x1, y1]
active = IS_H ? [3.3, 4.1, 158.0, 91.1] : [17.38, 16.65, 171.94, 103.59];
// Raised parts on the back [x, y, size x, size y, top z]: brass corner pillars
// (Hosyond, 5 across, 4 high) or mounting clips (Touch Display 2)
lumps = IS_H ? [for (p = [[5, 5.04], [159.9, 5.04], [5, 96.96], [159.9, 96.96]]) [p[0], p[1], 5, 5, hos_back_z + 4.0]]
             : [for (p = [[24.66, 24.765], [164.66, 24.765], [24.66, 95.475], [164.66, 95.475]]) [p[0], p[1], 8.6, 14.8, 9.42]];
// Lid posts [x, y, z of what they stop against]: on the pillars or clips
posts = [for (l = lumps) [l[0], l[1], l[4]]];
// Pi position: Pi drawing point (px, py) sits at (pi_o.x + px, pi_o.y + py); underside of the Pi board
pi_o = IS_H ? [hos_pi_x, hos_pi_y] : [70.95, 32.12];
pcb_z = IS_H ? hos_back_z + hos_standoff : 14.92;
// Hosyond: screen's display connector (centre), its 5 V connector, backlight button
drv_dsi = [39.74, 59.64];
drv_pwr = [37.0, 82.0];
has_btn = IS_H;

// ---------------------------------------------------------------- Pi data
pcb_t = 1.6;
pi_holes = [[3.5, 3.5], [61.5, 3.5], [3.5, 52.5], [61.5, 52.5]];
// Bottom edge ports used through the port opening: [name, position along the edge]
bports = PI5 ? [["usbc", 11.2], ["hdmi0", 25.8], ["hdmi1", 39.2]]
             : [["usbc", 11.2], ["hdmi0", 26.0], ["hdmi1", 39.5]];
// USB-A ports (position along the right edge)
usbs = PI5 ? [29.1, 47.0] : [9.0, 27.0];
// Port bodies for the stand-in model: [edge, pos, width, height, depth, overhang]
bodies5 = [["b", 11.2, 9, 3.3, 7.5, 1], ["b", 25.8, 6.6, 3.5, 7.5, 1], ["b", 39.2, 6.6, 3.5, 7.5, 1],
           ["r", 10.2, 16, 13.5, 21, 3], ["r", 29.1, 14.6, 16, 17.5, 3], ["r", 47.0, 14.6, 16, 17.5, 3]];
bodies4 = [["b", 11.2, 9, 3.3, 7.5, 1], ["b", 26.0, 6.6, 3.5, 7.5, 1], ["b", 39.5, 6.6, 3.5, 7.5, 1],
           ["b", 54.0, 6, 6, 12, 2.5],
           ["r", 9.0, 14.6, 16, 17.5, 3], ["r", 27.0, 14.6, 16, 17.5, 3], ["r", 45.75, 16, 13.5, 21, 3]];
pbodies = PI5 ? bodies5 : bodies4;
// Straight plugs in use: [edge, pos, width, height, centre above PCB top, length]
// (USB-C power and HDMI 0 at the bottom, a keyboard in the upper USB port)
pplugs = [["b", bports[0][1], 12.5, 7.0, 1.65, 30], ["b", bports[1][1], 11.5, 7.5, 1.75, 30],
          ["r", usbs[1], 16, 8.5, 12, 38]];
// SD card (underneath, on the -X edge): centre along the edge, width, how far it sticks out
sd_y = 28;
sd_w = 11;
sd_tip = 2.5;
// Pi's own display connector (for the ribbon stand-in) and SoC (heatsink stand-in)
pi_dsi = PI5 ? [51.5, 8] : [4, 28.4];
pi_soc = PI5 ? [29, 30] : [29.2, 32.5];

// ---------------------------------------------------------------- case derived
c = clr;
X0 = -c - wall;
X1 = gw + c + wall;
Y0 = -c - wall;
Y1 = gh + c + wall;
CW = X1 - X0;
CH = Y1 - Y0;
pcb_top = pcb_z + pcb_t;
z_li = pcb_top + env_h;      // back edge of the tray = inside face of the lid
z_lo = z_li + lid_t;         // outside face of the lid
z_f = -lip_t;                // front face of the case
T = z_lo - z_f;              // case thickness
z_mid = (z_f + z_lo) / 2;
ox = pi_o[0];
oy = pi_o[1];
// Port opening in the bottom wall (open to the back edge, closed by the lid);
// the same for the Pi 4 and Pi 5 so that one stand suits both
op_x = [ox + 11.2 - 9, ox + 39.5 + 9];
op_z0 = pcb_top - 7;
// Keyboard window in the +X wall, at the upper USB port (open to the back edge)
uw_y = [oy + usbs[1] - 10, oy + usbs[1] + 10];
uw_z0 = pcb_top - 1;
// SD card hole in the lid
sd_hole = [ox - 20, oy + sd_y - 12, ox + 1, oy + sd_y + 12];
// Glass clip centres (both side walls)
gs_y = [0.3 * gh, 0.7 * gh];
gs_zc = clip_z + 0.1;        // underside of the hook: just behind the board or glass
// Brightness push tab in the bottom wall (Hosyond): free end at the button, root above it
bt_z = [hos_back_z + 1.75 - 3, hos_back_z + 1.75 + 15];
bt_w = 8;
// Lid catches (top edge) and tongues (bottom edge)
lh_x = [0.25 * gw, 0.75 * gw];
lt_x = [35, gw - 35];
lh_g = 0.2;                  // gap between the catch leg and the wall
lh_zt = z_li - lh_len;       // tip of the leg
lh_zk = lh_zt + 4;           // catching face of the barb

// ---------------------------------------------------------------- stand derived
s_ = sin(tilt);
c_ = cos(tilt);
// channel x runs to world -X so that (x, u, n) is a right-handed frame
MCH = [[-1, 0, 0, 0], [0, -s_, c_, 0], [0, c_, s_, zl], [0, 0, 0, 1]];
MCH_INV = [[-1, 0, 0, 0], [0, -s_, c_, -zl * c_], [0, c_, s_, -zl * s_], [0, 0, 0, 1]];
function chp(u, n) = [-u * s_ + n * c_, zl + u * c_ + n * s_];   // world (y, z) of a channel point
n_c0 = felt_proud + clr;        // back of the case (use) or its front (storage)
n_li = n_c0 + T + clr;          // inside face of the cheek lips
n_lf = n_li + lipc_t;           // front of the cheek lips
n_mid = n_c0 + T / 2;
SW = CW / 2 + clr + cheek_t;    // half width of the stand
u_top = CH + top_extra;
u_bb0 = (bb_t * s_ - zl) / c_ - 2;
y_lf = chp(0, n_lf)[0];
z_lf = chp(0, n_lf)[1];
y_front = y_lf + 2;
P_lb = chp(0, -bb_t);
y_pr = P_lb[0] - 36;
Bp = chp(u_top - 2, -bb_t - 12);         // rear top corner of the top bar
y_rear = Bp[0] - Bp[1] * tan(rear_beta);
z_rp_top = Bp[1] - hand_gap;
L_r = z_rp_top / cos(rear_beta);         // rear panel length
MRP = [[1, 0, 0, 0], [0, sin(rear_beta), -cos(rear_beta), y_rear], [0, cos(rear_beta), sin(rear_beta), 0], [0, 0, 0, 1]];
// Case to channel, in use (lid against the backboard) and in storage (glass towards it)
M_USE = [[-1, 0, 0, gw / 2], [0, 1, 0, -Y0], [0, 0, -1, n_c0 + z_lo], [0, 0, 0, 1]];
M_STO = [[1, 0, 0, -gw / 2], [0, 1, 0, -Y0], [0, 0, 1, n_c0 - z_f], [0, 0, 0, 1]];
// Cable bay below the port opening: channel x, and world X
bay = [gw / 2 - op_x[1] - 6, gw / 2 - op_x[0] + 6];
bayW = [-bay[1], -bay[0]];
// Weight pocket columns, each side of the bay, and rows
cr = coin_d / 2;
function cols(a, b) = [for (k = [0 : 4]) let(x = a + cr + 2.5 + k * (coin_d + 2.2)) if (x + cr + 2.5 <= b) x];
coin_x = concat([for (x = cols(bayW[1], SW - side_t)) x], [for (x = cols(-bayW[0], SW - side_t)) -x]);
coin_y = [y_front - 2.5 - cr, y_front - 2.5 - cr - coin_d - 3];
feet = [[-(SW - 8), y_front - 8], [SW - 8, y_front - 8], [-(SW - 8), y_rear + 8], [SW - 8, y_rear + 8]];
function clear_of_feet(p) = min([for (f = feet) norm([p[0] - f[0], p[1] - f[1]])]) >= cr + foot_d / 2 + 2;
coins = [for (x = coin_x, y = coin_y) if (clear_of_feet([x, y])) [x, y]];
function ped_top(y) = y >= P_lb[0] ? zl + y * s_ / c_ : P_lb[1] + (y - P_lb[0]) * 4 / (P_lb[0] - y_pr);
// Brightness button across the stand (world X, either side) and the floor of the finger notch under it
btn_wx = hos_btn_x - gw / 2;
function in_notch(x) = has_btn && abs(abs(x) - btn_wx) < 10 + cr + 2;
function coin_top(p) = in_notch(p[0]) ? zl - 16 * c_ - 3 : min(ped_top(p[1] - cr), ped_top(p[1] + cr)) - 3;

// ---------------------------------------------------------------- helpers
module box(p0, p1) { translate(p0) cube([p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]); }
module rrect2(x0, y0, x1, y1, r) {
    rr = min(r, (x1 - x0) / 2 - 0.01, (y1 - y0) / 2 - 0.01);
    if (rr <= 0.05) translate([x0, y0]) square([x1 - x0, y1 - y0]);
    else translate([x0 + rr, y0 + rr]) offset(r = rr) square([x1 - x0 - 2 * rr, y1 - y0 - 2 * rr]);
}
module rbox(p0, p1, r = 1) {
    translate([0, 0, p0[2]]) linear_extrude(p1[2] - p0[2]) rrect2(p0[0], p0[1], p1[0], p1[1], r);
}
// A window outline with a 45 degree pointed top when it is wide, so that it
// prints without support (a0..a1 across, b0..b1 up in print)
function pointed(a0, a1, b0, b1) = let(r = (a1 - a0) / 2)
    (a1 - a0 <= 12 || b1 - b0 <= r) ? [[a0, b0], [a1, b0], [a1, b1], [a0, b1]]
                                    : [[a0, b0], [a1, b0], [a1, b1 - r], [(a0 + a1) / 2, b1], [a0, b1 - r]];
// Extrude a 2D shape drawn in (X, Z) through a wall that is normal to Y
module through_y(y0, y1) { translate([0, y1, 0]) rotate([90, 0, 0]) linear_extrude(y1 - y0) children(); }
// Extrude a 2D shape drawn in (Y, Z) through a wall that is normal to X
module through_x(x0, x1) { multmatrix([[0, 0, 1, x0], [1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 0, 1]]) linear_extrude(x1 - x0) children(); }
// A shape drawn in world (y, z), extruded across x
module yz_extrude(x0, x1) { through_x(x0, x1) children(); }
module ch() { multmatrix(MCH) children(); }
module rp() { multmatrix(MRP) children(); }

// ================================================================= CASE: FRONT TRAY
// The lip and four walls round the glass, full depth to the lid. Printed lip
// down, so nothing overhangs except the 1.8 mm hooks of the glass clips.
module glass_clip_cut(side, yc) {
    // U-shaped slot that frees a horizontal tab in the side wall
    xw0 = side < 0 ? X0 - 1 : gw + c - 0.01;
    xw1 = side < 0 ? -c + 0.01 : X1 + 1;
    ya = yc - gs_len / 2;
    yb = yc + gs_len / 2;
    za = clip_z - 0.5;
    zb = clip_z + gs_h;
    box([xw0, ya, zb], [xw1, yb + gs_slot, zb + gs_slot]);
    box([xw0, ya, za - gs_slot], [xw1, yb + gs_slot, za]);
    box([xw0, yb, za - gs_slot], [xw1, yb + gs_slot, zb + gs_slot]);
}
module glass_clip_hook(side, yc) {
    yb = yc + gs_len / 2;
    // profile in (depth inwards, z): flat catch under, ramp on the back side
    pr = [[0, gs_zc], [gs_hook, gs_zc], [gs_hook, gs_zc + 0.8], [0, gs_zc + 0.8 + gs_hook * 1.4]];
    xi = side < 0 ? -c : gw + c;
    translate([xi, 0, 0]) mirror([side < 0 ? 0 : 1, 0, 0])
            multmatrix([[1, 0, 0, 0], [0, 0, 1, yb - 8], [0, 1, 0, 0], [0, 0, 0, 1]]) linear_extrude(8 - 0.3) polygon(pr);
}
module tray() {
    difference() {
        union() {
            difference() {
                rbox([X0, Y0, z_f], [X1, Y1, z_li], 3);
                // cavity for the glass and everything behind it
                rbox([-c, -c, 0], [gw + c, gh + c, z_li + 1], gr + c);
                // window in the lip, with a 45 degree chamfer on its front edge
                aw = [active[0] - lip_margin, active[1] - lip_margin, active[2] + lip_margin, active[3] + lip_margin];
                translate([0, 0, z_f - 1]) linear_extrude(lip_t + 1.01) rrect2(aw[0], aw[1], aw[2], aw[3], 1.5);
                hull() {
                    translate([0, 0, z_f - 0.01]) linear_extrude(0.01) rrect2(aw[0] - 1.2, aw[1] - 1.2, aw[2] + 1.2, aw[3] + 1.2, 2.7);
                    translate([0, 0, z_f + 1.2]) linear_extrude(0.01) rrect2(aw[0], aw[1], aw[2], aw[3], 1.5);
                }
            }
            // keep a solid wall behind the clip slots before they are cut
            for (s = [-1, 1], y = gs_y) glass_clip_hook(s, y);
        }
        for (s = [-1, 1], y = gs_y) glass_clip_cut(s, y);
        // (1) port opening for power and HDMI, open to the back edge
        through_y(Y0 - 1, -c + 0.01) polygon([[op_x[0], op_z0], [op_x[1], op_z0], [op_x[1], z_li + 1], [op_x[0], z_li + 1]]);
        // (2) keyboard window at the upper USB port, open to the back edge
        through_x(gw + c - 0.01, X1 + 1) polygon([[uw_y[0], uw_z0], [uw_y[1], uw_z0], [uw_y[1], z_li + 1], [uw_y[0], z_li + 1]]);
        // (4) air: slots in the bottom wall beside the ports and in the top wall above the Pi
        for (x = [ox + 52 : 6 : ox + 82]) if (x + 2.5 < lt_x[1] - 7)
            through_y(Y0 - 1, -c + 0.01) polygon([[x, pcb_z - 1], [x + 2.5, pcb_z - 1], [x + 2.5, pcb_top + 12], [x, pcb_top + 12]]);
        for (x = [ox + 4 : 6 : ox + 82])
            through_y(gh + c - 0.01, Y1 + 1) polygon([[x, pcb_z - 2], [x + 2.5, pcb_z - 2], [x + 2.5, z_li - 5], [x, z_li - 5]]);
        // (9) push tab in front of the screen's brightness button: a U-shaped slot
        // frees it, and its inside is set back so it only touches the button when pressed
        if (has_btn) {
            bx = hos_btn_x;
            difference() {
                box([bx - bt_w / 2 - 1, Y0 - 1, bt_z[0] - 1], [bx + bt_w / 2 + 1, -c + 0.01, bt_z[1]]);
                box([bx - bt_w / 2, Y0 - 2, bt_z[0]], [bx + bt_w / 2, -c + 1, bt_z[1] + 1]);
            }
            box([bx - bt_w / 2 + 0.01, -btn_gap, bt_z[0] - 0.01], [bx + bt_w / 2 - 0.01, -c + 0.01, bt_z[0] + 7]);
        }
        // (5) notches for the stand latch, both side walls, at mid depth
        for (xx = [[X0 - 1, -c + 0.01], [gw + c - 0.01, X1 + 1]])
            box([xx[0], notch_y[0], z_mid - 3.5], [xx[1], notch_y[1], z_mid + 3.5]);
        // (6) windows for the lid catches (top wall), (7) for the lid tongues (bottom wall)
        for (x = lh_x) box([x - lh_w / 2 - 0.5, gh + c - 0.01, lh_zt - 0.5], [x + lh_w / 2 + 0.5, Y1 + 1, lh_zk + 0.1]);
        for (x = lt_x) box([x - 5.5, Y0 - 1, z_li - 6.3], [x + 5.5, -c + 0.01, z_li - 3.2]);
    }
}

// ================================================================= CASE: BACK LID
// Flat back with a locating rim, two catches on the top edge, two tongues on
// the bottom edge and four posts that stop the panel being pushed back.
// Printed outside face down.
module lid() {
    sp = 1.6;   // rim thickness
    sd = 4;     // rim depth
    difference() {
        union() {
            rbox([X0, Y0, z_li], [X1, Y1, z_lo], 3);
            // locating rim inside the left, right and top walls
            difference() {
                union() {
                    box([0, 6, z_li - sd], [sp, gh - 6, z_li + 0.01]);
                    box([gw - sp, 6, z_li - sd], [gw, gh - 6, z_li + 0.01]);
                    box([6, gh - sp, z_li - sd], [gw - 6, gh, z_li + 0.01]);
                }
                // gap at the keyboard window (the same lid for the Pi 4 and Pi 5)
                box([gw - sp - 1, oy + 27 - 11, z_li - sd - 1], [gw + 1, oy + 47 + 11, z_li + 1]);
                for (x = lh_x) box([x - lh_w / 2 - 1.5, gh - sp - 1, z_li - sd - 1], [x + lh_w / 2 + 1.5, gh + 1, z_li + 1]);
            }
            // catches: a leg with an outward barb that clicks into the top wall
            for (x = lh_x) {
                yo = gh + c - lh_g;
                box([x - lh_w / 2, yo - lh_t, lh_zt], [x + lh_w / 2, yo, z_li + 0.01]);
                translate([x - lh_w / 2, 0, 0]) through_x(0, lh_w)
                    polygon([[yo - 0.01, lh_zt], [yo + lh_barb, lh_zt + 2.5], [yo + lh_barb, lh_zk], [yo - 0.01, lh_zk]]);
            }
            // tongues that hook under the bottom wall
            for (x = lt_x) {
                box([x - 5, -c + lh_g, z_li - 7], [x + 5, -c + lh_g + 2, z_li + 0.01]);
                box([x - 5, -c - 1.2, z_li - 6], [x + 5, -c + lh_g + 0.01, z_li - 3.5]);
            }
            // posts
            for (p = posts) translate([p[0], p[1], p[2] + post_gap]) cylinder(d = post_d, h = z_li - p[2] - post_gap + 0.01);
        }
        // (3) SD card hole
        translate([0, 0, z_li - 1]) linear_extrude(lid_t + 2) rrect2(sd_hole[0], sd_hole[1], sd_hole[2], sd_hole[3], 4);
        // (4) air slots over the Pi
        for (x = [ox + 8 : 6.5 : ox + 80])
            translate([0, 0, z_li - 1]) linear_extrude(lid_t + 2) rrect2(x, oy + 6, x + 3, oy + 50, 1.4);
    }
}

// ================================================================= STAND
// One piece: base, two weighted pedestals the case stands on, side cheeks with
// lips that hold it, a backboard it leans on, a top bar to carry it by, a rear
// panel with the ring number, and a hollow inside for the leads.
// Printed standing on its base; no supports.
module backboard() {
    ow = CW / 2 - bb_rail;                 // half width of the two windows together
    difference() {
        ch() box([-SW, u_bb0, -bb_t], [SW, u_top, 0]);
        // (I) two windows: air for the Pi in use, nothing near the glass in storage
        for (sx = [-1, 1]) ch() translate([0, 0, -bb_t - 1]) linear_extrude(bb_t + 2)
            polygon(sx > 0 ? pointed(4, ow, bb_rail, CH - bb_rail) : [for (p = pointed(-ow, -4, bb_rail, CH - bb_rail)) p]);
        // (B) felt pad recesses
        for (x = [-1, 1], u = [6, CH - 6]) ch() translate([x * (CW / 2 - 6.5), u, -felt_rec]) cylinder(d = felt_d, h = felt_rec + 1);
    }
}
module top_bar() {
    ch() yz_like_channel(-SW, SW) offset(r = 2) offset(delta = -2)
        polygon([[u_top - 28, 0], [u_top, 0], [u_top, -bb_t - 12], [u_top - 2, -bb_t - 12], [u_top - 28, -bb_t]]);
}
// Extrude a shape drawn in channel (u, n) across x
module yz_like_channel(x0, x1) { through_x(x0, x1) children(); }
module cheeks() {
    for (sx = [-1, 1]) {
        xo = sx > 0 ? SW - cheek_t : -SW;
        // side plate from the backboard to the front of the lip
        ch() box([xo, -0.01, -bb_t], [xo + cheek_t, cheek_h, n_lf]);
        // lip over the edge of the case
        ch() box([sx > 0 ? CW / 2 - lipc_ov : -SW, -0.01, n_li], [sx > 0 ? SW : -(CW / 2 - lipc_ov), cheek_h, n_lf]);
    }
}
// (A) Latch in the right cheek: an arm with a tooth that clicks into the notch
// in the case side wall. Press the tab DOWN to bend the arm out and release.
module latch_cut() {
    ch() difference() {
        box([SW - cheek_t - 1, la_u[0], n_mid - la_w / 2 - 1.5], [SW + 1, la_u[1] + 1.5, n_mid + la_w / 2 + 1.5]);
        box([SW - cheek_t - 2, la_u[0] - 1, n_mid - la_w / 2], [SW + 2, la_u[1], n_mid + la_w / 2]);
    }
    // thin the arm from the outside
    ch() box([SW - (cheek_t - la_t), la_u[0] + 3, n_mid - la_w / 2 - 0.01], [SW + 1, la_u[1] + 0.01, n_mid + la_w / 2 + 0.01]);
}
tooth_u0 = notch_y[0] - Y0 + 0.3;
module latch_add() {
    xi = SW - cheek_t;
    xo = SW - (cheek_t - la_t);
    // tooth: flat catching face underneath, ramp on top
    ch() translate([0, 0, n_mid - 3]) linear_extrude(6)
        polygon([[xi + 0.01, tooth_u0], [xi - la_tooth, tooth_u0], [xi - la_tooth, tooth_u0 + 1.5], [xi + 0.01, tooth_u0 + 1.5 + la_tooth * 1.2]]);
    // thumb tab at the free end, sloped underneath so it prints
    ch() translate([0, 0, n_mid - la_w / 2]) linear_extrude(la_w)
        polygon([[xo - 0.01, la_u[1] - 12], [xo - 0.01, la_u[1]], [xo + la_tab, la_u[1]], [xo + la_tab, la_u[1] - 3]]);
}
module pedestal_2d() {
    polygon([[y_pr, 0], [y_front, 0], [y_front, z_lf - 2], [y_lf, z_lf], P_lb, [y_pr, P_lb[1] - 4]]);
}
module pedestals() {
    yz_extrude(-SW, bayW[0]) pedestal_2d();
    yz_extrude(bayW[1], SW) pedestal_2d();
}
module side_walls() {
    pts = [chp(u_bb0, 0), chp(u_top, 0), chp(u_top, -bb_t - 12), Bp, [y_rear, 0]];
    for (x = [[-SW, -SW + side_t], [SW - side_t, SW]]) yz_extrude(x[0], x[1]) polygon(pts);
}
module rear_panel() {
    difference() {
        union() {
            rp() box([-SW, 0, -rp_t], [SW, L_r, 0]);
            // pad behind the number pocket
            rp() box([-40, L_r - 80, -rp_t - 2.4], [40, L_r, -rp_t + 0.01]);
        }
        // (D) exit for the leads, (H) ring number pocket open to the hand gap
        rp() translate([0, 0, -rp_t - 3]) linear_extrude(rp_t + 4) polygon(pointed((bayW[0] + bayW[1]) / 2 - 16, (bayW[0] + bayW[1]) / 2 + 16, -1, 24));
        rp() number_pocket();
    }
}
// Ring number plate: a dovetail plate 2 mm thick in a pocket on the rear panel
np_w = 60;      // width at the face
np_L = 74;      // length down the panel
np_d = 2.0;     // depth
module number_pocket() {
    hull() {
        box([-np_w / 2, L_r - np_L, -0.01], [np_w / 2, L_r + 1, 0.01]);
        box([-np_w / 2 - np_d, L_r - np_L, -np_d], [np_w / 2 + np_d, L_r + 1, -np_d + 0.01]);
    }
}
module grip(xc, yc) {
    h = max(power_cable_d, hdmi_cable_d) + 7;
    difference() {
        translate([xc - 17, yc - 3.5, base_t - 0.01]) cube([34, 7, h]);
        for (k = [[-8, power_cable_d], [8, hdmi_cable_d]]) {
            zc = base_t + h - 2.5 - k[1] / 2;
            translate([xc + k[0], yc, zc]) rotate([90, 0, 0]) cylinder(d = k[1], h = 10, center = true);
            translate([xc + k[0] - k[1] * 0.42, yc - 5, zc]) cube([k[1] * 0.84, 10, 10]);
        }
    }
}
module coin_pocket(p) {
    h = coin_top(p);
    translate([p[0], p[1], -1]) difference() {
        cylinder(d = coin_d, h = h + 1, $fn = 60);
        for (a = [0 : 90 : 270]) rotate([0, 0, a + 45]) translate([cr - coin_rib, -0.8, -1]) cube([2, 1.6, h + 3]);
    }
}
module stand() {
    bx = (bayW[0] + bayW[1]) / 2;
    intersection() {
        union() {
            difference() {
                union() {
                    linear_extrude(base_t) rrect2(-SW, y_rear, SW, y_front, 6);
                    pedestals();
                    backboard();
                    cheeks();
                    top_bar();
                    side_walls();
                    rear_panel();
                    grip(bx, y_rear + 24);
                    grip(bx + 3, y_rear + 40);
                }
                latch_cut();
                // (E) weight pockets, open underneath
                for (p = coins) coin_pocket(p);
                // (J) finger notches under the brightness push tab (both sides, for either way round)
                if (has_btn) for (sx = [-1, 1]) ch()
                    box([sx * btn_wx - 10, -16, 0.01], [sx * btn_wx + 10, 0.02, n_lf + 2]);
                // (F) rubber feet
                for (f = feet) translate([f[0], f[1], -1]) cylinder(d = foot_d, h = foot_rec + 1);
                // (C) the arch under the backboard, down to the floor
                intersection() {
                    ch() translate([0, 0, -bb_t - 1]) linear_extrude(bb_t + 2) polygon(pointed(bay[0], bay[1], u_bb0 - 1, -4));
                    box([-500, -500, base_t], [500, 500, 500]);
                }
            }
            latch_add();
        }
        box([-500, -500, 0], [500, 500, 500]);
    }
}

// ================================================================= RING NUMBER PLATE
// Own coordinates: across, along the slide (0 at the closed end), face up.
plate_w = np_w - 2 * clr;
plate_L = np_L - clr;
module ring_plate(n, bumps = true) {
    t = np_d - 0.05;
    union() {
        hull() {
            translate([-np_d, 0, 0]) cube([plate_w + 2 * np_d, plate_L, 0.01]);
            translate([0, 0, t - 0.01]) cube([plate_w, plate_L, 0.01]);
        }
        // small bumps on both sloped edges near the open end: a light snap
        if (bumps) for (u = [-np_d / 2, plate_w + np_d / 2]) translate([u, plate_L - 8, np_d / 2]) sphere(d = 1.2, $fn = 16);
        s = n >= 10 ? plate_w * 0.52 : min(plate_w * 0.8, plate_L * 0.5);
        translate([plate_w / 2, plate_L * 0.44, t - 0.01]) linear_extrude(1.2)
            text(str(n), size = s, font = "DejaVu Sans:style=Bold", halign = "center", valign = "center");
        translate([plate_w / 2, plate_L - 9, t - 0.01]) linear_extrude(1.0)
            text("RING", size = 7, font = "DejaVu Sans:style=Bold", halign = "center", valign = "center");
    }
}
// Plate in its pocket (rear panel coordinates): face out (+m), closed end at L_r - np_L
module ring_plate_placed(n) {
    rp() translate([-plate_w / 2, L_r - np_L, -np_d]) children();
}

// ================================================================= STAND-INS
module screen_dummy() {
    e = 0.05;
    if (IS_H) {
        // cover glass, LCD and backlight, spacer, circuit board
        color("#202020") box([lens[0] + e, lens[1] + e, e], [lens[2] - e, lens[3] - e, glass_t]);
        color("#a0a0a8") box([e, e, glass_t - 0.01], [gw - e, gh - e, body_back_z]);
        color("#606068") box([e, e, body_back_z - 0.01], [gw - e, gh - e, hos_back_z - 1.6]);
        color("#2060c0") box([e, e, hos_back_z - 1.6 - 0.01], [gw - e, gh - e, hos_back_z - e]);
        // brass corner pillars
        color("#c8a040") for (l = lumps) translate([l[0], l[1], hos_back_z - 0.01]) cylinder(d = l[2], h = l[4] - hos_back_z - e);
        color("#303030") {
            // parts on the board (up to 3 high), the display connector and the 5 V connector
            box([12, 10, hos_back_z - 0.01], [153, 92, hos_back_z + 3]);
            box([drv_dsi[0] - 2.5, drv_dsi[1] - 9, hos_back_z - 0.01], [drv_dsi[0] + 2.5, drv_dsi[1] + 9, hos_back_z + 4]);
            box([drv_pwr[0] - 3, drv_pwr[1] - 4, hos_back_z - 0.01], [drv_pwr[0] + 3, drv_pwr[1] + 4, hos_back_z + 6]);
        }
        // backlight button: a side-pressed switch at the bottom edge, its plunger facing the wall
        color("#e8e8d8") box([hos_btn_x - 3, 0.6, hos_back_z - 0.01], [hos_btn_x + 3, 4, hos_back_z + 3.5]);
        color("#404040") box([hos_btn_x - 1, e, hos_back_z + 0.8], [hos_btn_x + 1, 0.61, hos_back_z + 2.7]);
        // standoffs up to the Pi
        color("#c8a040") for (p = pi_holes) translate([ox + p[0], oy + p[1], hos_back_z - 0.01]) cylinder(d = 5, $fn = 6, h = pcb_z - hos_back_z - e);
        // display ribbon: from the screen's connector, out past the SD card end of the Pi and onto the Pi's connector
        color("#d0d0d0", 0.9) {
            box([28, drv_dsi[1] - 8.5, hos_back_z + 1], [ox - sd_tip - 0.5, drv_dsi[1] + 8.5, pcb_top + 6]);
            box([ox - sd_tip - 0.6, drv_dsi[1] - 8.5, pcb_top + 0.5], [ox + 9, drv_dsi[1] + 8.5, pcb_top + 6]);
        }
    } else {
        color("#202020") rbox([e, e, e], [gw - e, gh - e, glass_t], gr);
        color("#a0a0a8") {
            box([body[0] + e, body[1] + e, glass_t - 0.01], [body[2] - e, body[3] - e, body_back_z - e]);
            for (l = lumps) box([l[0] - l[2] / 2, l[1] - l[3] / 2, body_back_z - 0.01], [l[0] + l[2] / 2, l[1] + l[3] / 2, l[4] - e]);
        }
        color("#c8a040") for (p = pi_holes) translate([ox + p[0], oy + p[1], body_back_z - 0.01]) cylinder(d = 5, $fn = 6, h = pcb_z - body_back_z - e);
    }
}
module pi_dummy() {
    e = 0.05;
    translate([ox, oy, pcb_z + e]) {
        color("#1f7a3a") rbox([0, 0, 0], [85, 56, pcb_t - 2 * e], 3);
        color("#c8c8c8") for (b = pbodies) {
            if (b[0] == "b") box([b[1] - b[2] / 2, -b[5], pcb_t], [b[1] + b[2] / 2, b[4] - b[5], pcb_t + b[3]]);
            else box([85 + b[5] - b[4], b[1] - b[2] / 2, pcb_t], [85 + b[5], b[1] + b[2] / 2, pcb_t + b[3]]);
        }
        color("#303030") {
            // GPIO header, and on the Touch Display 2 the plug on the 5 V and GND pins
            // (the Hosyond feeds the Pi's 5 V and GND pins from below with pogo pins)
            box([7, 49.5, pcb_t], [58, 54.5, pcb_t + 8.5]);
            if (!IS_H) box([7.5, 50, pcb_t], [16, 56, pcb_t + 14.5]);
            // SD card underneath
            box([-sd_tip, sd_y - sd_w / 2, -1.5], [12, sd_y + sd_w / 2, -e]);
        }
        // cooling: Pi 5 Active Cooler envelope, Pi 4 stick-on heatsink
        color("#9090a0") if (PI5) box([1, 7, pcb_t], [64.5, 49.5, pcb_t + 13.7]);
                         else box([pi_soc[0] - 10, pi_soc[1] - 10, pcb_t], [pi_soc[0] + 10, pi_soc[1] + 10, pcb_t + 10]);
    }
}
// Plugs and the first part of their leads, in use
module plug_dummies() {
    color("#e0a030", 0.85) translate([ox, oy, pcb_z]) for (p = pplugs) {
        zc = pcb_t + p[4];
        if (p[0] == "b") {
            box([p[1] - p[2] / 2, -p[5] - 1, zc - p[3] / 2], [p[1] + p[2] / 2, -1.05, zc + p[3] / 2]);
            translate([p[1], -p[5] - 1, zc]) rotate([90, 0, 0]) cylinder(d = 4.5, h = oy - p[5] + 22);
        } else {
            box([85 + 3.05, p[1] - p[2] / 2, zc - p[3] / 2], [85 + 3 + p[5], p[1] + p[2] / 2, zc + p[3] / 2]);
            translate([85 + 3 + p[5], p[1], zc]) rotate([0, 90, 0]) cylinder(d = 4.5, h = gw - ox - 85 + 15);
        }
    }
}
module dummies_case(plugs = true) { screen_dummy(); pi_dummy(); if (plugs) plug_dummies(); }

// ================================================================= ASSEMBLIES
module case_parts(ex = 0) {
    color("#3a6ea5") translate([0, 0, -ex]) tray();
    color("#e8e8e8") translate([0, 0, ex * 0.6]) lid();
}
module in_use() { ch() multmatrix(M_USE) children(); }
module in_storage() { ch() multmatrix(M_STO) children(); }
module stand_col() { color("#3d4450") stand(); color("#f0c020") ring_plate_placed(ring_number) ring_plate(ring_number); }
module assembly_use() {
    stand_col();
    in_use() { case_parts(); if (show_dummies) dummies_case(true); }
}
module assembly_storage() {
    stand_col();
    in_storage() { case_parts(); if (show_dummies) dummies_case(false); }
}
// A 6 mm thick slice through the stored block, across the screen
module storage_section() {
    module slab() { box([-51, -500, -10], [-45, 500, 500]); }
    color("#8a93a3") intersection() { stand(); slab(); }
    color("#3a6ea5") intersection() { in_storage() tray(); slab(); }
    color("#e8e8e8") intersection() { in_storage() lid(); slab(); }
    color("#151515") intersection() { in_storage() screen_dummy(); slab(); }
    color("#1f7a3a") intersection() { in_storage() pi_dummy(); slab(); }
}
module exploded() {
    stand_col();
    ch() translate([0, 150, 0]) multmatrix(M_USE) {
        color("#3a6ea5") translate([0, 0, -120]) tray();
        translate([0, 0, -60]) dummies_case(false);
        color("#e8e8e8") lid();
    }
}

// ================================================================= FIT TEST
// (a) a bottom corner of the front tray with one glass clip: glass outline,
//     corner, lip and the clip's hold on the glass;
// (b) a port gauge: the bottom and right walls of the tray round the Pi's ports,
//     standing on the table beside the glass, with the stand latch notch;
// (c) the latch corner of the stand: cheek, arm, tooth and tab, and a strip of ledge.
module fit_a() {
    intersection() { tray(); box([X0 - 1, Y0 - 1, z_f - 1], [22, gs_y[0] + gs_len / 2 + gs_slot + 3, clip_z + gs_h + gs_slot + 2]); }
}
module fit_b() {
    k = 3;
    zg = pcb_top + 10;   // posts reach above the plugs, not to the lid
    intersection() {
        tray();
        union() {
            // band on the table side, the corner, and posts beside every opening
            box([op_x[0] - 10, Y0 - 1, 0], [X1 + 1, 0.01, 2.5]);
            box([gw + c - 0.01, Y0 - 1, 0], [X1 + 1, uw_y[1] + 6, 2.5]);
            box([gw - 6, Y0 - 1, 0], [X1 + 1, 4, zg]);
            for (x = [op_x[0] - k, op_x[1]]) box([x, Y0 - 1, 0], [x + k, 0.01, zg]);
            for (y = [uw_y[0] - k, uw_y[1]]) box([gw + c - 0.01, y, 0], [X1 + 1, y + k, zg]);
            // patch round the brightness push tab
            if (has_btn) box([hos_btn_x - 9, Y0 - 1, 0], [hos_btn_x + 9, 0.01, bt_z[1] + 2]);
            // patch round the latch notch
            box([gw + c - 0.01, Y0 - 1, 0], [X1 + 1, notch_y[1] + 3, z_mid + 5]);
        }
    }
}
module fit_c_channel() {
    intersection() {
        multmatrix(MCH_INV) stand();
        box([SW - cheek_t - 10, -2, n_mid - 10], [SW + la_tab + 1, cheek_h + 1, n_mid + 10]);
    }
}
module fit_test() {
    // (b) table side down, along the front of the plate
    color("#3a6ea5") translate([-(op_x[0] - 10), -Y0, 0]) fit_b();
    // (a) lip down, inside the L of (b)
    color("#4a7eb5") translate([-X0 + 10, -Y0 + 15, -z_f]) fit_a();
    // (c) ledge strip down, cheek standing up
    color("#5a6474") translate([-(SW - cheek_t - 10) + 60, n_mid + 10 + 15, 2]) rotate([90, 0, 0]) fit_c_channel();
}

// ================================================================= LABELS (pictures for the README)
LBL = "#d01818";
module ltext(t, sz = 8) { linear_extrude(0.8) text(t, size = sz, font = "DejaVu Sans:style=Bold", halign = "center", valign = "center"); }
// Text lying on a face: on the lid (read from behind), the bottom wall (read
// from below) or the +X wall (read from the right)
module tag_back(t, x, y) { color(LBL) translate([x, y, z_lo]) ltext(t); }
module tag_bottom(t, x, z) { color(LBL) translate([x, Y0, z]) rotate([90, 0, 0]) ltext(t); }
module tag_right(t, y, z) { color(LBL) translate([X1, y, z]) rotate([90, 0, 90]) ltext(t); }
// The case with the lid on, seen from behind, below and the right
module labels_case() {
    case_parts();
    tag_back("3", (sd_hole[0] + sd_hole[2]) / 2, sd_hole[3] + 7);
    tag_back("4", ox + 45, oy + 58);
    for (x = lh_x) tag_back("6", x, gh - 7);
    tag_bottom("1", (op_x[0] + op_x[1]) / 2, op_z0 - 7);
    for (x = lt_x) tag_bottom("7", x, z_li - 14);
    tag_bottom("4", ox + 67, pcb_z - 8);
    if (has_btn) tag_bottom("9", hos_btn_x, bt_z[1] + 7);
    tag_right("2", (uw_y[0] + uw_y[1]) / 2, uw_z0 - 7);
    tag_right("5", (notch_y[0] + notch_y[1]) / 2 - 12, z_mid);
    for (y = gs_y) tag_right("8", y, clip_z + gs_h + 7);
}
// Stand from the front, above and the scorekeeper's right
module ch_tag_front(t, x, u, n = 0.15) { color(LBL) ch() translate([x, u, n]) ltext(t, 9); }
module ch_tag_side(t, u, n) { color(LBL) ch() multmatrix([[0, 0, 1, SW + 0.15], [0, 1, 0, u], [-1, 0, 0, n], [0, 0, 0, 1]]) ltext(t, 9); }
module labels_stand_front() {
    color("#5a6474") stand();
    ch_tag_front("B", CW / 2 - 6.5 - 13, CH - 6);
    ch_tag_front("B", -(CW / 2 - 6.5 - 13), 6);
    ch_tag_front("I", CW / 4, 5.5);
    ch_tag_front("I", -CW / 4, 5.5);
    ch_tag_side("A", la_u[1] - 14, n_mid + 13);
    color(LBL) translate([(bayW[0] + bayW[1]) / 2, y_front - 14, base_t]) rotate([0, 0, 180]) ltext("C", 10);
    if (has_btn) for (sx = [-1, 1]) color(LBL) translate([sx * btn_wx + 16, y_front + 0.1, 28]) rotate([90, 0, 180]) ltext("J", 9);
}
// Stand from behind
module rp_tag(t, x, v) { color(LBL) rp() translate([x, v, 0.15]) ltext(t, 10); }
module labels_stand_back() {
    color("#5a6474") stand();
    color("#f0c020") ring_plate_placed(ring_number) ring_plate(ring_number);
    rp_tag("H", -np_w / 2 - 14, L_r - np_L / 2);
    rp_tag("G", np_w / 2 + 20, L_r - 8);
    rp_tag("D", (bayW[0] + bayW[1]) / 2 + 30, 10);
}
// Stand from underneath
module labels_under() {
    color("#5a6474") stand();
    color(LBL) {
        p = coins[0];
        translate([p[0], p[1] - cr - 7, -0.8]) rotate([180, 0, 0]) ltext("E", 10);
        f = feet[1];
        translate([f[0] - 16, f[1], -0.8]) rotate([180, 0, 0]) ltext("F", 10);
    }
}

// ================================================================= CHECKS
// check_id: 0 case parts vs stand-ins (in use, with plugs), 1 tray vs lid,
// 2 stand vs case in use, 3 stand vs case in storage, 4 stand vs stand-ins in
// use (plugs and leads), 5 stand vs stand-ins in storage, 6 glass clearance in
// storage (a 2.5 mm deep zone in front of the visible glass vs the stand),
// 7 number plate vs stand, 8 port gauge vs stand-ins
module glass_zone() {
    aw = [active[0] - lip_margin, active[1] - lip_margin, active[2] + lip_margin, active[3] + lip_margin];
    translate([0, 0, -2.5]) linear_extrude(2.5 - 0.01) rrect2(aw[0], aw[1], aw[2], aw[3], 1.5);
}
module check_pair() {
    if (check_id == 0) intersection() { union() { tray(); lid(); } dummies_case(true); }
    if (check_id == 1) intersection() { tray(); lid(); }
    if (check_id == 2) intersection() { stand(); in_use() { tray(); lid(); } }
    if (check_id == 3) intersection() { stand(); in_storage() { tray(); lid(); } }
    if (check_id == 4) intersection() { stand(); in_use() dummies_case(true); }
    if (check_id == 5) intersection() { stand(); in_storage() dummies_case(false); }
    if (check_id == 6) intersection() { stand(); in_storage() glass_zone(); }
    if (check_id == 7) intersection() { stand(); ring_plate_placed(ring_number) ring_plate(ring_number, false); }
    if (check_id == 8) intersection() { fit_b(); dummies_case(true); }
}

// ================================================================= OUTPUT
if (part == "assembly") assembly_use();
else if (part == "storage") assembly_storage();
else if (part == "storage-section") storage_section();
else if (part == "exploded") exploded();
else if (part == "front") translate([0, 0, -z_f]) tray();
else if (part == "back") translate([0, 0, z_lo]) mirror([0, 0, 1]) lid();
else if (part == "stand") stand();
else if (part == "ring-number") ring_plate(ring_number);
else if (part == "fit-test") fit_test();
else if (part == "labels-case") labels_case();
else if (part == "labels-stand-front") labels_stand_front();
else if (part == "labels-stand-back") labels_stand_back();
else if (part == "labels-under") labels_under();
else if (part == "check") check_pair();

if (part == "info") {
    echo(str("INFO screen=", screen, " board=", board));
    echo(str("INFO case ", CW, " x ", CH, " x ", T, " pcb_z=", pcb_z, " z_li=", z_li, " z_mid=", z_mid));
    echo(str("INFO port opening x ", op_x, " z from ", op_z0, "; usb window y ", uw_y, " z from ", uw_z0));
    echo(str("INFO stand width ", 2 * SW, " depth ", y_front - y_rear, " y ", y_rear, "..", y_front, " top z ", chp(u_top, 0)[1], " bar ", Bp));
    echo(str("INFO bay ", bay, " coins ", coins, " heights ", [for (p = coins) coin_top(p)]));
    echo(str("INFO n_c0 ", n_c0, " n_li ", n_li, " n_lf ", n_lf, " z_lf ", z_lf, " rear panel top z ", z_rp_top, " L_r ", L_r));
    cube(1);
}
