// =====================================================================
//  CLOUD DOCK  —  vertical drop-in dock for MacBook Pro 14" (M5, 2025)
//  with a built-in Benfei 5-in-1 USB-C hub
// ---------------------------------------------------------------------
//  The laptop stands on its LEFT edge, lid (Apple logo) facing you.
//  Gravity seats it on a USB-C plug that pokes up from the cradle floor.
//  The hub hides inside the cloud base; its ports face out the back.
//
//  Every part is 3D printable. No screws, glue or magnets.
//
//  Pick what to export with -D 'part="..."' (see bottom of file):
//    assembly  preview only (laptop + hub ghosts)
//    coupon    SHORT TEST PRINT of the port end: print this FIRST
//    body      cloud base + cradle (one piece, no supports)
//    carrier   holds the USB-C plug, sits in the cradle floor
//    wedge     clamps the cable inside the carrier
//    plate     bottom cover: holds the hub, supports the carrier
// =====================================================================

/* [Which part] */
part = "assembly";

// ---------------------------------------------------------------------
//  MEASURE THESE.  Values marked (MEASURE) are best estimates and
//  MUST be checked with calipers before printing the full body.
//  The test coupon exists so a wrong guess costs 1 h, not 12 h.
// ---------------------------------------------------------------------

/* [MacBook Pro 14" (M5)] */
// front-to-back depth of the laptop (Apple spec 221.2)
mbp_depth = 221.2;
// closed thickness, INCLUDING the rubber feet (Apple spec 15.5) (MEASURE)
mbp_thick = 15.5;
// corner radius seen from above (MEASURE, a radius gauge or coin helps)
mbp_corner_r = 9.5;
// centre of the USB-C port you will dock into, from the HINGE edge (MEASURE)
port_from_rear = 39.0;
// centre of that port, up from the table with the laptop lying flat on its feet (MEASURE)
port_from_bottom = 5.5;

/* [Benfei hub (MEASURE ALL)] */
// hub body length (long side, the side with the ports faces out the back)
hub_l = 110;
// hub body width (front-to-back once installed)
hub_w = 30;
// hub body height
hub_h = 13;
// hub position left/right (0 = centred under the laptop)
hub_x = 10;
// end lips that stop the hub sliding out the back (keep ports clear!)
hub_lip = 4;

/* [Hub's USB-C plug (MEASURE ALL)] */
// overmold width (the wide way, parallel to the 8.3 mm metal shell)
om_w = 12.0;
// overmold thickness (the thin way)
om_t = 6.4;
// straight, rectangular length of the overmold (not the boot, not the metal)
om_len = 16.0;
// strain-relief boot / cable width just under the overmold
boot_w = 8.0;
// boot / cable thickness
boot_t = 5.0;
// woven cable diameter
cable_d = 4.5;

/* [Fine tuning (reprint only the carrier)] */
// shift the plug along the cradle (+ = toward the front edge of the laptop)
adj_x = 0.0;   // [-1:0.1:1]
// shift the plug across the cradle (+ = toward the laptop's bottom case)
adj_y = 0.0;   // [-1:0.1:1]
// how far below the cradle floor the overmold face sits
om_sink = 0.15;
// overmold fit in the carrier (smaller = tighter)
om_fit = 0.15;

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
// optional name embossed on the front of the cloud ("" for none)
name_text = "";
name_font = "Liberation Sans:style=Bold";
// heart on the front of the cradle
heart = true;

/* [Hidden] */
$fn = 64;
eps = 0.01;
skin = 4;            // cradle floor thickness over the cavities
plate_t = 2.4;       // bottom cover thickness
back_y = 52;         // flat back face of the cloud
base_r = 5;          // top-edge rounding of the cloud

// ---------------------------------------------------------------------
//  Derived geometry
// ---------------------------------------------------------------------
slot_w = mbp_thick + slot_clr;          // across  (Y)
slot_L = mbp_depth + len_clr;           // along   (X)
slot_rc = mbp_corner_r + len_clr / 2;   // pocket corner radius
floor_z = base_h;
top_z = base_h + wall_h;

// Y: front wall (lid side) at -slot_w/2, back wall (bottom-case side) at +slot_w/2
// X: hinge end at -slot_L/2
port_x = -slot_L / 2 + len_clr / 2 + port_from_rear;
port_y = slot_w / 2 - slot_clr / 2 - port_from_bottom;

// carrier (plug holder)
c_wall = 1.6 + 1.0;                      // +1 mm so adj_x / adj_y have room
cw = om_w + 2 * om_fit + 2 * c_wall;     // along X
cd = om_t + 2 * om_fit + 2 * c_wall;     // along Y
c_flange = 2;
ledge = 1.2;
clamp_h = 6;
c_top = -om_sink;                        // carrier top, relative to floor
c_bot = -(om_len + om_sink + ledge + clamp_h);

