// =====================================================================
//  CLOUD KEYS  -  3D-printed mechanical keyboard built around the
//  Logitech MK270's own electronics (controller, 2.4 GHz link, USB
//  receiver, AAA battery contacts).
// ---------------------------------------------------------------------
//  Three options from one file:
//    layout = "full"  -> A: full size, number pad + media keys
//    layout = "65"    -> B: 65 %, arrows + media column
//    lights = true    -> C: adds a translucent glow ring + USB LED strip
//
//  Printed: case (2 halves), switch plate (built into the case),
//  bottom cover (2 halves, seam offset so it locks the case halves
//  together), keycaps, stabiliser sliders, feet, bow-tie keys.
//  Bought: MX-style switches, 1.2 mm steel wire for the stabilisers,
//  hook-up wire. (Option C: a 5 V USB LED strip.)
//
//  -D 'part="..."':
//    preview | top_left | top_right | cover_left | cover_right |
//    ring_left | ring_right | caps_1 | caps_2 | sliders | feet | keys
// =====================================================================

/* [Option] */
layout = "65";   // [full, 65]
lights = false;
part = "preview"; // [preview, top_left, top_right, cover_left, cover_right, ring_left, ring_right, caps_1, caps_2, sliders, feet, keys]

/* [Case] */
// border around the keys (sides and front)
border = 8;
// border behind the top row (holds the AAA batteries)
back_border = 20;
// outer corner radius
case_r = 7;
// wall thickness
wall = 3;
// switch plate thickness
plate_t = 5;
// space under the plate for switch pins and wiring
interior = 12;
// bottom cover thickness
cover_t = 2.4;
// rear feet height (sets the typing angle)
foot_h = 6;
// glow ring height (option C)
ring_h = 6;

/* [Keycaps] */
cap_h = 7.5;
// legends cut into the top of each cap
legends = true;
font = "Liberation Sans:style=Bold";

/* [MK270 parts (MEASURE after opening it)] */
// controller board size (fence on the bottom cover)
ctrl_w = 60;
ctrl_d = 30;
// where the controller sits (from the case's left/back corner)
ctrl_x = 20;

/* [Hidden] */
$fn = 40;
eps = 0.01;
U = 19.05;
fit = 0.25;
sw_hole = 14.0;           // MX plate cut-out
sw_relief = 15.8;         // room under the 1.5 mm clip ledge
clip_t = 1.5;
stab_hole = [3.4, 6.4];
slider = [3.0, 6.0];
wire_off = -6.5;          // stabiliser wire runs this far in front of the key centre
cover_split_shift = (layout == "full") ? 1 * U : 2 * U;  // keeps every cover half under 256 mm

// ---------------------------------------------------------------------
//  Layouts: rows of [y in units, [[width, legend, height]...]]
//  legend "" = empty gap.  Mac order on the bottom row: ctrl opt cmd.
// ---------------------------------------------------------------------
L65 = [
 [0, [[1,"esc"],[1,"1"],[1,"2"],[1,"3"],[1,"4"],[1,"5"],[1,"6"],[1,"7"],[1,"8"],[1,"9"],[1,"0"],[1,"-"],[1,"="],[2,"delete"],[1,"`"]]],
 [1, [[1.5,"tab"],[1,"Q"],[1,"W"],[1,"E"],[1,"R"],[1,"T"],[1,"Y"],[1,"U"],[1,"I"],[1,"O"],[1,"P"],[1,"["],[1,"]"],[1.5,"\\"],[1,"vol+"]]],
 [2, [[1.75,"caps"],[1,"A"],[1,"S"],[1,"D"],[1,"F"],[1,"G"],[1,"H"],[1,"J"],[1,"K"],[1,"L"],[1,";"],[1,"'"],[2.25,"return"],[1,"vol-"]]],
 [3, [[2.25,"shift"],[1,"Z"],[1,"X"],[1,"C"],[1,"V"],[1,"B"],[1,"N"],[1,"M"],[1,","],[1,"."],[1,"/"],[1.75,"shift"],[1,"↑"],[1,"play"]]],
 [4, [[1.25,"ctrl"],[1.25,"opt"],[1.25,"cmd"],[6.25,""],[1,"cmd"],[1,"opt"],[1,"ctrl"],[1,"←"],[1,"↓"],[1,"→"]]],
];
// the spacebar has no legend but is a key: mark it with a space
L65b = [for (r = L65) [r[0], [for (k = r[1]) (k[0] == 6.25) ? [k[0], " "] : k]]];

