// Turbo Tumble tracks. Each is a closed loop through control points in a
// 320 x 180 world (16:9, like the TV). Distances are in the same units.
//
// Besides its shape, a track has terrain and obstacles, placed by how far
// round the lap they are (0..1):
//   hills    [at, height, spread]       the road rises and falls
//   gaps     [at, length]               a ramp, then a chasm to jump; fall in and you die
//   pits     [at, sideways, radius]     lava/quicksand on part of the road; drive in and you die
//   bridges  [from, to, width]          narrow, no barriers; drive off the edge and you die
//   sweepers [at, speed]                a spinning arm (one-sided, so you can time it) that knocks karts away
// You respawn just before the obstacle that got you.

export const WORLD_W = 320;
export const WORLD_H = 180;
export const SAMPLES = 800;   // points along the centerline after resampling
export const WALL_GAP = 1.4;  // barrier distance beyond the edge of the tarmac (the curb strip)
export const RAMP_HEIGHT = 1.8;

export const TRACKS = [
  {
    name: 'Canyon Run',
    theme: 'desert',
    width: 13,
    laps: 3,
    grass: '#c9a25a',
    points: [[40, 30], [120, 22], [200, 30], [262, 24], [302, 52], [292, 96], [250, 112], [214, 92], [174, 102], [160, 142], [120, 162], [70, 156], [34, 130], [52, 96], [30, 62]],
    hills: [[0.16, 6, 40], [0.42, -3, 30], [0.62, 7, 45], [0.9, 4, 30]],
    gaps: [[0.24, 18], [0.755, 16]],
    pits: [[0.52, -0.32, 3.0], [0.56, 0.32, 3.0]],
    bridges: [],
    sweepers: [[0.69, 1.5]],
    boxes: [0.1, 0.45, 0.6, 0.86],
    pads: [0.29, 0.75, 0.97],
  },
  {
    name: 'Lava Works',
    theme: 'lava',
    width: 13,
    laps: 3,
    grass: '#5b4a46',
    points: [[40, 26], [150, 20], [232, 36], [296, 30], [304, 88], [274, 120], [296, 154], [200, 162], [150, 132], [100, 162], [30, 154], [20, 114], [58, 102], [30, 64]],
    hills: [[0.08, 3, 30], [0.5, 6, 40], [0.74, -2, 30]],
    gaps: [[0.21, 18]],
    pits: [[0.36, 0.33, 3.0], [0.4, -0.33, 3.0], [0.44, 0.33, 3.0], [0.84, -0.32, 3.0]],
    bridges: [],
    sweepers: [[0.6, 1.4], [0.66, -1.6]],
    boxes: [0.1, 0.3, 0.55, 0.8],
    pads: [0.17, 0.95],
  },
  {
    name: 'Lakeside Bridges',
    theme: 'lake',
    width: 13,
    laps: 3,
    grass: '#3f9b4b',
    points: [[50, 30], [140, 24], [182, 60], [240, 30], [296, 46], [300, 112], [250, 152], [180, 140], [130, 162], [60, 156], [24, 120], [62, 98], [34, 62]],
    hills: [[0.1, 5, 35], [0.3, 8, 40], [0.86, 4, 30]],
    gaps: [[0.375, 16]],
    pits: [],
    bridges: [[0.55, 0.65, 8], [0.74, 0.8, 9]],
    sweepers: [[0.2, 1.3], [0.92, -1.4]],
    boxes: [0.08, 0.36, 0.69, 0.84],
    pads: [0.4, 0.52],
  },
];

const fracIndex = (f) => ((Math.round(f * SAMPLES) % SAMPLES) + SAMPLES) % SAMPLES;
const cyc = (a, b) => { const d = Math.abs(a - b) % SAMPLES; return Math.min(d, SAMPLES - d); };

