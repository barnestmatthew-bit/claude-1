// Apex GT 3D view. Draws the race from a race-like object `src` (the TV's real
// race, or a phone's predicted mirror of it).
//
// Built for looks per unit of work:
//  - image-based lighting: the sky is rendered once into a reflection map, so
//    the paint, glass and wheels pick up real-looking reflections for free;
//  - few draw calls: the circuit is merged into ~25 sections (each one draw,
//    only the visible ones drawn), trees, wheels and shadows are instanced,
//    each car is 4 draws; no real-time shadow maps (soft blob shadows);
//  - real-time sun shadows only where they count (cars, on one-view screens),
//    soft blob shadows elsewhere; light glows as one batch of sprites;
//  - no post-processing passes: filmic tone mapping and a CSS vignette;
//  - resolution adapts to keep the frame rate up.
//
// opts.viewer: draw only this player's view (a phone). Otherwise the TV draws
// a split screen for opts.splitIds() players, or a TV-broadcast view.

import { CAR } from './gt-physics.js';
import { THEMES, CURB_W, BARRIER_H, barrierLine } from './gt-tracks.js';

const ord = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const fmtTime = (s) => {
  if (!s || s < 0) return '--:--.---';
  const m = Math.floor(s / 60), r = s - m * 60;
  return `${m}:${r < 10 ? '0' : ''}${r.toFixed(3)}`;
};

// Screen cells for a split screen of n views.
export function layout(n, W, H) {
  const [cols, rows] = n <= 1 ? [1, 1] : n === 2 ? [1, 2] : n <= 4 ? [2, 2] : n <= 6 ? [3, 2] : [4, 2];
  const cells = [];
  for (let i = 0; i < cols * rows; i++) { // spare cells (e.g. 3 players) show the TV broadcast
    const c = i % cols, r = Math.floor(i / cols);
    const x = Math.round((c * W) / cols), y = Math.round((r * H) / rows);
    cells.push({ x, y, w: Math.round(((c + 1) * W) / cols) - x, h: Math.round(((r + 1) * H) / rows) - y });
  }
  return cells;
}

