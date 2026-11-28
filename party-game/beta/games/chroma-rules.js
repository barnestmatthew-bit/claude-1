// Chroma Clash rules (pure logic, unit tested). Same file as the standalone chroma-clash/src/engine.js.
// Chroma Clash rules engine.
// Pure JavaScript (ES module), no DOM, no I/O. Every state is plain JSON, so it can be
// stored, sent over a socket or replayed. applyAction never mutates the state you pass in.

export const GAME_ID = 'chroma-clash';
export const COLORS = ['ember', 'tide', 'bloom', 'moss'];
export const COLOR_NAMES = { ember: 'Ember', tide: 'Tide', bloom: 'Bloom', moss: 'Moss' };
export const KIND_NAMES = { number: 'Number', block: 'Block', flip: 'Flip', plus2: '+2', prism: 'Prism', prism4: 'Prism +4' };

export const DEFAULT_OPTIONS = {
  handSize: 7,            // cards dealt to each player
  stacking: false,        // +2 can answer +2; Prism +4 can answer +2 or +4
  drawUntilPlayable: false, // keep drawing until a playable card turns up
  strictPlusFour: true,   // Prism +4 only when you hold no card of the current color
  clashPenalty: 2,        // cards drawn when caught without calling Clash
  targetScore: 500,       // match ends when someone reaches this; 0 = single round
  seed: undefined,        // number; same seed + same actions = same game
};

export const MANIFEST = {
  id: GAME_ID,
  name: 'Chroma Clash',
  version: '1.0.0',
  minPlayers: 2,
  maxPlayers: 10,
  defaultOptions: { ...DEFAULT_OPTIONS },
};

// ---------- helpers ----------

const clone = (o) => JSON.parse(JSON.stringify(o));

