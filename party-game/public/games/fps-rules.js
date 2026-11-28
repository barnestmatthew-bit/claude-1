// Paint Blasters rules: a first-person paintball arena. Pure logic (no DOM), unit-tested.
//
// Move with the left stick, look by dragging (or tilting), hold the trigger to
// fire paintballs. Three hits and you're splatted; you respawn a few seconds
// later somewhere quiet. First to WIN_SPLATS, or the leader when time runs out.

export const ARENA_W = 120;
export const ARENA_H = 84;
export const WIN_SPLATS = 10;
export const MATCH_TIME = 180;
export const EYE = 1.6;         // camera height
export const PLAYER_R = 0.6;
export const PLAYER_H = 1.9;
export const MAX_HP = 100;
export const DAMAGE = 34;       // three hits

const SPEED = 10;
const ACCEL = 60;
const LOOK_LIMIT = 1.2;         // max look up/down (radians)
const FIRE_GAP = 0.25;          // seconds between shots
const RAPID_GAP = 0.11;
const BALL_SPEED = 70;
const BALL_LIFE = 1.6;
const RESPAWN = 3;
const SAFE_TIME = 2;            // untouchable after respawning
const POWER_TIME = 8;
const PICKUP_RESPAWN = 12;
const ASSIST = 0.07;            // radians: paintballs curve slightly toward a target this close to the crosshair
const COUNTDOWN = 3;

// Cover: axis-aligned boxes [x, y, width, depth, height] (x/y = centre on the floor plan).
export const BOXES = [
  // Outer walls.
  [ARENA_W / 2, -1, ARENA_W + 4, 2, 4], [ARENA_W / 2, ARENA_H + 1, ARENA_W + 4, 2, 4],
  [-1, ARENA_H / 2, 2, ARENA_H, 4], [ARENA_W + 1, ARENA_H / 2, 2, ARENA_H, 4],
  // The tower in the middle and walls around it.
  [60, 42, 8, 8, 5],
  [60, 26, 18, 1.2, 2.6], [60, 58, 18, 1.2, 2.6],
  [42, 42, 1.2, 14, 2.6], [78, 42, 1.2, 14, 2.6],
  // Crates (low cover you can shoot over) and tall pillars.
  [24, 18, 3, 3, 1.3], [28, 18, 3, 3, 1.3], [96, 66, 3, 3, 1.3], [92, 66, 3, 3, 1.3],
  [24, 66, 4, 4, 3.2], [96, 18, 4, 4, 3.2],
  [16, 42, 2, 10, 1.3], [104, 42, 2, 10, 1.3],
  [44, 12, 10, 1.2, 2.2], [76, 72, 10, 1.2, 2.2],
  [84, 30, 3, 3, 1.3], [36, 54, 3, 3, 1.3],
].map(([x, y, w, d, h]) => ({ x0: x - w / 2, x1: x + w / 2, y0: y - d / 2, y1: y + d / 2, h }));

export const SPAWNS = [[8, 8], [112, 76], [112, 8], [8, 76], [60, 6], [60, 78], [8, 42], [112, 42]];
export const PICKUP_SPOTS = [
  { x: 60, y: 34, kind: 'rapid' }, { x: 60, y: 50, kind: 'triple' },
  { x: 20, y: 30, kind: 'heal' }, { x: 100, y: 54, kind: 'heal' },
  { x: 34, y: 72, kind: 'triple' }, { x: 86, y: 12, kind: 'rapid' },
];

export function createFps(rng = Math.random) {
  return {
    rng,
    phase: 'lobby', // lobby | countdown | play | matchover
    timer: 0,
    time: 0,
    players: new Map(),
    order: [],
    balls: [],      // {x, y, z, vx, vy, vz, owner, t}
    splats: [],     // paint marks for the views {x, y, z, nx, ny, nz, color, r}
    pickups: PICKUP_SPOTS.map((p) => ({ ...p, active: true, respawn: 0 })),
    winner: null,
    matchWinner: null,
  };
}

