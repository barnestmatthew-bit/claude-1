import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

// Apex GT is only in the copies that have it (beta first, live after a release).
const DIR = process.env.GAME_DIR || 'public';
const has = existsSync(new URL(`../${DIR}/games/gt-rules.js`, import.meta.url));
const skip = !has && 'no Apex GT in this copy';
const load = async () => ({
  T: await import(`../${DIR}/games/gt-tracks.js`),
  P: await import(`../${DIR}/games/gt-physics.js`),
  R: await import(`../${DIR}/games/gt-rules.js`),
});

// A flat endless road, for testing the car on its own.
const flat = () => ({ pts: [{ x: 0, y: 0, tx: 1, ty: 0, nx: 0, ny: 1, w: 1e5, runL: 1e9, runR: 1e9, curb: false, gravelL: false, gravelR: false, slope: 0, k: 0 }], N: 1, maxWall: 1e12 });

// A simple driver: follow the centerline, brake for corners.
function autopilot(tr, c, speedOf) {
  const i = Math.max(0, c.i), N = tr.N, sp = speedOf(c);
  const look = tr.pts[(i + Math.round(Math.max(6, sp * 0.5) / tr.ds)) % N];
  const err = Math.atan2(Math.sin(Math.atan2(look.y - c.y, look.x - c.x) - c.a), Math.cos(Math.atan2(look.y - c.y, look.x - c.x) - c.a));
  let lim = Infinity;
  for (let k = 0; k < 120 / tr.ds; k++) {
    const p = tr.pts[(i + k) % N];
    lim = Math.min(lim, Math.sqrt(0.95 * 9.81 / Math.max(1e-4, Math.abs(p.k)) + 2 * 7 * k * tr.ds));
  }
  return { steer: Math.max(-1, Math.min(1, err * 3)), throttle: sp < lim - 1 ? 1 : 0, brake: sp > lim + 2 ? 1 : 0 };
}

test('circuits: closed loops whose barriers never cross another part of the track', { skip }, async () => {
  const { T } = await load();
  for (const def of T.TRACKS) {
    const tr = T.buildGtTrack(def);
    assert.ok(tr.length > 2000 && tr.length < 4500, `${def.name} length ${tr.length}`);
    const { pts, N, ds } = tr;
    for (let i = 0; i < N; i += 3) for (let j = i + 3; j < N; j += 3) {
      if (Math.min(j - i, N - (j - i)) * ds < 150) continue;
      const d = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y);
      assert.ok(d > Math.max(pts[i].runL, pts[i].runR) + Math.max(pts[j].runL, pts[j].runR), `${def.name}: parts ${i} and ${j} overlap`);
    }
    for (const s of tr.grid) {
      const loc = T.locate(tr, s.x, s.y);
      assert.equal(T.surfaceAt(loc.p, loc.lat), 'road', `${def.name}: grid slot on the road`);
    }
    assert.ok(tr.trees.length > 200);
  }
});

test('car: accelerates, tops out and brakes like a quick road car', { skip }, async () => {
  const { P } = await load();
  const tr = flat();
  const c = P.newCar(0, 0, 0);
  let t = 0, t100 = null;
  while (t < 60) { P.stepCar(c, { throttle: 1 }, tr); t += P.DT; if (!t100 && P.speedOf(c) * 3.6 >= 100) t100 = t; }
  const top = P.speedOf(c) * 3.6;
  assert.ok(t100 > 3.5 && t100 < 7, `0-100 in ${t100}s`);
  assert.ok(top > 220 && top < 310, `top speed ${top} km/h`);
  assert.equal(c.gear, 6);
  // Brake from 100 km/h.
  const b = P.newCar(0, 0, 0); b.vx = 100 / 3.6; b.gear = 3;
  let x0 = b.x;
  for (let n = 0; n < 1200 && P.speedOf(b) > 0.01; n++) P.stepCar(b, { brake: 1 }, tr);
  assert.ok(b.x - x0 > 25 && b.x - x0 < 45, `stopping distance ${b.x - x0} m`);
});

