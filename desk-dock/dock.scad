// =====================================================================
//  CLOUD DOCK  -  vertical drop-in dock for MacBook Pro 14" (M5, 2025)
//  with a built-in Benfei 5-in-1 USB-C hub
// ---------------------------------------------------------------------
//  The laptop stands on its LEFT edge, lid (Apple logo) facing you.
//  Gravity seats it on a USB-C plug that pokes up from the cradle floor.
//  The hub lies in a lidded slot along the back of the cloud, with its
//  USB ports facing out the back and its HDMI plug in a pocket at the end.
//
//  Every part is 3D printable. No screws, glue, magnets or supports.
//  Sized for a Bambu Lab P1S (256 x 256 mm bed).
//
//  ALL NUMBERS YOU MAY NEED TO CHANGE ARE IN THE "MEASURE" SECTIONS
//  BELOW. See MEASUREMENTS.md for how to get each one.
//
//  Pick what to export with -D 'part="..."':
//    assembly  preview (laptop and hub ghosts)
//    coupon    SHORT TEST PRINT of the plug end: print this FIRST
//    body      cloud base + cradle (one piece)
//    lid       covers the hub slot (cute heart vents)
//    carrier   holds the USB-C plug in the cradle floor
//    wedge     clamps the cable inside the carrier
//    plate     bottom cover under the cable cave, holds the carrier up
//    section   cut-away through the plug, for checking
// =====================================================================

/* [Which part] */
part = "assembly"; // [assembly, coupon, body, lid, carrier, wedge, plate, section]

// =====================================================================
//  MEASURE: MacBook Pro 14" (M5)
// =====================================================================
/* [MacBook Pro 14" (M5)] */
// A. front-to-back depth of the laptop (Apple spec 221.2)
mbp_depth = 221.2;
// B. closed thickness including the rubber feet (Apple spec 15.5)
mbp_thick = 15.5;
// C. corner radius seen from above
mbp_corner_r = 9.5;
// D. centre of the USB-C port you dock into, measured from the HINGE edge
port_from_rear = 39.0;
// E. centre of that port, measured up from the table (laptop flat on its feet)
port_from_bottom = 5.5;

// =====================================================================
//  MEASURE: Benfei hub (estimated from a photo; the ports are
//  HDMI on one end, 3x USB-A + USB-C power along one long side,
//  cable out of the other end)
// =====================================================================
/* [Benfei hub body] */
// F. hub length, end to end (cable end to HDMI end)
hub_l = 105;
// G. hub width (the face with the USB ports is the long side)
hub_w = 30;
// H. hub thickness
hub_h = 10.5;
// I. room for the HDMI plug + its cable bend beyond the hub's end
hdmi_room = 45;
// J. tallest HDMI plug you will use (a slim or 90° plug is best)
hdmi_plug_h = 11;

/* [Hub USB-C plug] */
// K. overmold width (the wide way, parallel to the metal tip)
om_w = 12.0;
// L. overmold thickness (the thin way)
om_t = 6.4;
// M. straight rectangular length of the overmold (not the metal tip, not the boot)
om_len = 16.0;
// N. boot / cable width just below the overmold
boot_w = 8.0;
// O. boot / cable thickness
boot_t = 5.0;
// P. cable diameter
cable_d = 4.5;

// =====================================================================
//  FINE TUNING after the test print (reprint only the 10-min carrier)
// =====================================================================
/* [Fine tuning] */
// shift the plug along the cradle (+ = toward the laptop's front edge)
adj_x = 0.0;   // [-1:0.1:1]
// shift the plug across the cradle (+ = toward the laptop's underside)
adj_y = 0.0;   // [-1:0.1:1]
// how far the overmold face sits below the cradle floor
om_sink = 0.15; // [0:0.05:1]
// overmold fit in the carrier (smaller = tighter)
om_fit = 0.15; // [0:0.05:0.5]

/* [Clearances] */
// total side-to-side play of the laptop in the slot
slot_clr = 0.8;
// total end-to-end play of the laptop in the slot
len_clr = 1.0;
// play between printed parts that slide together
fit = 0.25;

