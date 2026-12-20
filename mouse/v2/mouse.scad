// =====================================================================
//  DESK MOUSE v2  -  new printed top shell for the MK270's mouse
//  (an M185-style mouse), reusing ALL of its electronics.
//  Follows mouse/DESIGN_BIBLE.md.
// ---------------------------------------------------------------------
//  The original BOTTOM half stays: sensor lens, PCB, click switches,
//  wheel, AA battery and door, power switch, feet. This file makes the
//  top shell: one lofted surface on a short "foot", two flexure buttons
//  with posts onto the original click switches, a wheel slot, and a
//  boss for the original screw.
//
//  -D 'part="..."':  preview | shell | section | fitcheck
//  Print upright (opening down), tree supports inside only.
//  Two-tone: change filament at the layer at z = foot_h (see README).
// =====================================================================

/* [Which part] */
part = "preview"; // [preview, shell, section, fitcheck]

// =====================================================================
//  MEASURE: original bottom half (top shell removed). Estimates from
//  the M185's 99 x 60 x 39 mm size. See mouse/README.md for photos.
// =====================================================================
/* [Original bottom half (MEASURE)] */
// outline length, front to back
ob_l = 95;
// outline width
ob_w = 56;
// rim height above the desk (feet included)
ob_h = 12;
// screw position: x forward from the outline's centre, y to the left
screw_x = -18;
screw_y = 0;
// top of the original screw post above the desk
screw_top = 14;

/* [Original click switches and wheel (MEASURE)] */
// click-switch centre, forward from centre / out from the centre line
sw_x = 30;
sw_y = 10.5;
// top of the click-switch plunger above the desk
sw_top = 19;
// wheel centre (forward), diameter, width, top above the desk
wh_x = 28;
wh_d = 18;
wh_w = 7;
wh_top = 30;

/* [Shape (bible section 1-2)] */
// overall length
L = 103;
// width at the middle (the back is a little fuller)
W = 62;
// peak height above the desk
H = 36;
// peak position, forward from centre (negative = under the palm)
hump_x = -8;
// height the profile heads toward at the nose and at the tail
H_nose = 22;
H_tail = 26;
// plan-view squareness (2 = ellipse)
n_plan = 2.4;
// how much fuller the back is than the front
egg = 0.05;
// side roll-over exponent (2 = round, higher = flatter top, steeper sides)
p_roll = 2.6;
// height of the vertical foot (also the colour change and the buttons' lower edge)
foot_h = 7;
// gap under the shell so the original feet carry the mouse
lift = 1.0;

/* [Buttons and details (bible section 4)] */
wall = 2.0;
// button half-width at the hinge and at the nose (plan view)
btn_b0 = 21;
btn_b1 = 26;
// hinge position (x), the buttons are forward of it
btn_back = 0;
// skin left at the hinge
hinge_t = 1.1;
// gap between the button posts and the click switches
sw_gap = 0.3;
// seam width
seam = 0.6;
// wheel slot length
slot_l = 17;

/* [Mesh] */
N = 180;   // segments around
K = 60;    // rings from the top to the edge

/* [Hidden] */
eps = 0.01;
fit = 0.3;
$fn = 64;
Lh = L / 2;
Wh = W / 2;

// ---------------------------------------------------------------------
//  The surface
// ---------------------------------------------------------------------
function spow(v, e) = (v < 0 ? -1 : 1) * pow(abs(v), e);

// plan outline point at angle t, shrunk by g
function plan_pt(t, g = 0) =
    let(x = (Lh - g) * spow(cos(t), 2 / n_plan),
        y = (Wh - g) * spow(sin(t), 2 / n_plan) * (1 - egg * x / Lh))
    [x, y];

// centre-line profile the roll-over is applied to
kf = (H - H_nose) / pow(Lh - hump_x, 2);
kr = (H - H_tail) / pow(Lh + hump_x, 2);
function Hc(x) = x >= hump_x ? H - kf * pow(x - hump_x, 2)
                             : H - kr * pow(x - hump_x, 2);

function roll(s) = pow(max(0, 1 - pow(s, p_roll)), 1 / p_roll);

// ring radius fraction: dense toward the edge where the roll is steep
function sk(k) = sin(90 * k / K);

function surf_pt(t, s, g) =
    let(p = plan_pt(t, g), x = s * p[0], y = s * p[1])
    [x, y, foot_h + (Hc(x) - g - foot_h) * roll(s)];

function Ri(k, i) = 1 + (k - 1) * N + (i % N);
function Bi(i) = 1 + K * N + (i % N);

// body(g): the solid under the surface, shrunk by g (g = 0: outside)
module body(g = 0, z0 = lift) {
    top = [surf_pt(0, 0, g)];
    rings = [for (k = [1:K]) for (i = [0:N - 1]) surf_pt(360 * i / N, sk(k), g)];
    base = [for (i = [0:N - 1]) let(p = plan_pt(360 * i / N, g)) [p[0], p[1], z0]];
    faces = concat(
        [for (i = [0:N - 1]) [0, Ri(1, i + 1), Ri(1, i)]],
        [for (k = [1:K - 1]) for (i = [0:N - 1]) [Ri(k, i), Ri(k, i + 1), Ri(k + 1, i + 1), Ri(k + 1, i)]],
        [for (i = [0:N - 1]) [Ri(K, i), Ri(K, i + 1), Bi(i + 1), Bi(i)]],
        [[for (i = [0:N - 1]) Bi(i)]]
    );
    polyhedron(concat(top, rings, base), faces, convexity = 6);
}

