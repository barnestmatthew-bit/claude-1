// Apex GT circuits. Real scale: one unit is one metre.
//
// Each circuit is a closed spline through control points. Around the tarmac
// there are curbs on the corners, run-off (grass, or gravel traps on the
// outside of fast corners) and then a barrier. Elevation comes from `hills`
// ([at 0..1 round the lap, height m, spread m]).

import { centerline, locate as locateOn } from './race-tracks.js';

export const SPACING = 2.5;     // metres between centerline samples
export const CURB_W = 1.4;      // curb width beyond the edge of the tarmac
export const BARRIER_H = 1.1;

export const TRACKS = [
  {
    name: 'Bayview Circuit',
    theme: 'coast',
    width: 14,
    laps: 2,
    // A long start straight, a hairpin, fast esses, and a tight chicane before the line.
    points: [[520, 95], [860, 100], [1040, 120], [1105, 190], [1080, 280], [990, 320], [890, 330],
      [830, 400], [880, 480], [1000, 520], [1090, 590], [1050, 660], [900, 670], [700, 640], [560, 600],
      [480, 640], [380, 610], [250, 640], [130, 590], [110, 470], [200, 400], [300, 330], [250, 230], [140, 190], [180, 110]],
    hills: [[0.1, 4, 160], [0.33, 9, 140], [0.55, -3, 120], [0.8, 6, 150]],
  },
  {
    name: 'Alpine Ring',
    theme: 'alpine',
    width: 13,
    laps: 2,
    // Climbs into the hills: sweeping uphill bends, a crest, then a plunging descent.
    points: [[560, 600], [860, 580], [1060, 500], [1110, 380], [1030, 270], [880, 250], [760, 160],
      [620, 110], [470, 160], [430, 270], [540, 340], [560, 430], [440, 470], [300, 420], [210, 320],
      [120, 360], [100, 480], [200, 560]],
    hills: [[0.2, 6, 160], [0.4, 18, 220], [0.52, 22, 160], [0.66, 10, 130], [0.86, 3, 120]],
  },
  {
    name: 'Sunset Speedway',
    theme: 'desert',
    width: 15,
    laps: 2,
    // Fast and flowing: two huge straights, a kink, and a long double-apex corner.
    points: [[600, 110], [950, 130], [1100, 210], [1110, 340], [1020, 420], [900, 440],
      [800, 520], [820, 610], [700, 670], [420, 660], [200, 610], [110, 500], [160, 380], [120, 260], [200, 140]],
    hills: [[0.25, 5, 200], [0.6, -4, 160], [0.85, 3, 160]],
  },
];

export const THEMES = {
  coast: { grass: '#4f9a3f', gravel: '#cbb994', sky: '#4f9de8', horizon: '#d6ecff', far: '#6f9fbf', sun: [0.55, 0.62, 0.35], tree: 'palm', water: true },
  alpine: { grass: '#4c8a3a', gravel: '#9d9585', sky: '#3f7fd0', horizon: '#dce9f5', far: '#7d8ea3', sun: [-0.4, 0.7, 0.45], tree: 'pine', snow: true },
  desert: { grass: '#c79a5c', gravel: '#d9bb86', sky: '#e8875a', horizon: '#ffd7a0', far: '#b77a5a', sun: [0.75, 0.22, -0.4], tree: 'cactus', sunset: true },
};

const cyc = (a, b, N) => { const d = Math.abs(a - b) % N; return Math.min(d, N - d); };

