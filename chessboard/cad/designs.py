"""Three ornate finishes for the square board: relief on the ring's top, and a carved frieze on the walls' outer faces.

    regency   - classical: bead-and-reel border, a running leaf scroll, rosettes in the corners; egg-and-dart and
                fluting on the walls
    deco      - Art Deco: a stepped (ziggurat) ring, chevrons, sunburst corners; fluted walls with stepped tops
    alhambra  - Moorish: interlaced 8-point stars, 16-point corner medallions; an arcade of horseshoe arches

Relief rises at most 2.4 mm above the deck, and is cut again for the Iteration 1 LED windows and the Iteration 2 status
light, so the ornament never blocks them (in alhambra and regency those windows sit in the middle of a motif). Wall
carving is 1 mm deep and keeps clear of the Iteration 2 rack slot. Print the ring at 0.12 mm layers.
"""

import math

from manifold3d import CrossSection, JoinType

import frame
from layout import BASE_H, BOARD, DECK, DECK_T, FRAME, FRAME_R, LED_FILE_Y, SQ, STATUS_XY, zd
from printables import cyl, union

C = BOARD / 2                 # the board's centre: the ring has 4-fold symmetry about it
BAND = (DECK[0] - FRAME[0])   # 42
CARVE = 1.0


# ---- 2D helpers -------------------------------------------------------------------------------------------------

def circle(r, x=0.0, y=0.0, n=48):
    return CrossSection.circle(r, n).translate([x, y])


def ellipse(rx, ry, x=0.0, y=0.0, a=0.0, n=48):
    return CrossSection.circle(1.0, n).scale([rx, ry]).rotate(a).translate([x, y])


def rect(x0, x1, y0, y1):
    return CrossSection.square([x1 - x0, y1 - y0]).translate([x0, y0])


def poly(pts):
    cs = CrossSection([pts])
    if cs.area() <= 0:
        cs = CrossSection([list(reversed(pts))])
    return cs


def leaf(length, width, x=0.0, y=0.0, a=0.0):
    """Vesica (two circle arcs): a pointed leaf along x."""
    h, w = length / 2, width / 2
    r = (h * h + w * w) / (2 * w)
    lens = circle(r, 0, w - r, 64) ^ circle(r, 0, r - w, 64)
    return lens.rotate(a).translate([x, y])


def star(n, r_out, r_in, x=0.0, y=0.0, a=0.0):
    pts = []
    for i in range(2 * n):
        rr = r_out if i % 2 == 0 else r_in
        t = math.radians(a + 180.0 * i / n)
        pts.append((x + rr * math.cos(t), y + rr * math.sin(t)))
    return poly(pts)


def outline(cs, w):
    return cs - cs.offset(-w, join_type=JoinType.Miter)


def cs_union(items):
    out = None
    for c in items:
        out = c if out is None else out + c
    return out


def rounded(x0, x1, r):
    return frame.rounded_square(x0, x1, r)


def band_mask(inset=1.0):
    return rounded(FRAME[0] + inset, FRAME[1] - inset, FRAME_R - inset) - rounded(DECK[0] - inset, DECK[1] + inset, 0)


def side(cs):
    """A motif drawn for the front band in (u, v) - u along the side (board x), v in from the outer edge - placed on
    the front band; returns the 4 copies, one per side."""
    s = cs.translate([0, FRAME[0]])
    return cs_union([s if a == 0 else _rot(s, a) for a in (0, 90, 180, 270)])


def _rot(cs, a):
    return cs.translate([-C, -C]).rotate(a).translate([C, C])


def corners(cs):
    """A motif drawn for the front-left corner, in plan coordinates; returns the 4 copies."""
    return cs_union([cs if a == 0 else _rot(cs, a) for a in (0, 90, 180, 270)])


