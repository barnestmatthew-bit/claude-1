// Turbo Tumble rules and physics. Pure logic (no DOM), unit-tested in Node.
//
// Karts drive themselves forward; you steer, brake (stick down or the BRAKE
// button) and fire items. Barriers line both sides of the track, scenery is
// solid, and karts shove each other around. A Grand Prix is RACES races of LAPS laps.

import { TRACKS, buildTrack, locate, sweeperAngle, SAMPLES, WORLD_W, WORLD_H, RAMP_HEIGHT } from './race-tracks.js?v=v11';

export const LAPS = 3;
export const RACES = 3;
export const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
export const ITEMS = {
  rocket: { icon: '🚀', name: 'Rocket boost' },
  turbo: { icon: '🔥', name: 'Triple turbo', uses: 3 },
  oil: { icon: '🛢️', name: 'Oil slick' },
  bomb: { icon: '💣', name: 'Bouncing bomb' },
  missile: { icon: '🎯', name: 'Homing missile' },
  shield: { icon: '🛡️', name: 'Shield' },
  shock: { icon: '🌀', name: 'Shockwave' },
  mine: { icon: '☠️', name: 'Spike mine' },
};
// Things that wipe you out (you vanish and respawn) rather than just spin you.
export const DEADLY = { gap: 'fell into the canyon', water: 'fell in the water', pit: 'drove into the lava', missile: 'missile', mine: 'spike mine' };
export const ITEM_IDS = Object.keys(ITEMS);
export const KART_R = 1.4;

const MAX_SPEED = 30;
const CURB_SPEED = 24;     // on the curb strip at the edge of the track
const ACCEL = 24;
const BRAKE = 45;
const REVERSE_MAX = -10;
const TURN = 2.7;          // rad/s at full lock
const GRIP = 9;            // how fast sideways sliding dies out
const BOOST_MULT = 1.5;
const ROCKET_TIME = 1.6;
const TURBO_TIME = 0.9;
const PAD_TIME = 0.9;
const SPIN_TIME = 1.1;
const SHIELD_TIME = 8;
const SHOCK_RADIUS = 11;
const BOMB_RADIUS = 7;
const MISSILE_SPEED = 52;
const ROULETTE = 1.0;      // seconds the item "spins" before you can use it
const BOX_RESPAWN = 3;
const COUNTDOWN = 3;
const RESULTS_TIME = 6;
const FINISH_GRACE = 25;
const CATCHUP = 0.1;       // up to +10% top speed for the kart in last place
const GRAVITY = 24;
const SLOPE_PULL = 16;     // how much hills slow you climbing / speed you descending
const DEATH_TIME = 1.5;    // seconds out before respawning
const GHOST_TIME = 2;      // see-through and untouchable after respawning
const MIN_JUMP_SPEED = 10; // slower than this at the lip and you just drop in
const KNOCK = 22;          // bomb / shockwave push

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
    missiles: [],    // {x, y, a, owner, target, t, idx}
    blasts: [],      // short-lived explosion/shockwave rings for the views {x, y, r, t, kind}
    finishers: [],
    endIn: null,
    results: null,
    matchWinner: null,
  };
}

export function addPlayer(g, id, name, color) {
  let p = g.players.get(id);
  if (p) { p.name = name; p.connected = true; if (color) p.color = color; return p; }
  p = {
    id, name, color: color || '#ff4d6d', connected: true,
    inRace: false,
    x: 0, y: 0, a: 0, vx: 0, vy: 0, speed: 0,
    ix: 0, iy: 0,
    prog: 0, idx: 0, lat: 0, onTrack: true, wrongWay: 0,
    item: null, uses: 0, roll: 0,
    boostT: 0, spinT: 0, shieldT: 0, padCool: 0, hitFlash: 0,
    dead: 0, deadCause: null, deadBy: null, ghost: 0, air: false, z: 0, vz: 0, sweepCool: 0, deaths: 0,
    finished: false, place: 0, finishTime: 0,
    lapStart: 0, lastLap: 0, bestLap: 0,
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
  g.hazards = []; g.bombs = []; g.missiles = []; g.blasts = [];
  g.finishers = [];
  g.endIn = null;
  g.results = null;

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
      a: ang, vx: 0, vy: 0, speed: 0,
      item: null, uses: 0, roll: 0,
      boostT: 0, spinT: 0, shieldT: 0, padCool: 0, hitFlash: 0, wrongWay: 0,
      dead: 0, deadCause: null, deadBy: null, ghost: 0, air: false, z: 0, vz: 0, sweepCool: 0, deaths: 0,
      finished: false, place: 0, finishTime: 0,
      lapStart: 0, lastLap: 0, bestLap: 0,
    });
    const loc = locate(tr, p.x, p.y);
    p.idx = loc.i;
    p.lat = loc.lat;
    p.prog = loc.i > SAMPLES / 2 ? loc.i - SAMPLES : loc.i; // behind the line = slightly negative
    p.onTrack = true;
  });
  for (const p of g.players.values()) if (!grid.includes(p)) p.inRace = false;
}

