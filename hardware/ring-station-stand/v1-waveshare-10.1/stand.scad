// HEMA OpenRing ring station stand
// A desk stand and back cover for a ring station: a Raspberry Pi 5 (or Pi 4)
// screwed to the back of a DSI touchscreen. Original design, MIT licence
// (see LICENSE at the root of the repository).
//
// Every dimension that comes from a drawing is listed with its source in
// DIMENSIONS.md. Values marked "unverified" there were read off a picture or
// guessed; they are all parameters below so they can be corrected after the
// fit test.
//
// Coordinates
//   "Local" (screen) coordinates are used for everything fixed to the screen:
//   X to the right and Y up AS SEEN FROM THE BACK of the screen, Z pointing
//   backwards out of the screen, origin at the front face of the glass at its
//   lower corner on the left as seen from the back. The Pi then appears in the
//   same orientation as in the Raspberry Pi drawings (USB and Ethernet to +X,
//   HDMI and power to -Y, SD card to -X, its top side facing +Z).
//   "World" coordinates are used for the stand: Z up from the table, the
//   viewer (scorekeeper) on the +Y side.
//
// Run with OpenSCAD 2025 or later (Manifold backend), for example:
//   openscad --backend=Manifold -D 'part="base"' -o base.stl stand.scad
// The build script build.sh exports every part and preview.

/* [What to show] */
// Screen model
screen = "waveshare-10.1"; // [waveshare-10.1, rpi-touch-2-7]
// Raspberry Pi model
board = "pi5"; // [pi5, pi4]
// Part to render (print parts come out in their print orientation)
part = "assembly"; // [assembly, exploded, bezel, bezel-left, bezel-right, deck, deck-left, deck-right, pod, strut-left, strut-right, base, weight-lid, handle, ring-number, fit-test, check]
// Number on the ring plate
ring_number = 1;
// Show stand-in screen, Pi and plugs in the assembly views
show_dummies = true;
// Which pair to intersect in part="check" (see check_pair below)
check_id = 0;

/* [Stand] */
// Screen tilt back from vertical, degrees (about 20 suits a seated scorekeeper)
tilt = 20;
// Base plate thickness
base_t = 16;
// Base depth from front lip to back edge (10.1 inch / 7 inch)
base_depth_10 = 170;
base_depth_7 = 140;
// Height of the carry handle bar centre above the base top
handle_h_10 = 45;
handle_h_7 = 40;
// Front ridge height above the base top (stops the frame sliding forward)
ridge_h = 13;

/* [Walls and fit] */
// Clearance around the glass and between mating parts
clr = 0.3;
// Pod (Pi cover) wall and roof thickness
wall = 2.4;
// Frame side wall thickness (left and right)
side_wall = 3;
// Frame top and bottom wall thickness (holds the screwed lap joint)
tb_wall = 7;
// Front lip thickness
lip_t = 2;
// Deck (back cover plate) thickness
deck_t = 4;
// Gap between the two halves of a lap joint
joint_clr = 0.15;
// Length of the lap joint overlap
lap_len = 24;
// Inner (insert) part of the lap, the rest of tb_wall is the outer part
lap_in = 4;

/* [Screws and inserts] */
// M3 heat-set insert: hole diameter and length (short M3 x 4 inserts)
insert_d = 4.0;
insert_len = 4.0;
// M3 clearance hole and countersink head diameter
m3_clear = 3.4;
m3_cs_d = 6.4;
m3_head_bore = 6.8;
// M2.5 clearance hole and countersink head diameter (screen corner screws)
m25_clear = 2.9;
m25_cs_d = 5.2;

/* [Raspberry Pi envelope] */
// PCB thickness
pcb_t = 1.6;
// Height kept clear above the PCB top inside the pod (covers USB stack 16,
// Pi 5 Active Cooler 13.7, Pi 4 heatsink plus 30 mm fan about 18)
env_h = 18;
// How far the USB and Ethernet ports stand out past the board edge
ovh_r = 3;
// How far the bottom-edge ports stand out (max of Pi 5 and Pi 4 audio jack)
ovh_b = 2.5;
// SD card: centre along the short edge, width, how far it sticks out (unverified)
sd_y = 28;
sd_w = 11;
sd_tip = 2.5;
// 7 inch screen: room left past the SD card edge for the ribbon to wrap round
ribbon_room_7 = 5;
// Pi 4 cooling: mount holes for a 30 mm fan in the pod roof
pi4_fan_mount = true;

/* [Cables] */
// USB-C power lead outer diameter
power_cable_d = 4.0;
// micro-HDMI lead outer diameter
hdmi_cable_d = 5.2;
// micro-HDMI adapter stowage pocket (length, width, depth)
stow = [44, 24, 11];

/* [Print bed] */
bed = [256, 256, 256];
bed_margin = 10;

$fn = 36;

// ---------------------------------------------------------------- screen data
IS10 = screen == "waveshare-10.1";
PI5 = board == "pi5";

// Glass outline, corner radius and thickness
gw = IS10 ? 239.00 : 189.32;
gh = IS10 ? 147.00 : 120.24;
gr = IS10 ? 2.0 : 8.0;
glass_t = 1.1;
// Metal body behind the glass [x0, y0, x1, y1] and its back face
body = IS10 ? [1.37, 0.95, 232.07, 146.05] : [6.45, 10.265, 175.00, 109.975];
body_back_z = IS10 ? 6.60 : 6.42;
// Screen mounting holes (M2.5) and the height of the stud or clip they are in
holes = IS10 ? [[7.67, 7], [225.77, 7], [7.67, 140], [225.77, 140]]
             : [[24.66, 24.765], [164.66, 24.765], [24.66, 95.475], [164.66, 95.475]];