def relief(layers, it):
    """layers: [(CrossSection, height above the deck)], stacked from the ring's top; clipped to the band."""
    ztop = zd(it) + DECK_T
    mask = band_mask()
    return union([(cs ^ mask).extrude(h).translate([0, 0, ztop - 0.01]) for cs, h in layers if cs is not None])


def light_holes(it):
    ztop = zd(it) + DECK_T
    zb = BASE_H[it]
    if it == 1:
        hs = [cyl(SQ / 2 + SQ * i, LED_FILE_Y, 2.2, zb, ztop + 10) for i in range(8)]
        hs += [cyl(LED_FILE_Y, SQ / 2 + SQ * i, 2.2, zb, ztop + 10) for i in range(8)]
        return union(hs)
    return cyl(STATUS_XY[0], STATUS_XY[1], 1.6, zb - 1, ztop + 10)


def led_bosses(it, r=3.6):
    """Iteration 1: a little raised ring round each LED window, so the lights read as jewels set in the ornament."""
    if it != 1:
        return None
    cs = cs_union([circle(r, SQ / 2 + SQ * i, LED_FILE_Y) for i in range(8)] +
                  [circle(r, LED_FILE_Y, SQ / 2 + SQ * i) for i in range(8)])
    return cs


# ---- wall carving -----------------------------------------------------------------------------------------------

U_RANGE = (FRAME[0] + FRAME_R + 8, FRAME[1] - FRAME_R - 8)   # flat part of each face


def wall_band(it):
    """z range of the carved frieze: Iteration 2's side walls carry the rack slot (z 8..25) on the inside."""
    return (30.0, 62.0) if it == 2 else (2.5, 9.5)


def carve_left(cs):
    """cs in (u = board y, z) carved into the left wall's outer face (x = FRAME[0])."""
    return cs.extrude(CARVE + 1).transform([[0, 0, 1, FRAME[0] - 1], [1, 0, 0, 0], [0, 1, 0, 0]])


def carve_front(cs):
    return cs.extrude(CARVE + 1).transform([[1, 0, 0, 0], [0, 0, 1, FRAME[0] - 1], [0, 1, 0, 0]])