/* [Look] */
// cradle wall height above the floor
wall_h = 42;
// cradle wall thickness
wall_t = 6;
// lead-in flare at the top of the slot
flare = 3;
// base height
base_h = 40;
// name embossed on the front of the cloud ("" for none)
name_text = "";
name_font = "Liberation Sans:style=Bold";
// heart on the front of the cradle
heart = true;
// show the laptop ghost in the preview
show_laptop = true;
// heart vents in the hub lid
lid_hearts = true;

/* [Hidden] */
$fn = 64;
eps = 0.01;
skin = 4;            // cradle floor thickness above the cable cave
plate_t = 2.4;       // bottom cover thickness
lid_t = 2.4;         // hub lid thickness
ledge = 1.5;         // ledge the lid rests on
back_y = 52;         // flat back face of the cloud
base_r = 5;          // top edge rounding of the cloud
cable_room = 22;     // space at the hub's cable end for the cable to turn down

// =====================================================================
//  Derived geometry  (X along the cradle, -X = laptop hinge end;
//  Y across, -Y = front of the desk; Z up)
// =====================================================================
slot_w = mbp_thick + slot_clr;
slot_L = mbp_depth + len_clr;
slot_rc = mbp_corner_r + len_clr / 2;
floor_z = base_h;
top_z = base_h + wall_h;

port_x = -slot_L / 2 + len_clr / 2 + port_from_rear;
port_y = slot_w / 2 - slot_clr / 2 - port_from_bottom;

// carrier
c_wall = 1.6 + 1.0;                    // +1 mm so adj_x / adj_y have room
cw = om_w + 2 * om_fit + 2 * c_wall;
cd = om_t + 2 * om_fit + 2 * c_wall;
c_flange = 2;
c_ledge = 1.2;
clamp_h = 6;
c_top = -om_sink;
c_bot = -(om_len + om_sink + c_ledge + clamp_h);

// hub slot (open-top trench along the back, closed by the lid)
tr_x0 = -85;                           // left end (cable end)
hub_x0 = tr_x0 + cable_room;
hub_x1 = hub_x0 + hub_l;
gar_x1 = hub_x1 + 0.4 + hdmi_room;     // right end of the HDMI pocket
tr_y0 = back_y - 0.4 - hub_w - 0.4;
lid_z = base_h - lid_t;                // underside of the lid
tr_floor = lid_z - hub_h - 0.8;
hub_cz = tr_floor + 0.4 + hub_h / 2;   // hub centre height
gar_floor = min(tr_floor, hub_cz - hdmi_plug_h / 2 - 1);

// cable hole from the slot down into the cave
hole = [tr_x0 + 2.5, tr_y0 + (hub_w - om_t) / 2 - 3, om_w + 3.5, om_t + 4];

// cable cave under the cradle (A) and riser up to the hole (B).
// Both have 45° peaked roofs, so they print without supports.
A = [-slot_L / 2 + 10, -55, -12, 20, 13];   // x0 x1 y0 y1 wall_h
B = [tr_x0, tr_x0 + 20, 18, hole[1] + hole[3] + 2, 9];

function roof_peak(c) = c[4] + (c[3] - c[2]) / 2;

assert(gar_x1 < 95, "Hub + HDMI pocket too long for the cloud: shorten hdmi_room");
assert(roof_peak(B) < tr_floor - 2, "Cable riser hits the hub slot: raise base_h");
assert(roof_peak(A) < floor_z - skin, "Cable cave hits the cradle floor: raise base_h");
assert(floor_z + c_bot > plate_t + 6, "USB-C plug too long for base_h: raise base_h");
assert(gar_floor > 4, "HDMI plug too tall: raise base_h");

// =====================================================================
//  Helpers
// =====================================================================
module round_top_extrude(h, r, steps = 10) {
    linear_extrude(h - r + eps) children();
    for (i = [0 : steps - 1]) {
        z = h - r + r * i / steps;
        dz = r * (i + 1) / steps;
        inset = r - sqrt(max(r * r - dz * dz, 0));
        translate([0, 0, z])
            linear_extrude(r / steps + eps) offset(r = -inset) children();
    }
}

