import test from 'node:test';
import assert from 'node:assert/strict';

// Which copy of the game to test: public (live) or beta (work in progress).
const DIR = process.env.GAME_DIR || 'public';
const R = await import(`../${DIR}/games/race-rules.js`);
const { TRACKS, SAMPLES, nearest, locate } = await import(`../${DIR}/games/race-tracks.js`);
// Tests for barriers and the upgraded items skip on a copy that doesn't have them yet.
const V2 = typeof R.itemOdds === 'function' ? {} : { skip: 'this copy predates barriers and new items' };

// Simple autopilot: steer toward a point a little further along the centerline.
function autopilot(g, id, look = 14) {
  const p = g.players.get(id);
  const t = g.track.pts[(p.idx + look) % SAMPLES];
  let d = Math.atan2(t.y - p.y, t.x - p.x) - p.a;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  R.setInput(g, id, Math.max(-1, Math.min(1, d * 2.5)), 0);
}
function run(g, secs, drivers = [], until = null, dt = 1 / 60) {
  const ev = [];
  for (let t = 0; t < secs; t += dt) {
    for (const id of drivers) autopilot(g, id);
    const e = R.step(g, dt);
    ev.push(...e);
    if (until && e.some((x) => x.type === until)) break;
  }
  return ev;
}

test('every track can be driven: 3 laps, lap events, finish and points', () => {
  for (let k = 0; k < TRACKS.length; k++) {
    const g = R.createRace(() => 0.01 + k / TRACKS.length);
    R.addPlayer(g, 1, 'A'); R.addPlayer(g, 2, 'B');
    R.startMatch(g);
    assert.equal(g.track.name, TRACKS[g.trackNo].name);
    run(g, 3.1);
    assert.equal(g.phase, 'play');
    const ev = run(g, 400, [1, 2], 'raceover');
    const laps = ev.filter((e) => e.type === 'lap' && e.id === 1).map((e) => e.lap);
    assert.deepEqual(laps, [2, 3], `${g.track.name}: lap events`);
    assert.ok(ev.some((e) => e.type === 'finish' && e.id === 1), `${g.track.name}: A finishes`);
    const over = ev.find((e) => e.type === 'raceover');
    assert.ok(over, `${g.track.name}: race ends`);
    assert.equal(over.results.length, 2);
    const a = g.players.get(1), b = g.players.get(2);
    assert.equal(a.points + b.points, R.POINTS[0] + R.POINTS[1]);
    const lapTime = ev.find((e) => e.type === 'finish').place && g.players.get(over.results[0].id).finishTime / R.LAPS;
    assert.ok(lapTime > 8 && lapTime < 60, `${g.track.name}: lap time ${lapTime.toFixed(1)}s`);
    console.log(`  ${g.track.name}: ${lapTime.toFixed(1)}s per lap`);
  }
});

test('driving backwards over the line does not count laps', () => {
  const g = R.createRace(() => 0.1);
  R.addPlayer(g, 1, 'A');
  R.startMatch(g); run(g, 3.1);
  const p = g.players.get(1);
  p.a += Math.PI; // turn around
  const ev = run(g, 6);
  assert.ok(!ev.some((e) => e.type === 'lap'));
  assert.ok(p.prog < 0);
});

// Put a kart on the track at centerline index i, facing along the track, at a sideways offset.
function place(g, p, i, lat = 0, speed = 0) {
  const c = g.track.pts[((i % SAMPLES) + SAMPLES) % SAMPLES];
  Object.assign(p, { x: c.x + c.nx * lat, y: c.y + c.ny * lat, a: Math.atan2(c.ty, c.tx), vx: c.tx * speed, vy: c.ty * speed, speed, idx: i, spinT: 0, shieldT: 0, roll: 0 });
}
// A centerline index at or after `from` with no jump, pit, bridge, sweeper or ramp within 40 samples.
function clear(g, from = 0) {
  const tr = g.track, N = SAMPLES;
  const busy = (i) => { const q = tr.pts[i]; return q.gap || q.bridge || q.ramp > 0; };
  for (let k = 0; k < N; k++) {
    const i = (from + k) % N;
    let ok = true;
    for (let j = -40; j <= 40 && ok; j++) if (busy((i + j + N) % N)) ok = false;
    const q = tr.pts[i];
    if (ok && tr.pits.some((p) => Math.hypot(p.x - q.x, p.y - q.y) < 30)) ok = false;
    if (ok && tr.sweepers.some((sw) => Math.hypot(sw.x - q.x, sw.y - q.y) < 30)) ok = false;
    if (ok) return i;
  }
  throw new Error('no clear road');
}
function race(n = 2, rng = () => 0.3) {
  const g = R.createRace(rng);
  for (let i = 1; i <= n; i++) R.addPlayer(g, i, 'P' + i);
  R.startMatch(g); run(g, 3.1);
  return g;
}