test('car: with assists on, full lock and full gas holds a steady slide instead of spinning', { skip }, async () => {
  const { P } = await load();
  for (const [sp, th, br] of [[30, 1, 0], [50, 0.3, 0], [40, 0, 1], [20, 0, 0]]) {
    const c = P.newCar(0, 0, 0); c.vx = sp; c.gear = 3;
    let worst = 0;
    for (let n = 0; n < 480; n++) {
      P.stepCar(c, { steer: 1, throttle: th, brake: br }, flat());
      const u = P.speedOf(c), v = -c.vx * Math.sin(c.a) + c.vy * Math.cos(c.a);
      if (Math.abs(u) > 3) worst = Math.max(worst, Math.abs(Math.atan2(v, Math.abs(u))));
    }
    // Braking hard with full lock just washes wide (the nose turns more than the car does).
    assert.ok(worst < (br ? 0.5 : 0.3), `speed ${sp}: slid ${(worst * 57).toFixed(0)}°`);
  }
});

test('car: the same inputs always give exactly the same result (phones can predict it)', { skip }, async () => {
  const { T, P } = await load();
  const tr = T.buildGtTrack(T.TRACKS[0]);
  const run = () => {
    const s = tr.grid[0], c = P.newCar(s.x, s.y, s.a);
    for (let n = 0; n < 900; n++) P.stepCar(c, { steer: Math.sin(n / 50), throttle: n % 200 < 150 ? 1 : 0, brake: n % 200 >= 170 ? 1 : 0 }, tr);
    return P.PHYS_KEYS.map((k) => c[k]);
  };
  assert.deepEqual(run(), run());
});

test('barriers: driving straight into one stops you at the wall, not through it', { skip }, async () => {
  const { T, P } = await load();
  const tr = T.buildGtTrack(T.TRACKS[2]);
  const q = tr.pts[200];
  const c = P.newCar(q.x, q.y, Math.atan2(q.ny, q.nx) + 0.3); // aim off to the +normal side
  c.vx = Math.cos(c.a) * 40; c.vy = Math.sin(c.a) * 40;
  let hit = 0;
  for (let n = 0; n < 600; n++) {
    P.stepCar(c, { throttle: 1 }, tr);
    hit = Math.max(hit, c.hit);
    const loc = T.locate(tr, c.x, c.y, c.i);
    assert.ok(Math.abs(loc.lat) < T.barrierAt(loc.p, loc.lat) + 0.01, 'car centre stays inside the barrier');
  }
  assert.ok(hit > 5, 'the impact is reported');
});

test('cars: a bump pushes both cars and conserves momentum', { skip }, async () => {
  const { P } = await load();
  const a = P.newCar(0, 0, 0), b = P.newCar(4.0, 0.3, 0);
  a.vx = 20; b.vx = 10;
  const before = a.vx + b.vx;
  let h = 0;
  for (let n = 0; n < 5; n++) h = Math.max(h, P.collideCars(a, b));
  assert.ok(h > 5, 'contact detected');
  assert.ok(b.vx > 10 && a.vx < 20, 'the faster car pushes the slower one');
  assert.ok(Math.abs(a.vx + b.vx - before) < 0.01, 'momentum conserved');
});

test('slipstream: following closely is faster than running alone', { skip }, async () => {
  const { P } = await load();
  const go = (draft) => { const c = P.newCar(0, 0, 0); c.draft = draft; for (let n = 0; n < 120 * 40; n++) P.stepCar(c, { throttle: 1 }, flat()); return P.speedOf(c); };
  assert.ok(go(1) > go(0) + 2);
});

test('race: inputs arriving out of order are ignored', { skip }, async () => {
  const { R } = await load();
  const g = R.createGt(() => 0.5);
  R.addPlayer(g, 1, 'A');
  R.setInput(g, 1, 0.5, 0, { th: 1, br: 0, s: 10 });
  R.setInput(g, 1, -0.5, 0, { th: 0, br: 1, s: 9 });
  const p = g.players.get(1);
  assert.equal(p.steer, 0.5); assert.equal(p.throttle, 1); assert.equal(p.seq, 10);
  // Old controllers without pedals: stick up is gas, down is brake.
  R.setInput(g, 1, 0, -1);
  assert.equal(p.throttle, 1); assert.equal(p.brake, 0);
});