// The lap you're on (1-based), capped for display.
export const lapOf = (p) => Math.min(LAPS, Math.max(1, Math.floor(p.prog / SAMPLES) + 1));

// Current race order: finishers first, then by distance travelled.
export function standings(g) {
  return racers(g).sort((a, b) => {
    if (a.finished && b.finished) return a.place - b.place;
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    return b.prog - a.prog;
  });
}

// Item odds depend on your place: leaders get defensive items, the back of the pack gets the big guns.
export function itemOdds(place, n) {
  const f = n > 1 ? (place - 1) / (n - 1) : 0.5; // 0 = leader, 1 = last
  return {
    rocket: 2 + f,
    turbo: 0.2 + 2.5 * f,
    oil: 2.5 - 1.5 * f,
    bomb: 1.5,
    missile: n > 1 && place > 1 ? 0.3 + 2 * f : 0,
    shield: 1.6 - 0.6 * f,
    shock: f > 0.4 ? 2 * f : 0,
    mine: 0.6 + (1 - f),
  };
}

function rollItem(g, place, n) {
  const w = itemOdds(place, n);
  let r = g.rng() * Object.values(w).reduce((s, v) => s + v, 0);
  for (const k of ITEM_IDS) { if ((r -= w[k]) <= 0) return k; }
  return 'oil';
}

// What a player's item slot shows: null, 'rolling', or the item id.
export const itemShown = (p) => (p.roll > 0 ? 'rolling' : p.item);

export function useItem(g, id) {
  const p = g.players.get(id);
  if (!p || !p.inRace || g.phase !== 'play' || !p.item || p.roll > 0 || p.spinT > 0) return null;
  const item = p.item;
  const fx = Math.cos(p.a), fy = Math.sin(p.a);
  const ev = { type: 'use', id, item, x: p.x, y: p.y };
  if (item === 'turbo') {
    p.boostT = Math.max(p.boostT, TURBO_TIME);
    p.uses = (p.uses || ITEMS.turbo.uses) - 1;
    if (p.uses <= 0) { p.item = null; p.uses = 0; }
    ev.left = p.uses;
    return ev;
  }
  p.item = null;
  if (item === 'rocket') p.boostT = Math.max(p.boostT, ROCKET_TIME);
  if (item === 'oil') g.hazards.push({ x: p.x - fx * 3.2, y: p.y - fy * 3.2, owner: id, age: 0, kind: 'oil' });
  if (item === 'mine') g.hazards.push({ x: p.x - fx * 3.2, y: p.y - fy * 3.2, owner: id, age: 0, kind: 'mine' });
  if (item === 'bomb') {
    const v = Math.max(p.speed, 0) + 26;
    g.bombs.push({ x: p.x + fx * 2.5, y: p.y + fy * 2.5, vx: fx * v, vy: fy * v, owner: id, t: 1.6 });
  }
  if (item === 'missile') {
    const order = standings(g);
    const i = order.indexOf(p);
    const target = i > 0 ? order[i - 1].id : null; // the kart directly ahead
    g.missiles.push({ x: p.x + fx * 2.5, y: p.y + fy * 2.5, a: p.a, owner: id, target, t: 5, idx: p.idx });
    ev.target = target;
  }
  if (item === 'shield') p.shieldT = SHIELD_TIME;
  if (item === 'shock') {
    g.blasts.push({ x: p.x, y: p.y, r: SHOCK_RADIUS, t: 0.6, kind: 'shock' });
    ev.hits = [];
    for (const q of racers(g)) {
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (q === p || d > SHOCK_RADIUS) continue;
      const h = hit(q, 1, id, 'shock', (q.x - p.x) / (d || 1), (q.y - p.y) / (d || 1), KNOCK * (1.2 - d / SHOCK_RADIUS));
      if (h) ev.hits.push(h);
    }
  }
  return ev;
}

