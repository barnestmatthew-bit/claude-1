// Apex GT car physics. Pure functions shared by the TV (the real race) and by
// phones (predicting your own car so it answers your thumb instantly).
//
// A rear-wheel-drive car on a "bicycle" model: front and rear tyres make
// grip from their slip angle (a Pacejka-style curve that peaks and then
// falls away, so cars can slide and drift), shared with braking and drive
// forces through a friction circle. Weight moves forward under braking and
// back under power. An automatic six-speed gearbox drives a torque curve.
// On top of that:
//  - aerodynamic downforce (more grip the faster you go) and drag;
//  - lateral weight transfer and tyre load sensitivity: a loaded tyre grips
//    less per kilo, so the more the car leans, the less total grip an axle has
//    (the front carries more of the roll stiffness, so the limit is understeer);
//  - tyre temperature: cold tyres grip less, sliding heats them, overheated
//    tyres go greasy;
//  - with the aids off, real wheelspin (power oversteer) and brake lock-up
//    (no steering while locked); optional manual gears.
// Assists (on by default, like a racing game on its friendlier settings):
// speed-sensitive steering, ABS, traction control and stability control.
// stepCar's `assists`: 2 = all aids plus assisted braking (players); true = all aids
// (the AI, who brake for themselves); 1 = aids off; 0 = aids off + manual gears.
//
// Drifting: the handbrake (inp.hb) kicks the tail out. With the aids on, a
// drift assist then holds the slide for you: your steering picks how tight
// the drift runs (steer into it to tighten, away to widen), the throttle holds
// the angle, and it ends when you let go of both. With the aids off the
// handbrake simply locks the rear wheels and the rest is up to you.

import { locate, barrierAt, surfaceAt } from './gt-tracks.js';

export const DT = 1 / 120;          // physics step (s)
const G = 9.81;
export const CAR = {
  mass: 1250, iz: 2400,             // kg, kg·m²
  a: 1.15, b: 1.45,                 // centre of mass to front / rear axle (m)
  hcg: 0.4,
  halfL: 2.2, halfW: 0.95,          // body half length / width (m)
  wheelR: 0.33,
  gears: [3.1, 2.15, 1.62, 1.28, 1.05, 0.87],
  final: 3.55, eff: 0.86,
  idle: 1000, redline: 7600, upshift: 7150, downshift: 3300, shiftTime: 0.14,
  cd: 0.45,                         // ½·ρ·Cd·A
  roll: 0.014,
  brake: 1.05,                      // max brake decel as a fraction of grip
  steerMax: 0.58,                   // full lock at walking pace (rad)
  steerRate: 4.5,                   // how fast the front wheels turn (rad/s)
  cl: 1.3, aeroFront: 0.45,         // ½·ρ·Cl·A downforce, share on the front axle
  trackW: 1.62,                     // distance between left and right wheels (m)
  rollFront: 0.58,                  // share of roll stiffness at the front
  loadSens: 0.12,                   // grip lost per extra unit of load on a tyre
};
CAR.L = CAR.a + CAR.b;

const SURF = {
  road: { mu: 1.38, drag: 0 },
  curb: { mu: 1.22, drag: 0.6 },
  grass: { mu: 0.62, drag: 2.2 },
  gravel: { mu: 0.5, drag: 7 },
};

// Engine torque (N·m) at an rpm: rises to a peak around 5200 and tails off.
export function torque(rpm) {
  const x = Math.max(0, Math.min(1.1, rpm / 8000));
  return 470 * Math.max(0.35, 1 - 2.2 * (x - 0.65) ** 2);
}

export function newCar(x, y, a) {
  return {
    x, y, a, vx: 0, vy: 0, w: 0,     // position, heading, world velocity, yaw rate
    steer: 0, gear: 1, rpm: CAR.idle, shiftT: 0, rev: false, revHold: 0,
    ax: 0,                            // longitudinal acceleration (for weight transfer)
    surf: 'road', slip: 0, spin: 0,   // for sound / smoke: tyre slide amount, wheelspin
    i: -1, lat: 0,                    // where on the track (sample index, sideways offset)
    hit: 0,                           // last wall impact speed (m/s), for sound / buzz
    draft: 0,                         // 0..1 slipstream behind another car (less drag)
    ay: 0,                            // sideways acceleration (for weight transfer)
    tt: 62,                           // tyre temperature (°C); best around 85
    lock: 0,                          // front brakes locked (aids off)
    gu: null, gd: null,               // manual gearbox: shift requests already handled
    drift: 0, dside: 0, dpts: 0,      // drift assist: on (0..1), which way, points for this drift
    dlast: 0, dn: 0,                  // last drift's points, and how many drifts so far
    abrk: 0,                          // assisted braking (aids): how hard it's braking for you
  };
}