test('race: a full Grand Prix with two drivers — laps, finish, points', { skip }, async () => {
  const { R, P } = await load();
  const g = R.createGt(() => 0.3);
  g.fill = 0; // just the two of them
  R.addPlayer(g, 1, 'A'); R.addPlayer(g, 2, 'B');
  assert.ok(R.startMatch(g));
  const seen = new Set();
  let lapEvents = 0;
  for (let t = 0; t < 2000 && g.phase !== 'matchover'; t += 1 / 30) {
    for (const p of g.players.values()) {
      if (!p.inRace) continue;
      const a = autopilot(g.track, p.car, P.speedOf);
      R.setInput(g, p.id, a.steer, 0, { th: p.id === 2 ? a.throttle * 0.8 : a.throttle, br: a.brake });
    }
    for (const e of R.step(g, 1 / 30)) { seen.add(e.type); if (e.type === 'lap') lapEvents++; }
  }
  assert.equal(g.phase, 'matchover');
  for (const k of ['tick', 'go', 'lap', 'finish', 'raceover', 'race', 'matchover']) assert.ok(seen.has(k), `saw ${k}`);
  assert.ok(lapEvents >= R.RACES * 2);
  const A = g.players.get(1), B = g.players.get(2);
  assert.equal(A.points + B.points, R.RACES * (R.POINTS[0] + R.POINTS[1]));
  assert.ok(A.bestLap > 40 && A.bestLap < 140, `best lap ${A.bestLap}`);
});

test('race: reset puts a stuck car back on the road, but not a car racing along', { skip }, async () => {
  const { R, T } = await load();
  const g = R.createGt(() => 0.5);
  g.fill = 0;
  R.addPlayer(g, 1, 'A');
  R.startMatch(g);
  for (let n = 0; n < 60; n++) R.step(g, 0.1);
  assert.equal(g.phase, 'play');
  const p = g.players.get(1);
  p.car.vx = Math.cos(p.car.a) * 40; p.car.vy = Math.sin(p.car.a) * 40;
  assert.equal(R.resetCar(g, 1), null, 'no reset at full speed on the road');
  p.car.vx = 0; p.car.vy = 0; p.car.a += 2.5; // spun and stopped
  const e = R.resetCar(g, 1);
  assert.ok(e && e.type === 'reset');
  const loc = T.locate(g.track, p.car.x, p.car.y);
  assert.ok(Math.abs(loc.lat) < 0.01);
  assert.ok(p.ghost > 0);
  assert.equal(R.resetCar(g, 1), null, 'cooldown');
});

test('phone prediction: your own car tracks the TV closely despite network delay', { skip }, async () => {
  const { R } = await load();
  const M = await import(`../${DIR}/games/gt-mirror.js`);
  const g = R.createGt(() => 0.5);
  g.fill = 0;
  R.addPlayer(g, 1, 'A');
  R.startMatch(g);
  while (g.phase !== 'play') R.step(g, 0.05);
  const pred = M.createPredictor(1);
  pred.apply(M.withAck(M.snapshot(g, true), g.players.get(1)), 0);
  const ONE_WAY = 45, STEP = 1000 / 120, TICKS = 120 * 12; // 45 ms each way, 12 s of driving
  const toTv = [], toPhone = [], tvAt = [], predAt = [], rawAt = [];
  let seq = 0, raw = null;
  const input = (t) => ({ steer: 0.35 * Math.sin(t / 900), throttle: (t % 6000) < 4500 ? 1 : 0, brake: (t % 6000) > 5200 ? 1 : 0 });
  for (let n = 0; n < TICKS; n++) {
    const t = n * STEP;
    if (n % 4 === 0) { // the phone sends 30 times a second
      const i = input(t);
      const msg = { t: 'in', x: i.steer, th: i.throttle, br: i.brake, s: ++seq };
      pred.sent(msg, t);
      toTv.push({ at: t + ONE_WAY, msg });
    }
    while (toTv.length && toTv[0].at <= t) { const { msg } = toTv.shift(); R.setInput(g, 1, msg.x, 0, msg); }
    R.step(g, 1 / 120);
    const c = g.players.get(1).car;
    tvAt.push([c.x, c.y]);
    if (n % 6 === 0) toPhone.push({ at: t + ONE_WAY, snap: M.withAck(M.snapshot(g), g.players.get(1)), pos: [c.x, c.y] }); // 20 a second
    while (toPhone.length && toPhone[0].at <= t) { const d = toPhone.shift(); pred.apply(d.snap, t); raw = d.pos; }
    pred.advance(1 / 120, () => input(t), t);
    const pc = pred.mirror.players.get(1).car;
    predAt.push([pc.x, pc.y]);
    rawAt.push(raw);
  }
  // Your controls reach the TV ONE_WAY later, so the phone should show now
  // where the TV will have the car ONE_WAY from now.
  const ahead = Math.round(ONE_WAY / STEP);
  let errP = 0, errRaw = 0, cnt = 0;
  for (let n = 240; n + ahead < TICKS; n++) {
    const tv = tvAt[n + ahead];
    errP += Math.hypot(predAt[n][0] - tv[0], predAt[n][1] - tv[1]);
    errRaw += Math.hypot(rawAt[n][0] - tv[0], rawAt[n][1] - tv[1]);
    cnt++;
  }
  errP /= cnt; errRaw /= cnt;
  assert.ok(errP < 0.6, `prediction off by ${errP.toFixed(2)} m on average`);
  assert.ok(errP < errRaw / 4, `prediction ${errP.toFixed(2)} m vs no prediction ${errRaw.toFixed(2)} m`);
  // With nothing pending, a snapshot puts the car exactly where the TV has it.
  const pred2 = M.createPredictor(1);
  pred2.apply(M.withAck(M.snapshot(g), g.players.get(1)), 0);
  const a = pred2.mirror.players.get(1).car, b = g.players.get(1).car;
  for (const k of ['x', 'y', 'a', 'vx', 'vy']) assert.ok(Math.abs(a[k] - b[k]) < 0.01, k);
});

