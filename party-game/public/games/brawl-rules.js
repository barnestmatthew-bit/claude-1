// Blob Brawl rules and physics. Pure logic, no DOM, so it runs in Node tests too.
//
// Everyone is a blob on a round platform that shrinks. Steer with the joystick,
// hit DASH to slam into people. Fall off and you're out; last blob standing wins
// the round. First to WINS_TO_WIN round wins takes the match.

export const COLORS = ['#ff4d6d', '#3fa7ff', '#ffd23f', '#3ddc97', '#b388ff', '#ff8f3f', '#4ef0f0', '#ff7bd5'];
export const WINS_TO_WIN = 3;

export const ARENA_START = 10;
export const ARENA_MIN = 4.2;
const SHRINK_DELAY = 8;     // seconds into a round before the floor starts shrinking
const SHRINK_TIME = 45;     // seconds to go from ARENA_START to ARENA_MIN
const RADIUS = 0.75;
const ACCEL = 26;
const DRAG = 2.6;           // velocity damping per second
const DASH_SPEED = 15;
const DASH_TIME = 0.22;     // seconds of heavy "ram" mass after a dash
const DASH_COOLDOWN = 1.4;
const BOUNCE = 1.35;        // >1 makes hits extra springy (it's a party game)
const COUNTDOWN = 3;
const ROUND_OVER_TIME = 4;
const POWER_EVERY = [6, 11]; // seconds between power-up spawns (random in range)
const POWER_TIME = 6;
const KO_CREDIT_TIME = 3;   // last hitter within this many seconds gets the knock-out

export function createGame(rng = Math.random) {
  return {
    rng,
    phase: 'lobby',         // lobby | countdown | play | roundover | matchover
    timer: 0,               // seconds left in countdown / roundover
    time: 0,                // seconds since round start
    round: 0,
    arena: ARENA_START,
    players: new Map(),     // id -> player
    order: [],              // join order, for VIP + colors
    power: null,            // {x, y} or null
    powerIn: 8,
    roundWinner: null,
    matchWinner: null,
  };
}

export function addPlayer(g, id, name, color) {
  let p = g.players.get(id);
  if (p) { p.name = name; p.connected = true; if (color) p.color = color; return p; }
  const used = new Set([...g.players.values()].map((q) => q.color));
  p = {
    id, name,
    color: color || COLORS.find((c) => !used.has(c)) || COLORS[g.players.size % COLORS.length],
    connected: true,
    inRound: false, alive: false,
    x: 0, y: 0, vx: 0, vy: 0,
    ix: 0, iy: 0,             // joystick
    fx: 1, fy: 0,             // facing
    dashT: 0, cooldown: 0,
    bigT: 0,                  // power-up time left
    fall: 0,                  // fall animation progress
    lastHitBy: null, lastHitAt: -99,
    wins: 0, kos: 0,
  };
  g.players.set(id, p);
  g.order.push(id);
  return p;
}

export function removePlayer(g, id) {
  g.players.delete(id);
  g.order = g.order.filter((x) => x !== id);
}

export function setConnected(g, id, connected) {
  const p = g.players.get(id);
  if (!p) return;
  p.connected = connected;
  if (!connected) { p.ix = 0; p.iy = 0; }
}

export function vipId(g) {
  return g.order.find((id) => g.players.get(id)?.connected) ?? null;
}

export function setInput(g, id, x, y) {
  const p = g.players.get(id);
  if (!p) return;
  x = Number(x) || 0; y = Number(y) || 0;
  const len = Math.hypot(x, y);
  if (len > 1) { x /= len; y /= len; }
  p.ix = x; p.iy = y;
}

export function dash(g, id) {
  const p = g.players.get(id);
  if (!p || !p.alive || g.phase !== 'play' || p.cooldown > 0) return false;
  let dx = p.ix, dy = p.iy;
  if (Math.hypot(dx, dy) < 0.2) { dx = p.fx; dy = p.fy; }
  const len = Math.hypot(dx, dy) || 1;
  p.vx = (dx / len) * DASH_SPEED;
  p.vy = (dy / len) * DASH_SPEED;
  p.dashT = DASH_TIME;
  p.cooldown = DASH_COOLDOWN;
  return true;
}

export const radiusOf = (p) => RADIUS * (p.bigT > 0 ? 1.45 : 1);
const massOf = (p) => (p.bigT > 0 ? 2.5 : 1) * (p.dashT > 0 ? 2.5 : 1);

function contenders(g) {
  return [...g.players.values()].filter((p) => p.connected);
}

export function canStart(g) {
  return (g.phase === 'lobby' || g.phase === 'matchover') && contenders(g).length >= 1;
}

export function startMatch(g) {
  if (!canStart(g)) return false;
  for (const p of g.players.values()) { p.wins = 0; p.kos = 0; }
  g.round = 0;
  g.matchWinner = null;
  startRound(g);
  return true;
}

function startRound(g) {
  g.round++;
  g.phase = 'countdown';
  g.timer = COUNTDOWN;
  g.time = 0;
  g.arena = ARENA_START;
  g.power = null;
  g.powerIn = 7;
  g.roundWinner = null;
  const list = contenders(g);
  const offset = g.rng() * Math.PI * 2;
  list.forEach((p, i) => {
    const a = offset + (i / list.length) * Math.PI * 2;
    const r = list.length === 1 ? 0 : ARENA_START * 0.6;
    Object.assign(p, {
      inRound: true, alive: true, fall: 0,
      x: Math.cos(a) * r, y: Math.sin(a) * r, vx: 0, vy: 0,
      fx: -Math.cos(a) || 1, fy: -Math.sin(a),
      dashT: 0, cooldown: 0, bigT: 0, lastHitBy: null, lastHitAt: -99,
    });
  });
  for (const p of g.players.values()) if (!list.includes(p)) { p.inRound = false; p.alive = false; }
}