hole_top_z = IS10 ? 10.80 : 9.42;
// Active area [x0, y0, x1, y1]
active = IS10 ? [10.91, 5.52, 228.09, 141.48] : [17.38, 16.65, 171.94, 103.59];
// Lip overlap onto the glass border (keep below the border width)
lip_w = IS10 ? 3.5 : 6;
// Pi position: Pi drawing point (px, py) sits at (pi_o.x + px, pi_o.y + py)
pi_o = IS10 ? [74.22, 45.5] : [70.95, 32.12];
// Height of the screen's Pi stud tops and the length of the Pi standoff on them
pi_seat_z = IS10 ? 10.80 : 6.42;
pi_standoff = IS10 ? 25 : 8.5;
// Screen DSI and power connectors (centres)
scr_dsi = IS10 ? [48.47, 54.2] : [112.0, 62.07];
scr_pwr = IS10 ? [48.5, 98.2] : [96.25, 37.27];
// Waveshare raised connector cover [x0, y0, x1, y1, top z] (unverified)
w_cover = [9, 35, 55, 111.6, 9.2];
// TD2 clip block size around each mounting hole (unverified, from drawing)
td2_clip = [8.6, 14.8];

// ---------------------------------------------------------------- Pi data
pi_holes = [[3.5, 3.5], [61.5, 3.5], [3.5, 52.5], [61.5, 52.5]];
// Port windows: [name, edge, position along edge, window width, window top above PCB top]
// edge "b" = the long edge with power and HDMI (faces -Y), "r" = USB end (faces +X)
ports5 = [["usbc", "b", 11.2, 14, 9], ["hdmi0", "b", 25.8, 13, 9], ["hdmi1", "b", 39.2, 13, 9],
          ["eth", "r", 10.2, 18, 16.5], ["usb", "r", 29.1, 17, 19], ["usb", "r", 47.0, 17, 19]];
ports4 = [["usbc", "b", 11.2, 14, 9], ["hdmi0", "b", 26.0, 13, 9], ["hdmi1", "b", 39.5, 13, 9],
          ["audio", "b", 54.0, 10, 10],
          ["usb", "r", 9.0, 17, 19], ["usb", "r", 27.0, 17, 19], ["eth", "r", 45.75, 18, 16.5]];
ports = PI5 ? ports5 : ports4;
// Port bodies for the stand-in model: [edge, pos, width, height, depth, overhang]
bodies5 = [["b", 11.2, 9, 3.3, 7.5, 1], ["b", 25.8, 6.6, 3.5, 7.5, 1], ["b", 39.2, 6.6, 3.5, 7.5, 1],
           ["r", 10.2, 16, 13.5, 21, 3], ["r", 29.1, 14.6, 16, 17.5, 3], ["r", 47.0, 14.6, 16, 17.5, 3]];
bodies4 = [["b", 11.2, 9, 3.3, 7.5, 1], ["b", 26.0, 6.6, 3.5, 7.5, 1], ["b", 39.5, 6.6, 3.5, 7.5, 1],
           ["b", 54.0, 6, 6, 12, 2.5],
           ["r", 9.0, 14.6, 16, 17.5, 3], ["r", 27.0, 14.6, 16, 17.5, 3], ["r", 45.75, 16, 13.5, 21, 3]];
pbodies = PI5 ? bodies5 : bodies4;
// Straight plug envelopes: [edge, pos, width, height, centre height above PCB top]
plugs5 = [["b", 11.2, 12.5, 7.0, 1.65], ["b", 25.8, 11.5, 7.5, 1.75], ["b", 39.2, 11.5, 7.5, 1.75],
          ["r", 10.2, 16, 14, 6.75], ["r", 29.1, 16, 8.5, 4], ["r", 29.1, 16, 8.5, 12],
          ["r", 47.0, 16, 8.5, 4], ["r", 47.0, 16, 8.5, 12]];
plugs4 = [["b", 11.2, 12.5, 7.0, 1.65], ["b", 26.0, 11.5, 7.5, 1.75], ["b", 39.5, 11.5, 7.5, 1.75],
          ["b", 54.0, 7, 7, 3],
          ["r", 9.0, 16, 8.5, 4], ["r", 9.0, 16, 8.5, 12], ["r", 27.0, 16, 8.5, 4], ["r", 27.0, 16, 8.5, 12],
          ["r", 45.75, 16, 14, 6.75]];
pplugs = PI5 ? plugs5 : plugs4;
// Pi DSI connector used, in Pi drawing coordinates (unverified)
pi_dsi = PI5 ? [51.5, 8] : [4, 28.4];
// SoC centre (Pi 4 fan position)
pi_soc = PI5 ? [29, 30] : [29.2, 32.5];

// ---------------------------------------------------------------- derived
ox = pi_o[0];
oy = pi_o[1];
pcb_z = pi_seat_z + pi_standoff;          // underside of the Pi PCB
pcb_top = pcb_z + pcb_t;
z_di = hole_top_z + clr;                  // deck inner face
z_db = z_di + deck_t;                     // deck back face
fx0 = -clr - side_wall;
fx1 = gw + clr + side_wall;
fy0 = -clr - tb_wall;
fy1 = gh + clr + tb_wall;
x_split = gw / 2;

// Pod (Pi cover) cavity and outside
pX1i = ox + 85 + ovh_r + 1;
pX0i = IS10 ? min(ox - sd_tip - 3, scr_dsi[0] - 10) : ox - sd_tip - ribbon_room_7;
pY0i = oy - ovh_b - 1.5;
pY1i = oy + 56 + 7;
pZ_ri = pcb_top + env_h + 2;
pX0o = pX0i - wall;
pX1o = pX1i + wall;
pY0o = pY0i - wall;
pY1o = pY1i + wall;
pZ_ro = pZ_ri + wall;

// SD channel (10.1 inch only): open notch for the Pi 5, roofed tunnel for the Pi 4
ch_w = 18;
ch_wall = 2.0;
chY0 = oy + sd_y - ch_w / 2;
chY1 = oy + sd_y + ch_w / 2;
chX1 = ox - sd_tip - 2.5;            // end wall starts here
ceil_z0 = pcb_z + 1.0;               // Pi 4 tunnel ceiling underside

// Pod screw tabs: [x, side] side -1 = bottom wall, +1 = top wall
tab_out = 9;
pod_tabs = [[pX0o + 9, -1], [pX1o - 9, -1], [pX0o + 9, 1], [pX1o - 9, 1]];
function tab_y(s) = s < 0 ? pY0o - tab_out / 2 - 0.5 : pY1o + tab_out / 2 + 0.5;

