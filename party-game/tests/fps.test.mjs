import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const DIR = process.env.GAME_DIR || 'public';
const has = existsSync(new URL(`../${DIR}/games/fps-rules.js`, import.meta.url));
const skip = has ? {} : { skip: 'no Paint Blasters in this copy' };
const F = has ? await import(`../${DIR}/games/fps-rules.js`) : null;

function game(n = 2) {
  const g = F.createFps(() => 0.5);
  for (let i = 1; i <= n; i++) F.addPlayer(g, i, 'P' + i, ['#ff0000', '#0000ff', '#00ff00', '#ffff00'][i - 1]);
  F.startMatch(g);
  run(g, 3.1);
  return g;
}
function run(g, secs, every) {
  const ev = [];
  for (let t = 0; t < secs; t += 1 / 60) { every?.(); ev.push(...F.step(g, 1 / 60)); }
  return ev;
}
// Stand p at (x, y) looking at (tx, ty).
function stand(p, x, y, tx, ty) {
  Object.assign(p, { x, y, vx: 0, vy: 0, yaw: Math.atan2(ty - y, tx - x), pitch: Math.atan2(1.1 - F.EYE, Math.hypot(tx - x, ty - y)), safe: 0, cool: 0, dead: 0, hp: F.MAX_HP });
}

test('you walk where you look, and walls stop you', skip, () => {
  const g = game(1);
  const p = g.players.get(1);
  stand(p, 6, 30, 20, 30);  // open floor, facing +x
  F.setInput(g, 1, 0, -1);   // stick forward
  run(g, 1);
  assert.ok(p.x > 13 && Math.abs(p.y - 30) < 0.5, `moved forward to ${p.x.toFixed(1)}`);
  // Walk into the low wall at x=15..17 (y 37..47) from the far side.
  stand(p, 20, 42, 0, 42);
  F.setInput(g, 1, 0, -1);
  run(g, 2);
  assert.ok(p.x >= 17 + F.PLAYER_R - 0.05, `stopped by the wall at ${p.x.toFixed(2)}`);
  // Strafe right relative to facing.
  stand(p, 30, 30, 30, 0); // facing -y (up the map)
  F.setInput(g, 1, 1, 0);
  run(g, 0.5);
  assert.ok(p.x > 32, 'strafed to the right');
});

test('three hits splat someone; the shooter scores; they respawn safe and far away', skip, () => {
  const g = game(2);
  const [a, b] = [1, 2].map((i) => g.players.get(i));
  stand(a, 30, 30, 40, 30);
  stand(b, 40, 30, 30, 30);
  b.safe = 0;
  F.setInput(g, 1, 0, 0, { f: true });
  const ev = run(g, 1.5, () => { b.safe = 0; F.setInput(g, 2, 0, 0, {}); });
  F.setInput(g, 1, 0, 0, { f: false });
  const hits = ev.filter((e) => e.type === 'hit' && e.id === 2);
  assert.ok(hits.length >= 3, `hit ${hits.length} times`);
  const splat = ev.find((e) => e.type === 'splat' && e.id === 2);
  assert.ok(splat && splat.by === 1, 'B splatted by A');
  assert.equal(a.splats, 1);
  assert.ok(b.dead > 0 || ev.some((e) => e.type === 'respawn'));
  const ev2 = run(g, 3.5);
  assert.ok(ev2.some((e) => e.type === 'respawn' && e.id === 2));
  assert.equal(b.hp, F.MAX_HP);
  assert.ok(b.safe > 0, 'untouchable for a moment');
  assert.ok(Math.hypot(b.x - a.x, b.y - a.y) > 30, 'respawned away from A');
  assert.ok(g.splats.some((s) => s.color === '#ff0000'), 'paint left behind');
});