export function buildGtTrack(def) {
  // Sample count from the length, so samples sit SPACING apart.
  const rough = centerline(def.points, 400).length;
  const N = Math.round(rough / SPACING);
  const { pts, length } = centerline(def.points, N);
  const ds = length / N, w = def.width / 2;
  const frac = (f) => ((Math.round(f * N) % N) + N) % N;

  // Curvature (+ = turning towards +normal), smoothed a little.
  const raw = pts.map((p, i) => {
    const a = pts[(i - 3 + N) % N], b = pts[(i + 3) % N];
    const ang = Math.atan2(b.ty, b.tx) - Math.atan2(a.ty, a.tx);
    return Math.atan2(Math.sin(ang), Math.cos(ang)) / (6 * ds);
  });
  for (let i = 0; i < N; i++) {
    let s = 0;
    for (let k = -4; k <= 4; k++) s += raw[(i + k + N) % N];
    pts[i].k = s / 9;
  }
  // Elevation.
  for (let i = 0; i < N; i++) {
    let h = 0;
    for (const [f, height, spread] of def.hills || []) {
      const d = cyc(i, frac(f), N) * ds;
      h += height * Math.exp(-((d / spread) ** 2));
    }
    pts[i].h = h;
    pts[i].w = w;
  }
  for (let i = 0; i < N; i++) pts[i].slope = (pts[(i + 1) % N].h - pts[(i - 1 + N) % N].h) / (2 * ds);

  // Curbs where the road bends; gravel traps on the outside of the bends.
  // Run-off: distance from the centre to the barrier on each side (+1 = +normal side).
  const run = { 1: new Float32Array(N), [-1]: new Float32Array(N) };
  for (let i = 0; i < N; i++) {
    const p = pts[i], bend = Math.abs(p.k), R = bend > 1e-5 ? 1 / bend : 1e9;
    p.curb = bend > 1 / 260;
    for (const side of [1, -1]) {
      const inside = Math.sign(p.k) === side;
      let d = w + CURB_W + 9;
      if (!inside) d += Math.max(0, Math.min(14, (bend - 1 / 450) * 3500)); // more room where you'd run wide
      run[side][i] = d;
    }
  }
  // Smooth the barrier lines so they run in clean curves.
  for (const side of [1, -1]) {
    const a = run[side], out = new Float32Array(N);
    for (let i = 0; i < N; i++) { let s = 0; for (let k = -20; k <= 20; k++) s += a[(i + k + N) % N]; out[i] = s / 41; }
    for (let i = 0; i < N; i++) {
      const p = pts[i], inside = Math.sign(p.k) === side, R = 1 / Math.max(1e-5, Math.abs(p.k));
      p[side > 0 ? 'runL' : 'runR'] = Math.max(w + CURB_W + 2.5, inside ? Math.min(out[i], R * 0.75) : out[i]);
      p[side > 0 ? 'gravelL' : 'gravelR'] = Math.sign(p.k) !== side && Math.abs(p.k) > 1 / 300;
    }
  }
  const maxRun = Math.max(...pts.map((p) => Math.max(p.runL, p.runR)));

  // Starting grid: staggered pairs behind the line.
  const grid = [];
  for (let n = 0; n < 8; n++) {
    const back = 10 + n * 8;
    const i = (N - Math.round(back / ds)) % N, q = pts[i];
    const side = (n % 2 ? -1 : 1) * w * 0.4;
    grid.push({ i, x: q.x + q.nx * side, y: q.y + q.ny * side, a: Math.atan2(q.ty, q.tx) });
  }

  // Scenery: trees and grandstands off the track, seeded so they never move.
  let seed = def.name.length * 7919 + 17;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const bounds = { x0: Math.min(...xs) - 160, x1: Math.max(...xs) + 160, y0: Math.min(...ys) - 160, y1: Math.max(...ys) + 160 };
  const track = { name: def.name, theme: def.theme, width: def.width, laps: def.laps, pts, N, length, ds, maxWall: maxRun, grid, bounds };
  const trees = [];
  for (let tries = 0; trees.length < 520 && tries < 20000; tries++) {
    const x = bounds.x0 + rnd() * (bounds.x1 - bounds.x0), y = bounds.y0 + rnd() * (bounds.y1 - bounds.y0);
    const near = locateOn(track, x, y);
    const p = near.p, edge = near.lat > 0 ? p.runL : p.runR;
    if (Math.abs(near.lat) < edge + 6) continue;
    trees.push({ x, y, s: 0.7 + rnd() * 0.7, r: rnd() });
  }
  // Grandstands along the start straight and at the slowest corner.
  const stands = [];
  const slowest = pts.reduce((best, p, i) => (Math.abs(p.k) > Math.abs(pts[best].k) ? i : best), 0);
  for (const [i0, side] of [[N - Math.round(60 / ds), 0], [slowest, -Math.sign(pts[slowest].k) || 1]]) {
    const p = pts[i0];
    const sd = side || ((locateOn(track, p.x + p.nx * 60, p.y + p.ny * 60).d > locateOn(track, p.x - p.nx * 60, p.y - p.ny * 60).d) ? 1 : -1);
    stands.push({ i: i0, side: sd });
  }
  racingLine(track);
  track.trees = trees.filter((t) => !stands.some((s) => Math.hypot(pts[s.i].x - t.x, pts[s.i].y - t.y) < 60));
  track.stands = stands;
  return track;
}

// Where a point is relative to the track (nearest centerline sample, sideways offset…).
export const locate = (track, x, y, hint = -1) => locateOn(track, x, y, hint);

// Distance from the centre to the barrier on the side `lat` is on.
export const barrierAt = (p, lat) => (lat >= 0 ? p.runL : p.runR);