// Struts: plate x start, plate thickness, flange width
st_t = 6;
fl_w = 12;
sxL = IS10 ? 14 : 6;
sxR = IS10 ? 212 : 177;
y_s1 = IS10 ? 36 : 18;                      // top of strut contact on the deck
strut_ins_y = [fy0 + 3.8, y_s1 - 5];
strut_fl_c = [sxL + st_t + fl_w / 2, sxR - fl_w / 2];

// Ring number pocket [x0, y0, x1] (open to the top edge), depth
nb = IS10 ? [173, 40, 217] : [17, 30, 57];
np_d = 2.0;

// ---------------------------------------------------------------- world transform
s_ = sin(tilt);
c_ = cos(tilt);
seat_gap = 2;
Ty = fy0 * s_ - lip_t * c_;
Tz = base_t + seat_gap - (fy0 * c_ - z_db * s_);
M = [[1, 0, 0, 0], [0, -s_, -c_, Ty], [0, c_, -s_, Tz], [0, 0, 0, 1]];
function Wp(p) = [p[0], -(p[1] * s_ + p[2] * c_) + Ty, p[1] * c_ - p[2] * s_ + Tz];
A = Wp([0, fy0, z_db]);
B = Wp([0, y_s1, z_db]);
base_depth = IS10 ? base_depth_10 : base_depth_7;
by_f = 10;
by_r = by_f - base_depth;
bx0 = sxL - 9;
bx1 = sxR + st_t + 9;
// Handle bar centre: above the base, behind the pod
zb = base_t + (IS10 ? handle_h_10 : handle_h_7);
Ybar = min(max((zb + 7 - Tz + pZ_ro * s_) / c_, pY0o), pY1o);
y_pod_back = -(Ybar * s_ + pZ_ro * c_) + Ty;
yb = max(min(y_pod_back - 16, by_r + 40), by_r + 16);
bar_s = [14, 12];                      // bar section (y, z)
// Weight cells under the base
cx0 = sxL + st_t + fl_w + 10;
cx1 = sxR - fl_w - 10;
cy0 = by_r + 34;
cy1 = A[1] - 12;
lid_m = 9;
lid_t = 2.5;
cells_d = 9;
// Cable combs and stowage
cable_x = ox + 18;
comb_h = max(power_cable_d, hdmi_cable_d) + 7;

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
// Heat-set insert hole going down into a surface at z = 0
module insert_hole(depth = insert_len + 0.6) {
    translate([0, 0, -depth]) cylinder(d = insert_d, h = depth + 0.01);
    translate([0, 0, -0.6]) cylinder(d1 = insert_d, d2 = insert_d + 1, h = 0.61);
}
// Countersunk clearance hole, head at z = 0, shank going down
module cs_hole(d, D, len = 30) {
    translate([0, 0, -len]) cylinder(d = d, h = len + 0.01);
    translate([0, 0, -(D - d) / 2]) cylinder(d1 = d, d2 = D, h = (D - d) / 2 + 0.01);
    cylinder(d = D, h = 5);
}

// ================================================================= FRAME
function in_pocket(h) = h[0] > nb[0] - np_d - 3 && h[0] < nb[2] + np_d + 3 && h[1] > nb[1];

module deck_opening_2d() {
    difference() {
        translate([pX0i, pY0i]) square([pX1i - pX0i, pY1i - pY0i]);
        if (IS10) translate([pX0i - 1, chY0 - ch_wall]) square([chX1 + ch_wall - pX0i + 1, ch_w + 2 * ch_wall]);
    }
}

module number_pocket() {
    hull() {
        box([nb[0], nb[1], z_db - 0.01], [nb[2], fy1 + 1, z_db + 0.01]);
        box([nb[0] - np_d, nb[1], z_db - np_d], [nb[2] + np_d, fy1 + 1, z_db - np_d + 0.01]);
    }
}

module lap_holes() {
    zm = (z_di - lip_t) / 2;
    for (x = [x_split - lap_len / 4, x_split + lap_len / 4]) {
        // top wall: insert through the inner lap, countersunk screw from the top face
        translate([x, gh + clr - 0.5, zm]) rotate([-90, 0, 0]) cylinder(d = insert_d, h = lap_in + 0.6);
        translate([x, fy1, zm]) rotate([90, 0, 0]) cs_hole(m3_clear, m3_cs_d, tb_wall - lap_in + 0.5);
        // bottom wall
        translate([x, -clr + 0.5, zm]) rotate([90, 0, 0]) cylinder(d = insert_d, h = lap_in + 0.6);
        translate([x, fy0, zm]) rotate([-90, 0, 0]) cs_hole(m3_clear, m3_cs_d, tb_wall - lap_in + 0.5);
    }
}

// Screws from the deck down into inserts in the top and bottom walls of the bezel
dk_bot = IS10 ? [10, 60, 100, 140, 180, 233] : [10, 60, 130, 182];
dk_top = IS10 ? [10, 60, 100, 140, 160, 233] : [8, 70, 130, 182];
y_wall_b = -clr - tb_wall / 2;
y_wall_t = gh + clr + tb_wall / 2;
dk_pts = concat([for (x = dk_bot) [x, y_wall_b]], [for (x = dk_top) [x, y_wall_t]]);

// Bezel: the front lip and the walls round the glass. Printed lip down, so the
// lip is the first layers and nothing overhangs.
module bezel_full() {
    difference() {
        rbox([fx0, fy0, -lip_t], [fx1, fy1, z_di], 3);
        // glass and body cavity
        rbox([-clr, -clr, 0], [gw + clr, gh + clr, z_di + 1], gr + clr);
        // window in the front lip
        translate([0, 0, -lip_t - 1]) linear_extrude(lip_t + 1.01)
            rrect2(lip_w, lip_w, gw - lip_w, gh - lip_w, max(gr - lip_w, 1));
        // 45 degree chamfer on the front edge of the window
        hull() {
            translate([0, 0, -lip_t - 0.01]) linear_extrude(0.01)
                rrect2(lip_w - 1, lip_w - 1, gw - lip_w + 1, gh - lip_w + 1, max(gr - lip_w, 1));
            translate([0, 0, -lip_t + 1]) linear_extrude(0.01)
                rrect2(lip_w, lip_w, gw - lip_w, gh - lip_w, max(gr - lip_w, 1));
        }
        for (p = dk_pts) translate([p[0], p[1], z_di]) insert_hole();
        if (IS10) lap_holes();
    }
}

