"""Every printed part of both boards, laid out for printing, exported as STL, with a filament estimate.

    python build.py            # all STLs into stl/<group>/, plus stl/filament.csv
    python build.py --design deco   # ring and walls with ornament, into stl/deco/ (not committed: ~20 MB each)

Each entry of parts(it, design) is a PrintPart: the solid in its print orientation (on the bed, at the origin), how many
to print, its group (folder) and a short print note. The tests import this, so whatever is here is what gets checked.
"""

import argparse
import csv
import math
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import trimesh
from manifold3d import Manifold

import frame
import gantry as g
import pieces
from layout import BED, BOARD, SQ, zd
from printables import (bend_comb, dark_tile, gantry_fit_test, parking_dot, press_bar, puck, skin_quadrant, test_strip)

OUT = Path(__file__).parent / "stl"
PLA_DENSITY = 1.24          # g/cm3
SHELL = 0.9                 # mm: 2 walls of 0.42 + a little; top/bottom layers come out about the same
INFILL = 0.15


@dataclass
class PrintPart:
    name: str
    m: Manifold
    qty: int
    group: str
    note: str = ""
    iteration: tuple = (1, 2)

    def grams(self):
        v = self.m.volume() / 1000.0
        if v <= 0:
            return 0.0
        shell = min(1.0, self.m.surface_area() * SHELL / self.m.volume())
        return PLA_DENSITY * v * (shell + (1 - shell) * INFILL)


def on_bed(m, rot=(0, 0, 0)):
    """Rotate (degrees about x, y, z), then move so the part sits on the bed at the origin, centred."""
    m = m.rotate(list(rot))
    b = m.bounding_box()
    return m.translate([-(b[0] + b[3]) / 2, -(b[1] + b[4]) / 2, -b[2]])


def design_module(design):
    if design in (None, "plain"):
        return None
    import designs
    return designs.DESIGNS[design]


def ring_for(it, design):
    d = design_module(design)
    ring = frame.ring_plain(it)
    return d.decorate_ring(ring, it) if d else ring


def walls_for(it, design):
    d = design_module(design)
    sw, ew = frame.side_wall(it), frame.end_wall(it)
    if d:
        sw, ew = d.decorate_side_wall(sw, it), d.decorate_end_wall(ew, it)
    return sw, ew


def parts(it, design="plain"):
    P = []
    sw, ew = walls_for(it, design)
    for i, s in enumerate(frame.wall_split(sw, frame.WALL_SPLITS, "y")):
        P.append(PrintPart(f"wall_side_{i}", on_bed(s), 2, "frame", "upright; print one mirrored for the right side"))
    for i, s in enumerate(frame.wall_split(ew, frame.END_SPLITS, "x")):
        P.append(PrintPart(f"wall_end_{i}", on_bed(s), 2, "frame", "upright"))
    P.append(PrintPart("wall_clip", on_bed(frame.wall_clip()), 8, "frame", "upright"))
    for k, s in frame.ring_segments(ring_for(it, design), it).items():
        P.append(PrintPart(f"ring_{k}", on_bed(s), 1, "frame", "top up; ornament prints best at 0.12 mm layers"))
    for q in ("SW", "SE", "NW", "NE"):
        P.append(PrintPart(f"grid_{q}", on_bed(frame.deck_quadrant(q)), 1, "deck", "flat, top up"))
    P.append(PrintPart("skin_quadrant", on_bed(skin_quadrant()), 4, "deck", "flat; light colour"))
    P.append(PrintPart("dark_tile", on_bed(dark_tile()), 32, "deck", "flat; dark colour"))
    for i, s in enumerate(frame.side_band_halves()):
        P.append(PrintPart(f"band_side_{i}", on_bed(s), 2, "deck", "flat; print one mirrored for the right side"))
    for i, s in enumerate(frame.tray_halves()):
        P.append(PrintPart(f"tray_{i}", on_bed(s), 2, "deck", "flat; print one mirrored for the back"))
    P.append(PrintPart("parking_dot", on_bed(parking_dot()), 16, "deck", "flat; dark colour"))
    for k, f in pieces.MAKERS.items():
        P.append(PrintPart(f"piece_{pieces.NAMES[k]}", on_bed(f()), pieces.COUNT[k], "pieces",
                           f"upright; pause at z {pieces.POCKET[1]:.1f} mm for the magnet; half in each colour"))
    if it == 1:
        P.append(PrintPart("foot", on_bed(frame.foot(it)), len(frame.FOOT_XY), "frame", "upright", (1,)))
    else:
        for i, s in enumerate(frame.rack_rail_bars()):
            P.append(PrintPart(f"rackrail_{i}", on_bed(s), 2, "gantry", "upright, teeth vertical; one mirrored", (2,)))
        P.append(PrintPart("y_stop", on_bed(frame.y_stop()), 2, "gantry", "one mirrored", (2,)))
        for i, s in enumerate(g.beam_segments()):
            P.append(PrintPart(f"beam_{i}", on_bed(s), 1, "gantry", "upright, rack teeth vertical", (2,)))
        P.append(PrintPart("shoe", on_bed(g.shoe_left(), (180, 0, 0)), 2, "gantry", "upside down, supports on; one mirrored", (2,)))
        P.append(PrintPart("keeper", on_bed(g.keeper()), 2, "gantry", "flat; one mirrored", (2,)))
        P.append(PrintPart("carriage", on_bed(g.carriage(), (180, 0, 0)), 1, "gantry", "upside down, supports on", (2,)))
        P.append(PrintPart("plunger", on_bed(g.plunger(), (180, 0, 0)), 1, "gantry", "cup down", (2,)))
        P.append(PrintPart("pinion_y", on_bed(g.pinion(hub=False)), 2, "gantry", "flat, 0.12 mm layers", (2,)))
        P.append(PrintPart("pinion_x", on_bed(g.pinion(hub=True)), 1, "gantry", "flat, 0.12 mm layers", (2,)))
        P.append(PrintPart("pin_4x30", on_bed(g.pin(30.0), (90, 0, 0)), 6, "gantry", "lying down", (2,)))
    return P