// Forward speed (m/s, negative when reversing).
export const speedOf = (c) => c.vx * Math.cos(c.a) + c.vy * Math.sin(c.a);

// How much grip an axle has: two tyres sharing load fz, with dF moved to the
// outside one by cornering. Load sensitivity: grip per kilo drops as load rises.
function axleGrip(mu, fz, dF, fz0) {
  const o = fz / 2 + dF, i = Math.max(0, fz / 2 - dF);
  const g1 = (f) => f * Math.max(0.6, 1 - CAR.loadSens * (f / fz0 - 1));
  return mu * (g1(o) + g1(i));
}
// Tyre temperature to grip: cold or overheated tyres grip a little less.
export const tyreGrip = (tt) => 0.9 + 0.1 * Math.max(0, 1 - ((tt - 85) / 45) ** 2);

// Tyre grip from slip angle: rises, peaks, then falls away. The fronts peak
// first and drop off more, so pushing too hard washes the nose wide
// (understeer) rather than spinning you; the rears give up gently.
const magic = (alpha, D, B = 11, C = 1.5) => D * Math.sin(C * Math.atan(B * alpha));
const B_REAR = 16, C_REAR = 1.25;

// One physics step. inp = {steer -1..1, throttle 0..1, brake 0..1}.
export function stepCar(c, inp, track, dt = DT, assists = true) {
  const aids = assists === true || assists === 2;
  const autoBrake = assists === 2;
  const manual = assists === 0;
  const cosA = Math.cos(c.a), sinA = Math.sin(c.a);
  let u = c.vx * cosA + c.vy * sinA;      // forward speed
  let v = -c.vx * sinA + c.vy * cosA;     // sideways speed
  const speed = Math.hypot(u, v);

  // Where are we: road, curb, grass or gravel.
  const loc = locate(track, c.x, c.y, c.i);
  c.i = loc.i; c.lat = loc.lat;
  c.surf = surfaceAt(loc.p, loc.lat);
  const S = SURF[c.surf];
  const mu = S.mu;

  // Gas and brake; holding brake when stopped selects reverse (and gas brakes).
  let throttle = Math.max(0, Math.min(1, inp.throttle || 0));
  let brake = Math.max(0, Math.min(1, inp.brake || 0));
  if (Math.abs(u) < 1.2 && brake > 0.5 && throttle < 0.1) c.revHold += dt; else c.revHold = 0;
  if (!c.rev && c.revHold > 0.35) c.rev = true;
  if (c.rev && throttle > 0.1 && u > -1.2) c.rev = false;
  if (c.rev) [throttle, brake] = [brake, throttle];
  const hb = !!inp.hb;

  // Assisted braking (aids on): brakes for you if you're arriving at a corner
  // faster than the car can take it (judged from the circuit's ideal speeds).
  c.abrk = 0;
  if (autoBrake && track.line && u > 8 && !c.drift) {
    const Lv = track.line.v, N = track.N;
    const along = cosA * loc.p.tx + sinA * loc.p.ty;
    if (along > 0.5) {
      let need = 0;
      const reach = Math.min(N / 4, Math.round((u * u) / (2 * 8) / track.ds) + 4);
      for (let n = 1; n < reach; n += 2) {
        const vj = Lv[(loc.i + n) % N] * 1.05;
        if (vj < u) need = Math.max(need, (u * u - vj * vj) / (2 * n * track.ds));
      }
      if (need > 6.5) { c.abrk = Math.min(1, (need - 5) / 4); brake = Math.max(brake, c.abrk); throttle = Math.min(throttle, 1 - c.abrk); }
    }
  }

  // Steering: full lock is limited at speed to about what the tyres can use.
  const lock = aids ? Math.min(CAR.steerMax, (CAR.L * mu * G) / Math.max(1, speed * speed) + 0.085) : CAR.steerMax * (1 / (1 + speed / 40));
  const want = Math.max(-1, Math.min(1, inp.steer || 0)) * lock;
  c.steer += Math.max(-CAR.steerRate * dt, Math.min(CAR.steerRate * dt, want - c.steer));
  const d = c.steer;

  // Weight on each axle, shifted by acceleration.
  const m = CAR.mass, L = CAR.L;
  const transfer = Math.max(-0.16, Math.min(0.16, (c.ax * CAR.hcg) / (G * L)));
  const down = CAR.cl * u * u;
  const fzF = m * G * (CAR.b / L - transfer) + down * CAR.aeroFront, fzR = m * G * (CAR.a / L + transfer) + down * (1 - CAR.aeroFront);
  // Leaning in a corner moves load to the outside tyres (more of it at the front).
  const latShift = (m * Math.abs(c.ay || 0) * CAR.hcg) / CAR.trackW;
  const gf = tyreGrip(c.tt ?? 85);
  const gripF = axleGrip(mu * gf, fzF, latShift * CAR.rollFront, (m * G * CAR.b) / L / 2);
  const gripR0 = axleGrip(mu * gf, fzR, latShift * (1 - CAR.rollFront), (m * G * CAR.a) / L / 2);

  // Gearbox and engine.
  const ratio = (g) => CAR.gears[g - 1] * CAR.final;
  const wheelRpm = (Math.abs(u) / CAR.wheelR) * 60 / (2 * Math.PI);
  if (manual) {
    // Paddles: the phone counts presses; act on new ones (a lost message can't lose a shift).
    if (c.gu == null || inp.gu == null) { c.gu = inp.gu ?? 0; c.gd = inp.gd ?? 0; }
    if (inp.gu > c.gu) { c.gu = inp.gu; if (c.gear < CAR.gears.length && !c.rev) { c.gear++; c.shiftT = CAR.shiftTime * 0.7; } }
    if (inp.gd > c.gd) { c.gd = inp.gd; if (c.gear > 1 && wheelRpm * ratio(c.gear - 1) < CAR.redline + 300) { c.gear--; c.shiftT = CAR.shiftTime * 0.5; } }
  }
  if (c.shiftT > 0) c.shiftT -= dt;
  else if (!c.rev && !manual) {
    const rpmHere = wheelRpm * ratio(c.gear);
    if (rpmHere > CAR.upshift && c.gear < CAR.gears.length && throttle > 0.2) { c.gear++; c.shiftT = CAR.shiftTime; }
    else if (c.gear > 1 && rpmHere < CAR.downshift && wheelRpm * ratio(c.gear - 1) < CAR.upshift - 600) { c.gear--; c.shiftT = CAR.shiftTime * 0.6; }
  }
  if (c.rev) c.gear = 1;
  const r = ratio(c.gear);
  const engineRpm = Math.max(CAR.idle, wheelRpm * r);
  const free = CAR.idle + throttle * 5200; // revs with the clutch slipping off the line
  const target = Math.min(CAR.redline, Math.max(engineRpm, c.gear === 1 ? free * Math.max(0, 1 - Math.abs(u) / 12) : 0));
  c.rpm += (target - c.rpm) * Math.min(1, dt * 18);
  let drive = 0;
  if (c.shiftT <= 0 && engineRpm < CAR.redline) drive = throttle * torque(Math.max(engineRpm, 2400)) * r * CAR.eff / CAR.wheelR;
  if (c.rev) drive = -throttle * 5200 * Math.max(0, 1 - Math.abs(u) / 9);
  // Engine braking off the throttle.
  if (throttle < 0.05 && Math.abs(u) > 1) drive -= Math.sign(u) * (350 + 18 * r * Math.min(1, Math.abs(u) / 10));

  // Rear tyre: drive force, limited by grip. Traction control also leaves the
  // rear tyres enough grip for the corner, so flooring it mid-corner doesn't spin you.
  const gripR = gripR0;
  const uu = Math.max(Math.abs(u), 3);
  const alphaR = Math.atan2(v - CAR.b * c.w, uu);
  let spinTarget = 0;
  if (aids) {
    const sideNeed = Math.abs(magic(alphaR, gripR, B_REAR, C_REAR));
    const room = Math.max(gripR * 0.3, Math.sqrt(Math.max(0, gripR * gripR - sideNeed * sideNeed))) * 0.92;
    if (Math.abs(drive) > room) drive = Math.sign(drive) * room;
  } else if (Math.abs(drive) > gripR * 0.95) {
    // Wheelspin: the rears break loose, keep only sliding grip, and lose most of their sideways hold.
    spinTarget = Math.min(1, (Math.abs(drive) - gripR * 0.95) / gripR + 0.35);
    drive = Math.sign(drive) * gripR * 0.82;
  }
  c.spin = (c.spin || 0) + (spinTarget - (c.spin || 0)) * Math.min(1, dt * 10);
  // Brakes, split 60/40 front/rear; ABS stops them locking.
  const sgn = Math.sign(u) || 1;
  const alphaF = Math.atan2(v + CAR.a * c.w, uu) - d * sgn;
  let bF = 0, bR = 0;
  if (brake > 0 && Math.abs(u) > 0.05) {
    const total = brake * CAR.brake * mu * m * G;
    bF = total * 0.6; bR = total * 0.4;
    // Without ABS, stamping on the brakes locks the fronts (and they stay locked until you ease off).
    c.lock = !aids && bF > gripF * (c.lock ? 0.7 : 1) ? 1 : 0;
    if (c.lock) bF = gripF * 0.8; // sliding friction only
    bF = Math.min(bF, gripF * (aids ? 0.98 : 1));
    bR = Math.min(bR, gripR * (aids ? 0.98 : 0.9));
    // ABS also keeps enough grip to hold the line while braking into a turn.
    if (aids) {
      const needR = Math.abs(magic(alphaR, gripR, B_REAR, C_REAR)), needF = Math.abs(magic(alphaF, gripF));
      bR = Math.min(bR, Math.max(gripR * 0.15, Math.sqrt(Math.max(0, gripR * gripR - needR * needR)) * 0.9));
      bF = Math.min(bF, Math.max(gripF * 0.45, Math.sqrt(Math.max(0, gripF * gripF - needF * needF)) * 0.95));
    }
  } else c.lock = 0;
  if (hb && !aids && Math.abs(u) > 0.5) bR = gripR * 0.9; // handbrake locks the rears
  let fxR = drive - bR * sgn;
  const fxF = -bF * sgn;

  // Slip angles and sideways grip (what's left of the friction circle).
  const capF = Math.sqrt(Math.max(0, gripF ** 2 - fxF * fxF)) * (c.lock ? 0.25 : 1);
  const capR = Math.sqrt(Math.max(0, gripR ** 2 - fxR * fxR)) * (1 - c.spin * 0.65) * (hb && !aids ? 0.3 : 1);
  let fyF = -magic(alphaF, capF);
  let fyR = -magic(alphaR, capR * 1.04, B_REAR, C_REAR);
  // Slow speeds: the tyre model gets twitchy, so blend toward simply rolling where the wheels point.
  const slowK = Math.max(0, 1 - Math.abs(u) / 4);
  c.slip = Math.max(Math.abs(alphaF), Math.abs(alphaR)) * Math.min(1, Math.abs(u) / 8);

  // Resistance (air, rolling, grass/gravel) and hills act on the body, not through the tyres.
  const resist = CAR.cd * (1 - 0.35 * (c.draft || 0)) * u * Math.abs(u) + (CAR.roll * m * G + S.drag * m * 0.25 * Math.min(1, Math.abs(u) / 2) + S.drag * 8 * Math.abs(u)) * Math.sign(u)
    + m * G * loc.p.slope * (cosA * loc.p.tx + sinA * loc.p.ty);

  // Body-frame accelerations.
  const cosD = Math.cos(d), sinD = Math.sin(d);
  // Front tyre force in the car's frame (turned by the steering)…
  let FxF = fxF * cosD - fyF * sinD, FyF = fyF * cosD + fxF * sinD;
  if (c.lock) {
    // …but locked wheels just skid against the way they're moving, whatever the steering says.
    const vfx = u, vfy = v + CAR.a * c.w, vf = Math.hypot(vfx, vfy) || 1;
    FxF = (-gripF * 0.8 * vfx) / vf; FyF = (-gripF * 0.8 * vfy) / vf;
  }
  const fx = fxR + FxF - resist;
  const fy = fyR + FyF;
  let du = fx / m + v * c.w;
  let dv = fy / m - u * c.w;
  let dw = (CAR.a * FyF - CAR.b * fyR) / CAR.iz;
  // Stability control: steer the car's rotation toward a steady, grippy turn
  // for the steering asked, stopping spins before they start…
  if (aids && Math.abs(u) > 4) {
    const lim = Math.sqrt(Math.max(0.1, (mu * G) ** 2 - c.ax * c.ax)) / Math.abs(u); // grip left after braking / accelerating
    const target = Math.max(-lim, Math.min(lim, (u * Math.tan(d)) / (L * (1 + (u * u) / 6000))));
    dw += (target - c.w) * 3.5;
    // …and if the tail steps out a long way, turn the nose back toward where the car is going.
    const slide = Math.atan2(v, Math.abs(u));
    if (Math.abs(slide) > 0.22) dw += (slide - Math.sign(slide) * 0.22) * 9;
  }
  c.ax += (du - v * c.w - c.ax) * Math.min(1, dt * 8);
  c.ay = (c.ay || 0) + (dv + u * c.w - (c.ay || 0)) * Math.min(1, dt * 8);
  // Tyres warm up from work (sliding most of all) and cool in the air.
  const work = Math.abs(u) * (Math.abs(alphaF) + Math.abs(alphaR) + 0.03) + c.spin * Math.abs(u) * 2 + c.lock * Math.abs(u) * 2;
  c.tt = (c.tt ?? 85) + (work * 0.32 - ((c.tt ?? 85) - 30) * 0.02) * dt;

  // ---- Drift assist (aids on) ----
  if (aids && hb && Math.abs(u) > 9 && !c.rev && !c.drift) {
    c.drift = 1;
    c.dside = Math.sign(inp.steer || 0) || Math.sign(c.w) || 1;
    c.dpts = 0;
  }
  if (c.drift > 0) {
    const steerIn = Math.max(-1, Math.min(1, inp.steer || 0)) * c.dside; // + = into the drift
    // Keep drifting while the handbrake or the gas (with some steering) holds it.
    const hold = hb || (throttle > 0.3 && Math.abs(inp.steer || 0) > 0.12);
    if (!hold) c.drift -= dt * 2.5;
    let s2 = Math.hypot(c.vx, c.vy);
    if (s2 < 7) c.drift = 0;
    if (c.drift > 0.25) {
      let phi = Math.atan2(c.vy, c.vx);
      const aLat = (0.45 + 0.55 * steerIn) * 10.5 * Math.max(0.4, mu / 1.38); // how hard the drift curves
      phi += (c.dside * Math.max(0, aLat)) / Math.max(5, s2) * dt;
      const push = (fxR > 0 ? Math.min(fxR, gripR) : 0) / m * 0.55;   // the gas keeps you going…
      const scrub = 2.2 + (hb ? 5 : 0) + resist / m;                   // …a slide scrubs speed off
      s2 = Math.max(0, s2 + (push - scrub) * dt);
      const angle = 0.32 + 0.33 * throttle + (hb ? 0.12 : 0);          // nose into the corner
      const wantA = phi + c.dside * angle;
      c.w = Math.max(-3, Math.min(3, Math.atan2(Math.sin(wantA - c.a), Math.cos(wantA - c.a)) * 7));
      c.a += c.w * dt;
      c.vx = Math.cos(phi) * s2; c.vy = Math.sin(phi) * s2;
      c.x += c.vx * dt; c.y += c.vy * dt;
      c.slip = 0.45; c.ay = (c.dside * aLat);
      c.ax += (-scrub - c.ax) * Math.min(1, dt * 8);
      c.dpts += s2 * angle * dt * 12;
      c.tt = (c.tt ?? 85) + (s2 * 0.25 - ((c.tt ?? 85) - 30) * 0.02) * dt;
      walls(c, track);
      if (c.hit > 6) c.drift = 0; // a wall ends it
      return c;
    }
    // Drift over: bank the points and hand back to the normal physics.
    if (c.dpts > 50) { c.dlast = Math.round(c.dpts); c.dn++; }
    c.drift = 0; c.dpts = 0;
  }

  u += du * dt;
  v += dv * dt;
  c.w += dw * dt;
  if (slowK > 0) {
    v *= 1 - slowK * Math.min(1, dt * 12);
    c.w += ((u * Math.tan(d)) / L - c.w) * slowK * Math.min(1, dt * 12);
  }
  // Brakes bring a car to a proper stop instead of rocking back and forth.
  if (brake > 0.05 && Math.abs(u) < 0.4 && drive * sgn <= 0) { u = 0; if (Math.abs(v) < 0.5) v = 0; }

  c.a += c.w * dt;
  const ca = Math.cos(c.a), sa = Math.sin(c.a);
  c.vx = u * ca - v * sa;
  c.vy = u * sa + v * ca;
  c.x += c.vx * dt;
  c.y += c.vy * dt;
  walls(c, track);
  return c;
}