// Deck: the flat back cover. Printed inner face down.
module deck_full() {
    difference() {
        rbox([fx0, fy0, z_di], [fx1, fy1, z_db], 3);
        // opening for the pod
        translate([0, 0, z_di - 1]) linear_extrude(deck_t + 2) deck_opening_2d();
        // screen corner screws (M2.5 countersunk)
        for (h = holes)
            translate([h[0], h[1], in_pocket(h) ? z_db - np_d : z_db]) cs_hole(m25_clear, m25_cs_d, 20);
        // screws into the bezel walls (M3 countersunk)
        for (p = dk_pts) translate([p[0], p[1], z_db]) cs_hole(m3_clear, m3_cs_d, 10);
        // inserts for the pod tabs and the struts
        for (t = pod_tabs) translate([t[0], tab_y(t[1]), z_db]) insert_hole();
        for (x = strut_fl_c, y = strut_ins_y) translate([x, y, z_db]) insert_hole();
        number_pocket();
    }
}

// 10.1 inch only: the bezel is cut in two halves with screwed lap joints in the
// top and bottom walls. Left owns the inner part of each lap, right the outer.
module lap_zone(x0, x1, inner, grow) {
    ys = gh + clr + lap_in;
    yb = -clr - lap_in;
    if (inner) {
        box([x0, gh + clr - grow, -50], [x1, ys - joint_clr / 2 + grow, 100]);
        box([x0, yb + joint_clr / 2 - grow, -50], [x1, -clr + grow, 100]);
    } else {
        box([x0, ys + joint_clr / 2 - grow, -50], [x1, fy1 + 5, 100]);
        box([x0, fy0 - 5, -50], [x1, yb - joint_clr / 2 + grow, 100]);
    }
}
module region_L() {
    difference() {
        union() {
            box([-500, -500, -50], [x_split, 500, 100]);
            lap_zone(x_split - 0.01, x_split + lap_len / 2, true, 0);
        }
        lap_zone(x_split - lap_len / 2 - joint_clr, x_split + 0.01, false, joint_clr);
    }
}
module region_R() {
    difference() {
        union() {
            box([x_split + joint_clr, -500, -50], [500, 500, 100]);
            lap_zone(x_split - lap_len / 2, x_split + joint_clr + 0.01, false, 0);
        }
        lap_zone(x_split, x_split + lap_len / 2 + joint_clr, true, joint_clr);
    }
}
// The 10.1 inch deck is cut in two at a different place from the bezel, so each
// piece bridges the other's joint.
x_dsplit = 150;
module bezel_left() { intersection() { bezel_full(); region_L(); } }
module bezel_right() { intersection() { bezel_full(); region_R(); } }
module deck_left() { intersection() { deck_full(); box([-500, -500, -50], [x_dsplit, 500, 100]); } }
module deck_right() { intersection() { deck_full(); box([x_dsplit + joint_clr, -500, -50], [500, 500, 100]); } }
// All frame parts in place
module frame_parts() {
    if (IS10) { bezel_left(); bezel_right(); deck_left(); deck_right(); }
    else { bezel_full(); deck_full(); }
}

// ================================================================= POD
module pod_tab(t) {
    x = t[0]; s = t[1];
    yw = s < 0 ? pY0o : pY1o;
    hull() {
        translate([x - 5, s < 0 ? yw - tab_out : yw, z_db]) cube([10, tab_out, 4]);
        translate([x - 5, s < 0 ? yw - 0.01 : yw, z_db]) cube([10, 0.01, 4 + tab_out]);
    }
}
module pod_tab_holes(t) {
    translate([t[0], tab_y(t[1]), z_db - 1]) cylinder(d = m3_clear, h = 6);
    translate([t[0], tab_y(t[1]), z_db + 4]) cylinder(d = m3_head_bore, h = 30);
}

module port_notches() {
    for (p = ports) {
        ztop = pcb_top + p[4];
        if (p[1] == "b")
            translate([ox + p[2] - p[3] / 2, pY0o - 1, z_db - 1]) cube([p[3], wall + 2, ztop - z_db + 1]);
        else
            translate([pX1i - 1, oy + p[2] - p[3] / 2, z_db - 1]) cube([wall + 2, p[3], ztop - z_db + 1]);
    }
}

module sd_channel_walls() {
    ztop = PI5 ? pZ_ri + 0.01 : ceil_z0 + 2;
    box([pX0i - 0.01, chY0 - ch_wall, z_db], [chX1 + ch_wall, chY1 + ch_wall, ztop]);
}
module sd_channel_void() {
    ztop = PI5 ? pZ_ro + 1 : ceil_z0;
    box([pX0o - 1, chY0, z_db - 1], [chX1, chY1, ztop]);
    // opening in the end wall facing the SD card
    box([chX1 - 0.01, chY0, z_db - 1], [chX1 + ch_wall + 0.01, chY1, PI5 ? pcb_top + 1.5 : ceil_z0]);
}

module roof_vents() {
    for (x = [ox + 5 : 6.5 : ox + 66])
        translate([x, oy + 6, pZ_ri - 1]) cube([3, 44, wall + 2]);
    // top wall slots (warm air out above the GPIO header)
    for (x = [ox + 6 : 6 : ox + 80])
        translate([x, pY1i - 1, pcb_top + 3]) cube([2.5, wall + 2, pZ_ri - pcb_top - 6]);
}
fan_c = [ox + pi_soc[0], oy + pi_soc[1]];
module fan_bosses() { for (dx = [-12, 12], dy = [-12, 12]) translate([fan_c[0] + dx, fan_c[1] + dy, pZ_ri - 0.01]) cylinder(d = 7, h = wall + 0.01); }
module fan_holes() { for (dx = [-12, 12], dy = [-12, 12]) translate([fan_c[0] + dx, fan_c[1] + dy, pZ_ri - 2]) cylinder(d = 3.2, h = wall + 4); }

