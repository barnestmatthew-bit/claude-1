import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFEN, toFEN, START_FEN, perft, makeMove, uciToMove, moveToUci, occupancyOf, sqIndex, status } from '../core/chess.js';
import { resolveMove, promptSteps, advanceSteps, isCastlingRookPrefix } from '../core/resolver.js';
import { BoardController, SETTLE_MS, CASTLE_SETTLE_MS } from '../core/controller.js';
import { findPath, planMove } from '../core/planner.js';
import { sqCenter, BASE } from '../core/geometry.js';

const KIWIPETE = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1';
const bit = (name) => 1n << BigInt(sqIndex(name));
const play = (pos, ...ucis) => ucis.reduce((p, u) => makeMove(p, uciToMove(p, u)), pos);

test('FEN round trip', () => {
  assert.equal(toFEN(parseFEN(START_FEN)), START_FEN);
  assert.equal(toFEN(parseFEN(KIWIPETE)), KIWIPETE);
});

test('perft: start position', () => {
  const p = parseFEN(START_FEN);
  assert.equal(perft(p, 1), 20);
  assert.equal(perft(p, 2), 400);
  assert.equal(perft(p, 3), 8902);
  assert.equal(perft(p, 4), 197281);
});

test('perft: kiwipete (castling, en passant, promotions, pins)', () => {
  const p = parseFEN(KIWIPETE);
  assert.equal(perft(p, 1), 48);
  assert.equal(perft(p, 2), 2039);
  assert.equal(perft(p, 3), 97862);
});

test('perft: position 3 (en passant edge cases)', () => {
  const p = parseFEN('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1');
  assert.equal(perft(p, 4), 43238);
});

