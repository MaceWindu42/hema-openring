// HEMA OpenRing ring station: PROTOTYPE "option E", not printed yet.
// A low CRADLE (the front of the standard stand: weighted pedestals, cheeks, latch,
// cable arch, and a backboard cut short) plus a flat TAIL that hooks into the
// back of the cradle in use and, in storage, slides onto the front of the case
// as a cover for the glass.
//
// This file includes ../stand.scad unchanged and reuses its case, its
// stand-ins and the front of its stand, so the screen case is exactly the case
// of the standard kits. Same settings (screen, board, tilt, clr ...), its own part
// list below. MIT licence, as the rest of HEMA OpenRing.
//
// Coordinates are those of stand.scad: world X across, Y towards the
// scorekeeper, Z up from the cradle's underside; the tail is drawn in case
// coordinates (it sits on the case in storage) and placed with M_TAIL in use.
//
// Run from this folder, for example:
//   openscad --backend=Manifold -D 'part="e-cradle"' -o cradle.stl cradle.scad

include <../stand.scad>

/* [Compact stand (option E)] */
// Part to render. e-* are the compact stand; "stand" etc. still give the standard parts.
part = "e-assembly"; // [e-assembly, e-storage, e-cradle, e-tail, e-cover-on-case, e-compare-use, e-compare-side, e-compare-storage, e-compare-top, e-joint-section, e-cover-section, e-parts, e-fit, e-check, e-info, e-mass-cradle, e-mass-tail, e-mass-case, e-mass-screen, e-mass-pi, e-stored-today, e-use-today, e-use-e]
// Which pair to intersect in part="e-check" (see e_check_pair)
e_check_id = 0;
// Backboard height up the slope (the standard stand's runs to above the case)
bb_cut = 45;
// How far the rubber feet stand proud (12.7 mm bumpers about 3.5 thick in the 1.2 recess; assumed)
foot_proud = 2.3;
// Tail plate thickness, and the recess in its inside face over the lip window
tp = 3.0;
t_rec = 1.0;
t_rec_margin = 2.0;
// Tail side skirts (they hug the case side walls in storage): thickness
sk_t = 2.0;
// Length of the tail that goes into the cradle, and the gap behind it
L_ins = 20;
L_gap = 1;
// Bevel on the tail's front edges (the dovetail the cradle's hooks hold)
bev = 2.0;
// Extra height of the cradle's floor for the tail, so that the tail always
// rests on the table at its far end and never at its front
t_margin = 0.5;
// Detent fingers in the skirts: width, root above the plate, bump depth into the latch notch
fi_w = 6;
fi_root = 3;
fi_bump = 1.0;

// ---------------------------------------------------------------- derived
// Skirt edge (case z) at the end wall end; it rises 4 mm towards the front
sk_z = z_mid + 3.4;
sk_zf = sk_z - 4;
// End wall at the case's bottom edge, kept below the brightness push tab and the port opening
ew_t = 2.0;
ew_z = (has_btn ? bt_z[0] - 1 : op_z0) - 1;
// Tail outline in case coordinates
tx0 = X0 - clr - sk_t;
tx1 = X1 + clr + sk_t;
ty0 = Y0 - clr - ew_t;
ty1 = Y1;
L_front = L_ins + L_gap;          // plain front of the plate, no skirts
pwh = CW / 2 - 0.5;               // half width of that front part
tcx = gw / 2;                     // case centre across
// Height of the plate's inside face above the cradle's underside (the floor of the joint)
h_f = (sk_z - z_f) + t_margin - foot_proud;
// Tail in use: turned over (skirts down), its front edge at y_pr + L_ins
M_TAIL = [[-1, 0, 0, tcx], [0, 1, 0, y_pr + L_ins - ty1], [0, 0, -1, h_f + z_f], [0, 0, 0, 1]];
y_tail_end = y_pr + L_ins - (ty1 - ty0);
// Cradle rubber feet
e_feet = [[-(SW - 8), y_front - 8], [SW - 8, y_front - 8], [-(SW - 8), y_pr + 8], [SW - 8, y_pr + 8]];
notch_yc = (notch_y[0] + notch_y[1]) / 2;