module pod() {
    difference() {
        union() {
            difference() {
                rbox([pX0o, pY0o, z_db], [pX1o, pY1o, pZ_ro], 3);
                box([pX0i, pY0i, z_db - 1], [pX1i, pY1i, pZ_ri]);
                roof_vents();
            }
            for (t = pod_tabs) pod_tab(t);
            if (IS10) sd_channel_walls();
            if (!PI5 && pi4_fan_mount) fan_bosses();
        }
        for (t = pod_tabs) pod_tab_holes(t);
        if (IS10) sd_channel_void();
        port_notches();
        if (!IS10) // SD finger notch in the -X wall, open to the deck
            translate([pX0o - 1, oy + sd_y - 12, z_db - 1]) cube([wall + 2, 24, pcb_top + 4 - z_db + 1]);
        if (!PI5 && pi4_fan_mount) fan_holes();
    }
}

// ================================================================= STAND
// Strut side profile in world (y, z): a front brace (deck to base) and a rear
// post carrying the handle, joined along the base. The dip between them keeps
// the strut clear of plugs in the Pi's USB ports.
tan_t = s_ / c_;
foot_front = A[1] - (8 - seat_gap) * tan_t - 1;   // behind the deck plane at 8 mm up
module strut_front_2d() {
    hull() {
        polygon([[A[1], A[2]], [B[1], B[2]], [B[1] - 0.2, B[2] - 0.2], [A[1] - 0.2, A[2] - 0.2]]);
        translate([B[1] - 55, base_t]) square([foot_front - (B[1] - 55), 8]);
    }
}
module strut_rear_2d() {
    hull() {
        translate([yb, zb]) circle(r = 13);
        translate([by_r + 6, base_t]) square([yb + 30 - (by_r + 6), 8]);
    }
}
module strut_outline() {
    union() {
        strut_front_2d();
        strut_rear_2d();
        translate([by_r + 6, base_t]) square([foot_front - (by_r + 6), 8]);
    }
}
module strut_2d() {
    difference() {
        strut_outline();
        offset(r = 3) offset(delta = -14) strut_front_2d();
        offset(r = 3) offset(delta = -14) strut_rear_2d();
    }
}
module yz_plate(x0, t) {
    translate([x0, 0, 0]) multmatrix([[0, 0, 1, 0], [1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 0, 1]]) linear_extrude(t) children();
}
module strut(side) {
    sx = side < 0 ? sxL : sxR;
    flx0 = side < 0 ? sx : sx - fl_w;
    flx1 = side < 0 ? sx + st_t + fl_w : sx + st_t;
    fc = side < 0 ? strut_fl_c[0] : strut_fl_c[1];
    inner_face = side < 0 ? sx + st_t : sx;
    difference() {
        union() {
            yz_plate(sx, st_t) strut_2d();
            multmatrix(M) box([flx0, fy0 + 0.5, z_db], [flx1, y_s1, z_db + 4]);
            box([flx0, by_r + 6, base_t], [flx1, foot_front, base_t + 4]);
        }
        // flange screws: to the deck inserts, and down into the base inserts
        for (y = strut_ins_y) multmatrix(M) translate([fc, y, z_db - 1]) cylinder(d = m3_clear, h = 7);
        for (y = base_ins_y) translate([fc, y, base_t - 1]) cylinder(d = m3_clear, h = 7);
        // handle bar: screw from outside, bar end sits in a 1 mm recess
        translate([0, yb, zb]) rotate([0, 90, 0]) translate([0, 0, sx - 1]) cylinder(d = m3_clear, h = st_t + 2);
        translate([side < 0 ? sx : sx + st_t, yb, zb]) rotate([0, side < 0 ? 90 : -90, 0]) translate([0, 0, -0.01])
            cylinder(d1 = m3_cs_d, d2 = m3_clear, h = (m3_cs_d - m3_clear) / 2);
        translate([side < 0 ? inner_face - 1 : inner_face - 0.01, yb - bar_s[0] / 2 - 0.2, zb - bar_s[1] / 2 - 0.2])
            cube([1.01, bar_s[0] + 0.4, bar_s[1] + 0.4]);
    }
}
base_ins_y = [A[1] - 14, by_r + 16];

module handle() {
    x0 = sxL + st_t - 1 + 0.2;
    x1 = sxR + 1 - 0.2;
    difference() {
        translate([x0, yb, zb]) rotate([0, 90, 0]) linear_extrude(x1 - x0)
            offset(r = 3) square([bar_s[1] - 6, bar_s[0] - 6], center = true);
        for (e = [[x0, 1], [x1, -1]]) translate([e[0], yb, zb]) rotate([0, e[1] > 0 ? 90 : -90, 0])
            translate([0, 0, -0.01]) cylinder(d = insert_d, h = insert_len + 1);
        // grip grooves on the underside
        for (i = [-3 : 3]) translate([(x0 + x1) / 2 + i * 9, yb, zb - bar_s[1] / 2 - 1.2]) rotate([90, 0, 0]) cylinder(d = 3, h = 20, center = true);
    }
}

module seat() {
    difference() {
        box([bx0 + 2, A[1], base_t - 0.01], [bx1 - 2, by_f, base_t + ridge_h]);
        multmatrix(M) box([fx0 - clr, fy0 - clr, -lip_t - clr], [fx1 + clr, fy1 + clr, z_db + clr]);
        // keep the strut flanges clear
        for (x = [[sxL - 1, sxL + st_t + fl_w + 1], [sxR - fl_w - 1, sxR + st_t + 1]])
            box([x[0], A[1] - 30, base_t - 1], [x[1], A[1] + 0.5, base_t + 40]);
    }
}
module comb(xc, yc) {
    difference() {
        translate([xc - 17, yc - 3.5, base_t - 0.01]) cube([34, 7, comb_h]);
        for (k = [[-8, power_cable_d], [8, hdmi_cable_d]]) {
            zc = base_t + comb_h - 2.5 - k[1] / 2;
            translate([xc + k[0], yc, zc]) rotate([90, 0, 0]) cylinder(d = k[1], h = 10, center = true);
            translate([xc + k[0] - k[1] * 0.42, yc - 5, zc]) cube([k[1] * 0.84, 10, 10]);
        }
    }
}
lid_holes = [[cx0 - lid_m / 2, cy0 - lid_m / 2], [cx1 + lid_m / 2, cy0 - lid_m / 2],
             [cx0 - lid_m / 2, cy1 + lid_m / 2], [cx1 + lid_m / 2, cy1 + lid_m / 2]];