LFULL = [
 [0, [[1,"esc"],[1,""],[1,"F1"],[1,"F2"],[1,"F3"],[1,"F4"],[0.5,""],[1,"F5"],[1,"F6"],[1,"F7"],[1,"F8"],[0.5,""],[1,"F9"],[1,"F10"],[1,"F11"],[1,"F12"],[0.25,""],[1,"mute"],[1,"vol-"],[1,"vol+"],[0.25,""],[1,"play"],[1,"home"],[1,"mail"],[1,"calc"]]],
 [1.25, [[1,"`"],[1,"1"],[1,"2"],[1,"3"],[1,"4"],[1,"5"],[1,"6"],[1,"7"],[1,"8"],[1,"9"],[1,"0"],[1,"-"],[1,"="],[2,"delete"],[0.25,""],[1,"ins"],[1,"home"],[1,"pg↑"],[0.25,""],[1,"num"],[1,"/"],[1,"*"],[1,"-"]]],
 [2.25, [[1.5,"tab"],[1,"Q"],[1,"W"],[1,"E"],[1,"R"],[1,"T"],[1,"Y"],[1,"U"],[1,"I"],[1,"O"],[1,"P"],[1,"["],[1,"]"],[1.5,"\\"],[0.25,""],[1,"del"],[1,"end"],[1,"pg↓"],[0.25,""],[1,"7"],[1,"8"],[1,"9"],[1,"+",2]]],
 [3.25, [[1.75,"caps"],[1,"A"],[1,"S"],[1,"D"],[1,"F"],[1,"G"],[1,"H"],[1,"J"],[1,"K"],[1,"L"],[1,";"],[1,"'"],[2.25,"return"],[3.5,""],[1,"4"],[1,"5"],[1,"6"]]],
 [4.25, [[2.25,"shift"],[1,"Z"],[1,"X"],[1,"C"],[1,"V"],[1,"B"],[1,"N"],[1,"M"],[1,","],[1,"."],[1,"/"],[2.75,"shift"],[1.25,""],[1,"↑"],[1.25,""],[1,"1"],[1,"2"],[1,"3"],[1,"ent",2]]],
 [5.25, [[1.25,"ctrl"],[1.25,"opt"],[1.25,"cmd"],[6.25," "],[1.25,"cmd"],[1.25,"opt"],[1.25,"menu"],[1.25,"ctrl"],[0.25,""],[1,"←"],[1,"↓"],[1,"→"],[0.25,""],[2,"0"],[1,"."]]],
];

LAY = (layout == "full") ? LFULL : L65b;
split_u = (layout == "full") ? 11.25 : 8;

// ---------------------------------------------------------------------
//  Key list: [cx, cy, w, h, legend] in mm (y up, top row at y = 0)
// ---------------------------------------------------------------------
function rsum(r, i) = (i <= 0) ? 0 : rsum(r, i - 1) + r[i - 1][0];
function hgt(k) = (len(k) > 2) ? k[2] : 1;
KEYS = [for (row = LAY) for (i = [0 : len(row[1]) - 1])
          let(k = row[1][i], x = rsum(row[1], i))
          if (k[1] != "")
            [(x + k[0] / 2) * U, -(row[0] + hgt(k) / 2) * U, k[0], hgt(k), k[1]]];

KW = max([for (row = LAY) rsum(row[1], len(row[1]))]) * U;   // key area width
KD = (LAY[len(LAY) - 1][0] + 1) * U;                          // key area depth