const untouchable = (p) => p.dead > 0 || p.ghost > 0;

// Something hit a kart: a shield soaks it up, otherwise it spins out and is
// pushed along (kx, ky) — which can shove it into a pit or off a bridge.
function hit(p, strength, by, cause, kx = 0, ky = 0, knock = 0) {
  if (p.spinT > 0 || untouchable(p)) return null;
  if (p.shieldT > 0) {
    p.shieldT = 0;
    return { type: 'blocked', id: p.id, by, cause, x: p.x, y: p.y };
  }
  p.spinT = SPIN_TIME * strength;
  p.boostT = 0;
  p.vx = p.vx * 0.35 + kx * knock;
  p.vy = p.vy * 0.35 + ky * knock;
  p.hitFlash = 1;
  return { type: 'spin', id: p.id, by, cause, x: p.x, y: p.y };
}

// A wipeout: the kart is out for a moment, then respawns. A shield still saves you.
function wipeout(g, p, cause, by = null) {
  if (untouchable(p)) return null;
  if ((cause === 'missile' || cause === 'mine') && p.shieldT > 0) {
    p.shieldT = 0;
    return { type: 'blocked', id: p.id, by, cause, x: p.x, y: p.y };
  }
  Object.assign(p, { dead: DEATH_TIME, deadCause: cause, deadBy: by, deathIdx: p.idx, air: false, z: 0, vz: 0, boostT: 0, spinT: 0, shieldT: 0, hitFlash: 1 });
  p.deaths++;
  return { type: 'death', id: p.id, by, cause, x: p.x, y: p.y, vx: p.vx, vy: p.vy };
}

// Where to come back: just before the obstacle (the last respawn point behind
// you), or for weapon hits, a few metres back on a safe bit of road.
function respawnIndex(tr, p) {
  const N = SAMPLES, d = p.deathIdx ?? p.idx;
  if (p.deadCause === 'gap' || p.deadCause === 'water' || p.deadCause === 'pit') {
    let best = tr.respawns[0], bestBack = Infinity;
    for (const r of tr.respawns) {
      const back = (d - r + N) % N;
      if (back < bestBack) { bestBack = back; best = r; }
    }
    return best;
  }
  const safe = (i) => {
    const q = tr.pts[i];
    if (q.gap || q.bridge || q.ramp > 0) return false;
    if (tr.pits.some((pt) => Math.hypot(pt.x - q.x, pt.y - q.y) < pt.r + 7)) return false;
    return !tr.sweepers.some((s) => Math.hypot(s.x - q.x, s.y - q.y) < s.len + 4);
  };
  for (let k = 4; k < 200; k++) { const i = (d - k + N) % N; if (safe(i)) return i; }
  return d;
}

function respawn(g, p, ev) {
  const tr = g.track, N = SAMPLES;
  const r = respawnIndex(tr, p);
  const q = tr.pts[r];
  const back = (p.idx - r + N) % N;
  p.prog -= back < N / 2 ? back : 0;
  p.idx = r;
  const lat = (Math.random() - 0.5) * q.w * 0.6;
  Object.assign(p, {
    x: q.x + q.nx * lat, y: q.y + q.ny * lat, a: Math.atan2(q.ty, q.tx),
    vx: q.tx * 6, vy: q.ty * 6, speed: 6, dead: 0, ghost: GHOST_TIME, lat,
  });
  ev.push({ type: 'respawn', id: p.id, x: p.x, y: p.y });
}