def aids():
    """Soldering aids and fit tests from printables.py (same for both boards)."""
    return [PrintPart("test_strip_4sq", on_bed(test_strip()), 1, "aids", "print first"),
            PrintPart("bend_comb", on_bed(bend_comb()), 1, "aids"),
            PrintPart("press_bar", on_bed(press_bar()), 1, "aids"),
            PrintPart("puck_pawn", on_bed(puck(20.0)), 1, "aids", "pause at z 3.8 mm for the magnet"),
            PrintPart("puck_king", on_bed(puck(28.0)), 1, "aids", "pause at z 3.8 mm for the magnet"),
            PrintPart("gantry_fit_test", on_bed(gantry_fit_test()), 1, "aids", "Iteration 2 only", (2,))]


def fits_bed(m):
    b = m.bounding_box()
    return (b[3] - b[0]) <= BED[0] and (b[4] - b[1]) <= BED[1] and (b[5] - b[2]) <= BED[2]


def save(m, path):
    mesh = m.to_mesh()
    tm = trimesh.Trimesh(vertices=np.asarray(mesh.vert_properties)[:, :3], faces=np.asarray(mesh.tri_verts), process=False)
    path.parent.mkdir(parents=True, exist_ok=True)
    tm.export(path)


def filament(it, design="plain"):
    rows = []
    for p in parts(it, design):
        rows.append((p.group, p.name, p.qty, round(p.grams(), 1), round(p.grams() * p.qty, 1)))
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--design", default="plain")
    ap.add_argument("--no-stl", action="store_true")
    a = ap.parse_args()
    root = OUT if a.design == "plain" else OUT / a.design
    for it in (1, 2):
        total = 0.0
        rows = []
        for p in parts(it, a.design):
            assert fits_bed(p.m), f"{p.name} does not fit the bed"
            if not a.no_stl:
                save(p.m, root / f"iteration{it}" / p.group / f"{p.name}_x{p.qty}.stl")
            rows.append([p.group, p.name, p.qty, f"{p.grams():.1f}", f"{p.grams() * p.qty:.1f}", p.note])
            total += p.grams() * p.qty
        (root / f"iteration{it}").mkdir(parents=True, exist_ok=True)
        with open(root / f"iteration{it}" / "filament.csv", "w", newline="") as f:
            w = csv.writer(f)
            w.writerow(["group", "part", "qty", "g_each", "g_total", "print note"])
            w.writerows(rows)
            w.writerow(["", "TOTAL", "", "", f"{total:.0f}", ""])
        print(f"Iteration {it} ({a.design}): {len(rows)} part files, about {total:.0f} g of PLA")
    if not a.no_stl and a.design == "plain":
        for p in aids():
            save(p.m, OUT / "aids" / f"{p.name}_x{p.qty}.stl")


if __name__ == "__main__":
    main()