test('racing line: stays on the tarmac, and its speeds brake before corners', { skip }, async () => {
  const { T } = await load();
  for (const def of T.TRACKS) {
    const tr = T.buildGtTrack(def), L = tr.line;
    for (let i = 0; i < tr.N; i++) assert.ok(Math.abs(L.o[i]) <= tr.pts[i].w - 1.39, `${def.name} ${i} off the road`);
    let time = 0;
    for (let i = 0; i < tr.N; i++) time += tr.ds / L.v[i];
    assert.ok(time > 45 && time < 110, `${def.name}: ideal lap ${time.toFixed(1)}s`);
    assert.ok(L.zone.some((z) => z === 2), 'has braking zones');
  }
});

test('AI drivers: fill the grid, race cleanly round, and finish', { skip }, async () => {
  const { R } = await load();
  const g = R.createGt(() => 0.4);
  R.addPlayer(g, 1, 'Human');
  g.fill = 4;
  R.startMatch(g);
  assert.equal([...g.players.values()].filter((p) => p.ai).length, 3);
  // The human just sits on the grid; the AI race. Run until the first AI finishes.
  let finished = null, walls = 0, resets = 0;
  for (let t = 0; t < 400 && !finished; t += 1 / 30) {
    for (const e of R.step(g, 1 / 30)) {
      if (e.type === 'finish' && g.players.get(e.id).ai) finished = e;
      if (e.type === 'wall' && g.players.get(e.id).ai && e.strength > 8) walls++;
      if (e.type === 'reset') resets++;
    }
  }
  assert.ok(finished, 'an AI finished the race');
  const best = Math.min(...[...g.players.values()].filter((p) => p.ai && p.bestLap).map((p) => p.bestLap));
  assert.ok(best < 110, `AI best lap ${best}`);
  assert.ok(walls <= 6, `AI hit the wall hard ${walls} times`);
  assert.ok(resets <= 2, `AI needed ${resets} resets`);
  R.backToLobby(g);
  assert.equal([...g.players.values()].filter((p) => p.ai).length, 0, 'AI leave in the lobby');
});