export function step(g, dt) {
  const ev = [];
  dt = Math.min(dt, 0.05);
  g.blasts = g.blasts.filter((b) => (b.t -= dt) > 0);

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
    return { id: p.id, place: i + 1, points: pts, finished: p.finished, time: p.finished ? p.finishTime : null, bestLap: p.bestLap };
  });
  if (g.race >= RACES) {
    const best = [...g.players.values()].filter((p) => p.lastPlace).sort((a, b) => b.points - a.points || a.lastPlace - b.lastPlace)[0];
    g.matchWinner = best ? best.id : null;
  }
  g.phase = 'roundover';
  g.timer = RESULTS_TIME;
  ev.push({ type: 'raceover', results: g.results });
}

// Keep a point inside the barriers. Returns the push-back info, or null if it was inside.
function wallPush(tr, obj, r, hint) {
  const loc = locate(tr, obj.x, obj.y, hint);
  if (loc.p.wall == null) return { loc, hitWall: false }; // no barriers over gaps and on bridges
  const limit = loc.p.wall - r;
  if (Math.abs(loc.lat) <= limit) return { loc, hitWall: false };
  const s = Math.sign(loc.lat);
  const over = Math.abs(loc.lat) - limit;
  obj.x -= loc.nx * s * over;
  obj.y -= loc.ny * s * over;
  return { loc, hitWall: true, nx: loc.nx * s, ny: loc.ny * s }; // normal pointing out of the track
}

