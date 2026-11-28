import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

// Chroma Clash is in the copies that have it (beta first, live after a release).
const DIR = process.env.GAME_DIR || 'public';
const has = existsSync(new URL(`../${DIR}/games/chroma.js`, import.meta.url));
const skip = !has && 'no Chroma Clash in this copy';

const load = async () => ({
  R: await import(`../${DIR}/games/chroma-rules.js`),
  TV: await import(`../${DIR}/games/chroma.js`),
});

// A canvas context that accepts every call, so draw() can run without a browser.
const grad = { addColorStop() {} };
const ctx = new Proxy({}, {
  get: (o, k) => (k in o ? o[k] : k === 'createRadialGradient' || k === 'createLinearGradient' ? () => grad : () => {}),
  set: (o, k, v) => { o[k] = v; return true; },
});
const sfx = new Proxy({}, { get: () => () => {} });

function console_(TV, { local = null } = {}) {
  const inbox = new Map();
  let syncs = 0;
  const api = {
    sfx, banner() {}, clearBanner() {}, popup() {}, shake() {}, roomCode: () => 'TEST',
    toPhone: (id, m) => { if (!inbox.has(id)) inbox.set(id, []); inbox.get(id).push(m); },
    sync: () => { syncs++; }, isLocal: (id) => id === local,
  };
  const game = TV.create(api);
  const lastCards = (id) => (inbox.get(id) || []).filter((m) => m.t === 'cards').at(-1);
  return { game, inbox, lastCards, syncs: () => syncs };
}

// Plays a phone like a person would: legal card if any (calls Clash on the way), else draw/pass.
function phoneMove(c, id) {
  const m = c.lastCards(id);
  const v = m?.v;
  if (!v || v.phase !== 'playing' || v.turn !== v.you) return false;
  const clash = v.legal.some((a) => a.type === 'clash');
  const p = v.legal.find((a) => a.type === 'play');
  if (p) c.game.action(id, { type: 'play', cardId: p.cardId, color: p.needsColor ? 'moss' : undefined, clash });
  else if (v.legal.some((a) => a.type === 'pass')) c.game.action(id, { type: 'pass' });
  else c.game.action(id, { type: 'draw' });
  return true;
}

test('Chroma Clash rules: matching, action cards, the Clash call and scoring', { skip }, async () => {
  const { R } = await load();
  let s = R.createGame(['1', '2', '3'], { seed: 5 });
  assert.equal(s.players.every((p) => p.hand.length === 7), true);
  const mk = (id, color, kind, value = null) => ({ id, color, kind, value });
  s.players[0].hand = [mk('a', 'ember', 'block'), mk('b', 'ember', 'number', 4)];
  s.players[1].hand = [mk('c', 'tide', 'number', 1)];
  s.players[2].hand = [mk('d', 'moss', 'number', 2), mk('e', 'moss', 'number', 3)];
  s.discard = [mk('t', 'ember', 'number', 9)]; s.currentColor = 'ember'; s.turn = 0;
  let r = R.applyAction(s, '1', { type: 'play', cardId: 'a' }); // Block: player 2 misses out
  assert.ok(r.ok); s = r.state;
  assert.equal(s.players[s.turn].id, '3');
  assert.equal(s.vulnerable, '1'); // down to one card without calling Clash
  r = R.applyAction(s, '2', { type: 'catch' });
  assert.ok(r.ok); s = r.state;
  assert.equal(s.players[0].hand.length, 3);
  assert.equal(R.applyAction(s, '2', { type: 'draw' }).code, 'not_your_turn');
});

test('a full match on the TV: phones get only their own hand and can play it out', { skip }, async () => {
  const { TV } = await load();
  const c = console_(TV);
  c.game.addPlayer(1, 'Matt', '#ff4d6d'); c.game.addPlayer(2, 'Jess', '#3fa7ff');
  assert.ok(c.game.canStart());
  c.game.start();
  assert.equal(c.game.phase, 'play');
  const hands = [1, 2].map((id) => c.lastCards(id).v.hand.map((x) => x.id));
  assert.equal(hands[0].length, 7);
  for (const m of c.inbox.get(1)) for (const id of hands[1]) assert.ok(!JSON.stringify(m).includes(`"${id}"`) || hands[0].includes(id), 'Matt never sees Jess\'s cards');
  let frames = 0;
  while (c.game.phase !== 'matchover' && frames++ < 200000) {
    phoneMove(c, 1) || phoneMove(c, 2);
    c.game.update(0.25);
    if (frames % 50 === 0) c.game.draw(ctx, 1280, 720, frames / 60);
  }
  assert.equal(c.game.phase, 'matchover');
  assert.ok([1, 2].includes(c.game.matchWinner));
  assert.ok(c.game.debugState.players.some((p) => p.score >= TV.TARGET));
  assert.ok(c.syncs() > 10);
});

test('playing solo deals in two bots; a phone that drops out is played for it', { skip }, async () => {
  const { TV } = await load();
  const c = console_(TV);
  c.game.addPlayer(7, 'Solo', '#ffd23f');
  c.game.start();
  assert.equal(c.game.debugState.players.length, 3);
  c.game.setConnected(7, false);
  let frames = 0;
  while (c.game.phase !== 'matchover' && frames++ < 200000) { c.game.update(0.25); if (frames % 97 === 0) c.game.draw(ctx, 800, 600, frames); }
  assert.equal(c.game.phase, 'matchover');
  assert.ok(c.game.matchWinnerName);
});

test('bad or out-of-turn moves from a phone are refused with a message', { skip }, async () => {
  const { TV } = await load();
  const c = console_(TV);
  c.game.addPlayer(1, 'A', '#f00'); c.game.addPlayer(2, 'B', '#00f');
  c.game.start();
  const turn = c.lastCards(1).v.turn;
  const waiting = turn === '1' ? 2 : 1;
  c.game.action(waiting, { type: 'draw' });
  assert.equal(c.inbox.get(waiting).at(-1).t, 'cardsErr');
  assert.equal(c.game.action(waiting, { type: 'nextRound' }), null, 'only card moves are accepted from phones');
  assert.equal(c.game.action(99, { type: 'draw' }), null, 'strangers are ignored');
});

test('someone joining mid-match waits for the next one', { skip }, async () => {
  const { TV } = await load();
  const c = console_(TV);
  c.game.addPlayer(1, 'A', '#f00'); c.game.addPlayer(2, 'B', '#00f');
  c.game.start();
  c.game.addPlayer(3, 'Late', '#0f0');
  assert.equal(c.game.status(3).badge, 'NEXT MATCH');
  c.game.removePlayer(2); // B leaves: A is the last one at the table
  assert.equal(c.game.phase, 'matchover');
  assert.equal(c.game.matchWinner, 1);
});