test('cover blocks paintballs', skip, () => {
  const g = game(2);
  const [a, b] = [1, 2].map((i) => g.players.get(i));
  // The tall tower is at x 56..64, y 38..46. Stand either side of it.
  stand(a, 50, 42, 70, 42);
  stand(b, 70, 42, 50, 42);
  F.setInput(g, 1, 0, 0, { f: true });
  const ev = run(g, 1.5, () => { b.safe = 0; });
  assert.ok(!ev.some((e) => e.type === 'hit'), 'no hits through the tower');
  assert.ok(g.splats.some((s) => s.nx === -1), 'paint on the tower wall');
});

test('pickups: rapid fire shoots faster, triple shot fires three, heal tops you up', skip, () => {
  const g = game(1);
  const p = g.players.get(1);
  const spot = (kind) => g.pickups.find((q) => q.kind === kind);
  stand(p, spot('rapid').x, spot('rapid').y, 0, 0);
  let ev = run(g, 0.05);
  assert.ok(ev.some((e) => e.type === 'pickup' && e.kind === 'rapid'));
  stand(p, 10, 10, 20, 10);
  p.rapid = 5;
  F.setInput(g, 1, 0, 0, { f: true });
  ev = run(g, 1);
  const rapidShots = ev.filter((e) => e.type === 'fire').length;
  p.rapid = 0;
  ev = run(g, 1);
  const normalShots = ev.filter((e) => e.type === 'fire').length;
  assert.ok(rapidShots > normalShots * 1.8, `rapid ${rapidShots} vs normal ${normalShots}`);
  F.setInput(g, 1, 0, 0, { f: false });
  run(g, 2);
  g.balls = [];
  p.triple = 5; p.cool = 0;
  F.setInput(g, 1, 0, 0, { f: true });
  F.step(g, 1 / 60);
  assert.equal(g.balls.length, 3);
  F.setInput(g, 1, 0, 0, { f: false });
  p.hp = 30;
  stand(p, spot('heal').x, spot('heal').y, 0, 0); p.hp = 30;
  run(g, 0.05);
  assert.equal(p.hp, 80);
});

test('aim assist nudges near-misses but not wild shots', skip, () => {
  const g = game(2);
  const [a, b] = [1, 2].map((i) => g.players.get(i));
  stand(a, 20, 60, 40, 60); stand(b, 40, 60, 20, 60);
  a.yaw += 0.05; // slightly off
  F.setInput(g, 1, 0, 0, { f: true });
  let ev = run(g, 0.6, () => { b.safe = 0; });
  assert.ok(ev.some((e) => e.type === 'hit' && e.id === 2), 'near-miss helped onto target');
  F.setInput(g, 1, 0, 0, { f: false });
  run(g, 0.5);
  stand(a, 20, 60, 40, 60); stand(b, 40, 60, 20, 60); b.hp = F.MAX_HP;
  a.yaw += 0.4; // way off
  F.setInput(g, 1, 0, 0, { f: true });
  ev = run(g, 0.6, () => { b.safe = 0; });
  assert.ok(!ev.some((e) => e.type === 'hit'), 'wild shot misses');
});

test('first to 10 splats wins; otherwise the leader when time runs out', skip, () => {
  let g = game(2);
  g.players.get(1).splats = F.WIN_SPLATS;
  let ev = run(g, 0.05);
  assert.ok(ev.some((e) => e.type === 'matchover' && e.id === 1));
  assert.equal(g.phase, 'matchover');
  g = game(2);
  g.players.get(2).splats = 2;
  g.time = F.MATCH_TIME - 0.01;
  ev = run(g, 0.1);
  assert.ok(ev.some((e) => e.type === 'matchover' && e.id === 2));
});

test('look: dragging turns you, and you cannot look further than straight up/down', skip, () => {
  const g = game(1);
  const p = g.players.get(1);
  const y0 = p.yaw;
  F.setInput(g, 1, 0, 0, { lx: 0.3, ly: 0 });
  assert.ok(Math.abs(p.yaw - y0 - 0.3) < 1e-9);
  for (let i = 0; i < 10; i++) F.setInput(g, 1, 0, 0, { lx: 0, ly: 0.5 });
  assert.ok(p.pitch <= 1.2 + 1e-9);
});
