// Turns what the reed switches see into chess moves, and turns an opponent's move into
// step-by-step prompts for the 16 edge LEDs. Pure functions: easy to unit test and to port.
import { legalMoves, makeMove, occupancyOf, occHas, castleRook, typeOf } from './chess.js';

// Find the move the player made.
//   occNow:  occupancy the sensors report now (BigInt)
//   lifted:  Set of squares that were occupied at the start of the turn and have been seen empty since
//   promoTo: piece type to promote to ('q', 'r', 'b' or 'n')
// Returns the move, or null if the occupancy matches no legal move (yet).
export function resolveMove(pos, occNow, lifted, promoTo = 'q') {
  const matches = legalMoves(pos).filter((m) => {
    if (occupancyOf(makeMove(pos, m)) !== occNow) return false;
    // A capture leaves the target square occupied, so its occupancy looks exactly like
    // "the capturing piece is still in your hand". Only accept it once the captured
    // piece has actually been lifted off its square.
    if (m.captured && m.flag !== 'ep' && !lifted.has(m.to)) return false;
    if (m.promo && typeOf(m.promo) !== promoTo) return false;
    return true;
  });
  return matches.length === 1 ? matches[0] : null;
}

// A rook move that is also the first half of castling (rook moved first, by mistake).
// The board waits longer before committing such a move, so the king can still follow.
export function isCastlingRookPrefix(pos, move) {
  if (typeOf(move.piece) !== 'r') return false;
  return legalMoves(pos).some((m) => (m.flag === 'K' || m.flag === 'Q') &&
    castleRook(m).from === move.from && castleRook(m).to === move.to);
}

// Step-by-step instructions to play the opponent's move on your physical board.
// Each step: { kind: 'remove' | 'lift' | 'place', sq }.
//   remove = take this piece off the board
//   lift   = pick up the piece that moves
//   place  = put it down here
export function promptSteps(move) {
  const s = [];
  if (move.flag === 'K' || move.flag === 'Q') {
    const rk = castleRook(move);
    s.push({ kind: 'lift', sq: move.from }, { kind: 'place', sq: move.to }, { kind: 'lift', sq: rk.from }, { kind: 'place', sq: rk.to });
  } else if (move.flag === 'ep') {
    s.push({ kind: 'remove', sq: move.capSq }, { kind: 'lift', sq: move.from }, { kind: 'place', sq: move.to });
  } else {
    if (move.captured) s.push({ kind: 'remove', sq: move.to });
    s.push({ kind: 'lift', sq: move.from }, { kind: 'place', sq: move.to, promo: move.promo || null });
  }
  return s;
}

const stepDone = (step, occ) => (step.kind === 'place' ? occHas(occ, step.sq) : !occHas(occ, step.sq));

// Advance through the steps. `index` only moves forward, so a square that is empty
// again later (e.g. the capture square before the piece lands) doesn't undo a step.
export function advanceSteps(steps, index, occ) {
  while (index < steps.length && stepDone(steps[index], occ)) index++;
  return index;
}

// Squares whose occupancy is wrong compared to `expected`, ignoring squares in `ignore`.
export function wrongSquares(occ, expected, ignore = new Set()) {
  const out = [];
  const diff = occ ^ expected;
  for (let sq = 0; sq < 64; sq++) if (occHas(diff, sq) && !ignore.has(sq)) out.push(sq);
  return out;
}