// cavities under the cradle (all with 45° peaked roofs: no supports)
bay_y1 = back_y - 2;                     // port face of the hub
bay_y0 = bay_y1 - hub_w - 0.8;
bay_x0 = hub_x - hub_l / 2 - 0.4;
bay_x1 = hub_x + hub_l / 2 + 0.4;
bay_wall_h = plate_t + hub_h + 0.8;

cav_x0 = -slot_L / 2 + 10;
cav_x1 = bay_x0 + 25;
cav_y0 = -12;
cav_y1 = bay_y0 + 2;
cav_wall_h = 14;

assert(bay_wall_h + (bay_y1 - bay_y0) / 2 < floor_z - skin,
       "Hub is too tall/wide for base_h: raise base_h");
assert(cav_wall_h + (cav_y1 - cav_y0) / 2 < floor_z - skin,
       "Cable cavern roof hits the floor: raise base_h");
assert(floor_z + c_bot > plate_t + 6, "Carrier too long for base_h");

// ---------------------------------------------------------------------
//  Small helpers
// ---------------------------------------------------------------------

// linear_extrude with a rounded top edge (stacked offsets, no overhangs)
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

// prism with a 45° peaked roof running along X. Prints without support.
module peaked(x0, x1, y0, y1, wall_h, z0 = -1) {
    w = y1 - y0;
    hull() {
        translate([x0, y0, z0]) cube([x1 - x0, w, wall_h - z0]);
        translate([x0, y0 + w / 2 - eps, wall_h + w / 2 - eps])
            cube([x1 - x0, 2 * eps, eps]);
    }
}

module heart2d(s = 10) {
    rotate(45) {
        square(s, center = true);
        translate([0, s / 2]) circle(d = s);
        translate([s / 2, 0]) circle(d = s);
    }
}

// ---------------------------------------------------------------------
//  Cloud base outline
// ---------------------------------------------------------------------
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

// ---------------------------------------------------------------------
//  Cradle
// ---------------------------------------------------------------------
cr_x = slot_L / 2 + wall_t;
cr_y = slot_w / 2 + wall_t;
cr_r = 8;
cr_rt = 3.5; // top edge rounding (must stay < cr_r / 2)

module cradle_outer() {
    hull() for (sx = [-1, 1], sy = [-1, 1])
        translate([sx * (cr_x - cr_r), sy * (cr_y - cr_r), 0]) {
            translate([0, 0, floor_z - 2]) cylinder(r = cr_r, h = wall_h + 2 - cr_rt);
            translate([0, 0, top_z - cr_rt])
                rotate_extrude() translate([cr_r - cr_rt, 0]) circle(r = cr_rt);
        }
}

// the space the laptop occupies, plus lead-in flare
module laptop_pocket() {
    // body of the slot with the laptop's corner radius at the bottom
    hull() {
        for (sx = [-1, 1])
            translate([sx * (slot_L / 2 - slot_rc), slot_w / 2 + eps, floor_z + slot_rc])
                rotate([90, 0, 0]) cylinder(r = slot_rc, h = slot_w + 2 * eps);
        translate([-slot_L / 2, -slot_w / 2, floor_z + slot_rc])
            cube([slot_L, slot_w, wall_h]);
    }
    // flare
    hull() {
        translate([-slot_L / 2, -slot_w / 2, top_z - 2 * flare])
            cube([slot_L, slot_w, eps]);
        translate([-slot_L / 2 - flare, -slot_w / 2 - flare, top_z])
            cube([slot_L + 2 * flare, slot_w + 2 * flare, 10]);
    }
}

// ---------------------------------------------------------------------
//  BODY
// ---------------------------------------------------------------------
module body() {
    difference() {
        union() {
            round_top_extrude(base_h, base_r) cloud2d();
            cradle_outer();
            if (name_text != "")
                translate([0, -46, base_h - 0.2])
                    linear_extrude(1.2)
                        text(name_text, size = 9, font = name_font,
                             halign = "center", valign = "center");
        }
        laptop_pocket();

        // hub bay, open to the back so the ports are reachable
        peaked(bay_x0, bay_x1, bay_y0, bay_y1, bay_wall_h);
        translate([bay_x0 + hub_lip, bay_y1 - eps, -1])
            cube([bay_x1 - bay_x0 - 2 * hub_lip, 20, bay_wall_h + 1]);
        // the roof keeps its 45° slope out through the back face
        intersection() {
            peaked(bay_x0 + hub_lip, bay_x1 - hub_lip, bay_y0, bay_y1 + 2 * (back_y - bay_y1) + 20, bay_wall_h);
            translate([bay_x0, bay_y1, -1]) cube([bay_x1 - bay_x0, 50, base_h]);
        }

        // cable cavern
        peaked(cav_x0, cav_x1, cav_y0, cav_y1, cav_wall_h);

        // carrier socket
        translate([port_x, port_y, floor_z]) carrier_socket();

        // snap grooves for the bottom plate
        for (s = snap_sites()) snap_groove(s);


        // heart on the front wall
        if (heart)
            translate([0, -cr_y + 1, floor_z + wall_h * 0.48])
                rotate([90, 0, 0]) linear_extrude(2) heart2d(9);
    }
}