// Rigid-body impulse at a contact point (r from the centre), along normal n.
function impulse(c, rx, ry, nx, ny, e, friction) {
  const vpx = c.vx - c.w * ry, vpy = c.vy + c.w * rx;  // velocity at the contact point
  const vn = vpx * nx + vpy * ny;
  if (vn >= 0) return 0;
  const rn = rx * ny - ry * nx;
  const j = (-(1 + e) * vn) / (1 / CAR.mass + (rn * rn) / CAR.iz);
  // Friction along the surface (scraping), capped by Coulomb.
  const tx = -ny, ty = nx;
  const vt = vpx * tx + vpy * ty;
  const rt = rx * ty - ry * tx;
  let jt = -vt / (1 / CAR.mass + (rt * rt) / CAR.iz);
  jt = Math.max(-friction * j, Math.min(friction * j, jt));
  const Jx = nx * j + tx * jt, Jy = ny * j + ty * jt;
  c.vx += Jx / CAR.mass; c.vy += Jy / CAR.mass;
  c.w += (rx * Jy - ry * Jx) / CAR.iz;
  return -vn;
}

// The car's four corners relative to its centre.
function corners(c) {
  const fx = Math.cos(c.a), fy = Math.sin(c.a), sx = -fy, sy = fx;
  const out = [];
  for (const l of [CAR.halfL, -CAR.halfL]) for (const s of [CAR.halfW, -CAR.halfW]) out.push([fx * l + sx * s, fy * l + sy * s]);
  return out;
}

