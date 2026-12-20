// Minimal legal-move chess engine. Written to be ported to the ESP32 firmware (C++),
// so it avoids anything clever: a 64-entry array, square = rank * 8 + file, a1 = 0, h8 = 63.
// Pieces are FEN letters: uppercase white (PNBRQK), lowercase black.

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const fileOf = (sq) => sq & 7;
export const rankOf = (sq) => sq >> 3;
export const sqName = (sq) => 'abcdefgh'[sq & 7] + ((sq >> 3) + 1);
export const sqIndex = (name) => (name.charCodeAt(0) - 97) + (name.charCodeAt(1) - 49) * 8;
export const colorOf = (p) => (p ? (p === p.toUpperCase() ? 'w' : 'b') : null);
export const typeOf = (p) => (p ? p.toLowerCase() : null);
const other = (c) => (c === 'w' ? 'b' : 'w');

export function parseFEN(fen) {
  const [placement, turn, castling, ep, half, full] = fen.trim().split(/\s+/);
  const board = new Array(64).fill(null);
  const rows = placement.split('/');
  if (rows.length !== 8) throw new Error('Bad FEN: ' + fen);
  rows.forEach((row, i) => {
    const rank = 7 - i;
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) file += +ch;
      else board[rank * 8 + file++] = ch;
    }
  });
  return {
    board,
    turn: turn || 'w',
    castling: castling && castling !== '-' ? castling : '',
    ep: ep && ep !== '-' ? sqIndex(ep) : -1,
    half: +(half || 0),
    full: +(full || 1),
  };
}

export function toFEN(pos) {
  const rows = [];
  for (let r = 7; r >= 0; r--) {
    let row = '', empty = 0;
    for (let f = 0; f < 8; f++) {
      const p = pos.board[r * 8 + f];
      if (!p) empty++;
      else { if (empty) row += empty; empty = 0; row += p; }
    }
    if (empty) row += empty;
    rows.push(row);
  }
  return `${rows.join('/')} ${pos.turn} ${pos.castling || '-'} ${pos.ep >= 0 ? sqName(pos.ep) : '-'} ${pos.half} ${pos.full}`;
}

const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const ROOK_DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP_DIRS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

const at = (f, r) => (f >= 0 && f < 8 && r >= 0 && r < 8 ? r * 8 + f : -1);

export function isAttacked(pos, sq, by) {
  const b = pos.board, f = fileOf(sq), r = rankOf(sq);
  const is = (s, t) => s >= 0 && b[s] && colorOf(b[s]) === by && typeOf(b[s]) === t;
  // Pawns attack diagonally forward, so look backward from the target.
  const pr = by === 'w' ? r - 1 : r + 1;
  if (is(at(f - 1, pr), 'p') || is(at(f + 1, pr), 'p')) return true;
  for (const [df, dr] of KNIGHT) if (is(at(f + df, r + dr), 'n')) return true;
  for (const [df, dr] of KING) if (is(at(f + df, r + dr), 'k')) return true;
  const slide = (dirs, types) => {
    for (const [df, dr] of dirs) {
      for (let k = 1; ; k++) {
        const s = at(f + df * k, r + dr * k);
        if (s < 0) break;
        if (b[s]) {
          if (colorOf(b[s]) === by && types.includes(typeOf(b[s]))) return true;
          break;
        }
      }
    }
    return false;
  };
  return slide(ROOK_DIRS, 'rq') || slide(BISHOP_DIRS, 'bq');
}

export const kingSquare = (pos, c) => pos.board.findIndex((p) => p === (c === 'w' ? 'K' : 'k'));
export const inCheck = (pos, c = pos.turn) => isAttacked(pos, kingSquare(pos, c), other(c));

// Move: { from, to, piece, captured, capSq, promo, flag }
// flag: 'n' normal, 'd' double pawn push, 'ep' en passant, 'K' castle king side, 'Q' castle queen side.
export function pseudoMoves(pos) {
  const out = [], b = pos.board, us = pos.turn, them = other(us);
  const add = (from, to, extra = {}) => {
    const captured = extra.flag === 'ep' ? b[extra.capSq] : b[to];
    out.push({ from, to, piece: b[from], captured: captured || null, capSq: extra.capSq ?? (b[to] ? to : -1), promo: null, flag: 'n', ...extra });
  };
  for (let sq = 0; sq < 64; sq++) {
    const p = b[sq];
    if (!p || colorOf(p) !== us) continue;
    const f = fileOf(sq), r = rankOf(sq), t = typeOf(p);
    if (t === 'p') {
      const dir = us === 'w' ? 1 : -1, startRank = us === 'w' ? 1 : 6, lastRank = us === 'w' ? 7 : 0;
      const pushPromo = (to, extra = {}) => {
        if (rankOf(to) === lastRank) for (const pr of 'qrbn') add(sq, to, { ...extra, promo: us === 'w' ? pr.toUpperCase() : pr });
        else add(sq, to, extra);
      };
      const one = at(f, r + dir);
      if (one >= 0 && !b[one]) {
        pushPromo(one);
        const two = at(f, r + 2 * dir);
        if (r === startRank && !b[two]) add(sq, two, { flag: 'd' });
      }
      for (const df of [-1, 1]) {
        const to = at(f + df, r + dir);
        if (to < 0) continue;
        if (b[to] && colorOf(b[to]) === them) pushPromo(to);
        else if (to === pos.ep) add(sq, to, { flag: 'ep', capSq: at(f + df, r) });
      }
    } else if (t === 'n' || t === 'k') {
      for (const [df, dr] of t === 'n' ? KNIGHT : KING) {
        const to = at(f + df, r + dr);
        if (to >= 0 && colorOf(b[to]) !== us) add(sq, to);
      }
      if (t === 'k') {
        const home = us === 'w' ? 4 : 60;
        const [kc, qc] = us === 'w' ? ['K', 'Q'] : ['k', 'q'];
        if (sq === home && !inCheck(pos, us)) {
          if (pos.castling.includes(kc) && !b[home + 1] && !b[home + 2] && b[home + 3] === (us === 'w' ? 'R' : 'r') &&
            !isAttacked(pos, home + 1, them) && !isAttacked(pos, home + 2, them)) add(sq, home + 2, { flag: 'K' });
          if (pos.castling.includes(qc) && !b[home - 1] && !b[home - 2] && !b[home - 3] && b[home - 4] === (us === 'w' ? 'R' : 'r') &&
            !isAttacked(pos, home - 1, them) && !isAttacked(pos, home - 2, them)) add(sq, home - 2, { flag: 'Q' });
        }
      }
    } else {
      const dirs = t === 'r' ? ROOK_DIRS : t === 'b' ? BISHOP_DIRS : [...ROOK_DIRS, ...BISHOP_DIRS];
      for (const [df, dr] of dirs) {
        for (let k = 1; ; k++) {
          const to = at(f + df * k, r + dr * k);
          if (to < 0) break;
          if (b[to]) { if (colorOf(b[to]) === them) add(sq, to); break; }
          add(sq, to);
        }
      }
    }
  }
  return out;
}

