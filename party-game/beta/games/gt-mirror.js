// Apex GT on a phone: the TV streams race snapshots; the phone rebuilds the
// race from them and draws it. To hide the network delay, the phone runs the
// same car physics itself:
//   - your own car follows your controls the instant you touch them
//     (client-side prediction), and is quietly corrected toward the TV's
//     answer when it arrives (replaying the inputs the TV hasn't seen yet);
//   - other cars carry on with their last known controls between snapshots
//     (dead reckoning), so they glide instead of stepping.
// Corrections are blended in over a fraction of a second, never snapped.

import { TRACKS, buildGtTrack } from './gt-tracks.js';
import { newCar, stepCar, PHYS_KEYS, DT } from './gt-physics.js';

const PHASES = ['lobby', 'countdown', 'play', 'roundover', 'matchover'];
const SURF = ['road', 'curb', 'grass', 'gravel'];
const q3 = (v) => Math.round(v * 1000) / 1000;

// TV side: the race as a compact message.
export function snapshot(g, withNames = false) {
  const k = [];
  for (const id of g.order) {
    const p = g.players.get(id);
    if (!p || !p.inRace) continue;
    const c = p.car;
    const flags = (p.finished ? 1 : 0) | (p.connected ? 2 : 0) | (p.ghost > 0 ? 4 : 0) | (p.wrongWay > 1.5 ? 8 : 0) | (c.rev ? 16 : 0) | (p.ai ? 32 : 0);
    k.push([p.id, q3(c.x), q3(c.y), q3(c.a), q3(c.vx), q3(c.vy), q3(c.w), q3(c.steer), c.gear, Math.round(c.rpm), q3(c.shiftT), q3(c.ax), c.i,
      q3(c.revHold), q3(c.draft || 0), flags, p.prog, p.place, q3(p.lastLap), q3(p.bestLap), q3(p.lapStart),
      q3(p.steer), q3(p.throttle), q3(p.brake), SURF.indexOf(c.surf), q3(c.slip || 0),
      q3(c.ay || 0), q3(c.tt ?? 85), q3(c.spin || 0), c.lock || 0, c.gu ?? -1, c.gd ?? -1, p.ai ? 3 : p.assists ?? 2, p.gu || 0, p.gd || 0,
      q3(c.drift || 0), c.dside || 0, Math.round(c.dpts || 0), c.dlast || 0, c.dn || 0, p.hb ? 1 : 0]);
  }
  const s = {
    t: 'snap', tr: g.trackNo, ph: PHASES.indexOf(g.phase), rc: g.race, k,
    tm: q3(g.time || 0), cd: g.phase === 'countdown' ? q3(g.timer) : null, e: g.endIn != null ? Math.ceil(g.endIn) : null,
  };
  if (withNames) s.n = g.order.map((id) => g.players.get(id)).filter(Boolean).map((p) => [p.id, p.name, p.color]);
  return s;
}

// The newest input from this phone that the snapshot already includes.
export const withAck = (snap, p) => ({ ...snap, ack: p ? p.seq : 0 });

export function createMirror() {
  return {
    phase: 'lobby', race: 0, trackNo: -1, track: buildGtTrack(TRACKS[0]),
    players: new Map(), order: [], names: new Map(), endIn: null, time: 0, timer: 0,
  };
}

function carFrom(row) {
  const [, x, y, a, vx, vy, w, steer, gear, rpm, shiftT, ax, i, revHold, draft, flags] = row;
  const [ay = 0, tt = 85, spin = 0, lock = 0, gu = -1, gd = -1] = row.slice(26);
  const [drift = 0, dside = 0, dpts = 0, dlast = 0, dn = 0] = row.slice(35);
  return Object.assign(newCar(x, y, a), { vx, vy, w, steer, gear, rpm, shiftT, ax, i, revHold, draft, rev: !!(flags & 16), ay, tt, spin, lock, gu: gu < 0 ? null : gu, gd: gd < 0 ? null : gd, drift, dside, dpts, dlast, dn });
}

const copyPhys = (to, from) => { for (const k of PHYS_KEYS) to[k] = from[k]; return to; };