// boundary on each row nearest the split target (keeps the seam between keys)
function bounds(r) = [for (i = [0 : len(r)]) rsum(r, i)];
function nearest(b, t) = let(d = [for (v = b) abs(v - t)], m = min(d))
                         [for (i = [0 : len(b) - 1]) if (d[i] == m) b[i]][0];
SEAM = [for (row = LAY) [row[0], nearest(bounds(row[1]), split_u) * U]];

function stab_d(w) = (w >= 6) ? 50 : (w >= 2) ? 11.938 : 0;

// heights
z_cover = cover_t;
z_pb = cover_t + interior;        // plate bottom
z_pt = z_pb + plate_t;            // plate top = case top
z_ring = cover_t + (lights ? ring_h : 0);

// outline
X0 = -border; X1 = KW + border; Y0 = -KD - border; Y1 = back_border;
module outline(inset = 0) {
    translate([X0 + inset, Y0 + inset])
        offset(r = max(case_r - inset, 0.5)) offset(delta = -max(case_r - inset, 0.5))
            square([X1 - X0 - 2 * inset, Y1 - Y0 - 2 * inset]);
}

// left-half region following the key gaps
module left_region2d() {
    n = len(SEAM);
    for (i = [0 : n - 1]) {
        yt = (i == 0) ? 500 : -SEAM[i][0] * U;
        yb = (i == n - 1) ? -500 : -SEAM[i + 1][0] * U;
        translate([-500, yb]) square([500 + SEAM[i][1], yt - yb]);
    }
}
module cover_left2d() { translate([-500, -500]) square([500 + split_u * U + cover_split_shift, 1000]); }

// ---------------------------------------------------------------------
//  TOP CASE: walls + switch plate (printed upside down, plate on the bed)
// ---------------------------------------------------------------------
module top_case() {
    difference() {
        union() {
            // walls
            translate([0, 0, z_ring]) linear_extrude(z_pb - z_ring + eps)
                difference() { outline(); outline(wall); }
            // plate
            translate([0, 0, z_pb]) linear_extrude(plate_t) outline();
            // stabiliser wire clips under the plate
            for (k = KEYS) if (stab_d(max(k[2], k[3])) > 0) stab_clips(k);
        }
        // chamfered top edge (prints as a 45° bottom edge)
        translate([0, 0, z_pt - 1.5]) difference() {
            linear_extrude(2) offset(delta = 5) outline();
            hull() {
                translate([0, 0, 1.5 - eps]) linear_extrude(eps) outline(1.5);
                linear_extrude(eps) outline();
            }
        }
        for (k = KEYS) key_cuts(k);
        for (s = snap_sites()) groove(s);
    }
}

module key_cuts(k) {
    translate([k[0], k[1], 0]) {
        translate([-sw_hole / 2, -sw_hole / 2, z_pb - 1]) cube([sw_hole, sw_hole, plate_t + 2]);
        translate([-sw_relief / 2, -sw_relief / 2, z_pb - 1]) cube([sw_relief, sw_relief, plate_t - clip_t + 1]);
        d = stab_d(max(k[2], k[3]));
        if (d > 0) rotate(k[3] > k[2] ? 90 : 0)
            for (s = [-1, 1]) translate([s * d - stab_hole[0] / 2, -stab_hole[1] / 2, z_pb - 1])
                cube([stab_hole[0], stab_hole[1], plate_t + 2]);
    }
}

// clips that hold the stabiliser wire's straight run (wire snaps up into the slot)
module stab_clips(k) {
    d = stab_d(max(k[2], k[3]));
    translate([k[0], k[1], 0]) rotate(k[3] > k[2] ? 90 : 0)
        for (s = [-1, 1]) translate([s * (d - 3.1), wire_off, z_pb + eps])
            difference() {
                translate([-0.8, -2, -6.5]) cube([1.6, 4, 6.5]);
                translate([-1, -0.62, -7]) cube([3, 1.24, 2.6]);            // slot
                translate([-1, 0, -4.4]) rotate([0, 90, 0]) cylinder(d = 1.3, h = 3, $fn = 16);  // seat
            }
}