// Build everything about a track: centerline with height/width/barriers per
// point, obstacles, respawn points and scenery.
export function buildTrack(def) {
  const out = centerline(def.points);
  const N = SAMPLES;
  const length = out.length;
  const pts = out.pts;
  const ds = length / N;
  const baseW = def.width / 2;

  // Hills.
  for (let i = 0; i < N; i++) {
    let h = 0;
    for (const [f, height, spread] of def.hills || []) {
      const d = cyc(i, fracIndex(f)) * ds;
      h += height * Math.exp(-((d / spread) ** 2));
    }
    Object.assign(pts[i], { h, ramp: 0, gap: false, bridge: false, w: baseW });
  }
  // Bridges: narrower, no barriers.
  const bridges = (def.bridges || []).map(([f0, f1, width]) => {
    const i0 = fracIndex(f0), i1 = fracIndex(f1);
    for (let i = i0; i !== (i1 + 1) % N; i = (i + 1) % N) { pts[i].bridge = true; pts[i].w = width / 2; }
    return { i0, i1 };
  });
  // Smooth the width so the road narrows gradually onto bridges.
  const ws = pts.map((p) => p.w);
  for (let i = 0; i < N; i++) {
    let s = 0, c = 0;
    for (let k = -6; k <= 6; k++) { s += ws[(i + k + N) % N]; c++; }
    if (!pts[i].bridge) pts[i].w = Math.min(baseW, s / c);
  }
  // Gaps: a ramp up to the lip, then a chasm.
  const rampN = Math.round(8 / ds);
  const gaps = (def.gaps || []).map(([f, len]) => {
    const lip = fracIndex(f);
    const gapN = Math.round(len / ds);
    for (let k = 0; k <= rampN; k++) { const i = (lip - k + N) % N; pts[i].ramp = Math.max(pts[i].ramp, RAMP_HEIGHT * (1 - k / rampN)); }
    for (let k = 1; k <= gapN; k++) pts[(lip + k) % N].gap = true;
    return { lip, end: (lip + gapN) % N, len };
  });
  // Slope along the road (for speed) and barrier distance (none over gaps and bridges).
  let maxWall = 0;
  for (let i = 0; i < N; i++) {
    const p = pts[i];
    p.slope = (pts[(i + 1) % N].h - pts[(i - 1 + N) % N].h) / (2 * ds);
    p.wall = p.gap || p.bridge ? null : p.w + WALL_GAP;
    if (p.wall) maxWall = Math.max(maxWall, p.wall);
  }
  const pits = (def.pits || []).map(([f, lat, r]) => {
    const i = fracIndex(f), c = pts[i];
    return { i, x: c.x + c.nx * lat * def.width, y: c.y + c.ny * lat * def.width, r };
  });
  const sweepers = (def.sweepers || []).map(([f, speed], k) => {
    const i = fracIndex(f), c = pts[i];
    return { i, x: c.x, y: c.y, len: c.w + 0.6, speed, phase: k * 1.3 };
  });
  // Respawn points: the start, and a little before each deadly obstacle.
  const back = (i, dist) => (i - Math.round(dist / ds) + N) % N;
  const respawns = [...new Set([
    0,
    ...gaps.map((gp) => back(gp.lip, 24)),
    ...pits.map((pt) => back(pt.i, 18)),
    ...bridges.map((b) => back(b.i0, 12)),
  ])].sort((a, b) => a - b);

  const at = (f) => pts[fracIndex(f)];
  // Keep scenery out of lakes (around bridges) and canyons (around gaps).
  const wet = pts.filter((p, i) => p.bridge && i % 3 === 0).map((p) => ({ x: p.x, y: p.y, r: 30 }));
  const dry = pts.filter((p, i) => p.gap && i % 2 === 0).map((p) => ({ x: p.x, y: p.y, r: 16 }));
  const scenery = makeScenery(def, pts, maxWall, [...pits, ...sweepers, ...wet, ...dry]);
  const s0 = pts[0];
  const obstacles = [
    ...scenery.map((q) => ({ x: q.x, y: q.y, r: q.r * 0.8 })),
    ...[-1, 1].map((side) => ({ x: s0.x + s0.nx * side * (s0.wall + 0.6), y: s0.y + s0.ny * side * (s0.wall + 0.6), r: 0.6 })),
    ...sweepers.map((s) => ({ x: s.x, y: s.y, r: 0.7 })),
  ];
  return {
    name: def.name,
    theme: def.theme,
    width: def.width,
    wall: baseW + WALL_GAP,
    maxWall,
    laps: def.laps || 3,
    grass: def.grass,
    pts,
    length,
    ds,
    scenery,
    obstacles,
    gaps, pits, bridges, sweepers, respawns,
    boxes: def.boxes.flatMap((f) => {
      const c = at(f);
      return [-0.3, 0, 0.3].map((o) => ({ x: c.x + c.nx * o * def.width, y: c.y + c.ny * o * def.width, active: true, respawn: 0, i: fracIndex(f) }));
    }),
    pads: def.pads.map((f) => { const c = at(f); return { x: c.x, y: c.y, a: Math.atan2(c.ty, c.tx), i: fracIndex(f) }; }),
  };
}