// Phone side. viewer = this phone's player id (its car is predicted).
export function createPredictor(viewer) {
  const m = createMirror();
  const history = []; // inputs sent: {s, inp, t}
  let lastSnapAt = 0;
  return {
    mirror: m,
    // Record an input as it's sent to the TV.
    sent(msg, t = performance.now()) {
      history.push({ s: msg.s, inp: { steer: msg.x, throttle: msg.th || 0, brake: msg.br || 0, gu: msg.gu, gd: msg.gd, hb: !!msg.hb }, as: msg.as ?? 2, t });
      if (history.length > 120) history.shift();
    },
    // lead = how old the snapshot probably is (s), about half the round trip.
    apply(s, now = performance.now(), lead = 0) {
      if (s.n) for (const [id, name, color] of s.n) m.names.set(id, { name, color });
      if (s.tr !== m.trackNo && TRACKS[s.tr]) { m.trackNo = s.tr; m.track = buildGtTrack(TRACKS[s.tr]); }
      // Snapshots can arrive out of order on the fast lane: ignore older ones.
      if (s.ph === m.ph && s.rc === m.race && s.tm < m.snapTime) return;
      m.snapTime = s.tm;
      m.ph = s.ph;
      m.phase = PHASES[s.ph] || 'lobby';
      m.race = s.rc;
      m.endIn = s.e;
      m.time = s.tm;
      m.timer = s.cd;
      lastSnapAt = now;
      const seen = new Set();
      m.order = [];
      for (const row of s.k) {
        const id = row[0];
        seen.add(id);
        m.order.push(id);
        let p = m.players.get(id);
        const nm = m.names.get(id) || { name: '…', color: '#888888' };
        const [, , , , , , , , , , , , , , , flags, prog, place, lastLap, bestLap, lapStart, inS, inT, inB, surf, slip] = row;
        const [assistsRaw = 2, pgu = 0, pgd = 0] = row.slice(32);
        const assists = assistsRaw === 3 ? true : assistsRaw; // 3 = an AI driver (aids, no assisted braking)
        const phb = !!row[40];
        if (!p) { p = { id, car: carFrom(row), vis: { x: 0, y: 0, a: 0 } }; m.players.set(id, p); }
        Object.assign(p, {
          name: nm.name, color: nm.color, inRace: true, finished: !!(flags & 1), connected: !!(flags & 2), ghost: flags & 4 ? 1 : 0,
          wrongWay: flags & 8 ? 2 : 0, prog, place, lastLap, bestLap, lapStart, steer: inS, throttle: inT, brake: inB,
          ai: !!(flags & 32), assists, gu: pgu, gd: pgd, hb: phb,
        });
        // Where we were showing the car, to blend from.
        const before = { x: p.car.x, y: p.car.y, a: p.car.a };
        const fresh = carFrom(row);
        fresh.surf = SURF[surf] || 'road';
        fresh.slip = slip;
        if (id === viewer && m.phase === 'play' && !p.finished) {
          // Replay the inputs the TV hadn't received yet.
          while (history.length && history[0].s <= (s.ack || 0)) history.shift();
          for (let j = 0; j < history.length; j++) {
            const until = j + 1 < history.length ? history[j + 1].t : now;
            const steps = Math.min(60, Math.round((until - history[j].t) / 1000 / DT));
            for (let n = 0; n < steps; n++) stepCar(fresh, history[j].inp, m.track, DT, history[j].as);
          }
        } else if (lead > 0 && m.phase === 'play') {
          // Other cars: the snapshot is already a little old when it lands, so move them on by that much.
          const steps = Math.min(30, Math.round(lead / DT));
          for (let n = 0; n < steps; n++) stepCar(fresh, { steer: inS, throttle: inT, brake: inB, gu: pgu, gd: pgd, hb: phb }, m.track, DT, assists);
        }
        copyPhys(p.car, fresh);
        p.car.surf = fresh.surf; p.car.slip = fresh.slip;
        // Show the jump as an offset that fades out (unless it's a reset/teleport).
        const dx = before.x - p.car.x, dy = before.y - p.car.y;
        if (Math.hypot(dx, dy) < 8 && p.vis) {
          p.vis.x += dx; p.vis.y += dy;
          p.vis.a += Math.atan2(Math.sin(before.a - p.car.a), Math.cos(before.a - p.car.a));
        } else p.vis = { x: 0, y: 0, a: 0 };
      }
      for (const [id, p] of m.players) if (!seen.has(id)) p.inRace = false;
    },
    // Move everything on to "now". input() = this phone's controls right now.
    advance(dt, input, now = performance.now()) {
      if (m.phase === 'play') m.time += dt;
      if (m.phase === 'countdown' && m.timer != null) m.timer -= dt;
      const live = m.phase === 'play' || m.phase === 'roundover';
      // Don't guess too far ahead if snapshots stop coming.
      const stale = now - lastSnapAt > 400;
      m.acc = (m.acc || 0) + Math.min(dt, 0.1);
      while (m.acc >= DT) {
        m.acc -= DT;
        if (!live || stale) continue;
        for (const p of m.players.values()) {
          if (!p.inRace) continue;
          const own = p.id === viewer && m.phase === 'play' && !p.finished;
          const inp = own ? input() : { steer: p.steer, throttle: p.throttle, brake: p.brake, gu: p.gu, gd: p.gd, hb: p.hb };
          stepCar(p.car, inp, m.track, DT, own ? (inp.as ?? 2) : p.assists);
        }
      }
      const k = Math.exp(-dt * 9);
      for (const p of m.players.values()) { if (p.vis) { p.vis.x *= k; p.vis.y *= k; p.vis.a *= k; } }
    },
  };
}
