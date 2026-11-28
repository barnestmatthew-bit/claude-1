// Paint Blasters on the TV: split-screen first-person views around fps-rules.js.
import * as F from './fps-rules.js?v=v11';
import { layout } from './race3d.js?v=v11';
import { esc, ordinal, shade } from '../fx.js?v=v11';

export const meta = {
  id: 'fps',
  name: 'Paint Blasters',
  emoji: '🎨',
  tagline: 'First-person paintball, split-screen',
  howto: 'Left thumb moves · drag on the right to look (or tap <b>📱 Aim</b> and point your phone) · hold the <b>trigger</b> to fire · 3 hits splats someone · first to 10 splats',
  button: 'FIRE',
  stick: 'fps',
  stickLabel: 'MOVE',
  stickHint: 'drag anywhere here',
  syncEvery: 1000,
};

export function create(api) {
  const g = F.createFps();
  const P = (id) => g.players.get(id);
  let lastFireSound = 0;
  const pressT = new Map(); // id -> time left on a single "press" shot (keyboard / volume key)

  function handle(events) {
    let sync = false;
    for (const e of events) {
      switch (e.type) {
        case 'tick': api.sfx.tick(); api.banner(`<div class="count">${e.n}</div>`, 900); break;
        case 'go': api.sfx.go(); api.banner('<div class="count go">GO!</div>', 700); sync = true; break;
        case 'fire': {
          const now = performance.now();
          if (now - lastFireSound > 60) { api.sfx.pew(e.triple); lastFireSound = now; }
          view.recoil(e.id);
          break;
        }
        case 'hit':
          api.sfx.splatHit();
          view.burst(e.x, e.y, e.z, P(e.by)?.color || '#fff', 10);
          api.toPhone(e.id, { t: 'buzz', ms: 70 });
          api.toPhone(e.by, { t: 'buzz', ms: 15 });
          sync = true;
          break;
        case 'deflect': view.burst(e.x, e.y, 1.2, '#8fd3ff', 6); break;
        case 'splat': {
          const p = P(e.id), by = P(e.by);
          api.sfx.splatKO();
          view.burst(e.x, e.y, 1, by?.color || '#fff', 40);
          api.popup(by ? `${by.name} splatted ${p.name}!` : `${p.name} got splatted!`, by?.color || p.color);
          if (by && e.streak >= 3) api.popup(`${by.name} is on a ${e.streak}-splat streak! 🔥`, by.color);
          api.toPhone(e.id, { t: 'buzz', ms: [150, 60, 250] });
          if (by) api.toPhone(e.by, { t: 'buzz', ms: [30, 40, 30] });
          sync = true;
          break;
        }
        case 'respawn': api.sfx.respawn(); sync = true; break;
        case 'pickup': api.sfx.power(); api.toPhone(e.id, { t: 'buzz', ms: 60 }); sync = true; break;
        case 'matchover': {
          const w = P(e.id);
          const rows = F.standings(g).map((p, i) => `<tr><td>${ordinal(i + 1)}</td><td><span class="dot" style="background:${p.color}"></span>${esc(p.name)}</td><td>${p.splats} splats</td><td class="muted">${p.deaths} times splatted</td></tr>`).join('');
          api.sfx.fanfare();
          api.banner(`<div class="big" style="color:${w.color}">🎨 ${esc(w.name)} wins!</div><table class="scores">${rows}</table><div class="sub">Tap PLAY AGAIN · new players can join now</div>`, 0, 'final');
          sync = true;
          break;
        }
      }
    }
    if (sync) api.sync();
  }

  const view = fpsView(g, api);

  return {
    meta,
    debugState: g,
    debugView: view,
    get phase() { return g.phase; },
    get matchWinner() { return g.matchWinner; },
    addPlayer: (id, name, color) => F.addPlayer(g, id, name, color),
    removePlayer: (id) => F.removePlayer(g, id),
    setConnected: (id, c) => F.setConnected(g, id, c),
    input(id, x, y, m = {}) {
      F.setInput(g, id, x, y, { lx: m.lx, ly: m.ly, f: m.f || pressT.get(id) > 0 });
    },
    // A single button press (keyboard, volume key, the TV's own pad): fire one burst.
    press(id) {
      const p = P(id);
      if (!p) return null;
      pressT.set(id, 0.12);
      p.fire = true;
      return null;
    },
    canStart: () => F.canStart(g),
    start() {
      if (!F.startMatch(g)) return false;
      api.banner(`<div class="big">Paint Blasters</div><div class="sub">First to ${F.WIN_SPLATS} splats · ${F.MATCH_TIME / 60} minutes</div>`, 1800);
      return true;
    },
    toLobby: () => F.backToLobby(g),
    update(dt) {
      for (const [id, t] of pressT) {
        const left = t - dt;
        if (left <= 0) { pressT.delete(id); const p = P(id); if (p) p.fire = false; } else pressT.set(id, left);
      }
      handle(F.step(g, dt));
    },
    draw: (ctx, W, H, t) => view.draw(ctx, W, H, t),
    dispose: () => view.dispose(),
    status(id) {
      const p = P(id);
      if (!p) return {};
      const score = `${p.splats} splat${p.splats === 1 ? '' : 's'}`;
      if (!p.inGame) return { score, badge: 'NEXT MATCH', overlay: { title: 'Next match', sub: "You'll join when this match ends." } };
      const pos = F.standings(g).indexOf(p) + 1;
      if (p.dead > 0) {
        const by = P(p.lastHitBy);
        return { score, badge: '🎨 SPLATTED', badgeClass: 'bad', overlay: { title: '🎨 Splatted!', sub: by ? `by ${by.name} · back in a moment` : 'Back in a moment' } };
      }
      const powers = `${p.rapid > 0 ? ' ⚡' : ''}${p.triple > 0 ? ' 🔱' : ''}`;
      return { score, badge: `${ordinal(pos)} · ❤ ${Math.max(0, Math.round(p.hp))}${powers}`, badgeClass: pos === 1 ? 'good' : '', overlay: null };
    },
  };
}

