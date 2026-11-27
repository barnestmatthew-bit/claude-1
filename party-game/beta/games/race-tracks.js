// Turbo Tumble tracks. Each is a closed loop through control points in a
// 160 x 90 world (16:9, like the TV). Distances are in the same units.

export const WORLD_W = 160;
export const WORLD_H = 90;
export const SAMPLES = 400; // points along the centerline after resampling
export const WALL_GAP = 1.4;  // barrier distance beyond the edge of the tarmac (the curb strip)

export const TRACKS = [
  {
    name: 'Bean Loop',
    width: 13,
    grass: '#3f9b4b',
    points: [[30, 16], [80, 12], [130, 16], [148, 42], [134, 70], [104, 76], [80, 58], [56, 76], [26, 70], [12, 42]],
    boxes: [0.2, 0.52, 0.8],
    pads: [0.08, 0.62],
  },
  {
    name: 'Pine Twister',
    width: 12,
    grass: '#2f8a5e',
    points: [[24, 14], [60, 13], [80, 34], [102, 16], [134, 14], [150, 30], [136, 46], [150, 64], [132, 79], [104, 79], [76, 60], [46, 78], [16, 70], [12, 40]],
    boxes: [0.15, 0.45, 0.76],
    pads: [0.32, 0.88],
  },
  {
    name: 'Desert Dash',
    width: 13,
    grass: '#c9a25a',
    points: [[22, 16], [70, 12], [98, 28], [140, 14], [150, 48], [126, 76], [86, 66], [48, 80], [16, 70], [26, 44]],
    boxes: [0.18, 0.5, 0.82],
    pads: [0.04, 0.42],
  },
];

// Closed Catmull-Rom spline through the points, resampled to evenly spaced points.
export function buildTrack(def) {
  const pts = def.points;
  const n = pts.length;
  const dense = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let k = 0; k < 40; k++) {
      const t = k / 40, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      dense.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  // Arc-length resample.
  const cum = [0];
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1], b = dense[i % dense.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = cum[dense.length];
  const out = [];
  let j = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const d = (i / SAMPLES) * length;
    while (cum[j + 1] < d) j++;
    const a = dense[j], b = dense[(j + 1) % dense.length];
    const u = (d - cum[j]) / (cum[j + 1] - cum[j] || 1);
    out.push({ x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u });
  }
  for (let i = 0; i < SAMPLES; i++) {
    const a = out[(i - 1 + SAMPLES) % SAMPLES], b = out[(i + 1) % SAMPLES];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    out[i].tx = (b.x - a.x) / l; out[i].ty = (b.y - a.y) / l;
    out[i].nx = -out[i].ty; out[i].ny = out[i].tx;
  }
  const at = (f) => out[Math.round(f * SAMPLES) % SAMPLES];
  const wall = def.width / 2 + WALL_GAP;
  const scenery = makeScenery(def, out, wall);
  const s0 = out[0];
  // Solid things beside the course: scenery and the posts of the start gantry.
  const obstacles = [
    ...scenery.map((q) => ({ x: q.x, y: q.y, r: q.r * 0.8 })),
    ...[-1, 1].map((side) => ({ x: s0.x + s0.nx * side * (wall + 0.6), y: s0.y + s0.ny * side * (wall + 0.6), r: 0.6 })),
  ];
  return {
    name: def.name,
    width: def.width,
    wall,
    grass: def.grass,
    pts: out,
    length,
    scenery,
    obstacles,
    boxes: def.boxes.flatMap((f) => {
      const c = at(f);
      return [-0.3, 0, 0.3].map((o) => ({ x: c.x + c.nx * o * def.width, y: c.y + c.ny * o * def.width, active: true, respawn: 0 }));
    }),
    pads: def.pads.map((f) => { const c = at(f); return { x: c.x, y: c.y, a: Math.atan2(c.ty, c.tx) }; }),
  };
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

// Bushes / trees / rocks off the tarmac, seeded per track so they never move.
function makeScenery(def, pts, wall) {
  let seed = def.name.length * 9301;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const list = [];
  for (let tries = 0; list.length < 46 && tries < 3000; tries++) {
    const x = 2 + rnd() * (WORLD_W - 4), y = 2 + rnd() * (WORLD_H - 4);
    const r = 1.2 + rnd() * 1.8;
    const clear = pts.every((p) => Math.hypot(p.x - x, p.y - y) > wall + r + 1.2);
    if (clear) list.push({ x, y, r, k: rnd() });
  }
  return list;
}

// Where a point is relative to the track, searching near a previous index
// (falls back to the whole track if the hint is far off). Returns the nearest
// centerline index, the signed sideways offset (+ = left of travel) and the
// centerline tangent/normal there.
export function locate(track, x, y, hint = -1) {
  const pts = track.pts, N = pts.length;
  let best = -1, bd = Infinity;
  if (hint >= 0) {
    for (let k = -30; k <= 30; k++) {
      const i = (hint + k + N) % N;
      const d = (pts[i].x - x) ** 2 + (pts[i].y - y) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
  }
  if (best < 0 || Math.sqrt(bd) > track.wall + 4) {
    const n = nearest(track, x, y);
    best = n.i;
  }
  // Refine against the two neighbouring segments for a smooth sideways offset.
  const p = pts[best];
  const lat = (x - p.x) * p.nx + (y - p.y) * p.ny;
  return { i: best, lat, tx: p.tx, ty: p.ty, nx: p.nx, ny: p.ny, d: Math.abs(lat) };
}

// An edge line at a sideways offset from the centerline, without the little
// loops that form on the inside of tight bends. Returns [{x, y, i}] (i = centerline index).
export function edgeLine(track, off) {
  const out = [];
  for (let i = 0; i < track.pts.length; i++) {
    const p = track.pts[i];
    const q = { x: p.x + p.nx * off, y: p.y + p.ny * off, i };
    const prev = out[out.length - 1];
    // On a tight inside bend the offset point moves backwards; skip it.
    if (prev && (q.x - prev.x) * p.tx + (q.y - prev.y) * p.ty <= 0) continue;
    out.push(q);
  }
  return out;
}