// For castling: where the rook starts and ends.
export function castleRook(move) {
  const home = move.from;
  return move.flag === 'K' ? { from: home + 3, to: home + 1 } : { from: home - 4, to: home - 1 };
}

export function makeMove(pos, m) {
  const b = pos.board.slice();
  const us = pos.turn;
  b[m.to] = m.promo || b[m.from];
  b[m.from] = null;
  if (m.flag === 'ep') b[m.capSq] = null;
  if (m.flag === 'K' || m.flag === 'Q') {
    const rk = castleRook(m);
    b[rk.to] = b[rk.from];
    b[rk.from] = null;
  }
  let castling = pos.castling;
  const strip = (chars) => { for (const c of chars) castling = castling.replace(c, ''); };
  if (typeOf(m.piece) === 'k') strip(us === 'w' ? 'KQ' : 'kq');
  for (const s of [m.from, m.to]) {
    if (s === 0) strip('Q');
    if (s === 7) strip('K');
    if (s === 56) strip('q');
    if (s === 63) strip('k');
  }
  return {
    board: b,
    turn: other(us),
    castling,
    ep: m.flag === 'd' ? (m.from + m.to) / 2 : -1,
    half: typeOf(m.piece) === 'p' || m.captured ? 0 : pos.half + 1,
    full: us === 'b' ? pos.full + 1 : pos.full,
  };
}

export function legalMoves(pos) {
  return pseudoMoves(pos).filter((m) => !inCheck(makeMove(pos, m), pos.turn));
}

export const moveToUci = (m) => sqName(m.from) + sqName(m.to) + (m.promo ? m.promo.toLowerCase() : '');

// Accepts standard UCI ("e1g1") and king-takes-rook castling ("e1h1"), as some servers send it.
export function uciToMove(pos, uci) {
  const from = sqIndex(uci.slice(0, 2));
  let to = sqIndex(uci.slice(2, 4));
  const promo = uci[4] || null;
  const piece = pos.board[from];
  if (typeOf(piece) === 'k' && pos.board[to] && colorOf(pos.board[to]) === colorOf(piece) && typeOf(pos.board[to]) === 'r') {
    to = to > from ? from + 2 : from - 2;
  }
  return legalMoves(pos).find((m) => m.from === from && m.to === to &&
    (m.promo ? promo && m.promo.toLowerCase() === promo : !promo)) || null;
}

export function status(pos) {
  const moves = legalMoves(pos);
  if (!moves.length) return inCheck(pos) ? { over: true, result: pos.turn === 'w' ? '0-1' : '1-0', reason: 'checkmate' } : { over: true, result: '1/2-1/2', reason: 'stalemate' };
  if (pos.half >= 100) return { over: true, result: '1/2-1/2', reason: 'fifty-move rule' };
  const rest = pos.board.filter((p) => p && typeOf(p) !== 'k').map(typeOf);
  if (rest.length === 0 || (rest.length === 1 && 'nb'.includes(rest[0]))) return { over: true, result: '1/2-1/2', reason: 'insufficient material' };
  return { over: false };
}

export function perft(pos, depth) {
  if (depth === 0) return 1;
  let n = 0;
  for (const m of legalMoves(pos)) n += depth === 1 ? 1 : perft(makeMove(pos, m), depth - 1);
  return n;
}

// Occupancy: what the reed-switch matrix can see. A BigInt with bit `sq` set when a piece stands there.
export function occupancyOf(pos) {
  let occ = 0n;
  for (let sq = 0; sq < 64; sq++) if (pos.board[sq]) occ |= 1n << BigInt(sq);
  return occ;
}
export const occHas = (occ, sq) => ((occ >> BigInt(sq)) & 1n) === 1n;
export function occSquares(occ) {
  const out = [];
  for (let sq = 0; sq < 64; sq++) if (occHas(occ, sq)) out.push(sq);
  return out;
}