// ================================================================= CRADLE
module e_backboard() {
    difference() {
        ch() box([-SW, u_bb0, -bb_t], [SW, bb_cut, 0]);
        for (x = [-1, 1], u = [6, bb_cut - 7]) ch() translate([x * (CW / 2 - 6.5), u, -felt_rec]) cylinder(d = felt_d, h = felt_rec + 1);
    }
}
// The joint: a floor at h_f for the tail's front, between two hooks with 45
// degree undersides that hold the bevelled edges down (prints without support)
module e_joint_cut() {
    a = pwh + clr;
    b = pwh - bev + clr;
    through_y(y_pr - 1, y_pr + L_ins + clr)
        polygon([[-a, h_f], [a, h_f], [a, h_f + tp - bev + clr], [b, h_f + tp + clr], [b, 50], [-b, 50], [-b, h_f + tp + clr], [-a, h_f + tp - bev + clr]]);
}
module e_cradle() {
    bx = (bayW[0] + bayW[1]) / 2;
    intersection() {
        union() {
            difference() {
                union() {
                    linear_extrude(base_t) rrect2(-SW, y_pr, SW, y_front, 6);
                    pedestals();
                    e_backboard();
                    cheeks();
                    grip(bx, y_pr + 12);
                }
                latch_cut();
                for (p = coins) coin_pocket(p);
                if (has_btn) for (sx = [-1, 1]) ch()
                    box([sx * btn_wx - 10, -16, 0.01], [sx * btn_wx + 10, 0.02, n_lf + 2]);
                for (f = e_feet) translate([f[0], f[1], -1]) cylinder(d = foot_d, h = foot_rec + 1);
                intersection() {
                    ch() translate([0, 0, -bb_t - 1]) linear_extrude(bb_t + 2) polygon(pointed(bay[0], bay[1], u_bb0 - 1, -4));
                    box([-500, -500, base_t], [500, 500, 500]);
                }
                e_joint_cut();
            }
            latch_add();
        }
        box([-500, -500, 0], [500, 500, 500]);
    }
}

// ================================================================= TAIL / COVER
// Case coordinates: it sits on the front of the case (z < z_f), its skirts
// hug the side walls, its end wall the bottom edge (the Pi's port side).
module e_outline() {
    union() {
        rrect2(tx0, ty0, tx1, ty1 - L_front + 0.01, 3 + clr + sk_t);
        rrect2(tcx - pwh, ty1 - L_front - 1, tcx + pwh, ty1, 1.5);
    }
}
module e_bump(side) {
    // a 45 degree frustum on the inside of the finger that drops into the case's latch notch
    xb = side < 0 ? X0 - clr : X1 + clr;
    d = clr + fi_bump;
    s0 = 2.7;
    s1 = s0 - d;
    hull() {
        translate([side < 0 ? xb - 0.01 : xb, notch_yc - s0, z_mid - s0]) cube([0.01, 2 * s0, 2 * s0]);
        translate([side < 0 ? xb + d - 0.01 : xb - d, notch_yc - s1, z_mid - s1]) cube([0.01, 2 * s1, 2 * s1]);
    }
}
module e_cover() {
    yb = Y0 + 0.45 * CH;           // skirt edge starts to rise here
    ys1 = ty1 - L_front;
    difference() {
        union() {
            // plate
            translate([0, 0, z_f - tp]) linear_extrude(tp) e_outline();
            // skirts and end wall, trimmed to the rounded outline
            intersection() {
                translate([0, 0, z_f - 0.01]) linear_extrude(sk_z - z_f + 0.01) e_outline();
                union() {
                    for (x = [[tx0, X0 - clr], [X1 + clr, tx1]]) through_x(x[0], x[1])
                        polygon([[ty0, z_f - 0.01], [ys1, z_f - 0.01], [ys1, sk_zf], [yb, sk_z], [ty0, sk_z]]);
                    box([tx0, ty0, z_f - 0.01], [tx1, Y0 - clr, ew_z]);
                }
            }
            for (s = [-1, 1]) e_bump(s);
        }
        // recess over the lip window: the plate rests only on the flat lip
        translate([0, 0, z_f - t_rec]) linear_extrude(t_rec + 0.01)
            rrect2(active[0] - lip_margin - t_rec_margin, active[1] - lip_margin - t_rec_margin,
                   active[2] + lip_margin + t_rec_margin, active[3] + lip_margin + t_rec_margin, 2.5);
        // bevels on the outside face along the front part (the dovetail)
        for (s = [-1, 1]) translate([tcx + s * pwh, 0, z_f - tp]) through_y(ys1 + 0.01, ty1 + 1)
            polygon([[s, -1], [s * (-bev - 1), -1], [0, bev], [s, bev + 1]]);
        // detent fingers: two slots each, and the tip kept off the table in use
        for (x = [[tx0 - 1, X0 - clr + 0.01], [X1 + clr - 0.01, tx1 + 1]]) {
            for (y = [notch_yc - fi_w / 2 - 1, notch_yc + fi_w / 2]) box([x[0], y, fi_root + z_f], [x[1], y + 1, sk_z + 1]);
            box([x[0], notch_yc - fi_w / 2 - 0.01, sk_z - 0.4], [x[1], notch_yc + fi_w / 2 + 0.01, sk_z + 1]);
        }
    }
}
module e_tail_use() { multmatrix(M_TAIL) children(); }