module carrier_socket() {
    // narrow part through the floor
    translate([-(cw + 2 * fit) / 2, -(cd + 2 * fit) / 2, -skin - eps])
        cube([cw + 2 * fit, cd + 2 * fit, skin + 1]);
    // wide part for the flange and body, opens into the cavern
    translate([-(cw + 2 * c_flange + 2 * fit) / 2, -(cd + 2 * c_flange + 2 * fit) / 2, c_bot - 1])
        cube([cw + 2 * c_flange + 2 * fit, cd + 2 * c_flange + 2 * fit, -c_bot + 1 - skin]);
}

// ---------------------------------------------------------------------
//  CARRIER  (local frame: origin = shell centre at cradle-floor level)
// ---------------------------------------------------------------------
module carrier() {
    pw = om_w + 2 * om_fit;
    pd = om_t + 2 * om_fit;
    bw = boot_w + 0.6;
    bd = boot_t + 0.6;
    difference() {
        union() {
            // part that sits in the floor
            translate([-cw / 2, -cd / 2, -skin]) cube([cw, cd, skin + c_top]);
            // flange (stops against the underside of the floor)
            hull() {
                translate([-cw / 2 - c_flange, -cd / 2 - c_flange, -skin - 1.5])
                    cube([cw + 2 * c_flange, cd + 2 * c_flange, 1.5]);
                translate([-cw / 2, -cd / 2, -skin - 1.5 - c_flange])
                    cube([cw, cd, eps]);
            }
            // body
            translate([-cw / 2, -cd / 2, c_bot]) cube([cw, cd, -c_bot - skin - 1.5 - c_flange + 2 * eps]);
        }
        // overmold pocket (open top) with a small lead-in
        translate([adj_x, adj_y, 0]) {
            translate([-pw / 2, -pd / 2, -om_len - om_sink]) cube([pw, pd, om_len + 5]);
            hull() {
                translate([-pw / 2, -pd / 2, c_top - 0.6]) cube([pw, pd, eps]);
                translate([-pw / 2 - 0.5, -pd / 2 - 0.5, c_top]) cube([pw + 1, pd + 1, 1]);
            }
            // boot / cable channel, open to +Y so the cable slips in from the side
            translate([-bw / 2, -bd / 2, c_bot - 1]) cube([bw, cd, -c_bot - om_len - om_sink + 1 + eps]);
        }
    }
}

// wedge pushed into the carrier's side slot to grip the cable
module wedge() {
    bw = boot_w + 0.6;
    gap = cable_d * 0.8;                   // squeezes the cable ~20 %
    depth = cd / 2 + (boot_t + 0.6) / 2 - gap;
    w = bw - 0.3;
    difference() {
        union() {
            cube([w, depth, clamp_h - 0.3]);
            // pull tab
            translate([-1.5, depth - eps, 0]) cube([w + 3, 2, clamp_h - 0.3]);
        }
        // grip teeth on the face that touches the cable
        for (z = [1 : 1.5 : clamp_h - 1.5])
            translate([-1, 0, z]) rotate([45, 0, 0]) cube([w + 2, 0.7, 0.7]);
    }
}

// ---------------------------------------------------------------------
//  BOTTOM PLATE
// ---------------------------------------------------------------------
function snap_sites() = [
    // [x, y, direction the hook faces]
    [cav_x0 + 15, cav_y0, [0, -1]],
    [cav_x1 - 35, cav_y0, [0, -1]],
    [bay_x1, (bay_y0 + bay_y1) / 2, [1, 0]],
    [bay_x1 - 25, bay_y0, [0, -1]],
];

snap_w = 10;
snap_z = plate_t + 10;  // height of the catch (long arm = gentle flex)

module snap_groove(s) {
    // groove in the cavity wall; the hook catches its flat BOTTOM face,
    // and its top is a 45° chamfer so it prints without support
    d = s[2];
    translate([s[0], s[1], 0])
        rotate(atan2(d[1], d[0]))
            translate([0, -snap_w / 2 - 1, 0]) hull() {
                translate([-eps, 0, snap_z - 1.6]) cube([1.0, snap_w + 2, 1.6]);
                translate([-eps, 0, snap_z + 0.9]) cube([eps, snap_w + 2, eps]);
            }
}