// prism with a 45° peaked roof running along X
module peaked(c, z0 = -1) {
    x0 = c[0]; x1 = c[1]; y0 = c[2]; y1 = c[3]; wh = c[4];
    w = y1 - y0;
    hull() {
        translate([x0, y0, z0]) cube([x1 - x0, w, wh - z0]);
        translate([x0, y0 + w / 2 - eps, wh + w / 2 - eps]) cube([x1 - x0, 2 * eps, eps]);
    }
}

module heart2d(s = 10) {
    rotate(45) {
        square(s, center = true);
        translate([0, s / 2]) circle(d = s);
        translate([s / 2, 0]) circle(d = s);
    }
}

module cloud2d() {
    intersection() {
        offset(r = -6) offset(r = 6) union() {
            translate([-97, -32]) square([194, back_y + 32]);
            for (x = [-97, -48.5, 0, 48.5, 97]) translate([x, -32]) circle(r = 26);
            for (s = [-1, 1]) {
                translate([s * 97, 0]) circle(r = 26);
                translate([s * 97, 26]) circle(r = 26);
            }
        }
        translate([-200, -200]) square([400, 200 + back_y]);
    }
}

module cloud_solid() { round_top_extrude(base_h, base_r) cloud2d(); }

// =====================================================================
//  Cradle
// =====================================================================
cr_x = slot_L / 2 + wall_t;
cr_y = slot_w / 2 + wall_t;
cr_r = 8;
cr_rt = 3.5;   // top edge rounding (must stay < cr_r / 2)

module cradle_outer() {
    hull() for (sx = [-1, 1], sy = [-1, 1])
        translate([sx * (cr_x - cr_r), sy * (cr_y - cr_r), 0]) {
            translate([0, 0, floor_z - 2]) cylinder(r = cr_r, h = wall_h + 2 - cr_rt);
            translate([0, 0, top_z - cr_rt])
                rotate_extrude() translate([cr_r - cr_rt, 0]) circle(r = cr_rt);
        }
}

module laptop_pocket() {
    hull() {
        for (sx = [-1, 1])
            translate([sx * (slot_L / 2 - slot_rc), slot_w / 2 + eps, floor_z + slot_rc])
                rotate([90, 0, 0]) cylinder(r = slot_rc, h = slot_w + 2 * eps);
        translate([-slot_L / 2, -slot_w / 2, floor_z + slot_rc]) cube([slot_L, slot_w, wall_h]);
    }
    hull() {
        translate([-slot_L / 2, -slot_w / 2, top_z - 2 * flare]) cube([slot_L, slot_w, eps]);
        translate([-slot_L / 2 - flare, -slot_w / 2 - flare, top_z])
            cube([slot_L + 2 * flare, slot_w + 2 * flare, 10]);
    }
}

// =====================================================================
//  Hub slot
// =====================================================================
module lid2d(grow = 0) {
    // the lid outline: the slot plus a ledge on the front and both ends
    translate([tr_x0 - ledge - grow, tr_y0 - ledge - grow])
        square([gar_x1 - tr_x0 + 2 * ledge + 2 * grow, back_y + 5 - tr_y0 + ledge + grow]);
}

module hub_slot() {
    // lid recess
    translate([0, 0, lid_z]) linear_extrude(base_h) lid2d(fit);
    // cable room (closed at the back) and hub part (open to the back for the ports)
    translate([tr_x0, tr_y0, tr_floor]) cube([hub_x0 - tr_x0, back_y - 2.5 - tr_y0, base_h]);
    translate([hub_x0 - 3.4, tr_y0, tr_floor]) cube([hub_x1 + 3.8 - hub_x0, back_y + 5 - tr_y0, base_h]);
    // HDMI pocket, deeper
    translate([hub_x1 + 0.4 - eps, tr_y0, gar_floor]) cube([gar_x1 - hub_x1 - 0.4, back_y + 5 - tr_y0, base_h]);
    // hole for the cable down into the cave
    translate([hole[0], hole[1], 0]) cube([hole[2], hole[3], tr_floor + 1]);
    // grooves for the lid's snap hooks (flat top = the catch)
    for (s = lid_snap_sites()) lid_groove(s);
}