// ================================================================= SCENES
COL_E = "#3d4450";
COL_T = "#c8642c";
module e_case_use(d = true) { in_use() { case_parts(); if (d && show_dummies) dummies_case(true); } }
module e_use() {
    color(COL_E) e_cradle();
    color(COL_T) e_tail_use() e_cover();
    e_case_use();
}
// Case with its cover on, lying lid down beside the cradle (turned over about Y)
module e_cover_on_case(dum = true) {
    case_parts();
    color(COL_T) e_cover();
    if (dum && show_dummies) dummies_case(false);
}
module lie_flat() { multmatrix([[-1, 0, 0, tcx], [0, 1, 0, 0], [0, 0, -1, z_lo], [0, 0, 0, 1]]) children(); }
module e_storage(gap = 20) {
    color(COL_E) e_cradle();
    translate([-(SW + gap + (tx1 - tx0) / 2), (y_pr + y_front) / 2 - (ty0 + ty1) / 2, 0]) lie_flat() e_cover_on_case();
}
module today_use() { assembly_use(); }
module today_storage() { assembly_storage(); }
// Slice across the joint, seen from behind the tail
module e_joint_section() {
    module slab() { box([-500, y_pr + 6, -10], [500, y_pr + 12, 500]); }
    color("#8a93a3") intersection() { e_cradle(); slab(); }
    color(COL_T) intersection() { e_tail_use() e_cover(); slab(); }
}
// Slice across the covered case through the detent fingers
module e_cover_section() {
    module slab() { box([-500, notch_yc - 2, -500], [500, notch_yc + 2, 500]); }
    color("#3a6ea5") intersection() { tray(); slab(); }
    color("#e8e8e8") intersection() { lid(); slab(); }
    color("#151515") intersection() { screen_dummy(); slab(); }
    color("#1f7a3a") intersection() { pi_dummy(); slab(); }
    color(COL_T) intersection() { e_cover(); slab(); }
}

// Test print, one plate: (a) the right hook and floor of the cradle's joint,
// (b) the matching front corner of the tail, (c) a bottom corner of the cover
// with its detent finger, to try on the real case front
module e_fit() {
    color(COL_E) translate([-50, -(y_pr - 1), 0])
        intersection() { e_cradle(); box([50, y_pr - 1, -1], [SW + 1, y_pr + L_ins + 6, 35]); }
    color(COL_T) translate([-(tx0 - 1), -60 - (ty1 + 1), -(z_f - tp)])
        intersection() { e_cover(); box([tx0 - 1, ty1 - L_front - 8, -50], [tcx - 45, ty1 + 1, 50]); }
    color(COL_T) translate([55 - (tx0 - 1), -(ty0 - 1), -(z_f - tp)])
        intersection() { e_cover(); box([tx0 - 1, ty0 - 1, -50], [X0 + 25, notch_y[1] + 10, 50]); }
}

// Text below a scene, facing the camera: from the front (+Y), the side (+X) or above (+Z)
module label(t, face, dx = 0) {
    color("#202020") if (face[1] == 1) translate([dx, y_front + 5, -30]) rotate([90, 0, 180]) ltext(t, 14);
    else if (face[0] == 1) translate([SW + 5, dx, -30]) rotate([90, 0, 90]) ltext(t, 14);
    else translate([dx, y_front + 25, 0]) rotate([0, 0, 180]) ltext(t, 14);
}