module snap_arm(s) {
    // flat-bottomed hook with a ramp on top: push the plate up, it clicks
    d = s[2];
    translate([s[0], s[1], 0])
        rotate(atan2(d[1], d[0])) {
            translate([-fit - 1.4, -snap_w / 2, plate_t - eps])
                cube([1.4, snap_w, snap_z - plate_t + 1.0]);
            translate([-fit - eps, -snap_w / 2, snap_z - 1.5])
                hull() {
                    cube([0.8, snap_w, 0.4]);
                    translate([0, 0, 1.5]) cube([eps, snap_w, eps]);
                }
        }
}

module plate2d() {
    offset(delta = -fit) union() {
        translate([cav_x0, cav_y0]) square([cav_x1 - cav_x0, cav_y1 - cav_y0]);
        translate([bay_x0, bay_y0]) square([bay_x1 - bay_x0, bay_y1 - bay_y0 + fit + eps]);
        translate([bay_x0 + hub_lip, bay_y0]) square([bay_x1 - bay_x0 - 2 * hub_lip, back_y - bay_y0 + fit]);
    }
}

module plate() {
    difference() {
        linear_extrude(plate_t) plate2d();
        // vents under the hub
        for (i = [0 : 7])
            translate([hub_x - 42 + i * 12, bay_y0 + 6, -1])
                hull() {
                    cylinder(d = 3, h = plate_t + 2, $fn = 16);
                    translate([0, hub_w - 12, 0]) cylinder(d = 3, h = plate_t + 2, $fn = 16);
                }
    }
    for (s = snap_sites()) snap_arm(s);

    // fork that holds the carrier up (cable passes between the prongs)
    fork_h = floor_z + c_bot - 0.2;
    prong = (cw - (boot_w + 0.6)) / 2 - 0.4;
    translate([port_x, port_y, 0])
        for (sx = [-1, 1])
            translate([sx * (cw / 2 - prong / 2) - prong / 2, -cd / 2, plate_t - eps])
                cube([prong, cd, fork_h - plate_t + eps]);

}

// ---------------------------------------------------------------------
//  TEST COUPON: just the port end of the body
// ---------------------------------------------------------------------
module coupon() {
    // keep from the hinge end to 30 mm past the port, and only the
    // slice of base under the cradle. Its bottom is level with the
    // carrier's bottom, so on the table the plug is supported.
    intersection() {
        body();
        translate([-cr_x - 1, -cr_y - 6, floor_z + c_bot])
            cube([port_x + cr_x + 30, 2 * cr_y + 12, 200]);
    }
}

// ---------------------------------------------------------------------
//  Ghosts for the preview
// ---------------------------------------------------------------------
module ghost_laptop() {
    color([0.75, 0.76, 0.78, 0.55])
        translate([0, 0, floor_z + 0.02])
            // standing on its left edge: depth along X, width (312.6) up Z
            hull() for (sx = [-1, 1], sz = [0, 1])
                translate([sx * (mbp_depth / 2 - mbp_corner_r),
                           mbp_thick / 2 - slot_clr / 2 + slot_clr / 2,
                           mbp_corner_r + sz * (312.6 - 2 * mbp_corner_r)])
                    rotate([90, 0, 0]) cylinder(r = mbp_corner_r, h = mbp_thick);
}

module ghost_hub() {
    color([0.55, 0.55, 0.6, 0.8])
        translate([hub_x - hub_l / 2, bay_y1 - hub_w, plate_t + 0.2]) cube([hub_l, hub_w, hub_h]);
}

module ghost_plug() {
    color([0.2, 0.2, 0.22])
        translate([port_x + adj_x, port_y + adj_y, floor_z - om_sink]) {
            translate([-om_w / 2, -om_t / 2, -om_len]) cube([om_w, om_t, om_len]);
            color("silver") translate([-4.15, -1.2, 0]) cube([8.3, 2.4, 6.65]);
        }
}

// ---------------------------------------------------------------------
//  Output
// ---------------------------------------------------------------------
pink  = [0.98, 0.78, 0.82];
cream = [1.00, 0.96, 0.90];

if (part == "assembly") {
    color(cream) body();
    color(pink) translate([port_x, port_y, floor_z]) carrier();
    color(pink) plate();
    ghost_hub();
    ghost_plug();
    ghost_laptop();
} else if (part == "body") {
    body();
} else if (part == "coupon") {
    coupon();
} else if (part == "carrier") {
    // print upright, as it sits in the dock (no supports)
    translate([0, 0, -c_bot]) carrier();
} else if (part == "wedge") {
    rotate([0, -90, 0]) wedge();
} else if (part == "plate") {
    plate();
} else if (part == "section") {
    // cut-away through the plug, for checking alignment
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