// Barriers: push any corner that went through back in, with a proper bounce.
export function walls(c, track) {
  c.hit = 0;
  for (const [rx, ry] of corners(c)) {
    const px = c.x + rx, py = c.y + ry;
    const loc = locate(track, px, py, c.i);
    const lim = barrierAt(loc.p, loc.lat);
    const over = Math.abs(loc.lat) - lim;
    if (over <= 0) continue;
    const s = Math.sign(loc.lat);
    const nx = -loc.nx * s, ny = -loc.ny * s;  // pointing back onto the track
    c.x += nx * over; c.y += ny * over;
    c.hit = Math.max(c.hit, impulse(c, rx, ry, nx, ny, 0.25, 0.35));
  }
}

// Two cars touching: each car is two circles (front and rear half).
export function collideCars(a, b) {
  let hit = 0;
  const circles = (c) => {
    const fx = Math.cos(c.a), fy = Math.sin(c.a);
    return [[fx * 1.15, fy * 1.15], [-fx * 1.15, -fy * 1.15]];
  };
  const R = 1.0;
  for (const [ax, ay] of circles(a)) for (const [bx, by] of circles(b)) {
    const dx = b.x + bx - (a.x + ax), dy = b.y + by - (a.y + ay), dist = Math.hypot(dx, dy);
    if (dist >= 2 * R || dist === 0) continue;
    const nx = dx / dist, ny = dy / dist, push = (2 * R - dist) / 2;
    a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
    // Contact point halfway between the circles.
    const cx = (a.x + ax + b.x + bx) / 2, cy = (a.y + ay + b.y + by) / 2;
    const rax = cx - a.x, ray = cy - a.y, rbx = cx - b.x, rby = cy - b.y;
    const va = [a.vx - a.w * ray, a.vy + a.w * rax], vb = [b.vx - b.w * rby, b.vy + b.w * rbx];
    const vn = (vb[0] - va[0]) * nx + (vb[1] - va[1]) * ny;
    if (vn >= 0) continue;
    const ran = rax * ny - ray * nx, rbn = rbx * ny - rby * nx;
    const j = (-(1 + 0.2) * vn) / (2 / CAR.mass + (ran * ran + rbn * rbn) / CAR.iz);
    a.vx -= (nx * j) / CAR.mass; a.vy -= (ny * j) / CAR.mass; a.w -= (rax * ny - ray * nx) * j / CAR.iz;
    b.vx += (nx * j) / CAR.mass; b.vy += (ny * j) / CAR.mass; b.w += (rbx * ny - rby * nx) * j / CAR.iz;
    hit = Math.max(hit, -vn);
  }
  return hit;
}

// The state that has to match between the TV and a phone's prediction.
export const PHYS_KEYS = ['x', 'y', 'a', 'vx', 'vy', 'w', 'steer', 'gear', 'rpm', 'shiftT', 'ax', 'i', 'rev', 'revHold', 'draft', 'ay', 'tt', 'spin', 'lock', 'gu', 'gd', 'drift', 'dside', 'dpts', 'dlast', 'dn'];