feet = [[bx0 + 11, by_f - 11], [bx1 - 11, by_f - 11], [bx0 + 11, by_r + 11], [bx1 - 11, by_r + 11]];
stow_x = cable_x + 28;
module base() {
    nx = ceil((cx1 - cx0) / 45);
    ny = ceil((cy1 - cy0) / 45);
    difference() {
        union() {
            rbox([bx0, by_r, 0], [bx1, by_f, base_t], 8);
            seat();
            comb(cable_x, by_r + 26);
            comb(cable_x + 4, by_r + 12);
        }
        // weight cells, opening downwards, closed by the lid
        for (i = [0 : nx - 1], j = [0 : ny - 1]) {
            cw = (cx1 - cx0 - (nx - 1) * 2.4) / nx;
            ch = (cy1 - cy0 - (ny - 1) * 2.4) / ny;
            box([cx0 + i * (cw + 2.4), cy0 + j * (ch + 2.4), -1], [cx0 + i * (cw + 2.4) + cw, cy0 + j * (ch + 2.4) + ch, lid_t + cells_d]);
        }
        box([cx0 - lid_m - clr, cy0 - lid_m - clr, -1], [cx1 + lid_m + clr, cy1 + lid_m + clr, lid_t]);
        for (h = lid_holes) translate([h[0], h[1], lid_t]) mirror([0, 0, 1]) insert_hole(5.5);
        // rubber feet (12.7 mm self-adhesive bumpers)
        for (f = feet) translate([f[0], f[1], -1]) cylinder(d = 13.2, h = 2.2);
        // strut flange inserts
        for (x = strut_fl_c, y = base_ins_y) translate([x, y, base_t]) insert_hole(5.5);
        // micro-HDMI adapter pocket with a finger scoop
        translate([stow_x, by_r + 5, base_t - stow[2]]) rbox([0, 0, 0], [stow[0], stow[1], stow[2] + 1], 2);
        translate([stow_x + stow[0] / 2, by_r + 5 + stow[1] / 2, base_t + 4]) rotate([90, 0, 0]) cylinder(r = 10, h = stow[1] + 10, center = true);
    }
}
module weight_lid() {
    difference() {
        box([cx0 - lid_m, cy0 - lid_m, 0], [cx1 + lid_m, cy1 + lid_m, lid_t - 0.2]);
        for (h = lid_holes) translate([h[0], h[1], 0]) mirror([0, 0, 1]) cs_hole(m3_clear, m3_cs_d, 10);
    }
}

// ================================================================= RING NUMBER PLATE
// Own coordinates: u across, v along the slide (v = 0 at the closed end), face up.
plate_w = nb[2] - nb[0] - 2 * clr;
plate_L = fy1 - nb[1] - clr;
module ring_plate(n) {
    t = np_d - 0.05;
    union() {
        hull() {
            translate([-np_d, 0, 0]) cube([plate_w + 2 * np_d, plate_L, 0.01]);
            translate([0, 0, t - 0.01]) cube([plate_w, plate_L, 0.01]);
        }
        // small bumps on both sloped edges near the open end: a light snap so
        // the plate stays in when the stand is carried
        for (u = [-np_d / 2, plate_w + np_d / 2]) translate([u, plate_L - 8, np_d / 2]) sphere(d = 1.2, $fn = 16);
        s = n >= 10 ? plate_w * 0.52 : min(plate_w * 0.8, plate_L * 0.45);
        translate([plate_w / 2, plate_L * 0.46, t - 0.01]) linear_extrude(1.2)
            text(str(n), size = s, font = "DejaVu Sans:style=Bold", halign = "center", valign = "center");
        translate([plate_w / 2, plate_L - 9, t - 0.01]) linear_extrude(1.0)
            text("RING", size = min(7, plate_w / 5), font = "DejaVu Sans:style=Bold", halign = "center", valign = "center");
    }
}
// Plate placed in the frame (local coordinates)
module ring_plate_placed(n) {
    translate([nb[0] + clr, nb[1] + clr, z_db - np_d]) children();
}

// ================================================================= STAND-INS
module screen_dummy() {
    e = 0.05;
    color("#202020") rbox([e, e, e], [gw - e, gh - e, glass_t], gr);
    color("#a0a0a8") {
        box([body[0] + e, body[1] + e, glass_t - 0.01], [body[2] - e, body[3] - e, body_back_z - e]);
        for (h = holes)
            if (IS10) translate([h[0], h[1], body_back_z - 0.01]) cylinder(d = 5, h = hole_top_z - body_back_z - e);
            else translate([h[0] - td2_clip[0] / 2, h[1] - td2_clip[1] / 2, body_back_z - 0.01]) cube([td2_clip[0], td2_clip[1], hole_top_z - body_back_z - e]);
        for (p = pi_holes) translate([ox + p[0], oy + p[1], body_back_z - 0.01]) cylinder(d = 5.8, $fn = 6, h = pcb_z - body_back_z - e);
        if (IS10) box([w_cover[0], w_cover[1], body_back_z - 0.01], [w_cover[2], w_cover[3], w_cover[4]]);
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
            // GPIO header and the screen power plug on pins 2 to 6
            box([7, 49.5, pcb_t], [58, 54.5, pcb_t + 8.5]);
            box([7.5, 50, pcb_t], [16, 56, pcb_t + 14.5]);
            // SD card underneath
            box([-sd_tip, sd_y - sd_w / 2, -1.5], [12, sd_y + sd_w / 2, -e]);
        }
        // cooling envelope
        color("#9090a0") if (PI5) box([1, 7, pcb_t], [64.5, 49.5, pcb_t + 13.7]);
                         else box([pi_soc[0] - 12, pi_soc[1] - 12, pcb_t], [pi_soc[0] + 12, pi_soc[1] + 12, pcb_t + 10]);
    }
    if (!PI5) color("#303030") box([fan_c[0] - 15, fan_c[1] - 15, pZ_ri - 7.2], [fan_c[0] + 15, fan_c[1] + 15, pZ_ri - e]);
}
module plug_dummies() {
    color("#e0a030", 0.8) translate([ox, oy, pcb_z]) for (p = pplugs) {
        zc = pcb_t + p[4];
        if (p[0] == "b") box([p[1] - p[2] / 2, -30 - 1, zc - p[3] / 2], [p[1] + p[2] / 2, -1.05, zc + p[3] / 2]);
        else box([85 + 3.05, p[1] - p[2] / 2, zc - p[3] / 2], [85 + 3 + 35, p[1] + p[2] / 2, zc + p[3] / 2]);
    }
}
module dummies_local() { screen_dummy(); pi_dummy(); plug_dummies(); }

