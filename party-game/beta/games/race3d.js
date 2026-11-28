// Turbo Tumble 3D: the same race as race.js, seen from behind each kart,
// with the TV split into one view per player.
import * as R from './race-rules.js';
import { WORLD_W, WORLD_H, SAMPLES, WALL_GAP, barrierRuns, sweeperAngle, roadHeight } from './race-tracks.js';

const WALL_EDGE = WALL_GAP; // gravel strip out to the barrier
import { createRaceGame, scenery, meta as raceMeta } from './race.js';
import { ordinal, shade } from '../fx.js';

export const meta = {
  ...raceMeta,
  id: 'race3d',
  name: 'Turbo Tumble 3D',
  emoji: '🎥',
  tagline: 'Split-screen driver view, best with 2–4',
  howto: 'Everyone gets their own part of the TV (or tap <b>👁 My view</b> on your phone) · drag the wheel or tilt to steer, hold <b>BRAKE</b> · grab <b>✦ crystals</b> and press <b>ITEM</b>',
};

export const create = (api) => createRaceGame(api, meta, driverView);

// One screen cell per racer: 1 = full, 2 = top/bottom, 3–4 = quarters, 5–6 = 3×2, 7–8 = 4×2.
export function layout(n, W, H) {
  const [cols, rows] = n <= 1 ? [1, 1] : n === 2 ? [1, 2] : n <= 4 ? [2, 2] : n <= 6 ? [3, 2] : [4, 2];
  const cells = [];
  for (let i = 0; i < cols * rows; i++) {
    const c = i % cols, r = Math.floor(i / cols);
    const x = Math.round((c * W) / cols), y = Math.round((r * H) / rows);
    cells.push({ x, y, w: Math.round(((c + 1) * W) / cols) - x, h: Math.round(((r + 1) * H) / rows) - y });
  }
  return cells;
}

const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

