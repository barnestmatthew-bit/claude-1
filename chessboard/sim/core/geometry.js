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

// Printed frame and the 16 edge LEDs.
export const FRAME = { x0: -92, x1: BOARD + 92, y0: -40, y1: BOARD + 14, radius: 18 };
export const LED_FILE_Y = -15;        // 8 LEDs under the files, on the near edge
export const LED_RANK_X = -66;        // 8 LEDs beside the ranks, on the left edge

export const sqCenter = (sq) => ({ x: SQ / 2 + SQ * (sq & 7), y: SQ / 2 + SQ * (sq >> 3) });

// Gantry: 28BYJ-48 steppers through a 20 mm printed pinion. ~18 mm/s is a safe real speed.
export const GANTRY_SPEED = 18;       // mm per second
export const MAGNET_TIME = 0.6;       // seconds for the servo to raise or drop the magnet
