// Turbo Tumble rules and physics. Pure logic (no DOM), unit-tested in Node.
//
// Top-down kart racing. Karts drive themselves forward; you steer, pull the
// stick down to brake/reverse, and press the button to use your item.
// A Grand Prix is RACES races of LAPS laps; points by finishing place.

import { TRACKS, buildTrack, nearest, SAMPLES, WORLD_W, WORLD_H } from './race-tracks.js';

export const LAPS = 3;
export const RACES = 3;
export const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
export const ITEMS = {
  rocket: { icon: '🚀', name: 'Rocket' },
  oil: { icon: '🛢️', name: 'Oil slick' },
  bomb: { icon: '💣', name: 'Bomb' },
};
export const KART_R = 1.4;

const MAX_SPEED = 30;
const GRASS_SPEED = 12;
const ACCEL = 24;
const BRAKE = 45;
const REVERSE_MAX = -10;
const TURN = 2.7;          // rad/s at full lock
const BOOST_MULT = 1.5;
const ROCKET_TIME = 1.6;
const PAD_TIME = 0.9;
const SPIN_TIME = 1.1;
const BOX_RESPAWN = 3;
const COUNTDOWN = 3;
const RESULTS_TIME = 6;
const FINISH_GRACE = 25;   // seconds the others get after the first finisher
const CATCHUP = 0.1;       // up to +10% top speed for the kart in last place

export function createRace(rng = Math.random) {
  return {
    rng,
    phase: 'lobby', // lobby | countdown | play | roundover | matchover
    timer: 0,
    time: 0,
    race: 0,
    trackNo: 0,
    track: buildTrack(TRACKS[0]),
    players: new Map(),
    order: [],
    hazards: [],     // oil slicks {x, y, owner, age}
    bombs: [],       // {x, y, vx, vy, owner, t}
    finishers: [],   // ids in finishing order
    endIn: null,     // countdown after the first finisher
    results: null,   // [{id, place, points}] for the last race
    matchWinner: null,
  };
}

export function addPlayer(g, id, name, color) {
  let p = g.players.get(id);
  if (p) { p.name = name; p.connected = true; if (color) p.color = color; return p; }
  p = {
    id, name, color: color || '#ff4d6d', connected: true,
    inRace: false,
    x: 0, y: 0, a: 0, speed: 0,
    ix: 0, iy: 0,
    prog: 0, idx: 0, onTrack: true,
    item: null, boostT: 0, spinT: 0, padCool: 0,
    finished: false, place: 0, finishTime: 0,
    points: 0, lastPlace: 0,
  };
  g.players.set(id, p);
  g.order.push(id);
  return p;
}

export function removePlayer(g, id) {
  g.players.delete(id);
  g.order = g.order.filter((x) => x !== id);
}

export function setConnected(g, id, c) {
  const p = g.players.get(id);
  if (!p) return;
  p.connected = c;
  if (!c) { p.ix = 0; p.iy = 0; }
}

export function setInput(g, id, x, y) {
  const p = g.players.get(id);
  if (!p) return;
  p.ix = Math.max(-1, Math.min(1, Number(x) || 0));
  p.iy = Math.max(-1, Math.min(1, Number(y) || 0));
}

const racers = (g) => [...g.players.values()].filter((p) => p.inRace);
export const canStart = (g) => (g.phase === 'lobby' || g.phase === 'matchover') && [...g.players.values()].some((p) => p.connected);

export function startMatch(g) {
  if (!canStart(g)) return false;
  for (const p of g.players.values()) { p.points = 0; p.lastPlace = 0; }
  g.race = 0;
  g.matchWinner = null;
  g.trackNo = Math.floor(g.rng() * TRACKS.length);
  startRace(g);
  return true;
}

export function backToLobby(g) {
  g.phase = 'lobby';
  for (const p of g.players.values()) p.inRace = false;
}

function startRace(g) {
  g.race++;
  if (g.race > 1) g.trackNo = (g.trackNo + 1) % TRACKS.length;
  g.track = buildTrack(TRACKS[g.trackNo]);
  g.phase = 'countdown';
  g.timer = COUNTDOWN;
  g.time = 0;
  g.hazards = [];
  g.bombs = [];
  g.finishers = [];
  g.endIn = null;
  g.results = null;
  for (const b of g.track.boxes) { b.active = true; b.respawn = 0; }

  // Starting grid: two columns behind the line, last race's leader at the back.
  const grid = [...g.players.values()].filter((p) => p.connected)
    .sort((a, b) => (b.lastPlace || 0) - (a.lastPlace || 0) || g.rng() - 0.5);
  const tr = g.track, s0 = tr.pts[0];
  const ang = Math.atan2(s0.ty, s0.tx);
  grid.forEach((p, i) => {
    const row = Math.floor(i / 2), col = i % 2 ? 1 : -1;
    const back = 4 + row * 4.2, side = col * tr.width * 0.22;
    Object.assign(p, {
      inRace: true,
      x: s0.x - s0.tx * back + s0.nx * side,
      y: s0.y - s0.ty * back + s0.ny * side,
      a: ang, speed: 0, item: null, boostT: 0, spinT: 0, padCool: 0,
      finished: false, place: 0, finishTime: 0,
    });
    const n = nearest(tr, p.x, p.y);
    p.idx = n.i;
    p.prog = n.i > SAMPLES / 2 ? n.i - SAMPLES : n.i; // behind the line = slightly negative
    p.onTrack = true;
  });
  for (const p of g.players.values()) if (!grid.includes(p)) p.inRace = false;
}

