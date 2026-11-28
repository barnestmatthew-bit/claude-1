// Streaming the race to phones for the "my view" option.
// The TV turns its race state into a compact snapshot several times a second;
// a phone rebuilds a mirror of the race from them (positions smoothed between
// snapshots) and draws it with the same 3D view as the TV.
import * as R from './race-rules.js';
import { TRACKS, buildTrack } from './race-tracks.js';

const PHASES = ['lobby', 'countdown', 'play', 'roundover', 'matchover'];
const BLASTS = ['bomb', 'shock', 'missile'];
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;

export function snapshot(g, withNames = false) {
  const k = [];
  for (const id of g.order) {
    const p = g.players.get(id);
    if (!p || !p.inRace) continue;
    const flags = (p.boostT > 0 ? 1 : 0) | (p.spinT > 0 ? 2 : 0) | (p.shieldT > 0 ? 4 : 0) | (p.finished ? 8 : 0)
      | (p.connected ? 16 : 0) | (p.wrongWay > 1.2 ? 32 : 0) | (p.roll > 0 ? 64 : 0) | (p.shieldT > 0 && p.shieldT < 2 ? 128 : 0)
      | (p.iy > 0.5 ? 256 : 0);
    k.push([p.id, r1(p.x), r1(p.y), r2(p.a), Math.round(p.speed), flags, Math.round(p.prog), p.place, p.item ? R.ITEM_IDS.indexOf(p.item) : -1, p.uses || 0,
      r1(p.ix), r1(p.hitFlash || 0), r1(p.lastLap || 0)]);
  }
  const s = {
    t: 'snap',
    tr: g.trackNo,
    ph: PHASES.indexOf(g.phase),
    rc: g.race,
    k,
    h: g.hazards.map((h) => [r1(h.x), r1(h.y)]),
    b: g.bombs.map((b) => [r1(b.x), r1(b.y)]),
    m: g.missiles.map((m) => [r1(m.x), r1(m.y), r2(m.a)]),
    bl: g.blasts.map((b) => [r1(b.x), r1(b.y), r1(b.r), r2(b.t), BLASTS.indexOf(b.kind)]),
    bx: g.track.boxes.map((b) => (b.active ? 1 : 0)).join(''),
    e: g.endIn != null ? Math.ceil(g.endIn) : null,
    tm: r1(g.time || 0),
    cd: g.phase === 'countdown' ? r1(g.timer) : null,
  };
  if (withNames) s.n = g.order.map((id) => g.players.get(id)).filter(Boolean).map((p) => [p.id, p.name, p.color]);
  return s;
}

export function createMirror() {
  return {
    phase: 'lobby', race: 0, trackNo: -1, track: buildTrack(TRACKS[0]),
    players: new Map(), order: [], names: new Map(),
    hazards: [], bombs: [], missiles: [], blasts: [], endIn: null, results: null,
  };
}

export function applySnapshot(m, s) {
  if (s.n) for (const [id, name, color] of s.n) m.names.set(id, { name, color });
  if (s.tr !== m.trackNo && TRACKS[s.tr]) { m.trackNo = s.tr; m.track = buildTrack(TRACKS[s.tr]); }
  m.phase = PHASES[s.ph] || 'lobby';
  m.race = s.rc;
  m.endIn = s.e;
  m.time = s.tm;
  m.timer = s.cd;
  const seen = new Set();
  m.order = [];
  for (const [id, x, y, a, speed, f, prog, place, item, uses, ix = 0, hit = 0, lastLap = 0] of s.k) {
    seen.add(id);
    m.order.push(id);
    let p = m.players.get(id);
    if (!p) { p = { id, x, y, a }; m.players.set(id, p); }
    const nm = m.names.get(id) || { name: '…', color: '#888888' };
    Object.assign(p, {
      name: nm.name, color: nm.color, inRace: true, speed,
      boostT: f & 1 ? 1 : 0, spinT: f & 2 ? 1 : 0, shieldT: f & 4 ? (f & 128 ? 1 : 8) : 0,
      finished: !!(f & 8), connected: !!(f & 16), wrongWay: f & 32 ? 2 : 0, roll: f & 64 ? 1 : 0,
      prog, place, item: item >= 0 ? R.ITEM_IDS[item] : null, uses,
      ix, iy: f & 256 ? 1 : 0, hitFlash: hit, lastLap,
      tx: x, ty: y, ta: a,
    });
    if (Math.hypot(p.x - x, p.y - y) > 12) { p.x = x; p.y = y; p.a = a; } // a jump (new race): no sliding across the map
  }
  for (const [id, p] of m.players) if (!seen.has(id)) p.inRace = false;
  m.hazards = s.h.map(([x, y]) => ({ x, y }));
  m.bombs = s.b.map(([x, y]) => ({ x, y }));
  m.missiles = s.m.map(([x, y, a]) => ({ x, y, a }));
  m.blasts = s.bl.map(([x, y, r, t, k]) => ({ x, y, r, t, kind: BLASTS[k] }));
  m.track.boxes.forEach((b, i) => { b.active = s.bx[i] === '1'; });
}

// Glide displayed positions toward the latest snapshot.
export function smooth(m, dt) {
  const k = 1 - Math.exp(-dt * 14);
  for (const p of m.players.values()) {
    if (p.tx == null) continue;
    p.x += (p.tx - p.x) * k;
    p.y += (p.ty - p.y) * k;
    p.a += Math.atan2(Math.sin(p.ta - p.a), Math.cos(p.ta - p.a)) * k;
  }
}
