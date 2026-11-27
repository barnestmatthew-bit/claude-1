import test from 'node:test';
import assert from 'node:assert/strict';

// Which copy of the game to test: public (live) or beta (work in progress).
const DIR = process.env.GAME_DIR || 'public';
const { createGame, addPlayer, setInput, dash, step, startMatch, vipId, setConnected, WINS_TO_WIN, ARENA_START } = await import(`../${DIR}/games/brawl-rules.js`);

const run = (g, secs, dt = 1 / 60) => { const ev = []; for (let t = 0; t < secs; t += dt) ev.push(...step(g, dt)); return ev; };

test('players get distinct colors and first connected player is VIP', () => {
  const g = createGame();
  const a = addPlayer(g, 1, 'A'), b = addPlayer(g, 2, 'B');
  assert.notEqual(a.color, b.color);
  assert.equal(vipId(g), 1);
  setConnected(g, 1, false);
  assert.equal(vipId(g), 2);
});

test('countdown leads to play, and walking off the edge knocks you out', () => {
  const g = createGame(() => 0);
  addPlayer(g, 1, 'A'); addPlayer(g, 2, 'B');
  assert.ok(startMatch(g));
  assert.equal(g.phase, 'countdown');
  const ev = run(g, 3.1);
  assert.ok(ev.some((e) => e.type === 'go'));
  assert.equal(g.phase, 'play');
  const a = g.players.get(1);
  setInput(g, 1, a.x > 0 ? 1 : -1, 0); // run outward
  const ev2 = run(g, 3);
  assert.ok(ev2.some((e) => e.type === 'out' && e.id === 1));
  assert.ok(ev2.some((e) => e.type === 'roundover' && e.id === 2));
  assert.equal(g.players.get(2).wins, 1);
});

test('dash has a cooldown and collisions push players apart with KO credit', () => {
  const g = createGame(() => 0);
  addPlayer(g, 1, 'A'); addPlayer(g, 2, 'B');
  startMatch(g); run(g, 3.1);
  const a = g.players.get(1), b = g.players.get(2);
  Object.assign(a, { x: -1.5, y: 0, vx: 0, vy: 0 });
  Object.assign(b, { x: 0, y: 0, vx: 0, vy: 0 });
  setInput(g, 1, 1, 0);
  assert.ok(dash(g, 1));
  assert.equal(dash(g, 1), false, 'second dash blocked by cooldown');
  const ev = run(g, 0.3);
  assert.ok(ev.some((e) => e.type === 'hit'));
  assert.ok(b.vx > 5, `B flung right (vx=${b.vx})`);
  assert.equal(b.lastHitBy, 1);
});

test('arena shrinks over time and a full match ends with a winner', () => {
  const g = createGame(() => 0.5);
  addPlayer(g, 1, 'A'); addPlayer(g, 2, 'B');
  startMatch(g);
  let ev = [];
  for (let r = 0; r < WINS_TO_WIN; r++) {
    ev = run(g, 3.1);
    assert.equal(g.phase, 'play');
    if (r === 0) { run(g, 20); assert.ok(g.arena < ARENA_START); }
    const b = g.players.get(2);
    setInput(g, 2, Math.sign(b.x) || 1, Math.sign(b.y));
    ev = run(g, 4);
    setInput(g, 2, 0, 0);
    assert.ok(ev.some((e) => e.type === 'roundover' && e.id === 1), `round ${r + 1}`);
    ev.push(...run(g, 4.1));
  }
  assert.equal(g.phase, 'matchover');
  assert.equal(g.matchWinner, 1);
});

test('solo practice round ends when you fall', () => {
  const g = createGame();
  addPlayer(g, 1, 'Solo');
  startMatch(g); run(g, 3.1);
  setInput(g, 1, 1, 0);
  const ev = run(g, 3);
  assert.ok(ev.some((e) => e.type === 'roundover' && e.id === null));
});

test('a player joining mid-round waits for the next round', () => {
  const g = createGame();
  addPlayer(g, 1, 'A'); addPlayer(g, 2, 'B');
  startMatch(g); run(g, 3.1);
  const c = addPlayer(g, 3, 'Late');
  assert.equal(c.inRound, false);
  setInput(g, 1, 1, 0); run(g, 4); run(g, 4.1); // A falls off, round ends, next round starts
  assert.equal(g.players.get(3).inRound, true);
});