function rand(s) { // mulberry32, state kept in s.rng
  let t = (s.rng = (s.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function shuffle(s, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand(s) * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function isWild(card) { return card.kind === 'prism' || card.kind === 'prism4'; }

export function cardPoints(card) {
  if (card.kind === 'number') return card.value;
  if (isWild(card)) return 50;
  return 20;
}

export function cardLabel(card) {
  if (card.kind === 'number') return `${COLOR_NAMES[card.color]} ${card.value}`;
  if (isWild(card)) return KIND_NAMES[card.kind];
  return `${COLOR_NAMES[card.color]} ${KIND_NAMES[card.kind]}`;
}

// 108 cards: per color one 0, two each of 1-9, two Block, two Flip, two +2; plus 4 Prism and 4 Prism +4.
export function buildDeck() {
  const deck = [];
  let n = 0;
  const add = (color, kind, value = null) => deck.push({ id: `c${n++}`, color, kind, value });
  for (const color of COLORS) {
    add(color, 'number', 0);
    for (let v = 1; v <= 9; v++) { add(color, 'number', v); add(color, 'number', v); }
    for (const kind of ['block', 'flip', 'plus2']) { add(color, kind); add(color, kind); }
  }
  for (let i = 0; i < 4; i++) { add(null, 'prism'); add(null, 'prism4'); }
  return deck;
}

function normOptions(options = {}) {
  const o = { ...DEFAULT_OPTIONS, ...options };
  o.handSize = Math.max(1, Math.min(15, Math.floor(Number(o.handSize) || 7)));
  o.clashPenalty = Math.max(0, Math.min(10, Math.floor(Number(o.clashPenalty ?? 2))));
  o.targetScore = Math.max(0, Math.floor(Number(o.targetScore) || 0));
  o.stacking = !!o.stacking;
  o.drawUntilPlayable = !!o.drawUntilPlayable;
  o.strictPlusFour = o.strictPlusFour !== false;
  if (o.seed === undefined || o.seed === null || !Number.isFinite(Number(o.seed))) {
    o.seed = Math.floor(Math.random() * 2 ** 32);
  }
  o.seed = Number(o.seed) >>> 0;
  return o;
}

const top = (s) => s.discard[s.discard.length - 1];
const idxOf = (s, pid) => s.players.findIndex((p) => p.id === pid);
const step = (s, from, k = 1) => {
  const n = s.players.length;
  return (((from + s.direction * k) % n) + n) % n;
};

// ---------- setup ----------

export function createGame(playerIds, options = {}) {
  if (!Array.isArray(playerIds)) throw new Error('playerIds must be an array');
  const ids = playerIds.map(String);
  if (ids.length < MANIFEST.minPlayers || ids.length > MANIFEST.maxPlayers) {
    throw new Error(`Chroma Clash needs ${MANIFEST.minPlayers} to ${MANIFEST.maxPlayers} players`);
  }
  if (new Set(ids).size !== ids.length) throw new Error('player ids must be unique');
  const opts = normOptions(options);
  const s = {
    game: GAME_ID,
    schema: 1,
    options: opts,
    rng: opts.seed,
    players: ids.map((id) => ({ id, hand: [], score: 0, safe: false, primed: false })),
    drawPile: [],
    discard: [],
    currentColor: null,
    direction: 1,
    turn: 0,
    dealer: ids.length - 1,
    round: 0,
    phase: 'playing',
    pendingDraw: 0,
    pendingKind: null,
    hasDrawn: false,
    drawnCardId: null,
    vulnerable: null,
    roundWinner: null,
    roundPoints: 0,
    winner: null,
    seq: 0,
  };
  startRound(s);
  return s;
}

function startRound(s) {
  s.round += 1;
  s.dealer = (s.dealer + 1) % s.players.length;
  s.direction = 1;
  s.drawPile = shuffle(s, buildDeck());
  s.discard = [];
  for (const p of s.players) { p.hand = []; p.safe = false; p.primed = false; }
  for (let i = 0; i < s.options.handSize; i++) {
    for (const p of s.players) p.hand.push(s.drawPile.pop());
  }
  // Starting card is always a number card; anything else goes back and the pile is reshuffled.
  for (;;) {
    const c = s.drawPile.pop();
    if (c.kind === 'number') { s.discard.push(c); break; }
    s.drawPile.unshift(c);
    shuffle(s, s.drawPile);
  }
  s.currentColor = top(s).color;
  s.turn = (s.dealer + 1) % s.players.length;
  s.phase = 'playing';
  s.pendingDraw = 0;
  s.pendingKind = null;
  s.hasDrawn = false;
  s.drawnCardId = null;
  s.vulnerable = null;
  s.roundWinner = null;
  s.roundPoints = 0;
}

// ---------- rules ----------

export function canPlay(s, hand, card) {
  if (s.pendingDraw > 0) {
    if (s.pendingKind === 'plus2') return card.kind === 'plus2' || card.kind === 'prism4';
    return card.kind === 'prism4';
  }
  if (card.kind === 'prism') return true;
  if (card.kind === 'prism4') {
    if (!s.options.strictPlusFour) return true;
    return !hand.some((c) => c.id !== card.id && c.color === s.currentColor);
  }
  if (card.color === s.currentColor) return true;
  const t = top(s);
  if (card.kind === 'number') return t.kind === 'number' && t.value === card.value;
  return t.kind === card.kind;
}

function drawCards(s, pidx, count, events, reason) {
  const p = s.players[pidx];
  const got = [];
  for (let i = 0; i < count; i++) {
    if (s.drawPile.length === 0) {
      if (s.discard.length <= 1) break;
      const keep = s.discard.pop();
      s.drawPile = shuffle(s, s.discard);
      s.discard = [keep];
      events.push({ type: 'reshuffled', count: s.drawPile.length });
    }
    const c = s.drawPile.pop();
    p.hand.push(c);
    got.push(c);
  }
  if (got.length) {
    p.safe = false;
    events.push({ type: 'drew', playerId: p.id, count: got.length, reason, cards: got });
  }
  return got;
}

export function getLegalActions(s, pid) {
  const out = [];
  const i = idxOf(s, pid);
  if (i < 0) return out;
  if (s.phase === 'roundOver') return [{ type: 'nextRound' }];
  if (s.phase !== 'playing') return out;
  const p = s.players[i];
  const isTurn = i === s.turn;
  if (isTurn) {
    if (s.hasDrawn) {
      const c = p.hand.find((h) => h.id === s.drawnCardId);
      if (c && canPlay(s, p.hand, c)) out.push({ type: 'play', cardId: c.id, needsColor: isWild(c) });
      out.push({ type: 'pass' });
    } else {
      for (const c of p.hand) if (canPlay(s, p.hand, c)) out.push({ type: 'play', cardId: c.id, needsColor: isWild(c) });
      out.push({ type: 'draw', count: s.pendingDraw || 1 });
    }
    if (p.hand.length === 2 && !p.primed && out.some((a) => a.type === 'play')) out.push({ type: 'clash' });
  }
  if (p.hand.length === 1 && !p.safe && s.vulnerable === pid) out.push({ type: 'clash' });
  if (s.vulnerable && s.vulnerable !== pid) out.push({ type: 'catch', targetId: s.vulnerable });
  return out;
}

const err = (code, error) => ({ ok: false, code, error });

export function applyAction(state, playerId, action) {
  if (!state || state.game !== GAME_ID) return err('bad_state', 'Not a Chroma Clash state');
  if (!action || typeof action.type !== 'string') return err('bad_action', 'Action needs a type');
  const s = clone(state);
  const pid = String(playerId);
  const i = idxOf(s, pid);
  if (i < 0) return err('not_player', 'You are not in this game');
  const events = [];
  const p = s.players[i];
  const isTurn = i === s.turn;

  const closeCatchWindow = () => { if (s.vulnerable && s.vulnerable !== pid) s.vulnerable = null; };
  const endTurn = (next) => {
    s.turn = next;
    s.hasDrawn = false;
    s.drawnCardId = null;
    events.push({ type: 'turn', playerId: s.players[s.turn].id });
  };

  switch (action.type) {
    case 'play': {
      if (s.phase !== 'playing') return err('wrong_phase', 'The round is over');
      if (!isTurn) return err('not_your_turn', 'It is not your turn');
      const ci = p.hand.findIndex((c) => c.id === action.cardId);
      if (ci < 0) return err('no_card', 'That card is not in your hand');
      const card = p.hand[ci];
      if (s.hasDrawn && card.id !== s.drawnCardId) return err('drawn_only', 'After drawing you can only play the card you drew');
      if (!canPlay(s, p.hand, card)) return err('illegal_card', `${cardLabel(card)} can't be played now`);
      if (isWild(card) && !COLORS.includes(action.color)) return err('need_color', 'Pick a color for a Prism card');
      closeCatchWindow();
      p.hand.splice(ci, 1);
      s.discard.push(card);
      s.currentColor = isWild(card) ? action.color : card.color;
      events.push({ type: 'played', playerId: pid, card, color: s.currentColor });

      if (p.hand.length === 1) {
        if (action.clash || p.primed) { p.safe = true; events.push({ type: 'clash', playerId: pid }); }
        else s.vulnerable = pid;
      }
      p.primed = false;

      const n = s.players.length;
      let next;
      if (card.kind === 'block') {
        events.push({ type: 'blocked', playerId: s.players[step(s, i)].id });
        next = step(s, i, 2);
      } else if (card.kind === 'flip') {
        s.direction *= -1;
        events.push({ type: 'flipped', direction: s.direction });
        if (n === 2) { events.push({ type: 'blocked', playerId: s.players[step(s, i)].id }); next = i; }
        else next = step(s, i, 1);
      } else if (card.kind === 'plus2' || card.kind === 'prism4') {
        const amt = card.kind === 'plus2' ? 2 : 4;
        const victim = step(s, i, 1);
        if (s.options.stacking && p.hand.length > 0) {
          s.pendingDraw += amt;
          s.pendingKind = card.kind;
          next = victim;
        } else {
          const total = s.pendingDraw + amt;
          s.pendingDraw = 0; s.pendingKind = null;
          drawCards(s, victim, total, events, 'penalty');
          events.push({ type: 'blocked', playerId: s.players[victim].id });
          next = step(s, i, 2);
        }
      } else {
        next = step(s, i, 1);
      }

      if (p.hand.length === 0) { endRound(s, i, events); break; }
      endTurn(next);
      break;
    }
    case 'draw': {
      if (s.phase !== 'playing') return err('wrong_phase', 'The round is over');
      if (!isTurn) return err('not_your_turn', 'It is not your turn');
      if (s.hasDrawn) return err('already_drew', 'You already drew this turn');
      closeCatchWindow();
      if (s.pendingDraw > 0) {
        const total = s.pendingDraw;
        s.pendingDraw = 0; s.pendingKind = null;
        drawCards(s, i, total, events, 'penalty');
        endTurn(step(s, i, 1));
        break;
      }
      let playable = null;
      if (s.options.drawUntilPlayable) {
        for (;;) {
          const got = drawCards(s, i, 1, events, 'draw');
          if (!got.length) break;
          if (canPlay(s, p.hand, got[0])) { playable = got[0]; break; }
        }
      } else {
        const got = drawCards(s, i, 1, events, 'draw');
        if (got.length && canPlay(s, p.hand, got[0])) playable = got[0];
      }
      if (playable) { s.hasDrawn = true; s.drawnCardId = playable.id; }
      else { events.push({ type: 'passed', playerId: pid }); endTurn(step(s, i, 1)); }
      break;
    }
    case 'pass': {
      if (s.phase !== 'playing') return err('wrong_phase', 'The round is over');
      if (!isTurn) return err('not_your_turn', 'It is not your turn');
      if (!s.hasDrawn) return err('must_draw', 'Draw before you pass');
      closeCatchWindow();
      events.push({ type: 'passed', playerId: pid });
      endTurn(step(s, i, 1));
      break;
    }
    case 'clash': {
      if (s.phase !== 'playing') return err('wrong_phase', 'The round is over');
      if (p.hand.length === 1 && !p.safe) {
        p.safe = true;
        if (s.vulnerable === pid) s.vulnerable = null;
        events.push({ type: 'clash', playerId: pid });
      } else if (isTurn && p.hand.length === 2) {
        p.primed = true;
        events.push({ type: 'clashPrimed', playerId: pid });
      } else return err('no_clash', 'Call Clash when you are down to your last card');
      break;
    }
    case 'catch': {
      if (s.phase !== 'playing') return err('wrong_phase', 'The round is over');
      // targetId is optional: a client can show one Catch button whenever an opponent
      // is down to one card, without revealing whether they called Clash.
      const target = action.targetId == null ? s.vulnerable : String(action.targetId);
      if (!target || s.vulnerable !== target) return err('not_catchable', 'Nobody to catch right now');
      if (target === pid) return err('self_catch', 'You cannot catch yourself');
      const ti = idxOf(s, target);
      s.vulnerable = null;
      events.push({ type: 'caught', playerId: target, by: pid, penalty: s.options.clashPenalty });
      drawCards(s, ti, s.options.clashPenalty, events, 'caught');
      break;
    }
    case 'nextRound': {
      if (s.phase !== 'roundOver') return err('wrong_phase', 'The round is still going');
      startRound(s);
      events.push({ type: 'roundStart', round: s.round, playerId: s.players[s.turn].id });
      break;
    }
    default:
      return err('bad_action', `Unknown action ${action.type}`);
  }
  s.seq += 1;
  return { ok: true, state: s, events };
}

function endRound(s, wi, events) {
  const w = s.players[wi];
  let pts = 0;
  for (const p of s.players) if (p !== w) for (const c of p.hand) pts += cardPoints(c);
  w.score += pts;
  s.vulnerable = null;
  s.pendingDraw = 0; s.pendingKind = null;
  s.hasDrawn = false; s.drawnCardId = null;
  s.roundWinner = w.id;
  s.roundPoints = pts;
  const t = s.options.targetScore;
  if (t === 0 || w.score >= t) {
    s.phase = 'gameOver';
    s.winner = w.id;
  } else s.phase = 'roundOver';
  events.push({ type: 'roundOver', winnerId: w.id, points: pts, scores: scores(s) });
  if (s.phase === 'gameOver') events.push({ type: 'gameOver', winnerId: w.id, scores: scores(s) });
}

const scores = (s) => Object.fromEntries(s.players.map((p) => [p.id, p.score]));

// ---------- host helpers ----------

export function removePlayer(state, playerId) {
  const s = clone(state);
  const i = idxOf(s, String(playerId));
  if (i < 0) return err('not_player', 'No such player');
  const events = [{ type: 'left', playerId: String(playerId) }];
  const [gone] = s.players.splice(i, 1);
  s.drawPile.unshift(...gone.hand);
  if (s.vulnerable === gone.id) s.vulnerable = null;
  const n = s.players.length;
  if (n < MANIFEST.minPlayers) {
    if (n === 1 && s.phase !== 'gameOver') {
      s.phase = 'gameOver';
      s.winner = s.players[0].id;
      events.push({ type: 'gameOver', winnerId: s.winner, scores: scores(s), reason: 'opponentsLeft' });
    }
    if (n === 0) s.phase = 'gameOver';
    s.turn = 0;
  } else if (i < s.turn) {
    s.turn -= 1;
  } else if (i === s.turn) {
    s.turn = s.direction === 1 ? i % n : (i - 1 + n) % n;
    s.hasDrawn = false; s.drawnCardId = null;
    events.push({ type: 'turn', playerId: s.players[s.turn].id });
  }
  if (s.dealer >= n) s.dealer = 0;
  s.seq += 1;
  return { ok: true, state: s, events };
}

// What one player may see. playerId null gives a spectator view.
export function getPlayerView(s, playerId = null) {
  const me = playerId == null ? null : s.players.find((p) => p.id === String(playerId));
  const cur = s.players[s.turn];
  return {
    gameId: GAME_ID,
    seq: s.seq,
    round: s.round,
    phase: s.phase,
    you: me ? me.id : null,
    hand: me ? clone(me.hand) : [],
    players: s.players.map((p, i) => ({
      id: p.id, cardCount: p.hand.length, score: p.score, safe: p.safe, isTurn: i === s.turn,
      ...(s.phase !== 'playing' ? { hand: clone(p.hand) } : {}), // hands are revealed for scoring
    })),
    turn: cur ? cur.id : null,
    direction: s.direction,
    topCard: s.discard.length ? clone(top(s)) : null,
    currentColor: s.currentColor,
    drawPileCount: s.drawPile.length,
    discardCount: s.discard.length,
    pendingDraw: s.pendingDraw,
    pendingKind: s.pendingKind,
    hasDrawn: me && cur && me.id === cur.id ? s.hasDrawn : false,
    drawnCardId: me && cur && me.id === cur.id ? s.drawnCardId : null,
    primed: me ? me.primed : false,
    vulnerable: s.vulnerable,
    legal: me ? getLegalActions(s, me.id) : [],
    options: { ...s.options, seed: undefined },
    roundWinner: s.roundWinner,
    roundPoints: s.roundPoints,
    winner: s.winner,
  };
}

// Strip private card faces from events before sending them to a player.
export function getEventsView(events, playerId = null) {
  return events.map((e) => {
    if (e.type === 'drew' && e.playerId !== playerId) { const { cards, ...rest } = e; return rest; }
    return e;
  });
}

export function isGameOver(s) { return s.phase === 'gameOver'; }

export function getResult(s) {
  return { winnerId: s.winner, scores: scores(s), rounds: s.round };
}

// ---------- bot ----------

// A simple, deterministic bot. Returns an action for its turn, or a catch/clash
// reaction when one is available, or null when it has nothing to do.
export function botAction(s, playerId) {
  const pid = String(playerId);
  const i = idxOf(s, pid);
  if (i < 0 || s.phase !== 'playing') return null;
  const p = s.players[i];
  const legal = getLegalActions(s, pid);
  if (legal.some((a) => a.type === 'clash') && p.hand.length === 1) return { type: 'clash' };
  if (i !== s.turn) {
    const c = legal.find((a) => a.type === 'catch');
    return c ? { type: 'catch', targetId: c.targetId } : null;
  }
  const plays = legal.filter((a) => a.type === 'play').map((a) => p.hand.find((h) => h.id === a.cardId));
  if (!plays.length) return legal.find((a) => a.type === 'pass') ? { type: 'pass' } : { type: 'draw' };

  const nextPlayer = s.players[step(s, i, 1)];
  const threat = nextPlayer.hand.length <= 2;
  const rank = (c) => {
    if (c.kind === 'prism4') return threat ? 90 : 5;
    if (c.kind === 'prism') return 10;
    if (c.kind === 'number') return 30 + c.value + (c.color === s.currentColor ? 2 : 0);
    return threat ? 80 : 45; // block, flip, +2
  };
  plays.sort((a, b) => rank(b) - rank(a) || (a.id < b.id ? -1 : 1));
  const card = plays[0];
  const action = { type: 'play', cardId: card.id };
  if (isWild(card)) {
    const counts = Object.fromEntries(COLORS.map((c) => [c, 0]));
    for (const h of p.hand) if (h.id !== card.id && h.color) counts[h.color] += 1;
    action.color = COLORS.reduce((a, b) => (counts[b] > counts[a] ? b : a), COLORS[0]);
  }
  if (p.hand.length === 2) action.clash = true;
  return action;
}
