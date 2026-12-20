// Occupancy -> move, and opponent move -> LED steps. Port of chessboard/sim/core/resolver.js.
#pragma once
#include "chess.h"

namespace rcb {

// The move the player made, or false if the occupancy matches no legal move yet.
//   lifted: squares occupied at the start of the turn that have been seen empty since.
//   promoTo: 'q', 'r', 'b' or 'n'.
bool resolveMove(const Position& pos, uint64_t occNow, uint64_t lifted, char promoTo, Move& out);

// A rook move that is also the first half of castling (rook moved before the king).
bool isCastlingRookPrefix(const Position& pos, const Move& m);

enum StepKind : uint8_t { STEP_REMOVE, STEP_LIFT, STEP_PLACE };
struct Step {
  StepKind kind;
  int8_t sq;
  char promo;  // for the final place step of a promotion
};

// Up to 4 steps to play the opponent's move on the physical board.
int promptSteps(const Move& m, Step out[4]);
int advanceSteps(const Step* steps, int count, int index, uint64_t occ);

// Squares whose occupancy differs from `expected`, ignoring `ignore`.
inline uint64_t wrongSquares(uint64_t occ, uint64_t expected, uint64_t ignore = 0) { return (occ ^ expected) & ~ignore; }

}  // namespace rcb
