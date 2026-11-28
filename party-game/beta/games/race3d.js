// Turbo Tumble 3D: the same race as race.js, seen from behind each kart,
// with the TV split into one view per player.
import * as R from './race-rules.js';
import { WORLD_W, WORLD_H, edgeLine } from './race-tracks.js';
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

  const fx = {
    burst(x, y, color, n, speed, life = 0.6) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random()) * 0.5;
        parts.push({ x, y, h: 0.8, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vh: 2 + Math.random() * 5, life, max: life, color });
      }
    },
    puff(x, y, vx, vy, color, life = 0.4) {
      parts.push({ x, y, h: 0.4, vx, vy, vh: 1.5, life, max: life, color });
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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setScissorTest(true);
    const scene = new T.Scene();
    scene.add(new T.HemisphereLight(0xeef6ff, 0x506040, 2.2));
    const sun = new T.DirectionalLight(0xffffff, 2.2);
    sun.position.set(-40, 90, -30);
    scene.add(sun);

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
      overview: new T.PerspectiveCamera(50, 16 / 9, 1, 800),
      size: '',
    };
  }

  const mat = (color, extra = {}) => new T.MeshLambertMaterial({ color, ...extra });

  // Collects triangles with per-vertex colours into one mesh (road, curbs, lines…).
  function builder() {
    const pos = [], col = [], c = new T.Color();
    return {
      tri(a, b, d, color) { c.set(color); for (const p of [a, b, d]) { pos.push(p[0], p[1], p[2]); col.push(c.r, c.g, c.b); } },
      quad(a, b, d, e, color) { this.tri(a, b, d, color); this.tri(a, d, e, color); },
      mesh() {
        const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
        geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
        geo.computeVertexNormals();
        return new T.Mesh(geo, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }));
      },
    };
  }

  function buildTrack() {
    if (r.track) {
      r.scene.remove(r.track);
      r.track.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
    }
    const tr = g.track, N = tr.pts.length, w = tr.width / 2;
    const desert = tr.name.startsWith('Desert');
    const sky = desert ? 0xffdcae : 0x9fd8ff;
    r.scene.background = new T.Color(sky);
    r.scene.fog = new T.Fog(sky, 80, 260);
    const group = new T.Group();

    // Ground: the play area, plus a darker field beyond the barriers.
    const outer = new T.Mesh(new T.PlaneGeometry(900, 900), mat(shade(tr.grass, -0.3)));
    outer.rotation.x = -Math.PI / 2; outer.position.set(WORLD_W / 2, -0.05, WORLD_H / 2);
    group.add(outer);
    const field = new T.Mesh(new T.PlaneGeometry(WORLD_W, WORLD_H), mat(tr.grass));
    field.rotation.x = -Math.PI / 2; field.position.set(WORLD_W / 2, 0, WORLD_H / 2);
    group.add(field);
    // Low barriers around the edge of the world.
    const wallMat = mat('#e8ebf2');
    for (const [x, z, sx, sz] of [[WORLD_W / 2, -0.5, WORLD_W + 2, 1], [WORLD_W / 2, WORLD_H + 0.5, WORLD_W + 2, 1], [-0.5, WORLD_H / 2, 1, WORLD_H], [WORLD_W + 0.5, WORLD_H / 2, 1, WORLD_H]]) {
      const wall = new T.Mesh(new T.BoxGeometry(sx, 1.4, sz), wallMat);
      wall.position.set(x, 0.7, z);
      group.add(wall);
    }

    // Road, curbs and centre line.
    const b = builder();
    const barrierA = desert ? '#f2f2f2' : '#ffffff', barrierB = desert ? '#2b6cb0' : '#e63946';
    const at = (i, off, h) => { const p = tr.pts[((i % N) + N) % N]; return [p.x + p.nx * off, h, p.y + p.ny * off]; };
    for (let i = 0; i < N; i++) {
      const j = i + 1;
      b.quad(at(i, -w, 0.03), at(j, -w, 0.03), at(j, w, 0.03), at(i, w, 0.03), '#4a4d57');
      const curb = Math.floor(i / 3) % 2 ? '#e63946' : '#ffffff';
      b.quad(at(i, w, 0.06), at(j, w, 0.06), at(j, w + 1.1, 0.06), at(i, w + 1.1, 0.06), curb);
      b.quad(at(i, -w - 1.1, 0.06), at(j, -w - 1.1, 0.06), at(j, -w, 0.06), at(i, -w, 0.06), curb);
      if (Math.floor(i / 4) % 2 === 0) b.quad(at(i, -0.18, 0.05), at(j, -0.18, 0.05), at(j, 0.18, 0.05), at(i, 0.18, 0.05), '#b5b7bf');
      // Gravel strip, then a solid barrier (inner face, top, outer face) on each side.
      const W2 = tr.wall;
      b.quad(at(i, -(w + 1.1), 0.04), at(j, -(w + 1.1), 0.04), at(j, -W2, 0.04), at(i, -W2, 0.04), '#8f8676');
      b.quad(at(i, w + 1.1, 0.04), at(j, w + 1.1, 0.04), at(j, W2, 0.04), at(i, W2, 0.04), '#8f8676');
    }
    // Solid barriers (inner face, top, outer face) along both edges, following
    // edge lines that skip the folds on the inside of tight bends.
    for (const sd of [-1, 1]) {
      const inner = edgeLine(tr, sd * tr.wall), H2 = 1.25, T2 = 0.45;
      for (let k = 0; k < inner.length; k++) {
        const a = inner[k], c = inner[(k + 1) % inner.length];
        const pa = tr.pts[a.i], pc = tr.pts[c.i];
        const A = (off, h) => [a.x + pa.nx * off, h, a.y + pa.ny * off];
        const C = (off, h) => [c.x + pc.nx * off, h, c.y + pc.ny * off];
        const panel = Math.floor(a.i / 6) % 2 ? barrierA : barrierB;
        b.quad(A(0, 0), C(0, 0), C(0, H2), A(0, H2), panel);
        b.quad(A(0, H2), C(0, H2), C(sd * T2, H2), A(sd * T2, H2), '#c9ccd4');
        b.quad(A(sd * T2, 0), C(sd * T2, 0), C(sd * T2, H2), A(sd * T2, H2), '#9a9da6');
      }
    }
    // A frame aligned with the track at a point: (u along, v across, h up) -> world.
    const frame = (p) => (u, v, h) => [p.x + p.tx * u + p.nx * v, h, p.y + p.ty * u + p.ny * v];
    // Start/finish checkers.
    const s0 = tr.pts[0], f0 = frame(s0), sq = tr.width / 8;
    for (let row = -1; row < 1; row++) for (let c = 0; c < 8; c++) {
      const u0 = row * sq, v0 = -w + c * sq;
      b.quad(f0(u0, v0, 0.07), f0(u0 + sq, v0, 0.07), f0(u0 + sq, v0 + sq, 0.07), f0(u0, v0 + sq, 0.07), (row + c) % 2 ? '#111111' : '#ffffff');
    }
    // Boost pads: orange plate with yellow chevrons.
    for (const pad of tr.pads) {
      const f = frame({ x: pad.x, y: pad.y, tx: Math.cos(pad.a), ty: Math.sin(pad.a), nx: -Math.sin(pad.a), ny: Math.cos(pad.a) });
      b.quad(f(-3, -2.2, 0.08), f(3, -2.2, 0.08), f(3, 2.2, 0.08), f(-3, 2.2, 0.08), '#ff9f1c');
      for (let k = 0; k < 3; k++) {
        const u = -2.2 + k * 1.7;
        b.quad(f(u, -1.5, 0.09), f(u + 1.1, 0, 0.09), f(u + 0.5, 0, 0.09), f(u - 0.6, -1.5, 0.09), '#fff6c2');
        b.quad(f(u - 0.6, 1.5, 0.09), f(u + 0.5, 0, 0.09), f(u + 1.1, 0, 0.09), f(u, 1.5, 0.09), '#fff6c2');
      }
    }
    group.add(b.mesh());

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
    gantry.position.set(s0.x, 0, s0.y);
    gantry.rotation.y = -Math.atan2(s0.ty, s0.tx);
    group.add(gantry);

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
      dummy.position.set(s.x, s.r * 0.4, s.y); dummy.scale.set(s.r, s.r * 0.75, s.r); dummy.rotation.set(0, s.k * 6, 0); dummy.updateMatrix();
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
        dummy.rotation.set(0, 0, 0); dummy.position.set(s.x, hgt / 2, s.y); dummy.scale.set(1, hgt, 1); dummy.updateMatrix(); cacti.setMatrixAt(i, dummy.matrix);
        dummy.position.set(s.x + 0.7, hgt * 0.6, s.y); dummy.scale.set(1, hgt * 0.4, 1); dummy.updateMatrix(); arms.setMatrixAt(i, dummy.matrix);
      });
      cacti.count = arms.count = kinds.b.length;
      group.add(cacti, arms);
    } else {
      const tops = new T.InstancedMesh(new T.ConeGeometry(1, 2.6, 7), mat(shade(tr.grass, -0.25), { flatShading: true }), Math.max(1, kinds.b.length));
      const trunks = new T.InstancedMesh(new T.CylinderGeometry(0.22, 0.3, 1, 6), mat('#6b4a2b'), Math.max(1, kinds.b.length));
      kinds.b.forEach((s, i) => {
        const k = s.r * 1.1;
        dummy.rotation.set(0, 0, 0);
        dummy.position.set(s.x, 1.2 * k + 1.3 * k, s.y); dummy.scale.set(k, k, k); dummy.updateMatrix(); tops.setMatrixAt(i, dummy.matrix);
        dummy.position.set(s.x, 0.6 * k, s.y); dummy.scale.set(k, 1.2 * k, k); dummy.updateMatrix(); trunks.setMatrixAt(i, dummy.matrix);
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

    r.scene.add(group);
    r.track = group;
    r.trackName = tr.name;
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
    const k = new T.Group();
    const body = new T.Mesh(new T.BoxGeometry(3.2, 0.7, 1.9), mat(p.color));
    body.position.y = 0.75;
    const nose = new T.Mesh(new T.BoxGeometry(0.8, 0.45, 1.5), mat(shade(p.color, -0.35)));
    nose.position.set(1.75, 0.62, 0);
    const spoiler = new T.Mesh(new T.BoxGeometry(0.4, 0.15, 2.1), mat(shade(p.color, -0.35)));
    spoiler.position.set(-1.6, 1.45, 0);
    const strut = new T.Mesh(new T.BoxGeometry(0.2, 0.5, 0.2), mat('#222'));
    strut.position.set(-1.6, 1.15, 0);
    k.add(body, nose, spoiler, strut);
    const wheelGeo = new T.CylinderGeometry(0.46, 0.46, 0.42, 12);
    const wheelMat = mat('#1b1b22');
    for (const [x, z] of [[1.05, 1.05], [1.05, -1.05], [-1.05, 1.05], [-1.05, -1.05]]) {
      const wh = new T.Mesh(wheelGeo, wheelMat);
      wh.rotation.x = Math.PI / 2;
      wh.position.set(x, 0.46, z);
      k.add(wh);
    }
    // Driver: a blob with eyes looking ahead.
    const head = new T.Mesh(new T.SphereGeometry(0.78, 16, 12), mat(shade(p.color, 0.35)));
    head.position.set(-0.3, 1.65, 0);
    k.add(head);
    for (const z of [-0.3, 0.3]) {
      const eye = new T.Mesh(new T.SphereGeometry(0.24, 10, 8), mat('#ffffff'));
      eye.position.set(0.32, 1.8, z);
      const pupil = new T.Mesh(new T.SphereGeometry(0.12, 8, 6), mat('#111111'));
      pupil.position.set(0.52, 1.8, z);
      k.add(eye, pupil);
    }
    const flame = new T.Mesh(new T.ConeGeometry(0.5, 1.8, 8), new T.MeshBasicMaterial({ color: 0xffa62b }));
    flame.rotation.z = Math.PI / 2;
    flame.position.set(-2.4, 0.75, 0);
    k.add(flame);
    const bubble = new T.Mesh(new T.SphereGeometry(2.4, 20, 14), new T.MeshBasicMaterial({ color: 0x8fd3ff, transparent: true, opacity: 0.22, depthWrite: false }));
    bubble.position.y = 1;
    bubble.visible = false;
    k.add(bubble);
    const shadow = new T.Mesh(new T.CircleGeometry(1.9, 16), new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28 }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.04;
    k.add(shadow);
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
    return { group: k, flame, bubble, label, marker, layer, name: p.name, mats, faded: false };
  }

  function pool(list, make, n) {
    while (list.length < n) { const m = make(); r.scene.add(m); list.push(m); }
    list.forEach((m, i) => { m.visible = i < n; });
    return list;
  }

  // ---------- per-frame scene update ----------
  function updateScene(t, dt) {
    if (r.trackName !== g.track.name) buildTrack();

    r.boxes.forEach((m, i) => {
      const b = g.track.boxes[i];
      m.visible = !!b && b.active;
      if (!m.visible) return;
      m.position.set(b.x, 1.6 + Math.sin(t * 3 + i) * 0.25, b.y);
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
      k.group.position.set(p.x, 0, p.y);
      k.group.rotation.y = -p.a;
      k.flame.visible = p.boostT > 0;
      k.bubble.visible = p.shieldT > 0;
      if (k.bubble.visible) k.bubble.material.opacity = p.shieldT < 2 ? 0.1 + 0.15 * (Math.sin(t * 20) > 0) : 0.22;
      if (k.flame.visible) k.flame.scale.set(1, 0.8 + Math.random() * 0.6, 1);
      k.label.position.set(p.x, 3.5, p.y);
      k.marker.position.set(p.x, 4.6 + Math.sin(t * 5) * 0.25, p.y);
      k.marker.rotation.y = t * 2;
    });
    for (const [id, k] of r.karts) if (!racing.has(id)) k.group.visible = k.label.visible = k.marker.visible = false;

    pool(r.hazards, () => {
      const m = new T.Mesh(new T.CylinderGeometry(2.2, 2.2, 0.06, 20), mat('#15151c'));
      return m;
    }, g.hazards.length).forEach((m, i) => { if (i < g.hazards.length) m.position.set(g.hazards[i].x, 0.08, g.hazards[i].y); });
    pool(r.bombs, () => {
      const grp = new T.Group();
      grp.add(new T.Mesh(new T.SphereGeometry(0.9, 14, 10), mat('#111111')));
      const spark = new T.Mesh(new T.SphereGeometry(0.3, 8, 6), new T.MeshBasicMaterial({ color: 0xffd23f }));
      spark.position.set(0, 1, 0);
      grp.add(spark);
      return grp;
    }, g.bombs.length).forEach((m, i) => { if (i < g.bombs.length) m.position.set(g.bombs[i].x, 0.9, g.bombs[i].y); });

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
      m.position.set(q.x, 1, q.y);
      m.rotation.y = -q.a;
      if (Math.random() < 0.8) parts.push({ x: q.x - Math.cos(q.a) * 1.2, y: q.y - Math.sin(q.a) * 1.2, h: 1, vx: 0, vy: 0, vh: 0.5, life: 0.4, max: 0.4, color: '#dddddd' });
    });
    pool(r.blasts, () => new T.Mesh(new T.SphereGeometry(1, 20, 12), new T.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.5, depthWrite: false })), g.blasts.length).forEach((m, i) => {
      const b = g.blasts[i];
      if (!b) return;
      const life = b.kind === 'shock' ? 0.6 : b.kind === 'bomb' ? 0.5 : 0.4;
      const grow = 0.3 + 0.7 * (1 - b.t / life);
      m.position.set(b.x, 0.5, b.y);
      m.scale.set(b.r * grow, b.kind === 'shock' ? 0.6 : b.r * grow * 0.7, b.r * grow);
      m.material.color.set(b.kind === 'shock' ? 0xb388ff : 0xffb347);
      m.material.opacity = 0.55 * (b.t / life);
    });

    // Particles.
    for (const q of parts) { q.x += q.vx * dt; q.y += q.vy * dt; q.h = Math.max(0.1, q.h + q.vh * dt); q.vh -= 9 * dt; q.life -= dt; }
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
      c = { cam: new T.PerspectiveCamera(70, 1, 0.3, 600), ha: p.a, x: p.x, y: p.y, h: 3.7 };
      r.cams.set(p.id, c);
    }
    // Follow the kart's heading smoothly; hold still while it spins out.
    if (p.spinT <= 0 && p.speed > -2) c.ha += angleDiff(p.a, c.ha) * (1 - Math.exp(-dt * 5));
    const fx = Math.cos(c.ha), fz = Math.sin(c.ha);
    const k = 1 - Math.exp(-dt * 12);
    c.x += (p.x - fx * 7 - c.x) * k;
    c.y += (p.y - fz * 7 - c.y) * k;
    c.cam.position.set(c.x, c.h, c.y);
    c.cam.lookAt(p.x + fx * 6, 1.2, p.y + fz * 6);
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
    cam.fov = Math.max(42, Math.min(80, v));
    cam.updateProjectionMatrix();
  }

  function overviewCam(t, lobby) {
    const cam = r.overview;
    if (lobby) {
      const a = t * 0.12;
      cam.position.set(WORLD_W / 2 + Math.sin(a) * 95, 60, WORLD_H / 2 + Math.cos(a) * 95);
    } else cam.position.set(WORLD_W / 2, 120, WORLD_H / 2 + 75);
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
      ctx.font = `900 ${Math.round(s * 0.16)}px system-ui, sans-serif`;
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
      // Big centre messages.
      let msg = '';
      if (p.spinT > 0) msg = 'SPIN OUT!';
      else if (p.wrongWay > 1.2 && Math.sin(t * 8) > -0.3) msg = '↺ WRONG WAY';
      else if (p.finished && g.phase === 'play') msg = `🏁 ${ordinal(p.place)}!`;
      if (msg) {
        ctx.font = `900 ${Math.round(s * 0.12)}px system-ui, sans-serif`; ctx.textAlign = 'center';
        ctx.lineWidth = Math.max(4, s * 0.02);
        ctx.strokeText(msg, c.x + c.w / 2, c.y + c.h * 0.42);
        ctx.fillStyle = p.spinT > 0 ? '#ffb347' : '#ffd23f';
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
      const size = `${W}x${H}`;
      if (r.size !== size) { r.renderer.setSize(W, H, false); r.size = size; }
      updateScene(t, dt);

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
        if (p) seeThrough(p, cam);
        setAspect(cam, c.w, c.h);
        r.renderer.setViewport(c.x, H - c.y - c.h, c.w, c.h);
        r.renderer.setScissor(c.x, H - c.y - c.h, c.w, c.h);
        r.renderer.render(r.scene, cam);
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