// opts.viewer: render only this player's view (used for the "my view" option on a phone).
// opts.before: element to put the 3D canvas behind (defaults to the TV's 2D canvas).
export function driverView(g, api, opts = {}) {
  let T = null;        // three.js, loaded on demand so the other games stay light
  let failed = '';
  let r = null;        // renderer + scene state
  let lastT = 0;
  let disposed = false;
  const parts = [];    // particles {x, y, h, vx, vy, vh, life, max, color}

  // Height of the ground (or road) under a point; 0 until the course is built.
  const gy = (x, y) => (r && r.ground ? r.ground(x, y) + 0.2 : 0);
  // Height of a kart's road surface (uses its place on the track when known).
  const kartBase = (p) => {
    const tr = g.track, i = p.idx;
    if (i == null || !tr.pts[i]) return gy(p.x, p.y);
    return p.air ? tr.pts[i].h + p.z : roadHeight(tr, i);
  };
  const fx = {
    burst(x, y, color, n, speed, life = 0.6) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random()) * 0.5;
        parts.push({ x, y, h: gy(x, y) + 0.8, floor: gy(x, y), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vh: 2 + Math.random() * 5, life, max: life, color });
      }
    },
    puff(x, y, vx, vy, color, life = 0.4) {
      parts.push({ x, y, h: gy(x, y) + 0.4, floor: gy(x, y), vx, vy, vh: 1.5, life, max: life, color });
    },
  };

  import('../vendor/three.module.min.js')
    .then((m) => { T = m; if (disposed) return; try { init(); } catch (e) { failed = '3D graphics are not supported on this device.'; console.error(e); } })
    .catch(() => { failed = "Couldn't load the 3D engine. Check the internet connection."; });

  // ---------- scene setup ----------
  function init() {
    const canvas = document.createElement('canvas');
    canvas.className = 'gl-view';
    const before = opts.before || document.getElementById('game');
    before.parentNode.insertBefore(canvas, before);
    const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    const maxRatio = Math.min(window.devicePixelRatio || 1, opts.lite ? 1.25 : 1.5);
    renderer.setPixelRatio(maxRatio);
    renderer.setScissorTest(true);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    // Sun shadows (skipped on phones). The shadow map is drawn once per frame,
    // not once per split-screen view.
    renderer.shadowMap.enabled = !opts.lite;
    // Quality: 2 = shadows; 1 = no shadows (phones and tablets start here);
    // 0 = no shadows and lower resolution. Drops automatically if frames run slow.
    const mobile = !!opts.lite || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    const scene = new T.Scene();
    scene.add(new T.HemisphereLight(0xeef6ff, 0x5a6a48, 1.7));
    const sun = new T.DirectionalLight(0xfff4e0, 2.6);
    sun.position.set(WORLD_W / 2 - 90, 180, WORLD_H / 2 - 70);
    sun.target.position.set(WORLD_W / 2, 0, WORLD_H / 2);
    sun.castShadow = !mobile;
    Object.assign(sun.shadow.camera, { left: -190, right: 190, top: 120, bottom: -120, near: 10, far: 500 });
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.05;
    scene.add(sun, sun.target);

    const maxParts = 500;
    const pgeo = new T.BufferGeometry();
    pgeo.setAttribute('position', new T.BufferAttribute(new Float32Array(maxParts * 3), 3));
    pgeo.setAttribute('color', new T.BufferAttribute(new Float32Array(maxParts * 3), 3));
    // Soft round dots for dust, smoke and sparks.
    const dot = document.createElement('canvas');
    dot.width = dot.height = 64;
    const dg = dot.getContext('2d');
    const grad = dg.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.5, 'rgba(255,255,255,0.7)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    dg.fillStyle = grad; dg.fillRect(0, 0, 64, 64);
    const points = new T.Points(pgeo, new T.PointsMaterial({ size: 0.55, map: new T.CanvasTexture(dot), vertexColors: true, transparent: true, depthWrite: false, opacity: 0.85 }));
    points.frustumCulled = false;
    scene.add(points);

    r = {
      canvas, renderer, scene, points, maxParts,
      track: null, trackName: '', boxes: [],
      karts: new Map(), cams: new Map(),
      hazards: [], bombs: [], missiles: [], blasts: [],
      overview: new T.PerspectiveCamera(50, 16 / 9, 1, 900),
      size: '',
      ratio: maxRatio, maxRatio, frameTimes: [], hud: new Map(),
      sun, tier: mobile ? 1 : 2,
      noise: noiseTexture(),
    };
  }

  const mat = (color, extra = {}) => new T.MeshLambertMaterial({ color, ...extra });

  function setTier(t) {
    r.tier = t;
    r.sun.castShadow = t >= 2 && !opts.lite;
    for (const k of r.karts.values()) k.blob.visible = t < 2;
    if (t === 0) { r.maxRatio = Math.min(r.maxRatio, 0.85); r.ratio = Math.min(r.ratio, r.maxRatio); r.renderer.setPixelRatio(r.ratio); r.size = ''; }
  }

  // A soft grey speckle texture: multiplied over the road, curbs and barriers for some grit.
  function noiseTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    const img = x.createImageData(128, 128);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 215 + Math.random() * 40;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    const tex = new T.CanvasTexture(c);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  // Mown-grass texture: stripes with a little noise.
  function grassTexture(color) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d');
    for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? shade(color, 0.07) : color; x.fillRect(i * 32, 0, 32, 256); }
    for (let i = 0; i < 2500; i++) {
      x.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${0.03 + Math.random() * 0.05})`;
      x.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    const tex = new T.CanvasTexture(c);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.colorSpace = T.SRGBColorSpace;
    tex.repeat.set(WORLD_W / 32, WORLD_H / 32);
    return tex;
  }

  // Big sky dome with a vertical gradient, plus a few soft clouds.
  function addSky(group, top, horizon) {
    const c = document.createElement('canvas');
    c.width = 4; c.height = 256;
    const x = c.getContext('2d');
    const grad = x.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, top); grad.addColorStop(0.42, horizon); grad.addColorStop(1, horizon);
    x.fillStyle = grad; x.fillRect(0, 0, 4, 256);
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    const dome = new T.Mesh(new T.SphereGeometry(450, 32, 16), new T.MeshBasicMaterial({ map: tex, side: T.BackSide, fog: false, depthWrite: false }));
    dome.position.set(WORLD_W / 2, -20, WORLD_H / 2);
    dome.renderOrder = -1;
    group.add(dome);
    const cloudMat = new T.MeshLambertMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.35, fog: false, flatShading: true });
    const puff = new T.IcosahedronGeometry(1, 1);
    let seed = 11;
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    const clouds = new T.Group();
    for (let i = 0; i < 14; i++) {
      const cloud = new T.Group();
      for (let k = 0; k < 4; k++) {
        const m = new T.Mesh(puff, cloudMat);
        m.position.set(k * 7 - 10 + rnd() * 4, rnd() * 3, rnd() * 6);
        m.scale.set(8 + rnd() * 6, 4 + rnd() * 3, 6 + rnd() * 4);
        cloud.add(m);
      }
      const a = (i / 14) * Math.PI * 2 + rnd();
      cloud.position.set(WORLD_W / 2 + Math.cos(a) * (220 + rnd() * 120), 70 + rnd() * 50, WORLD_H / 2 + Math.sin(a) * (220 + rnd() * 120));
      clouds.add(cloud);
    }
    group.add(clouds);
    mergeUnder(clouds, cloudMat); // all the clouds in one draw
  }

  // Collects triangles with per-vertex colours into one mesh (road, curbs, lines…).
  function builder() {
    const pos = [], col = [], c = new T.Color();
    return {
      tri(a, b, d, color) { c.set(color); for (const p of [a, b, d]) { pos.push(p[0], p[1], p[2]); col.push(c.r, c.g, c.b); } },
      quad(a, b, d, e, color) { this.tri(a, b, d, color); this.tri(a, d, e, color); },
      mesh() {
        if (!pos.length) return new T.Group();
        const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
        geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
        const uv = [];
        for (let i = 0; i < pos.length; i += 3) uv.push((pos[i] + pos[i + 1] * 0.7) / 5, (pos[i + 2] + pos[i + 1] * 0.7) / 5);
        geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
        geo.computeVertexNormals();
        const m = new T.Mesh(geo, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, map: r.noise }));
        m.receiveShadow = true;
        return m;
      },
    };
  }

  // ---------- terrain ----------
  // A height grid over the world: it hugs the road near the track, rolls into
  // gentle hills away from it, drops into a canyon at jumps and into a lake
  // under bridges. ground(x, y) reads it back for placing things.
  const GRID = 3, GX0 = -60, GY0 = -60, GW = WORLD_W + 120, GH = WORLD_H + 120;
  function makeTerrain(tr) {
    const nx = Math.round(GW / GRID) + 1, ny = Math.round(GH / GRID) + 1;
    const h = new Float32Array(nx * ny), kind = new Uint8Array(nx * ny); // 0 grass, 1 roadside, 2 canyon, 3 lakebed
    const lake = tr.bridges.length ? Math.min(...tr.pts.filter((p) => p.bridge).map((p) => p.h)) - 3.2 : -99;
    const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = GX0 + i * GRID, y = GY0 + j * GRID;
      let best = 0, bd = Infinity;
      for (let k = 0; k < tr.pts.length; k += 2) { const p = tr.pts[k]; const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd) { bd = d; best = k; } }
      const d = Math.sqrt(bd), p = tr.pts[best];
      const hills = 2.2 * Math.sin(x * 0.031) * Math.cos(y * 0.043) + 1.6 * Math.sin(x * 0.012 + y * 0.019) + 1.2;
      const edge = (p.wall ?? p.w) + 1.5;
      const blend = smooth(edge, edge + 16, d);
      let v = (p.h - 0.2) * (1 - blend) + Math.max(p.h - 0.2, hills) * blend;
      let kd = blend < 0.5 ? 1 : 0;
      if (p.gap) { v = Math.min(v, p.h - 11 + smooth(p.w + 2, p.w + 9, d) * 9); kd = d < p.w + 6 ? 2 : kd; }
      if (p.bridge || (tr.bridges.length && lake > -99 && d < 30 && tr.pts.some((q, qi) => q.bridge && qi % 4 === 0 && Math.hypot(q.x - x, q.y - y) < 26))) {
        const lakeD = Math.min(...tr.pts.filter((q, qi) => q.bridge && qi % 3 === 0).map((q) => Math.hypot(q.x - x, q.y - y)));
        const t = smooth(18, 28, lakeD);
        v = (lake - 2.5) * (1 - t) + v * t;
        if (t < 0.5) kd = 3;
      }
      h[j * nx + i] = v;
      kind[j * nx + i] = kd;
    }
    const ground = (x, y) => {
      const fx = Math.max(0, Math.min(nx - 1.001, (x - GX0) / GRID)), fy = Math.max(0, Math.min(ny - 1.001, (y - GY0) / GRID));
      const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, w2 = fy - j;
      const a = h[j * nx + i], b = h[j * nx + i + 1], c = h[(j + 1) * nx + i], e = h[(j + 1) * nx + i + 1];
      return a * (1 - u) * (1 - w2) + b * u * (1 - w2) + c * (1 - u) * w2 + e * u * w2;
    };
    return { nx, ny, h, kind, ground, lake };
  }

  function terrainMesh(tr, ter) {
    const { nx, ny, h, kind } = ter;
    const pos = new Float32Array(nx * ny * 3), col = new Float32Array(nx * ny * 3), uv = new Float32Array(nx * ny * 2);
    const theme = tr.theme;
    const grass = new T.Color(tr.grass), road = new T.Color(theme === 'lava' ? '#3a302c' : theme === 'desert' ? '#b38d4f' : '#5f7d3a');
    const rock = new T.Color(theme === 'lava' ? '#2a1a14' : theme === 'desert' ? '#8a5a32' : '#6b6255'), bed = new T.Color('#c9b48a');
    const c = new T.Color();
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      pos[k * 3] = GX0 + i * GRID; pos[k * 3 + 1] = h[k]; pos[k * 3 + 2] = GY0 + j * GRID;
      uv[k * 2] = (GX0 + i * GRID) / 32; uv[k * 2 + 1] = (GY0 + j * GRID) / 32;
      const kd = kind[k];
      c.copy(kd === 2 ? rock : kd === 3 ? bed : kd === 1 ? road.clone().lerp(grass, 0.5) : grass);
      // Darker low down, lighter on hilltops.
      c.multiplyScalar(Math.max(0.6, Math.min(1.25, 1 + h[k] * 0.03)));
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
    // Normals from the whole grid (so tiles join smoothly), then cut into tiles:
    // each split-screen view only draws the tiles its camera can see.
    const all = new T.BufferGeometry();
    all.setAttribute('position', new T.BufferAttribute(pos, 3));
    const fullIdx = [];
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      fullIdx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
    }
    all.setIndex(fullIdx);
    all.computeVertexNormals();
    const nor = all.attributes.normal.array;
    const tex = grassTexture('#ffffff');
    tex.repeat.set(1, 1);
    const material = new T.MeshLambertMaterial({ vertexColors: true, map: tex });
    const tiles = new T.Group(), TILE = 24;
    for (let tj = 0; tj < ny - 1; tj += TILE) for (let ti = 0; ti < nx - 1; ti += TILE) {
      const w = Math.min(TILE, nx - 1 - ti) + 1, h2 = Math.min(TILE, ny - 1 - tj) + 1;
      const P = new Float32Array(w * h2 * 3), Nn = new Float32Array(w * h2 * 3), C = new Float32Array(w * h2 * 3), U = new Float32Array(w * h2 * 2);
      for (let j = 0; j < h2; j++) for (let i = 0; i < w; i++) {
        const src = (tj + j) * nx + (ti + i), dst = j * w + i;
        for (let k = 0; k < 3; k++) { P[dst * 3 + k] = pos[src * 3 + k]; Nn[dst * 3 + k] = nor[src * 3 + k]; C[dst * 3 + k] = col[src * 3 + k]; }
        U[dst * 2] = uv[src * 2]; U[dst * 2 + 1] = uv[src * 2 + 1];
      }
      const idx = [];
      for (let j = 0; j < h2 - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i; idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(P, 3));
      geo.setAttribute('normal', new T.BufferAttribute(Nn, 3));
      geo.setAttribute('color', new T.BufferAttribute(C, 3));
      geo.setAttribute('uv', new T.BufferAttribute(U, 2));
      geo.setIndex(idx);
      geo.computeBoundingSphere();
      const m = new T.Mesh(geo, material);
      m.receiveShadow = true;
      tiles.add(m);
    }
    all.dispose();
    return tiles;
  }

  function buildTrack() {
    if (r.track) {
      r.scene.remove(r.track);
      r.track.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
    }
    const tr = g.track, N = tr.pts.length, w = tr.width / 2;
    const theme = tr.theme, desert = theme === 'desert', lava = theme === 'lava';
    const horizon = desert ? '#ffe2b8' : lava ? '#d9b8a8' : '#cfeaff', zenith = desert ? '#f0a860' : lava ? '#6b3a3a' : '#4a9be8';
    r.scene.background = new T.Color(horizon);
    r.scene.fog = new T.Fog(horizon, 110, 320); // chase cameras don't draw past the haze
    const group = new T.Group();
    addSky(group, zenith, horizon);

    // Terrain, plus a far ground plane (lost in the haze).
    const ter = makeTerrain(tr);
    r.ground = ter.ground;
    group.add(terrainMesh(tr, ter));
    // A ring (not a disc), so it never covers the lakes and canyons inside the course.
    const outer = new T.Mesh(new T.RingGeometry(240, 1600, 64), mat(shade(tr.grass, -0.3)));
    outer.rotation.x = -Math.PI / 2; outer.position.set(WORLD_W / 2, -1, WORLD_H / 2);
    group.add(outer);
    // Water in the lake under the bridges; lava at the bottom of Lava Works' canyon.
    if (tr.bridges.length) {
      const water = new T.Mesh(new T.PlaneGeometry(WORLD_W + 120, WORLD_H + 120), new T.MeshLambertMaterial({ color: 0x3a8fd6, transparent: true, opacity: 0.82, emissive: 0x0a2a55, emissiveIntensity: 0.4 }));
      water.rotation.x = -Math.PI / 2; water.position.set(WORLD_W / 2, ter.lake, WORLD_H / 2);
      group.add(water);
      r.water = water;
    } else r.water = null;
    r.molten = null;
    if (lava && tr.gaps.length) {
      const molten = new T.Mesh(new T.PlaneGeometry(WORLD_W + 120, WORLD_H + 120), new T.MeshBasicMaterial({ color: 0xff5a14, toneMapped: false }));
      r.molten = molten;
      molten.rotation.x = -Math.PI / 2;
      molten.position.set(WORLD_W / 2, Math.min(...tr.gaps.map((gp) => tr.pts[gp.lip].h)) - 8, WORLD_H / 2);
      group.add(molten);
    }

    // Road, curbs, centre line, ramps and bridge decks, all following the road height.
    // Built in sections along the lap, so each view only draws the sections it can see.
    const SECTION = 80;
    const sections = [];
    const sec = (i) => (sections[Math.floor((((i % N) + N) % N) / SECTION)] ||= builder());
    let b = null;
    const barrierA = desert ? '#f2f2f2' : '#ffffff', barrierB = desert ? '#2b6cb0' : lava ? '#ff8f3f' : '#e63946';
    const Y = (i) => roadHeight(tr, ((i % N) + N) % N);
    const at = (i, off, h) => { const p = tr.pts[((i % N) + N) % N]; return [p.x + p.nx * off, Y(i) + h, p.y + p.ny * off]; };
    const P = (i) => tr.pts[((i % N) + N) % N];
    for (let i = 0; i < N; i++) {
      const j = i + 1, p = P(i), q = P(j);
      b = sec(i);
      if (p.gap || q.gap) continue; // the chasm
      const wi = p.w, wj = q.w;
      const atw = (k, side, extra, h) => at(k, side * ((k === i ? wi : wj) + extra), h);
      if (p.bridge || q.bridge) {
        const plank = Math.floor(i / 2) % 2 ? '#a0703a' : '#8a5e30';
        b.quad(atw(i, -1, 0, 0.03), atw(j, -1, 0, 0.03), atw(j, 1, 0, 0.03), atw(i, 1, 0, 0.03), plank);
        for (const sd of [-1, 1]) b.quad(atw(i, sd, 0, 0.03), atw(j, sd, 0, 0.03), atw(j, sd, 0, -0.8), atw(i, sd, 0, -0.8), '#6b4a2b');
        continue;
      }
      b.quad(atw(i, -1, 0, 0.03), atw(j, -1, 0, 0.03), atw(j, 1, 0, 0.03), atw(i, 1, 0, 0.03), '#4a4d57');
      const curb = Math.floor(i / 3) % 2 ? '#e63946' : '#ffffff';
      b.quad(atw(i, 1, 0, 0.06), atw(j, 1, 0, 0.06), atw(j, 1, 1.1, 0.06), atw(i, 1, 1.1, 0.06), curb);
      b.quad(atw(i, -1, 1.1, 0.06), atw(j, -1, 1.1, 0.06), atw(j, -1, 0, 0.06), atw(i, -1, 0, 0.06), curb);
      if (Math.floor(i / 4) % 2 === 0) b.quad(at(i, -0.18, 0.05), at(j, -0.18, 0.05), at(j, 0.18, 0.05), at(i, 0.18, 0.05), '#b5b7bf');
      if (p.wall) {
        b.quad(atw(i, -1, 1.1, 0.04), atw(j, -1, 1.1, 0.04), atw(j, -1, WALL_EDGE, 0.04), atw(i, -1, WALL_EDGE, 0.04), '#8f8676');
        b.quad(atw(i, 1, 1.1, 0.04), atw(j, 1, 1.1, 0.04), atw(j, 1, WALL_EDGE, 0.04), atw(i, 1, WALL_EDGE, 0.04), '#8f8676');
      }
      // Ramp sides: the raised part of a jump ramp, striped.
      if (p.ramp > 0 || q.ramp > 0) {
        const stripe = Math.floor(i / 2) % 2 ? '#ffd23f' : '#111111';
        for (const sd of [-1, 1]) b.quad(atw(i, sd, 1.1, 0.06), atw(j, sd, 1.1, 0.06), [at(j, sd * (wj + 1.1), 0)[0], p.h - 0.2, at(j, sd * (wj + 1.1), 0)[2]], [at(i, sd * (wi + 1.1), 0)[0], p.h - 0.2, at(i, sd * (wi + 1.1), 0)[2]], stripe);
      }
    }
    // The far lip of each jump: a striped landing edge, and the canyon walls' edge.
    for (const gp of tr.gaps) {
      const e = (gp.end + 1) % N, pe = P(e);
      b = sec(e);
      b.quad(at(e, -pe.w, 0.04), at(e + 2, -pe.w, 0.04), at(e + 2, pe.w, 0.04), at(e, pe.w, 0.04), '#ffd23f');
    }
    // Solid barriers (inner face, top, outer face) along both edges, broken at gaps and bridges.
    for (const sd of [-1, 1]) {
      const H2 = 1.25, T2 = 0.45;
      for (const run of barrierRuns(tr, sd)) {
        for (let k = 0; k + 1 < run.length; k++) {
          const a2 = run[k], c = run[k + 1];
          b = sec(a2.i);
          const pa = tr.pts[a2.i], pc = tr.pts[c.i], ya = Y(a2.i), yc = Y(c.i);
          const A = (off, hh) => [a2.x + pa.nx * off, ya + hh, a2.y + pa.ny * off];
          const C = (off, hh) => [c.x + pc.nx * off, yc + hh, c.y + pc.ny * off];
          const panel = Math.floor(a2.i / 6) % 2 ? barrierA : barrierB;
          b.quad(A(0, -0.3), C(0, -0.3), C(0, H2), A(0, H2), panel);
          b.quad(A(0, H2), C(0, H2), C(sd * T2, H2), A(sd * T2, H2), '#c9ccd4');
          b.quad(A(sd * T2, -0.3), C(sd * T2, -0.3), C(sd * T2, H2), A(sd * T2, H2), '#9a9da6');
        }
      }
    }
    // A frame aligned with the track at a point: (u along, v across, h up) -> world.
    const frame = (p, y0) => (u, v, h) => [p.x + p.tx * u + p.nx * v, y0 + h, p.y + p.ty * u + p.ny * v];
    // Start/finish checkers.
    const s0 = tr.pts[0], f0 = frame(s0, Y(0)), sq = tr.width / 8;
    b = sec(0);
    for (let row = -1; row < 1; row++) for (let c = 0; c < 8; c++) {
      const u0 = row * sq, v0 = -w + c * sq;
      b.quad(f0(u0, v0, 0.07), f0(u0 + sq, v0, 0.07), f0(u0 + sq, v0 + sq, 0.07), f0(u0, v0 + sq, 0.07), (row + c) % 2 ? '#111111' : '#ffffff');
    }
    // Boost pads: orange plate with yellow chevrons.
    for (const pad of tr.pads) {
      b = sec(pad.i);
      const f = frame({ x: pad.x, y: pad.y, tx: Math.cos(pad.a), ty: Math.sin(pad.a), nx: -Math.sin(pad.a), ny: Math.cos(pad.a) }, Y(pad.i));
      b.quad(f(-3, -2.2, 0.08), f(3, -2.2, 0.08), f(3, 2.2, 0.08), f(-3, 2.2, 0.08), '#ff9f1c');
      for (let k = 0; k < 3; k++) {
        const u = -2.2 + k * 1.7;
        b.quad(f(u, -1.5, 0.09), f(u + 1.1, 0, 0.09), f(u + 0.5, 0, 0.09), f(u - 0.6, -1.5, 0.09), '#fff6c2');
        b.quad(f(u - 0.6, 1.5, 0.09), f(u + 0.5, 0, 0.09), f(u + 1.1, 0, 0.09), f(u, 1.5, 0.09), '#fff6c2');
      }
    }
    for (const bs of sections) if (bs) { const m = bs.mesh(); m.geometry?.computeBoundingSphere(); group.add(m); }

    // Start gantry over the line.
    const gantry = new T.Group();
    const postMat = mat('#30323a');
    for (const side of [-1, 1]) {
      const post = new T.Mesh(new T.BoxGeometry(0.6, 6.5, 0.6), postMat);
      post.position.set(0, 3.25, side * (w + 1.8));
      gantry.add(post);
    }
    const banner = new T.Mesh(new T.BoxGeometry(0.5, 1.4, tr.width + 4.2), mat('#e63946'));
    banner.position.set(0, 6.2, 0);
    gantry.add(banner);
    // Start lights across the banner: red one by one during the countdown, then green.
    r.lights = [];
    for (let k = 0; k < 5; k++) {
      const m = new T.Mesh(new T.SphereGeometry(0.42, 12, 8), new T.MeshBasicMaterial({ color: 0x331111 }));
      m.position.set(-0.3, 6.2, (k - 2) * 1.3);
      gantry.add(m);
      r.lights.push(m);
    }
    gantry.position.set(s0.x, Y(0), s0.y);
    gantry.rotation.y = -Math.atan2(s0.ty, s0.tx);
    group.add(gantry);
    mergeUnder(gantry);
    gantry.traverse((o) => { if (o.isMesh) o.castShadow = true; });

    // Grandstand beside the start straight, on whichever side has room.
    const clearAt = (side) => {
      const cx = s0.x + s0.nx * side * (tr.wall + 6), cy = s0.y + s0.ny * side * (tr.wall + 6);
      if (cx < 8 || cy < 8 || cx > WORLD_W - 8 || cy > WORLD_H - 8) return -1;
      return Math.min(...tr.pts.map((p) => Math.hypot(p.x - cx, p.y - cy)));
    };
    const standSide = clearAt(1) >= clearAt(-1) ? 1 : -1;
    const stand = new T.Group();
    const concrete = mat('#b9bcc6');
    for (let tier = 0; tier < 4; tier++) {
      const step = new T.Mesh(new T.BoxGeometry(24, 0.8 * (tier + 1), 1.6), concrete);
      step.position.set(-6, 0.4 * (tier + 1), standSide * (tier * 1.6));
      stand.add(step);
    }
    const roof = new T.Mesh(new T.BoxGeometry(25, 0.25, 7.5), mat('#e63946'));
    roof.position.set(-6, 6.4, standSide * 2.4);
    stand.add(roof);
    for (const x of [-17.5, 5.5]) {
      const post = new T.Mesh(new T.BoxGeometry(0.35, 6.4, 0.35), mat('#30323a'));
      post.position.set(x, 3.2, standSide * 5.6);
      stand.add(post);
    }
    // The crowd: little blocks in bright clothes, who jump around.
    const crowdN = 4 * 26;
    const crowd = new T.InstancedMesh(new T.BoxGeometry(0.55, 0.8, 0.5), new T.MeshLambertMaterial(), crowdN);
    const palette = ['#ff4d6d', '#3fa7ff', '#ffd23f', '#3ddc97', '#b388ff', '#ff8f3f', '#ffffff', '#4ef0f0'];
    r.crowdBase = [];
    for (let i = 0; i < crowdN; i++) {
      const tier = Math.floor(i / 26), x = -17.5 + (i % 26) * 0.9 + (tier % 2) * 0.4;
      r.crowdBase.push([x, 0.8 * (tier + 1) + 0.4, standSide * (tier * 1.6), Math.random() * 6]);
      crowd.setColorAt(i, new T.Color(palette[(i * 7 + tier) % palette.length]));
    }
    stand.add(crowd);
    r.crowd = crowd;
    stand.position.set(s0.x + s0.nx * standSide * (tr.wall + 2.5), Y(0) - 0.2, s0.y + s0.ny * standSide * (tr.wall + 2.5));
    stand.rotation.y = -Math.atan2(s0.ty, s0.tx);
    group.add(stand);
    mergeUnder(stand);
    stand.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

    // Flags along the start straight, on the other side.
    r.flags = [];
    const flagGeo = new T.BufferGeometry();
    flagGeo.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, 0, -1.2, 0, 1.8, -0.6, 0], 3));
    flagGeo.computeVertexNormals();
    for (let k = 0; k < 7; k++) {
      const q = tr.pts[(SAMPLES - 18 + k * 6) % SAMPLES];
      const fx = q.x - q.nx * standSide * (tr.wall + 1.5), fy = q.y - q.ny * standSide * (tr.wall + 1.5);
      const pole = new T.Mesh(new T.CylinderGeometry(0.08, 0.08, 5), mat('#dddddd'));
      pole.position.set(fx, ter.ground(fx, fy) + 2.5, fy);
      const flag = new T.Mesh(flagGeo, new T.MeshLambertMaterial({ color: palette[k % palette.length], side: T.DoubleSide }));
      flag.position.set(fx, ter.ground(fx, fy) + 4.9, fy);
      group.add(pole, flag);
      r.flags.push(flag);
    }

    // Scenery as instanced meshes: trees and rocks, or cacti and rocks in the desert.
    const list = scenery(tr);
    const dummy = new T.Object3D();
    const kinds = desert
      ? { a: list.filter((s) => s.k > 0.5), b: list.filter((s) => s.k <= 0.5) }
      : { a: list.filter((s) => s.k <= 0.3), b: list.filter((s) => s.k > 0.3) };
    // a = rocks
    const rockGeo = new T.DodecahedronGeometry(1, 0);
    const rocks = new T.InstancedMesh(rockGeo, mat(desert ? '#a8834a' : '#8a8c93', { flatShading: true }), Math.max(1, kinds.a.length));
    kinds.a.forEach((s, i) => {
      dummy.position.set(s.x, ter.ground(s.x, s.y) + s.r * 0.4, s.y); dummy.scale.set(s.r, s.r * 0.75, s.r); dummy.rotation.set(0, s.k * 6, 0); dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
    });
    rocks.count = kinds.a.length;
    group.add(rocks);
    if (desert) {
      const cactusMat = mat('#4f8f45');
      const cacti = new T.InstancedMesh(new T.CylinderGeometry(0.5, 0.6, 1, 8), cactusMat, Math.max(1, kinds.b.length));
      const arms = new T.InstancedMesh(new T.CylinderGeometry(0.32, 0.32, 1, 6), cactusMat, Math.max(1, kinds.b.length));
      kinds.b.forEach((s, i) => {
        const hgt = 2.5 + s.r * 1.5;
        dummy.rotation.set(0, 0, 0); dummy.position.set(s.x, ter.ground(s.x, s.y) + hgt / 2, s.y); dummy.scale.set(1, hgt, 1); dummy.updateMatrix(); cacti.setMatrixAt(i, dummy.matrix);
        dummy.position.set(s.x + 0.7, ter.ground(s.x, s.y) + hgt * 0.6, s.y); dummy.scale.set(1, hgt * 0.4, 1); dummy.updateMatrix(); arms.setMatrixAt(i, dummy.matrix);
      });
      cacti.count = arms.count = kinds.b.length;
      group.add(cacti, arms);
    } else {
      const tops = new T.InstancedMesh(new T.ConeGeometry(1, 2.6, 7), mat(shade(tr.grass, -0.25), { flatShading: true }), Math.max(1, kinds.b.length));
      const trunks = new T.InstancedMesh(new T.CylinderGeometry(0.22, 0.3, 1, 6), mat('#6b4a2b'), Math.max(1, kinds.b.length));
      kinds.b.forEach((s, i) => {
        const k = s.r * 1.1;
        dummy.rotation.set(0, 0, 0);
        dummy.position.set(s.x, ter.ground(s.x, s.y) + 1.2 * k + 1.3 * k, s.y); dummy.scale.set(k, k, k); dummy.updateMatrix(); tops.setMatrixAt(i, dummy.matrix);
        dummy.position.set(s.x, ter.ground(s.x, s.y) + 0.6 * k, s.y); dummy.scale.set(k, 1.2 * k, k); dummy.updateMatrix(); trunks.setMatrixAt(i, dummy.matrix);
      });
      tops.count = trunks.count = kinds.b.length;
      group.add(tops, trunks);
    }

    // Item crystals.
    r.boxes = tr.boxes.map(() => {
      const m = new T.Mesh(new T.OctahedronGeometry(1.1), new T.MeshLambertMaterial({ color: 0xffffff, emissive: 0x66ccff, emissiveIntensity: 0.6, transparent: true, opacity: 0.92 }));
      group.add(m);
      return m;
    });

    // Lava (or quicksand) pits: a glowing pool on the road with a dark rim.
    r.pits = tr.pits.map((pit) => {
      const y = Y(pit.i);
      const rim = new T.Mesh(new T.CircleGeometry(pit.r + 0.5, 28), mat('#2b1a10'));
      rim.rotation.x = -Math.PI / 2; rim.position.set(pit.x, y + 0.09, pit.y);
      const pool = new T.Mesh(new T.CircleGeometry(pit.r, 28), desert
        ? new T.MeshLambertMaterial({ color: 0x8a6a3a, emissive: 0x2a1a08 })
        : new T.MeshBasicMaterial({ color: 0xff6a1f, toneMapped: false }));
      pool.rotation.x = -Math.PI / 2; pool.position.set(pit.x, y + 0.1, pit.y);
      group.add(rim, pool);
      return pool;
    });
    // Sweepers: a post with an arm that turns.
    r.sweepers = tr.sweepers.map((sw) => {
      const y = Y(sw.i);
      const post = new T.Mesh(new T.CylinderGeometry(0.6, 0.8, 2.2, 12), mat('#30323a'));
      post.position.set(sw.x, y + 1.1, sw.y);
      const armGeo = new T.BoxGeometry(sw.len, 0.6, 0.6);
      armGeo.translate(sw.len / 2, 0, 0);
      const arm = new T.Mesh(armGeo, mat('#ffd23f'));
      arm.position.set(sw.x, y + 0.9, sw.y);
      const stripe = new T.Mesh(new T.BoxGeometry(sw.len * 0.98, 0.62, 0.2).translate(sw.len / 2, 0, 0), mat('#111111'));
      arm.add(stripe);
      post.castShadow = arm.castShadow = true;
      group.add(post, arm);
      return { sw, arm };
    });

    group.traverse((o) => { if (o.isInstancedMesh) { o.castShadow = true; o.receiveShadow = true; } });
    r.scene.add(group);
    r.track = group;
    r.trackName = tr.name;
  }

  // Collapse every plain-coloured mesh under `root` into ONE mesh with per-vertex
  // colours. Looks the same, but the graphics chip draws it in one go instead of
  // dozens (the big win on phones). Glowing parts (MeshBasic) and instanced
  // meshes are left alone.
  function mergeUnder(root, material = null) {
    root.updateMatrixWorld(true);
    const inv = new T.Matrix4().copy(root.matrixWorld).invert();
    const pos = [], nor = [], col = [], gone = [];
    root.traverse((o) => {
      if (o === root || !o.isMesh || o.isInstancedMesh || o.material.isMeshBasicMaterial || !o.material.color) return;
      let geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      if (!geo.attributes.normal) geo.computeVertexNormals();
      const p = geo.attributes.position, n = geo.attributes.normal, c = o.material.color;
      for (let i = 0; i < p.count; i++) {
        pos.push(p.getX(i), p.getY(i), p.getZ(i));
        nor.push(n.getX(i), n.getY(i), n.getZ(i));
        col.push(c.r, c.g, c.b);
      }
      geo.dispose();
      gone.push(o);
    });
    for (const o of gone) o.parent.remove(o);
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    const mesh = new T.Mesh(geo, material || new T.MeshLambertMaterial({ vertexColors: true }));
    if (material) material.vertexColors = true;
    root.add(mesh);
    return mesh;
  }

  function labelSprite(text, color) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const x = c.getContext('2d');
    x.font = '800 40px system-ui, sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 8; x.lineJoin = 'round'; x.strokeStyle = 'rgba(0,0,0,0.75)';
    x.strokeText(text, 128, 34);
    x.fillStyle = color; x.fillText(text, 128, 34);
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    const s = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true }));
    s.scale.set(4.4, 1.1, 1);
    return s;
  }

  function makeKart(p, slot) {
    const k = new T.Group();          // placed at the kart, turned to its heading
    const chassis = new T.Group();    // leans in corners and bounces
    k.add(chassis);
    const paint = mat(p.color), dark = mat(shade(p.color, -0.4)), black = mat('#1b1b22'), metal = mat('#9aa0ab');
    const box = (w, h, d, m, x, y, z) => { const o = new T.Mesh(new T.BoxGeometry(w, h, d), m); o.position.set(x, y, z); chassis.add(o); return o; };
    box(3.4, 0.25, 1.7, black, 0, 0.45, 0);          // floor pan
    box(2.4, 0.55, 1.5, paint, -0.1, 0.8, 0);        // body
    box(1.0, 0.4, 1.3, paint, 1.5, 0.68, 0);         // nose
    box(0.3, 0.3, 2.0, dark, 2.05, 0.5, 0);          // front bumper
    for (const z of [-0.95, 0.95]) box(1.6, 0.4, 0.35, dark, -0.2, 0.7, z); // side pods
    box(0.45, 0.12, 2.2, dark, -1.65, 1.5, 0);       // spoiler
    for (const z of [-0.6, 0.6]) box(0.15, 0.55, 0.15, black, -1.65, 1.2, z);
    box(0.25, 0.6, 0.9, black, -0.75, 1.15, 0);      // seat back
    for (const z of [-0.35, 0.35]) {                 // exhausts
      const ex = new T.Mesh(new T.CylinderGeometry(0.12, 0.14, 0.6, 8), metal);
      ex.rotation.z = Math.PI / 2; ex.position.set(-1.85, 0.75, z);
      chassis.add(ex);
    }
    // One light bar across the back (lights up when braking).
    const brakeBar = new T.Mesh(new T.BoxGeometry(0.08, 0.16, 1.46), new T.MeshBasicMaterial({ color: 0x5a1010 }));
    brakeBar.position.set(-1.72, 0.98, 0);
    chassis.add(brakeBar);
    // Wheels, each with a spoke so you can see them turn. Front ones steer.
    const wheels = [], pivots = [];
    for (const [x, z, rad, wid, front] of [[1.15, 1.0, 0.42, 0.4, true], [1.15, -1.0, 0.42, 0.4, true], [-1.1, 1.05, 0.5, 0.5, false], [-1.1, -1.05, 0.5, 0.5, false]]) {
      const pivot = new T.Group();
      pivot.position.set(x, rad, z);
      const wh = new T.Group(); // turns around its z axis
      const tire = new T.Mesh(new T.CylinderGeometry(rad, rad, wid, 12), black);
      tire.rotation.x = Math.PI / 2;
      const spoke = new T.Mesh(new T.BoxGeometry(rad * 1.5, 0.12, wid + 0.02), metal);
      wh.add(tire, spoke);
      pivot.add(wh);
      k.add(pivot);
      wheels.push(wh);
      if (front) pivots.push(pivot);
    }
    // Driver: a blob with eyes looking ahead.
    const head = new T.Mesh(new T.SphereGeometry(0.78, 16, 12), mat(shade(p.color, 0.35)));
    head.position.set(-0.3, 1.65, 0);
    chassis.add(head);
    for (const z of [-0.3, 0.3]) {
      const eye = new T.Mesh(new T.SphereGeometry(0.24, 10, 8), mat('#ffffff'));
      eye.position.set(0.32, 1.8, z);
      const pupil = new T.Mesh(new T.SphereGeometry(0.12, 8, 6), mat('#111111'));
      pupil.position.set(0.52, 1.8, z);
      chassis.add(eye, pupil);
    }
    const flame = new T.Mesh(new T.ConeGeometry(0.45, 1.8, 8), new T.MeshBasicMaterial({ color: 0xffa62b }));
    flame.rotation.z = Math.PI / 2;
    flame.position.set(-2.6, 0.75, 0);
    chassis.add(flame);
    const bubble = new T.Mesh(new T.SphereGeometry(2.4, 20, 14), new T.MeshBasicMaterial({ color: 0x8fd3ff, transparent: true, opacity: 0.22, depthWrite: false }));
    bubble.position.y = 1;
    bubble.visible = false;
    k.add(bubble);
    // Real shadows on the TV; a simple dark disc on phones.
    const shadow = new T.Mesh(new T.CircleGeometry(1.9, 16), new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28 }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.04;
    shadow.visible = r.tier < 2;
    k.add(shadow);
    // Merge: the whole body is one mesh, each wheel is one mesh.
    const body = mergeUnder(chassis);
    const wheelMat = new T.MeshLambertMaterial({ vertexColors: true });
    for (const wh of wheels) mergeUnder(wh, wheelMat);
    k.traverse((o) => { if (o.isMesh && o !== shadow && o !== bubble) o.castShadow = true; });
    void body;
    r.scene.add(k);
    // Name label: everyone sees it except this kart's own camera.
    const label = labelSprite(p.name, p.color);
    const layer = 1 + (slot % 15);
    label.layers.set(layer);
    // A bobbing arrow over your own kart, so you can find yourself in a pack. Only your camera sees it.
    const marker = new T.Mesh(new T.ConeGeometry(0.55, 1.1, 4), new T.MeshBasicMaterial({ color: p.color }));
    marker.rotation.x = Math.PI;
    marker.layers.set(layer + 15);
    r.scene.add(label, marker);
    const mats = [];
    // Each kart gets its own (always-transparent) materials, so it can fade per view without recompiling shaders.
    k.traverse((o) => { if (o.isMesh && o !== shadow && o !== flame && o !== bubble) { o.material = o.material.clone(); o.material.transparent = true; mats.push(o.material); } });
    const brake = brakeBar.material;
    return { group: k, chassis, wheels, pivots, brake, flame, bubble, blob: shadow, label, marker, layer, name: p.name, mats, faded: false, spin: 0, lastSpeed: 0, pitch: 0, lean: 0 };
  }

  function pool(list, make, n) {
    while (list.length < n) { const m = make(); r.scene.add(m); list.push(m); }
    list.forEach((m, i) => { m.visible = i < n; });
    return list;
  }

  // ---------- per-frame scene update ----------
  function updateScene(t, dt) {
    if (r.trackName !== g.track.name) buildTrack();

    // Start lights: red one by one during the countdown, green at GO, then off.
    const lit = g.phase === 'countdown' ? (g.timer != null ? Math.min(5, Math.floor((3 - g.timer) / 0.6) + 1) : 5) : 0;
    const green = g.phase === 'play' && (g.time == null || g.time < 2);
    r.lights.forEach((m, k) => m.material.color.setHex(green ? 0x3dff7a : k < lit ? 0xff2a2a : 0x331111));
    // Crowd jumps (more when someone's finishing), flags wave.
    const excited = g.phase === 'roundover' || g.phase === 'countdown' ? 1 : 0.35;
    const dummy = r.dummy || (r.dummy = new T.Object3D());
    r.crowdBase.forEach(([x, y, z, ph], i) => {
      dummy.position.set(x, y + Math.max(0, Math.sin(t * 9 + ph)) * 0.35 * excited, z);
      dummy.updateMatrix();
      r.crowd.setMatrixAt(i, dummy.matrix);
    });
    r.crowd.instanceMatrix.needsUpdate = true;
    r.flags.forEach((f, k) => { f.rotation.y = Math.sin(t * 3 + k) * 0.5; });

    for (const { sw, arm } of r.sweepers) arm.rotation.y = -sweeperAngle(sw, g.time || 0);
    for (const pool of r.pits) if (pool.material.isMeshBasicMaterial) pool.material.color.setHSL(0.05 + 0.015 * Math.sin(t * 3), 1, 0.45 + 0.05 * Math.sin(t * 5));
    if (r.molten) r.molten.material.color.setHSL(0.045 + 0.01 * Math.sin(t * 1.7), 1, 0.45 + 0.04 * Math.sin(t * 2.3));
    if (r.water) r.water.position.y = (r.water.userData.y ??= r.water.position.y) + Math.sin(t * 0.8) * 0.08;
    r.boxes.forEach((m, i) => {
      const b = g.track.boxes[i];
      m.visible = !!b && b.active;
      if (!m.visible) return;
      m.position.set(b.x, roadHeight(g.track, b.i ?? 0) + 1.6 + Math.sin(t * 3 + i) * 0.25, b.y);
      m.rotation.y = t * 1.5 + i;
      m.material.emissive.setHSL(((t * 0.25 + i * 0.11) % 1), 0.9, 0.5);
    });

    // Karts.
    const racing = new Set();
    g.order.forEach((id, slot) => {
      const p = g.players.get(id);
      if (!p || !p.inRace) return;
      racing.add(id);
      let k = r.karts.get(id);
      if (!k || k.name !== p.name) {
        if (k) { r.scene.remove(k.group, k.label, k.marker); }
        k = makeKart(p, slot);
        r.karts.set(id, k);
      }
      k.group.visible = k.label.visible = k.marker.visible = true;
      let base = kartBase(p);
      // Wiped out: tumble into the canyon or the water, sink into lava, or vanish (weapons).
      if (p.dead > 0) {
        const since = Math.max(0, 1.5 - p.dead);
        if (p.deadCause === 'gap' || p.deadCause === 'water') {
          if (k.fallFrom == null) k.fallFrom = base;
          base = k.fallFrom - since * since * 14;
          if (p.deadCause === 'water' && base < (r.water?.position.y ?? -99) - 1) k.group.visible = false;
          k.group.rotation.x += dt * 3;
        } else if (p.deadCause === 'pit') {
          if (k.fallFrom == null) k.fallFrom = base;
          base = k.fallFrom - since * 1.4;
          if (Math.random() < 0.5) parts.push({ x: p.x, y: p.y, h: k.fallFrom + 0.5, floor: k.fallFrom, vx: (Math.random() - 0.5) * 2, vy: (Math.random() - 0.5) * 2, vh: 3, life: 0.7, max: 0.7, color: '#555555' });
        } else k.group.visible = false;
        k.label.visible = k.marker.visible = false;
      } else { k.fallFrom = null; k.group.rotation.x = 0; }
      k.group.position.set(p.x, base, p.y);
      k.group.rotation.y = -p.a;
      // Blink while untouchable after a respawn.
      const blink = p.ghost > 0 && Math.sin(t * 25) > 0;
      if (blink !== k.blinking) { k.blinking = blink; for (const m2 of k.mats) m2.opacity = blink ? 0.3 : 1; k.faded = blink; }
      // Lean outwards in corners, nose up when accelerating, a little bounce, wheels turning.
      const speed = p.speed || 0, sf = Math.min(1, Math.abs(speed) / 30), steer = p.ix || 0;
      const accel = dt > 0 ? (speed - k.lastSpeed) / dt : 0;
      k.lastSpeed = speed;
      k.lean += (-steer * sf * 0.14 - k.lean) * Math.min(1, dt * 8);
      // Nose follows the slope of the road (and the ramp), plus a little squat under acceleration.
      const tp = g.track.pts[p.idx ?? 0], dir = tp ? Math.sign(Math.cos(p.a) * tp.tx + Math.sin(p.a) * tp.ty) || 1 : 1;
      const ds = g.track.ds || 1, N2 = g.track.pts.length;
      const slope = tp && !p.air ? (roadHeight(g.track, ((p.idx + 2) % N2)) - roadHeight(g.track, ((p.idx - 2 + N2) % N2))) / (4 * ds) : 0;
      const pitchTarget = Math.atan(slope) * dir + Math.max(-0.08, Math.min(0.08, accel * 0.004)) + (p.air ? -0.12 : 0);
      k.pitch += (pitchTarget - k.pitch) * Math.min(1, dt * 6);
      k.chassis.rotation.set(k.lean, 0, k.pitch);
      k.chassis.position.y = Math.abs(Math.sin(t * 17 + id)) * 0.05 * sf;
      k.spin += (speed * dt) / 0.48;
      for (const wh of k.wheels) wh.rotation.z = -k.spin;
      for (const pv of k.pivots) pv.rotation.y = -steer * 0.45;
      if (k.brake) k.brake.color.setHex(p.iy > 0.5 && speed > -1 ? 0xff2a2a : 0x5a1010);
      if (speed > 6 && Math.random() < 0.3) {
        const bx = p.x - Math.cos(p.a) * 2.1, by = p.y - Math.sin(p.a) * 2.1;
        parts.push({ x: bx, y: by, h: base + 0.75, floor: base, vx: -Math.cos(p.a) * 2, vy: -Math.sin(p.a) * 2, vh: 0.8, life: 0.35, max: 0.35, color: '#aaaaaa' });
      }
      k.flame.visible = p.boostT > 0;
      k.bubble.visible = p.shieldT > 0;
      if (k.bubble.visible) k.bubble.material.opacity = p.shieldT < 2 ? 0.1 + 0.15 * (Math.sin(t * 20) > 0) : 0.22;
      if (k.flame.visible) k.flame.scale.set(1, 0.8 + Math.random() * 0.6, 1);
      k.label.position.set(p.x, base + 3.5, p.y);
      k.marker.position.set(p.x, base + 4.6 + Math.sin(t * 5) * 0.25, p.y);
      k.marker.rotation.y = t * 2;
    });
    for (const [id, k] of r.karts) if (!racing.has(id)) k.group.visible = k.label.visible = k.marker.visible = false;

    pool(r.hazards, () => {
      const m = new T.Mesh(new T.CylinderGeometry(2.2, 2.2, 0.06, 20), mat('#15151c'));
      return m;
    }, g.hazards.length).forEach((m, i) => { if (i < g.hazards.length) { const hz = g.hazards[i]; m.position.set(hz.x, gy(hz.x, hz.y) + 0.08, hz.y); m.material.color.set(hz.kind === 'mine' ? 0x3a1010 : 0x15151c); m.scale.set(hz.kind === 'mine' ? 0.6 : 1, hz.kind === 'mine' ? 8 : 1, hz.kind === 'mine' ? 0.6 : 1); } });
    pool(r.bombs, () => {
      const grp = new T.Group();
      grp.add(new T.Mesh(new T.SphereGeometry(0.9, 14, 10), mat('#111111')));
      const spark = new T.Mesh(new T.SphereGeometry(0.3, 8, 6), new T.MeshBasicMaterial({ color: 0xffd23f }));
      spark.position.set(0, 1, 0);
      grp.add(spark);
      return grp;
    }, g.bombs.length).forEach((m, i) => { if (i < g.bombs.length) m.position.set(g.bombs[i].x, gy(g.bombs[i].x, g.bombs[i].y) + 0.9, g.bombs[i].y); });

    pool(r.missiles, () => {
      const grp = new T.Group();
      const body = new T.Mesh(new T.CylinderGeometry(0.28, 0.28, 1.6, 8), mat('#eeeeee'));
      body.rotation.z = Math.PI / 2;
      const tip = new T.Mesh(new T.ConeGeometry(0.28, 0.6, 8), mat('#ff4d6d'));
      tip.rotation.z = -Math.PI / 2; tip.position.x = 1.1;
      const glow = new T.Mesh(new T.SphereGeometry(0.35, 8, 6), new T.MeshBasicMaterial({ color: 0xffa62b }));
      glow.position.x = -0.9;
      grp.add(body, tip, glow);
      return grp;
    }, g.missiles.length).forEach((m, i) => {
      const q = g.missiles[i];
      if (!q) return;
      const qy = gy(q.x, q.y) + 1;
      m.position.set(q.x, qy, q.y);
      m.rotation.y = -q.a;
      if (Math.random() < 0.8) parts.push({ x: q.x - Math.cos(q.a) * 1.2, y: q.y - Math.sin(q.a) * 1.2, h: qy, floor: qy - 1, vx: 0, vy: 0, vh: 0.5, life: 0.4, max: 0.4, color: '#dddddd' });
    });
    pool(r.blasts, () => new T.Mesh(new T.SphereGeometry(1, 20, 12), new T.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.5, depthWrite: false })), g.blasts.length).forEach((m, i) => {
      const b = g.blasts[i];
      if (!b) return;
      const life = b.kind === 'shock' ? 0.6 : b.kind === 'bomb' ? 0.5 : 0.4;
      const grow = 0.3 + 0.7 * (1 - b.t / life);
      m.position.set(b.x, gy(b.x, b.y) + 0.5, b.y);
      m.scale.set(b.r * grow, b.kind === 'shock' ? 0.6 : b.r * grow * 0.7, b.r * grow);
      m.material.color.set(b.kind === 'shock' ? 0xb388ff : 0xffb347);
      m.material.opacity = 0.55 * (b.t / life);
    });

    // Particles.
    for (const q of parts) { q.x += q.vx * dt; q.y += q.vy * dt; q.h = Math.max((q.floor ?? 0) + 0.1, q.h + q.vh * dt); q.vh -= 9 * dt; q.life -= dt; }
    for (let i = parts.length - 1; i >= 0; i--) if (parts[i].life <= 0) parts.splice(i, 1);
    while (parts.length > r.maxParts) parts.shift();
    const pos = r.points.geometry.attributes.position, col = r.points.geometry.attributes.color, c = new T.Color();
    parts.forEach((q, i) => {
      pos.setXYZ(i, q.x, q.h, q.y);
      c.set(q.color.length === 9 ? q.color.slice(0, 7) : q.color.length === 5 ? q.color.slice(0, 4) : q.color);
      col.setXYZ(i, c.r, c.g, c.b);
    });
    pos.needsUpdate = col.needsUpdate = true;
    r.points.geometry.setDrawRange(0, parts.length);
  }

  function chaseCam(p, dt) {
    let c = r.cams.get(p.id);
    if (!c) {
      c = { cam: new T.PerspectiveCamera(70, 1, 0.3, 330), ha: p.a, x: p.x, y: p.y, h: 3.7 };
      r.cams.set(p.id, c);
    }
    // Follow the kart's heading smoothly; hold still while it spins out.
    if (p.spinT <= 0 && p.speed > -2) c.ha += angleDiff(p.a, c.ha) * (1 - Math.exp(-dt * 5));
    const fx = Math.cos(c.ha), fz = Math.sin(c.ha);
    const k = 1 - Math.exp(-dt * 12);
    c.x += (p.x - fx * 7 - c.x) * k;
    c.y += (p.y - fz * 7 - c.y) * k;
    // Shake when hit or slamming a wall; pull back a little when boosting.
    const shake = (p.hitFlash || 0) * 0.5;
    const sx = (Math.random() - 0.5) * shake, sy = (Math.random() - 0.5) * shake;
    c.boost = (c.boost || 0) + ((p.boostT > 0 ? 1 : 0) - (c.boost || 0)) * (1 - Math.exp(-dt * 4));
    // Follow the kart's height smoothly (hills, ramps, jumps); hold still while it falls.
    const base = p.dead > 0 ? (c.base ?? 0) : kartBase(p);
    c.base = c.base == null ? base : c.base + (base - c.base) * (1 - Math.exp(-dt * 6));
    c.cam.position.set(c.x - fx * c.boost * 1.2 + sx, c.base + c.h + sy - c.boost * 0.3, c.y - fz * c.boost * 1.2);
    c.cam.lookAt(p.x + fx * 6, c.base + 1.2, p.y + fz * 6);
    c.cam.userData.fovKick = c.boost * 12;
    return c.cam;
  }

  // Karts between your camera and your own kart turn see-through in your view.
  function seeThrough(me, cam) {
    const mine = Math.hypot(cam.position.x - me.x, cam.position.z - me.y);
    for (const [id, k] of r.karts) {
      const p = g.players.get(id);
      const dist = p ? Math.hypot(cam.position.x - p.x, cam.position.z - p.y) : 99;
      // Name tags of karts right next to the camera would fill the view: hide them.
      k.label.visible = !!p && p.inRace && dist > 7;
      const fade = !!p && id !== me.id && dist < mine - 0.5;
      if (fade === k.faded) continue;
      k.faded = fade;
      for (const m of k.mats) { m.opacity = fade ? 0.3 : 1; m.depthWrite = !fade; }
    }
  }

  function setAspect(cam, w, h) {
    cam.aspect = w / h;
    // Keep a ~90° horizontal view whatever the cell shape.
    const v = (2 * Math.atan(Math.tan((90 * Math.PI) / 360) / cam.aspect) * 180) / Math.PI;
    cam.fov = Math.max(42, Math.min(80, v)) + (cam.userData.fovKick || 0);
    cam.updateProjectionMatrix();
  }

  function overviewCam(t, lobby) {
    const cam = r.overview;
    if (lobby) {
      const a = t * 0.12;
      cam.position.set(WORLD_W / 2 + Math.sin(a) * 190, 115, WORLD_H / 2 + Math.cos(a) * 190);
    } else cam.position.set(WORLD_W / 2, 230, WORLD_H / 2 + 150);
    cam.lookAt(WORLD_W / 2, 0, WORLD_H / 2);
    cam.layers.enableAll();
    for (let l = 16; l <= 30; l++) cam.layers.disable(l);
    return cam;
  }

  // ---------- 2D overlay (place, lap, item per view) ----------
  function hud(ctx, cells, racers, W, H, t) {
    const order = R.standings(g);
    racers.forEach((p, i) => {
      const c = cells[i];
      const s = Math.min(c.w, c.h);
      const pos = order.indexOf(p) + 1;
      const pad = s * 0.04;
      // Put the info on the edges of the TV, away from the middle where views meet.
      const top = c.y <= (opts.top || 0), left = c.x === 0;
      const outerX = left ? c.x + pad : c.x + c.w - pad;
      const innerX = left ? c.x + c.w - pad : c.x + pad;
      const edgeY = (dy) => (top ? c.y + pad + dy : c.y + c.h - pad - (s * 0.22 - dy));
      ctx.textAlign = left ? 'left' : 'right';
      ctx.lineJoin = 'round';
      // Per-view memory: pulse the place when it changes, pop up lap times.
      const hs = r.hud.get(p.id) || { pos, lap: R.lapOf(p), pulse: 0, pop: null };
      r.hud.set(p.id, hs);
      if (hs.pos !== pos) { hs.pulse = 1; hs.pos = pos; }
      const lapNow = R.lapOf(p);
      if (lapNow > hs.lap) {
        hs.pop = { text: lapNow === R.LAPS ? 'FINAL LAP!' : `LAP ${lapNow}`, sub: p.lastLap ? `last lap ${p.lastLap.toFixed(1)}s` : '', until: t + 2.2 };
      }
      hs.lap = lapNow;
      hs.pulse = Math.max(0, hs.pulse - 0.05);
      ctx.font = `900 ${Math.round(s * 0.16 * (1 + hs.pulse * 0.35))}px system-ui, sans-serif`;
      ctx.lineWidth = Math.max(3, s * 0.015); ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      const place = p.finished ? ordinal(p.place) : ordinal(pos);
      ctx.strokeText(place, outerX, edgeY(s * 0.14));
      ctx.fillStyle = p.color; ctx.fillText(place, outerX, edgeY(s * 0.14));
      ctx.font = `800 ${Math.round(s * 0.055)}px system-ui, sans-serif`;
      const lap = p.finished ? 'FINISHED' : `LAP ${R.lapOf(p)}/${R.LAPS}`;
      ctx.strokeText(lap, outerX, edgeY(s * 0.21));
      ctx.fillStyle = '#fff'; ctx.fillText(lap, outerX, edgeY(s * 0.21));
      // Name, on the inner edge (towards the other views) but still on the outer side.
      ctx.font = `800 ${Math.round(s * 0.05)}px system-ui, sans-serif`;
      const nameY = top ? c.y + c.h - pad : c.y + pad + s * 0.05;
      ctx.strokeText(p.name, outerX, nameY);
      ctx.fillStyle = p.color; ctx.fillText(p.name, outerX, nameY);
      // Item slot, on the same edge as the place but the other side.
      const box = s * 0.15, bx = left ? innerX - box : innerX, by = top ? c.y + pad : c.y + c.h - pad - box;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath(); ctx.roundRect(bx, by, box, box, box * 0.2); ctx.fill();
      ctx.strokeStyle = p.item ? '#ffd23f' : 'rgba(255,255,255,0.4)'; ctx.lineWidth = Math.max(2, s * 0.008); ctx.stroke();
      if (p.item) {
        const icon = p.roll > 0 ? R.ITEMS[R.ITEM_IDS[Math.floor(t * 14 + p.id) % R.ITEM_IDS.length]].icon : R.ITEMS[p.item].icon;
        ctx.font = `${Math.round(box * 0.62)}px serif`; ctx.textAlign = 'center';
        ctx.globalAlpha = p.roll > 0 ? 0.6 : 1;
        ctx.fillText(icon, bx + box / 2, by + box * 0.72);
        ctx.globalAlpha = 1;
        if (p.item === 'turbo' && p.uses > 1 && p.roll <= 0) {
          ctx.font = `900 ${Math.round(box * 0.3)}px system-ui, sans-serif`;
          ctx.fillStyle = '#fff'; ctx.fillText(`×${p.uses}`, bx + box * 0.8, by + box * 0.95);
        }
      }
      // Race clock under the lap counter.
      if (g.time != null && g.phase === 'play' && !p.finished) {
        ctx.textAlign = left ? 'left' : 'right';
        const tt = g.time, mm = Math.floor(tt / 60), ss = (tt % 60).toFixed(1).padStart(4, '0');
        ctx.font = `700 ${Math.round(s * 0.042)}px system-ui, sans-serif`;
        ctx.strokeText(`${mm}:${ss}`, outerX, edgeY(s * 0.265));
        ctx.fillStyle = '#e0e4ff'; ctx.fillText(`${mm}:${ss}`, outerX, edgeY(s * 0.265));
      }
      // Lap popup ("LAP 2 · last lap 10.4s", "FINAL LAP!").
      if (hs.pop && t < hs.pop.until) {
        const k = Math.min(1, (hs.pop.until - t) * 2);
        ctx.globalAlpha = k;
        ctx.textAlign = 'center';
        ctx.font = `900 ${Math.round(s * 0.1)}px system-ui, sans-serif`;
        ctx.lineWidth = Math.max(4, s * 0.018);
        ctx.strokeText(hs.pop.text, c.x + c.w / 2, c.y + c.h * 0.28);
        ctx.fillStyle = hs.pop.text === 'FINAL LAP!' ? '#ff4d6d' : '#ffffff';
        ctx.fillText(hs.pop.text, c.x + c.w / 2, c.y + c.h * 0.28);
        if (hs.pop.sub) {
          ctx.font = `700 ${Math.round(s * 0.045)}px system-ui, sans-serif`;
          ctx.strokeText(hs.pop.sub, c.x + c.w / 2, c.y + c.h * 0.28 + s * 0.06);
          ctx.fillStyle = '#ffd23f'; ctx.fillText(hs.pop.sub, c.x + c.w / 2, c.y + c.h * 0.28 + s * 0.06);
        }
        ctx.globalAlpha = 1;
      }
      // Speed lines while boosting.
      if (p.boostT > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = Math.max(1.5, s * 0.004);
        const cx = c.x + c.w / 2, cy = c.y + c.h * 0.55;
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * Math.PI * 2 + t * 0.7, r0 = s * (0.42 + ((t * 3 + k * 0.37) % 1) * 0.2);
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * r0 * (c.w / s) * 0.6, cy + Math.sin(a) * r0 * 0.6);
          ctx.lineTo(cx + Math.cos(a) * (r0 + s * 0.1) * (c.w / s) * 0.6, cy + Math.sin(a) * (r0 + s * 0.1) * 0.6);
          ctx.stroke();
        }
      }
      // Big centre messages.
      let msg = '';
      if (p.dead > 0) msg = `💥 WIPED OUT · ${Math.ceil(p.dead)}`;
      else if (p.spinT > 0) msg = 'SPIN OUT!';
      else if (p.wrongWay > 1.2 && Math.sin(t * 8) > -0.3) msg = '↺ WRONG WAY';
      else if (p.finished && g.phase === 'play') msg = `🏁 ${ordinal(p.place)}!`;
      if (msg) {
        ctx.font = `900 ${Math.round(s * 0.12)}px system-ui, sans-serif`; ctx.textAlign = 'center';
        ctx.lineWidth = Math.max(4, s * 0.02);
        ctx.strokeText(msg, c.x + c.w / 2, c.y + c.h * 0.42);
        ctx.fillStyle = p.dead > 0 ? '#ff4d6d' : p.spinT > 0 ? '#ffb347' : '#ffd23f';
        ctx.fillText(msg, c.x + c.w / 2, c.y + c.h * 0.42);
      }
      if (!p.connected) {
        ctx.font = `800 ${Math.round(s * 0.06)}px system-ui, sans-serif`; ctx.textAlign = 'center';
        ctx.fillStyle = '#ffb4b4'; ctx.fillText('reconnecting…', c.x + c.w / 2, c.y + c.h * 0.6);
      }
    });
    // Dividers between views.
    ctx.fillStyle = '#0b0a18';
    for (const c of cells) {
      if (c.x > 0) ctx.fillRect(c.x - 2, c.y, 4, c.h);
      if (c.y > 0) ctx.fillRect(c.x, c.y - 2, c.w, 4);
    }
    // Mini-map: in the middle where the views meet (or in a corner with one view).
    if (opts.minimap === false) return;
    const n = racers.length;
    const mw = Math.min(W, H) * (n === 1 ? 0.3 : 0.24), mh = mw * (WORLD_H / WORLD_W) + mw * 0.12;
    let mx = W / 2 - mw / 2, my = H / 2 - mh / 2;
    if (n === 1) { mx = W - mw - 16; my = H - mh - 16; }
    if (n === 2) { mx = W - mw - 16; }
    if (n === 3) { mx = cells[3].x + (cells[3].w - mw) / 2; my = cells[3].y + cells[3].h - mh - 12; }
    ctx.fillStyle = 'rgba(10,9,24,0.78)';
    ctx.beginPath(); ctx.roundRect(mx, my, mw, mh, 12); ctx.fill();
    ctx.font = `800 ${Math.round(mw * 0.06)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
    ctx.fillText(`RACE ${g.race}/${R.RACES} · ${g.track.name}`, mx + mw / 2, my + mw * 0.075);
    const S = (mw * 0.9) / WORLD_W, ox = mx + mw * 0.05, oy = my + mw * 0.11;
    ctx.strokeStyle = '#8d90a0'; ctx.lineWidth = Math.max(3, g.track.width * S * 0.6); ctx.lineJoin = 'round';
    ctx.beginPath();
    g.track.pts.forEach((q, i) => (i ? ctx.lineTo(ox + q.x * S, oy + q.y * S) : ctx.moveTo(ox + q.x * S, oy + q.y * S)));
    ctx.closePath(); ctx.stroke();
    for (const p of [...racers].reverse()) {
      ctx.fillStyle = p.color; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(ox + p.x * S, oy + p.y * S, Math.max(4, mw * 0.025), 0, 7); ctx.fill(); ctx.stroke();
    }
  }

  return {
    fx,
    get debug() { return r; },
    update() { /* the scene is updated in draw(), once per frame */ },
    draw(ctx, W, H, t) {
      const dt = Math.min(0.05, Math.max(0, t - lastT));
      lastT = t;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.restore();
      if (!r) {
        ctx.fillStyle = '#0d0b1e'; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
        ctx.font = `800 ${Math.round(H * 0.04)}px system-ui, sans-serif`;
        ctx.fillText(failed || 'Loading 3D…', W / 2, H / 2);
        if (failed) { ctx.font = `600 ${Math.round(H * 0.028)}px system-ui, sans-serif`; ctx.fillStyle = '#a39fc7'; ctx.fillText('Pick the regular Turbo Tumble instead.', W / 2, H / 2 + H * 0.06); }
        return;
      }
      // Adaptive resolution: if frames take too long, render fewer pixels (and back up when there's room).
      r.frameTimes.push(dt);
      if (r.frameTimes.length >= 40) {
        const avg = r.frameTimes.reduce((a, b) => a + b, 0) / r.frameTimes.length;
        r.frameTimes.length = 0;
        if (avg > 0.026 && r.tier > 0) setTier(r.tier - 1);
        else {
          const next = avg > 0.026 ? Math.max(0.6, r.ratio - 0.15) : avg < 0.018 ? Math.min(r.maxRatio, r.ratio + 0.1) : r.ratio;
          if (Math.abs(next - r.ratio) > 0.01) { r.ratio = next; r.renderer.setPixelRatio(next); r.size = ''; }
        }
      }
      const size = `${W}x${H}`;
      if (r.size !== size) { r.renderer.setSize(W, H, false); r.size = size; }
      updateScene(t, dt);
      r.renderer.shadowMap.needsUpdate = r.sun.castShadow;

      const lobby = g.phase === 'lobby';
      let racers = lobby ? [] : g.order.map((id) => g.players.get(id)).filter((p) => p && p.inRace);
      if (opts.viewer != null) racers = racers.filter((p) => p.id === opts.viewer);
      const top = opts.top || 0;
      const cells = opts.viewer != null ? [{ x: 0, y: top, w: W, h: H - top }]
        : racers.length ? layout(racers.length, W, H) : [{ x: 0, y: 0, w: W, h: H }];
      cells.forEach((c, i) => {
        const p = racers[i];
        let cam;
        if (p) {
          cam = chaseCam(p, dt);
          const layer = r.karts.get(p.id)?.layer ?? 31;
          cam.layers.enableAll();
          for (let l = 16; l <= 30; l++) cam.layers.disable(l);
          cam.layers.disable(layer);
          cam.layers.enable(layer + 15);
        } else cam = overviewCam(t, lobby);
        // Test hook: window.__debugCam = {x, y, z, lx, ly, lz} points the overview camera anywhere.
        if (!p && globalThis.__debugCam) { const d = globalThis.__debugCam; cam.position.set(d.x, d.y, d.z); cam.lookAt(d.lx, d.ly, d.lz); }
        if (p) seeThrough(p, cam);
        setAspect(cam, c.w, c.h);
        r.renderer.setViewport(c.x, H - c.y - c.h, c.w, c.h);
        r.renderer.setScissor(c.x, H - c.y - c.h, c.w, c.h);
        const fog = r.scene.fog;
        if (!p && fog) { fog.near = 400; fog.far = 1200; }
        r.renderer.render(r.scene, cam);
        if (!p && fog) { fog.near = 110; fog.far = 320; }
      });
      if (racers.length) hud(ctx, cells, racers, W, H, t);
    },
    dispose() {
      disposed = true;
      if (!r) return;
      r.renderer.dispose();
      r.canvas.remove();
      r = null;
    },
  };
}
