"""Every shared dimension of the board, in one place. Units: mm.

Plan coordinates match the simulator (sim/core/geometry.js): origin at the outer corner of square a1, x toward the h-file,
y toward rank 8. z is measured up from the table.

The board is square:

    -92                -50   0                      400  450                 492
     +--------------------------------------------------------------------------+  492  frame ring (42 mm, ornate)
     |                  +-------------------------------+                       |  450
     |                  |        back capture tray       |                      |
     |                  |----+--------------------+-----|                       |  400
     |                  | P  |                    |  P  |  P = gantry parking   |
     |                  | a  |     8 x 8 board    |  a  |      pockets (8 + 8)  |
     |                  | r  |                    |  r  |                       |
     |                  | k  |                    |  k  |                       |
     |                  |----+--------------------+-----|                       |    0
     |                  |       front capture tray       |                      |
     |                  +-------------------------------+                       |  -50
     +--------------------------------------------------------------------------+  -92
"""

import math

# ---- plan ----
SQ = 50.0
BOARD = 8 * SQ
DECK = (-50.0, 450.0)          # the 500 x 500 top: board plus a 50 mm band all round
FRAME = (-92.0, 492.0)         # outside of the ring and the base walls: 584 x 584
FRAME_R = 18.0                 # outside corner radius
RING_W = DECK[0] - FRAME[0]    # 42
WALL_T = 6.0
WALL_IN = FRAME[0] + WALL_T    # inner face of the left wall: -86 (right wall: 486)

BASE = {"p": 20.0, "n": 26.0, "b": 26.0, "r": 26.0, "q": 28.0, "k": 28.0}
HEIGHT = {"p": 46.0, "n": 58.0, "b": 64.0, "r": 50.0, "q": 76.0, "k": 84.0}
PARK_X = (-SQ / 2, BOARD + SQ / 2)
TRAY_Y = (-SQ / 2, BOARD + SQ / 2)   # capture trays (front for white's captures, back for black's)


def sq_xy(sq):
    return SQ / 2 + SQ * (sq % 8), SQ / 2 + SQ * (sq // 8)


def park_xy(slot):
    return PARK_X[slot // 8], SQ / 2 + SQ * (slot % 8)


# ---- heights ----
GRID_T = 2.8
SKIN_T = 1.2
DECK_T = GRID_T + SKIN_T       # 4.0: every part of the top is this thick, so its underside is one flat plane
LEDGE_T = 3.0                  # the ring's inner ledge that carries the deck's edge
LEDGE_W = 4.0
BASE_H = {1: 12.0, 2: 68.0}    # base wall height per iteration


def zd(it):
    """Underside of the deck."""
    return BASE_H[it] + LEDGE_T


# ---- LEDs (Iteration 1 only) and status light ----
LED_FILE_Y = FRAME[0] + RING_W / 2     # -71: 8 file LEDs along the front band of the ring
LED_RANK_X = FRAME[0] + RING_W / 2     # -71: 8 rank LEDs along the left band
STATUS_XY = (LED_RANK_X, LED_FILE_Y)   # Iteration 2: one light pipe in the front-left corner

# ---- gantry (Iteration 2). z values are relative to the deck underside (z = zd(2) + dz) ----
MOD = 1.0
PINION_Z = 24
PINION_R = MOD * PINION_Z / 2          # 12
RACK_Y0 = -41.0                        # tooth phase origin of the Y racks
Y_RACK_PITCH_X = WALL_IN + 5.0         # -81: pitch line of the left Y rack
Y_SHAFT_X = Y_RACK_PITCH_X + PINION_R  # -69: Y pinion axis (left side)
BEAM_Y_OFF = 26.0                      # beam centre line sits this far behind (+y) the magnet
BEAM_X = (-59.2, 459.2)                # 518.4 = 3 x 55 pi: segment joints keep the X rack in phase
BEAM_W, BEAM_DZ = 20.0, (-27.0, -9.0)  # beam section: 20 wide, z -27..-9
X_RACK_PITCH_DY = 11.25                # X rack pitch line behind the beam centre line
X_SHAFT_DY = X_RACK_PITCH_DY + PINION_R  # 23.25
CAR_HALF = 22.0                        # carriage half width in x
SHOE_IN = 49.0                         # shoes end 49 mm outside the board edge (x = -49 and 449)
MAGNET_UP_DZ = -0.5                    # top of the magnet cup when raised (0.5 mm felt reaches the deck)
MAGNET_STROKE = 10.0

# Where the magnet must be able to go: 64 squares, 16 parking pockets, and a 3 mm wiggle on board squares.
MAG_X = (PARK_X[0], PARK_X[1])
MAG_Y = (SQ / 2, BOARD - SQ / 2)
HOME_MAG = (-SHOE_IN + CAR_HALF, 12.0)  # magnet after homing: carriage against the left shoe posts, shoes on the stops

BED = (256.0, 256.0, 256.0)            # Bambu Lab P1S build volume


def steps_per_mm():
    return 4096.0 / (math.pi * MOD * PINION_Z)
