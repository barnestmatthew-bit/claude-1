"""Every printed part is a clean solid in one piece that fits the P1S bed."""
import pytest

import build

ALL = [(it, p) for it in (1, 2) for p in build.parts(it)] + [(0, p) for p in build.aids()]


@pytest.mark.parametrize("it,p", ALL, ids=[f"it{it}-{p.name}" for it, p in ALL])
def test_part_is_clean(it, p):
    assert p.m.status().name == "NoError"
    assert p.m.volume() > 0, "empty part"
    assert len(p.m.decompose()) == 1, "part falls apart into several pieces"
    assert build.fits_bed(p.m)
    b = p.m.bounding_box()
    assert abs(b[2]) < 1e-6, "not sitting on the bed"


def test_filament_totals_are_sane():
    for it in (1, 2):
        total = sum(p.grams() * p.qty for p in build.parts(it))
        assert 500 < total < 4000