// ---------------------------------------------------------------------
//  Snaps between the bottom cover and the case walls
// ---------------------------------------------------------------------
snap_w = 10;
snap_len = lights ? ring_h + 3.5 : 9;   // arms must stay below the plate
snap_z = cover_t + snap_len;
function snap_sites() = let(nx = max(2, round((X1 - X0) / 70)))
    concat(
        [for (i = [0 : nx - 1]) let(x = X0 + (i + 0.5) * (X1 - X0) / nx) [x, Y0 + wall, [0, -1]]],
        [for (i = [0 : nx - 1]) let(x = X0 + (i + 0.5) * (X1 - X0) / nx) [x, Y1 - wall, [0, 1]]],
        [[X0 + wall, (Y0 + Y1) / 2, [-1, 0]], [X1 - wall, (Y0 + Y1) / 2, [1, 0]]]);

module groove(s) {
    d = s[2];
    translate([s[0], s[1], 0]) rotate(atan2(d[1], d[0]))
        translate([-eps, -snap_w / 2 - 1, snap_z - 1.6]) cube([1.0, snap_w + 2, 2.2]);
}
module snap_arm(s) {
    d = s[2];
    translate([s[0], s[1], 0]) rotate(atan2(d[1], d[0])) {
        translate([-fit - 1.4, -snap_w / 2, cover_t - eps]) cube([1.4, snap_w, snap_len + 0.6]);
        translate([-fit - eps, -snap_w / 2, snap_z - 1.5]) hull() {
            cube([0.8, snap_w, 0.4]);
            translate([0, 0, 1.5]) cube([eps, snap_w, eps]);
        }
    }
}

// ---------------------------------------------------------------------
//  BOTTOM COVER (printed flat, inside face up)
// ---------------------------------------------------------------------
bat = [10.5, 2 * 44.5 + 8];       // 2 x AAA in line, plus contacts
bat_x = (X0 + X1) / 2 - bat[1] / 2 + 40;
bat_y = Y1 - wall - 1 - bat[0] / 2 - 2;

module cover() {
    difference() {
        union() {
            linear_extrude(cover_t) outline();
            for (s = snap_sites()) snap_arm(s);
            battery_cradle();
            // controller fence
            translate([X0 + ctrl_x, Y1 - wall - 4 - ctrl_d - 16, cover_t - eps])
                difference() {
                    cube([ctrl_w + 4, ctrl_d + 4, 3]);
                    translate([2, 2, -1]) cube([ctrl_w, ctrl_d, 5]);
                    translate([ctrl_w / 2 - 6 + 2, ctrl_d + 1, -1]) cube([12, 4, 5]);  // wire gap
                }
        }
        // holes for the rear feet pegs
        for (x = [X0 + 30, X1 - 30]) translate([x, Y1 - 14, -1]) cylinder(d = 5.2, h = cover_t + 2);
        // bow-tie pockets on the inside face across the cover seam
        for (y = [Y0 + 25, (Y0 + Y1) / 2, Y1 - 25])
            translate([split_u * U + cover_split_shift, y, cover_t - 1.6]) linear_extrude(2) bowtie2d(0.15);
        // ventilation / weight-saving slots under the keys
        if (lights) for (i = [0 : 3]) translate([X0 + 40 + i * (X1 - X0 - 80) / 3, Y0 + 20, -1])
            cylinder(d = 3, h = 5);
    }
}

module battery_cradle() {
    translate([bat_x, bat_y, cover_t - eps]) {
        // saddles
        for (x = [12, bat[1] / 2, bat[1] - 12]) translate([x - 2, -bat[0] / 2 - 1.5, 0])
            difference() {
                cube([4, bat[0] + 3, bat[0] / 2 + 1]);
                translate([-1, bat[0] / 2 + 1.5, bat[0] / 2 + 0.6]) rotate([0, 90, 0]) cylinder(d = bat[0] + 0.6, h = 6);
            }
        // end walls with slots for the MK270's own contact plates / springs
        for (x = [-2.5, bat[1]]) translate([x, -bat[0] / 2 - 1.5, 0])
            difference() {
                cube([2.5, bat[0] + 3, bat[0] + 1]);
                translate([x < 0 ? 1.6 : 0.3, 1, 1]) cube([0.7, bat[0] + 1, bat[0] + 1]);
            }
    }
}