export function backToLobby(g) {
  g.phase = 'lobby';
  for (const p of g.players.values()) { p.inRound = false; p.alive = false; }
}

// Advance the game by dt seconds. Returns a list of events for sound/vibration/UI.
export function step(g, dt) {
  const ev = [];
  dt = Math.min(dt, 0.05);

  if (g.phase === 'countdown') {
    const before = Math.ceil(g.timer);
    g.timer -= dt;
    if (Math.ceil(g.timer) !== before && g.timer > 0) ev.push({ type: 'tick', n: Math.ceil(g.timer) });
    if (g.timer <= 0) { g.phase = 'play'; ev.push({ type: 'go' }); }
    return ev;
  }

  if (g.phase === 'roundover') {
    g.timer -= dt;
    physics(g, dt, ev);
    if (g.timer <= 0) {
      if (g.matchWinner != null) { g.phase = 'matchover'; ev.push({ type: 'matchover', id: g.matchWinner }); }
      else startRound(g), ev.push({ type: 'round', n: g.round });
    }
    return ev;
  }

  if (g.phase !== 'play') return ev;

  g.time += dt;
  const shrink = Math.min(1, Math.max(0, (g.time - SHRINK_DELAY) / SHRINK_TIME));
  g.arena = ARENA_START + (ARENA_MIN - ARENA_START) * shrink;

  // Power-up: a glowing orb that makes you big and heavy for a few seconds.
  if (!g.power) {
    g.powerIn -= dt;
    if (g.powerIn <= 0) {
      const a = g.rng() * Math.PI * 2, r = g.rng() * g.arena * 0.6;
      g.power = { x: Math.cos(a) * r, y: Math.sin(a) * r };
      ev.push({ type: 'power' });
    }
  }

  physics(g, dt, ev);

  // Round end?
  const inRound = [...g.players.values()].filter((p) => p.inRound);
  const alive = inRound.filter((p) => p.alive);
  const over = inRound.length <= 1 ? alive.length === 0 : alive.length <= 1;
  if (over) {
    const w = inRound.length > 1 && alive.length === 1 ? alive[0] : null;
    g.roundWinner = w ? w.id : null;
    if (w) {
      w.wins++;
      if (w.wins >= WINS_TO_WIN) g.matchWinner = w.id;
    }
    g.phase = 'roundover';
    g.timer = ROUND_OVER_TIME;
    ev.push({ type: 'roundover', id: g.roundWinner });
  }
  return ev;
}

function physics(g, dt, ev) {
  const list = [...g.players.values()].filter((p) => p.inRound);

  for (const p of list) {
    if (!p.alive) { p.fall = Math.min(1, p.fall + dt * 1.6); continue; }
    p.cooldown = Math.max(0, p.cooldown - dt);
    p.dashT = Math.max(0, p.dashT - dt);
    p.bigT = Math.max(0, p.bigT - dt);
    const accel = ACCEL * (p.bigT > 0 ? 0.8 : 1);
    p.vx += p.ix * accel * dt;
    p.vy += p.iy * accel * dt;
    const damp = Math.exp(-DRAG * dt);
    p.vx *= damp; p.vy *= damp;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (Math.hypot(p.ix, p.iy) > 0.2) { const l = Math.hypot(p.ix, p.iy); p.fx = p.ix / l; p.fy = p.iy / l; }

    if (g.power && Math.hypot(p.x - g.power.x, p.y - g.power.y) < radiusOf(p) + 0.5) {
      p.bigT = POWER_TIME;
      g.power = null;
      g.powerIn = POWER_EVERY[0] + g.rng() * (POWER_EVERY[1] - POWER_EVERY[0]);
      ev.push({ type: 'powerup', id: p.id });
    }
  }

  // Blob-on-blob collisions.
  const alive = list.filter((p) => p.alive);
  for (let i = 0; i < alive.length; i++) {
    for (let j = i + 1; j < alive.length; j++) {
      const a = alive[i], b = alive[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minD = radiusOf(a) + radiusOf(b);
      if (dist >= minD || dist === 0) continue;
      const nx = dx / dist, ny = dy / dist;
      const ma = massOf(a), mb = massOf(b);
      // Push apart.
      const overlap = minD - dist;
      a.x -= nx * overlap * (mb / (ma + mb)); a.y -= ny * overlap * (mb / (ma + mb));
      b.x += nx * overlap * (ma / (ma + mb)); b.y += ny * overlap * (ma / (ma + mb));
      // Bounce.
      const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (rel <= 0) continue;
      const imp = (BOUNCE * rel) / (1 / ma + 1 / mb);
      a.vx -= (imp / ma) * nx; a.vy -= (imp / ma) * ny;
      b.vx += (imp / mb) * nx; b.vy += (imp / mb) * ny;
      a.lastHitBy = b.id; a.lastHitAt = g.time;
      b.lastHitBy = a.id; b.lastHitAt = g.time;
      ev.push({ type: 'hit', a: a.id, b: b.id, strength: rel, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    }
  }

  // Falling off the edge.
  for (const p of alive) {
    if (Math.hypot(p.x, p.y) > g.arena) {
      p.alive = false;
      if (g.phase !== 'play') continue; // round already decided; just let them tumble
      const by = p.lastHitBy != null && g.time - p.lastHitAt < KO_CREDIT_TIME ? p.lastHitBy : null;
      const killer = by != null ? g.players.get(by) : null;
      if (killer) killer.kos++;
      ev.push({ type: 'out', id: p.id, by: killer ? killer.id : null });
    }
  }
}