// What's under a point at sideways offset `lat`: 'road' | 'curb' | 'grass' | 'gravel'.
export function surfaceAt(p, lat) {
  const d = Math.abs(lat);
  if (d <= p.w) return 'road';
  if (d <= p.w + CURB_W) return p.curb ? 'curb' : 'grass';
  return (lat >= 0 ? p.gravelL : p.gravelR) ? 'gravel' : 'grass';
}

// Barrier line on one side as points [{x, y, i}], skipping folds on tight insides.
export function barrierLine(track, side) {
  const out = [];
  for (let i = 0; i < track.N; i++) {
    const p = track.pts[i], d = side > 0 ? p.runL : p.runR;
    const q = { x: p.x + p.nx * side * d, y: p.y + p.ny * side * d, i };
    const prev = out[out.length - 1];
    if (prev && (q.x - prev.x) * p.tx + (q.y - prev.y) * p.ty <= 0.05) continue;
    out.push(q);
  }
  return out;
}

// The racing line: the smoothest path within the tarmac (outside–apex–outside),
// found by repeatedly pulling each point toward the middle of its neighbours.
// Then the fastest speed at every point along it: limited by grip in the
// corners (with downforce), by braking before them and by the engine after.
// Used by the AI drivers and the braking-line assist.
export function racingLine(track) {
  const { pts, N, ds } = track;
  const o = new Float32Array(N), lim = (i) => pts[i].w - 1.4;
  const K = 4;
  for (let it = 0; it < 500; it++) {
    for (let i = 0; i < N; i++) {
      const a = pts[(i - K + N) % N], b = pts[(i + K) % N], p = pts[i];
      const ax = a.x + a.nx * o[(i - K + N) % N], ay = a.y + a.ny * o[(i - K + N) % N];
      const bx = b.x + b.nx * o[(i + K) % N], by = b.y + b.ny * o[(i + K) % N];
      const want = ((ax + bx) / 2 - p.x) * p.nx + ((ay + by) / 2 - p.y) * p.ny;
      o[i] = Math.max(-lim(i), Math.min(lim(i), o[i] + (want - o[i]) * 0.6));
    }
  }
  const lx = new Float32Array(N), ly = new Float32Array(N), lk = new Float32Array(N), v = new Float32Array(N);
  for (let i = 0; i < N; i++) { lx[i] = pts[i].x + pts[i].nx * o[i]; ly[i] = pts[i].y + pts[i].ny * o[i]; }
  for (let i = 0; i < N; i++) {
    const a = (i - 3 + N) % N, b = (i + 3) % N;
    const h1 = Math.atan2(ly[i] - ly[a], lx[i] - lx[a]), h2 = Math.atan2(ly[b] - ly[i], lx[b] - lx[i]);
    const d = Math.hypot(lx[b] - lx[a], ly[b] - ly[a]) / 2 || 1;
    lk[i] = Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1)) / d;
  }
  // Grip limit in corners: v² k = mu (g + downforce/m).
  const MU = 1.22, G = 9.81, AERO = 1.3 / 1250;
  for (let i = 0; i < N; i++) {
    const k = Math.abs(lk[i]);
    const den = k - MU * AERO;
    v[i] = den > 1e-5 ? Math.min(85, Math.sqrt((MU * G) / den)) : 85;
  }
  // Braking zones (backwards) and acceleration (forwards), twice round for the loop.
  const seg = (i) => Math.hypot(lx[(i + 1) % N] - lx[i], ly[(i + 1) % N] - ly[i]) || ds;
  for (let pass = 0; pass < 2; pass++) {
    for (let k = 0; k < N; k++) {
      const i = (N - 1 - k + N) % N, j = (i + 1) % N;
      const brake = 10.5 + AERO * v[j] * v[j] * 8; // more downforce, harder braking
      v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * brake * seg(i)));
    }
  }
  const fast = Float32Array.from(v);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      const acc = Math.max(0.5, Math.min(8.5, 230000 / (1250 * Math.max(5, v[i]))) - 0.45 * v[i] * v[i] / 1250);
      v[j] = Math.min(v[j], Math.sqrt(v[i] * v[i] + 2 * acc * seg(i)));
    }
  }
  // 0 = flat out, 1 = lift, 2 = brake (where the braking limit is what holds the speed down).
  const zone = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    zone[i] = v[j] < v[i] - 0.05 ? 2 : fast[i] < 84 && v[i] > fast[i] - 1 && v[j] <= v[i] + 0.02 ? 1 : 0;
  }
  track.line = { o, x: lx, y: ly, k: lk, v, zone };
}