export function gtView(src, opts = {}) {
  let T = null, r = null, failed = '', disposed = false;
  const phone = opts.viewer != null;
  const parts = [];

  import('../vendor/three.module.min.js')
    .then((m) => { T = m; if (disposed) return; try { init(); loadAssets(); } catch (e) { failed = '3D graphics are not supported on this device.'; console.error(e); } })
    .catch(() => { failed = "Couldn't load the 3D engine. Check the internet connection."; });

  // ---------- setup ----------
  function init() {
    const canvas = document.createElement('canvas');
    canvas.className = 'gl-view gt-view';
    const before = opts.before || document.getElementById('game');
    before.parentNode.insertBefore(canvas, before);
    const mobile = phone || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
    const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    const maxRatio = Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 1.75);
    renderer.setPixelRatio(maxRatio);
    renderer.setScissorTest(true);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    // Sun shadows: cars cast them onto the track. Only for single-view screens
    // (a phone, or the TV's broadcast view); dropped first if frames run slow.
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    const scene = new T.Scene();
    const hemi = new T.HemisphereLight(0xffffff, 0x445533, 0.5);
    const sun = new T.DirectionalLight(0xffffff, 2.4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 400 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.04;
    scene.add(hemi, sun, sun.target);
    r = {
      canvas, renderer, scene, hemi, sun, mobile,
      ratio: maxRatio, maxRatio, frameTimes: [], size: '',
      cams: new Map(), cars: new Map(), trackKey: null,
      camMode: 0, bcast: { cam: 0, focus: null, focusT: 0, pos: null, look: null },
      chase: new T.PerspectiveCamera(60, 16 / 9, 0.3, 3200),
      wheelGeo: wheelGeometry(),
      shadowsOk: true, sunDir: new T.Vector3(0, 1, 0),
    };
    // Shared car parts.
    r.carGeo = carGeometry();
    r.glass = new T.MeshStandardMaterial({ color: 0x0a0e14, metalness: 0.9, roughness: 0.06 });
    r.trim = new T.MeshStandardMaterial({ color: 0x15161a, metalness: 0.3, roughness: 0.55 });
    r.wheels = new T.InstancedMesh(r.wheelGeo, new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.6, roughness: 0.4 }), 32);
    r.wheels.count = 0; r.wheels.frustumCulled = false; r.wheels.castShadow = true;
    r.shadows = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, color: 0x000000, opacity: 0.45 }), 8);
    r.shadows.count = 0; r.shadows.frustumCulled = false; r.shadows.renderOrder = 1;
    scene.add(r.wheels, r.shadows);
    initParticles();
    initSkids();
    initGlows();
    if (/[?&]debug/.test(location.search)) globalThis.__gtR = r; // for automated checks
    r.cockpit = cockpitMesh();
    r.cockpit.visible = false;
    scene.add(r.cockpit);
  }

  // Brake lights, headlights and the like: one batch of soft additive sprites.
  function initGlows() {
    const max = 48;
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(max * 3), 3));
    geo.setAttribute('color', new T.BufferAttribute(new Float32Array(max * 3), 3));
    const tex = canvasTex(64, 64, (x, w) => {
      const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, w, w);
    }, false);
    r.glows = new T.Points(geo, new T.PointsMaterial({ size: 1.1, map: tex, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }));
    r.glows.frustumCulled = false;
    r.glows.renderOrder = 3;
    r.scene.add(r.glows);
    r.maxGlows = max;
  }

  // Inside the car for the cockpit camera: dashboard, dials, steering wheel, pillars, mirror.
  function cockpitMesh() {
    const g = new T.Group();
    const dark = new T.MeshStandardMaterial({ color: 0x17181c, roughness: 0.8, metalness: 0.1 });
    const dash = new T.Mesh(merge([
      { geo: new T.BoxGeometry(0.55, 0.16, 1.62), matrix: M4(0.62, 0.86, 0), color: '#1b1c21' },
      { geo: new T.BoxGeometry(0.2, 0.12, 0.42), matrix: M4(0.46, 0.96, -0.38, 0, 0.5), color: '#101114' },   // binnacle
      { geo: new T.BoxGeometry(0.06, 0.6, 0.08), matrix: M4(0.72, 1.08, 0.78, 0, -0.65), color: '#1b1c21' }, // A-pillars
      { geo: new T.BoxGeometry(0.06, 0.6, 0.08), matrix: M4(0.72, 1.08, -0.78, 0, -0.65), color: '#1b1c21' },
      { geo: new T.BoxGeometry(1.2, 0.05, 1.5), matrix: M4(-0.1, 1.24, 0), color: '#222328' },                // roof lining
      { geo: new T.BoxGeometry(0.04, 0.07, 0.26), matrix: M4(0.5, 1.17, 0), color: '#2a2b30' },              // mirror
    ]), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
    g.add(dash);
    // Dials glow a little.
    const dials = new T.Mesh(merge([
      { geo: new T.CircleGeometry(0.05, 20), matrix: M4(0.36, 0.97, -0.47, -Math.PI / 2, 0, 0).multiply(new T.Matrix4().makeRotationY(-Math.PI / 2)), color: '#ffffff' },
      { geo: new T.CircleGeometry(0.05, 20), matrix: M4(0.36, 0.97, -0.3, -Math.PI / 2, 0, 0).multiply(new T.Matrix4().makeRotationY(-Math.PI / 2)), color: '#ffffff' },
    ]), new T.MeshBasicMaterial({ vertexColors: true, color: 0x8fd3ff, toneMapped: false }));
    g.add(dials);
    const wheel = new T.Group();
    wheel.add(new T.Mesh(new T.TorusGeometry(0.17, 0.022, 8, 28).rotateY(Math.PI / 2), dark));
    wheel.add(new T.Mesh(new T.BoxGeometry(0.02, 0.03, 0.3), dark));
    wheel.add(new T.Mesh(new T.BoxGeometry(0.02, 0.17, 0.03).translate(0, -0.085, 0), dark));
    wheel.position.set(0.28, 0.93, -0.38);
    wheel.rotation.z = -0.35;
    const tilt = new T.Group();
    tilt.add(wheel);
    g.add(tilt);
    g.userData.wheel = wheel;
    return g;
  }

  // ---------- detailed assets (loaded in the background) ----------
  // Car models made in Blender (tools/make_cars.py): three body styles plus a
  // detailed wheel; and photographed skies (CC0, from Poly Haven) for lighting
  // and reflections. Until they arrive the simple built-in shapes stand in.
  const STYLE_WHEELS = { gt: [1.45, -1.42], super: [1.45, -1.45], touring: [1.45, -1.40] };
  const STYLES = Object.keys(STYLE_WHEELS);
  const ENV_FOR = { coast: 'park', alpine: 'sky', desert: 'sunset' };
  async function loadAssets() {
    try {
      const [{ GLTFLoader }, { MeshoptDecoder }, { EXRLoader }] = await Promise.all([
        import('../vendor/addons/GLTFLoader.js'), import('../vendor/addons/meshopt_decoder.module.js'), import('../vendor/addons/EXRLoader.js'),
      ]);
      if (!r) return;
      r.exr = new EXRLoader();
      if (r.trackKey) loadEnv(); // the circuit was built before the loader arrived
      const gl = new GLTFLoader();
      gl.setMeshoptDecoder(MeshoptDecoder);
      const url = (f) => new URL(`../assets/cars/${f}`, import.meta.url).href;
      const [wheel, ...bodies] = await Promise.all([gl.loadAsync(url('wheel.glb')), ...STYLES.map((st) => gl.loadAsync(url(`car-${st}.glb`)))]);
      if (!r) return;
      // The wheel: one instanced mesh per material, all sharing the same per-wheel matrices.
      wheel.scene.updateMatrixWorld(true);
      const partsW = [];
      wheel.scene.traverse((o) => {
        if (!o.isMesh) return;
        const im = new T.InstancedMesh(o.geometry.clone().applyMatrix4(o.matrixWorld), o.material, 32);
        im.count = 0; im.frustumCulled = false; im.castShadow = true;
        partsW.push(im);
        r.scene.add(im);
      });
      r.wheelParts = partsW;
      r.wheels.visible = false;
      r.models = Object.fromEntries(STYLES.map((st, i) => [st, bodies[i].scene]));
      loadTextures();
      setupPost();
      // Swap every car over to its detailed model.
      for (const k of r.cars.values()) r.scene.remove(k.group);
      r.cars.clear();
    } catch (e) { console.warn('Detailed car models unavailable, using simple ones.', e); }
  }
  // Surface textures (tools/make_textures.py): colour detail, bumps and shine for each surface.
  const TEXSETS = ['asphalt', 'gravel', 'concrete', 'grass', 'sand'];
  function loadTextures() {
    const tl = new T.TextureLoader();
    const aniso = Math.min(r.mobile ? 4 : 8, r.renderer.capabilities.getMaxAnisotropy());
    const url = (f) => new URL(`../assets/tex/${f}.jpg`, import.meta.url).href;
    r.tex = {};
    let left = TEXSETS.length * 3;
    for (const name of TEXSETS) {
      const set = r.tex[name] = {};
      for (const kind of ['albedo', 'normal', 'rough']) {
        tl.load(url(`${name}-${kind}`), (tex) => {
          tex.wrapS = tex.wrapT = T.RepeatWrapping;
          tex.anisotropy = aniso;
          if (kind === 'albedo') tex.colorSpace = T.SRGBColorSpace;
          set[kind] = tex;
          if (--left === 0) applyTextures();
        }, undefined, () => { if (--left === 0) applyTextures(); });
      }
    }
  }
  function applyTextures() {
    if (!r?.tex || !r.mats) return;
    const put = (m, name, normalScale) => {
      const t = r.tex[name];
      if (!m || !t || !t.albedo) return;
      m.map = t.albedo; m.normalMap = t.normal || null; m.roughnessMap = t.rough || null;
      m.roughness = 1; m.normalScale = new T.Vector2(normalScale, normalScale);
      m.needsUpdate = true;
    };
    put(r.mats.road, 'asphalt', 0.7);
    put(r.mats.gravel, 'gravel', 1.0);
    put(r.mats.wall, 'concrete', 0.6);
    put(r.mats.ground, r.mats.groundTex, 0.9);
  }

  // The finishing pass, like a camera: anti-aliasing (MSAA), ambient
  // occlusion (contact shadows, on the TV's single view), bloom (bright
  // lights and the sun glow), filmic "AgX" tone mapping, and a soft vignette.
  // Phones get MSAA, a lighter bloom and the tone mapping.
  async function setupPost() {
    try {
      const PP = await import('../vendor/addons/postfx.js');
      if (!r) return;
      const renderer = r.renderer;
      const composer = new PP.EffectComposer(renderer, { frameBufferType: T.HalfFloatType, multisampling: Math.min(4, renderer.capabilities.maxSamples || 0) });
      // Our own first pass: draws every view (split screen) into the composer's buffer.
      class ViewsPass extends PP.Pass {
        constructor() { super('ViewsPass'); this.needsSwap = false; this.views = []; }
        render(rd, inputBuffer) {
          const pr = rd.getPixelRatio(), H2 = inputBuffer.height / pr;
          rd.setRenderTarget(inputBuffer);
          inputBuffer.scissorTest = true;
          for (const v of this.views) {
            const vx = v.cell.x * pr, vy = (H2 - v.cell.y - v.cell.h) * pr, vw = v.cell.w * pr, vh = v.cell.h * pr;
            inputBuffer.viewport.set(vx, vy, vw, vh);
            inputBuffer.scissor.set(vx, vy, vw, vh);
            rd.setRenderTarget(inputBuffer);
            v.before?.();
            rd.render(r.scene, v.cam);
          }
          inputBuffer.scissorTest = false;
          inputBuffer.viewport.set(0, 0, inputBuffer.width, inputBuffer.height);
          inputBuffer.scissor.set(0, 0, inputBuffer.width, inputBuffer.height);
        }
      }
      const views = new ViewsPass();
      composer.addPass(views);
      let ao = null;
      if (!r.mobile && PP.N8AOPostPass) {
        ao = new PP.N8AOPostPass(r.scene, r.chase, 64, 64);
        Object.assign(ao.configuration, { aoRadius: 2.0, distanceFalloff: 1.0, intensity: 2.2, halfRes: true, depthAwareUpsampling: true, color: new T.Color(0, 0, 0) });
        composer.addPass(ao);
      }
      const bloom = new PP.BloomEffect({ mipmapBlur: true, luminanceThreshold: 0.95, luminanceSmoothing: 0.25, intensity: r.mobile ? 0.45 : 0.6, radius: 0.7, resolutionScale: r.mobile ? 0.4 : 0.6 });
      const tone = new PP.ToneMappingEffect({ mode: PP.ToneMappingMode.AGX });
      const vignette = new PP.VignetteEffect({ offset: 0.32, darkness: 0.42 });
      const grade = new PP.HueSaturationEffect({ saturation: 0.2 });
      const contrast = new PP.BrightnessContrastEffect({ brightness: 0.0, contrast: 0.1 });
      composer.addPass(new PP.EffectPass(r.chase, bloom, tone, grade, contrast, vignette));
      renderer.toneMapping = T.NoToneMapping; // done by the effect now
      r.fx = { composer, views, ao, bloom, aoOk: !!ao, bloomOk: true };
      r.size = '';
    } catch (e) { console.warn('Post-processing unavailable; drawing without it.', e); }
  }

  function loadEnv() {
    const name = ENV_FOR[src.track.theme];
    if (!r.exr || !name) return;
    const want = src.track;
    r.exr.load(new URL(`../assets/env/${name}.exr`, import.meta.url).href, (tex) => {
      if (!r || r.trackKey !== want) { tex.dispose(); return; }
      tex.mapping = T.EquirectangularReflectionMapping;
      const pm = new T.PMREMGenerator(r.renderer);
      const env = pm.fromEquirectangular(tex).texture;
      pm.dispose(); tex.dispose();
      r.env?.dispose();
      r.env = env;
      r.scene.environment = env;
      r.scene.environmentIntensity = { park: 0.85, sky: 0.5, sunset: 0.75 }[name] ?? 0.8;
    }, undefined, () => {});
  }
  const styleOf = (id) => { let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return STYLES[h % STYLES.length]; };

  // ---------- procedural textures ----------
  function canvasTex(w, h, paint, repeat = true) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    paint(c.getContext('2d'), w, h);
    const tex = new T.CanvasTexture(c);
    if (repeat) tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }
  // Asphalt: fine grey grain with a few darker patches; multiplied over vertex colours
  // (so the same texture gives curbs and lines some grit too).
  const asphaltTexture = () => canvasTex(256, 256, (x, w, h) => {
    const img = x.createImageData(w, h);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 200 + Math.random() * 55 - (Math.random() < 0.04 ? 40 : 0);
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    x.globalAlpha = 0.07;
    for (let k = 0; k < 14; k++) { x.fillStyle = '#000'; x.beginPath(); x.ellipse(Math.random() * w, Math.random() * h, 10 + Math.random() * 40, 4 + Math.random() * 10, 0, 0, 7); x.fill(); }
  });
  const grassTexture = () => canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      const v = 150 + Math.random() * 105;
      x.fillStyle = `rgb(${v},${v},${v})`;
      x.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 2 + Math.random() * 3);
    }
  });
  const blobTexture = () => canvasTex(64, 64, (x, w) => {
    const g = x.createRadialGradient(w / 2, w / 2, 2, w / 2, w / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.55, 'rgba(255,255,255,0.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, w, w);
  }, false);

  // ---------- geometry helpers ----------
  // Merge geometries (each converted to plain triangles) into one, keeping normals, colours and uvs.
  function merge(list) {
    const pos = [], nor = [], col = [], uv = [];
    for (const { geo, matrix, color } of list) {
      const g = (geo.index ? geo.toNonIndexed() : geo.clone());
      if (matrix) g.applyMatrix4(matrix);
      if (!g.attributes.normal) g.computeVertexNormals();
      const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
      const c = new T.Color(color || '#ffffff');
      for (let i = 0; i < P.count; i++) {
        pos.push(P.getX(i), P.getY(i), P.getZ(i));
        nor.push(N.getX(i), N.getY(i), N.getZ(i));
        col.push(c.r, c.g, c.b);
        uv.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0);
      }
    }
    const out = new T.BufferGeometry();
    out.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    out.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    out.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    return out;
  }
  const M4 = (x, y, z, ry = 0, rz = 0, rx = 0) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(1, 1, 1));

  // A smooth shape lofted through cross-sections along the car (x forward, y up, z sideways).
  // stations: [x, halfWidth, bottom, top, topHalfWidth]
  function loft(stations, ring = 12) {
    const pos = [], idx = [];
    for (const [x, hw, y0, y1, thw = hw * 0.78] of stations) {
      for (let k = 0; k < ring; k++) {
        // Round-cornered section: bottom flat, sides bulge, top narrower (tumblehome).
        const t = (k / ring) * Math.PI * 2;
        const s = Math.sin(t), c = Math.cos(t);
        const up = s > 0;
        const half = up ? hw + (thw - hw) * s * s : hw * (1 - 0.1 * s * s);
        const yy = y0 + (y1 - y0) * (0.5 + 0.5 * Math.sign(s) * Math.pow(Math.abs(s), 0.6));
        pos.push(x, yy, half * Math.sign(c) * Math.pow(Math.abs(c), 0.45));
      }
    }
    const n = stations.length;
    for (let i = 0; i + 1 < n; i++) for (let k = 0; k < ring; k++) {
      const a = i * ring + k, b = i * ring + (k + 1) % ring, c2 = (i + 1) * ring + k, d = (i + 1) * ring + (k + 1) % ring;
      idx.push(a, c2, b, b, c2, d);
    }
    // End caps.
    for (const [i, flip] of [[0, false], [n - 1, true]]) {
      const cx = stations[i][0], cy = (stations[i][2] + stations[i][3]) / 2, ci = pos.length / 3;
      pos.push(cx, cy, 0);
      for (let k = 0; k < ring; k++) { const a = i * ring + k, b = i * ring + (k + 1) % ring; flip ? idx.push(ci, b, a) : idx.push(ci, a, b); }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  // A low, wide coupé: paint shell, glasshouse, roof, black trim, lights.
  function carGeometry() {
    const body = loft([
      [2.3, 0.62, 0.22, 0.42, 0.5], [2.18, 0.86, 0.2, 0.56], [1.85, 0.95, 0.19, 0.7], [1.4, 0.97, 0.19, 0.76], [0.95, 0.93, 0.2, 0.78],
      [0.4, 0.92, 0.2, 0.82], [-0.4, 0.93, 0.2, 0.84], [-1.1, 0.98, 0.2, 0.87], [-1.6, 0.98, 0.21, 0.89], [-2.0, 0.93, 0.24, 0.88], [-2.22, 0.82, 0.3, 0.8, 0.6],
    ]);
    const glass = loft([[0.95, 0.8, 0.74, 0.8, 0.74], [0.6, 0.78, 0.76, 1.08, 0.62], [0.15, 0.74, 0.78, 1.22, 0.6], [-0.6, 0.73, 0.8, 1.21, 0.58], [-1.2, 0.78, 0.82, 1.02, 0.62], [-1.65, 0.86, 0.84, 0.88, 0.74]], 10);
    const roof = loft([[0.32, 0.6, 1.18, 1.235, 0.5], [-0.55, 0.6, 1.17, 1.23, 0.5]], 10);
    const box = (w, h, d) => new T.BoxGeometry(w, h, d);
    const trim = merge([
      { geo: box(0.25, 0.08, 1.8), matrix: M4(2.18, 0.17, 0) },          // splitter
      { geo: box(0.5, 0.18, 1.6), matrix: M4(-2.05, 0.3, 0) },           // diffuser
      { geo: box(2.4, 0.12, 0.08), matrix: M4(0, 0.25, 0.96) },          // side skirts
      { geo: box(2.4, 0.12, 0.08), matrix: M4(0, 0.25, -0.96) },
      { geo: box(0.34, 0.035, 1.7), matrix: M4(-1.98, 1.06, 0, 0, 0.08) }, // rear wing
      { geo: box(0.12, 0.2, 0.06), matrix: M4(-1.95, 0.97, 0.55) },
      { geo: box(0.12, 0.2, 0.06), matrix: M4(-1.95, 0.97, -0.55) },
      { geo: box(0.14, 0.09, 0.2), matrix: M4(0.75, 0.86, 0.95) },        // mirrors
      { geo: box(0.14, 0.09, 0.2), matrix: M4(0.75, 0.86, -0.95) },
      { geo: box(0.08, 0.16, 0.9), matrix: M4(2.27, 0.36, 0) },           // grille
    ]);
    const lights = merge([
      { geo: box(0.12, 0.08, 0.42), matrix: M4(2.12, 0.55, 0.56, 0.35), color: '#ffffff' },
      { geo: box(0.12, 0.08, 0.42), matrix: M4(2.12, 0.55, -0.56, -0.35), color: '#ffffff' },
      { geo: box(0.05, 0.05, 0.5), matrix: M4(-2.19, 0.74, 0.5), color: '#ff2020' },
      { geo: box(0.05, 0.05, 0.5), matrix: M4(-2.19, 0.74, -0.5), color: '#ff2020' },
      { geo: box(0.04, 0.025, 1.5), matrix: M4(-2.2, 0.79, 0), color: '#ff2020' },
    ]);
    return { body, glass, roof, trim, lights };
  }

  // A wheel: dark tyre with a bright five-spoke rim, axis along z.
  function wheelGeometry() {
    const R = CAR.wheelR, list = [];
    list.push({ geo: new T.CylinderGeometry(R, R, 0.27, 20, 1).rotateX(Math.PI / 2), color: '#16161a' });
    list.push({ geo: new T.CylinderGeometry(R * 0.7, R * 0.7, 0.285, 20, 1, true).rotateX(Math.PI / 2), color: '#2a2b30' });
    for (let k = 0; k < 5; k++) list.push({ geo: new T.BoxGeometry(R * 1.3, 0.05, 0.29), matrix: M4(0, 0, 0, 0, (k / 5) * Math.PI), color: '#c8cdd6' });
    list.push({ geo: new T.CylinderGeometry(0.06, 0.06, 0.3, 8).rotateX(Math.PI / 2), color: '#e8ebf0' });
    return merge(list);
  }

  // ---------- particles (tyre smoke, dust, sparks) and skid marks ----------
  function initParticles() {
    const max = 600;
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(max * 3), 3));
    geo.setAttribute('color', new T.BufferAttribute(new Float32Array(max * 3), 3));
    const dot = canvasTex(64, 64, (x, w) => {
      const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.5, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, w, w);
    }, false);
    r.points = new T.Points(geo, new T.PointsMaterial({ size: 1.8, map: dot, vertexColors: true, transparent: true, depthWrite: false, opacity: 0.4 }));
    r.points.frustumCulled = false;
    r.scene.add(r.points);
    r.maxParts = max;
  }
  function initSkids() {
    const max = 2400; // quads
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(max * 6 * 3), 3));
    geo.setDrawRange(0, 0);
    const m = new T.Mesh(geo, new T.MeshBasicMaterial({ color: 0x0b0b0b, transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.frustumCulled = false;
    m.renderOrder = 1;
    r.scene.add(m);
    r.skids = { geo, max, n: 0, used: 0 };
  }
  function addSkid(a0, a1, b0, b1) {
    const s = r.skids, arr = s.geo.attributes.position.array, o = (s.n % s.max) * 18;
    const v = [a0, b0, b1, a0, b1, a1];
    for (let k = 0; k < 6; k++) { arr[o + k * 3] = v[k][0]; arr[o + k * 3 + 1] = v[k][1]; arr[o + k * 3 + 2] = v[k][2]; }
    s.n++;
    s.used = Math.min(s.max, s.used + 1);
    s.geo.setDrawRange(0, s.used * 6);
    s.geo.attributes.position.needsUpdate = true;
  }
  const fx = {
    burst(x, y, color, n, speed, life = 0.7) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.28, s = speed * (0.3 + Math.random()) * 0.5;
        parts.push({ x, y, h: groundAt(x, y) + 0.6, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vh: 2 + Math.random() * 4, life, max: life, color, g: 9 });
      }
    },
    puff(x, y, vx, vy, color, life = 0.9, h = 0.3) {
      parts.push({ x, y, h: groundAt(x, y) + h, vx, vy, vh: 1.2, life, max: life, color, g: -0.6 });
    },
  };

  // ---------- the circuit ----------
  // Road height under a point near sample i (interpolated along the track).
  function roadY(tr, i, x, y) {
    const N = tr.N, p = tr.pts[i], q = tr.pts[(i + 1) % N];
    const t = Math.max(-1, Math.min(1, ((x - p.x) * p.tx + (y - p.y) * p.ty) / tr.ds));
    const o = t >= 0 ? q : tr.pts[(i - 1 + N) % N];
    return p.h + (o.h - p.h) * Math.abs(t);
  }
  function groundAt(x, y) { return r?.ground ? r.ground(x, y) : 0; }

  function buildCircuit() {
    const tr = src.track, th = THEMES[tr.theme] || THEMES.coast;
    if (r.world) {
      r.scene.remove(r.world);
      r.world.traverse((o) => { o.geometry?.dispose(); if (o.material && o.material !== r.glass && o.material !== r.trim) o.material.dispose?.(); });
      r.env?.dispose();
    }
    r.skids.n = 0; r.skids.used = 0; r.skids.geo.setDrawRange(0, 0);
    const world = new T.Group();
    r.world = world;
    r.scene.add(world);
    const sunDir = new T.Vector3(...th.sun).normalize();
    r.sunDir.copy(sunDir);
    r.sun.position.copy(sunDir).multiplyScalar(500).add(new T.Vector3(640, 0, 400));
    r.sun.target.position.set(640, 0, 400);
    r.sun.color.set(th.sunset ? 0xffc890 : 0xfff4e6);
    r.sun.intensity = th.sunset ? 2.0 : 2.5;
    r.hemi.color.set(th.sky); r.hemi.groundColor.set(th.grass);
    r.scene.fog = new T.Fog(th.horizon, 260, 2600);

    // Sky dome: a gradient with a glow around the sun.
    const skyMat = new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false,
      uniforms: { zen: { value: new T.Color(th.sky) }, hor: { value: new T.Color(th.horizon) }, sun: { value: sunDir }, glow: { value: new T.Color(th.sunset ? '#ffb070' : '#fff6e0') }, cover: { value: th.sunset ? 0.55 : th.snow ? 0.8 : 0.65 } },
      vertexShader: 'varying vec3 vd; void main(){ vd = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 zen; uniform vec3 hor; uniform vec3 sun; uniform vec3 glow; uniform float cover; varying vec3 vd;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        void main(){ float h = max(vd.y, 0.0); vec3 c = mix(hor, zen * 0.85, pow(h, 0.45));
          float s = max(dot(vd, sun), 0.0); c += glow * (pow(s, 600.0) * 4.0 + pow(s, 12.0) * 0.35);
          // Clouds: a few octaves of value noise on the sky dome.
          if (vd.y > 0.0) {
            vec2 p = vd.xz / (vd.y + 0.18) * 1.6;
            float n = 0.0, a = 0.55;
            for (int k = 0; k < 4; k++) { n += a * vnoise(p); p = p * 2.03 + 1.7; a *= 0.5; }
            float cl = smoothstep(0.52, 0.82, n) * smoothstep(0.0, 0.25, vd.y) * cover;
            vec3 cc = mix(vec3(1.0), glow, 0.25) * (0.85 + 0.25 * s);
            c = mix(c, cc, cl * 0.85);
          }
          if (vd.y < 0.0) c = mix(hor, hor * 0.8, min(1.0, -vd.y * 4.0));
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const sky = new T.Mesh(new T.SphereGeometry(2900, 32, 16), skyMat);
    sky.renderOrder = -2;
    sky.frustumCulled = false;
    sky.onBeforeRender = (rd, sc, cam) => sky.position.copy(cam.position);
    world.add(sky);
    // Reflections: render the sky (plus a ground tone) once into an environment map.
    const pm = new T.PMREMGenerator(r.renderer);
    const envScene = new T.Scene();
    envScene.add(new T.Mesh(new T.SphereGeometry(100, 32, 16), skyMat));
    const groundHalf = new T.Mesh(new T.CircleGeometry(100, 24).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: new T.Color(th.grass).multiplyScalar(0.6) }));
    groundHalf.position.y = -2;
    envScene.add(groundHalf);
    r.env = pm.fromScene(envScene, 0.02).texture;
    pm.dispose();
    r.scene.environment = r.env;
    r.scene.environmentIntensity = 0.9;
    loadEnv(); // swapped for a photographed sky when it arrives

    // Terrain: hugs the road near the track, rolls into hills further out.
    const b = tr.bounds, G = r.mobile ? 10 : 7;
    const x0 = b.x0 - 200, y0 = b.y0 - 200, nx = Math.ceil((b.x1 - b.x0 + 400) / G) + 1, ny = Math.ceil((b.y1 - b.y0 + 400) / G) + 1;
    // Nearest track sample for every grid point, via a coarse bucket grid.
    const BK = 40, bw = Math.ceil((b.x1 - b.x0 + 800) / BK), bh = Math.ceil((b.y1 - b.y0 + 800) / BK), buckets = new Map();
    tr.pts.forEach((p, i) => { if (i % 2) return; const k = Math.floor((p.x - b.x0 + 400) / BK) + Math.floor((p.y - b.y0 + 400) / BK) * bw; (buckets.get(k) || buckets.set(k, []).get(k)).push(i); });
    const nearestIdx = (x, y) => {
      const cx = Math.floor((x - b.x0 + 400) / BK), cy = Math.floor((y - b.y0 + 400) / BK);
      let best = -1, bd = Infinity;
      for (let rad = 0; rad < 12 && (best < 0 || rad < 3); rad++) {
        for (let j = cy - rad; j <= cy + rad; j++) for (let i = cx - rad; i <= cx + rad; i++) {
          if (Math.max(Math.abs(i - cx), Math.abs(j - cy)) !== rad || i < 0 || j < 0 || i >= bw || j >= bh) continue;
          for (const k of buckets.get(i + j * bw) || []) { const p = tr.pts[k]; const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd) { bd = d; best = k; } }
        }
      }
      if (best < 0) for (let k = 0; k < tr.N; k += 2) { const p = tr.pts[k]; const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd) { bd = d; best = k; } }
      return [best, Math.sqrt(bd)];
    };
    const sm = (a, b2, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b2 - a))); return t * t * (3 - 2 * t); };
    const H = new Float32Array(nx * ny);
    const grass = new T.Color(th.grass), dry = new T.Color(th.grass).offsetHSL(0.02, -0.12, 0.08), dark = new T.Color(th.grass).multiplyScalar(0.72);
    const pos = new Float32Array(nx * ny * 3), col = new Float32Array(nx * ny * 3), uv = new Float32Array(nx * ny * 2);
    const c = new T.Color();
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + i * G, y = y0 + j * G, k = j * nx + i;
      const [ti, d] = nearestIdx(x, y);
      const p = tr.pts[ti];
      const hills = 7 * Math.sin(x * 0.006 + 1.3) * Math.cos(y * 0.0071) + 4 * Math.sin(x * 0.017 + y * 0.011) + 5;
      const edge = Math.max(p.runL, p.runR) + 4;
      const blend = sm(edge, edge + 70, d);
      let h = (p.h - 0.08) * (1 - blend) + (p.h + hills * (th.snow ? 2.2 : 1)) * blend;
      if (th.water && y > b.y1 - 60) h -= sm(b.y1 - 60, b.y1 + 120, y) * 14; // the shore falls away to the sea
      H[k] = h;
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = y;
      uv[k * 2] = x / 5; uv[k * 2 + 1] = y / 5;
      const n1 = Math.sin(x * 0.05) * Math.cos(y * 0.043) * 0.5 + 0.5;
      c.copy(grass).lerp(dry, n1 * 0.6).lerp(dark, sm(0, 1, Math.sin(x * 0.013 + y * 0.02) * 0.5 + 0.2) * 0.4);
      // Broad meadow variation, and worn, sun-bleached grass just off the track.
      const broad = Math.sin(x * 0.004 + 2.1) * Math.cos(y * 0.0053 - 0.7) * 0.5 + Math.sin(x * 0.011 - y * 0.008) * 0.25;
      c.multiplyScalar(0.92 + broad * 0.16);
      if (d < edge + 14) c.lerp(new T.Color(th.gravel), (1 - sm(edge - 2, edge + 14, d)) * 0.35 * (0.6 + 0.4 * Math.sin(x * 0.07 + y * 0.05)));
      if (th.snow && h > 30) c.lerp(new T.Color('#f4f6fa'), sm(30, 45, h));
      if (th.water && h < -1) c.set('#d8c79a'); // beach
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
    r.ground = (x, y) => {
      const fx = Math.max(0, Math.min(nx - 1.001, (x - x0) / G)), fy = Math.max(0, Math.min(ny - 1.001, (y - y0) / G));
      const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, w = fy - j;
      return H[j * nx + i] * (1 - u) * (1 - w) + H[j * nx + i + 1] * u * (1 - w) + H[(j + 1) * nx + i] * (1 - u) * w + H[(j + 1) * nx + i + 1] * u * w;
    };
    const full = new T.BufferGeometry();
    full.setAttribute('position', new T.BufferAttribute(pos, 3));
    const fidx = [];
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i; fidx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1); }
    full.setIndex(fidx);
    full.computeVertexNormals();
    const nor = full.attributes.normal.array;
    const grassMat = new T.MeshStandardMaterial({ vertexColors: true, map: grassTexture(), roughness: 0.95, metalness: 0, envMapIntensity: 0.35 });
    const TILE = 32;
    for (let tj = 0; tj < ny - 1; tj += TILE) for (let ti = 0; ti < nx - 1; ti += TILE) {
      const w = Math.min(TILE, nx - 1 - ti) + 1, h2 = Math.min(TILE, ny - 1 - tj) + 1;
      const P = new Float32Array(w * h2 * 3), Nn = new Float32Array(w * h2 * 3), C = new Float32Array(w * h2 * 3), U = new Float32Array(w * h2 * 2);
      for (let j = 0; j < h2; j++) for (let i = 0; i < w; i++) {
        const s = (tj + j) * nx + (ti + i), d = j * w + i;
        for (let k = 0; k < 3; k++) { P[d * 3 + k] = pos[s * 3 + k]; Nn[d * 3 + k] = nor[s * 3 + k]; C[d * 3 + k] = col[s * 3 + k]; }
        U[d * 2] = uv[s * 2]; U[d * 2 + 1] = uv[s * 2 + 1];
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
      const tile = new T.Mesh(geo, grassMat);
      tile.receiveShadow = true;
      world.add(tile);
    }
    full.dispose();
    // Beyond the terrain: a far ground ring, the sea, and a ring of mountains on the horizon.
    const cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2;
    const far = new T.Mesh(new T.RingGeometry(700, 3000, 48, 1).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: new T.Color(th.grass).multiplyScalar(0.8), roughness: 1 }));
    far.position.set(cx, th.water ? -16 : 2, cz);
    world.add(far);
    if (th.water) {
      const sea = new T.Mesh(new T.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: 0x1f6f9a, metalness: 0.1, roughness: 0.12, envMapIntensity: 1.2 }));
      sea.position.set(cx, -6, cz);
      world.add(sea);
    }
    world.add(mountains(cx, cz, th));

    // The track surface in sections: asphalt, curbs, lines, run-off gravel, barriers.
    const N = tr.N, SECTION = 48, sections = [];
    const P = (i) => tr.pts[((i % N) + N) % N];
    const at = (i, off, up = 0) => { const p = P(i); return [p.x + p.nx * off, p.h + up, p.y + p.ny * off]; };
    const builder = () => {
      const bp = [], bc = [], bu = [];
      const col2 = new T.Color();
      return {
        quad(a, b2, c2, d, color, u0 = 0, u1 = 1, v0 = 0, v1 = 1) {
          col2.set(color);
          const vs = [[a, u0, v0], [b2, u1, v0], [c2, u1, v1], [a, u0, v0], [c2, u1, v1], [d, u0, v1]];
          for (const [p, u, v] of vs) { bp.push(p[0], p[1], p[2]); bc.push(col2.r, col2.g, col2.b); bu.push(u, v); }
        },
        mesh(mat) {
          const geo = new T.BufferGeometry();
          geo.setAttribute('position', new T.Float32BufferAttribute(bp, 3));
          geo.setAttribute('color', new T.Float32BufferAttribute(bc, 3));
          geo.setAttribute('uv', new T.Float32BufferAttribute(bu, 2));
          geo.computeVertexNormals();
          geo.computeBoundingSphere();
          return new T.Mesh(geo, mat);
        },
      };
    };
    // Three surfaces, each in sections: asphalt (with curbs and lines), gravel traps, concrete walls.
    const gravelSecs = [], wallSecs = [];
    const sec = (i, list = sections) => (list[Math.floor((((i % N) + N) % N) / SECTION)] ||= builder());
    const asphalt = '#3d3f45', line = '#f4f5f7', gravel = th.gravel, runoff = new T.Color(th.grass).multiplyScalar(0.9).getStyle();
    let along = 0;
    for (let i = 0; i < N; i++) {
      const p = P(i), q = P(i + 1), bd = sec(i), w = p.w, u0 = along / 4, u1 = (along + tr.ds) / 4; // textures: 4 m a repeat
      along += tr.ds;
      const A = (s, off, up) => at(i, s * off, up), B = (s, off, up) => at(i + 1, s * off, up);
      // Tarmac in strips across the road, darker (rubbered in) along the racing line.
      const lo = tr.line ? tr.line.o[i] : 0, lo2 = tr.line ? tr.line.o[(i + 1) % N] : 0;
      const STR = 6;
      for (let k2 = 0; k2 < STR; k2++) {
        const a0 = -w + (2 * w * k2) / STR, a1 = -w + (2 * w * (k2 + 1)) / STR, mid = (a0 + a1) / 2;
        const rub = Math.exp(-(((mid - (lo + lo2) / 2) / 2.2) ** 2));
        const col3 = new T.Color(asphalt).multiplyScalar(1 - 0.28 * rub).getStyle();
        bd.quad(A(1, a0, 0.02), B(1, a0, 0.02), B(1, a1, 0.02), A(1, a1, 0.02), col3, u0, u1, (a0 + w) / 4, (a1 + w) / 4);
      }
      // White edge lines.
      for (const s of [-1, 1]) bd.quad(A(s, w - 0.15, 0.035), B(s, w - 0.15, 0.035), B(s, w - 0.45, 0.035), A(s, w - 0.45, 0.035), line, u0, u1, 0, 0.1);
      for (const s of [-1, 1]) {
        const run = s > 0 ? p.runL : p.runR, runQ = s > 0 ? q.runL : q.runR, grav = s > 0 ? p.gravelL : p.gravelR;
        // Curbs on the bends (raised a touch, red and white), or a grass verge.
        if (p.curb) {
          const red = Math.floor(i / 2) % 2 ? '#d22b2b' : '#f2f2f2';
          bd.quad(A(s, w, 0.02), B(s, w, 0.02), B(s, w + CURB_W, 0.07), A(s, w + CURB_W, 0.07), red, u0, u1, 0, 0.2);
        }
        // Run-off: gravel traps on the outside of fast corners (elsewhere the grass of the ground shows).
        const inner = w + (p.curb ? CURB_W : 0);
        if (grav) {
          sec(i, gravelSecs).quad(A(s, inner, p.curb ? 0.06 : 0.015), B(s, inner, p.curb ? 0.06 : 0.015), [P(i + 1).x + P(i + 1).nx * s * (runQ - 0.3), P(i + 1).h + 0.01, P(i + 1).y + P(i + 1).ny * s * (runQ - 0.3)],
            [p.x + p.nx * s * (run - 0.3), p.h + 0.01, p.y + p.ny * s * (run - 0.3)], gravel, u0, u1, 0, (run - inner) / 4);
        }
      }
    }
    // Barriers: a painted concrete wall along both sides, in panels.
    for (const s of [-1, 1]) {
      const pts = barrierLine(tr, s);
      let wl = 0;
      for (let k = 0; k < pts.length; k++) {
        const a = pts[k], c2 = pts[(k + 1) % pts.length];
        const seg = Math.hypot(c2.x - a.x, c2.y - a.y);
        if (seg > 12) continue;
        const wu0 = wl / 4, wu1 = (wl + seg) / 4;
        wl += seg;
        const bd = sec(a.i, wallSecs), ha = P(a.i).h, hc = P(c2.i).h;
        const pa = P(a.i), pc = P(c2.i);
        const panel = Math.floor(a.i / 8) % 2 ? '#e8e8ea' : (th.sunset ? '#2a64c8' : '#c8282e');
        const o = (pp, x, y, hh, out) => [x + pp.nx * s * out, hh, y + pp.ny * s * out];
        bd.quad(o(pa, a.x, a.y, ha - 0.4, 0), o(pc, c2.x, c2.y, hc - 0.4, 0), o(pc, c2.x, c2.y, hc + BARRIER_H, 0), o(pa, a.x, a.y, ha + BARRIER_H, 0), panel, wu0, wu1, 0, 0.38);
        bd.quad(o(pa, a.x, a.y, ha + BARRIER_H, 0), o(pc, c2.x, c2.y, hc + BARRIER_H, 0), o(pc, c2.x, c2.y, hc + BARRIER_H, 0.5), o(pa, a.x, a.y, ha + BARRIER_H, 0.5), '#b9bcc4', wu0, wu1, 0.38, 0.5);
        bd.quad(o(pa, a.x, a.y, ha + BARRIER_H, 0.5), o(pc, c2.x, c2.y, hc + BARRIER_H, 0.5), o(pc, c2.x, c2.y, hc - 0.4, 0.5), o(pa, a.x, a.y, ha - 0.4, 0.5), '#8e9199', wu0, wu1, 0, 0.38);
      }
    }
    // Start/finish: chequered strip across the track.
    {
      const s0 = P(0), sq = tr.width / 10, bd = sec(0);
      for (let row = 0; row < 2; row++) for (let k = 0; k < 10; k++) {
        const v0 = -tr.width / 2 + k * sq, u = row * sq;
        const f = (uu, vv) => [s0.x + s0.tx * uu + s0.nx * vv, s0.h + 0.04, s0.y + s0.ty * uu + s0.ny * vv];
        bd.quad(f(u, v0), f(u + sq, v0), f(u + sq, v0 + sq), f(u, v0 + sq), (row + k) % 2 ? '#111111' : '#f5f5f5', 0, 0.1, 0, 0.1);
      }
      // Grid boxes.
      for (const g of tr.grid) {
        const gp = P(g.i), bd2 = sec(g.i);
        const f = (uu, vv) => [g.x + gp.tx * uu + gp.nx * vv, gp.h + 0.04, g.y + gp.ty * uu + gp.ny * vv];
        bd2.quad(f(2.6, -1.4), f(2.9, -1.4), f(2.9, 1.4), f(2.6, 1.4), line, 0, 0.1, 0, 0.1);
      }
    }
    const roadMat = new T.MeshStandardMaterial({ vertexColors: true, map: asphaltTexture(), roughness: 0.82, metalness: 0.0, envMapIntensity: 0.5, side: T.DoubleSide });
    const gravelMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, envMapIntensity: 0.4 });
    const wallMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, envMapIntensity: 0.5 });
    for (const [list, m3] of [[sections, roadMat], [gravelSecs, gravelMat], [wallSecs, wallMat]]) {
      for (const bs of list) if (bs) { const m = bs.mesh(m3); m.receiveShadow = true; world.add(m); }
    }
    r.mats = { road: roadMat, gravel: gravelMat, wall: wallMat, ground: grassMat, groundTex: th.sunset ? 'sand' : 'grass' };
    applyTextures();

    // Start gantry with the five start lights.
    const s0 = P(0), w0 = tr.width / 2;
    const gantry = new T.Group();
    const steel = new T.MeshStandardMaterial({ color: 0x30343c, metalness: 0.7, roughness: 0.4 });
    for (const side of [-1, 1]) { const post = new T.Mesh(new T.BoxGeometry(0.5, 7.5, 0.5), steel); post.position.set(0, 3.75, side * (w0 + 2.5)); gantry.add(post); }
    const beam = new T.Mesh(new T.BoxGeometry(0.8, 1.2, tr.width + 5.5), steel);
    beam.position.set(0, 7.1, 0);
    gantry.add(beam);
    r.lights = [];
    for (let k = 0; k < 5; k++) {
      const m = new T.Mesh(new T.CircleGeometry(0.32, 16), new T.MeshBasicMaterial({ color: 0x220808, toneMapped: false }));
      m.position.set(-0.42, 7.1, (k - 2) * 0.9);
      m.rotation.y = -Math.PI / 2;
      gantry.add(m);
      r.lights.push(m);
    }
    gantry.position.set(s0.x, s0.h, s0.y);
    gantry.rotation.y = -Math.atan2(s0.ty, s0.tx);
    world.add(gantry);

    // Grandstands with a crowd.
    const standMat = new T.MeshStandardMaterial({ color: 0xb4b8c2, roughness: 0.8 });
    const roofMat = new T.MeshStandardMaterial({ color: th.sunset ? 0x2a64c8 : 0xc8282e, roughness: 0.5, metalness: 0.3 });
    const people = [];
    for (const st of tr.stands) {
      const p = P(st.i), run = st.side > 0 ? p.runL : p.runR;
      const g = new T.Group();
      for (let tier = 0; tier < 6; tier++) {
        const step = new T.Mesh(new T.BoxGeometry(70, 0.9 * (tier + 1), 2.2), standMat);
        step.position.set(0, 0.45 * (tier + 1), st.side * (tier * 2.2 + 1.1));
        g.add(step);
        for (let k = 0; k < 46; k++) people.push({ g, x: -33 + k * 1.45 + (tier % 2) * 0.7, y: 0.9 * (tier + 1) + 0.45, z: st.side * (tier * 2.2 + 1.1) });
      }
      const roof = new T.Mesh(new T.BoxGeometry(72, 0.4, 15), roofMat);
      roof.position.set(0, 10, st.side * 6.5);
      roof.rotation.x = st.side * 0.08;
      g.add(roof);
      for (const x of [-34, 0, 34]) { const post = new T.Mesh(new T.BoxGeometry(0.5, 10, 0.5), steel); post.position.set(x, 5, st.side * 13.5); g.add(post); }
      g.position.set(p.x + p.nx * st.side * (run + 4), p.h - 0.3, p.y + p.ny * st.side * (run + 4));
      g.rotation.y = -Math.atan2(p.ty, p.tx);
      world.add(g);
      g.updateMatrixWorld(true);
    }
    // One instanced crowd for all the stands.
    const crowd = new T.InstancedMesh(new T.BoxGeometry(0.55, 0.9, 0.45), new T.MeshStandardMaterial({ roughness: 0.9 }), Math.max(1, people.length));
    const palette = ['#ff4d6d', '#3fa7ff', '#ffd23f', '#3ddc97', '#b388ff', '#ff8f3f', '#ffffff', '#4ef0f0', '#222222'];
    const dm = new T.Object3D();
    r.crowdBase = people.map((pp, i) => {
      dm.position.set(pp.x, pp.y, pp.z); dm.updateMatrix();
      const mtx = pp.g.matrixWorld.clone().multiply(dm.matrix);
      crowd.setMatrixAt(i, mtx);
      crowd.setColorAt(i, new T.Color(palette[(i * 7) % palette.length]));
      return { mtx, ph: Math.random() * 6 };
    });
    crowd.count = people.length;
    world.add(crowd);
    r.crowd = crowd;

    // Trees, all instanced (pines, palms or cacti depending on the place).
    const trees = r.mobile ? tr.trees.filter((t, i) => i % 2 === 0) : tr.trees;
    r.procTrees = treeMesh(th.tree, trees);
    world.add(r.procTrees);
    // Photo-scanned plants and rocks replace the simple trees once they've loaded.
    r.nature = null;
    loadNature(tr, trees);
    world.add(trackside(tr, th));
    // The braking line (an assist, like the big racing games): green = flat out,
    // amber = at the limit, red = brake. Phones only, for drivers with the aids on.
    r.bline = brakingLine(tr);
    world.add(r.bline);

    // Trackside broadcast cameras (TV view): every ~180 m, just outside the barrier.
    r.bcams = [];
    for (let i = 0; i < N; i += Math.round(180 / tr.ds)) {
      const p = P(i), side = p.k > 0 ? -1 : 1, run = side > 0 ? p.runL : p.runR;
      r.bcams.push({ i, x: p.x + p.nx * side * (run + 6), y: p.y + p.ny * side * (run + 6), h: p.h + 8 + (i % 3) * 3 }); // high enough to see over the wall
    }
    // Minimap outline.
    r.mini = { xs: tr.pts.map((p) => p.x), ys: tr.pts.map((p) => p.y) };
    r.trackKey = tr;
  }

  function brakingLine(tr) {
    const L = tr.line, N = tr.N, pos = [], col = [];
    const cG = new T.Color('#2bd16a'), cA = new T.Color('#ffc21a'), cR = new T.Color('#ff2a2a');
    for (let i = 0; i < N; i += 2) {
      const j = (i + 2) % N, p = tr.pts[i], q = tr.pts[j];
      if (Math.floor(i / 2) % 3 === 2) continue; // dashed
      const a = [L.x[i], p.h + 0.05, L.y[i]], b = [L.x[j], q.h + 0.05, L.y[j]];
      const nx = -(b[2] - a[2]), nz = b[0] - a[0], nl = Math.hypot(nx, nz) || 1, hw = 0.32;
      const ox = (nx / nl) * hw, oz = (nz / nl) * hw;
      const c = L.zone[i] === 2 ? cR : L.zone[i] === 1 ? cA : cG;
      for (const v of [[a[0] - ox, a[1], a[2] - oz], [b[0] - ox, b[1], b[2] - oz], [b[0] + ox, b[1], b[2] + oz], [a[0] - ox, a[1], a[2] - oz], [b[0] + ox, b[1], b[2] + oz], [a[0] + ox, a[1], a[2] + oz]]) {
        pos.push(...v); col.push(c.r, c.g, c.b);
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    const m = new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, side: T.DoubleSide }));
    m.renderOrder = 2;
    m.visible = false;
    return m;
  }

  // Distance boards before the big stops, tyre walls on the outside of the
  // slowest corners, a pit building and billboards: one draw each.
  function trackside(tr, th) {
    const g = new T.Group(), N = tr.N, L = tr.line;
    const P = (i) => tr.pts[((i % N) + N) % N];
    // Corners: the slowest point of each braking zone.
    const corners = [];
    for (let i = 0; i < N; i++) {
      const prev = L.v[(i - 1 + N) % N], next = L.v[(i + 1) % N];
      if (L.v[i] <= prev && L.v[i] < next && L.v[i] < 45) {
        // How much speed is shed into it?
        let top = L.v[i];
        for (let k = 1; k < 120; k++) top = Math.max(top, L.v[(i - k + N) % N]);
        // One set of boards per corner (ignore little dips right next to a bigger one).
        if (top - L.v[i] > 14 && !corners.some((c2) => Math.min(Math.abs(c2 - i), N - Math.abs(c2 - i)) * tr.ds < 220)) corners.push(i);
      }
    }
    const boards = [], tyres = [];
    for (const ci of corners) {
      const p = P(ci), side = p.k > 0 ? -1 : 1; // outside of the corner
      // Braking zone start: walk back while speeds are falling.
      let b = ci;
      while (L.v[(b - 1 + N) % N] > L.v[b] + 0.01 && (ci - b + N) % N < 200) b = (b - 1 + N) % N;
      for (const [d, bars] of [[150, 3], [100, 2], [50, 1]]) {
        const i = (b - Math.round((d - 50) / tr.ds) + N) % N, q = P(i);
        const run = side > 0 ? q.runL : q.runR;
        boards.push({ x: q.x + q.nx * side * (run - 1.2), y: q.y + q.ny * side * (run - 1.2), h: q.h, a: Math.atan2(q.ty, q.tx), bars });
      }
      // Tyre wall in front of the barrier around the corner.
      // Tyres touching side by side (four per track sample), three high.
      for (let k = -14; k <= 10; k += 1) {
        const q = P(ci + k), q2 = P(ci + k + 1);
        for (let sub = 0; sub < 4; sub++) {
          const f = sub / 4, lerp = (a, b) => a + (b - a) * f;
          const run = lerp(side > 0 ? q.runL : q.runR, side > 0 ? q2.runL : q2.runR) - 0.45;
          const x = lerp(q.x + q.nx * side * run, q2.x + q2.nx * side * run), y = lerp(q.y + q.ny * side * run, q2.y + q2.ny * side * run);
          for (let layer = 0; layer < 3; layer++) tyres.push({ x, y, h: lerp(q.h, q2.h) + 0.12 + layer * 0.24, red: (k * 4 + sub + layer) % 2 === 0 });
        }
      }
    }
    const parts = [];
    for (const bd of boards) {
      const m = M4(bd.x, bd.h, bd.y, -bd.a + Math.PI / 2);
      parts.push({ geo: new T.BoxGeometry(1.4, 1.8, 0.08).translate(0, 1.5, 0).applyMatrix4(m), color: '#f2f2f2' });
      parts.push({ geo: new T.BoxGeometry(0.1, 0.7, 0.1).translate(0, 0.35, 0).applyMatrix4(m), color: '#555555' });
      for (let k = 0; k < bd.bars; k++) parts.push({ geo: new T.BoxGeometry(1.0, 0.16, 0.1).translate(0, 1.0 + k * 0.42 + (3 - bd.bars) * 0.21, 0).applyMatrix4(m), color: '#141414' });
    }
    // Pit building along the start straight, opposite the main grandstand.
    const s0 = P(N - Math.round(130 / tr.ds)), standSide = tr.stands[0]?.side || 1, pside = -standSide, prun = pside > 0 ? s0.runL : s0.runR;
    const pm = M4(s0.x + s0.nx * pside * (prun + 14), s0.h, s0.y + s0.ny * pside * (prun + 14), -Math.atan2(s0.ty, s0.tx));
    parts.push({ geo: new T.BoxGeometry(150, 7, 16).translate(0, 3.5, pside * 2).applyMatrix4(pm), color: '#dfe3ea' });
    parts.push({ geo: new T.BoxGeometry(152, 0.6, 19).translate(0, 7.3, pside * 1.5).applyMatrix4(pm), color: th.sunset ? '#2a64c8' : '#c8282e' });
    for (let k = 0; k < 14; k++) parts.push({ geo: new T.BoxGeometry(7.5, 4.8, 0.2).translate(-68 + k * 10.4, 2.4, -pside * 6.05).applyMatrix4(pm), color: '#23262d' });
    parts.push({ geo: new T.BoxGeometry(150, 1.2, 0.5).translate(0, 0.6, -pside * 9.5).applyMatrix4(pm), color: '#b9bcc4' }); // pit wall
    const mesh = new T.Mesh(merge(parts.map((q) => ({ geo: q.geo, color: q.color }))), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
    mesh.castShadow = false; mesh.receiveShadow = true;
    g.add(mesh);
    if (tyres.length) {
      const tm = new T.InstancedMesh(new T.CylinderGeometry(0.32, 0.32, 0.24, 12), new T.MeshStandardMaterial({ roughness: 0.9 }), tyres.length);
      const d = new T.Object3D();
      tyres.forEach((t2, i) => { d.position.set(t2.x, t2.h, t2.y); d.updateMatrix(); tm.setMatrixAt(i, d.matrix); tm.setColorAt(i, new T.Color(t2.red ? '#c42a2a' : '#1a1a1c')); });
      tm.computeBoundingSphere();
      g.add(tm);
    }
    // Billboards on posts near the main straight.
    const sign = canvasTex(512, 128, (x, w, h) => {
      x.fillStyle = th.sunset ? '#1c3f8a' : '#b3141c'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#fff'; x.font = '900 82px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText('APEX GT', w / 2, h / 2 + 4);
    }, false);
    const bparts = [];
    for (const f of [0.92, 0.3, 0.62]) {
      const i = Math.round(f * N), q = P(i), sd = q.k > 0 ? -1 : 1, run = sd > 0 ? q.runL : q.runR;
      const m = M4(q.x + q.nx * sd * (run + 3), q.h, q.y + q.ny * sd * (run + 3), -Math.atan2(q.ty, q.tx) + (sd > 0 ? Math.PI : 0));
      bparts.push({ geo: new T.PlaneGeometry(16, 4).translate(0, 5, 0).applyMatrix4(m) });
    }
    const bb = new T.Mesh(merge(bparts), new T.MeshBasicMaterial({ map: sign, side: T.DoubleSide }));
    g.add(bb);
    return g;
  }

  function mountains(cx, cz, th) {
    const seg = 96, pos = [], col = [], idx = [];
    const base = new T.Color(th.far), snow = new T.Color('#f2f5fa');
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      const h = (th.snow ? 260 : th.sunset ? 120 : 150) * (0.45 + 0.35 * Math.sin(a * 3 + 1) + 0.2 * Math.sin(a * 7 + 2) + 0.12 * Math.sin(a * 13));
      const R1 = 1900, R2 = 2300;
      pos.push(cx + Math.cos(a) * R1, -10, cz + Math.sin(a) * R1, cx + Math.cos(a) * R2, Math.max(20, h), cz + Math.sin(a) * R2);
      const top = th.snow && h > 160 ? snow : base.clone().multiplyScalar(1.1);
      col.push(base.r * 0.85, base.g * 0.85, base.b * 0.85, top.r, top.g, top.b);
      if (k < seg) { const i = k * 2; idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const m = new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, fog: true, side: T.DoubleSide }));
    m.frustumCulled = false;
    return m;
  }

  // ---------- photo-scanned nature (Poly Haven, CC0; tools/make_nature.py) ----------
  // Each model has a detailed near version (LOD0) and a light far version (LOD1);
  // trees also have an "impostor" (a photo of the full tree on two crossed cards)
  // for the distance. Every few frames each plant is moved to the right version
  // for how far it is from the camera, with only a handful in full detail.
  const NATURE = {
    coast: { tree: [['island_tree_01', 1.1], ['island_tree_02', 1.25]], shrub: [['shrub_02', 1.1], ['fern_02', 2.4], ['shrub_04', 3.2]], rock: [['rock_moss_set_01', 1.5]] },
    alpine: { tree: [['fir_sapling_medium', 1.0]], shrub: [['fern_02', 2.2], ['tree_stump_01', 1.3]], rock: [['rock_moss_set_01', 1.8]] },
    desert: { tree: [['quiver_tree_01', 1.9], ['quiver_tree_02', 2.4], ['searsia_lucida', 1.3]], shrub: [['wild_rooibos_bush', 2.4]], rock: [['namaqualand_boulder_02', 2.2], ['namaqualand_boulder_04', 1.5]] },
  };
  const IMPOSTOR = { island_tree_01: 9.67, island_tree_02: 9.52, fir_sapling_medium: 28.63, quiver_tree_01: 2.82, quiver_tree_02: 1.81, searsia_lucida: 10.14 };
  const natureCache = new Map(); // name -> Promise<{lod0: [{geo, mat}], lod1: [...], far?: tex}>
  function natureModel(name) {
    if (natureCache.has(name)) return natureCache.get(name);
    const pr = (async () => {
      const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import('../vendor/addons/GLTFLoader.js'), import('../vendor/addons/meshopt_decoder.module.js')]);
      const gl = new GLTFLoader(); gl.setMeshoptDecoder(MeshoptDecoder);
      const g = await gl.loadAsync(new URL(`../assets/nature/${name}.glb`, import.meta.url).href);
      g.scene.updateMatrixWorld(true);
      const parts = (lod) => {
        const out = [];
        g.scene.traverse((o) => {
          if (!o.isMesh) return;
          let n = o; let inLod = false;
          while (n) { if (n.name === lod) inLod = true; n = n.parent; }
          if (!inLod) return;
          const m = o.material;
          // Leaves: cut out with alpha testing (no sorting), both sides lit.
          if (m.transparent || m.alphaTest > 0 || m.map?.format === T.RGBAFormat) { m.transparent = false; m.alphaTest = 0.3; m.side = T.DoubleSide; m.alphaToCoverage = true; }
          m.envMapIntensity = 0.6;
          out.push({ geo: o.geometry.clone().applyMatrix4(o.matrixWorld), mat: m });
        });
        return out;
      };
      const res = { lod0: parts('LOD0'), lod1: parts('LOD1') };
      if (IMPOSTOR[name]) {
        res.far = await new T.TextureLoader().loadAsync(new URL(`../assets/nature/${name}-far.webp`, import.meta.url).href);
        res.far.colorSpace = T.SRGBColorSpace;
        res.size = IMPOSTOR[name];
      }
      return res;
    })();
    natureCache.set(name, pr);
    return pr;
  }
  // Two crossed cards showing the impostor picture (front view on one, side view on the other).
  function impostorGeo(size) {
    const w = size / 2, h = size;
    const a = new T.PlaneGeometry(w, h).translate(0, h / 2, 0);
    const b = a.clone().rotateY(Math.PI / 2);
    const uvA = a.attributes.uv, uvB = b.attributes.uv;
    for (let i = 0; i < uvA.count; i++) { uvA.setX(i, uvA.getX(i) * 0.5); uvB.setX(i, 0.5 + uvB.getX(i) * 0.5); }
    return merge([{ geo: a }, { geo: b }]);
  }
  async function loadNature(tr, spots) {
    const set = NATURE[tr.theme];
    if (!set) return;
    try {
      const kinds = [['tree', 0.55], ['shrub', 0.85], ['rock', 1.01]];
      const plan = new Map(); // model name -> spots
      for (const sp of spots) {
        const kind = kinds.find(([, lim]) => sp.r < lim)[0];
        const list = set[kind];
        const [name, scale] = list[Math.floor(((sp.r * 7.13) % 1) * list.length)];
        if (!plan.has(name)) plan.set(name, { scale, kind, spots: [] });
        plan.get(name).spots.push(sp);
      }
      const models = await Promise.all([...plan.keys()].map((n) => natureModel(n)));
      if (!r || r.trackKey !== tr) return;
      const group = new T.Group();
      const entries = [...plan.entries()].map(([name, info], i) => {
        const m = models[i], n = info.spots.length;
        const inst = (parts, shadow) => parts.map(({ geo, mat }) => { const im = new T.InstancedMesh(geo, mat, n); im.count = 0; im.castShadow = shadow; im.receiveShadow = true; im.frustumCulled = false; group.add(im); return im; });
        const e = {
          name, kind: info.kind, lod0: inst(m.lod0, true), lod1: inst(m.lod1, false),
          far: m.far ? (() => { const im = new T.InstancedMesh(impostorGeo(m.size), new T.MeshBasicMaterial({ map: m.far, alphaTest: 0.18, alphaToCoverage: true, side: T.DoubleSide, color: 0xd8d8d8 }), n); im.count = 0; im.frustumCulled = false; group.add(im); return im; })() : null,
          mats: info.spots.map((sp) => {
            const d = new T.Object3D();
            d.position.set(sp.x, groundAt(sp.x, sp.y) - 0.05, sp.y);
            d.rotation.y = sp.r * 40;
            d.scale.setScalar(info.scale * (0.8 + sp.s * 0.35));
            d.updateMatrix();
            return { m: d.matrix.clone(), x: sp.x, y: sp.y };
          }),
        };
        return e;
      });
      r.world.add(group);
      r.procTrees.visible = false;
      r.nature = { entries, group, lastAt: -1e9, lastPos: null };
    } catch (e) { console.warn('Nature models unavailable; keeping the simple trees.', e); }
  }
  // Put every plant in the right version for its distance from the nearest camera.
  function updateNature(cams) {
    const nat = r.nature;
    if (!nat || !cams.length) return;
    const now = performance.now();
    const p0 = cams[0].position;
    if (now - nat.lastAt < 180 && nat.lastPos && nat.lastPos.distanceTo(p0) < 6) return;
    nat.lastAt = now; nat.lastPos = p0.clone();
    const NEAR = r.mobile ? 34 : 55, MID = r.mobile ? 110 : 150, FAR = r.mobile ? 700 : 1000;
    const capNear = r.mobile ? 6 : 14;
    for (const e of nat.entries) {
      const ds = e.mats.map((it, i) => {
        let d = Infinity;
        for (const c of cams) d = Math.min(d, Math.hypot(c.position.x - it.x, c.position.z - it.y));
        return [d, i];
      }).sort((a, b) => a[0] - b[0]);
      // Trees: full detail close up, the impostor photo everywhere else.
      // Rocks: full detail (they're cheap). Shrubs: full detail near, left out far away.
      const rocky = e.kind === 'rock';
      const cap = e.far ? capNear : rocky ? (r.mobile ? 30 : 60) : (r.mobile ? 12 : 28);
      const reach = e.far ? NEAR : rocky ? MID * 2 : MID * 0.6;
      let n0 = 0, n1 = 0, nf = 0;
      for (const [d, i] of ds) {
        const m = e.mats[i].m;
        if (d < reach && n0 < cap) { for (const im of e.lod0) im.setMatrixAt(n0, m); n0++; }
        else if (e.far && d < FAR) { e.far.setMatrixAt(nf++, m); }
      }
      void n1;
      for (const im of e.lod0) { im.count = n0; im.instanceMatrix.needsUpdate = true; }
      for (const im of e.lod1) { im.count = n1; im.instanceMatrix.needsUpdate = true; }
      if (e.far) { e.far.count = nf; e.far.instanceMatrix.needsUpdate = true; }
    }
  }

  function treeMesh(kind, list) {
    let geo;
    if (kind === 'pine') {
      geo = merge([
        { geo: new T.CylinderGeometry(0.25, 0.35, 2.4, 6), matrix: M4(0, 1.2, 0), color: '#5b3d22' },
        { geo: new T.ConeGeometry(2.6, 5, 8), matrix: M4(0, 4.2, 0), color: '#2f5a2c' },
        { geo: new T.ConeGeometry(2.0, 4, 8), matrix: M4(0, 6.4, 0), color: '#356632' },
        { geo: new T.ConeGeometry(1.3, 3, 8), matrix: M4(0, 8.3, 0), color: '#3c7038' },
      ]);
    } else if (kind === 'palm') {
      const leaves = [];
      for (let k = 0; k < 7; k++) leaves.push({ geo: new T.BoxGeometry(3.4, 0.08, 0.7), matrix: M4(Math.cos((k / 7) * 6.28) * 1.5, 7.6, Math.sin((k / 7) * 6.28) * 1.5, -(k / 7) * 6.28, -0.35), color: '#3f8a3a' });
      geo = merge([{ geo: new T.CylinderGeometry(0.22, 0.32, 7.8, 7), matrix: M4(0.3, 3.9, 0, 0, -0.06), color: '#8a6a45' }, ...leaves]);
    } else {
      geo = merge([
        { geo: new T.CylinderGeometry(0.45, 0.5, 4, 8), matrix: M4(0, 2, 0), color: '#4f8f45' },
        { geo: new T.CylinderGeometry(0.3, 0.3, 1.6, 7), matrix: M4(0.75, 2.4, 0), color: '#4f8f45' },
        { geo: new T.CylinderGeometry(0.3, 0.3, 1.4, 7), matrix: M4(-0.7, 2.9, 0), color: '#4f8f45' },
      ]);
    }
    const mesh = new T.InstancedMesh(geo, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: kind !== 'palm' }), Math.max(1, list.length));
    const d = new T.Object3D();
    list.forEach((t, i) => {
      d.position.set(t.x, groundAt(t.x, t.y) - 0.2, t.y);
      d.rotation.set(0, t.r * 6.28, 0);
      d.scale.setScalar(t.s * (kind === 'cactus' ? 0.9 : 1.2));
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
    });
    mesh.count = list.length;
    mesh.computeBoundingSphere();
    return mesh;
  }

  // ---------- cars ----------
  function carMeshes(p) {
    let k = r.cars.get(p.id);
    if (k && k.color === p.color) return k;
    if (k) { r.scene.remove(k.group); k.paint.dispose(); k.lightMat?.dispose(); k.tail?.dispose(); }
    if (r.models) return modelCar(p);
    const g = new T.Group();
    const paint = r.mobile
      ? new T.MeshStandardMaterial({ color: p.color, metalness: 0.2, roughness: 0.32 })
      : new T.MeshPhysicalMaterial({ color: p.color, metalness: 0.15, roughness: 0.45, clearcoat: 1, clearcoatRoughness: 0.04 });
    const lightMat = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    const body = new T.Mesh(r.carGeo.body, paint), roof = new T.Mesh(r.carGeo.roof, paint);
    const glass = new T.Mesh(r.carGeo.glass, r.glass), trim = new T.Mesh(r.carGeo.trim, r.trim);
    g.add(body, roof, glass, trim, new T.Mesh(r.carGeo.lights, lightMat));
    for (const m of [body, roof, glass, trim]) m.castShadow = true;
    // Body roll and pitch happen on an inner group; the outer group sits on the road.
    const outer = new T.Group();
    outer.add(g);
    r.scene.add(outer);
    k = { group: outer, body: g, paint, lightMat, color: p.color, spin: 0, last: null, smokeT: 0, skid: [null, null], cabin: [roof, glass], gear: 1, wheelX: [1.4, -1.42] };
    r.cars.set(p.id, k);
    return k;
  }

  // A car from the detailed models: shared geometry, its own paint and tail lights.
  function modelCar(p) {
    const style = styleOf(p.id);
    const g = r.models[style].clone(true);
    const paint = r.mobile
      ? new T.MeshStandardMaterial({ color: p.color, metalness: 0.35, roughness: 0.3 })
      : new T.MeshPhysicalMaterial({ color: p.color, metalness: 0.3, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.03 });
    let tail = null;
    const cabin = [];
    g.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      const n = o.material.name;
      if (n === 'Paint') o.material = paint;
      else if (n === 'TailLight') { tail ||= o.material.clone(); o.material = tail; }
      else if (n === 'Glass') cabin.push(o);
    });
    const outer = new T.Group();
    outer.add(g);
    r.scene.add(outer);
    const k = { group: outer, body: g, paint, tail, color: p.color, spin: 0, last: null, smokeT: 0, skid: [null, null], cabin, gear: 1, wheelX: STYLE_WHEELS[style] };
    r.cars.set(p.id, k);
    return k;
  }

  const carPose = (p) => {
    const c = p.car, v = p.vis || { x: 0, y: 0, a: 0 };
    return { x: c.x + v.x, y: c.y + v.y, a: c.a + v.a };
  };

  function placeCars(dt, list) {
    let gn = 0;
    const GP = r.glows.geometry.attributes.position.array, GC = r.glows.geometry.attributes.color.array;
    const glow = (x, y, z, cr, cg, cb) => { if (gn >= r.maxGlows) return; GP[gn * 3] = x; GP[gn * 3 + 1] = y; GP[gn * 3 + 2] = z; GC[gn * 3] = cr; GC[gn * 3 + 1] = cg; GC[gn * 3 + 2] = cb; gn++; };
    const night = (THEMES[src.track.theme] || {}).sunset;
    const tr = src.track, mtx = new T.Matrix4(), wl = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), one = new T.Vector3(1, 1, 1);
    let wn = 0, sn = 0;
    const seen = new Set();
    for (const p of list) {
      seen.add(p.id);
      const k = carMeshes(p), c = p.car, pose = carPose(p);
      const i = c.i >= 0 ? c.i : 0;
      const y = roadY(tr, i, pose.x, pose.y);
      const fx = Math.cos(c.a), fy = Math.sin(c.a);
      const u = c.vx * fx + c.vy * fy;
      const pt = tr.pts[i];
      const pitchSlope = Math.atan(pt.slope * (fx * pt.tx + fy * pt.ty));
      k.group.position.set(pose.x, y, pose.y);
      k.group.rotation.set(0, -pose.a, 0);
      // Lean in corners, squat under power, dive under brakes.
      const lat = Math.max(-1, Math.min(1, (c.w * u) / 14));
      k.roll = (k.roll || 0) + (lat * 0.045 - (k.roll || 0)) * Math.min(1, dt * 8);
      k.pitch = (k.pitch || 0) + (Math.max(-0.04, Math.min(0.04, (c.ax || 0) * 0.0035)) - (k.pitch || 0)) * Math.min(1, dt * 8);
      k.body.rotation.set(k.roll, 0, pitchSlope + k.pitch);
      k.body.position.y = 0.02;
      const ghost = p.ghost > 0;
      k.paint.transparent = ghost; k.paint.opacity = ghost ? 0.45 : 1;
      // Brake lights.
      const braking = (p.brake || 0) > 0.1;
      if (k.lightMat) k.lightMat.color.setScalar(braking ? 1.8 : 0.9);
      if (k.tail) k.tail.emissiveIntensity = braking ? 3 : 0.8;
      k.group.updateMatrixWorld();
      // Light glows: brake lights flare when braking; headlights on at sunset.
      const wv = new T.Vector3();
      const lp = (lx, ly, lz) => wv.set(lx, ly, lz).applyMatrix4(k.body.matrixWorld);
      for (const z of [0.5, -0.5]) {
        lp(-2.25, 0.74, z);
        const b2 = (braking ? 0.55 : 0.1) * (r.fx ? 0.6 : 1); // bloom adds its own glow
        glow(wv.x, wv.y, wv.z, 1 * b2, 0.08 * b2, 0.05 * b2);
        if (night) { lp(2.2, 0.55, z * 1.1); glow(wv.x, wv.y, wv.z, 0.9, 0.85, 0.7); }
      }
      // A pop from the exhaust on a quick upshift.
      if (c.gear > (k.gear || 1) && (p.throttle || 0) > 0.6) { lp(-2.3, 0.32, 0.35); fx2([wv.x, wv.y - 0.3, wv.z], '#ffb347', 0.18); fx2([wv.x, wv.y - 0.3, wv.z], '#ff7a1f', 0.12); }
      k.gear = c.gear;
      // Wheels (instanced): spin with speed; fronts steer.
      k.spin += (u * dt) / CAR.wheelR;
      const [wxF, wxR] = k.wheelX;
      for (const [wx, wz, front] of [[wxF, 0.84, 1], [wxF, -0.84, 1], [wxR, 0.84, 0], [wxR, -0.84, 0]]) {
        // The model's spokes face +z (the right side): turn the left wheels round.
        const flip = wz < 0 && r.wheelParts;
        e.set(0, (front ? -c.steer : 0) + (flip ? Math.PI : 0), flip ? k.spin : -k.spin, 'YZX');
        q.setFromEuler(e);
        wl.compose(new T.Vector3(wx, CAR.wheelR, wz), q, one);
        mtx.multiplyMatrices(k.body.matrixWorld, wl);
        if (r.wheelParts) for (const wp of r.wheelParts) wp.setMatrixAt(wn, mtx);
        else r.wheels.setMatrixAt(wn, mtx);
        wn++;
      }
      // Soft shadow under the car.
      e.set(0, -pose.a, 0); q.setFromEuler(e);
      mtx.compose(new T.Vector3(pose.x, y + 0.04, pose.y), q, new T.Vector3(5.4, 1, 2.7));
      r.shadows.setMatrixAt(sn++, mtx);
      // Tyre smoke and skid marks when sliding; dust off the road.
      const slide = Math.max(c.slip || 0, c.spin || 0);
      const off = c.surf === 'grass' || c.surf === 'gravel';
      const rear = (s) => [pose.x - fx * 1.42 - fy * s * 0.84, y + 0.03, pose.y - fy * 1.42 + fx * s * 0.84];
      if (!off && slide > 0.14 && Math.abs(u) > 4) {
        k.smokeT -= dt;
        if (k.smokeT <= 0) { k.smokeT = 0.03; for (const s of [-1, 1]) { const rp = rear(s); fx2(rp, '#d9dadf', Math.min(1.4, slide * 3)); } }
        for (const [n, s] of [[0, -1], [1, 1]]) {
          const rp = rear(s), side = [-fy * 0.11, fx * 0.11];
          const a1 = [rp[0] + side[0], rp[1], rp[2] + side[1]], b1 = [rp[0] - side[0], rp[1], rp[2] - side[1]];
          if (k.skid[n]) addSkid(k.skid[n][0], k.skid[n][1], a1, b1);
          k.skid[n] = [a1, b1];
        }
      } else k.skid = [null, null];
      if (off && Math.abs(u) > 5 && Math.random() < 0.25) fx2(rear(Math.random() < 0.5 ? -1 : 1), c.surf === 'gravel' ? (THEMES[tr.theme]?.gravel || '#c8b48a') : '#8a7a50', 0.8);
    }
    for (const [id, k] of r.cars) if (!seen.has(id)) { k.group.visible = false; } else k.group.visible = true;
    r.wheels.count = wn; r.wheels.instanceMatrix.needsUpdate = true;
    if (r.wheelParts) for (const wp of r.wheelParts) { wp.count = wn; wp.instanceMatrix.needsUpdate = true; }
    r.shadows.count = sn; r.shadows.instanceMatrix.needsUpdate = true;
    r.glows.geometry.setDrawRange(0, gn);
    r.glows.geometry.attributes.position.needsUpdate = true;
    r.glows.geometry.attributes.color.needsUpdate = true;
  }
  function fx2(p, color, life) {
    parts.push({ x: p[0], y: p[2], h: p[1] + 0.3, vx: (Math.random() - 0.5) * 2, vy: (Math.random() - 0.5) * 2, vh: 0.8 + Math.random(), life, max: life, color, g: -0.4, grow: 1 });
  }

  function updateParticles(dt) {
    for (const q of parts) { q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.h += q.vh * dt; q.vh -= q.g * dt; q.vx *= 0.97; q.vy *= 0.97; }
    for (let i = parts.length - 1; i >= 0; i--) if (parts[i].life <= 0) parts.splice(i, 1);
    if (parts.length > r.maxParts) parts.splice(0, parts.length - r.maxParts);
    const P = r.points.geometry.attributes.position.array, C = r.points.geometry.attributes.color.array, col = new T.Color();
    parts.forEach((q, i) => {
      P[i * 3] = q.x; P[i * 3 + 1] = q.h; P[i * 3 + 2] = q.y;
      col.set(q.color).multiplyScalar(Math.min(1, (q.life / q.max) * 1.4));
      C[i * 3] = col.r; C[i * 3 + 1] = col.g; C[i * 3 + 2] = col.b;
    });
    r.points.geometry.setDrawRange(0, parts.length);
    r.points.geometry.attributes.position.needsUpdate = true;
    r.points.geometry.attributes.color.needsUpdate = true;
  }

  // ---------- cameras ----------
  function chaseCam(p, dt, cell) {
    let cam = r.cams.get(p.id);
    if (!cam) { cam = new T.PerspectiveCamera(62, 16 / 9, 0.3, 3200); cam.st = null; r.cams.set(p.id, cam); }
    const c = p.car, pose = carPose(p), tr = src.track;
    const y = roadY(tr, Math.max(0, c.i), pose.x, pose.y);
    const u = Math.hypot(c.vx, c.vy);
    const mode = phone ? r.camMode : 0; // 0 chase, 1 cockpit, 2 bonnet, 3 far chase
    // The camera's heading lags the car a little, so you see it rotate in a slide.
    if (!cam.st || Math.hypot(cam.st.x - pose.x, cam.st.y - pose.y) > 40) cam.st = { a: pose.a, x: pose.x, y: pose.y, h: y };
    const k = 1 - Math.exp(-dt * (mode === 1 || mode === 2 ? 30 : 6));
    cam.st.a += angDiff(pose.a, cam.st.a) * k;
    cam.st.h += (y - cam.st.h) * (1 - Math.exp(-dt * 8));
    cam.st.x = pose.x; cam.st.y = pose.y;
    const fx = Math.cos(cam.st.a), fy = Math.sin(cam.st.a);
    // Bumps: a little shake on curbs, grass and gravel (and more the faster you go).
    const rough = c.surf === 'curb' ? 0.02 : c.surf === 'gravel' ? 0.05 : c.surf === 'grass' ? 0.03 : 0.0015;
    const shake = rough * Math.min(1, u / 30);
    const tt = performance.now() / 1000;
    const sh = (f) => Math.sin(tt * f) * Math.sin(tt * f * 0.37 + 1.3) * shake;
    // Your head (and the chase camera) lean with the g-forces.
    cam.gx = (cam.gx || 0) + (Math.max(-1.6, Math.min(1.6, (c.ay || 0) / 9.81)) - (cam.gx || 0)) * Math.min(1, dt * 5);
    cam.gz = (cam.gz || 0) + (Math.max(-1.4, Math.min(1.4, (c.ax || 0) / 9.81)) - (cam.gz || 0)) * Math.min(1, dt * 5);
    const k3 = r.cars.get(p.id);
    const inside = mode === 1;
    if (k3) for (const m of k3.cabin) m.visible = !inside;
    r.cockpit.visible = inside;
    if (mode === 1 || mode === 2) { // cockpit / bonnet camera, fixed to the car
      const body = k3 ? k3.body : null;
      if (body) body.updateMatrixWorld();
      const eye = mode === 1 ? new T.Vector3(-0.15 - cam.gz * 0.03, 1.08 + sh(31), -0.38 + cam.gx * 0.04) : new T.Vector3(0.7, 1.12 + sh(29), 0);
      const ahead = new T.Vector3(30, mode === 1 ? 0.6 : 0.7, cam.gx * (mode === 1 ? -0.6 : 0));
      if (body) { eye.applyMatrix4(body.matrixWorld); ahead.applyMatrix4(body.matrixWorld); }
      cam.position.copy(eye);
      cam.up.set(0, 1, 0);
      cam.lookAt(ahead);
      if (mode === 1 && body) {
        r.cockpit.position.copy(new T.Vector3().setFromMatrixPosition(body.matrixWorld));
        r.cockpit.quaternion.setFromRotationMatrix(body.matrixWorld);
        r.cockpit.userData.wheel.rotation.x = c.steer * 4;
      }
    } else {
      const back = mode === 3 ? 10.5 : 6.6, up = mode === 3 ? 3.6 : 2.15;
      const side = -cam.gx * 0.45; // the car swings out a touch in the frame through corners
      const sx = -fy * side, sy = fx * side;
      cam.position.set(pose.x - fx * back + sx, cam.st.h + up + sh(23) * 6 - cam.gz * 0.12, pose.y - fy * back + sy);
      cam.lookAt(pose.x + fx * 3, cam.st.h + 1.05, pose.y + fy * 3);
    }
    // Wider view the faster you go: a sense of speed.
    const fov = (mode === 1 ? 68 : mode === 2 ? 66 : 60) + Math.min(14, u * 0.2);
    cam.fov += (fov - cam.fov) * Math.min(1, dt * 4);
    return cam;
  }

  // TV broadcast: trackside cameras following the leader or the closest fight.
  function broadcastCam(dt, t) {
    const cam = r.chase, B = r.bcast;
    const order = standings();
    if (!order.length || src.phase === 'lobby' || src.phase === 'countdown') {
      // Slow flyover of the grid / the circuit.
      const s0 = src.track.pts[0];
      const a = t * 0.08;
      const target = src.phase === 'countdown' && order.length ? carPose(order[order.length - 1]) : { x: s0.x, y: s0.y };
      const d = src.phase === 'countdown' ? 45 : 380;
      cam.position.set(target.x + Math.cos(a) * d, s0.h + (src.phase === 'countdown' ? 14 : 160), target.y + Math.sin(a) * d);
      cam.lookAt(target.x, s0.h, target.y);
      cam.fov = 50;
      return cam;
    }
    B.focusT -= dt;
    if (!B.focus || B.focusT <= 0 || !order.includes(B.focus)) {
      // Follow the people in the room (not the AI): take turns, favouring
      // whoever is in a close fight; with no one racing, the leader.
      const humans = order.filter((p) => !p.ai && !p.finished);
      if (humans.length) {
        B.turn = (B.turn || 0) + 1;
        const fight = humans.filter((p) => { const i = order.indexOf(p); return i > 0 && (order[i - 1].prog - p.prog) * src.track.ds < 35; });
        const pool = fight.length ? fight : humans;
        B.focus = pool[B.turn % pool.length];
      } else B.focus = order.find((p) => !p.finished) || order[0];
      B.focusT = 9;
    }
    const p = B.focus, pose = carPose(p), tr = src.track;
    const y = roadY(tr, Math.max(0, p.car.i), pose.x, pose.y);
    // The trackside camera the car is approaching (or just passing).
    const N = tr.N;
    let bc = r.bcams[0], bd = Infinity;
    for (const c of r.bcams) {
      const ahead = (c.i - p.car.i + N) % N;
      const score = ahead < N - 60 / tr.ds ? ahead : ahead - N; // allow a little behind
      if (score > -60 / tr.ds && score < bd) { bd = score; bc = c; }
    }
    if (B.cam !== bc) { B.cam = bc; B.cut = true; }
    cam.position.set(bc.x, bc.h, bc.y);
    const look = new T.Vector3(pose.x + Math.cos(pose.a) * 4, y + 1, pose.y + Math.sin(pose.a) * 4);
    if (!B.look || B.cut) B.look = look.clone();
    B.look.lerp(look, B.cut ? 1 : 1 - Math.exp(-dt * 10));
    B.cut = false;
    cam.lookAt(B.look);
    const dist = cam.position.distanceTo(look);
    cam.fov = Math.max(6, Math.min(55, (2 * Math.atan(9 / dist) * 180) / Math.PI));
    return cam;
  }

  function standings() {
    return [...src.players.values()].filter((p) => p.inRace).sort((a, b) => {
      if (a.finished && b.finished) return a.place - b.place;
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      return b.prog - a.prog;
    });
  }

  // ---------- HUD ----------
  function hudCar(ctx, cell, p, order, t) {
    const { x, y, w, h } = cell, c = p.car;
    const s = Math.min(w / 640, h / 360) * (phone ? 1.0 : 1.15);
    const kmh = Math.round(Math.abs(c.vx * Math.cos(c.a) + c.vy * Math.sin(c.a)) * 3.6);
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    // Speed, gear and revs (bottom centre on the TV, bottom middle on the phone between the controls).
    const cx = x + w / 2, by = y + h - 18 * s;
    const R = 58 * s;
    const rpm = Math.min(1, c.rpm / CAR.redline);
    ctx.lineCap = 'round';
    ctx.lineWidth = 9 * s; ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath(); ctx.arc(cx, by - 8 * s, R, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
    ctx.strokeStyle = rpm > 0.9 ? '#ff3b3b' : rpm > 0.78 ? '#ffd23f' : '#ffffff';
    ctx.beginPath(); ctx.arc(cx, by - 8 * s, R, Math.PI * 1.08, Math.PI * (1.08 + 0.84 * rpm)); ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 6 * s;
    ctx.font = `900 ${Math.round(34 * s)}px system-ui, sans-serif`;
    ctx.fillText(String(kmh), cx, by - 22 * s);
    ctx.font = `700 ${Math.round(11 * s)}px system-ui, sans-serif`;
    ctx.fillText('KM/H', cx, by - 8 * s);
    ctx.font = `900 ${Math.round(20 * s)}px system-ui, sans-serif`;
    ctx.fillStyle = rpm > 0.9 ? '#ff6b6b' : '#ffd23f';
    ctx.fillText(c.rev ? 'R' : String(c.gear), cx, by + 12 * s);
    // Tyre temperature: blue = cold, green = in the window, red = overheating.
    const tt = c.tt ?? 85;
    ctx.font = `800 ${Math.round(11 * s)}px system-ui, sans-serif`;
    ctx.fillStyle = tt < 65 ? '#6ec1ff' : tt > 108 ? '#ff6b6b' : '#3ddc97';
    ctx.textAlign = 'right';
    ctx.fillText(`TYRES ${Math.round(tt)}°`, cx - R - 14 * s, by + 4 * s);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff';
    if (p.assists === 0) ctx.fillText('MANUAL', cx + R + 14 * s, by + 4 * s);
    if (c.lock) { ctx.fillStyle = '#ff6b6b'; ctx.fillText('LOCKED', cx + R + 14 * s, by - 10 * s); }
    else if ((c.spin || 0) > 0.2) { ctx.fillStyle = '#ffd23f'; ctx.fillText('WHEELSPIN', cx + R + 14 * s, by - 10 * s); }
    ctx.textAlign = 'center';
    // Position and lap, top left.
    const pos = order.indexOf(p) + 1;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff';
    ctx.font = `900 ${Math.round(30 * s)}px system-ui, sans-serif`;
    ctx.fillText(p.finished ? `🏁 ${ord(p.place)}` : `P${pos}`, x + 14 * s, y + (phone ? 70 : 38) * s);
    ctx.font = `700 ${Math.round(13 * s)}px system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    const laps = src.track.laps, lap = Math.min(laps, Math.max(1, Math.floor(p.prog / src.track.N) + 1));
    const line2 = `/${order.length}   LAP ${lap}/${laps}`;
    ctx.fillText(p.finished ? '' : line2, x + (14 + 46) * s, y + (phone ? 70 : 38) * s);
    // Lap times, top right.
    // (On a phone, top centre: the RESET button sits top right.)
    ctx.textAlign = phone ? 'center' : 'right';
    const tx = phone ? cx : x + w - 14 * s;
    const now = src.phase === 'play' ? (src.time || 0) - (p.lapStart || 0) : 0;
    ctx.font = `800 ${Math.round(16 * s)}px ui-monospace, monospace`;
    ctx.fillStyle = '#fff';
    ctx.fillText(fmtTime(now), tx, y + (phone ? 64 : 32) * s);
    ctx.font = `600 ${Math.round(12 * s)}px ui-monospace, monospace`;
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    if (p.bestLap) ctx.fillText(`BEST ${fmtTime(p.bestLap)}`, tx, y + (phone ? 80 : 48) * s);
    // Name tag on split screens.
    if (!phone) {
      ctx.textAlign = 'left';
      ctx.fillStyle = p.color;
      ctx.font = `800 ${Math.round(14 * s)}px system-ui, sans-serif`;
      ctx.fillText(p.name, x + 14 * s, y + 58 * s);
    }
    // Messages.
    ctx.textAlign = 'center';
    if (c.drift > 0.25) {
      ctx.fillStyle = '#ffb347'; ctx.font = `900 ${Math.round(26 * s)}px system-ui`;
      ctx.fillText(`DRIFT ${Math.round(c.dpts || 0).toLocaleString()}`, cx, y + h * 0.3);
    } else if (c.dlast && p._dshow !== c.dn) { p._dshow = c.dn; p._dT = performance.now(); }
    if (p._dT && performance.now() - p._dT < 1800 && c.dlast) {
      ctx.fillStyle = '#ffd23f'; ctx.font = `900 ${Math.round(22 * s)}px system-ui`;
      ctx.fillText(`+${c.dlast.toLocaleString()} drift`, cx, y + h * 0.3);
    }
    if (c.abrk > 0.15 && src.phase === 'play') { ctx.fillStyle = '#ff6b6b'; ctx.font = `800 ${Math.round(12 * s)}px system-ui`; ctx.fillText('BRAKE ASSIST', cx, by - 108 * s); }
    if (c.draft > 0.3 && src.phase === 'play') { ctx.fillStyle = '#8fd3ff'; ctx.font = `900 ${Math.round(14 * s)}px system-ui`; ctx.fillText('SLIPSTREAM', cx, by - 92 * s); }
    if (p.wrongWay > 1) { ctx.fillStyle = '#ff4d4d'; ctx.font = `900 ${Math.round(28 * s)}px system-ui`; ctx.fillText('WRONG WAY', cx, y + h * 0.35); }
    const stuck = src.phase === 'play' && !p.finished && Math.hypot(c.vx, c.vy) < 3 && (p.throttle || 0) > 0.5;
    if (stuck) { ctx.fillStyle = '#ffd23f'; ctx.font = `800 ${Math.round(13 * s)}px system-ui`; ctx.fillText('Stuck? Press RESET', cx, y + h * 0.42); }
    if (!p.connected) { ctx.fillStyle = '#ffb4b4'; ctx.font = `800 ${Math.round(16 * s)}px system-ui`; ctx.fillText('reconnecting…', cx, y + h * 0.5); }
    ctx.restore();
    if (opts.minimap !== false) minimap(ctx, x + 10 * s, y + h - (phone ? 120 : 110) * s, 100 * s, p);
  }

  function minimap(ctx, x, y, size, me) {
    const m = r.mini, tr = src.track;
    if (!m) return;
    const b = tr.bounds, sc = size / Math.max(b.x1 - b.x0, b.y1 - b.y0);
    const X = (v) => x + (v - b.x0) * sc, Y = (v) => y + (v - b.y0) * sc * 1;
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath(); m.xs.forEach((v, i) => (i ? ctx.lineTo(X(v), Y(m.ys[i])) : ctx.moveTo(X(v), Y(m.ys[i])))); ctx.closePath(); ctx.stroke();
    ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff'; ctx.stroke();
    for (const p of src.players.values()) {
      if (!p.inRace) continue;
      const pose = carPose(p);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(X(pose.x), Y(pose.y), p === me ? 4.5 : 3, 0, 7); ctx.fill();
      if (p === me) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); }
    }
    ctx.restore();
  }

  // The TV's broadcast graphics: timing tower and the start lights.
  function hudTower(ctx, W, H, order) {
    const s = H / 1080, x = 30 * s;
    let y = 40 * s;
    ctx.save();
    ctx.fillStyle = 'rgba(8,10,20,0.78)';
    ctx.fillRect(x, y, 360 * s, 58 * s);
    ctx.fillStyle = '#fff';
    ctx.font = `900 ${Math.round(26 * s)}px system-ui, sans-serif`;
    ctx.textAlign = 'left';
    const leader = order[0];
    const lap = leader ? Math.min(src.track.laps, Math.max(1, Math.floor(leader.prog / src.track.N) + 1)) : 1;
    ctx.fillText(`LAP ${lap}/${src.track.laps}`, x + 16 * s, y + 38 * s);
    ctx.font = `700 ${Math.round(17 * s)}px system-ui, sans-serif`;
    ctx.fillStyle = '#9aa3b8';
    ctx.textAlign = 'right';
    ctx.fillText(src.track.name.toUpperCase(), x + 344 * s, y + 36 * s);
    y += 64 * s;
    order.forEach((p, i) => {
      ctx.fillStyle = i % 2 ? 'rgba(8,10,20,0.72)' : 'rgba(16,18,32,0.72)';
      ctx.fillRect(x, y, 360 * s, 44 * s);
      ctx.fillStyle = p.color; ctx.fillRect(x, y, 7 * s, 44 * s);
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'left';
      ctx.font = `900 ${Math.round(22 * s)}px system-ui, sans-serif`;
      ctx.fillText(String(i + 1), x + 18 * s, y + 30 * s);
      ctx.font = `700 ${Math.round(20 * s)}px system-ui, sans-serif`;
      ctx.fillText(p.name.slice(0, 14), x + 54 * s, y + 30 * s);
      ctx.textAlign = 'right';
      ctx.font = `600 ${Math.round(17 * s)}px ui-monospace, monospace`;
      let gap = '';
      if (p.finished) gap = '🏁';
      else if (i === 0) gap = 'LEADER';
      else {
        const ahead = order[i - 1], sp = Math.max(8, Math.hypot(p.car.vx, p.car.vy));
        gap = `+${(((ahead.finished ? (src.track.laps * src.track.N) : ahead.prog) - p.prog) * src.track.ds / sp).toFixed(1)}`;
      }
      ctx.fillStyle = p === r.bcast.focus ? '#ffd23f' : '#cfd6e6';
      ctx.fillText(gap, x + 344 * s, y + 29 * s);
      y += 46 * s;
    });
    ctx.restore();
  }

  function lightsHud(ctx, W, H) {
    if (src.phase !== 'countdown' && !(src.phase === 'play' && (src.time || 0) < 1.2)) return;
    const s = Math.min(W, H) / 1080, n = 5;
    const on = src.phase === 'countdown' ? Math.min(5, Math.floor((4 - (src.timer ?? 4)) / 0.75) + 1) : 0;
    const green = src.phase === 'play';
    const x0 = W / 2 - (n * 90 * s) / 2, y = H * 0.16;
    ctx.save();
    ctx.fillStyle = 'rgba(10,10,14,0.85)';
    ctx.beginPath(); ctx.roundRect(x0 - 16 * s, y - 50 * s, (n * 90 + 32) * s, 100 * s, 18 * s); ctx.fill();
    for (let k = 0; k < n; k++) {
      ctx.fillStyle = green ? '#3dff7a' : k < on ? '#ff2626' : '#2a0a0a';
      ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = (green || k < on) ? 24 * s : 0;
      ctx.beginPath(); ctx.arc(x0 + (k + 0.5) * 90 * s, y, 32 * s, 0, 7); ctx.fill();
    }
    ctx.restore();
  }

  function adapt(dt) {
    // Keep the frame rate up: drop resolution if frames run slow, raise it again if there's room.
    r.frameTimes.push(dt);
    if (r.frameTimes.length < 40) return;
    const avg = r.frameTimes.reduce((a, b) => a + b, 0) / r.frameTimes.length;
    r.frameTimes.length = 0;
    let next = r.ratio;
    // Slow frames: give up the extras one at a time, then resolution.
    if (avg > 0.024 && r.fx?.aoOk) { r.fx.aoOk = false; return; }
    if (avg > 0.024 && r.shadowsOk) { r.shadowsOk = false; return; }
    if (avg > 0.024 && r.fx?.bloomOk) { r.fx.bloomOk = false; return; }
    if (avg > 0.024) next = Math.max(0.6, r.ratio * 0.85);
    else if (avg < 0.0175 && r.ratio < r.maxRatio) next = Math.min(r.maxRatio, r.ratio * 1.08);
    if (Math.abs(next - r.ratio) > 0.02) { r.ratio = next; r.renderer.setPixelRatio(next); r.size = ''; }
  }

  let lastT = 0;
  return {
    fx,
    setCam(mode) { if (r) r.camMode = mode % 4; },
    get camMode() { return r ? r.camMode : 0; },
    update() {},
    stats() { return r ? { calls: r.renderer.info.render.calls, tris: r.renderer.info.render.triangles, ratio: r.ratio, fx: !!r.fx, proc: r.procTrees?.visible, nature: r.nature ? r.nature.entries.map((e) => [e.name, e.lod0[0]?.count, e.lod1[0]?.count, e.far?.count ?? '-', e.mats.length]) : null } : null; },
    draw(ctx, W, H, t) {
      const dt = Math.min(0.1, Math.max(0, t - lastT));
      lastT = t;
      if (failed || !r) {
        ctx.fillStyle = '#0b0a1e'; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = '700 22px system-ui';
        ctx.fillText(failed || 'Loading 3D…', W / 2, H / 2);
        return;
      }
      if (r.trackKey !== src.track) buildCircuit();
      const key = `${W}x${H}`;
      if (r.size !== key) {
        r.renderer.setSize(W, H, false);
        r.fx?.composer.setSize(W, H, false);
        r.canvas.style.width = W + 'px'; r.canvas.style.height = H + 'px'; r.size = key;
      }
      adapt(dt);
      ctx.clearRect(0, 0, W, H);
      const racers = [...src.players.values()].filter((p) => p.inRace);
      placeCars(dt, racers);
      updateParticles(dt);
      // Start lights on the gantry.
      if (r.lights) {
        const on = src.phase === 'countdown' ? Math.min(5, Math.floor((4 - (src.timer ?? 4)) / 0.75) + 1) : 0;
        r.lights.forEach((m, k) => m.material.color.set(src.phase === 'play' && (src.time || 0) < 3 ? 0x2bff6a : k < on ? 0xff1a1a : 0x220808));
      }
      // The crowd bounces.
      if (r.crowd && r.crowdBase.length) {
        const m = new T.Matrix4();
        const hype = src.phase === 'play' || src.phase === 'roundover' ? 1 : 0.3;
        for (let i = 0; i < r.crowdBase.length; i += 3) { // a third of them each frame
          const b = r.crowdBase[(i + Math.floor(t * 60) % 3) % r.crowdBase.length];
          m.copy(b.mtx); m.elements[13] += Math.max(0, Math.sin(t * 9 + b.ph)) * 0.25 * hype;
          r.crowd.setMatrixAt((i + Math.floor(t * 60) % 3) % r.crowdBase.length, m);
        }
        r.crowd.instanceMatrix.needsUpdate = true;
      }
      const order = standings();
      const top = opts.top || 0;
      let views;
      if (phone) {
        const me = src.players.get(opts.viewer);
        views = [{ cell: { x: 0, y: 0, w: W, h: H }, p: me && me.inRace ? me : null }];
      } else {
        const split = opts.splitIds ? racers.filter((p) => opts.splitIds().has(p.id)) : racers;
        views = split.length && src.phase !== 'lobby' ? layout(split.length, W, H).map((cell, i) => ({ cell, p: split[i] || null })) : [{ cell: { x: 0, y: 0, w: W, h: H }, p: null }];
      }
      r.renderer.info.autoReset = false;
      r.renderer.info.reset();
      // Real shadows only when there's a single view to draw (and frames are keeping up).
      const shadows = views.length === 1 && r.shadowsOk;
      r.sun.castShadow = shadows;
      r.shadows.visible = true;
      r.bline.visible = phone && opts.brakingLine?.() !== false && src.phase !== 'lobby';
      if (!phone) { r.cockpit.visible = false; for (const k of r.cars.values()) for (const m of k.cabin) m.visible = true; }
      for (const v of views) {
        const cam = v.p ? chaseCam(v.p, dt, v.cell) : broadcastCam(dt, t);
        if (shadows) {
          // Keep the shadow box around what the camera is looking at.
          const f = v.p ? carPose(v.p) : r.bcast.focus ? carPose(r.bcast.focus) : { x: cam.position.x, y: cam.position.z };
          const fy2 = v.p ? roadY(src.track, Math.max(0, v.p.car.i), f.x, f.y) : 0;
          r.sun.target.position.set(f.x, fy2, f.y);
          r.sun.position.copy(r.sunDir).multiplyScalar(150).add(r.sun.target.position);
          r.sun.target.updateMatrixWorld();
        }
        cam.aspect = v.cell.w / v.cell.h;
        cam.updateProjectionMatrix();
        v.cam = cam;
        if (r.fx) continue; // drawn by the finishing pass below
        r.renderer.setViewport(v.cell.x, H - v.cell.y - v.cell.h, v.cell.w, v.cell.h);
        r.renderer.setScissor(v.cell.x, H - v.cell.y - v.cell.h, v.cell.w, v.cell.h);
        r.renderer.render(r.scene, cam);
      }
      if (r.fx) {
        const fx = r.fx;
        fx.views.views = views;
        // Ambient occlusion needs a single camera: the TV's one-view screens only.
        if (fx.ao) { fx.ao.enabled = fx.aoOk && views.length === 1; if (fx.ao.enabled) fx.ao.camera = views[0].cam; }
        fx.bloom.blendMode.opacity.value = fx.bloomOk ? 1 : 0;
        r.renderer.setScissorTest(false);
        fx.composer.render(dt);
        r.renderer.setScissorTest(true);
      }
      // 2D layer on top.
      for (const v of views) if (v.p && src.phase !== 'lobby') hudCar(ctx, { ...v.cell, y: v.cell.y + (phone ? 0 : 0), h: v.cell.h }, v.p, order, t);
      if (!phone && src.phase !== 'lobby') {
        if (views.length === 1 && !views[0].p) { hudTower(ctx, W, H, order); minimap(ctx, W - 250 * (H / 1080), H - 250 * (H / 1080), 220 * (H / 1080), r.bcast.focus); }
        if (views.length > 1) { ctx.fillStyle = '#000'; for (const v of views) { ctx.fillRect(v.cell.x, v.cell.y, v.cell.w, 2); ctx.fillRect(v.cell.x, v.cell.y, 2, v.cell.h); } }
      }
      lightsHud(ctx, W, H);
      updateNature(views.map((v) => v.cam).filter(Boolean));
      void top;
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