// Laps completed so far (0-based lap you're on), capped for display.
export const lapOf = (p) => Math.min(LAPS, Math.max(1, Math.floor(p.prog / SAMPLES) + 1));

// Current race order: finishers first, then by distance travelled.
export function standings(g) {
  return racers(g).sort((a, b) => {
    if (a.finished && b.finished) return a.place - b.place;
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    return b.prog - a.prog;
  });
}

function rollItem(g, place, n) {
  const f = n > 1 ? (place - 1) / (n - 1) : 0.5; // 0 = leader, 1 = last
  const w = { rocket: 1 + 3 * f, bomb: 1.2 + f, oil: 2 - 1.2 * f };
  let r = g.rng() * (w.rocket + w.bomb + w.oil);
  for (const k of ['rocket', 'bomb', 'oil']) { if ((r -= w[k]) <= 0) return k; }
  return 'oil';
}

export function useItem(g, id) {
  const p = g.players.get(id);
  if (!p || !p.inRace || g.phase !== 'play' || !p.item || p.spinT > 0) return null;
  const item = p.item;
  p.item = null;
  const fx = Math.cos(p.a), fy = Math.sin(p.a);
  if (item === 'rocket') p.boostT = Math.max(p.boostT, ROCKET_TIME);
  if (item === 'oil') g.hazards.push({ x: p.x - fx * 3.2, y: p.y - fy * 3.2, owner: id, age: 0 });
  if (item === 'bomb') {
    const v = Math.max(p.speed, 0) + 26;
    g.bombs.push({ x: p.x + fx * 2.5, y: p.y + fy * 2.5, vx: fx * v, vy: fy * v, owner: id, t: 1.3 });
  }
  return { type: 'use', id, item, x: p.x, y: p.y };
}

function spin(p, strength = 1) {
  if (p.spinT > 0) return false;
  p.spinT = SPIN_TIME * strength;
  p.speed *= 0.35;
  p.boostT = 0;
  return true;
}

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
    drive(g, dt, ev, true);
    g.timer -= dt;
    if (g.timer <= 0) {
      if (g.race >= RACES) { g.phase = 'matchover'; ev.push({ type: 'matchover', id: g.matchWinner }); }
      else { startRace(g); ev.push({ type: 'race', n: g.race }); }
    }
    return ev;
  }
  if (g.phase !== 'play') return ev;

  g.time += dt;
  drive(g, dt, ev, false);

  // Race end: everyone still connected has finished, or the grace timer ran out.
  const active = racers(g).filter((p) => p.connected);
  if (g.endIn != null) g.endIn -= dt;
  if ((active.length && active.every((p) => p.finished)) || (g.endIn != null && g.endIn <= 0) || !active.length) finishRace(g, ev);
  return ev;
}

function finishRace(g, ev) {
  const order = standings(g);
  g.results = order.map((p, i) => {
    const pts = POINTS[i] ?? 0;
    p.points += pts;
    p.lastPlace = i + 1;
    if (!p.finished) p.place = i + 1;
    return { id: p.id, place: i + 1, points: pts, finished: p.finished };
  });
  if (g.race >= RACES) {
    const best = [...g.players.values()].filter((p) => p.lastPlace).sort((a, b) => b.points - a.points || a.lastPlace - b.lastPlace)[0];
    g.matchWinner = best ? best.id : null;
  }
  g.phase = 'roundover';
  g.timer = RESULTS_TIME;
  ev.push({ type: 'raceover', results: g.results });
}

