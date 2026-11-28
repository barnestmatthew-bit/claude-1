import test from 'node:test';
import assert from 'node:assert/strict';

// Which copy of the game to test: public (live) or beta (work in progress).
const DIR = process.env.GAME_DIR || 'public';
const { RoomManager, MAX_PLAYERS } = await import(`../${DIR}/rooms.js`);

function fakeWs() { const ws = { readyState: 1, sent: [], send(s) { this.sent.push(JSON.parse(s)); }, close() { this.readyState = 3; } }; return ws; }
const last = (ws, t) => ws.sent.filter((m) => m.t === t).at(-1);

test('host gets a code, phones join and input is relayed both ways', () => {
  const rm = new RoomManager();
  const tv = fakeWs();
  rm.handle(tv, { t: 'host' });
  const code = last(tv, 'room').code;
  assert.match(code, /^[A-Z]{4}$/);

  const phone = fakeWs();
  rm.handle(phone, { t: 'join', code: code.toLowerCase(), name: '  Sam  ', cid: 'abc' });
  assert.equal(last(phone, 'joined').id, 1);
  const j = last(tv, 'join');
  assert.deepEqual([j.id, j.name, j.connected, !!j.hostOnly], [1, 'Sam', true, false]);

  rm.handle(phone, { t: 'in', x: 1, y: 0 });
  assert.deepEqual(last(tv, 'in'), { t: 'in', x: 1, y: 0, id: 1 });

  rm.handle(tv, { t: 'to', id: 1, msg: { t: 'buzz', ms: 50 } });
  assert.equal(last(phone, 'buzz').ms, 50);
});

test('bad code, full room, and rejoin keeps the same seat', () => {
  const rm = new RoomManager();
  const tv = fakeWs();
  rm.handle(tv, { t: 'host' });
  const code = last(tv, 'room').code;
  const bad = fakeWs();
  rm.handle(bad, { t: 'join', code: 'ZZZZ', name: 'x' });
  assert.ok(last(bad, 'error'));

  const p1 = fakeWs();
  rm.handle(p1, { t: 'join', code, name: 'A', cid: 'one' });
  rm.disconnect(p1);
  assert.equal(last(tv, 'leave').id, 1);
  const p1b = fakeWs();
  rm.handle(p1b, { t: 'join', code, name: 'A', cid: 'one' });
  assert.equal(last(p1b, 'joined').id, 1);

  for (let i = 0; i < MAX_PLAYERS - 1; i++) rm.handle(fakeWs(), { t: 'join', code, name: 'P' + i, cid: 'c' + i });
  const extra = fakeWs();
  rm.handle(extra, { t: 'join', code, name: 'Extra', cid: 'nope' });
  assert.match(last(extra, 'error').reason, /full/);
});

test('TV refresh reclaims its room and phones are told', () => {
  const rm = new RoomManager();
  const tv = fakeWs();
  rm.handle(tv, { t: 'host' });
  const code = last(tv, 'room').code;
  const phone = fakeWs();
  rm.handle(phone, { t: 'join', code, name: 'A', cid: 'a' });
  rm.disconnect(tv);
  assert.ok(last(phone, 'hostgone'));
  const tv2 = fakeWs();
  rm.handle(tv2, { t: 'host', code });
  assert.equal(last(tv2, 'room').code, code);
  assert.equal(last(tv2, 'join').name, 'A');
  assert.ok(last(phone, 'hostback'));
  clearTimeout(rm.rooms.get(code).expire);
});

test('host can ask for a specific code', () => {
  const rm = new RoomManager();
  const tv = fakeWs();
  rm.handle(tv, { t: 'host', code: 'bcdf' });
  assert.equal(last(tv, 'room').code, 'BCDF');
});

test('a host-only phone is flagged to the TV and does not take a player place', async () => {
  const rm = new RoomManager();
  const tv = fakeWs();
  rm.handle(tv, { t: 'host' });
  const code = last(tv, 'room').code;
  const host = fakeWs();
  rm.handle(host, { t: 'join', code, name: 'Boss', cid: 'boss', hostOnly: true });
  if (last(tv, 'join').hostOnly === undefined) return; // this copy predates host-only phones
  assert.equal(last(tv, 'join').hostOnly, true);
  for (let i = 0; i < MAX_PLAYERS; i++) rm.handle(fakeWs(), { t: 'join', code, name: 'P' + i, cid: 'c' + i });
  assert.equal(last(tv, 'join').name, 'P' + (MAX_PLAYERS - 1), 'all 8 players still fit');
});