function drive(g, dt, ev, coast) {
  const tr = g.track;
  const list = racers(g);
  const order = standings(g);
  const n = order.length;

  for (const p of list) {
    p.hitFlash = Math.max(0, p.hitFlash - dt * 2);
    if (p.dead > 0) {
      p.dead -= dt;
      if (p.dead <= 0) respawn(g, p, ev);
      continue;
    }
    p.ghost = Math.max(0, p.ghost - dt);
    p.sweepCool = Math.max(0, p.sweepCool - dt);
    p.padCool = Math.max(0, p.padCool - dt);
    p.shieldT = Math.max(0, p.shieldT - dt);
    if (p.roll > 0) {
      p.roll -= dt;
      if (p.roll <= 0) { p.roll = 0; ev.push({ type: 'itemready', id: p.id, item: p.item }); }
    }
    const fx = Math.cos(p.a), fy = Math.sin(p.a);
    let fwd = p.vx * fx + p.vy * fy;     // speed along the kart
    let side = -p.vx * fy + p.vy * fx;   // sideways slide
    if (p.spinT > 0) {
      p.spinT -= dt;
      p.a += 11 * dt;
      fwd *= Math.exp(-2.5 * dt);
      side *= Math.exp(-2 * dt);
    } else {
      const place = order.indexOf(p);
      const catchup = n > 1 ? 1 + CATCHUP * (place / (n - 1)) : 1;
      p.boostT = Math.max(0, p.boostT - dt);
      const boosting = p.boostT > 0;
      let top = (p.onTrack ? MAX_SPEED : CURB_SPEED) * catchup;
      if (boosting) top = MAX_SPEED * BOOST_MULT;
      const braking = !coast && p.iy > 0.5 && !boosting;
      if (coast && p.finished) top *= 0.5;
      if (!p.connected) top = 0;
      if (braking) fwd = Math.max(REVERSE_MAX, fwd - BRAKE * dt);
      else if (fwd < top) fwd = Math.min(top, fwd + (boosting ? ACCEL * 3 : ACCEL) * dt);
      else fwd -= (fwd - top) * Math.min(1, 3 * dt);
      const grip = Math.max(-1, Math.min(1, fwd / 8));
      p.a += p.ix * TURN * grip * dt * (p.air ? 0.25 : 1); // little steering in mid-air
      if (!p.air) side *= Math.exp(-GRIP * dt);
    }
    // Hills: climbing slows you, going down speeds you up.
    if (!p.air) fwd -= SLOPE_PULL * (tr.pts[p.idx]?.slope || 0) * dt;
    const nfx = Math.cos(p.a), nfy = Math.sin(p.a);
    p.vx = nfx * fwd - nfy * side;
    p.vy = nfy * fwd + nfx * side;
    p.speed = fwd;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.air) {
      p.z += p.vz * dt;
      p.vz -= GRAVITY * dt;
    }

    // Barriers: push back in and slide along them, losing speed by how square-on you hit.
    const w = wallPush(tr, p, KART_R, p.idx);
    if (w.hitWall) {
      const into = p.vx * w.nx + p.vy * w.ny;
      if (into > 0) {
        p.vx -= w.nx * into * 1.4; // bounce off a little
        p.vy -= w.ny * into * 1.4;
        const keep = 1 - 0.5 * Math.min(1, into / Math.max(8, Math.hypot(p.vx, p.vy) + into));
        p.vx *= keep; p.vy *= keep;
        // Turn the nose along the wall so you don't get stuck facing it.
        const tdir = Math.sign(Math.cos(p.a) * w.loc.tx + Math.sin(p.a) * w.loc.ty) || 1;
        const along = Math.atan2(w.loc.ty * tdir, w.loc.tx * tdir);
        p.a += Math.atan2(Math.sin(along - p.a), Math.cos(along - p.a)) * Math.min(1, into / 20);
        if (into > 7 && !coast) {
          p.hitFlash = Math.max(p.hitFlash, Math.min(1, into / 25));
          ev.push({ type: 'wall', id: p.id, x: p.x, y: p.y, strength: into });
        }
      }
    }
    // Solid scenery and gantry posts.
    for (const o of tr.obstacles) {
      const dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy), min = o.r + KART_R;
      if (d >= min || d === 0) continue;
      const nx = dx / d, ny = dy / d;
      p.x = o.x + nx * min; p.y = o.y + ny * min;
      const into = -(p.vx * nx + p.vy * ny);
      if (into > 0) { p.vx += nx * into * 1.5; p.vy += ny * into * 1.5; }
    }
    // The edge of the world, just in case.
    p.x = Math.max(KART_R, Math.min(WORLD_W - KART_R, p.x));
    p.y = Math.max(KART_R, Math.min(WORLD_H - KART_R, p.y));

    // Track progress and laps.
    const loc = w.hitWall ? locate(tr, p.x, p.y, p.idx) : w.loc;
    const here = loc.p;
    {
      // Jumps: crossing the lip of a ramp at speed launches you; too slow and you drop in.
      if (!p.air && here.gap) {
        const prev = tr.pts[p.idx];
        const forward = fwd > 0 && (p.vx * loc.tx + p.vy * loc.ty) > 0;
        if (prev && !prev.gap && prev.ramp > 0 && forward && fwd >= MIN_JUMP_SPEED) {
          Object.assign(p, { air: true, z: RAMP_HEIGHT, vz: 3 + fwd * 0.26 });
          ev.push({ type: 'jump', id: p.id, x: p.x, y: p.y, speed: fwd });
        } else {
          const e = wipeout(g, p, 'gap');
          if (e) { ev.push(e); continue; }
        }
      }
      if (p.air && p.z <= (here.gap ? -0.5 : 0)) {
        if (here.gap) { const e = wipeout(g, p, 'gap'); if (e) { ev.push(e); continue; } }
        p.air = false; p.z = 0; p.vz = 0;
        ev.push({ type: 'land', id: p.id, x: p.x, y: p.y });
      }
      if (!p.air && here.bridge && Math.abs(loc.lat) > here.w + 0.6) {
        const e = wipeout(g, p, 'water');
        if (e) { ev.push(e); continue; }
      }
      if (!p.air) {
        const pit = tr.pits.find((pt) => Math.hypot(pt.x - p.x, pt.y - p.y) < pt.r - 0.3);
        if (pit) { const e = wipeout(g, p, 'pit'); if (e) { ev.push(e); continue; } }
      }
      // Sweeper arms knock you away.
      if (!p.air && !untouchable(p) && p.sweepCool <= 0) {
        for (const s of tr.sweepers) {
          if (Math.hypot(s.x - p.x, s.y - p.y) > s.len + KART_R) continue;
          const ang = sweeperAngle(s, g.time), dx = Math.cos(ang), dy = Math.sin(ang);
          const along = Math.max(0, Math.min(s.len, (p.x - s.x) * dx + (p.y - s.y) * dy)); // one arm, from the post outwards
          const cx = s.x + dx * along, cy = s.y + dy * along, d = Math.hypot(p.x - cx, p.y - cy);
          if (d < KART_R + 0.4) {
            // Pushed the way the arm is sweeping.
            const side = Math.sign((p.x - s.x) * -dy + (p.y - s.y) * dx) || 1;
            const kx = -dy * side * Math.sign(s.speed), ky = dx * side * Math.sign(s.speed);
            const e = hit(p, 0.5, null, 'sweeper', kx, ky, 14 + along * 1.5);
            p.sweepCool = 0.8;
            if (e) ev.push(e);
            break;
          }
        }
      }
    }
    p.lat = loc.lat;
    p.onTrack = Math.abs(loc.lat) <= tr.width / 2;
    let delta = loc.i - p.idx;
    if (delta > SAMPLES / 2) delta -= SAMPLES;
    if (delta < -SAMPLES / 2) delta += SAMPLES;
    if (Math.abs(delta) < SAMPLES / 8) {
      const lapBefore = Math.floor(p.prog / SAMPLES);
      p.prog += delta;
      p.idx = loc.i;
      // Driving the wrong way for a while shows a warning.
      const movingBack = (p.vx * loc.tx + p.vy * loc.ty) < -3;
      p.wrongWay = movingBack && p.spinT <= 0 ? p.wrongWay + dt : 0;
      const lapNow = Math.floor(p.prog / SAMPLES);
      if (!coast && !p.finished && lapNow > lapBefore && lapNow >= 1) {
        p.lastLap = g.time - p.lapStart;
        p.bestLap = p.bestLap ? Math.min(p.bestLap, p.lastLap) : p.lastLap;
        p.lapStart = g.time;
        if (lapNow >= LAPS) {
          p.finished = true;
          g.finishers.push(p.id);
          p.place = g.finishers.length;
          p.finishTime = g.time;
          if (g.endIn == null) g.endIn = FINISH_GRACE;
          ev.push({ type: 'finish', id: p.id, place: p.place, time: g.time });
        } else ev.push({ type: 'lap', id: p.id, lap: lapNow + 1, time: p.lastLap });
      }
    }

    if (coast) continue;
    for (const pad of tr.pads) {
      if (p.padCool <= 0 && Math.hypot(p.x - pad.x, p.y - pad.y) < 3.6) {
        p.boostT = Math.max(p.boostT, PAD_TIME);
        p.padCool = 1;
        ev.push({ type: 'pad', id: p.id });
      }
    }
    for (const b of tr.boxes) {
      if (b.active && Math.hypot(p.x - b.x, p.y - b.y) < KART_R + 1.3) {
        b.active = false;
        b.respawn = BOX_RESPAWN;
        if (!p.item) {
          p.item = rollItem(g, order.indexOf(p) + 1, n);
          p.uses = ITEMS[p.item].uses || 1;
          p.roll = ROULETTE;
          ev.push({ type: 'item', id: p.id, item: p.item, x: b.x, y: b.y });
        } else ev.push({ type: 'box', x: b.x, y: b.y });
      }
    }
    for (const h of g.hazards) {
      if (h.hit || p.air || untouchable(p) || (h.owner === p.id && h.age < 1)) continue;
      if (Math.hypot(p.x - h.x, p.y - h.y) < 2.6) {
        const e = h.kind === 'mine' ? wipeout(g, p, 'mine', h.owner) : hit(p, 1, h.owner, 'oil');
        if (e) { h.hit = true; ev.push(e); if (e.type === 'death') break; }
      }
    }
  }
  g.hazards = g.hazards.filter((h) => !h.hit && (h.age += dt) < 25);
  for (const b of tr.boxes) if (!b.active && (b.respawn -= dt) <= 0) b.active = true;
  if (!coast) projectiles(g, dt, ev, list);
  else { g.bombs = []; g.missiles = []; }

  // Kart-to-kart: proper shoves (equal mass), so a side bump pushes you sideways.
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (untouchable(a) || untouchable(b) || a.air !== b.air) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d >= KART_R * 2 || d === 0) continue;
      const nx = dx / d, ny = dy / d, push = (KART_R * 2 - d) / 2;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (rel <= 0) continue;
      // Boosting or shielded karts hit harder.
      const ma = (a.boostT > 0 ? 2 : 1) * (a.shieldT > 0 ? 1.5 : 1);
      const mb = (b.boostT > 0 ? 2 : 1) * (b.shieldT > 0 ? 1.5 : 1);
      const imp = (1.5 * rel) / (1 / ma + 1 / mb);
      a.vx -= (imp / ma) * nx; a.vy -= (imp / ma) * ny;
      b.vx += (imp / mb) * nx; b.vy += (imp / mb) * ny;
      if (rel > 6 && !coast) ev.push({ type: 'bump', a: a.id, b: b.id, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, strength: rel });
    }
  }
}