// ================================================================= ASSEMBLY
module bezel_parts(ex = 0) {
    if (IS10) { translate([-ex * 0.5, 0, 0]) bezel_left(); translate([ex * 0.5, 0, 0]) bezel_right(); }
    else bezel_full();
}
module deck_parts(ex = 0) {
    if (IS10) { translate([-ex * 0.3, 0, 0]) deck_left(); translate([ex * 0.3, 0, 0]) deck_right(); }
    else deck_full();
}
module local_parts(ex = 0) {
    color("#3a6ea5") translate([0, 0, -ex * 0.5]) bezel_parts(ex);
    color("#4a7eb5") translate([0, 0, ex * 0.4]) deck_parts(ex);
    color("#e8e8e8") translate([0, 0, ex * 1.3]) pod();
    color("#f0c020") translate([0, 0, ex * 0.8]) ring_plate_placed(ring_number) ring_plate(ring_number);
}
module world_parts(ex = 0) {
    color("#556070") translate([-ex * 0.7, -ex * 0.3, 0]) strut(-1);
    color("#556070") translate([ex * 0.7, -ex * 0.3, 0]) strut(1);
    color("#777f8a") translate([0, -ex * 1.2, ex * 0.4]) handle();
    color("#3d4450") translate([0, 0, -ex * 0.8]) base();
    color("#2d333d") translate([0, 0, -ex * 1.4]) weight_lid();
}
module assembly(ex = 0) {
    multmatrix(M) {
        local_parts(ex);
        if (show_dummies) translate([0, 0, -ex * 0.1]) dummies_local();
    }
    world_parts(ex);
}

// ================================================================= FIT TEST
// The two bottom corners of the bezel and of the deck (corner fit, lip
// overlap, clearance, screw hole position) and an L-shaped slice of the pod
// walls that stands on the screen back (port windows, Pi height).
module bezel_part(left) { if (!IS10) bezel_full(); else if (left) bezel_left(); else bezel_right(); }
module deck_part(left) { if (!IS10) deck_full(); else if (left) deck_left(); else deck_right(); }
function cbox(left) = let(h = left ? holes[0] : holes[1])
    [left ? fx0 - 1 : h[0] - 9, fy0 - 1, left ? h[0] + 9 : fx1 + 1, h[1] + 9];
module bezel_corner(left) {
    b = cbox(left);
    // the lip and the first 4 mm of the walls, 22 mm along each edge, are
    // enough to seat the glass corner
    intersection() { bezel_part(left); box([left ? b[0] : max(b[0], gw - 22), b[1], -lip_t - 1], [left ? min(b[2], 22) : b[2], min(b[3], 22), 4]); }
}
module deck_corner(left) {
    b = cbox(left);
    h = left ? holes[0] : holes[1];
    cx = left ? 0 : gw;
    difference() {
        // only the inner 2 mm of the deck: enough to see where the screw hole lands
        intersection() { deck_part(left); box([b[0], b[1], z_di - 1], [b[2], b[3], z_di + 2]); }
        // keep a 6 mm band along the glass edges, the screw boss and a web
        difference() {
            box([left ? 6 : b[0] - 1, 6, z_di - 1], [left ? b[2] + 1 : gw - 6, b[3] + 1, z_db + 1]);
            translate([h[0], h[1], 0]) cylinder(d = 11, h = 50);
            hull() {
                translate([h[0], h[1], 0]) cylinder(d = 5, h = 50);
                translate([cx + (left ? 3 : -3), 3, 0]) cylinder(d = 5, h = 50);
            }
        }
    }
}
// The port gauge keeps only a frame around each window: the window edges, a
// rail along the top and legs that stand on the back of the screen where the
// deck would be. Its legs reach the screen's metal back, so it checks the Pi
// height as well as the window positions.
module port_gauge() {
    zt = zg;
    xg0 = ox + 2;
    keep = 3;
    union() {
        intersection() {
            pod();
            union() {
                box([xg0, pY0o - 0.01, z_db - 0.01], [pX1o + 0.01, pY0i + 0.01, zt]);
                box([pX1i - 0.01, pY0o - 0.01, z_db - 0.01], [pX1o + 0.01, pY1o + 0.01, zt]);
            }
            union() {
                // rail along the top
                box([xg0 - 1, pY0o - 1, zt - 3], [pX1o + 1, pY1o + 1, zt + 1]);
                // posts either side of every window
                for (p = ports) {
                    if (p[1] == "b") for (x = [ox + p[2] - p[3] / 2 - keep, ox + p[2] + p[3] / 2])
                        box([x, pY0o - 1, z_db - 1], [x + keep, pY0i + 1, zt + 1]);
                    else for (y = [oy + p[2] - p[3] / 2 - keep, oy + p[2] + p[3] / 2])
                        box([pX1i - 1, y, z_db - 1], [pX1o + 1, y + keep, zt + 1]);
                }
                // corner and ends
                box([pX1o - 8, pY0o - 1, z_db - 1], [pX1o + 1, pY0i + 1, zt + 1]);
                box([pX1i - 1, pY1o - 6, z_db - 1], [pX1o + 1, pY1o + 1, zt + 1]);
                box([xg0 - 1, pY0o - 1, z_db - 1], [xg0 + 5, pY0i + 1, zt + 1]);
            }
        }
        // legs down to the back of the screen at the two ends and the corner
        // (on the 7 inch screen a leg that lands on a mounting clip stops on it)
        for (p = [[xg0, pY0o, xg0 + 5, pY0i], [pX1o - 8, pY0o, pX1o, pY0i], [pX1i, pY1o - 6, pX1o, pY1o]])
            box([p[0], p[1], on_clip(p) ? hole_top_z + clr : body_back_z + clr], [p[2], p[3], z_db + 0.01]);
    }
}
function on_clip(p) = !IS10 && len([for (h = holes)
    if (p[0] < h[0] + td2_clip[0] / 2 && p[2] > h[0] - td2_clip[0] / 2 &&
        p[1] < h[1] + td2_clip[1] / 2 && p[3] > h[1] - td2_clip[1] / 2) 1]) > 0;