module bowtie2d(g = 0) {
    offset(delta = g) polygon([[-12, -8], [0, -3.5], [12, -8], [12, 8], [0, 3.5], [-12, 8]]);
}

// ---------------------------------------------------------------------
//  GLOW RING (option C): translucent PETG between cover and case
// ---------------------------------------------------------------------
module ring() {
    difference() {
        linear_extrude(ring_h) difference() { outline(); outline(wall); }
        // USB plug slot for the LED strip at the back
        translate([X1 - 40, Y1 - wall - 1, 1.5]) cube([14, wall + 2, 6.5]);
    }
    // small ledge to rest the LED strip on
    linear_extrude(1.2) difference() { outline(wall - eps); outline(wall + 1.2); }
}

// ---------------------------------------------------------------------
//  KEYCAPS: soft rounded caps with MX stems
// ---------------------------------------------------------------------
module rr(w, d, r) { offset(r = r) offset(delta = -r) square([w, d], center = true); }

module keycap(k) {
    w = k[2] * U - 1.0; d = k[3] * U - 1.0;
    sd = stab_d(max(k[2], k[3]));
    difference() {
        union() {
            difference() {
                hull() {
                    linear_extrude(eps) rr(w, d, 2.6);
                    translate([0, 0, cap_h - 2]) linear_extrude(eps) rr(w - 1.8, d - 1.8, 2.6);
                    translate([0, 0, cap_h - eps]) linear_extrude(eps) rr(w - 4.4, d - 4.4, 2.2);
                }
                hull() {
                    translate([0, 0, -eps]) linear_extrude(eps) rr(w - 2.6, d - 2.6, 1.6);
                    translate([0, 0, cap_h - 3.4]) linear_extrude(eps) rr(w - 4.2, d - 4.2, 1.6);
                    translate([0, 0, cap_h - 1.4]) linear_extrude(eps) rr(w - 6.4, d - 6.4, 1.2);
                }
            }
            stem();
            if (sd > 0) rotate(k[3] > k[2] ? 90 : 0) for (s = [-1, 1]) translate([s * sd, 0, 0]) stem();
        }
        if (legends && k[4] != " ")
            translate([0, 0, cap_h - 0.6]) linear_extrude(1)
                text(k[4], size = (len(k[4]) == 1) ? 4.2 : 2.5, font = font,
                     halign = "center", valign = "center");
    }
}
module stem() {
    difference() {
        cylinder(d = 5.6, h = cap_h - 1.4 + eps);
        translate([0, 0, -eps]) {
            translate([-4.2 / 2, -1.35 / 2, 0]) cube([4.2, 1.35, 4.0]);
            translate([-1.35 / 2, -4.2 / 2, 0]) cube([1.35, 4.2, 4.0]);
        }
    }
}

// pack the caps onto 240 mm plates: returns [sheet, x, y] for each key
function pack(i, x, y, sh, rh) =
    (i >= len(KEYS)) ? [] :
    let(w = KEYS[i][2] * U, d = KEYS[i][3] * U,
        nl = (x + w > 240),
        x2 = nl ? 0 : x, y2 = nl ? y + rh + 3 : y, rh2 = nl ? d : max(rh, d),
        ns = (y2 + d > 240),
        sh3 = ns ? sh + 1 : sh, y3 = ns ? 0 : y2, x3 = ns ? 0 : x2, rh3 = ns ? d : rh2)
    concat([[sh3, x3 + w / 2, y3 + d / 2]], pack(i + 1, x3 + w + 3, y3, sh3, rh3));
PACK = pack(0, 0, 0, 1, 0);

