"""Bought parts, modelled as their outside envelopes, so the assembly tests can check clearances against them.

Dimensions from the common datasheets. Measure yours: clones vary by a few tenths.
"""

from manifold3d import Manifold

from printables import box, cyl, union

# 28BYJ-48: can 28 x 19, mounting flange with ears (holes 35 apart) on the shaft face, shaft 8 mm off the can centre.
BYJ = dict(can_d=28.0, can_h=19.0, ear_span=42.0, ear_w=7.0, ear_t=0.8, hole_pitch=35.0, boss_d=9.0, boss_h=1.5,
           shaft_d=5.0, shaft_len=8.5, shaft_off=8.0, box_w=15.0, box_out=6.0, box_h=16.0)


def byj48(shaft=True):
    """Shaft face at z = 0, can below (z < 0), shaft on +z at (0, 0). Can centre at (0, -8). Ears along x.
    The blue cable cover sticks out on the can's far side (-y)."""
    b = BYJ
    cy = -b["shaft_off"]
    can = cyl(0, cy, b["can_d"] / 2, -b["can_h"], 0, 64)
    ears = union([box(-b["ear_span"] / 2 + 3.5, b["ear_span"] / 2 - 3.5, cy - b["ear_w"] / 2, cy + b["ear_w"] / 2, -b["ear_t"], 0),
                  cyl(-b["hole_pitch"] / 2, cy, 3.5, -b["ear_t"], 0), cyl(b["hole_pitch"] / 2, cy, 3.5, -b["ear_t"], 0)])
    cover = box(-b["box_w"] / 2, b["box_w"] / 2, cy - b["can_d"] / 2 - b["box_out"], cy - b["can_d"] / 2 + 3,
                -b["box_h"] - 1, -1)
    ears = ears - union([cyl(s * b["hole_pitch"] / 2, cy, 2.1, -2, 1) for s in (-1, 1)])
    parts = [can, ears, cover]
    if shaft:
        parts += [cyl(0, 0, b["boss_d"] / 2, 0, b["boss_h"]), cyl(0, 0, b["shaft_d"] / 2, 0, b["boss_h"] + b["shaft_len"])]
    return union(parts)


# SG90: body 22.8 x 12.2 x 22.7, tabs 32.2 long at 15.9 mm, output shaft 6 mm from one end.
def sg90():
    """Output axis along +z at (0, 0), body below the top face at z = 0. Body length along x."""
    body = box(-6.0, 16.8, -6.1, 6.1, -22.7, 0)
    tabs = box(-10.7, 21.5, -6.1, 6.1, -6.8, -4.3)
    top = cyl(0, 0, 5.9, 0, 4.0)
    shaft = cyl(0, 0, 2.4, 4.0, 7.0)
    return union([body, tabs, top, shaft])


def sg90_horn_reach():
    return 14.0  # the single-arm horn's outer hole radius used for the lift pin


def magnet_15x5():
    return cyl(0, 0, 7.5, 0, 5.0, 64)


def uln2003_board():
    """35 x 32 board with its tallest parts (connector + LEDs) about 11 mm high, parts on +z."""
    return union([box(0, 35, 0, 32, 0, 1.6), box(2, 33, 2, 30, 1.6, 11.0)])


def mini_breadboard():
    return box(0, 46, 0, 35, 0, 8.5)
