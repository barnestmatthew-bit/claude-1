# CAD

Every printed part of both boards, modelled in Python with [manifold3d](https://github.com/elalish/manifold), checked
by tests, and exported as STLs that fit the Bambu Lab P1S (256 × 256 bed). Units: mm.

```
pip install manifold3d trimesh numpy pytest
cd chessboard/cad
python build.py                      # STLs into stl/, plus a filament.csv per iteration
python build.py --design regency     # ornate ring + walls (also: deco, alhambra) into stl/<design>/
python prices.py                     # rewrites ../PRICES.md from the filament numbers
python -m pytest tests               # 243 checks, about 10 s
```

## Files

| File | What's in it |
|---|---|
| `layout.py` | Every shared dimension: plan (square 584 × 584 frame, 500 × 500 deck), heights, gantry levels, home position |
| `frame.py` | Walls, frame ring (8 segments), deck bands and trays, grid edge tabs, rack-and-rail bars, Y stops, Iteration 1 feet |
| `gantry.py` | Beam (3 half-lapped segments), shoes with keepers and electronics trays, carriage, magnet plunger, pinions, pins |
| `pieces.py` | The 6 piece shapes with sealed magnet pockets |
| `designs.py` | The three ornate finishes: `regency`, `deco`, `alhambra` |
| `printables.py` | Sensor grid quadrants, skins and tiles, soldering aids, test strip, magnet pucks, gantry fit test |
| `vendor.py` | Envelopes of the bought parts (28BYJ-48, SG90, ULN2003 board, breadboard, magnet) for the clearance tests |
| `assembly.py` | Both boards assembled, with the gantry anywhere and the magnet at any height |
| `build.py` | Lays each part flat for printing, writes the STLs and the filament estimate |
| `prices.py` | Writes `../PRICES.md` |
| `tests/` | What's checked: see `../DESIGN.md` §3.7 |

## STLs

`stl/aids/`: print these first: test strip (reed offsets 0/3/5/7 mm), magnet pucks, bend comb, press bar, gantry fit
test.

`stl/iteration1/` and `stl/iteration2/`, each split into `frame/`, `deck/`, `pieces/` (and `gantry/`). File names end
in how many to print (`_x4`). `filament.csv` lists every part with its grams and a print note, such as orientation,
"one mirrored", or the pause height for magnets.

| Group | Print |
|---|---|
| Deck: grid quadrants | PLA, 15% infill, 3 walls, flat |
| Deck: skins, tiles, bands, trays, dots | Light and dark PLA, **ironing on**, flat, top up |
| Frame: walls | Upright as modelled; one of each side mirrored |
| Frame: ring segments | Top up; 0.12 mm layers for an ornate design |
| Pieces | Upright; **pause at z 3.8 mm**, drop the 10×3 magnet in north-up, resume |
| Gantry: rack-and-rail bars, beam | Upright, so the teeth are vertical prisms |
| Gantry: shoes, carriage | Upside down, supports on |
| Gantry: pinions | Flat, 0.12 mm layers, 100% infill |

The ornate STLs aren't committed (about 20 MB per design): run `build.py --design NAME`.

After the test strip shows which reed offset trips cleanly, set `REED_OFFSET` at the top of `printables.py` (default
5 mm) and run `build.py` again.

## Before you print the gantry

The tests prove the parts fit each other at nominal size. Print `gantry_fit_test` and one wall joint first to check
your printer's tolerances (sliding fits use 0.15 mm a side), and measure your motors and servo against `vendor.py`.