def repeat_u(make, pitch, u0=None, u1=None):
    u0 = U_RANGE[0] if u0 is None else u0
    u1 = U_RANGE[1] if u1 is None else u1
    n = int((u1 - u0) // pitch)
    start = (u0 + u1) / 2 - (n - 1) * pitch / 2
    return cs_union([make(start + i * pitch) for i in range(n)])


class Design:
    name = ""
    title = ""

    def ring_layers(self, it):
        raise NotImplementedError

    def wall_motif(self, it):
        raise NotImplementedError

    def decorate_ring(self, ring, it):
        return union([ring, relief(self.ring_layers(it), it)]) - light_holes(it)

    def decorate_side_wall(self, wall, it):
        return wall - carve_left(self.wall_motif(it))

    def decorate_end_wall(self, wall, it):
        return wall - carve_front(self.wall_motif(it))


# ---- A: Regency -------------------------------------------------------------------------------------------------

class Regency(Design):
    name, title = "regency", "Regency"

    def ring_layers(self, it):
        L = []
        p = 6.25
        beads = cs_union([circle(1.5, -50 + p * (i + 0.5), 3.6) if i % 2 == 0 else ellipse(2.4, 1.0, -50 + p * (i + 0.5), 3.6)
                          for i in range(int(500 / p))])
        L.append((side(beads), 1.2))
        fillets = cs_union([rect(-50, 450, 7.0, 8.0), rect(-50, 450, 35.5, 36.5)])
        L.append((side(fillets), 0.8))
        scroll = []
        for k in range(20):
            u = -50 + 12.5 + 25 * k
            a = 18 if k % 2 == 0 else -18
            scroll.append(leaf(15, 6.5, u, 21.5, a))
            scroll.append(leaf(7, 3.0, u + (5.5 if k % 2 else -5.5), 21.5 + (4 if k % 2 else -4), -a * 2))
        L.append((side(cs_union(scroll)), 1.6))
        berries = cs_union([circle(1.7, -50 + 25 * k, 21.5) for k in range(1, 20)])
        L.append((side(berries), 1.9))
        cx, cy = STATUS_XY
        ros = cs_union([leaf(10, 4.4, cx + 7 * math.cos(math.radians(a)), cy + 7 * math.sin(math.radians(a)), a)
                        for a in range(0, 360, 45)])
        ros = ros + outline(circle(17.5, cx, cy, 96), 1.4) + circle(3.6, cx, cy)
        L.append((corners(ros), 1.8))
        if it == 1:
            L.append((led_bosses(it), 2.0))
        return L

    def wall_motif(self, it):
        z0, z1 = wall_band(it)
        if it == 1:
            eggs = repeat_u(lambda u: ellipse(2.6, 2.8, u, (z0 + z1) / 2), 8.0)
            darts = repeat_u(lambda u: poly([(u - 0.6, z1 - 0.5), (u + 0.6, z1 - 0.5), (u, z0 + 1.0)]), 8.0,
                             U_RANGE[0] + 4, U_RANGE[1] + 4)
            return eggs + darts
        eggs = repeat_u(lambda u: ellipse(3.2, 4.0, u, z1 - 5.0), 10.0)
        darts = repeat_u(lambda u: poly([(u - 0.8, z1 - 0.8), (u + 0.8, z1 - 0.8), (u, z1 - 9.0)]), 10.0,
                         U_RANGE[0] + 5, U_RANGE[1] + 5)
        bead = rect(U_RANGE[0], U_RANGE[1], z1 - 11.5, z1 - 10.5)
        flutes = repeat_u(lambda u: rect(u - 1.4, u + 1.4, z0 + 1.5, z1 - 15.5) + circle(1.4, u, z1 - 15.5) + circle(1.4, u, z0 + 1.5), 8.0)
        return eggs + darts + bead + flutes


# ---- B: Art Deco -----------------------------------------------------------------------------------------------

class Deco(Design):
    name, title = "deco", "Art Deco"

    def ring_layers(self, it):
        def step(a, b):
            return rounded(FRAME[0] + a, FRAME[1] - a, max(FRAME_R - a, 0.5)) - rounded(DECK[0] - b, DECK[1] + b, 0)
        L = [(step(2.0, 2.0), 0.8), (step(6.0, 6.0), 1.6), (step(11.0, 11.0), 2.4)]
        # chevrons cut back down to the middle step along the top step (drawn as material removed by a lower layer)
        return L

    def decorate_ring(self, ring, it):
        ztop = zd(it) + DECK_T
        m = union([ring, relief(self.ring_layers(it), it)])
        chev = []
        for k in range(20):
            u = -50 + 12.5 + 25 * k
            for dv in (-4.5, 4.5):
                chev.append(poly([(u - 6, 21 + dv - 1.0), (u, 21 + dv + 2.5 - 1.0), (u + 6, 21 + dv - 1.0),
                                  (u + 6, 21 + dv + 1.0), (u, 21 + dv + 2.5 + 1.0), (u - 6, 21 + dv + 1.0)]))
        cuts = side(cs_union(chev))
        # sunburst: rays fanning out from the deck's corner across the corner square
        cx, cy = DECK[0], DECK[0]
        rays = []
        for i in range(11):
            a = math.radians(180 + 9 * i)
            ca, sa = math.cos(a), math.sin(a)
            n = (-sa, ca)
            pts = [(cx + 9 * ca + 0.6 * n[0], cy + 9 * sa + 0.6 * n[1]), (cx + 9 * ca - 0.6 * n[0], cy + 9 * sa - 0.6 * n[1]),
                   (cx + 60 * ca - 1.6 * n[0], cy + 60 * sa - 1.6 * n[1]), (cx + 60 * ca + 1.6 * n[0], cy + 60 * sa + 1.6 * n[1])]
            rays.append(poly(pts))
        cuts = cuts + corners(cs_union(rays) + (circle(6.5, cx, cy, 64) - circle(4.5, cx, cy, 64)))
        m = m - cuts.extrude(5).translate([0, 0, ztop + 1.6])
        if it == 1:
            m = union([m, relief([(led_bosses(it, 3.4), 2.4)], it)])
        return m - light_holes(it)

    def wall_motif(self, it):
        z0, z1 = wall_band(it)
        if it == 1:
            return repeat_u(lambda u: rect(u - 1.1, u + 1.1, z0, z1), 6.0)
        flutes = repeat_u(lambda u: rect(u - 1.2, u + 1.2, z0, z1 - 10) + circle(1.2, u, z1 - 10), 7.0)
        tops = []
        for k in range(-30, 31):
            u = C + 42 * k
            if U_RANGE[0] + 20 < u < U_RANGE[1] - 20:
                tops.append(poly([(u - 18, z1 - 6), (u - 12, z1 - 6), (u - 12, z1 - 3), (u - 6, z1 - 3), (u - 6, z1),
                                  (u + 6, z1), (u + 6, z1 - 3), (u + 12, z1 - 3), (u + 12, z1 - 6), (u + 18, z1 - 6),
                                  (u + 18, z1 - 7.2), (u - 18, z1 - 7.2)]))
        return flutes + cs_union(tops)


# ---- C: Alhambra ------------------------------------------------------------------------------------------------

class Alhambra(Design):
    name, title = "alhambra", "Alhambra"

    def ring_layers(self, it):
        L = []
        borders = cs_union([rect(-50, 450, 2.4, 3.8), rect(-50, 450, 38.2, 39.6)])
        L.append((side(borders), 1.2))
        stars, lattice = [], []
        for k in range(1, 20):
            u = -50 + 25 * k
            s8 = star(8, 9.5, 7.0, u, 21, 22.5)
            stars.append(outline(s8, 1.5))
            stars.append(star(4, 3.0, 1.2, u, 21, 45) if it == 2 or (u - 25) % 50 else circle(3.6, u, 21) - circle(2.2, u, 21))
        for k in range(0, 21):
            u = -50 + 25 * k + 12.5
            if -50 < u < 450:
                d = poly([(u - 3.5, 21), (u, 24.5), (u + 3.5, 21), (u, 17.5)])
                lattice.append(outline(d, 1.0))
                lattice.append(rect(u - 6.0, u - 3.0, 20.4, 21.6) + rect(u + 3.0, u + 6.0, 20.4, 21.6))
        L.append((side(cs_union(stars)), 1.8))
        L.append((side(cs_union(lattice)), 1.2))
        cx, cy = STATUS_XY
        med = outline(cs_union([rect(-14, 14, -14, 14).rotate(a) for a in (0, 22.5, 45, 67.5)]).translate([cx, cy]), 1.6)
        med = med + outline(star(8, 9.0, 5.5, cx, cy, 22.5), 1.4) + (circle(3.4, cx, cy) - circle(2.0, cx, cy))
        L.append((corners(med), 2.2))
        return L

    def wall_motif(self, it):
        z0, z1 = wall_band(it)

        def arch(u, w, zb, zt):
            r = w / 2
            body = rect(u - r * 0.82, u + r * 0.82, zb, zt - r)
            horseshoe = circle(r, u, zt - r, 64) - rect(u - r, u + r, zt - 2 * r - 1, zt - r - r * 0.55)
            return body + horseshoe

        if it == 1:
            return repeat_u(lambda u: arch(u, 5.0, z0, z1), 8.0)
        arches = repeat_u(lambda u: arch(u, 12.0, z0 + 2, z1 - 6), 17.0)
        frieze = repeat_u(lambda u: star(4, 2.2, 0.9, u, z1 - 2.5, 45), 8.5)
        return arches + frieze


DESIGNS = {d.name: d for d in (Regency(), Deco(), Alhambra())}
