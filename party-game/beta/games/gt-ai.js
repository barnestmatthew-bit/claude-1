// Apex GT AI drivers. They follow the racing line (gt-tracks.js) at a share of
// its ideal speed set by their skill, brake for corners like a person would,
// and pull out to pass slower cars instead of running into them.
// Pure logic: runs on the TV, called before each physics update.

import { CAR, speedOf } from './gt-physics.js';

export const AI_NAMES = ['Ava', 'Kai', 'Nico', 'Lena', 'Theo', 'Maya', 'Finn', 'Zara'];
export const AI_COLORS = ['#e8e8ee', '#2b2d36', '#ff8f3f', '#4ef0f0', '#b388ff', '#3ddc97', '#9a7b4f', '#ff9ad5'];

const G = 9.81;
const wrap = (i, N) => ((i % N) + N) % N;

// Controls for an AI car this frame. others = every other car in the race.
export function aiInput(track, p, others, dt) {
  const c = p.car, N = track.N, L = track.line;
  const ai = p.ai;
  const i = c.i >= 0 ? c.i : 0;
  const u = speedOf(c);
  // Make room: find the nearest car just ahead on our line and go round it if we're faster.
  let wantDodge = 0, follow = Infinity;
  const fx = Math.cos(c.a), fy = Math.sin(c.a);
  for (const q of others) {
    if (q.ghost > 0 || !q.inRace) continue;
    const dx = q.car.x - c.x, dy = q.car.y - c.y;
    const ahead = dx * fx + dy * fy, side = -dx * fy + dy * fx;
    const qs = speedOf(q.car);
    // Look further ahead the faster we're closing (a stopped car needs spotting early).
    if (ahead < 2 || ahead > 14 + Math.max(0, u - qs) * 1.7 || Math.abs(side) > 4.2) continue;
    const p0 = track.pts[i];
    // Which side has more road? (+ = left of travel)
    const myOff = (c.x - p0.x) * p0.nx + (c.y - p0.y) * p0.ny;
    const theirOff = (q.car.x - p0.x) * p0.nx + (q.car.y - p0.y) * p0.ny;
    const room = (s) => p0.w - 1.4 - s * theirOff;
    const side2 = room(1) > room(-1) ? 1 : -1;
    if ((u > qs + 1.5 || qs < 4) && room(side2) > 3.2) wantDodge = theirOff + side2 * 3.4 - L.o[i];
    else follow = Math.min(follow, qs - 0.5 + Math.max(0, ahead - 8) * 0.3);
    void myOff;
  }
  ai.dodge = (ai.dodge || 0) + (wantDodge - (ai.dodge || 0)) * Math.min(1, dt * 2.5);
  // Aim at a point on the line ahead (further at speed).
  const look = 7 + Math.abs(u) * 0.42;
  const j = wrap(i + Math.round(look / track.ds), N);
  const pj = track.pts[j];
  const off = Math.max(-pj.w + 1.2, Math.min(pj.w - 1.2, L.o[j] + ai.dodge));
  const tx = pj.x + pj.nx * off, ty = pj.y + pj.ny * off;
  const err = Math.atan2(Math.sin(Math.atan2(ty - c.y, tx - c.x) - c.a), Math.cos(Math.atan2(ty - c.y, tx - c.x) - c.a));
  // Pure pursuit: the wheel angle that arcs onto the target, as a share of the steering lock.
  const dist = Math.hypot(tx - c.x, ty - c.y) || 1;
  const wheel = Math.atan((2 * CAR.L * Math.sin(err)) / dist);
  const lock = Math.min(CAR.steerMax, (CAR.L * 1.3 * G) / Math.max(1, u * u) + 0.06);
  const steer = Math.max(-1, Math.min(1, wheel / lock));
  // Speed: the line's ideal speed here, scaled by skill; and brake now if a corner
  // coming up needs more stopping than we'd have later (like picking a braking point).
  const k = wrap(i + 2, N);
  let target = Math.min(L.v[k] * ai.skill, follow);
  if (Math.abs(ai.dodge) > 0.8) target *= 0.985; // a touch slower off line
  let need = 0;
  const reach = Math.min(N / 4, Math.round((u * u) / (2 * 7) / track.ds) + 4);
  for (let n = 1; n < reach; n++) {
    const vj = L.v[wrap(i + n, N)] * ai.skill, d = n * track.ds;
    if (vj < u) need = Math.max(need, (u * u - vj * vj) / (2 * d));
  }
  const diff = target - u;
  let throttle = diff > 0 && need < 6 ? Math.min(1, 0.25 + diff * 0.4) : 0;
  let brake = Math.max(diff < -0.8 ? Math.min(1, -diff * 0.25) : 0, need > 7 ? Math.min(1, (need - 5) / 4) : 0);
  if (Math.abs(err) > 1.4 && u > 3) { throttle = 0.2; brake = 0; } // pointing the wrong way: just turn round
  // Stuck against something? Count it; the race resets the car after a while.
  ai.stuck = Math.abs(u) < 1.5 && throttle > 0.2 ? (ai.stuck || 0) + dt : 0;
  return { steer, throttle, brake };
}