function fpsView(g, api) {
  let T = null, r = null, failed = '', lastT = 0, disposed = false;
  const parts = [];

  import('../vendor/three.module.min.js?v=v11')
    .then((m) => { T = m; if (disposed) return; try { init(); } catch (e) { failed = '3D graphics are not supported on this device.'; console.error(e); } })
    .catch(() => { failed = "Couldn't load the 3D engine. Check the internet connection."; });

  const mat = (color, extra = {}) => new T.MeshLambertMaterial({ color, ...extra });

  function tileTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = '#e9e4f5'; x.fillRect(0, 0, 128, 128);
    x.fillStyle = '#dcd5ee'; x.fillRect(0, 0, 64, 64); x.fillRect(64, 64, 64, 64);
    x.strokeStyle = 'rgba(80,70,120,0.18)'; x.lineWidth = 2; x.strokeRect(0, 0, 128, 128);
    const tex = new T.CanvasTexture(c);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(F.ARENA_W / 8, F.ARENA_H / 8);
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  function init() {
    const canvas = document.createElement('canvas');
    canvas.className = 'gl-view';
    const before = document.getElementById('game');
    before.parentNode.insertBefore(canvas, before);
    const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    const maxRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(maxRatio);
    renderer.setScissorTest(true);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    const scene = new T.Scene();
    scene.background = new T.Color('#bfe3ff');
    scene.fog = new T.Fog('#bfe3ff', 90, 220);
    scene.add(new T.HemisphereLight(0xffffff, 0x8a80b0, 1.8));
    const sun = new T.DirectionalLight(0xfff4e0, 2.2);
    sun.position.set(F.ARENA_W / 2 - 40, 90, F.ARENA_H / 2 - 50);
    sun.target.position.set(F.ARENA_W / 2, 0, F.ARENA_H / 2);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 60, bottom: -60, near: 10, far: 250 });
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    scene.add(sun, sun.target);

    // Floor, and grass beyond the arena.
    const floor = new T.Mesh(new T.PlaneGeometry(F.ARENA_W, F.ARENA_H), new T.MeshLambertMaterial({ map: tileTexture() }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(F.ARENA_W / 2, 0, F.ARENA_H / 2);
    floor.receiveShadow = true;
    const outside = new T.Mesh(new T.RingGeometry(80, 600, 48), mat('#7fc46a'));
    outside.rotation.x = -Math.PI / 2; outside.position.set(F.ARENA_W / 2, -0.05, F.ARENA_H / 2);
    scene.add(floor, outside);
    // Boxes: outer walls, the tower, cover.
    const palette = ['#ff8fab', '#8ecdf7', '#ffd166', '#9be7b0', '#c7a6ff', '#ffb38a'];
    F.BOXES.forEach((b, i) => {
      const w = b.x1 - b.x0, d = b.y1 - b.y0;
      const outer = i < 4;
      const m = new T.Mesh(new T.BoxGeometry(w, b.h, d), mat(outer ? '#f2eefa' : b.h > 4 ? '#ffffff' : palette[i % palette.length]));
      m.position.set((b.x0 + b.x1) / 2, b.h / 2, (b.y0 + b.y1) / 2);
      m.castShadow = m.receiveShadow = true;
      scene.add(m);
      if (!outer && b.h < 2) { // crate edge trim
        const trim = new T.Mesh(new T.BoxGeometry(w + 0.08, 0.15, d + 0.08), mat(shade(palette[i % palette.length], -0.3)));
        trim.position.set((b.x0 + b.x1) / 2, b.h, (b.y0 + b.y1) / 2);
        scene.add(trim);
      }
    });

    // Paint splats: one instanced mesh of discs, each turned to face out of the surface it hit.
    const maxSplats = 420;
    const splatMesh = new T.InstancedMesh(new T.CircleGeometry(1, 14), new T.MeshLambertMaterial({ transparent: true, opacity: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), maxSplats);
    splatMesh.count = 0;
    splatMesh.frustumCulled = false;
    scene.add(splatMesh);

    // Particles (paint spray).
    const maxParts = 600;
    const pgeo = new T.BufferGeometry();
    pgeo.setAttribute('position', new T.BufferAttribute(new Float32Array(maxParts * 3), 3));
    pgeo.setAttribute('color', new T.BufferAttribute(new Float32Array(maxParts * 3), 3));
    const points = new T.Points(pgeo, new T.PointsMaterial({ size: 0.25, vertexColors: true }));
    points.frustumCulled = false;
    scene.add(points);

    r = {
      canvas, renderer, scene, splatMesh, maxSplats, splatsShown: 0, points, maxParts,
      bodies: new Map(), cams: new Map(), balls: [], pickups: [],
      overview: new T.PerspectiveCamera(50, 16 / 9, 1, 600), size: '', hud: new Map(),
    };
    // Pickups: lightning (rapid), three balls (triple), a cross (heal).
    for (const q of g.pickups) {
      const grp = new T.Group();
      const glow = new T.MeshBasicMaterial({ color: q.kind === 'heal' ? 0xff4d6d : q.kind === 'rapid' ? 0xffd23f : 0x3fa7ff });
      if (q.kind === 'heal') { grp.add(new T.Mesh(new T.BoxGeometry(0.9, 0.3, 0.3), glow), new T.Mesh(new T.BoxGeometry(0.3, 0.9, 0.3), glow)); }
      if (q.kind === 'rapid') grp.add(new T.Mesh(new T.OctahedronGeometry(0.45), glow));
      if (q.kind === 'triple') for (const k of [-1, 0, 1]) { const s = new T.Mesh(new T.SphereGeometry(0.2, 10, 8), glow); s.position.x = k * 0.35; grp.add(s); }
      const base = new T.Mesh(new T.CylinderGeometry(0.8, 0.9, 0.12, 20), mat('#30323a'));
      base.position.y = -0.95;
      grp.add(base);
      grp.position.set(q.x, 1.1, q.y);
      scene.add(grp);
      r.pickups.push(grp);
    }
  }

  // A blob character with a blaster. Its body is hidden from its own camera.
  function makeBody(p, slot) {
    const layer = 1 + (slot % 15);
    const grp = new T.Group();
    const body = new T.Mesh(new T.CapsuleGeometry(0.55, 0.7, 6, 14), mat(p.color));
    body.position.y = 0.95;
    const eyes = new T.Group();
    for (const z of [-0.2, 0.2]) {
      const w = new T.Mesh(new T.SphereGeometry(0.16, 10, 8), mat('#ffffff')); w.position.set(0.48, 1.45, z);
      const k = new T.Mesh(new T.SphereGeometry(0.08, 8, 6), mat('#111111')); k.position.set(0.6, 1.45, z);
      eyes.add(w, k);
    }
    const gun = new T.Mesh(new T.BoxGeometry(0.9, 0.22, 0.22), mat('#30323a'));
    gun.position.set(0.55, 1.0, 0.35);
    const tank = new T.Mesh(new T.SphereGeometry(0.2, 10, 8), mat(p.color));
    tank.position.set(0.35, 1.2, 0.35);
    grp.add(body, eyes, gun, tank);
    grp.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.layers.set(layer); } });
    r.scene.add(grp);
    // Name tag.
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const x = c.getContext('2d');
    x.font = '800 40px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 8; x.lineJoin = 'round'; x.strokeStyle = 'rgba(0,0,0,0.75)'; x.strokeText(p.name, 128, 34);
    x.fillStyle = p.color; x.fillText(p.name, 128, 34);
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
    const label = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true }));
    label.scale.set(2.6, 0.65, 1);
    label.layers.set(layer);
    r.scene.add(label);
    // First-person blaster for this player's own camera only.
    const cam = new T.PerspectiveCamera(75, 1, 0.05, 400);
    const fp = new T.Group();
    const barrel = new T.Mesh(new T.BoxGeometry(0.07, 0.07, 0.55), mat('#30323a'));
    barrel.position.set(0, 0, -0.3);
    const tip = new T.Mesh(new T.CylinderGeometry(0.045, 0.045, 0.06, 10).rotateX(Math.PI / 2), mat(p.color));
    tip.position.set(0, 0, -0.6);
    const hopper = new T.Mesh(new T.SphereGeometry(0.075, 12, 10), mat(p.color));
    hopper.position.set(0, 0.085, -0.12);
    const grip = new T.Mesh(new T.BoxGeometry(0.05, 0.13, 0.06), mat('#1b1b22'));
    grip.position.set(0, -0.09, 0);
    fp.add(barrel, tip, hopper, grip);
    fp.position.set(0.2, -0.2, -0.45);
    fp.traverse((o) => { if (o.isMesh) o.layers.set(16 + (slot % 15)); });
    cam.add(fp);
    r.scene.add(cam);
    return { grp, label, cam, fp, layer, gunLayer: 16 + (slot % 15), name: p.name, recoil: 0, bob: 0 };
  }

  function burst(x, y, z, color, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 5;
      parts.push({ x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: 1 + Math.random() * 5, life: 0.6 + Math.random() * 0.4, color });
    }
  }

  function update(t, dt) {
    // Bodies.
    const seen = new Set();
    g.order.forEach((id, slot) => {
      const p = g.players.get(id);
      if (!p || !p.inGame) return;
      seen.add(id);
      let b = r.bodies.get(id);
      if (!b || b.name !== p.name) { if (b) r.scene.remove(b.grp, b.label, b.cam); b = makeBody(p, slot); r.bodies.set(id, b); }
      const alive = p.dead <= 0;
      b.grp.visible = b.label.visible = alive;
      const moving = Math.hypot(p.vx, p.vy);
      b.bob += moving * dt * 1.2;
      b.grp.position.set(p.x, Math.abs(Math.sin(b.bob)) * 0.08, p.y);
      b.grp.rotation.y = -p.yaw;
      // Blink while untouchable after respawning.
      b.grp.visible = alive && !(p.safe > 0 && Math.sin(t * 25) > 0.3);
      b.label.position.set(p.x, 2.35, p.y);
      b.recoil = Math.max(0, b.recoil - dt * 8);
      b.fp.position.set(0.2, -0.2 + Math.sin(b.bob * 2) * 0.012, -0.45 + b.recoil * 0.06);
    });
    for (const [id, b] of r.bodies) if (!seen.has(id)) { b.grp.visible = b.label.visible = false; }

    // Paintballs.
    while (r.balls.length < g.balls.length) {
      const m = new T.Mesh(new T.SphereGeometry(0.16, 10, 8), new T.MeshBasicMaterial({ color: 0xffffff }));
      r.scene.add(m); r.balls.push(m);
    }
    r.balls.forEach((m, i) => {
      const b = g.balls[i];
      m.visible = !!b;
      if (b) { m.position.set(b.x, b.z, b.y); m.material.color.set(b.color); }
    });

    // New paint splats.
    if (g.splats.length < r.splatsShown) r.splatsShown = 0; // a new match cleared them
    const dummy = r.dummy || (r.dummy = new T.Object3D());
    const tmpColor = new T.Color();
    for (let i = r.splatsShown; i < g.splats.length; i++) {
      const s = g.splats[i], slot = i % r.maxSplats;
      dummy.position.set(s.x, s.z, s.y);
      dummy.lookAt(s.x + s.nx, s.z + s.nz, s.y + s.ny);
      const k = s.r * (0.8 + ((i * 7919) % 100) / 250);
      dummy.scale.set(k, k, k);
      dummy.updateMatrix();
      r.splatMesh.setMatrixAt(slot, dummy.matrix);
      r.splatMesh.setColorAt(slot, tmpColor.set(s.color));
    }
    if (g.splats.length !== r.splatsShown) {
      r.splatsShown = g.splats.length;
      r.splatMesh.count = Math.min(r.maxSplats, g.splats.length);
      r.splatMesh.instanceMatrix.needsUpdate = true;
      if (r.splatMesh.instanceColor) r.splatMesh.instanceColor.needsUpdate = true;
    }

    // Pickups bob and spin; hidden while respawning.
    r.pickups.forEach((m, i) => {
      const q = g.pickups[i];
      m.visible = q.active;
      m.rotation.y = t * 2;
      m.children.forEach((c, k) => { if (k < m.children.length - 1) c.position.y = Math.sin(t * 3 + i) * 0.15; });
    });

    // Paint spray.
    for (const q of parts) { q.x += q.vx * dt; q.y += q.vy * dt; q.z = Math.max(0.05, q.z + q.vz * dt); q.vz -= 14 * dt; q.life -= dt; }
    for (let i = parts.length - 1; i >= 0; i--) if (parts[i].life <= 0) parts.splice(i, 1);
    while (parts.length > r.maxParts) parts.shift();
    const pos = r.points.geometry.attributes.position, col = r.points.geometry.attributes.color, c = new T.Color();
    parts.forEach((q, i) => { pos.setXYZ(i, q.x, q.z, q.y); c.set(q.color); col.setXYZ(i, c.r, c.g, c.b); });
    pos.needsUpdate = col.needsUpdate = true;
    r.points.geometry.setDrawRange(0, parts.length);
  }

  // Your eyes; when splatted, float up and look down at where you fell.
  function eyeCam(p, b, dt) {
    const cam = b.cam;
    if (p.dead > 0) {
      const up = Math.min(1, (3 - p.dead) / 1.2);
      cam.position.set(p.x - Math.cos(p.yaw) * 3 * up, F.EYE + up * 5, p.y - Math.sin(p.yaw) * 3 * up);
      cam.lookAt(p.x, 0.5, p.y);
      return cam;
    }
    cam.position.set(p.x, F.EYE + Math.abs(Math.sin(b.bob)) * 0.06, p.y);
    const cp = Math.cos(p.pitch);
    cam.lookAt(p.x + Math.cos(p.yaw) * cp, F.EYE + Math.sin(p.pitch), p.y + Math.sin(p.yaw) * cp);
    void dt;
    return cam;
  }

  function hud(ctx, cells, players, W, H, t) {
    const order = F.standings(g);
    players.forEach((p, i) => {
      const c = cells[i], s = Math.min(c.w, c.h), cx = c.x + c.w / 2, cy = c.y + c.h / 2;
      const hs = r.hud.get(p.id) || { hp: p.hp };
      r.hud.set(p.id, hs);
      // Damage flash: the edges go red.
      if (p.hurt > 0) {
        const grad = ctx.createRadialGradient(cx, cy, s * 0.25, cx, cy, Math.max(c.w, c.h) * 0.7);
        grad.addColorStop(0, 'rgba(255,0,60,0)'); grad.addColorStop(1, `rgba(255,0,60,${p.hurt * 0.55})`);
        ctx.fillStyle = grad; ctx.fillRect(c.x, c.y, c.w, c.h);
      }
      ctx.lineJoin = 'round';
      if (p.dead <= 0) {
        // Crosshair, and an X when your shot lands.
        ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = Math.max(2, s * 0.005);
        const k = s * 0.022;
        ctx.beginPath();
        ctx.moveTo(cx - k * 1.6, cy); ctx.lineTo(cx - k * 0.5, cy); ctx.moveTo(cx + k * 0.5, cy); ctx.lineTo(cx + k * 1.6, cy);
        ctx.moveTo(cx, cy - k * 1.6); ctx.lineTo(cx, cy - k * 0.5); ctx.moveTo(cx, cy + k * 0.5); ctx.lineTo(cx, cy + k * 1.6);
        ctx.stroke();
        if (p.hitMark > 0) {
          ctx.strokeStyle = `rgba(255,255,255,${p.hitMark})`; ctx.lineWidth = Math.max(3, s * 0.008);
          ctx.beginPath(); ctx.moveTo(cx - k, cy - k); ctx.lineTo(cx + k, cy + k); ctx.moveTo(cx + k, cy - k); ctx.lineTo(cx - k, cy + k); ctx.stroke();
        }
      }
      const pad = s * 0.035, left = c.x === 0, top = c.y === 0;
      const ox = left ? c.x + pad : c.x + c.w - pad;
      ctx.textAlign = left ? 'left' : 'right';
      // Place + splats.
      const pos = order.indexOf(p) + 1;
      ctx.font = `900 ${Math.round(s * 0.11)}px system-ui, sans-serif`;
      ctx.lineWidth = Math.max(3, s * 0.012); ctx.strokeStyle = 'rgba(0,0,0,0.65)';
      const ty = top ? c.y + pad + s * 0.1 : c.y + c.h - pad - s * 0.13;
      ctx.strokeText(ordinal(pos), ox, ty); ctx.fillStyle = p.color; ctx.fillText(ordinal(pos), ox, ty);
      ctx.font = `800 ${Math.round(s * 0.05)}px system-ui, sans-serif`;
      const sl = `${p.splats} / ${F.WIN_SPLATS} splats`;
      ctx.strokeText(sl, ox, ty + s * 0.065); ctx.fillStyle = '#fff'; ctx.fillText(sl, ox, ty + s * 0.065);
      // Health bar (and power-up icons) along the inner edge.
      const bw = s * 0.36, bh = s * 0.035, bx = left ? c.x + pad : c.x + c.w - pad - bw, by = top ? c.y + c.h - pad - bh : c.y + pad;
      hs.hp += (p.hp - hs.hp) * 0.2;
      ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, bh / 2); ctx.fill();
      const f = Math.max(0, hs.hp) / F.MAX_HP;
      ctx.fillStyle = f > 0.5 ? '#3ddc97' : f > 0.25 ? '#ffd23f' : '#ff4d6d';
      if (f > 0) { ctx.beginPath(); ctx.roundRect(bx, by, bw * f, bh, bh / 2); ctx.fill(); }
      ctx.font = `800 ${Math.round(s * 0.04)}px system-ui, sans-serif`;
      const pw = `${p.rapid > 0 ? `⚡${Math.ceil(p.rapid)} ` : ''}${p.triple > 0 ? `🔱${Math.ceil(p.triple)}` : ''}`;
      if (pw) { ctx.fillStyle = '#fff'; ctx.fillText(pw, ox, top ? by - s * 0.02 : by + bh + s * 0.05); }
      // Name, under the splat count (away from the middle of the TV).
      ctx.font = `800 ${Math.round(s * 0.045)}px system-ui, sans-serif`;
      ctx.fillStyle = p.color;
      ctx.strokeText(p.name, ox, ty + s * 0.125); ctx.fillText(p.name, ox, ty + s * 0.125);
      // Splatted.
      if (p.dead > 0) {
        const by2 = g.players.get(p.lastHitBy);
        ctx.textAlign = 'center';
        ctx.font = `900 ${Math.round(s * 0.11)}px system-ui, sans-serif`;
        ctx.strokeText('SPLATTED!', cx, cy); ctx.fillStyle = by2?.color || '#ff4d6d'; ctx.fillText('SPLATTED!', cx, cy);
        ctx.font = `800 ${Math.round(s * 0.05)}px system-ui, sans-serif`;
        const sub = `${by2 ? `by ${by2.name} · ` : ''}back in ${Math.ceil(p.dead)}`;
        ctx.strokeText(sub, cx, cy + s * 0.08); ctx.fillStyle = '#fff'; ctx.fillText(sub, cx, cy + s * 0.08);
      }
    });
    // Dividers.
    ctx.fillStyle = '#0b0a18';
    for (const c of cells) { if (c.x > 0) ctx.fillRect(c.x - 2, c.y, 4, c.h); if (c.y > 0) ctx.fillRect(c.x, c.y - 2, c.w, 4); }
    // Clock and leader, top centre.
    if (g.phase === 'play' || g.phase === 'countdown') {
      const left = Math.max(0, F.MATCH_TIME - g.time), mm = Math.floor(left / 60), ss = String(Math.floor(left % 60)).padStart(2, '0');
      const lead = order[0];
      const text = `${mm}:${ss}${lead && lead.splats ? ` · ${lead.name} leads with ${lead.splats}` : ''}`;
      ctx.font = `800 ${Math.round(Math.min(W, H) * 0.03)}px system-ui, sans-serif`;
      const w2 = ctx.measureText(text).width + 24;
      ctx.fillStyle = '#16142c'; ctx.beginPath(); ctx.roundRect(W / 2 - w2 / 2, 6, w2, Math.min(W, H) * 0.05, 10); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(text, W / 2, 6 + Math.min(W, H) * 0.036);
    }
  }

  return {
    burst: (x, y, z, color, n) => burst(x, y, z, color, n),
    recoil(id) { const b = r?.bodies.get(id); if (b) b.recoil = 1; },
    get debug() { return r; },
    draw(ctx, W, H, t) {
      const dt = Math.min(0.05, Math.max(0, t - lastT));
      lastT = t;
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx.restore();
      if (!r) {
        ctx.fillStyle = '#0d0b1e'; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = `800 ${Math.round(H * 0.04)}px system-ui, sans-serif`;
        ctx.fillText(failed || 'Loading 3D…', W / 2, H / 2);
        return;
      }
      const size = `${W}x${H}`;
      if (r.size !== size) { r.renderer.setSize(W, H, false); r.size = size; }
      update(t, dt);
      r.renderer.shadowMap.needsUpdate = true;
      const lobby = g.phase === 'lobby';
      const players = lobby ? [] : g.order.map((id) => g.players.get(id)).filter((p) => p && p.inGame);
      const cells = players.length ? layout(players.length, W, H) : [{ x: 0, y: 0, w: W, h: H }];
      cells.forEach((c, i) => {
        const p = players[i];
        let cam;
        if (p) {
          const b = r.bodies.get(p.id);
          cam = eyeCam(p, b, dt);
          cam.layers.enableAll();
          for (let l = 16; l <= 30; l++) cam.layers.disable(l);
          if (p.dead <= 0) cam.layers.disable(b.layer); // don't see the inside of your own head
          cam.layers.enable(b.gunLayer);
          if (p.dead > 0) cam.layers.disable(b.gunLayer);
        } else {
          cam = r.overview;
          const a = t * 0.1;
          cam.position.set(F.ARENA_W / 2 + Math.sin(a) * 95, 70, F.ARENA_H / 2 + Math.cos(a) * 95);
          cam.lookAt(F.ARENA_W / 2, 0, F.ARENA_H / 2);
          cam.layers.enableAll();
          for (let l = 16; l <= 30; l++) cam.layers.disable(l);
        }
        cam.aspect = c.w / c.h;
        const v = (2 * Math.atan(Math.tan((95 * Math.PI) / 360) / cam.aspect) * 180) / Math.PI;
        cam.fov = p ? Math.max(50, Math.min(85, v)) : 50;
        cam.updateProjectionMatrix();
        r.renderer.setViewport(c.x, H - c.y - c.h, c.w, c.h);
        r.renderer.setScissor(c.x, H - c.y - c.h, c.w, c.h);
        r.renderer.render(r.scene, cam);
      });
      if (players.length) hud(ctx, cells, players, W, H, t);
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