test('crystals give an item after a short roulette; rocket boosts', V2, () => {
  const g = race();
  const a = g.players.get(1);
  const box = g.track.boxes[0];
  place(g, a, nearest(g.track, box.x, box.y).i);
  Object.assign(a, { x: box.x, y: box.y });
  let ev = run(g, 0.05);
  assert.ok(ev.some((e) => e.type === 'item' && e.id === 1));
  assert.ok(R.ITEMS[a.item]);
  assert.equal(R.itemShown(a), 'rolling');
  assert.equal(R.useItem(g, 1), null, 'cannot use while the roulette spins');
  ev = run(g, 1.1);
  assert.ok(ev.some((e) => e.type === 'itemready' && e.id === 1));
  a.item = 'rocket';
  place(g, a, a.idx, 0, 20);
  assert.ok(R.useItem(g, 1));
  run(g, 0.5);
  assert.ok(a.speed > 32, `boosted speed ${a.speed}`);
  assert.equal(R.useItem(g, 1), null, 'no item left');
});

test('triple turbo has three uses', V2, () => {
  const g = race();
  const a = g.players.get(1);
  a.item = 'turbo'; a.uses = 3;
  for (let k = 3; k >= 1; k--) {
    const e = R.useItem(g, 1);
    assert.equal(e.left, k - 1);
  }
  assert.equal(a.item, null);
});

test('oil and bombs spin karts out; a shield blocks one hit', V2, () => {
  const g = race(3);
  const [a, b, c] = [1, 2, 3].map((i) => g.players.get(i));
  const s0 = clear(g, 20);
  place(g, a, s0); place(g, b, s0 + 30); place(g, c, s0 + 60);
  g.hazards.push({ x: b.x, y: b.y, owner: 1, age: 5, kind: 'oil' });
  let ev = run(g, 0.05);
  assert.ok(ev.some((e) => e.type === 'spin' && e.id === 2 && e.cause === 'oil'));

  // Bomb thrown from just behind C.
  const s1 = clear(g, s0 + 100);
  place(g, a, s1, 0, 10); place(g, c, s1 + 10);
  a.item = 'bomb'; c.shieldT = 0;
  R.useItem(g, 1);
  ev = run(g, 1.5);
  assert.ok(ev.some((e) => e.type === 'boom'));
  assert.ok(ev.some((e) => e.type === 'spin' && e.id === 3 && e.cause === 'bomb'));

  // Same again, but C has a shield up.
  const s2 = clear(g, s1 + 100);
  place(g, a, s2, 0, 10); place(g, c, s2 + 10);
  a.item = 'bomb'; c.shieldT = 5; c.spinT = 0;
  R.useItem(g, 1);
  ev = run(g, 1.5);
  assert.ok(ev.some((e) => e.type === 'blocked' && e.id === 3));
  assert.ok(!ev.some((e) => e.type === 'spin' && e.id === 3));
  assert.equal(c.shieldT, 0, 'shield used up');
});

test('homing missile hunts down the kart ahead and wipes it out', V2, () => {
  const g = race(2);
  const [a, b] = [1, 2].map((i) => g.players.get(i));
  const s0 = clear(g, 40);
  place(g, a, s0, 0, 25); place(g, b, s0 + 40, 2, 0);
  a.prog = s0; b.prog = s0 + 40;
  a.item = 'missile';
  const use = R.useItem(g, 1);
  assert.equal(use.target, 2);
  b.ix = 0; b.iy = 1;
  const ev = run(g, 3);
  assert.ok(ev.some((e) => e.type === 'death' && e.id === 2 && e.cause === 'missile'), 'missile wiped out B');
  assert.ok(ev.some((e) => e.type === 'respawn' && e.id === 2), 'B came back');
  assert.ok(Math.abs(b.idx - (s0 + 40)) < 40, 'respawned close by, not at an old checkpoint');
});

test('shockwave spins out everyone close by, not far away', V2, () => {
  const g = race(3);
  const [a, b, c] = [1, 2, 3].map((i) => g.players.get(i));
  const s0 = clear(g, 20);
  place(g, a, s0); place(g, b, s0 + 8, 2); place(g, c, s0 + 150);
  a.item = 'shock';
  const e = R.useItem(g, 1);
  assert.deepEqual(e.hits.map((h) => h.id), [2]);
  assert.ok(b.spinT > 0 && c.spinT === 0 && a.spinT === 0);
});