// corner posts that keep the hub in place (stay clear of the HDMI plug)
module hub_posts() {
    for (x = [hub_x0 - 3.4, hub_x1 + 0.4], y = [tr_y0, back_y - 3]) {
        fz = (x > hub_x1) ? gar_floor : tr_floor;
        translate([x, y, fz - eps]) cube([3, 3, lid_z - fz - 0.2]);
    }
}

lsnap_w = 10;
lsnap_len = 10;

function lid_snap_sites() = [
    [tr_x0, (tr_y0 + back_y) / 2, -1],
    [gar_x1, (tr_y0 + back_y) / 2, 1],
];

module lid_groove(s) {
    translate([s[0], s[1] - lsnap_w / 2 - 1, lid_z - lsnap_len + 0.3])
        translate([s[2] > 0 ? -eps : -1.0 + eps, 0, 0]) cube([1.0, lsnap_w + 2, 2.0]);
}

// =====================================================================
//  BODY
// =====================================================================
module body() {
    difference() {
        union() {
            cloud_solid();
            cradle_outer();
            if (name_text != "")
                translate([0, -46, base_h - 0.2]) linear_extrude(1.2)
                    text(name_text, size = 9, font = name_font, halign = "center", valign = "center");
        }
        laptop_pocket();
        difference() { hub_slot(); hub_posts(); }

        // cable cave + riser
        peaked(A);
        peaked(B);

        // carrier socket (shaft runs down into the cave)
        translate([port_x, port_y, floor_z]) carrier_socket();

        // grooves for the bottom plate's snap hooks
        for (s = plate_snap_sites()) plate_groove(s);

        if (heart)
            translate([0, -cr_y + 1, floor_z + wall_h * 0.48])
                rotate([90, 0, 0]) linear_extrude(2) heart2d(9);
    }
}

module carrier_socket() {
    translate([-(cw + 2 * fit) / 2, -(cd + 2 * fit) / 2, -skin - eps])
        cube([cw + 2 * fit, cd + 2 * fit, skin + 1]);
    translate([-(cw + 2 * c_flange + 2 * fit) / 2, -(cd + 2 * c_flange + 2 * fit) / 2, -floor_z - 1])
        cube([cw + 2 * c_flange + 2 * fit, cd + 2 * c_flange + 2 * fit, floor_z + 1 - skin]);
}

// =====================================================================
//  LID
// =====================================================================
module lid() {
    difference() {
        intersection() {
            translate([0, 0, lid_z]) linear_extrude(lid_t) lid2d(0);
            cloud_solid();
        }
        if (lid_hearts)
            for (i = [0 : 4])
                translate([hub_x0 + 14 + i * (hub_l - 28) / 4, (tr_y0 + back_y) / 2, lid_z - 1])
                    linear_extrude(lid_t + 2) heart2d(6);
        // finger notch at the back to lift it off
        translate([(tr_x0 + gar_x1) / 2, back_y + 1, base_h]) rotate([0, 90, 0])
            cylinder(r = 3, h = 20, center = true);
    }
    for (s = lid_snap_sites()) {
        // arm hangs just inside the end wall, hook points outward
        dir = s[2];
        ax = s[0] - dir * (fit + 1.4);
        translate([min(ax, ax + dir * 1.4), s[1] - lsnap_w / 2, lid_z - lsnap_len])
            cube([1.4, lsnap_w, lsnap_len + eps]);
        // hook: flat top (catches the groove), ramp underneath
        translate([s[0] - dir * fit, s[1] - lsnap_w / 2, lid_z - lsnap_len + 0.4])
            hull() {
                translate([dir > 0 ? -eps : -0.8, 0, 1.2]) cube([0.8 + eps, lsnap_w, 0.4]);
                translate([-eps, 0, 0]) cube([2 * eps, lsnap_w, eps]);
            }
    }
}

