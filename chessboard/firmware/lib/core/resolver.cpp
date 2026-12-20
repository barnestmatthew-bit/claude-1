#include "resolver.h"

namespace rcb {

bool resolveMove(const Position& pos, uint64_t occNow, uint64_t lifted, char promoTo, Move& out) {
  Move moves[MAX_MOVES];
  int n = legalMoves(pos, moves), found = 0;
  for (int i = 0; i < n; i++) {
    const Move& m = moves[i];
    if (occupancyOf(makeMove(pos, m)) != occNow) continue;
    // A capture looks exactly like "the capturing piece is still in your hand" until the
    // captured piece has actually been lifted off its square.
    if (m.captured && m.flag != FLAG_EP && !occHas(lifted, m.to)) continue;
    if (m.promo && typeOf(m.promo) != promoTo) continue;
    out = m;
    found++;
  }
  return found == 1;
}

bool isCastlingRookPrefix(const Position& pos, const Move& move) {
  if (typeOf(move.piece) != 'r') return false;
  Move moves[MAX_MOVES];
  int n = legalMoves(pos, moves);
  for (int i = 0; i < n; i++) {
    if (!moves[i].isCastle()) continue;
    int rf, rt;
    castleRook(moves[i], rf, rt);
    if (rf == move.from && rt == move.to) return true;
  }
  return false;
}

int promptSteps(const Move& m, Step out[4]) {
  int n = 0;
  auto add = [&](StepKind k, int sq, char promo = 0) { out[n++] = Step{k, int8_t(sq), promo}; };
  if (m.isCastle()) {
    int rf, rt;
    castleRook(m, rf, rt);
    add(STEP_LIFT, m.from); add(STEP_PLACE, m.to); add(STEP_LIFT, rf); add(STEP_PLACE, rt);
  } else if (m.flag == FLAG_EP) {
    add(STEP_REMOVE, m.capSq); add(STEP_LIFT, m.from); add(STEP_PLACE, m.to);
  } else {
    if (m.captured) add(STEP_REMOVE, m.to);
    add(STEP_LIFT, m.from);
    add(STEP_PLACE, m.to, m.promo);
  }
  return n;
}

int advanceSteps(const Step* steps, int count, int index, uint64_t occ) {
  while (index < count) {
    const Step& s = steps[index];
    bool done = s.kind == STEP_PLACE ? occHas(occ, s.sq) : !occHas(occ, s.sq);
    if (!done) break;
    index++;
  }
  return index;
}

}  // namespace rcb
