/* Atlas 3D starter for three.js (BIBLE section 13).
 *
 * Builds the light rig and the materials in BIBLE 13.5 from a palette, so 3D scenes match the 2D screens.
 * You pass THREE in, so this works with npm ("three") or a CDN import map.
 *
 *   import * as THREE from 'three';
 *   import { atlas3d } from './atlas-3d.js';
 *   const a = atlas3d(THREE, palette, base);   // palette = palettes/<id>.json, base = tokens/base.json
 *   a.setupRenderer(renderer);                 // AgX tone mapping, soft shadows, sRGB
 *   a.addRig(scene);                            // key (top-left), fill, rim, ambient; returns the lights
 *   const orb = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 64), a.material('glossOrb'));
 *   const knob = a.knob({ radius: 1, mesh: true }); scene.add(knob.group); knob.setValue(0.6);
 *   const tile = a.tile({ w: 1, h: 1, depth: 0.06 }); scene.add(tile);
 *   a.heroCamera(camera, target);              // 3/4 view, 25 deg turn, 10 deg down, 65mm lens
 *
 * Bloom and depth of field need three's postprocessing (UnrealBloomPass with threshold base.light.bloomThreshold,
 * BokehPass); they are left to you because they live in three/examples.
 */
export function atlas3d(THREE, palette, base) {
  const L = base.light, M = base.materials, C = base.camera;
  const dark = palette.mode === 'dark';
  const col = role => new THREE.Color(palette[role]);
  const tint = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);

  function setupRenderer(renderer) {
    renderer.toneMapping = THREE.AgXToneMapping ?? THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(col('bg'), 1);
    return renderer;
  }

  function addRig(scene) {
    const key = new THREE.DirectionalLight(tint('#fff6ea', palette.glow, L.key.tintToGlow), 2.6 * L.key.strength);
    key.position.set(...L.key.position);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 8;            // soft, like the screens
    key.shadow.bias = -0.0004;
    const s = L.key.size * 2;
    Object.assign(key.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 0.1, far: 30 });
    const fill = new THREE.DirectionalLight(dark ? tint('#dfe8f2', palette.bg, 0.1) : new THREE.Color('#e6eef7'), 2.6 * L.fill.strength);
    fill.position.set(...L.fill.position);
    const rim = new THREE.DirectionalLight(col('accent'), 2.6 * (dark ? L.rim.strengthDark : L.rim.strengthLight));
    rim.position.set(...L.rim.position);
    const amb = new THREE.HemisphereLight(new THREE.Color('#ffffff'), col('bg'), L.environment.strength * 2);
    scene.add(key, key.target, fill, rim, amb);
    scene.background = col('bg');
    return { key, fill, rim, ambient: amb };
  }

  const cache = {};
  function material(name) {
    if (cache[name]) return cache[name];
    const m = M[name];
    if (!m) throw new Error(`Unknown Atlas material "${name}". Known: ${Object.keys(M).filter(k => k[0] !== '$').join(', ')}`);
    const p = {
      color: col(m.from), roughness: m.roughness ?? 0.5, metalness: m.metalness ?? 0,
      clearcoat: m.clearcoat ?? 0, clearcoatRoughness: m.clearcoatRoughness ?? 0.3,
      transmission: m.transmission ?? 0, ior: m.ior ?? 1.5, thickness: m.thickness ?? 0,
      sheen: m.sheen ?? 0, sheenRoughness: m.sheenRoughness ?? 0.5, anisotropy: m.anisotropy ?? 0,
      specularIntensity: m.specular != null ? m.specular / 0.5 : 1,
    };
    if (m.sheen) p.sheenColor = tint(palette[m.from], '#ffffff', 0.35);
    if (m.emissive) { p.emissive = col(m.emissive); p.emissiveIntensity = m.emissiveStrength ?? 1; }
    if (name === 'mattePanel' && dark) p.color = tint('#111111', palette.surface, 0.35);
    return (cache[name] = new THREE.MeshPhysicalMaterial(p));
  }

  // Shadow-only ground so objects sit on the palette background with a soft contact shadow (BIBLE 13.2 rule 2).
  function ground(size = 40) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.ShadowMaterial({ color: col('text'), opacity: dark ? 0.35 : 0.16 }));
    g.rotation.x = -Math.PI / 2; g.receiveShadow = true; return g;
  }

  // Rounded extruded tile (S8, S10): depth 4 to 8% of its width, bevel catching the key light.
  function tile({ w = 1, h = 1, depth = 0.06, radius = 0.14, mat = dark ? 'mattePanel' : 'softPlastic' } = {}) {
    const s = new THREE.Shape(), x = -w / 2, y = -h / 2, r = Math.min(radius, w / 2, h / 2);
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
    const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: depth * 0.35, bevelThickness: depth * 0.35, bevelSegments: 6, curveSegments: 24 });
    const mesh = new THREE.Mesh(geo, material(mat));
    mesh.castShadow = mesh.receiveShadow = true; return mesh;
  }

  // Knob (S6, S7): metal ring, matte or fabric-mesh face, accent indicator. setValue(0..1) turns it over a 270 deg sweep.
  function knob({ radius = 1, height = 0.35, mesh = false, sweep = 270 } = {}) {
    const group = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 96), material('brushedMetal'));
    const face = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.93, radius * 0.95, height * 1.04, 96), material(mesh ? 'fabricMesh' : 'clay'));
    const dot = new THREE.Mesh(new THREE.CapsuleGeometry(radius * 0.035, radius * 0.16, 6, 12), material('led'));
    dot.rotation.x = Math.PI / 2; dot.position.set(0, height * 0.53, -radius * 0.68);
    const spin = new THREE.Group(); spin.add(face, dot);
    group.add(ring, spin);
    [ring, face].forEach(o => { o.castShadow = o.receiveShadow = true; });
    group.position.y = height / 2;
    const setValue = v => { spin.rotation.y = -THREE.MathUtils.degToRad(-sweep / 2 + Math.max(0, Math.min(1, v)) * sweep); };
    setValue(0);
    return { group, setValue };
  }

  // Hero camera (BIBLE 13.6): 3/4 view, turn and pitch from base.camera.hero, lens in mm on a 36mm-wide sensor.
  function heroCamera(camera, target = new THREE.Vector3(), distance = 6) {
    const h = C.hero, yaw = THREE.MathUtils.degToRad(h.yaw), pitch = THREE.MathUtils.degToRad(h.pitch);
    if (camera.isPerspectiveCamera) { camera.filmGauge = 36; camera.setFocalLength(h.lensMm); }
    camera.position.set(target.x + Math.sin(yaw) * Math.cos(pitch) * distance, target.y + Math.sin(pitch) * distance,
      target.z + Math.cos(yaw) * Math.cos(pitch) * distance);
    camera.lookAt(target); camera.updateProjectionMatrix?.();
    return camera;
  }

  return { setupRenderer, addRig, material, ground, tile, knob, heroCamera, color: col };
}