// =====================================================================
//  CARRIER  (origin = shell centre at cradle-floor level)
// =====================================================================
module carrier() {
    pw = om_w + 2 * om_fit;
    pd = om_t + 2 * om_fit;
    bw = boot_w + 0.6;
    bd = boot_t + 0.6;
    difference() {
        union() {
            translate([-cw / 2, -cd / 2, -skin]) cube([cw, cd, skin + c_top]);
            hull() {
                translate([-cw / 2 - c_flange, -cd / 2 - c_flange, -skin - 1.5])
                    cube([cw + 2 * c_flange, cd + 2 * c_flange, 1.5]);
                translate([-cw / 2, -cd / 2, -skin - 1.5 - c_flange]) cube([cw, cd, eps]);
            }
            translate([-cw / 2, -cd / 2, c_bot]) cube([cw, cd, -c_bot - skin - 1.5 - c_flange + 2 * eps]);
        }
        translate([adj_x, adj_y, 0]) {
            // overmold pocket, open top, with a lead-in
            translate([-pw / 2, -pd / 2, -om_len - om_sink]) cube([pw, pd, om_len + 5]);
            hull() {
                translate([-pw / 2, -pd / 2, c_top - 0.6]) cube([pw, pd, eps]);
                translate([-pw / 2 - 0.5, -pd / 2 - 0.5, c_top]) cube([pw + 1, pd + 1, 1]);
            }
            // boot / cable channel, open to the back (+Y) so the cable slips in sideways
            translate([-bw / 2, -bd / 2, c_bot - 1]) cube([bw, cd, -c_bot - om_len - om_sink + 1 + eps]);
        }
    }
}

module wedge() {
    bw = boot_w + 0.6;
    gap = cable_d * 0.8;
    depth = cd / 2 + (boot_t + 0.6) / 2 - gap;
    w = bw - 0.3;
    difference() {
        union() {
            cube([w, depth, clamp_h - 0.3]);
            translate([-1.5, depth - eps, 0]) cube([w + 3, 2, clamp_h - 0.3]);
        }
        for (z = [1 : 1.5 : clamp_h - 1.5])
            translate([-1, 0, z]) rotate([45, 0, 0]) cube([w + 2, 0.7, 0.7]);
    }
}

// =====================================================================
//  BOTTOM PLATE
// =====================================================================
psnap_w = 10;
psnap_z = plate_t + 10;

function plate_snap_sites() = [
    [A[0] + 12, A[2], [0, -1]],
    [A[1] - 10, A[2], [0, -1]],
    [A[0], (A[2] + A[3]) / 2, [-1, 0]],
    [A[1], (A[2] + A[3]) / 2, [1, 0]],
];

module plate_groove(s) {
    d = s[2];
    translate([s[0], s[1], 0]) rotate(atan2(d[1], d[0]))
        translate([0, -psnap_w / 2 - 1, 0]) hull() {
            translate([-eps, 0, psnap_z - 1.6]) cube([1.0, psnap_w + 2, 1.6]);
            translate([-eps, 0, psnap_z + 0.9]) cube([eps, psnap_w + 2, eps]);
        }
}

module plate_arm(s) {
    d = s[2];
    translate([s[0], s[1], 0]) rotate(atan2(d[1], d[0])) {
        translate([-fit - 1.4, -psnap_w / 2, plate_t - eps]) cube([1.4, psnap_w, psnap_z - plate_t + 1.0]);
        translate([-fit - eps, -psnap_w / 2, psnap_z - 1.5]) hull() {
            cube([0.8, psnap_w, 0.4]);
            translate([0, 0, 1.5]) cube([eps, psnap_w, eps]);
        }
    }
}

module plate2d() {
    offset(delta = -fit) union() {
        translate([A[0], A[2]]) square([A[1] - A[0], A[3] - A[2]]);
        translate([B[0], B[2]]) square([B[1] - B[0], B[3] - B[2]]);
    }
}