test('item odds: the leader never gets missiles or shockwaves', V2, () => {
  const lead = R.itemOdds(1, 6), last = R.itemOdds(6, 6);
  assert.equal(lead.missile, 0);
  assert.equal(lead.shock, 0);
  assert.ok(last.missile > 1 && last.shock > 1 && last.turbo > lead.turbo);
});

test('barriers keep karts on the course, even steering at random', V2, () => {
  for (let k = 0; k < TRACKS.length; k++) {
    const g = R.createRace(() => k / TRACKS.length + 0.01);
    R.addPlayer(g, 1, 'Wild'); R.addPlayer(g, 2, 'Wilder');
    R.startMatch(g); run(g, 3.1);
    let worst = 0, seed = 7;
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    for (let t = 0; t < 40; t += 1 / 60) {
      if (Math.floor(t * 60) % 20 === 0) for (const id of [1, 2]) R.setInput(g, id, rnd() * 2 - 1, rnd() < 0.1 ? 1 : 0);
      R.step(g, 1 / 60);
      for (const p of g.players.values()) {
        if (p.dead > 0) continue;
        const loc = locate(g.track, p.x, p.y, p.idx);
        if (loc.p.wall != null) worst = Math.max(worst, Math.abs(loc.lat) - loc.p.wall);
      }
    }
    assert.ok(worst <= 0.05, `${g.track.name}: got ${worst.toFixed(2)} past a barrier`);
  }
});

// Find a track with a given feature and start a 1-player race on it.
function raceOn(feature) {
  const k = TRACKS.findIndex((d) => (d[feature] || []).length);
  const g = R.createRace(() => k / TRACKS.length + 0.01);
  R.addPlayer(g, 1, 'Solo');
  R.startMatch(g); run(g, 3.1);
  assert.ok(g.track[feature].length, `track with ${feature}`);
  return g;
}

test('jumps: fast enough clears the gap, too slow falls in and respawns before the ramp', V2, () => {
  const g = raceOn('gaps');
  const a = g.players.get(1);
  const gap = g.track.gaps[0];
  const N = SAMPLES;
  // Fast run-up.
  place(g, a, (gap.lip - 30 + N) % N, 0, 30);
  a.prog = 1000;
  let ev = run(g, 2.5, [1]);
  assert.ok(ev.some((e) => e.type === 'jump'), 'launched');
  assert.ok(ev.some((e) => e.type === 'land'), 'landed');
  assert.ok(!ev.some((e) => e.type === 'death'), 'did not fall');
  // Rolling slowly off the edge: no launch, straight down.
  place(g, a, (gap.lip + 2) % N, 0, 3);
  ev = run(g, 0.2);
  const death = ev.find((e) => e.type === 'death');
  assert.ok(death && death.cause === 'gap', 'fell in');
  ev = run(g, 2, [], 'respawn');
  assert.ok(ev.some((e) => e.type === 'respawn'));
  const back = (gap.lip - a.idx + N) % N;
  assert.ok(back > 10 && back < 60, `respawned just before the ramp (${back} samples back)`);
  assert.ok(a.ghost > 0, 'untouchable for a moment');
});

test('driving off a bridge or into a pit is a wipeout; you come back just before it', V2, () => {
  const N = SAMPLES;
  let g = raceOn('bridges');
  let a = g.players.get(1);
  const br = g.track.bridges[0];
  const mid = (br.i0 + 15) % N;
  place(g, a, mid, 0, 15);
  a.a += Math.PI / 2.5; // veer off the side
  let ev = run(g, 1.2);
  assert.ok(ev.some((e) => e.type === 'death' && e.cause === 'water'), 'fell in the water');
  run(g, 2, [], 'respawn');
  assert.ok(((br.i0 - a.idx + N) % N) < 40, 'back before the bridge');

  g = raceOn('pits');
  a = g.players.get(1);
  const pit = g.track.pits[0];
  Object.assign(a, { x: pit.x, y: pit.y, idx: pit.i });
  ev = run(g, 0.1);
  assert.ok(ev.some((e) => e.type === 'death' && e.cause === 'pit'));
  run(g, 2, [], 'respawn');
  const back = (pit.i - a.idx + N) % N;
  assert.ok(back > 5 && back < 40, `respawned before the pit (${back})`);
});

