"""Pieces match the planner's sizes, keep the magnet sealed, and stand up."""
import math
import re
from pathlib import Path

import numpy as np
import pytest

import pieces
from layout import BASE, HEIGHT

GEO_JS = (Path(__file__).resolve().parents[2] / "sim" / "core" / "geometry.js").read_text()


def _js_dict(name):
    body = re.search(name + r" = \{([^}]*)\}", GEO_JS).group(1)
    return {k: float(v) for k, v in re.findall(r"(\w): ([\d.]+)", body)}


def test_sizes_match_simulator():
    assert _js_dict("BASE") == BASE
    assert _js_dict("HEIGHT") == HEIGHT


@pytest.mark.parametrize("k", list(pieces.MAKERS))
def test_piece(k):
    m = pieces.MAKERS[k]()
    v = np.asarray(m.to_mesh().vert_properties)[:, :3]
    r = np.hypot(v[:, 0], v[:, 1]).max()
    assert r <= BASE[k] / 2 + 1e-3, "wider than its base: the planner would under-estimate it"
    assert v[:, 2].max() == pytest.approx(HEIGHT[k], abs=0.01)
    assert m.genus() <= 1
    # sealed pocket: a probe in the pocket is inside no material and can't see outside (closed void => 2 shells)
    probe = pieces.cyl(0, 0, 1.0, pieces.POCKET[0] + 0.5, pieces.POCKET[1] - 0.5)
    assert (probe ^ m).volume() < 1e-6
    hull_minus = m.hull() - m
    assert any(abs(p.volume() - math.pi * pieces.POCKET_R ** 2 * 3.2) < 5 for p in hull_minus.decompose())


@pytest.mark.parametrize("k", list(pieces.MAKERS))
def test_tipping(k):
    """Angle a piece can lean before it falls (solid PLA plus a 2.4 g magnet low down)."""
    m = pieces.MAKERS[k]()
    pts = np.asarray(m.to_mesh().vert_properties)[:, :3]
    # centroid via the mesh
    import trimesh
    tm = trimesh.Trimesh(vertices=pts, faces=np.asarray(m.to_mesh().tri_verts), process=False)
    zc = tm.center_mass[2]
    mass = m.volume() * 1.24e-3
    zc = (zc * mass + 2.4 * 2.2) / (mass + 2.4)
    angle = math.degrees(math.atan2(BASE[k] / 2 - 0.4, zc))
    assert angle > 20, f"tips at {angle:.0f} degrees"