test('aids off: wheelspin and locked brakes; manual gears follow the paddles', { skip }, async () => {
  const { P } = await load();
  const launch = (as) => { const c = P.newCar(0, 0, 0); let spin = 0; for (let n = 0; n < 240; n++) { P.stepCar(c, { throttle: 1 }, flat(), P.DT, as); spin = Math.max(spin, c.spin); } return { v: P.speedOf(c), spin }; };
  const on = launch(2), off = launch(1);
  assert.ok(off.spin > 0.3 && on.spin < 0.05, 'wheelspin only without traction control');
  assert.ok(on.v > off.v, 'traction control launches faster');
  const c = P.newCar(0, 0, 0); c.vx = 35; c.gear = 4;
  for (let n = 0; n < 60; n++) P.stepCar(c, { steer: 1, brake: 1 }, flat(), P.DT, 1);
  assert.equal(c.lock, 1);
  assert.ok(Math.abs(c.w) < 0.05, 'locked fronts do not steer');
  const m = P.newCar(0, 0, 0); m.vx = 20; m.gear = 2;
  P.stepCar(m, { throttle: 1, gu: 0, gd: 0 }, flat(), P.DT, 0);
  P.stepCar(m, { throttle: 1, gu: 1, gd: 0 }, flat(), P.DT, 0);
  assert.equal(m.gear, 3, 'upshift');
  for (let n = 0; n < 30; n++) P.stepCar(m, { throttle: 1, gu: 1, gd: 0 }, flat(), P.DT, 0);
  assert.equal(m.gear, 3, 'one press, one gear (repeats of the same count do nothing)');
  for (let n = 0; n < 600; n++) P.stepCar(m, { throttle: 1, gu: 1, gd: 0 }, flat(), P.DT, 0);
  assert.equal(m.gear, 3, 'no automatic upshift in manual');
});

test('downforce: more grip at speed', { skip }, async () => {
  const { P } = await load();
  const maxLat = (sp) => {
    let best = 0;
    for (const st of [0.2, 0.4, 0.6, 0.8, 1]) {
      const c = P.newCar(0, 0, 0); c.vx = sp; c.gear = 4; c.tt = 85;
      for (let n = 0; n < 360; n++) {
        P.stepCar(c, { steer: st, throttle: 0.45 }, flat());
        if (n > 240) best = Math.max(best, Math.abs(c.ay));
      }
    }
    return best;
  };
  assert.ok(maxLat(60) > maxLat(25) * 1.08, `${maxLat(60)} vs ${maxLat(25)}`);
});

test('assisted braking: flat out with no braking still gets round (aids on)', { skip }, async () => {
  const { T, P } = await load();
  const tr = T.buildGtTrack(T.TRACKS[0]), g = tr.grid[0], c = P.newCar(g.x, g.y, g.a);
  let t = 0, prog = 0, last = null, off = 0;
  while (t < 200 && prog < tr.N) {
    const a = autopilot(tr, c, P.speedOf);
    P.stepCar(c, { steer: a.steer, throttle: 1, brake: 0 }, tr, P.DT, 2);
    t += P.DT;
    if (last != null) { let d = c.i - last; if (d > tr.N / 2) d -= tr.N; if (d < -tr.N / 2) d += tr.N; prog += d; }
    last = c.i;
    if (c.surf !== 'road' && c.surf !== 'curb') off += P.DT;
  }
  assert.ok(prog >= tr.N, 'completed the lap');
  assert.ok(off < 3, `off the road ${off.toFixed(1)}s`);
});

test('drift: handbrake starts a held slide that scores points and ends cleanly', { skip }, async () => {
  const { P } = await load();
  const c = P.newCar(0, 0, 0); c.vx = 25; c.gear = 3;
  let maxAngle = 0;
  for (let n = 0; n < 480; n++) {
    P.stepCar(c, { steer: n > 20 && n < 300 ? 0.5 : 0, throttle: n < 300 ? 0.8 : 0, hb: n > 20 && n < 60 }, flat(), P.DT, 2);
    const u = P.speedOf(c), v = -c.vx * Math.sin(c.a) + c.vy * Math.cos(c.a);
    maxAngle = Math.max(maxAngle, Math.abs(Math.atan2(v, Math.abs(u))));
  }
  assert.ok(maxAngle > 0.4 && maxAngle < 0.8, `drift angle ${(maxAngle * 57).toFixed(0)}°`);
  assert.equal(c.drift, 0, 'drift over');
  assert.equal(c.dn, 1);
  assert.ok(c.dlast > 200, `points ${c.dlast}`);
  assert.ok(Math.hypot(c.vx, c.vy) > 15, 'kept most of its speed');
});
