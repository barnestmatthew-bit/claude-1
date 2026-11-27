import test from 'node:test';
import assert from 'node:assert/strict';

// Which copy of the game to test: public (live) or beta (work in progress).
const DIR = process.env.GAME_DIR || 'public';
const R = await import(`../${DIR}/games/race-rules.js`);
const { TRACKS, SAMPLES, nearest } = await import(`../${DIR}/games/race-tracks.js`);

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
    const ev = run(g, 150, [1, 2], 'raceover');
    const laps = ev.filter((e) => e.type === 'lap' && e.id === 1).map((e) => e.lap);
    assert.deepEqual(laps, [2, 3], `${g.track.name}: lap events`);
    assert.ok(ev.some((e) => e.type === 'finish' && e.id === 1), `${g.track.name}: A finishes`);
    const over = ev.find((e) => e.type === 'raceover');
    assert.ok(over, `${g.track.name}: race ends`);
    assert.equal(over.results.length, 2);
    const a = g.players.get(1), b = g.players.get(2);
    assert.equal(a.points + b.points, R.POINTS[0] + R.POINTS[1]);
    const lapTime = ev.find((e) => e.type === 'finish').place && g.players.get(over.results[0].id).finishTime / R.LAPS;
    assert.ok(lapTime > 8 && lapTime < 30, `${g.track.name}: lap time ${lapTime.toFixed(1)}s`);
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

test('items: crystals give items, rocket boosts, oil and bombs spin karts out', () => {
  const g = R.createRace(() => 0.3);
  R.addPlayer(g, 1, 'A'); R.addPlayer(g, 2, 'B');
  R.startMatch(g); run(g, 3.1);
  const a = g.players.get(1), b = g.players.get(2);
  const box = g.track.boxes[0];
  Object.assign(a, { x: box.x, y: box.y });
  let ev = run(g, 0.05);
  assert.ok(ev.some((e) => e.type === 'item' && e.id === 1));
  assert.ok(R.ITEMS[a.item]);

  const here = g.track.pts[nearest(g.track, a.x, a.y).i];
  a.a = Math.atan2(here.ty, here.tx);
  a.item = 'rocket'; a.speed = 20;
  assert.ok(R.useItem(g, 1));
  run(g, 0.5);
  assert.ok(a.speed > 32, `boosted speed ${a.speed}`);
  assert.equal(R.useItem(g, 1), null, 'no item left');

  // Oil dropped right in front of B.
  g.hazards.push({ x: b.x, y: b.y, owner: 1, age: 5 });
  ev = run(g, 0.05);
  assert.ok(ev.some((e) => e.type === 'spin' && e.id === 2 && e.cause === 'oil'));

  // Bomb thrown at C.
  R.addPlayer(g, 3, 'C');
  const c = g.players.get(3);
  Object.assign(c, { inRace: true, x: 80, y: 45, speed: 0, spinT: 0 });
  Object.assign(a, { x: 70, y: 45, a: 0, item: 'bomb', spinT: 0 });
  R.useItem(g, 1);
  ev = run(g, 1);
  assert.ok(ev.some((e) => e.type === 'boom'));
  assert.ok(ev.some((e) => e.type === 'spin' && e.id === 3 && e.cause === 'bomb'));
});

test('a grand prix is 3 races and crowns the points leader', () => {
  const g = R.createRace(() => 0.5);
  R.addPlayer(g, 1, 'Fast'); R.addPlayer(g, 2, 'Parked');
  R.startMatch(g);
  const tracks = new Set();
  for (let r = 0; r < R.RACES; r++) {
    run(g, 3.1);
    tracks.add(g.track.name);
    run(g, 150, [1], 'raceover'); // only Fast drives; Parked finishes on the grace timer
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
