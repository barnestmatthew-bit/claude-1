// =====================================================================
//  CLOUD MOUSE  -  new printed top shell for the MK270's mouse
//  (an M185-style mouse), reusing ALL of its electronics.
// ---------------------------------------------------------------------
//  The original BOTTOM half stays as it is: it holds the sensor lens
//  at the right height, the AA battery and door, the power switch and
//  the feet. Its circuit board, click switches and scroll wheel stay
//  mounted on it. This file makes a new top shell that:
//    - sits over the original bottom half like a cover,
//    - is held by the original screw (from inside the battery bay),
//    - has two flexing printed buttons that press the original
//      click switches, and a slot for the original wheel.
//
//  -D 'part="..."':  preview | shell | section
//  Print the shell upright (opening down). The inside of the dome
//  needs tree supports (removable, inside only); the outside stays clean.
// =====================================================================

/* [Which part] */
part = "preview"; // [preview, shell, section]

// =====================================================================
//  MEASURE: original bottom half (with the top shell removed)
//  Estimates from the M185's 99 x 60 x 39 mm size. Photo with a card
//  is enough for all of these; see mouse/README.md.
// =====================================================================
/* [Original bottom half (MEASURE)] */
// outline length, front to back
ob_l = 95;
// outline width
ob_w = 56;
// height of its rim above the desk (feet included)
ob_h = 12;
// screw position: x forward from the outline's centre, y to the left
screw_x = -18;
screw_y = 0;
// top of the original screw boss contact (above the desk)
screw_top = 14;

/* [Original click switches and wheel (MEASURE)] */
// click-switch centre, forward from centre
sw_x = 30;
// click-switch centre, out from the middle line (left and right)
sw_y = 10.5;
// top of the click-switch plunger above the desk
sw_top = 19;
// wheel centre, forward from centre
wh_x = 28;
// wheel diameter and width
wh_d = 18;
wh_w = 7;
// top of the wheel above the desk
wh_top = 30;

/* [New shape] */
// overall length, width, height
L = 108;
W = 64;
H = 37;
// hump position (negative = toward the back, under the palm)
hump_x = -10;
// wall thickness
wall = 2.0;
// thickness where the buttons bend
hinge_t = 1.1;
// where the buttons end at the back
btn_back = 2;
// gap between the button plungers and the click switches
sw_gap = 0.3;
// seam width between buttons and body
seam = 0.8;

/* [Hidden] */
$fn = 72;
eps = 0.01;
fit = 0.3;

// ---------------------------------------------------------------------
//  Shape: a soft pebble, the back fuller than the front
// ---------------------------------------------------------------------
module pebble(g = 0) {
    hull() {
        translate([hump_x, 0, 0]) scale([L * 0.38 - g, W / 2 - g, H - g]) sphere(1);
        translate([L / 2 - 22, 0, 0]) scale([22 - g, W / 2 - 4 - g, H * 0.72 - g]) sphere(1);
        translate([-L / 2 + 20, 0, 0]) scale([20 - g, W / 2 - 3 - g, H * 0.8 - g]) sphere(1);
    }
}

module ob2d(g = 0) {
    // stand-in for the original bottom half's outline (an oval)
    scale([(ob_l + 2 * g) / 2, (ob_w + 2 * g) / 2]) circle(1);
}

module above_desk() { translate([-100, -100, 0.8]) cube([200, 200, 100]); }

// button area: everything forward of btn_back, between the side seams
btn_half = W / 2 - 7;
seam_z = ob_h + 3;   // lowest edge of the buttons at the front

module shell() {
    difference() {
        union() {
            difference() {
                intersection() { pebble(); above_desk(); }
                intersection() { pebble(wall); translate([-100, -100, -1]) cube([200, 200, 100]); }
                // opening for the original bottom half
                translate([0, 0, -1]) linear_extrude(ob_h + 1) ob2d(fit);
            }
            // ledge the bottom half's rim stops against
            intersection() {
                pebble();
                translate([0, 0, ob_h]) linear_extrude(1.6)
                    difference() { ob2d(fit + 3); ob2d(-1.5); }
            }
            // screw boss down to the original screw
            intersection() {
                pebble(eps);
                translate([screw_x, screw_y, screw_top]) cylinder(d = 7, h = H);
            }
            // button plungers onto the click switches
            for (s = [-1, 1]) intersection() {
                pebble(eps);
                translate([sw_x, s * sw_y, sw_top + sw_gap]) cylinder(d = 5, h = H);
            }
        }
        // screw pilot hole (the original screw cuts its own thread)
        translate([screw_x, screw_y, screw_top - 1]) cylinder(d = 2.2, h = 12, $fn = 20);

        // wheel slot (also splits left and right buttons)
        translate([wh_x - wh_d / 2 - 2, -(wh_w + 1.6) / 2, wh_top - 6]) cube([L, wh_w + 1.6, H]);
        translate([btn_back, -seam / 2, seam_z]) cube([L, seam, H]);
        // side seams and a seam across the front free the buttons
        for (s = [-1, 1]) translate([btn_back, s * btn_half - seam / 2, seam_z]) cube([L, seam, H]);
        translate([wh_x - 4, -btn_half, seam_z]) cube([L, 2 * btn_half, seam]);
        // thin hinge line across the back of the buttons (cut from inside)
        intersection() {
            pebble(hinge_t);
            translate([btn_back - 1.5, -btn_half, 0]) cube([3, 2 * btn_half, H]);
        }
    }
}

// ---------------------------------------------------------------------
//  Ghost of the original bottom half for the preview
// ---------------------------------------------------------------------
module ghost_bottom() {
    color([0.25, 0.25, 0.27]) translate([0, 0, 0.6]) linear_extrude(ob_h - 0.6) ob2d();
    color([0.15, 0.15, 0.15]) translate([wh_x, 0, wh_top - wh_d / 2]) rotate([90, 0, 0])
        cylinder(d = wh_d, h = wh_w, center = true);
    for (s = [-1, 1]) color("white") translate([sw_x - 3, s * sw_y - 3, sw_top - 6]) cube([6, 6, 6]);
}

cream = [1.00, 0.95, 0.88];
pink  = [0.97, 0.76, 0.80];

if (part == "preview") {
    color(cream) render() shell();
    ghost_bottom();
} else if (part == "shell") {
    shell();
} else if (part == "section") {
    intersection() {
        union() { color(cream) shell(); ghost_bottom(); }
        translate([-100, sw_y - 100, -1]) cube([200, 100, 100]);
    }
}