export function addPlayer(g, id, name, color) {
  let p = g.players.get(id);
  if (p) { p.name = name; p.connected = true; if (color) p.color = color; return p; }
  p = {
    id, name, color: color || '#ff4d6d', connected: true, inGame: false,
    x: 0, y: 0, vx: 0, vy: 0, yaw: 0, pitch: 0,
    mx: 0, my: 0, fire: false,
    hp: MAX_HP, dead: 0, safe: 0, cool: 0, rapid: 0, triple: 0,
    splats: 0, deaths: 0, streak: 0, lastHitBy: null, hurt: 0, hitMark: 0,
  };
  g.players.set(id, p);
  g.order.push(id);
  return p;
}

export function removePlayer(g, id) { g.players.delete(id); g.order = g.order.filter((x) => x !== id); }
export function setConnected(g, id, c) {
  const p = g.players.get(id);
  if (!p) return;
  p.connected = c;
  if (!c) { p.mx = 0; p.my = 0; p.fire = false; }
}

// x, y: move stick (-1..1, y down = backwards). extra.lx / extra.ly: look change
// in radians since the last message. extra.f: trigger held.
export function setInput(g, id, x, y, extra = {}) {
  const p = g.players.get(id);
  if (!p) return;
  p.mx = Math.max(-1, Math.min(1, Number(x) || 0));
  p.my = Math.max(-1, Math.min(1, Number(y) || 0));
  if (p.dead > 0) return;
  const lx = Number(extra.lx) || 0, ly = Number(extra.ly) || 0;
  p.yaw += Math.max(-1, Math.min(1, lx));
  p.pitch = Math.max(-LOOK_LIMIT, Math.min(LOOK_LIMIT, p.pitch + Math.max(-1, Math.min(1, ly))));
  p.fire = !!extra.f;
}

export const canStart = (g) => (g.phase === 'lobby' || g.phase === 'matchover') && [...g.players.values()].some((p) => p.connected);

export function startMatch(g) {
  if (!canStart(g)) return false;
  g.phase = 'countdown';
  g.timer = COUNTDOWN;
  g.time = 0;
  g.balls = []; g.splats = [];
  g.matchWinner = null;
  for (const q of g.pickups) { q.active = true; q.respawn = 0; }
  const list = [...g.players.values()].filter((p) => p.connected);
  list.forEach((p, i) => {
    Object.assign(p, { inGame: true, splats: 0, deaths: 0, streak: 0 });
    spawnAt(g, p, SPAWNS[i % SPAWNS.length]);
  });
  for (const p of g.players.values()) if (!list.includes(p)) p.inGame = false;
  return true;
}

export function backToLobby(g) {
  g.phase = 'lobby';
  for (const p of g.players.values()) p.inGame = false;
}

function spawnAt(g, p, [x, y]) {
  Object.assign(p, {
    x, y, vx: 0, vy: 0, hp: MAX_HP, dead: 0, safe: SAFE_TIME, cool: 0.4, rapid: 0, triple: 0, hurt: 0,
    yaw: Math.atan2(ARENA_H / 2 - y, ARENA_W / 2 - x), pitch: 0, // face the middle
  });
}

// The spawn point furthest from everyone still alive.
function quietSpawn(g, p) {
  const others = [...g.players.values()].filter((q) => q !== p && q.inGame && q.dead <= 0);
  let best = SPAWNS[0], bestD = -1;
  for (const s of SPAWNS) {
    const d = others.length ? Math.min(...others.map((q) => Math.hypot(q.x - s[0], q.y - s[1]))) : g.rng() * 100;
    if (d > bestD) { bestD = d; best = s; }
  }
  return best;
}

export function standings(g) {
  return [...g.players.values()].filter((p) => p.inGame).sort((a, b) => b.splats - a.splats || a.deaths - b.deaths);
}

// Is a point inside any box (2D), and what's the box's height there?
const boxAt = (x, y, r = 0) => BOXES.find((b) => x > b.x0 - r && x < b.x1 + r && y > b.y0 - r && y < b.y1 + r);