// Closed Catmull-Rom spline through the points, resampled to N (default SAMPLES) evenly spaced points.
export function centerline(points, N = SAMPLES) {
  const n = points.length;
  const dense = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n], p1 = points[i], p2 = points[(i + 1) % n], p3 = points[(i + 2) % n];
    const steps = Math.max(40, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]))); // about a point per unit
    for (let k = 0; k < steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      dense.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  const cum = [0];
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1], b = dense[i % dense.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = cum[dense.length];
  const pts = [];
  let j = 0;
  for (let i = 0; i < N; i++) {
    const d = (i / N) * length;
    while (cum[j + 1] < d) j++;
    const a = dense[j], b = dense[(j + 1) % dense.length];
    const u = (d - cum[j]) / (cum[j + 1] - cum[j] || 1);
    pts.push({ x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u });
  }
  for (let i = 0; i < N; i++) {
    const a = pts[(i - 1 + N) % N], b = pts[(i + 1) % N];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    pts[i].tx = (b.x - a.x) / l; pts[i].ty = (b.y - a.y) / l;
    pts[i].nx = -pts[i].ty; pts[i].ny = pts[i].tx;
  }
  return { pts, length };
}

// Trees / rocks / cacti off the tarmac, seeded per track so they never move.
function makeScenery(def, pts, wall, avoid) {
  let seed = def.name.length * 9301;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const list = [];
  for (let tries = 0; list.length < 120 && tries < 6000; tries++) {
    const x = 3 + rnd() * (WORLD_W - 6), y = 3 + rnd() * (WORLD_H - 6);
    const r = 1.2 + rnd() * 2.2;
    const clear = pts.every((p) => Math.hypot(p.x - x, p.y - y) > wall + r + 2) && avoid.every((a) => Math.hypot(a.x - x, a.y - y) > (a.r > 5 ? a.r : 10));
    if (clear) list.push({ x, y, r, k: rnd() });
  }
  return list;
}

// Index of the centerline point nearest to (x, y), and the distance to it.
export function nearest(track, x, y) {
  let best = 0, bd = Infinity;
  const pts = track.pts;
  for (let i = 0; i < pts.length; i++) {
    const d = (pts[i].x - x) ** 2 + (pts[i].y - y) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return { i: best, d: Math.sqrt(bd) };
}

// Where a point is relative to the track, searching near a previous index
// (falls back to the whole track if the hint is far off). Returns the nearest
// centerline index, the signed sideways offset (+ = left of travel) and the
// centerline tangent/normal there.
export function locate(track, x, y, hint = -1) {
  const pts = track.pts, N = pts.length;
  let best = -1, bd = Infinity;
  if (hint >= 0) {
    for (let k = -40; k <= 40; k++) {
      const i = (hint + k + N) % N;
      const d = (pts[i].x - x) ** 2 + (pts[i].y - y) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
  }
  if (best < 0 || Math.sqrt(bd) > track.maxWall + 6) best = nearest(track, x, y).i;
  const p = pts[best];
  const lat = (x - p.x) * p.nx + (y - p.y) * p.ny;
  return { i: best, lat, tx: p.tx, ty: p.ty, nx: p.nx, ny: p.ny, d: Math.abs(lat), p };
}

// Height of the road surface under a point (ramps included).
export const roadHeight = (track, i) => track.pts[i].h + track.pts[i].ramp;

// Barrier lines on one side (+1 left, -1 right) as separate runs (barriers stop
// at gaps and bridges), without the little loops that form on the inside of
// tight bends. Each run is [{x, y, i}].
export function barrierRuns(track, side) {
  const N = track.pts.length;
  let start = 0;
  while (start < N && track.pts[start].wall != null) start++;
  if (start === N) start = 0; // barriers all the way round
  const runs = [];
  let run = null;
  for (let k = 0; k <= N; k++) {
    const i = (start + k) % N, p = track.pts[i];
    if (p.wall == null) { if (run && run.length > 1) runs.push(run); run = null; continue; }
    run ||= [];
    const q = { x: p.x + p.nx * side * p.wall, y: p.y + p.ny * side * p.wall, i };
    const prev = run[run.length - 1];
    if (prev && (q.x - prev.x) * p.tx + (q.y - prev.y) * p.ty <= 0) continue;
    run.push(q);
  }
  if (run && run.length > 1) runs.push(run);
  return runs;
}

// Kept for older callers: one barrier line (fold-free) at a fixed offset.
export function edgeLine(track, off) {
  const out = [];
  for (let i = 0; i < track.pts.length; i++) {
    const p = track.pts[i];
    const q = { x: p.x + p.nx * off, y: p.y + p.ny * off, i };
    const prev = out[out.length - 1];
    if (prev && (q.x - prev.x) * p.tx + (q.y - prev.y) * p.ty <= 0) continue;
    out.push(q);
  }
  return out;
}

// Spinning arms: where each one's arm points at time t.
export const sweeperAngle = (s, t) => s.phase + s.speed * t;
