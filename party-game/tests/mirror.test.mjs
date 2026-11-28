import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const DIR = process.env.GAME_DIR || 'public';
const has = existsSync(new URL(`../${DIR}/games/race-mirror.js`, import.meta.url));

test('a phone can rebuild the race from TV snapshots', { skip: !has && 'no phone view in this copy' }, async () => {
  const R = await import(`../${DIR}/games/race-rules.js`);
  const M = await import(`../${DIR}/games/race-mirror.js`);
  const g = R.createRace(() => 0.4);
  R.addPlayer(g, 1, 'Matt', '#ff4d6d'); R.addPlayer(g, 2, 'Jess', '#3fa7ff');
  R.startMatch(g);
  for (let i = 0; i < 300; i++) { R.setInput(g, 1, 0.2, 0); R.step(g, 1 / 60); }
  const a = g.players.get(1);
  a.item = 'missile'; a.shieldT = 5;
  g.hazards.push({ x: 50, y: 20, owner: 2, age: 1 });
  g.track.boxes[2].active = false;

  const snap = M.snapshot(g, true);
  const bytes = JSON.stringify(snap).length;
  assert.ok(bytes < 900, `snapshot is small: ${bytes} bytes`);

  const m = M.createMirror();
  M.applySnapshot(m, JSON.parse(JSON.stringify(snap)));
  assert.equal(m.phase, 'play');
  assert.equal(m.track.name, g.track.name);
  const ma = m.players.get(1);
  assert.equal(ma.name, 'Matt');
  assert.ok(Math.abs(ma.x - a.x) < 0.06 && Math.abs(ma.y - a.y) < 0.06);
  assert.equal(ma.item, 'missile');
  assert.ok(ma.shieldT > 0);
  assert.deepEqual(m.order, [1, 2]);
  assert.equal(m.hazards.length, 1);
  assert.equal(m.track.boxes[2].active, false);
  assert.equal(R.lapOf(ma), R.lapOf(a));
  assert.deepEqual(R.standings(m).map((p) => p.id), R.standings(g).map((p) => p.id));

  // Next snapshot: positions glide toward it rather than jump.
  for (let i = 0; i < 6; i++) R.step(g, 1 / 60);
  M.applySnapshot(m, M.snapshot(g));
  const before = ma.x;
  M.smooth(m, 1 / 60);
  assert.ok(Math.abs(ma.x - before) > 0 && Math.abs(ma.x - a.x) < Math.abs(before - a.x), 'moves part of the way');
  for (let i = 0; i < 60; i++) M.smooth(m, 1 / 60);
  assert.ok(Math.abs(ma.x - a.x) < 0.06, 'and catches up');
});
