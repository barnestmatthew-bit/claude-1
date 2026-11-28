// Apex GT race rules: grid, countdown, laps, positions, points. Pure logic
// (no DOM), unit-tested in Node. The car handling lives in gt-physics.js.

import { TRACKS, buildGtTrack } from './gt-tracks.js';
import { newCar, stepCar, collideCars, speedOf, DT } from './gt-physics.js';
import { aiInput, AI_NAMES, AI_COLORS } from './gt-ai.js';

export const RACES = 3;
export const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
const COUNTDOWN = 4;       // five red lights, then green
const RESULTS_TIME = 7;
const FINISH_GRACE = 30;   // seconds the rest get after the winner finishes
const GHOST_TIME = 2.5;    // see-through (no contact) after a reset
const RESET_COOL = 3;

export function createGt(rng = Math.random) {
  return {
    rng, phase: 'lobby', timer: 0, time: 0, race: 0, trackNo: 0,
    track: buildGtTrack(TRACKS[0]),
    players: new Map(), order: [], finishers: [], endIn: null, results: null, matchWinner: null,
    acc: 0,
    fill: 6,         // AI drivers top the grid up to this many cars (0 = none)
  };
}

export function addPlayer(g, id, name, color) {
  let p = g.players.get(id);
  if (p) { p.name = name; p.connected = true; if (color) p.color = color; return p; }
  p = {
    id, name, color: color || '#ff4d6d', connected: true, inRace: false,
    car: newCar(0, 0, 0),
    steer: 0, throttle: 0, brake: 0, seq: 0, assists: 2, gu: 0, gd: 0,
    prog: 0, lastI: 0, wrongWay: 0, ghost: 0, resetCool: 0,
    finished: false, place: 0, finishTime: 0, lapStart: 0, lastLap: 0, bestLap: 0,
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
  if (!c) { p.steer = 0; p.throttle = 0; p.brake = 1; }
}

// x = steering; extra (from the phone): th = gas 0..1, br = brake 0..1, s = sequence number.
// Without pedals (keyboard / older phones), y < 0 is gas and y > 0 is brake.
export function setInput(g, id, x, y, extra = {}) {
  const p = g.players.get(id);
  if (!p) return;
  const seq = Number(extra.s) || 0;
  if (seq && seq < p.seq) return; // arrived out of order: we already have a newer one
  if (seq) p.seq = seq;
  const n = (v) => Math.max(-1, Math.min(1, Number(v) || 0));
  p.steer = n(x);
  if (extra.as != null) p.assists = [0, 1, 2].includes(Number(extra.as)) ? Number(extra.as) : 2;
  if (extra.gu != null) { p.gu = Number(extra.gu) || 0; p.gd = Number(extra.gd) || 0; }
  p.hb = !!extra.hb;
  if (extra.th != null || extra.br != null) { p.throttle = Math.max(0, n(extra.th)); p.brake = Math.max(0, n(extra.br)); }
  else { const yy = n(y); p.throttle = Math.max(0, -yy); p.brake = Math.max(0, yy); }
}

const racers = (g) => [...g.players.values()].filter((p) => p.inRace);
export const canStart = (g) => (g.phase === 'lobby' || g.phase === 'matchover') && [...g.players.values()].some((p) => p.connected);
export const lapsOf = (g) => g.track.laps;
export const lapOf = (g, p) => Math.min(g.track.laps, Math.max(1, Math.floor(p.prog / g.track.N) + 1));

// AI drivers: fill the grid up to g.fill cars.
function addAi(g) {
  for (const p of [...g.players.values()]) if (p.ai) removePlayer(g, p.id);
  const humans = [...g.players.values()].filter((p) => p.connected).length;
  const n = Math.max(0, Math.min(8, g.fill) - humans);
  for (let k = 0; k < n; k++) {
    const p = addPlayer(g, `ai${k}`, AI_NAMES[k % AI_NAMES.length], AI_COLORS[k % AI_COLORS.length]);
    p.ai = { skill: 0.9 + 0.07 * ((k * 0.618 + g.rng() * 0.5) % 1), dodge: 0, stuck: 0 };
  }
}
export const isAi = (p) => !!(p && p.ai);

export function startMatch(g) {
  if (!canStart(g)) return false;
  addAi(g);
  for (const p of g.players.values()) { p.points = 0; p.lastPlace = 0; }
  g.race = 0;
  g.matchWinner = null;
  g.trackNo = Math.floor(g.rng() * TRACKS.length);
  startRace(g);
  return true;
}

export function backToLobby(g) {
  g.phase = 'lobby';
  for (const p of [...g.players.values()]) if (p.ai) removePlayer(g, p.id);
  for (const p of g.players.values()) p.inRace = false;
}

function startRace(g) {
  g.race++;
  if (g.race > 1) g.trackNo = (g.trackNo + 1) % TRACKS.length;
  g.track = buildGtTrack(TRACKS[g.trackNo]);
  g.phase = 'countdown';
  g.timer = COUNTDOWN;
  g.time = 0;
  g.acc = 0;
  g.finishers = [];
  g.endIn = null;
  g.results = null;
  // Grid: last race's winner starts at the back.
  const grid = [...g.players.values()].filter((p) => p.connected)
    .sort((a, b) => (b.lastPlace || 0) - (a.lastPlace || 0) || g.rng() - 0.5);
  const tr = g.track;
  grid.forEach((p, n) => {
    const slot = tr.grid[n % tr.grid.length];
    p.car = newCar(slot.x, slot.y, slot.a);
    p.car.i = slot.i;
    Object.assign(p, {
      inRace: true, steer: 0, throttle: 0, brake: 0,
      prog: slot.i - tr.N, lastI: slot.i, wrongWay: 0, ghost: 0, resetCool: 0,
      finished: false, place: 0, finishTime: 0, lapStart: 0, lastLap: 0, bestLap: 0,
    });
  });
  for (const p of g.players.values()) if (!grid.includes(p)) p.inRace = false;
}

// Race order: finishers first, then distance travelled.
export function standings(g) {
  return racers(g).sort((a, b) => {
    if (a.finished && b.finished) return a.place - b.place;
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    return b.prog - a.prog;
  });
}

// The action button: put your car back on the track (when you're stuck, off, or facing the wrong way).
export function resetCar(g, id) {
  const p = g.players.get(id);
  if (!p || !p.inRace || g.phase !== 'play' || p.resetCool > 0) return null;
  const c = p.car, tr = g.track;
  const stuck = Math.abs(speedOf(c)) < 8 || c.surf !== 'road' || p.wrongWay > 0.5 || (p.ai && p.ai.stuck > 3);
  if (!stuck) return null;
  const q = tr.pts[(c.i + 2) % tr.N];
  Object.assign(c, newCar(q.x, q.y, Math.atan2(q.ty, q.tx)), { i: (c.i + 2) % tr.N });
  p.ghost = GHOST_TIME;
  p.resetCool = RESET_COOL;
  p.wrongWay = 0;
  return { type: 'reset', id, x: q.x, y: q.y, cooldown: RESET_COOL * 1000 };
}

export function step(g, dt) {
  const ev = [];
  dt = Math.min(dt, 0.1);
  if (g.phase === 'countdown') {
    const before = Math.ceil(g.timer);
    g.timer -= dt;
    if (Math.ceil(g.timer) !== before && g.timer > 0) ev.push({ type: 'tick', n: Math.ceil(g.timer) });
    if (g.timer <= 0) { g.phase = 'play'; ev.push({ type: 'go' }); }
    // Revving on the grid.
    for (const p of racers(g)) p.car.rpm += ((1000 + p.throttle * 6000) - p.car.rpm) * Math.min(1, dt * 6);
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
  const active = racers(g).filter((p) => p.connected && !p.ai); // the AI don't hold the race up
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

// Slipstream: right behind another car, there's less air to push through.
function drafting(g, p, list) {
  const c = p.car, fx = Math.cos(c.a), fy = Math.sin(c.a);
  let best = 0;
  for (const q of list) {
    if (q === p || q.ghost > 0) continue;
    const dx = q.car.x - c.x, dy = q.car.y - c.y;
    const ahead = dx * fx + dy * fy, side = Math.abs(-dx * fy + dy * fx);
    if (ahead > 4 && ahead < 40 && side < 3 + ahead * 0.05) best = Math.max(best, 1 - (ahead - 4) / 36);
  }
  return best;
}

function drive(g, dt, ev, coast) {
  const tr = g.track, N = tr.N, list = racers(g);
  for (const p of list) {
    p.ghost = Math.max(0, p.ghost - dt);
    p.resetCool = Math.max(0, p.resetCool - dt);
    p.car.draft = drafting(g, p, list);
    if (p.ai && !coast) {
      const a = aiInput(tr, p, list.filter((q) => q !== p), dt);
      p.steer = a.steer; p.throttle = g.phase === 'play' ? a.throttle : 0; p.brake = a.brake;
      if (p.ai.stuck > 3 || p.wrongWay > 3) { const e = resetCar(g, p.id); if (e) ev.push(e); p.ai.stuck = 0; }
    }
  }
  // Fixed physics steps, so every device gets the same result for the same inputs.
  g.acc += dt;
  let maxHit = new Map();
  while (g.acc >= DT) {
    g.acc -= DT;
    for (const p of list) {
      const done = (coast && p.finished) || !p.connected || (p.finished && g.phase === 'roundover');
      const inp = done ? { steer: p.connected ? p.steer : 0, throttle: 0, brake: 0.4 } : { steer: p.steer, throttle: p.throttle, brake: p.brake, gu: p.gu, gd: p.gd, hb: p.hb };
      stepCar(p.car, inp, tr, DT, p.ai ? true : p.assists); // the AI brake for themselves
      if (p.car.hit > 3) maxHit.set(p.id, Math.max(maxHit.get(p.id) || 0, p.car.hit));
    }
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (a.ghost > 0 || b.ghost > 0 || a.finished || b.finished) continue;
      const h = collideCars(a.car, b.car);
      if (h > 2 && !coast) ev.push({ type: 'bump', a: a.id, b: b.id, x: (a.car.x + b.car.x) / 2, y: (a.car.y + b.car.y) / 2, strength: h });
    }
  }
  for (const [id, s] of maxHit) if (!coast) { const c = g.players.get(id).car; ev.push({ type: 'wall', id, x: c.x, y: c.y, strength: s }); }

  // Progress round the lap.
  for (const p of list) {
    const c = p.car;
    if ((c.dn || 0) !== (p.dn || 0)) { p.dn = c.dn; if (!coast && !p.ai) ev.push({ type: 'drift', id: p.id, pts: c.dlast }); }
    let delta = c.i - p.lastI;
    if (delta > N / 2) delta -= N;
    if (delta < -N / 2) delta += N;
    if (Math.abs(delta) > N / 8) { p.lastI = c.i; continue; } // a reset or a glitch: don't count it
    const lapBefore = Math.floor(p.prog / N);
    p.prog += delta;
    p.lastI = c.i;
    const q = tr.pts[c.i];
    const along = c.vx * q.tx + c.vy * q.ty;
    p.wrongWay = along < -3 ? p.wrongWay + dt : 0;
    const lapNow = Math.floor(p.prog / N);
    if (!coast && !p.finished && lapNow > lapBefore && lapNow >= 1) {
      p.lastLap = g.time - p.lapStart;
      p.bestLap = p.bestLap ? Math.min(p.bestLap, p.lastLap) : p.lastLap;
      p.lapStart = g.time;
      if (lapNow >= tr.laps) {
        p.finished = true;
        g.finishers.push(p.id);
        p.place = g.finishers.length;
        p.finishTime = g.time;
        if (g.endIn == null) g.endIn = FINISH_GRACE;
        ev.push({ type: 'finish', id: p.id, place: p.place, time: g.time });
      } else ev.push({ type: 'lap', id: p.id, lap: lapNow + 1, time: p.lastLap, best: p.lastLap === p.bestLap });
    }
  }
}
