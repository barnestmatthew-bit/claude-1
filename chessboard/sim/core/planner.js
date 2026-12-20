// Iteration 2 path planner: how the magnet carriage moves pieces without knocking others over.
//
// Pieces slide on a lattice with half-square spacing: square centres, the lines between squares and
// the corners. Every point a moving piece passes must keep its base at least MARGIN mm away from
// every other base. A* finds a route; then the route is straightened wherever a direct line is clear.
import { SQ, BASE, MARGIN, PARK_SLOTS, sqCenter, GANTRY_SPEED, MAGNET_TIME } from './geometry.js';
import { castleRook, typeOf } from './chess.js';

const STEP = SQ / 2;
const XS = Array.from({ length: 19 }, (_, i) => -STEP + STEP * i);   // -25 .. 425 (parking strips included)
const YS = Array.from({ length: 15 }, (_, j) => STEP + STEP * j);    // 25 .. 375
const EPS = 1e-6;

const radius = (t) => BASE[t] / 2;

function segDist(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
}

function makeClear(obstacles, movingType) {
  const rm = radius(movingType);
  return (a, b = a) => obstacles.every((o) => segDist(o, a, b) + EPS >= rm + radius(o.t) + MARGIN);
}

// Route for one piece from `start` to `goal` (both on the lattice). Returns points or null.
export function findPath(obstacles, movingType, start, goal) {
  const clear = makeClear(obstacles, movingType);
  if (clear(start, goal)) return [start, goal];
  const key = (i, j) => i * 100 + j;
  const idx = (p) => [Math.round((p.x - XS[0]) / STEP), Math.round((p.y - YS[0]) / STEP)];
  const pt = (i, j) => ({ x: XS[i], y: YS[j] });
  const [si, sj] = idx(start), [gi, gj] = idx(goal);
  const h = (i, j) => Math.hypot(XS[i] - XS[gi], YS[j] - YS[gj]);
  const g = new Map([[key(si, sj), 0]]), came = new Map();
  const open = [[h(si, sj), si, sj]];
  const closed = new Set();
  while (open.length) {
    open.sort((a, b) => a[0] - b[0]);
    const [, i, j] = open.shift();
    const k = key(i, j);
    if (closed.has(k)) continue;
    closed.add(k);
    if (i === gi && j === gj) {
      const path = [pt(i, j)];
      let c = k;
      while (came.has(c)) { c = came.get(c); path.unshift(pt(Math.floor(c / 100), c % 100)); }
      return straighten(path, clear);
    }
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue;
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= XS.length || nj >= YS.length) continue;
      const nk = key(ni, nj);
      if (closed.has(nk)) continue;
      if (!clear(pt(i, j), pt(ni, nj))) continue;
      const cost = g.get(k) + Math.hypot(di, dj) * STEP;
      if (cost < (g.get(nk) ?? Infinity)) {
        g.set(nk, cost); came.set(nk, k);
        open.push([cost + h(ni, nj), ni, nj]);
      }
    }
  }
  return null;
}

function straighten(path, clear) {
  const out = [path[0]];
  let i = 0;
  while (i < path.length - 1) {
    let j = path.length - 1;
    while (j > i + 1 && !clear(path[i], path[j])) j--;
    out.push(path[j]);
    i = j;
  }
  return out;
}

export const pathLength = (path) => path.reduce((s, p, i) => (i ? s + Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y) : 0), 0);

// world: { board: Array(64) of {id, p} | null, slots: Array(16) of {id, p} | null }
// (p is the FEN letter of the physical piece.)
// Returns { ok, ops, seconds, swap } where each op moves one piece:
//   { pieceId, p, from: {x,y,sq?|slot?}, to: {x,y,sq?|slot?}, path }
// If some piece cannot be moved safely, ok is false and the board falls back to LED prompts.
export function planMove(world, move, carriage = { x: 0, y: 0 }) {
  const w = { board: world.board.slice(), slots: world.slots.slice() };
  const ops = [];
  let swap = null;

  const obstaclesExcept = (id) => {
    const out = [];
    w.board.forEach((pc, sq) => { if (pc && pc.id !== id) out.push({ ...sqCenter(sq), t: typeOf(pc.p) }); });
    w.slots.forEach((pc, s) => { if (pc && pc.id !== id) out.push({ x: PARK_SLOTS[s].x, y: PARK_SLOTS[s].y, t: typeOf(pc.p) }); });
    return out;
  };

  const moveOp = (fromLoc, toLoc) => {
    const pc = fromLoc.sq != null ? w.board[fromLoc.sq] : w.slots[fromLoc.slot];
    if (!pc) return false;
    const a = fromLoc.sq != null ? sqCenter(fromLoc.sq) : PARK_SLOTS[fromLoc.slot];
    const b = toLoc.sq != null ? sqCenter(toLoc.sq) : PARK_SLOTS[toLoc.slot];
    const path = findPath(obstaclesExcept(pc.id), typeOf(pc.p), { x: a.x, y: a.y }, { x: b.x, y: b.y });
    if (!path) return false;
    if (fromLoc.sq != null) w.board[fromLoc.sq] = null; else w.slots[fromLoc.slot] = null;
    if (toLoc.sq != null) w.board[toLoc.sq] = pc; else w.slots[toLoc.slot] = pc;
    ops.push({ pieceId: pc.id, p: pc.p, from: { ...fromLoc, x: a.x, y: a.y }, to: { ...toLoc, x: b.x, y: b.y }, path });
    return true;
  };

  const park = (sq) => {
    const c = sqCenter(sq);
    const free = PARK_SLOTS.filter((s) => !w.slots[s.id]).sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y));
    for (const s of free) if (moveOp({ sq }, { slot: s.id })) return true;
    return false;
  };

  let ok = true;
  if (move.flag === 'K' || move.flag === 'Q') {
    const rk = castleRook(move);
    ok = moveOp({ sq: move.from }, { sq: move.to }) && moveOp({ sq: rk.from }, { sq: rk.to });
  } else {
    if (move.captured) ok = park(move.flag === 'ep' ? move.capSq : move.to);
    if (ok && move.promo) {
      // Promotion: use a parked piece of the right kind if there is one; otherwise move the pawn
      // and ask for a swap (the sensors can't tell a pawn from a queen).
      const want = move.promo;
      const slot = w.slots.findIndex((pc) => pc && pc.p === want);
      if (slot >= 0) ok = park(move.from) && moveOp({ slot }, { sq: move.to });
      else { ok = moveOp({ sq: move.from }, { sq: move.to }); swap = { sq: move.to, p: want }; }
    } else if (ok) {
      ok = moveOp({ sq: move.from }, { sq: move.to });
    }
  }
  if (!ok) return { ok: false, ops: [], seconds: 0, swap: null };

  // Time: travel to each piece with the magnet down, carry it, drop it.
  let t = 0, cur = carriage;
  for (const op of ops) {
    t += Math.hypot(op.from.x - cur.x, op.from.y - cur.y) / GANTRY_SPEED + MAGNET_TIME;
    t += pathLength(op.path) / GANTRY_SPEED + MAGNET_TIME;
    cur = op.to;
  }
  return { ok: true, ops, seconds: t, swap };
}

