"""Drives, lifter, homing and the firmware's numbers against the CAD."""
import math
import re
from pathlib import Path

import pytest

import assembly as A
import frame
import gantry as g
from layout import (BEAM_Y_OFF, BOARD, HOME_MAG, MAG_X, MAG_Y, MAGNET_STROKE, MAGNET_UP_DZ, PINION_R, SQ, zd,
                    steps_per_mm)

FW = Path(__file__).resolve().parents[2] / "firmware"


def _y_rack():
    return A._rack_y_section()


@pytest.mark.parametrize("ym", [MAG_Y[0] - 13 + i * 6.1 for i in range(0, 62, 3)] + [MAG_Y[1]])
def test_y_pinion_rolls_on_rack(ym):
    """Pinion turned by travel / radius stays meshed with no overlap, including across the bar joints."""
    yb = ym + BEAM_Y_OFF
    p = A.y_pinion_at(yb)
    assert (p ^ _y_rack()).volume() < 1e-3
    # and it is really meshed: pulled 0.4 mm into the rack, it hits the teeth
    assert (p.translate([-0.4, 0, 0]) ^ _y_rack()).volume() > 0.01


def test_rack_bar_joints_keep_phase():
    for y in frame.RR_SPLITS[1:-1]:
        yb = y   # pinion centred on the joint
        assert (A.y_pinion_at(yb) ^ _y_rack()).volume() < 1e-3


@pytest.mark.parametrize("xm", [MAG_X[0] + i * 9.3 for i in range(0, 49, 3)] + [g.BEAM_SPLITS[1] + 0.5, g.BEAM_SPLITS[2] - 0.5])
def test_x_pinion_rolls_on_beam_rack(xm):
    yb = 100.0
    beam = A.A if False else None
    segs = [s.translate([0, yb, 0]) for s in g.beam_segments()]
    p = A.x_pinion_at(xm, yb)
    for s in segs:
        assert (p ^ s).volume() < 1e-3
    assert sum((p.translate([0, -0.4, 0]) ^ s).volume() for s in segs) > 0.01


def test_beam_segments_rebuild_the_beam():
    segs = g.beam_segments()
    full = g.beam_full()
    total = sum(s.volume() for s in segs)
    holes = 4 * math.pi * g.PIN_R ** 2 * 18.0
    assert total == pytest.approx(full.volume() - holes, rel=0.002)


def test_magnet_heights():
    top_up = zd(2) + MAGNET_UP_DZ
    assert zd(2) - top_up == pytest.approx(0.5)          # the 0.5 mm felt fills the gap to the deck
    parts = {p.name: p.m for p in A.assemble(2, 200, 200, 1.0)}
    assert parts["magnet"].bounding_box()[5] <= top_up + 1e-6
    assert parts["plunger"].bounding_box()[5] == pytest.approx(top_up)
    down = {p.name: p.m for p in A.assemble(2, 200, 200, 0.0)}
    assert parts["plunger"].bounding_box()[5] - down["plunger"].bounding_box()[5] == pytest.approx(MAGNET_STROKE)


def test_servo_swing_and_pin_in_slot():
    up, down = g.servo_angle_for(1.0), g.servo_angle_for(0.0)
    assert up == pytest.approx(30.0, abs=0.5) and down == pytest.approx(-30.0, abs=0.5)
    for i in range(11):
        lift = i / 10
        a = g.servo_angle_for(lift)
        x = g.SERVO_X_OFF + g.SERVO_R * math.cos(math.radians(a))
        assert abs(x) < 6.0 - 1.0, "lift pin runs out of the yoke slot"


def test_servo_pulses_match_angles():
    cfg = (FW / "src" / "config.h").read_text()
    up = int(re.search(r"SERVO_UP_US = (\d+)", cfg).group(1))
    down = int(re.search(r"SERVO_DOWN_US = (\d+)", cfg).group(1))
    us_per_deg = 1000 / 90       # SG90: about 1000 us for 90 degrees
    assert (up - down) == pytest.approx((g.servo_angle_for(1) - g.servo_angle_for(0)) * us_per_deg, abs=25)


def test_firmware_numbers_match_cad():
    cfg = (FW / "src" / "config.h").read_text()
    geo = (FW / "lib" / "core" / "geometry.h").read_text()
    x_home = float(re.search(r"X_HOME = (-?[\d.]+)f", cfg).group(1))
    y_home = float(re.search(r"Y_HOME = (-?[\d.]+)f", cfg).group(1))
    assert (x_home, y_home) == pytest.approx(HOME_MAG)
    pd = float(re.search(r"PINION_PITCH_D = ([\d.]+)f", geo).group(1))
    assert pd == pytest.approx(2 * PINION_R)
    assert 4096 / (math.pi * pd) == pytest.approx(steps_per_mm())


def test_homing_stops_are_where_the_firmware_thinks():
    # X: carriage's left face meets the left shoe's posts
    assert HOME_MAG[0] - g.CAR_HALF == pytest.approx(g.POST_X[1])
    # Y: the shoe's jaw meets the stop
    st = frame.y_stop().bounding_box()
    assert st[4] == pytest.approx(HOME_MAG[1] + BEAM_Y_OFF - g.JAW_HALF_Y)
    # and homing contact is a touch, not a collision
    parts = A.assemble(2, *HOME_MAG)
    names = {p.name: p.m for p in parts}
    assert (names["carriage"] ^ names["shoe_left"]).volume() < 1e-3
    assert (names["carriage"].translate([-0.5, 0, 0]) ^ names["shoe_left"]).volume() > 0.01
    assert (names["shoe_left"].translate([0, -0.5, 0]) ^ names["ystop_left"]).volume() > 0.01


def test_travel_reaches_every_target():
    assert MAG_X[0] >= HOME_MAG[0] and MAG_Y[0] >= HOME_MAG[1]
    # far ends: X against the right shoe, Y within the racks
    assert MAG_X[1] + g.CAR_HALF <= BOARD - g.POST_X[1]
    assert MAG_Y[1] + BEAM_Y_OFF + g.SHOE_Y <= frame.RR_SPLITS[-1]