// Push a circle out of all boxes.
function collide(p) {
  for (const b of BOXES) {
    const cx = Math.max(b.x0, Math.min(b.x1, p.x)), cy = Math.max(b.y0, Math.min(b.y1, p.y));
    const dx = p.x - cx, dy = p.y - cy, d = Math.hypot(dx, dy);
    if (d >= PLAYER_R) continue;
    if (d === 0) { // centre inside: push out the shortest way
      const pushes = [[b.x0 - PLAYER_R - p.x, 0], [b.x1 + PLAYER_R - p.x, 0], [0, b.y0 - PLAYER_R - p.y], [0, b.y1 + PLAYER_R - p.y]];
      const [ox, oy] = pushes.sort((u, v) => Math.hypot(...u) - Math.hypot(...v))[0];
      p.x += ox; p.y += oy;
      continue;
    }
    p.x += (dx / d) * (PLAYER_R - d);
    p.y += (dy / d) * (PLAYER_R - d);
    // Kill velocity into the box.
    const into = (p.vx * dx + p.vy * dy) / d;
    if (into < 0) { p.vx -= (into * dx) / d; p.vy -= (into * dy) / d; }
  }
}

function fire(g, p, ev) {
  const shots = p.triple > 0 ? [-0.07, 0, 0.07] : [0];
  for (const off of shots) {
    let yaw = p.yaw + off, pitch = p.pitch;
    // Gentle aim assist: nudge towards an enemy that's very close to where you're aiming.
    let bestA = ASSIST, target = null;
    for (const q of g.players.values()) {
      if (q === p || !q.inGame || q.dead > 0) continue;
      const dx = q.x - p.x, dy = q.y - p.y, dist = Math.hypot(dx, dy);
      const qyaw = Math.atan2(dy, dx), qpitch = Math.atan2(1.1 - EYE, dist);
      const a = Math.hypot(Math.atan2(Math.sin(qyaw - yaw), Math.cos(qyaw - yaw)), (qpitch - pitch) * 0.6);
      if (a < bestA && !blocked(p.x, p.y, EYE, q.x, q.y, 1.1)) { bestA = a; target = [qyaw, qpitch]; }
    }
    if (target) { yaw = target[0] + off * 0.3; pitch = target[1]; }
    const c = Math.cos(pitch);
    g.balls.push({
      x: p.x + Math.cos(yaw) * 0.8, y: p.y + Math.sin(yaw) * 0.8, z: EYE - 0.25,
      vx: Math.cos(yaw) * c * BALL_SPEED, vy: Math.sin(yaw) * c * BALL_SPEED, vz: Math.sin(pitch) * BALL_SPEED,
      owner: p.id, color: p.color, t: BALL_LIFE,
    });
  }
  p.cool = p.rapid > 0 ? RAPID_GAP : FIRE_GAP;
  ev.push({ type: 'fire', id: p.id, x: p.x, y: p.y, triple: p.triple > 0 });
}