module caps_sheet(n) {
    for (i = [0 : len(KEYS) - 1]) if (PACK[i][0] == n)
        translate([PACK[i][1], PACK[i][2], cap_h]) rotate([180, 0, 0]) keycap(KEYS[i]);
}

// ---------------------------------------------------------------------
//  STABILISER SLIDER (print on its side). Wire: 1.2 mm steel.
// ---------------------------------------------------------------------
module stab_slider() {
    body = 17.5;
    difference() {
        union() {
            translate([-slider[0] / 2, -slider[1] / 2, 0]) cube([slider[0], slider[1], body]);
            translate([0, 0, body - eps]) {
                translate([-0.6, -2.0, 0]) cube([1.2, 4.0, 3.6]);
                translate([-2.0, -0.6, 0]) cube([4.0, 1.2, 3.6]);
            }
        }
        translate([0, -5, 1.5]) rotate([-90, 0, 0]) cylinder(d = 1.4, h = 10, $fn = 16);
    }
}
N_STAB = len([for (k = KEYS) if (stab_d(max(k[2], k[3])) > 0) 1]) * 2;

module foot() {
    // rear foot: peg into the cover, rounded pad
    cylinder(d = 5.0, h = cover_t + 0.01);
    translate([0, 0, -foot_h]) hull() {
        translate([0, 0, foot_h - 1]) cylinder(d = 16, h = 1);
        cylinder(d = 12, h = 1);
    }
}

// ---------------------------------------------------------------------
//  Output
// ---------------------------------------------------------------------
module L() { left_region2d(); }
module C() { cover_left2d(); }

cream = [1.00, 0.95, 0.88];
pink  = [0.97, 0.76, 0.80];

echo(str("Layout ", layout, ": ", len(KEYS), " keys on ", max([for (p = PACK) p[0]]), " keycap sheet(s), ", N_STAB, " stabiliser sliders, case ",
         X1 - X0, " x ", Y1 - Y0, " mm"));

if (part == "preview") {
    color(cream) render() top_case();
    color(pink) cover();
    if (lights) color([1.0, 0.9, 0.68]) translate([0, 0, cover_t]) ring();
    // switches (bought), so the plate holes don't show through
    for (k = KEYS) color([0.35, 0.33, 0.33])
        translate([k[0] - 7, k[1] - 7, z_pt - eps]) cube([14, 14, 6.6]);
    for (k = KEYS) color(len(k[4]) > 1 && k[4] != " " ? pink : [0.99, 0.97, 0.94])
        translate([k[0], k[1], z_pt + 6.6]) keycap(k);
} else if (part == "top_left") {
    translate([0, 0, z_pt]) rotate([180, 0, 0]) intersection() { top_case(); translate([0, 0, -50]) linear_extrude(200) L(); }
} else if (part == "top_right") {
    translate([0, 0, z_pt]) rotate([180, 0, 0]) difference() { top_case(); translate([0, 0, -50]) linear_extrude(200) L(); }
} else if (part == "cover_left") {
    intersection() { cover(); translate([0, 0, -50]) linear_extrude(200) C(); }
} else if (part == "cover_right") {
    difference() { cover(); translate([0, 0, -50]) linear_extrude(200) C(); }
} else if (part == "ring_left") {
    intersection() { ring(); translate([0, 0, -50]) linear_extrude(200) L(); }
} else if (part == "ring_right") {
    difference() { ring(); translate([0, 0, -50]) linear_extrude(200) L(); }
} else if (part == "caps_1") {
    caps_sheet(1);
} else if (part == "caps_2") {
    caps_sheet(2);
} else if (part == "sliders") {
    for (i = [0 : N_STAB - 1]) translate([i * 9, 0, slider[0] / 2]) rotate([0, 90, 0]) stab_slider();
} else if (part == "feet") {
    for (i = [0 : 1]) translate([i * 22, 0, foot_h]) foot();
} else if (part == "keys") {
    for (i = [0 : 2]) translate([i * 28, 0, 0]) linear_extrude(1.4) bowtie2d(0);
}