function drive(g, dt, ev, coast) {
  const tr = g.track;
  const list = racers(g);
  const order = standings(g);
  const n = order.length;

  for (const p of list) {
    p.padCool = Math.max(0, p.padCool - dt);
    if (p.spinT > 0) {
      p.spinT -= dt;
      p.a += 11 * dt;
      p.speed *= Math.exp(-2.5 * dt);
    } else {
      const place = order.indexOf(p);
      const catchup = n > 1 ? 1 + CATCHUP * (place / (n - 1)) : 1;
      p.boostT = Math.max(0, p.boostT - dt);
      const boosting = p.boostT > 0;
      let top = (p.onTrack ? MAX_SPEED : GRASS_SPEED) * catchup;
      if (boosting) top = MAX_SPEED * BOOST_MULT;
      const braking = !coast && p.iy > 0.5 && !boosting;
      if (coast && p.finished) top *= 0.5;
      if (!p.connected) top = 0;
      if (braking) p.speed = Math.max(REVERSE_MAX, p.speed - BRAKE * dt);
      else if (p.speed < top) p.speed = Math.min(top, p.speed + (boosting ? ACCEL * 3 : ACCEL) * dt);
      else p.speed -= (p.speed - top) * Math.min(1, 3 * dt);
      const grip = Math.max(-1, Math.min(1, p.speed / 8));
      p.a += p.ix * TURN * grip * dt;
    }
    p.x += Math.cos(p.a) * p.speed * dt;
    p.y += Math.sin(p.a) * p.speed * dt;

    // Edges of the world: bounce back in.
    if (p.x < KART_R) { p.x = KART_R; p.speed *= 0.5; }
    if (p.x > WORLD_W - KART_R) { p.x = WORLD_W - KART_R; p.speed *= 0.5; }
    if (p.y < KART_R) { p.y = KART_R; p.speed *= 0.5; }
    if (p.y > WORLD_H - KART_R) { p.y = WORLD_H - KART_R; p.speed *= 0.5; }

    // Track progress (only accept moves to nearby centerline points, so the
    // other side of the track can't count as progress).
    const near = nearest(tr, p.x, p.y);
    p.onTrack = near.d <= tr.width / 2;
    let delta = near.i - p.idx;
    if (delta > SAMPLES / 2) delta -= SAMPLES;
    if (delta < -SAMPLES / 2) delta += SAMPLES;
    if (Math.abs(delta) < SAMPLES / 8) {
      const lapBefore = Math.floor(p.prog / SAMPLES);
      p.prog += delta;
      p.idx = near.i;
      const lapNow = Math.floor(p.prog / SAMPLES);
      if (!coast && !p.finished && lapNow > lapBefore && lapNow >= 1) {
        if (lapNow >= LAPS) {
          p.finished = true;
          g.finishers.push(p.id);
          p.place = g.finishers.length;
          p.finishTime = g.time;
          if (g.endIn == null) g.endIn = FINISH_GRACE;
          ev.push({ type: 'finish', id: p.id, place: p.place });
        } else ev.push({ type: 'lap', id: p.id, lap: lapNow + 1 });
      }
    }

    if (coast) continue;
    // Boost pads.
    for (const pad of tr.pads) {
      if (p.padCool <= 0 && Math.hypot(p.x - pad.x, p.y - pad.y) < 3.6) {
        p.boostT = Math.max(p.boostT, PAD_TIME);
        p.padCool = 1;
        ev.push({ type: 'pad', id: p.id });
      }
    }
    // Item crystals.
    for (const b of tr.boxes) {
      if (b.active && Math.hypot(p.x - b.x, p.y - b.y) < KART_R + 1.3) {
        b.active = false;
        b.respawn = BOX_RESPAWN;
        if (!p.item) {
          p.item = rollItem(g, order.indexOf(p) + 1, n);
          ev.push({ type: 'item', id: p.id, item: p.item, x: b.x, y: b.y });
        } else ev.push({ type: 'box', x: b.x, y: b.y });
      }
    }
    // Oil slicks.
    for (const h of g.hazards) {
      if (h.hit || (h.owner === p.id && h.age < 1)) continue;
      if (Math.hypot(p.x - h.x, p.y - h.y) < 2.6 && spin(p)) {
        h.hit = true;
        ev.push({ type: 'spin', id: p.id, by: h.owner, x: h.x, y: h.y, cause: 'oil' });
      }
    }
  }
  g.hazards = g.hazards.filter((h) => !h.hit && (h.age += dt) < 25);
  for (const b of tr.boxes) if (!b.active && (b.respawn -= dt) <= 0) b.active = true;

  // Bombs: fly forward, explode on contact or when their fuse runs out.
  for (const b of g.bombs) {
    b.t -= dt;
    b.x += b.vx * dt; b.y += b.vy * dt;
    b.vx *= Math.exp(-1.2 * dt); b.vy *= Math.exp(-1.2 * dt);
    const hit = list.find((p) => (p.id !== b.owner || b.t < 0.9) && Math.hypot(p.x - b.x, p.y - b.y) < KART_R + 1);
    if (hit || b.t <= 0 || b.x < 0 || b.y < 0 || b.x > WORLD_W || b.y > WORLD_H) {
      b.done = true;
      if (coast) continue;
      ev.push({ type: 'boom', x: b.x, y: b.y, by: b.owner });
      for (const p of list) {
        if (Math.hypot(p.x - b.x, p.y - b.y) < 6.5 && spin(p, 1.2)) ev.push({ type: 'spin', id: p.id, by: b.owner, x: p.x, y: p.y, cause: 'bomb' });
      }
    }
  }
  g.bombs = g.bombs.filter((b) => !b.done);

  // Kart-to-kart bumps.
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d >= KART_R * 2 || d === 0) continue;
      const nx = dx / d, ny = dy / d, push = (KART_R * 2 - d) / 2;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      const rel = Math.abs(a.speed - b.speed);
      if (rel > 6 && !coast) ev.push({ type: 'bump', a: a.id, b: b.id, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, strength: rel });
      // The kart that rammed loses a bit; the one hit gets nudged.
      const avg = (a.speed + b.speed) / 2;
      a.speed = a.speed * 0.7 + avg * 0.3;
      b.speed = b.speed * 0.7 + avg * 0.3;
    }
  }
}