// Is there a box between two points (3D, sampled)?
function blocked(x0, y0, z0, x1, y1, z1) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.5);
  for (let i = 1; i < n; i++) {
    const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, z = z0 + (z1 - z0) * t;
    const b = boxAt(x, y);
    if (b && z < b.h) return true;
  }
  return false;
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
  if (g.phase !== 'play') return ev;
  g.time += dt;

  for (const p of g.players.values()) {
    if (!p.inGame) continue;
    p.hurt = Math.max(0, p.hurt - dt * 2);
    p.hitMark = Math.max(0, p.hitMark - dt * 3);
    if (p.dead > 0) {
      p.dead -= dt;
      if (p.dead <= 0) { spawnAt(g, p, quietSpawn(g, p)); ev.push({ type: 'respawn', id: p.id, x: p.x, y: p.y }); }
      continue;
    }
    p.safe = Math.max(0, p.safe - dt);
    p.cool = Math.max(0, p.cool - dt);
    p.rapid = Math.max(0, p.rapid - dt);
    p.triple = Math.max(0, p.triple - dt);
    // Move relative to where you're looking.
    const fx = Math.cos(p.yaw), fy = Math.sin(p.yaw);
    const wantX = (fx * -p.my + -fy * p.mx) * SPEED, wantY = (fy * -p.my + fx * p.mx) * SPEED;
    const k = Math.min(1, (ACCEL / SPEED) * dt);
    p.vx += (wantX - p.vx) * k;
    p.vy += (wantY - p.vy) * k;
    if (!p.connected) { p.vx = 0; p.vy = 0; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    collide(p);
    p.x = Math.max(PLAYER_R, Math.min(ARENA_W - PLAYER_R, p.x));
    p.y = Math.max(PLAYER_R, Math.min(ARENA_H - PLAYER_R, p.y));
    if (p.fire && p.cool <= 0) fire(g, p, ev);
    // Pickups.
    for (const q of g.pickups) {
      if (!q.active || Math.hypot(q.x - p.x, q.y - p.y) > 1.6) continue;
      if (q.kind === 'heal' && p.hp >= MAX_HP) continue;
      q.active = false; q.respawn = PICKUP_RESPAWN;
      if (q.kind === 'heal') p.hp = Math.min(MAX_HP, p.hp + 50);
      if (q.kind === 'rapid') p.rapid = POWER_TIME;
      if (q.kind === 'triple') p.triple = POWER_TIME;
      ev.push({ type: 'pickup', id: p.id, kind: q.kind, x: q.x, y: q.y });
    }
  }
  for (const q of g.pickups) if (!q.active && (q.respawn -= dt) <= 0) q.active = true;

  // Paintballs: fly straight; hit players, boxes, the floor, or run out.
  for (const b of g.balls) {
    const steps = 4;
    for (let s = 0; s < steps && !b.done; s++) {
      b.x += (b.vx * dt) / steps; b.y += (b.vy * dt) / steps; b.z += (b.vz * dt) / steps;
      const victim = [...g.players.values()].find((q) => q.id !== b.owner && q.inGame && q.dead <= 0
        && Math.hypot(q.x - b.x, q.y - b.y) < PLAYER_R + 0.25 && b.z > 0 && b.z < PLAYER_H + 0.1);
      if (victim) { b.done = true; hitPlayer(g, victim, b, ev); break; }
      const box = boxAt(b.x, b.y);
      if (box && b.z < box.h) { b.done = true; splatOnBox(g, b, box); break; }
      if (b.z <= 0) { b.done = true; g.splats.push({ x: b.x, y: b.y, z: 0.02, nx: 0, ny: 0, nz: 1, color: b.color, r: 0.6 }); break; }
    }
    if ((b.t -= dt) <= 0) b.done = true;
  }
  g.balls = g.balls.filter((b) => !b.done);
  if (g.splats.length > 400) g.splats.splice(0, g.splats.length - 400);

  // Match end.
  const leader = standings(g)[0];
  if (leader && (leader.splats >= WIN_SPLATS || g.time >= MATCH_TIME)) {
    g.phase = 'matchover';
    g.matchWinner = leader.id;
    ev.push({ type: 'matchover', id: leader.id });
  }
  return ev;
}

function splatOnBox(g, b, box) {
  // Which face did it hit? The one it's closest to.
  const faces = [[b.x - box.x0, -1, 0], [box.x1 - b.x, 1, 0], [b.y - box.y0, 0, -1], [box.y1 - b.y, 0, 1], [box.h - b.z, 0, 0, 1]];
  const [, nx, ny, nz = 0] = faces.sort((u, v) => u[0] - v[0])[0];
  const x = nx < 0 ? box.x0 - 0.02 : nx > 0 ? box.x1 + 0.02 : b.x;
  const y = ny < 0 ? box.y0 - 0.02 : ny > 0 ? box.y1 + 0.02 : b.y;
  g.splats.push({ x, y, z: nz ? box.h + 0.02 : b.z, nx, ny, nz, color: b.color, r: 0.55 });
}

function hitPlayer(g, p, b, ev) {
  const shooter = g.players.get(b.owner);
  if (p.safe > 0) { ev.push({ type: 'deflect', id: p.id, x: b.x, y: b.y }); return; }
  p.hp -= DAMAGE;
  p.hurt = 1;
  p.lastHitBy = b.owner;
  if (shooter) shooter.hitMark = 1;
  ev.push({ type: 'hit', id: p.id, by: b.owner, x: b.x, y: b.y, z: b.z, hp: p.hp });
  if (p.hp <= 0) {
    p.dead = RESPAWN;
    p.deaths++;
    p.streak = 0;
    p.fire = false;
    if (shooter) { shooter.splats++; shooter.streak++; }
    // A big splash of the shooter's paint where they fell.
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      g.splats.push({ x: p.x + Math.cos(a) * 0.9, y: p.y + Math.sin(a) * 0.9, z: 0.02, nx: 0, ny: 0, nz: 1, color: b.color, r: 0.9 });
    }
    ev.push({ type: 'splat', id: p.id, by: b.owner, x: p.x, y: p.y, streak: shooter ? shooter.streak : 0 });
  }
}
