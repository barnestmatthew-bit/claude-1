// Physical dimensions in millimetres. Shared by the simulator, the planner and the 3D mockup,
// and they match chessboard/DESIGN.md. Origin = outer corner of square a1, x toward h, y toward rank 8.
export const SQ = 50;                 // square size
export const BOARD = SQ * 8;          // 400 mm playing area

// Piece bases (diameter). The pawn is smaller so bigger pieces can slip between two pawns.
export const BASE = { p: 20, n: 26, b: 26, r: 26, q: 28, k: 28 };
export const HEIGHT = { p: 46, n: 58, b: 64, r: 50, q: 76, k: 84 };
export const MARGIN = 1;              // clearance (each side) kept between bases while the gantry moves a piece

// Parking strips for captured pieces, one column of 8 pockets on each side of the board.
export const PARK_X = [-SQ / 2, BOARD + SQ / 2];  // centre lines
export const PARK_SLOTS = PARK_X.flatMap((x, side) =>
  Array.from({ length: 8 }, (_, i) => ({ id: side * 8 + i, x, y: SQ / 2 + SQ * i })));

// The square board (cad/layout.py has the same numbers): a 500 x 500 deck - the board plus a 50 mm band all round,
// parking pockets left and right, capture trays front and back - inside a 42 mm frame ring: 584 x 584 overall.
export const DECK = { x0: -50, x1: BOARD + 50, y0: -50, y1: BOARD + 50 };
export const FRAME = { x0: -92, x1: BOARD + 92, y0: -92, y1: BOARD + 92, radius: 18 };
export const TRAY_Y = [-SQ / 2, BOARD + SQ / 2];   // capture trays (hand captures), centre lines
export const LED_FILE_Y = -71;        // Iteration 1: 8 LEDs in the ring's front band, one under each file
export const LED_RANK_X = -71;        // and 8 in the left band, one beside each rank

export const sqCenter = (sq) => ({ x: SQ / 2 + SQ * (sq & 7), y: SQ / 2 + SQ * (sq >> 3) });

// Gantry: 28BYJ-48 steppers through a 24-tooth module-1 printed pinion. ~18 mm/s is a safe real speed.
export const GANTRY_SPEED = 18;       // mm per second
export const MAGNET_TIME = 0.6;       // seconds for the servo to raise or drop the magnet