// ================================================================= CHECKS
// 0 cradle vs case in use, 1 cradle vs stand-ins in use (plugs and leads),
// 2 tail in use vs cradle, 3 tail in use vs case in use, 4 tail in use vs
// stand-ins in use, 5 cover vs case on it, 6 cover vs stand-ins inside the
// case, 7 cover vs a 2.5 mm deep zone in front of the visible glass
module e_check_pair() {
    if (e_check_id == 0) intersection() { e_cradle(); in_use() { tray(); lid(); } }
    if (e_check_id == 1) intersection() { e_cradle(); in_use() dummies_case(true); }
    if (e_check_id == 2) intersection() { e_cradle(); e_tail_use() e_cover(); }
    if (e_check_id == 3) intersection() { e_tail_use() e_cover(); in_use() { tray(); lid(); } }
    if (e_check_id == 4) intersection() { e_tail_use() e_cover(); in_use() dummies_case(true); }
    if (e_check_id == 5) intersection() { e_cover(); union() { tray(); lid(); } }
    if (e_check_id == 6) intersection() { e_cover(); dummies_case(false); }
    if (e_check_id == 7) intersection() { e_cover(); glass_zone(); }
}

// ================================================================= OUTPUT
SEP = 240;
if (part == "e-assembly") e_use();
else if (part == "e-storage") e_storage();
else if (part == "e-cradle") e_cradle();
else if (part == "e-tail") translate([0, 0, -(z_f - tp)]) e_cover();
else if (part == "e-cover-on-case") e_cover_on_case(false);
else if (part == "e-use-today") assembly_use();
else if (part == "e-use-e") { e_cradle(); e_tail_use() e_cover(); in_use() { tray(); lid(); } }
else if (part == "e-stored-today") { stand(); in_storage() { tray(); lid(); } }
else if (part == "e-compare-use") {
    translate([SEP / 2, 0, 0]) { today_use(); label("today", [0, 1, 0]); }
    translate([-SEP / 2, 0, 0]) { e_use(); label("option E", [0, 1, 0]); }
}
else if (part == "e-compare-side") {
    today_use(); label("today", [1, 0, 0], -16);
    translate([0, -230, 0]) { e_use(); label("option E", [1, 0, 0], -40); }
}
else if (part == "e-compare-storage") {
    translate([150, 0, 0]) { today_storage(); label("today", [0, 1, 0]); }
    translate([-150, 0, 0]) { e_storage(); label("option E: cradle and covered case", [0, 1, 0], -100); }
}
else if (part == "e-compare-top") {
    translate([SEP / 2, 0, 0]) { today_use(); label("today", [0, 0, 1]); }
    translate([-SEP / 2, 0, 0]) { e_use(); label("option E", [0, 0, 1]); }
}
else if (part == "e-joint-section") e_joint_section();
else if (part == "e-cover-section") e_cover_section();
else if (part == "e-parts") {
    color(COL_E) e_cradle();
    color(COL_T) translate([-tcx, y_pr - 30 - ty1, -(z_f - tp)]) e_cover();
}
else if (part == "e-check") e_check_pair();
else if (part == "e-fit") e_fit();
else if (part == "e-mass-cradle") e_cradle();
else if (part == "e-mass-tail") e_tail_use() e_cover();
else if (part == "e-mass-case") in_use() { tray(); lid(); }
else if (part == "e-mass-screen") in_use() screen_dummy();
else if (part == "e-mass-pi") in_use() pi_dummy();

function wpt(p) = let(q = MCH * M_USE * [p[0], p[1], p[2], 1]) [q[0], q[1], q[2]];
if (part == "e-info") {
    acx = (active[0] + active[2]) / 2;
    echo(str("EINFO screen=", screen, " board=", board));
    echo(str("EINFO push_mid ", wpt([acx, (active[1] + active[3]) / 2, 0])));
    echo(str("EINFO push_top ", wpt([acx, active[3], 0])));
    echo(str("EINFO push_dir ", [0, -cos(tilt), -sin(tilt)]));
    echo(str("EINFO y_front ", y_front, " y_pr ", y_pr, " y_rear ", y_rear, " y_tail_end ", y_tail_end));
    echo(str("EINFO feet_today ", feet));
    echo(str("EINFO feet_e ", e_feet));
    echo(str("EINFO foot_d ", foot_d, " foot_proud ", foot_proud));
    echo(str("EINFO coins ", coins));
    echo(str("EINFO coin_tops ", [for (p = coins) coin_top(p)]));
    echo(str("EINFO h_f ", h_f, " sk_z ", sk_z, " ew_z ", ew_z, " skirt depth ", sk_z - z_f, " tail ", tx1 - tx0, " x ", ty1 - ty0, " x ", sk_z - z_f + tp));
    echo(str("EINFO tail_corner_z ", h_f + z_f - sk_z, " (cradle underside 0, table at ", -foot_proud, ")"));
    echo(str("EINFO case ", CW, " x ", CH, " x ", T, " z_mid ", z_mid));
    cube(1);
}