test('mate and stalemate detection', () => {
  const mated = play(parseFEN(START_FEN), 'f2f3', 'e7e5', 'g2g4', 'd8h4');
  assert.deepEqual(status(mated), { over: true, result: '0-1', reason: 'checkmate' });
  assert.equal(status(parseFEN('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).reason, 'stalemate');
});

test('castling accepted as e1g1 and as king-takes-rook e1h1', () => {
  const p = parseFEN('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert.equal(uciToMove(p, 'e1g1').flag, 'K');
  assert.equal(uciToMove(p, 'e1h1').flag, 'K');
  assert.equal(moveToUci(uciToMove(p, 'e1a1')), 'e1c1');
});

// ---------- resolver ----------

test('resolve a normal move from occupancy', () => {
  const p = parseFEN(START_FEN);
  const occ = occupancyOf(p) & ~bit('e2') | bit('e4');
  assert.equal(moveToUci(resolveMove(p, occ, new Set([sqIndex('e2')]))), 'e2e4');
});

test('a capture only counts after the captured piece was lifted', () => {
  const p = play(parseFEN(START_FEN), 'e2e4', 'd7d5');
  const start = occupancyOf(p);
  // Player is holding the e4 pawn in the air: same occupancy as "exd5", but d5 was never lifted.
  const holding = start & ~bit('e4');
  assert.equal(resolveMove(p, holding, new Set([sqIndex('e4')])), null);
  // Now they lift d5, then put the pawn on d5.
  assert.equal(moveToUci(resolveMove(p, holding, new Set([sqIndex('e4'), sqIndex('d5')]))), 'e4d5');
});

test('en passant, castling and promotion', () => {
  const ep = play(parseFEN(START_FEN), 'e2e4', 'a7a6', 'e4e5', 'd7d5');
  const epOcc = occupancyOf(ep) & ~bit('e5') & ~bit('d5') | bit('d6');
  assert.equal(moveToUci(resolveMove(ep, epOcc, new Set([sqIndex('e5'), sqIndex('d5')]))), 'e5d6');

  const c = parseFEN('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  const castled = occupancyOf(c) & ~bit('e1') & ~bit('h1') | bit('g1') | bit('f1');
  assert.equal(resolveMove(c, castled, new Set([sqIndex('e1'), sqIndex('h1')])).flag, 'K');
  // Rook first: looks like Rf1, so the board waits longer.
  const rookFirst = resolveMove(c, occupancyOf(c) & ~bit('h1') | bit('f1'), new Set([sqIndex('h1')]));
  assert.equal(moveToUci(rookFirst), 'h1f1');
  assert.ok(isCastlingRookPrefix(c, rookFirst));

  const pr = parseFEN('8/4P3/8/8/8/8/k7/4K3 w - - 0 1');
  const promoted = occupancyOf(pr) & ~bit('e7') | bit('e8');
  assert.equal(moveToUci(resolveMove(pr, promoted, new Set([sqIndex('e7')]), 'q')), 'e7e8q');
  assert.equal(moveToUci(resolveMove(pr, promoted, new Set([sqIndex('e7')]), 'n')), 'e7e8n');
});

test('prompt steps for a capture advance in order', () => {
  const p = play(parseFEN(START_FEN), 'e2e4', 'd7d5');
  const m = uciToMove(p, 'e4d5');
  const steps = promptSteps(m);
  assert.deepEqual(steps.map((s) => s.kind), ['remove', 'lift', 'place']);
  let occ = occupancyOf(p);
  let i = advanceSteps(steps, 0, occ);
  assert.equal(i, 0);
  occ &= ~bit('d5'); i = advanceSteps(steps, i, occ); assert.equal(i, 1);
  occ &= ~bit('e4'); i = advanceSteps(steps, i, occ); assert.equal(i, 2);
  occ |= bit('d5'); i = advanceSteps(steps, i, occ); assert.equal(i, 3);
});

// ---------- controller ----------

function rig(opts = {}) {
  const sent = [], robots = [];
  const c = new BoardController(opts, { send: (u) => sent.push(u), robot: (p) => robots.push(p) });
  return { c, sent, robots };
}

test('controller: setup, my move, opponent move with LED prompts', () => {
  const { c, sent } = rig();
  let t = 0;
  c.startGame({ myColor: 'w' }, t);
  assert.equal(c.state, 'setup');
  const start = occupancyOf(parseFEN(START_FEN));
  c.setOccupancy(start, t += 10);
  assert.equal(c.state, 'myTurn');

  c.setOccupancy(start & ~bit('e2'), t += 100);
  c.setOccupancy(start & ~bit('e2') | bit('e4'), t += 400);
  c.tick(t += SETTLE_MS - 1);
  assert.deepEqual(sent, []);
  c.tick(t += 2);
  assert.deepEqual(sent, ['e2e4']);
  assert.equal(c.state, 'waiting');

  let occ = start & ~bit('e2') | bit('e4');
  c.opponentMove('e7e5', t += 10);
  assert.equal(c.state, 'prompt');
  // LEDs: file e (index 4) and rank 7 (index 8 + 6) light for "lift".
  assert.equal(c.leds[4], 'lift');
  assert.equal(c.leds[8 + 6], 'lift');
  occ &= ~bit('e7'); c.setOccupancy(occ, t += 500);
  assert.equal(c.leds[8 + 4], 'place');
  occ |= bit('e5'); c.setOccupancy(occ, t += 500);
  assert.equal(c.state, 'myTurn');
});

test('controller: rook-first castling waits so the king can follow', () => {
  const { c, sent } = rig();
  let t = 0;
  const fen = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1';
  c.startGame({ fen, myColor: 'w' }, t);
  let occ = occupancyOf(parseFEN(fen));
  c.setOccupancy(occ, t);
  occ = occ & ~bit('h1'); c.setOccupancy(occ, t += 100);
  occ |= bit('f1'); c.setOccupancy(occ, t += 300);
  c.tick(t += SETTLE_MS + 50);
  assert.deepEqual(sent, [], 'not committed after the normal settle time');
  occ &= ~bit('e1'); c.setOccupancy(occ, t += 300);
  occ |= bit('g1'); c.setOccupancy(occ, t += 300);
  c.tick(t += SETTLE_MS + 10);
  assert.deepEqual(sent, ['e1g1']);
});

test('controller: wrong square during opponent turn lights a fix prompt', () => {
  const { c } = rig();
  c.startGame({ myColor: 'b' }, 0);
  const start = occupancyOf(parseFEN(START_FEN));
  c.setOccupancy(start, 1);
  assert.equal(c.state, 'waiting');
  c.setOccupancy(start & ~bit('b8'), 2);
  assert.equal(c.leds[1], 'fix');
  assert.equal(c.leds[8 + 7], 'fix');
});

test('controller iteration 2: opponent move goes to the gantry', () => {
  const { c, robots } = rig({ iteration: 2 });
  c.startGame({ myColor: 'b' }, 0);
  const start = occupancyOf(parseFEN(START_FEN));
  c.setOccupancy(start, 1);
  c.opponentMove('g1f3', 2);
  assert.equal(c.state, 'robot');
  assert.equal(robots.length, 1);
  c.setOccupancy(start & ~bit('g1') | bit('f3'), 3);
  c.robotDone(4);
  assert.equal(c.state, 'myTurn');
});

// ---------- planner ----------

test('planner: knight development threads between the pawns', () => {
  const p = parseFEN(START_FEN);
  const world = { board: p.board.map((pc, sq) => (pc ? { id: sq, p: pc } : null)), slots: new Array(16).fill(null) };
  const plan = planMove(world, uciToMove(p, 'g1f3'));
  assert.ok(plan.ok);
  assert.ok(plan.ops[0].path.length >= 3, 'needs a detour, not a straight line');
});

test('planner: capture parks the captured piece first', () => {
  const p = play(parseFEN(START_FEN), 'e2e4', 'd7d5');
  const world = { board: p.board.map((pc, sq) => (pc ? { id: sq, p: pc } : null)), slots: new Array(16).fill(null) };
  const plan = planMove(world, uciToMove(p, 'e4d5'));
  assert.ok(plan.ok);
  assert.equal(plan.ops.length, 2);
  assert.ok(plan.ops[0].to.slot != null);
  assert.equal(plan.ops[1].to.sq, sqIndex('d5'));
});

test('planner: two big pieces side by side block a path between them', () => {
  // Queen squeezing between two rooks 50 mm apart: 14 + 13 + 1 > 25, so no gap.
  const a = sqCenter(sqIndex('d4')), b = sqCenter(sqIndex('e4'));
  const obstacles = [{ ...a, t: 'r' }, { ...b, t: 'r' }];
  const from = { x: 200, y: 175 - 25 * 3 }, to = { x: 200, y: 175 + 25 * 3 };
  const path = findPath(obstacles, 'q', from, to);
  assert.ok(path, 'goes around');
  assert.ok(path.length > 2);
  assert.ok(BASE.q / 2 + BASE.r / 2 + 1 > 25);
});
