// OpenRing access point mount for a UniFi U7 Lite (or any access point
// whose wall ring screws on with two or four screws).
//
// One round "puck" takes the access point's own mounting ring (from its box)
// on two M3 screws in radial slots, so the ring's hole spacing does not have
// to be known: turn the ring until its holes sit over a pair of slots.
// A 1/4"-20 nut (camera thread) is held in the middle, so the puck screws
// onto the rack-top base below, a camera tripod, or a light stand with an
// umbrella swivel bracket (the access point can then hang face down).
//
// Original design, MIT licence, part of HEMA OpenRing.
//
// Build:  openscad -D 'part="puck"' -o puck.stl ap-mount.scad
// Parts:  "puck", "rack_base", "fit_test", "nut_test", "all" (preview)

part = "all";

$fn = 96;

// ---- Access point (published: U7 Lite is 171.5 mm across, 33 mm tall) ----
ap_d = 171.5;

// ---- Puck ----
puck_d = 130;        // smaller than the access point, so it hides behind it
puck_t = 15;         // thick enough for the cable channel above the nut
edge_r = 2;          // rounded top and bottom edges

// Radial slots for the mounting ring's screws (M3). The ring's hole spacing
// is NOT published, so slots run from slot_r0 to slot_r1 from the centre.
m3_clear  = 3.5;
slot_r0   = 16;
slot_r1   = 60;
slot_n    = 8;       // every 45 degrees
slot_rot  = 22.5;    // keeps every slot clear of the cable channel at 0 deg
// Underneath each slot: a groove that holds an M3 hex nut (5.5 mm flats)
// so it cannot turn, anywhere along the slot.
m3_nut_w  = 5.8;
m3_nut_d  = 2.8;

// Cable channel across the top face, centre to edge, toward +X.
chan_w    = 11;      // a Cat6 lead is about 6 mm, plus its boot
chan_d    = 7;

// Centre 1/4"-20 nut (7/16" = 11.11 mm across flats, 5.56 mm thick),
// dropped in from the top before the ring goes on. When the puck hangs from
// a stand, the floor under the nut carries the load.
qn_flats  = 11.4;    // 11.11 + print clearance
qn_t      = 5.8;
qn_floor  = 3.0;
q_clear   = 6.8;     // 1/4" bolt clearance

// ---- Rack-top base ----
base_w    = 100;
base_t    = 4;       // thin plate; sticks to the rack's top panel
boss_d    = 34;
boss_t    = 8.5;     // total height at the boss
// 1/4"-20 x 1/2" hex bolt, head trapped from below (head 7/16" flats, 4.4 thick)
bh_flats  = 11.4;
bh_t      = 4.7;

// ------------------------------------------------------------------------

module hex(flats, h) {
    cylinder(d = flats / cos(30), h = h, $fn = 6);
}

module rounded_disc(d, t, r) {
    hull() {
        translate([0, 0, r]) rotate_extrude() translate([d/2 - r, 0]) circle(r);
        translate([0, 0, t - r]) rotate_extrude() translate([d/2 - r, 0]) circle(r);
    }
}

module slot2d(r0, r1, w) {
    hull() {
        translate([r0, 0]) circle(d = w);
        translate([r1, 0]) circle(d = w);
    }
}

module puck() {
    difference() {
        rounded_disc(puck_d, puck_t, edge_r);

        // Radial screw slots, right through
        for (i = [0 : slot_n - 1]) rotate(slot_rot + i * 360 / slot_n)
            translate([0, 0, -1]) linear_extrude(puck_t + 2)
                slot2d(slot_r0, slot_r1, m3_clear);

        // Nut grooves under the slots (hex nut cannot spin in a 5.8 groove)
        for (i = [0 : slot_n - 1]) rotate(slot_rot + i * 360 / slot_n)
            translate([0, 0, -1]) linear_extrude(m3_nut_d + 1)
                slot2d(slot_r0 - 1, slot_r1 + 1, m3_nut_w);

        // Cable channel: centre to the edge, open at the top
        translate([-chan_w/2, -chan_w/2, puck_t - chan_d])
            cube([puck_d, chan_w, chan_d + 1]);
        translate([0, 0, puck_t - chan_d]) cylinder(d = 26, h = chan_d + 1);

        // Centre 1/4"-20 nut pocket, opening into the channel
        translate([0, 0, qn_floor]) hex(qn_flats, puck_t);
        // Bolt hole through the floor
        translate([0, 0, -1]) cylinder(d = q_clear, h = puck_t);

        // Small arrow on the underside: cable side
        translate([puck_d/2 - 14, 0, -0.01]) linear_extrude(0.6)
            polygon([[0, -4], [8, 0], [0, 4]]);
    }
}

module rack_base() {
    difference() {
        union() {
            // Plate with rounded corners
            linear_extrude(base_t) offset(r = 6) offset(delta = -6)
                square(base_w, center = true);
            cylinder(d = boss_d, h = boss_t);
        }
        // Bolt head pocket from below; the rack top traps the head
        translate([0, 0, -0.01]) hex(bh_flats, bh_t);
        translate([0, 0, -1]) cylinder(d = q_clear - 0.4, h = boss_t + 2);
    }
}

// A thin full-size copy of the puck's top: print it first, lay the
// access point's ring on it, and check its holes fall over a pair of slots.
module fit_test() {
    difference() {
        cylinder(d = puck_d, h = 2.4);
        for (i = [0 : slot_n - 1]) rotate(slot_rot + i * 360 / slot_n)
            translate([0, 0, -1]) linear_extrude(5)
                slot2d(slot_r0, slot_r1, m3_clear);
        translate([-chan_w/2, -chan_w/2, -1]) cube([puck_d, chan_w, 5]);
        translate([0, 0, -1]) cylinder(d = 26, h = 5);
    }
}

// Small block: does a 1/4"-20 nut, a 1/4"-20 bolt head and an M3 nut fit?
module nut_test() {
    difference() {
        translate([-22, -10, 0]) cube([44, 20, 8]);
        translate([-11, 0, 2]) hex(qn_flats, 10);
        translate([-11, 0, -1]) cylinder(d = q_clear, h = 10);
        translate([11, 0, -0.01]) hex(bh_flats, bh_t);
        translate([11, 0, -1]) cylinder(d = q_clear - 0.4, h = 10);
        // M3 nut groove across the top
        translate([-22 - 1, 7, 8 - m3_nut_d]) cube([46, m3_nut_w, 5]);
    }
}

if (part == "puck") puck();
else if (part == "rack_base") rack_base();
else if (part == "fit_test") fit_test();
else if (part == "nut_test") nut_test();
else {
    rack_base();
    translate([0, 0, boss_t + 0.5]) puck();
    // Ghost of the access point, for scale
    %translate([0, 0, boss_t + puck_t + 1]) cylinder(d = ap_d, h = 33);
}