// ---------------------------------------------------------------------
//  Lines: buttons, centre split, foot line, wheel slot
// ---------------------------------------------------------------------
function btn_b(x) = btn_b0 + (btn_b1 - btn_b0) * (x - btn_back) / (Lh - btn_back);

// plan region of the buttons, half-width grown by d, starting at x0
module btn2d(d, x0) {
    x1 = Lh + 10;
    polygon([[x0, -(btn_b(x0) + d)], [x1, -(btn_b(x1) + d)],
             [x1, btn_b(x1) + d], [x0, btn_b(x0) + d]]);
}

module button_cuts() {
    // side seams + the button's lower edge across the nose
    difference() {
        translate([0, 0, foot_h - seam / 2]) linear_extrude(H) btn2d(seam / 2, btn_back);
        translate([0, 0, foot_h + seam / 2]) linear_extrude(H) btn2d(-seam / 2, btn_back - 5);
    }
    // relief holes at the back ends of the side seams
    for (s = [-1, 1]) translate([btn_back, s * btn_b0, foot_h]) cylinder(d = 1.4, h = H, $fn = 24);
    // centre split
    translate([btn_back, -seam / 2, foot_h]) cube([Lh + 10, seam, H]);
    translate([btn_back, 0, foot_h]) cylinder(d = 1.4, h = H, $fn = 24);
    // wheel slot (stadium, full round ends)
    translate([0, 0, foot_h]) linear_extrude(H) hull()
        for (e = [-1, 1]) translate([wh_x + e * (slot_l - wh_w - 1.4) / 2, 0])
            circle(d = wh_w + 1.4, $fn = 48);
    // hinge: thin the skin from inside along the back of the buttons
    intersection() {
        body(hinge_t, lift - 1);
        translate([btn_back - 0.8, -btn_b0, foot_h]) cube([2.4, 2 * btn_b0, H]);
    }
}

// decorative foot line all round (same width as the seams)
module foot_line() {
    difference() {
        translate([0, 0, foot_h - seam / 2]) linear_extrude(seam)
            offset(1) polygon([for (i = [0:N - 1]) plan_pt(360 * i / N)]);
        body(0.5, lift - 1);
    }
}

// ---------------------------------------------------------------------
//  Inside: posts, boss, rest ledge
// ---------------------------------------------------------------------
module ob2d(g = 0) { scale([ob_l / 2 + g, ob_w / 2 + g]) circle(1, $fn = 96); }

module insides() {
    intersection() {
        body(0, lift - 1);
        union() {
            // button posts onto the click switches
            for (s = [-1, 1]) translate([sw_x, s * sw_y, sw_top + sw_gap]) cylinder(d = 4.5, h = H);
            // screw boss with pilot hole for the original screw
            translate([screw_x, screw_y, screw_top]) difference() {
                cylinder(d = 7, h = H);
                translate([0, 0, -eps]) cylinder(d = 2.2, h = 10);
            }
            // ledge that rests on the bottom half's rim (behind the buttons)
            translate([0, 0, ob_h]) linear_extrude(1.6) difference() {
                polygon([for (i = [0:N - 1]) plan_pt(360 * i / N)]);
                ob2d(-2);
                translate([btn_back - 3, -50]) square([100, 100]);
            }
        }
    }
}

module shell() {
    difference() {
        union() {
            difference() {
                body(0);
                body(wall, lift - 1);
            }
            insides();
        }
        button_cuts();
        foot_line();
    }
}

// ---------------------------------------------------------------------
//  Ghost of the original parts, for the previews
// ---------------------------------------------------------------------
module wheel() {
    color([0.15, 0.15, 0.16]) translate([wh_x, 0, wh_top - wh_d / 2])
        rotate([90, 0, 0]) cylinder(d = wh_d, h = wh_w, center = true, $fn = 64);
}
module ghost() {
    color([0.55, 0.55, 0.57]) linear_extrude(ob_h) ob2d();
    wheel();
}

cream = [0.96, 0.92, 0.85];
clay = [0.62, 0.31, 0.18];

module two_tone() {
    color(clay) render() intersection() { shell(); translate([-100, -100, -1]) cube([200, 200, foot_h + 1]); }
    color(cream) render() intersection() { shell(); translate([-100, -100, foot_h]) cube([200, 200, 100]); }
}

if (part == "preview") {
    two_tone();
    wheel();
} else if (part == "shell") {
    shell();
} else if (part == "section") {
    intersection() {
        union() { two_tone(); ghost(); }
        translate([-100, sw_y - 100, -1]) cube([200, 100, 100]);
    }
} else if (part == "fitcheck") {
    // must be EMPTY: bottom half sticking out of the shell's interior
    difference() {
        linear_extrude(ob_h) ob2d(fit);
        body(wall, lift - 1);
    }
}