function projectiles(g, dt, ev, list) {
  const tr = g.track;
  // Bombs: bounce off the barriers, blow up on contact or when the fuse runs out.
  for (const b of g.bombs) {
    b.t -= dt;
    b.x += b.vx * dt; b.y += b.vy * dt;
    b.vx *= Math.exp(-1 * dt); b.vy *= Math.exp(-1 * dt);
    const w = wallPush(tr, b, 0.9, b.idx ?? -1);
    b.idx = w.loc.i;
    if (w.hitWall) {
      const into = b.vx * w.nx + b.vy * w.ny;
      if (into > 0) { b.vx -= 2 * into * w.nx * 0.85; b.vy -= 2 * into * w.ny * 0.85; ev.push({ type: 'bounce', x: b.x, y: b.y }); }
    }
    const touched = list.find((p) => !untouchable(p) && !p.air && (p.id !== b.owner || b.t < 1.2) && Math.hypot(p.x - b.x, p.y - b.y) < KART_R + 1);
    if (touched || b.t <= 0) {
      b.done = true;
      g.blasts.push({ x: b.x, y: b.y, r: BOMB_RADIUS, t: 0.5, kind: 'bomb' });
      ev.push({ type: 'boom', x: b.x, y: b.y, by: b.owner });
      for (const p of list) {
        const d = Math.hypot(p.x - b.x, p.y - b.y);
        if (d < BOMB_RADIUS) { const e = hit(p, 1.2, b.owner, 'bomb', (p.x - b.x) / (d || 1), (p.y - b.y) / (d || 1), KNOCK * (1.2 - d / BOMB_RADIUS)); if (e) ev.push(e); }
      }
    }
  }
  g.bombs = g.bombs.filter((b) => !b.done);

  // Missiles: follow the track, then lock on to their target when close.
  for (const m of g.missiles) {
    m.t -= dt;
    const target = m.target != null ? g.players.get(m.target) : null;
    if (target && target.dead > 0) m.target = null;
    let aimX, aimY;
    if (target && target.inRace && Math.hypot(target.x - m.x, target.y - m.y) < 22) { aimX = target.x; aimY = target.y; }
    else { const ahead = tr.pts[(m.idx + 12) % SAMPLES]; aimX = ahead.x; aimY = ahead.y; }
    const want = Math.atan2(aimY - m.y, aimX - m.x);
    m.a += Math.max(-6 * dt, Math.min(6 * dt, Math.atan2(Math.sin(want - m.a), Math.cos(want - m.a))));
    m.x += Math.cos(m.a) * MISSILE_SPEED * dt;
    m.y += Math.sin(m.a) * MISSILE_SPEED * dt;
    const w = wallPush(tr, m, 0.5, m.idx);
    m.idx = w.loc.i;
    const victim = list.find((p) => p.id !== m.owner && !untouchable(p) && Math.hypot(p.x - m.x, p.y - m.y) < KART_R + 0.8);
    if (victim || m.t <= 0) {
      m.done = true;
      g.blasts.push({ x: m.x, y: m.y, r: 3, t: 0.4, kind: 'missile' });
      ev.push({ type: 'boom', x: m.x, y: m.y, by: m.owner, small: true });
      if (victim) { const e = wipeout(g, victim, 'missile', m.owner); if (e) ev.push(e); }
    }
  }
  g.missiles = g.missiles.filter((m) => !m.done);
}
