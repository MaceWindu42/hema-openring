// OpenRing status screen carrier.
//
// A flat plate with the outline and M2 holes of the Waveshare 2.9 inch
// e-Paper Module's board, so the PrintableRacks "1U status display panel"
// (drawn for that module) can hold Seeed's bare 2.9 inch screen instead.
// The screen is taped onto the front between two guide edges, its ribbon
// folds round the notch to the back, and Seeed's driver board (with the XIAO
// plugged in) is stuck to the back with foam tape.
//
// Sizes from Waveshare's drawing of the module (89.5 x 38 board, holes
// 2.5 mm in from the left and bottom edges, 66.89 x 29.05 screen area) and
// Seeed's page for its screen (79 x 36.7 x 1.2 glass, the same 66.896 x
// 29.056 screen area). Where the glass sits along the board was measured
// off Waveshare's picture, so it is marked, not fixed: see README.md.
//
// Original design, MIT licence, part of HEMA OpenRing.
//
// Build:  openscad -o screen-carrier.stl screen-carrier.scad

$fn = 48;

// Board (Waveshare module outline)
board_l = 89.5;
board_h = 38;
plate_t = 2.0;

// M2 holes. Left pair 2.5 mm from the edges (on the drawing). The right
// pair is 2.0 to 2.5 mm from the right edge (the drawing is unclear), so
// those holes are short slots that take either.
hole_d     = 2.4;
hole_y     = [2.5, board_h - 2.5];
hole_x_l   = 2.5;
hole_x_r   = [board_l - 2.5, board_l - 2.0];

// Seeed's glass, 79 x 36.7 x 1.2, ribbon at the left end
glass_l    = 79;
glass_h    = 36.7;
glass_t    = 1.2;
glass_x    = 4.9;   // left (ribbon) end, measured off Waveshare's picture
gap        = 0.15;  // clearance each side between the guide edges

// Guide edges along the top and bottom: lower than the glass, so the panel
// presses on the glass, not on them
lip_w      = 0.6;
lip_t      = 0.8;
lip_x      = [glass_x + 6, glass_x + glass_l - 6];

// Notch for the ribbon to fold round to the back (where the module's
// ribbon sits on Waveshare's board: 16.5 mm tall, 10.5 mm from the top)
notch_depth = 3.6;
notch_y     = [board_h - 10.5 - 16.5 - 0.5, board_h - 10.5 + 0.5];
notch_round = 1.2;

module rounded_rect(l, h, r) {
    offset(r = r) offset(delta = -r) square([l, h]);
}

difference() {
    union() {
        linear_extrude(plate_t) rounded_rect(board_l, board_h, 1);
        // Guide edges: inner faces just clear of the glass
        for (y = [board_h/2 - glass_h/2 - gap - lip_w, board_h/2 + glass_h/2 + gap])
            translate([lip_x[0], y, plate_t - 0.01])
                cube([lip_x[1] - lip_x[0], lip_w, lip_t]);
    }

    // M2 holes
    for (y = hole_y) {
        translate([hole_x_l, y, -1]) cylinder(d = hole_d, h = plate_t + 3);
        hull() for (x = hole_x_r) translate([x, y, -1]) cylinder(d = hole_d, h = plate_t + 3);
    }

    // Ribbon notch with rounded inner corners
    translate([-1, 0, -1]) linear_extrude(plate_t + 3)
        offset(r = notch_round) offset(delta = -notch_round)
            translate([0, notch_y[0]]) square([notch_depth + 1, notch_y[1] - notch_y[0]]);
    // Soften the notch's front edge, where the ribbon bends
    translate([notch_depth, notch_y[0] + notch_round, plate_t])
        rotate([0, 45, 0]) translate([-0.6, 0, -0.6])
            cube([1.2, notch_y[1] - notch_y[0] - 2 * notch_round, 1.2]);

    // Marks for the glass's two ends, 0.4 mm deep in the front face
    for (x = [glass_x, glass_x + glass_l])
        for (y = [5, board_h - 5 - 4])
            translate([x - 0.3, y, plate_t - 0.4]) cube([0.6, 4, 1]);

    // Marks for the screen area's ends, on the back: line them up with the
    // panel's window when checking the fit
    for (x = [13.2, 13.2 + 66.89])
        translate([x - 0.3, board_h/2 - 6, -0.01]) cube([0.6, 12, 0.4]);
}

// The glass, for the preview only
%translate([glass_x, board_h/2 - glass_h/2, plate_t]) cube([glass_l, glass_h, glass_t]);