module plate() {
    linear_extrude(plate_t) plate2d();
    for (s = plate_snap_sites()) plate_arm(s);
    // fork under the carrier (cable passes between the prongs)
    fork_h = floor_z + c_bot - 0.2;
    prong = (cw - (boot_w + 0.6)) / 2 - 0.4;
    translate([port_x, port_y, 0])
        for (sx = [-1, 1])
            translate([sx * (cw / 2 - prong / 2) - prong / 2, -cd / 2, plate_t - eps])
                cube([prong, cd, fork_h - plate_t + eps]);
}

// =====================================================================
//  TEST COUPON: only the plug end of the cradle
// =====================================================================
module coupon() {
    intersection() {
        body();
        translate([-cr_x - 1, -cr_y - 6, floor_z + c_bot])
            cube([port_x + cr_x + 30, 2 * cr_y + 12, 200]);
    }
}

// =====================================================================
//  Ghosts for the preview
// =====================================================================
module ghost_laptop() {
    color([0.75, 0.76, 0.78, 0.5])
        translate([0, 0, floor_z + 0.02])
            hull() for (sx = [-1, 1], sz = [0, 1])
                translate([sx * (mbp_depth / 2 - mbp_corner_r), mbp_thick / 2,
                           mbp_corner_r + sz * (312.6 - 2 * mbp_corner_r)])
                    rotate([90, 0, 0]) cylinder(r = mbp_corner_r, h = mbp_thick);
}

module ghost_hub() {
    translate([hub_x0, back_y - 0.4 - hub_w, tr_floor + 0.4]) {
        color([0.62, 0.63, 0.68]) cube([hub_l, hub_w, hub_h]);
        // ports on the back face
        color([0.1, 0.1, 0.1]) {
            for (i = [0 : 2]) translate([hub_l - 32 - i * 21, hub_w - 0.5, hub_h / 2 - 2.5]) cube([12.5, 1, 5]);
            translate([16, hub_w - 0.5, hub_h / 2 - 1.3]) cube([8.5, 1, 2.6]);
            translate([hub_l - 0.5, hub_w / 2 - 7.5, hub_h / 2 - 2.8]) cube([1, 15, 5.6]);
        }
        // cable
        color([0.15, 0.15, 0.15]) translate([-cable_room + 6, hub_w / 2, hub_h / 2])
            rotate([0, 90, 0]) cylinder(d = cable_d, h = cable_room - 6);
    }
}

module ghost_plug() {
    color([0.2, 0.2, 0.22])
        translate([port_x + adj_x, port_y + adj_y, floor_z - om_sink]) {
            translate([-om_w / 2, -om_t / 2, -om_len]) cube([om_w, om_t, om_len]);
            color("silver") translate([-4.15, -1.2, 0]) cube([8.3, 2.4, 6.65]);
        }
}

// =====================================================================
//  Output
// =====================================================================
pink  = [0.97, 0.76, 0.80];
cream = [1.00, 0.95, 0.88];

if (part == "assembly") {
    color(cream) render() body();
    color(pink) render() lid();
    color(pink) translate([port_x, port_y, floor_z]) carrier();
    color(pink) plate();
    ghost_hub();
    ghost_plug();
    if (show_laptop) ghost_laptop();
} else if (part == "body") {
    body();
} else if (part == "coupon") {
    coupon();
} else if (part == "lid") {
    // printed upside down: top face on the bed, snap arms pointing up
    translate([0, 0, base_h]) rotate([180, 0, 0]) lid();
} else if (part == "carrier") {
    translate([0, 0, -c_bot]) carrier();
} else if (part == "wedge") {
    rotate([0, -90, 0]) wedge();
} else if (part == "plate") {
    plate();
} else if (part == "section") {
    intersection() {
        union() {
            color(cream) body();
            color(pink) translate([port_x, port_y, floor_z]) carrier();
            color(pink) plate();
            ghost_plug();
        }
        translate([port_x - 200, port_y, -1]) cube([400, 200, 200]);
    }
}
