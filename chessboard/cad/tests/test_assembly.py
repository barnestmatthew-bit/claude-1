"""Assembled boards: nothing collides, at rest or anywhere the gantry can go."""
import pytest

import assembly as A
from layout import BOARD, DECK, DECK_T, HOME_MAG, MAG_X, MAG_Y, PARK_X, SQ, zd
from util import interference

# Crush ribs grip the motor cans by design: 4 ribs x 0.1 mm x 1.2 mm x 8.5 mm.
ALLOW = {frozenset(("shoe", "ymotor")): 6.0, frozenset(("carriage", "xmotor")): 6.0}


@pytest.mark.parametrize("it", [1, 2])
def test_static_parts_do_not_collide(it):
    assert interference(A.static_parts(it)) == []


@pytest.mark.parametrize("it", [1, 2])
def test_deck_tiles_the_top(it):
    """The deck parts cover the 500 x 500 top exactly once (a thin slice just under the top surface)."""
    z = zd(it) + DECK_T - 0.05
    deck = [p.m for p in A.static_parts(it) if p.name.split("_")[0] in ("grid", "skin", "band", "tray")]
    slab = A.g.box(DECK[0] - 1, DECK[1] + 1, DECK[0] - 1, DECK[1] + 1, z - 0.01, z + 0.01)
    area = sum((m ^ slab).volume() for m in deck) / 0.02
    tiles = sum((t ^ slab).volume() for t in A.dark_tiles(it)) / 0.02
    full = (DECK[1] - DECK[0]) ** 2
    # what is left open: the 0.15 mm gap round each tile and the 16 parking-dot pockets (their dots aren't in the list)
    assert area + tiles == pytest.approx(full, rel=0.01)
    assert area + tiles <= full + 1.0


def gantry_positions():
    pos = [(SQ / 2 + SQ * f, SQ / 2 + SQ * r) for f in range(8) for r in range(8)]
    pos += [(x, SQ / 2 + SQ * i) for x in PARK_X for i in range(8)]
    pos += [HOME_MAG, (MAG_X[0], MAG_Y[1]), (MAG_X[1], MAG_Y[0]), (MAG_X[1], MAG_Y[1])]
    return pos


def _moving(a, b):
    return a.group != "static" or b.group != "static"


@pytest.mark.parametrize("xy", gantry_positions(), ids=lambda xy: f"{xy[0]:.0f},{xy[1]:.0f}")
def test_gantry_clear_everywhere(xy):
    for lift in (1.0, 0.0):
        parts = A.assemble(2, xy[0], xy[1], lift)
        assert interference(parts, only=_moving, allow=ALLOW) == [], f"lift {lift}"


@pytest.mark.parametrize("lift", [i / 6 for i in range(7)])
def test_lifter_clear_through_stroke(lift):
    parts = A.assemble(2, 200, 200, lift)
    assert interference(parts, only=_moving, allow=ALLOW) == []