// Lay a corner piece with its box corner at (x, y)
module at(x, y, left) { b = cbox(left); translate([x - b[0], y - b[1], 0]) children(); }
module fit_test() {
    bl = cbox(true);
    wl = bl[2] - bl[0];
    hc = bl[3] - bl[1];
    // bezel corners, lip down
    at(0, 0, true) translate([0, 0, lip_t]) bezel_corner(true);
    at(wl + 5, 0, false) translate([0, 0, lip_t]) bezel_corner(false);
    // deck corners, inner face down
    at(0, hc + 5, true) translate([0, 0, -z_di]) deck_corner(true);
    at(wl + 5, hc + 5, false) translate([0, 0, -z_di]) deck_corner(false);
    // port gauge, roof side down so the window notches open upwards
    translate([-(ox + 2), 2 * hc + 12 + pY1o, zg]) rotate([180, 0, 0]) port_gauge();
}
zg = min(pZ_ri, pcb_top + 22);

// ================================================================= CHECKS
// check_id: 0 printed parts vs stand-ins, 1 frame parts against each other,
// 2 pod vs frame, 3 struts vs frame and pod, 4 base vs frame and pod,
// 5 handle vs frame and pod, 6 struts vs base, 7 plate vs frame,
// 8 port gauge vs stand-ins
module local_in_world() { multmatrix(M) children(); }
module check_pair() {
    if (check_id == 0) intersection() {
        union() { local_in_world() { frame_parts(); pod(); ring_plate_placed(ring_number) ring_plate(ring_number); } strut(-1); strut(1); handle(); base(); }
        local_in_world() dummies_local();
    }
    if (check_id == 1) {
        if (IS10) {
            intersection() { bezel_left(); bezel_right(); }
            intersection() { deck_left(); deck_right(); }
            intersection() { union() { bezel_left(); bezel_right(); } union() { deck_left(); deck_right(); } }
        } else intersection() { bezel_full(); deck_full(); }
    }
    if (check_id == 2) intersection() { pod(); frame_parts(); }
    if (check_id == 3) intersection() { union() { strut(-1); strut(1); } local_in_world() { frame_parts(); pod(); } }
    if (check_id == 4) intersection() { base(); local_in_world() { frame_parts(); pod(); } }
    if (check_id == 5) intersection() { handle(); local_in_world() { frame_parts(); pod(); } }
    if (check_id == 6) intersection() { union() { strut(-1); strut(1); } base(); }
    if (check_id == 7) intersection() { ring_plate_placed(ring_number) ring_plate(ring_number); frame_parts(); }
    if (check_id == 8) intersection() { port_gauge(); dummies_local(); }
}

// ================================================================= OUTPUT
if (part == "assembly") assembly(0);
else if (part == "exploded") assembly(70);
else if (part == "bezel") translate([0, 0, lip_t]) bezel_full();
else if (part == "bezel-left") translate([0, 0, lip_t]) bezel_left();
else if (part == "bezel-right") translate([0, 0, lip_t]) bezel_right();
else if (part == "deck") translate([0, 0, -z_di]) deck_full();
else if (part == "deck-left") translate([0, 0, -z_di]) deck_left();
else if (part == "deck-right") translate([0, 0, -z_di]) deck_right();
else if (part == "pod") translate([0, 0, pZ_ro]) rotate([180, 0, 0]) pod();
else if (part == "strut-left") translate([0, 0, -sxL]) rotate([0, -90, 0]) strut(-1);
else if (part == "strut-right") translate([0, 0, sxR + st_t]) rotate([0, 90, 0]) strut(1);
else if (part == "base") base();
else if (part == "weight-lid") weight_lid();
else if (part == "handle") translate([0, 0, -(zb - bar_s[1] / 2)]) handle();
else if (part == "ring-number") ring_plate(ring_number);
else if (part == "fit-test") fit_test();
else if (part == "check") check_pair();

if (part == "info") {
    echo(str("INFO screen=", screen, " board=", board));
    echo(str("INFO frame outer ", fx1 - fx0, " x ", fy1 - fy0, " x ", z_db + lip_t));
    echo(str("INFO pcb_z=", pcb_z, " z_db=", z_db, " pod outer ", pX1o - pX0o, " x ", pY1o - pY0o, " x ", pZ_ro - z_db, " roof z ", pZ_ro));
    echo(str("INFO base ", bx1 - bx0, " x ", by_f - by_r, " A=", A, " B=", B, " yb=", yb, " zb=", zb));
    echo(str("INFO cells x ", cx0, "..", cx1, " y ", cy0, "..", cy1, " plate ", plate_w, " x ", plate_L));
    echo(str("INFO pod x ", pX0o, "..", pX1o, " y ", pY0o, "..", pY1o, " split ", x_split, " tabs ", pod_tabs));
    cube(1);
}