test('spike mines wipe you out; a shield saves you once', V2, () => {
  const g = race(2);
  const [a, b] = [1, 2].map((i) => g.players.get(i));
  const s0 = clear(g, 30);
  place(g, a, s0); place(g, b, s0 + 60);
  g.hazards.push({ x: a.x, y: a.y, owner: 2, age: 5, kind: 'mine' });
  let ev = run(g, 0.05);
  assert.ok(ev.some((e) => e.type === 'death' && e.id === 1 && e.cause === 'mine'));
  place(g, b, s0 + 120); b.shieldT = 5;
  g.hazards.push({ x: b.x, y: b.y, owner: 1, age: 5, kind: 'mine' });
  ev = run(g, 0.05);
  assert.ok(ev.some((e) => e.type === 'blocked' && e.id === 2));
  assert.equal(b.dead, 0);
});

test('a bomb blast can shove a kart into a pit', V2, () => {
  const g = raceOn('pits');
  R.addPlayer(g, 2, 'Bomber');
  const a = g.players.get(1), b = g.players.get(2);
  const pit = g.track.pits[0], q = g.track.pts[pit.i];
  // u points from the pit towards the middle of the road. A sits just outside
  // the pit on that side; the bomb goes off on A's other side.
  const len = Math.hypot(q.x - pit.x, q.y - pit.y), ux = (q.x - pit.x) / len, uy = (q.y - pit.y) / len;
  Object.assign(a, { x: pit.x + ux * (pit.r + 0.5), y: pit.y + uy * (pit.r + 0.5), vx: 0, vy: 0, speed: 0, idx: pit.i, spinT: 0, ghost: 0, dead: 0 });
  Object.assign(b, { inRace: true, x: q.x + 80, y: q.y, ghost: 0, dead: 0 });
  g.bombs.push({ x: a.x + ux * 2, y: a.y + uy * 2, vx: 0, vy: 0, owner: 2, t: 0.01 });
  const ev = run(g, 1.5);
  assert.ok(ev.some((e) => e.type === 'spin' && e.id === 1 && e.cause === 'bomb'), 'blasted');
  assert.ok(ev.some((e) => e.type === 'death' && e.id === 1 && e.cause === 'pit'), 'into the lava');
});

test('sweeper arms knock karts away', V2, () => {
  const g = raceOn('sweepers');
  const a = g.players.get(1);
  const sw = g.track.sweepers[0];
  let hitIt = false;
  for (let k = 0; k < 40 && !hitIt; k++) {
    place(g, a, (sw.i - 25 + SAMPLES) % SAMPLES, 0, 20);
    const ev = run(g, 2, [1]);
    hitIt = ev.some((e) => e.type === 'spin' && e.cause === 'sweeper');
  }
  assert.ok(hitIt, 'got swept');
});

test('driving straight into a barrier stops you going through it', V2, () => {
  const g = race(1);
  const a = g.players.get(1);
  place(g, a, clear(g, 20));
  a.a += Math.PI / 2; // face straight at the left barrier
  const ev = run(g, 2);
  assert.ok(ev.some((e) => e.type === 'wall'), 'wall hit');
  const loc = locate(g.track, a.x, a.y, a.idx);
  assert.ok(Math.abs(loc.lat) <= loc.p.wall);
});

test('scenery is solid', V2, () => {
  const g = race(1);
  const a = g.players.get(1);
  const o = g.track.obstacles[0];
  Object.assign(a, { x: o.x + 0.3, y: o.y, vx: -5, vy: 0 });
  R.step(g, 0.001);
  assert.ok(Math.hypot(a.x - o.x, a.y - o.y) >= o.r + R.KART_R - 0.01 || a.dead > 0 || Math.abs(locate(g.track, a.x, a.y).lat) <= g.track.maxWall);
});

test('a grand prix is 3 races and crowns the points leader', () => {
  const g = R.createRace(() => 0.5);
  R.addPlayer(g, 1, 'Fast'); R.addPlayer(g, 2, 'Parked');
  R.startMatch(g);
  const tracks = new Set();
  for (let r = 0; r < R.RACES; r++) {
    run(g, 3.1);
    tracks.add(g.track.name);
    run(g, 400, [1], 'raceover'); // only Fast drives; Parked finishes on the grace timer
    assert.equal(g.phase, 'roundover', `race ${r + 1} over`);
    run(g, 6.1);
  }
  assert.equal(tracks.size, 3, 'three different tracks');
  assert.equal(g.phase, 'matchover');
  assert.equal(g.matchWinner, 1);
  assert.equal(g.players.get(1).points, R.POINTS[0] * 3);
});

test('late joiners wait for the next race', () => {
  const g = R.createRace();
  R.addPlayer(g, 1, 'A');
  R.startMatch(g); run(g, 3.1);
  R.addPlayer(g, 2, 'Late');
  assert.equal(g.players.get(2).inRace, false);
});
