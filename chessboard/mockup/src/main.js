// 3D mockup of the remote chess board (Iteration 1 and Iteration 2), built to the dimensions in
// chessboard/sim/core/geometry.js. Units: millimetres inside `model`, scaled to 1 unit = 100 mm.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { atlas3d } from './atlas/atlas-3d.js';
import palette from './atlas/clay.json';
import base from './atlas/base.json';
import { SQ, BOARD, BASE, HEIGHT, PARK_SLOTS, FRAME, DECK, LED_FILE_Y, LED_RANK_X, sqCenter } from '../../sim/core/geometry.js';
import { parseFEN, START_FEN, makeMove, uciToMove, sqIndex } from '../../sim/core/chess.js';
import DESIGN_MESHES from './designs/index.js';

const A = atlas3d(THREE, palette, base);
const canvas = document.querySelector('canvas');
const renderer = A.setupRenderer(new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }));
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const rig = A.addRig(scene);
rig.key.shadow.camera.left = -5; rig.key.shadow.camera.right = 5; rig.key.shadow.camera.top = 5; rig.key.shadow.camera.bottom = -5;
rig.key.shadow.camera.far = 40; rig.key.shadow.mapSize.set(4096, 4096); rig.key.shadow.radius = 4; rig.key.shadow.bias = -0.0002;
rig.key.position.set(-4, 7, 4);
scene.add(A.ground(60));

const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 200);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.target.set(0, 0.35, 0);
controls.maxPolarAngle = Math.PI * 0.47;
controls.minDistance = 2.5; controls.maxDistance = 18;

const model = new THREE.Group();
model.scale.setScalar(0.01);
scene.add(model);

// mm → model coords: x toward h, y (chess) toward rank 8 maps to -Z, height is +Y. Board centred.
const P = (x, y, h = 0) => new THREE.Vector3(x - BOARD / 2, h, BOARD / 2 - y);

// ---------- materials (palette colours only) ----------
const C = palette;
const mat = {
  frame: new THREE.MeshPhysicalMaterial({ color: new THREE.Color(C.gradient[1]), roughness: 0.62, clearcoat: 0.1 }),
  tray: new THREE.MeshPhysicalMaterial({ color: new THREE.Color(C.surface2), roughness: 0.7 }),
  grid: new THREE.MeshPhysicalMaterial({ color: new THREE.Color(C.surface), roughness: 0.7 }),
  white: new THREE.MeshPhysicalMaterial({ color: new THREE.Color(C.surface), roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.5 }),
  black: new THREE.MeshPhysicalMaterial({ color: new THREE.Color(C.surfaceInverse), roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.4 }),
  felt: new THREE.MeshStandardMaterial({ color: new THREE.Color(C.data[1]), roughness: 1 }),
  copper: new THREE.MeshStandardMaterial({ color: new THREE.Color('#B87452'), roughness: 0.35, metalness: 1 }),
  steel: A.material('brushedMetal'),
  glass: new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#E8F0EA'), roughness: 0.1, transmission: 0.7, thickness: 1, ior: 1.5 }),
  diode: new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#C0602A'), roughness: 0.2, transmission: 0.3 }),
  motor: new THREE.MeshStandardMaterial({ color: new THREE.Color('#B9BCC0'), roughness: 0.35, metalness: 0.9 }),
  motorCap: new THREE.MeshStandardMaterial({ color: new THREE.Color('#3E6FA8'), roughness: 0.5 }),
  pcb: new THREE.MeshStandardMaterial({ color: new THREE.Color('#2F6B4A'), roughness: 0.6 }),
  pcbBlue: new THREE.MeshStandardMaterial({ color: new THREE.Color('#283F63'), roughness: 0.6 }),
  chip: new THREE.MeshStandardMaterial({ color: new THREE.Color('#1D1D1F'), roughness: 0.4 }),
  servo: new THREE.MeshStandardMaterial({ color: new THREE.Color('#3E6FA8'), roughness: 0.45 }),
  magnet: new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#D8D8D4'), roughness: 0.15, metalness: 1, clearcoat: 1 }),
  ledOff: new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#F4EFE6'), roughness: 0.2, transmission: 0.4 }),
  ledOn: new THREE.MeshStandardMaterial({ color: new THREE.Color('#FFF6E8'), emissive: new THREE.Color('#FFF1DC'), emissiveIntensity: 4 }),
  rack: new THREE.MeshPhysicalMaterial({ color: new THREE.Color(C.data[2]), roughness: 0.6 }),
  beam: new THREE.MeshPhysicalMaterial({ color: new THREE.Color(C.accent), roughness: 0.55, clearcoat: 0.15 }),
};

function mesh(geo, m, shadow = true) {
  const o = new THREE.Mesh(geo, m);
  o.castShadow = shadow; o.receiveShadow = true;
  return o;
}

function roundedRect(x0, y0, x1, y1, r) {
  const s = new THREE.Shape();
  s.moveTo(x0 + r, y0); s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r);
  s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - r, y1); s.lineTo(x0 + r, y1);
  s.quadraticCurveTo(x0, y1, x0, y1 - r); s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0);
  return s;
}

// Extrude a shape drawn in board mm (x, y) upward from height h0 by `depth`.
function slab(shape, h0, depth, m, bevel = 0.8) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 16 });
  g.rotateX(-Math.PI / 2);                 // shape y → -Z, extrude → +Y
  g.translate(-BOARD / 2, h0, BOARD / 2);
  return mesh(g, m);
}

// ---------- layers ----------
const layers = {};
const layer = (name) => (layers[name] = Object.assign(new THREE.Group(), { name }));
['tray', 'gantry', 'grid', 'top', 'ring', 'pieces'].forEach((n) => model.add(layer(n)));

// Heights (mm), as cad/layout.py: walls 68 mm (Iteration 2, room for the gantry) or 12 mm (Iteration 1), a 3 mm ring
// ledge, then the 4 mm deck (2.8 grid + 1.2 skin). The ring's top is flush with the deck.
const H = { tray2: 71, tray1: 15, grid: 2.8, card: 1.2, ring: 7 };   // tray = underside of the deck; card = the skin
const TOP_X0 = DECK.x0, TOP_X1 = DECK.x1, TOP_Y0 = DECK.y0, TOP_Y1 = DECK.y1;  // the square 500 x 500 deck

// Tray: floor + walls.
function buildTray(height) {
  layers.tray.clear();
  // No floor: the walls stand on the table (the ring sits on them, 3 mm lower than the deck's underside).
  const wall = roundedRect(FRAME.x0, FRAME.y0, FRAME.x1, FRAME.y1, FRAME.radius);
  wall.holes.push(roundedRect(FRAME.x0 + 6, FRAME.y0 + 6, FRAME.x1 - 6, FRAME.y1 - 6, FRAME.radius - 6));
  layers.tray.add(slab(wall, 0, height - 3, mat.tray, 1));
}

// Sensor grid: 4 printed quadrants + 2 parking strips, with reed switches, diodes and copper bus wires.
function buildGrid() {
  const g = layers.grid;
  const plates = [[0, 0, 200, 200], [200, 0, 400, 200], [0, 200, 200, 400], [200, 200, 400, 400],
    [TOP_X0, TOP_Y0, 0, TOP_Y1], [BOARD, TOP_Y0, TOP_X1, TOP_Y1], [0, TOP_Y0, BOARD, 0], [0, BOARD, BOARD, TOP_Y1]];
  for (const [x0, y0, x1, y1] of plates) g.add(slab(roundedRect(x0 + 0.6, y0 + 0.6, x1 - 0.6, y1 - 0.6, 2), 0, H.grid - 0.6, mat.grid, 0.3));
  const reedGeo = new THREE.CapsuleGeometry(1.1, 12, 4, 12); reedGeo.rotateZ(Math.PI / 2);
  const leadGeo = new THREE.CylinderGeometry(0.3, 0.3, 26, 6); leadGeo.rotateZ(Math.PI / 2);
  const diodeGeo = new THREE.CapsuleGeometry(0.9, 2.4, 4, 10); diodeGeo.rotateZ(Math.PI / 2);
  const reeds = new THREE.InstancedMesh(reedGeo, mat.glass, 64);
  const leads = new THREE.InstancedMesh(leadGeo, mat.copper, 64);
  const diodes = new THREE.InstancedMesh(diodeGeo, mat.diode, 64);
  const m4 = new THREE.Matrix4();
  for (let sq = 0; sq < 64; sq++) {
    const c = sqCenter(sq);
    reeds.setMatrixAt(sq, m4.makeTranslation(P(c.x, c.y, H.grid - 1.0)));
    leads.setMatrixAt(sq, m4.makeTranslation(P(c.x, c.y, H.grid - 1.0)));
    diodes.setMatrixAt(sq, m4.makeTranslation(P(c.x + 14, c.y + 9, H.grid - 1.0)));
  }
  [reeds, leads, diodes].forEach((o) => { o.castShadow = true; g.add(o); });
  // Bus wires: rows on the lower channel, columns on the upper channel, so they never touch.
  for (let i = 0; i < 8; i++) {
    const row = mesh(new THREE.CylinderGeometry(0.5, 0.5, BOARD, 6), mat.copper, false);
    row.rotation.z = Math.PI / 2; row.position.copy(P(BOARD / 2, SQ / 2 + SQ * i + 9, H.grid - 1.1)); g.add(row);
    const col = mesh(new THREE.CylinderGeometry(0.5, 0.5, BOARD, 6), mat.copper, false);
    col.rotation.x = Math.PI / 2; col.position.copy(P(SQ / 2 + SQ * i - 13, BOARD / 2, H.grid - 0.4)); g.add(col);
  }
}

// Printed top: a light PLA skin with 32 dark tiles inlaid flush, and dark dots marking the parking pockets.
function topTexture(dark = C.data[2]) {
  const W = 2048, k = W / (TOP_X1 - TOP_X0);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = Math.round((TOP_Y1 - TOP_Y0) * k);
  const x = cv.getContext('2d');
  x.fillStyle = C.surface; x.fillRect(0, 0, cv.width, cv.height);
  // capture trays front and back: a recessed-looking panel
  x.fillStyle = '#E6DCCD';
  for (const y0 of [TOP_Y0, BOARD]) x.fillRect((6 - TOP_X0) * k, (TOP_Y1 - y0 - SQ + 6) * k, (BOARD - 12) * k, (SQ - 12) * k);
  for (let sq = 0; sq < 64; sq++) {
    const f = sq & 7, r = sq >> 3;
    x.fillStyle = (f + r) % 2 === 0 ? dark : '#EFE5D8';
    x.fillRect((f * SQ - TOP_X0) * k, (TOP_Y1 - SQ - r * SQ) * k, SQ * k + 0.5, SQ * k + 0.5);
  }
  x.fillStyle = dark;
  for (const s of PARK_SLOTS) {
    const cx = (s.x - TOP_X0) * k, cy = (TOP_Y1 - s.y) * k;
    x.beginPath(); x.arc(cx, cy, 4 * k, 0, Math.PI * 2); x.fill();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const topMat = new THREE.MeshPhysicalMaterial({ roughness: 0.42, sheen: 0.2 });
const topTextures = {};
function setTopColor(dark) {
  topMat.map = topTextures[dark] ??= topTexture(dark);
  topMat.needsUpdate = true;
}
function buildTop() {
  setTopColor(C.data[2]);
  const top = mesh(new THREE.BoxGeometry(TOP_X1 - TOP_X0, H.card, TOP_Y1 - TOP_Y0), [
    mat.grid, mat.grid, topMat, mat.grid, mat.grid, mat.grid]);
  top.position.copy(P((TOP_X0 + TOP_X1) / 2, (TOP_Y0 + TOP_Y1) / 2, H.card / 2));
  layers.top.add(top);
}

// Frame ring on top with the 16 edge LEDs. `lit` = squares whose file+rank LEDs are on.
const ledMeshes = [];
let statusDot = null, ringBody = null;
function buildRing() {
  const ring = roundedRect(FRAME.x0, FRAME.y0, FRAME.x1, FRAME.y1, FRAME.radius);
  ring.holes.push(roundedRect(TOP_X0, TOP_Y0, TOP_X1, TOP_Y1, 0.5));
  ringBody = slab(ring, 0, H.ring, mat.frame, 1.2);
  layers.ring.add(ringBody);
  const dome = new THREE.SphereGeometry(3.2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  for (let i = 0; i < 16; i++) {
    const p = i < 8 ? P(SQ / 2 + SQ * i, LED_FILE_Y, H.ring - 1) : P(LED_RANK_X, SQ / 2 + SQ * (i - 8), H.ring - 1);
    const led = mesh(dome, mat.ledOff, false);
    led.position.copy(p);
    layers.ring.add(led);
    ledMeshes.push(led);
  }
  // Automatic board: no edge LEDs, just one status light (the ESP32's own LED, through a light pipe).
  statusDot = mesh(dome, mat.ledOn, false);
  statusDot.scale.setScalar(0.8);
  statusDot.position.copy(P(LED_RANK_X, LED_FILE_Y, H.ring - 1));
  layers.ring.add(statusDot);
  // A small USB-C port on the left wall for power (on the wall layer, so it moves with the walls).
  const port = mesh(new RoundedBoxGeometry(3, 4, 10, 2, 1.2), mat.chip, false);
  port.position.copy(P(FRAME.x0 - 0.5, 120, 6));
  port.userData.keep = true;
  layers.tray.add(port);
}
function lightSquare(sq) {
  ledMeshes.forEach((m, i) => { m.material = (i === (sq & 7) || i === 8 + (sq >> 3)) ? mat.ledOn : mat.ledOff; });
}

// ---------- pieces ----------
const PROFILES = {
  p: [[0, 0], [1, 0], [1, .07], [.9, .12], [.85, .16], [.62, .2], [.48, .3], [.36, .55], [.62, .6], [.62, .64], [.36, .66], [.48, .72], [.56, .8], [.5, .9], [.34, .97], [0, 1]],
  r: [[0, 0], [1, 0], [1, .08], [.88, .13], [.82, .17], [.62, .23], [.55, .5], [.6, .72], [.8, .76], [.8, .8], [.68, .83], [.72, .86], [.78, 1], [.56, 1], [.56, .93], [0, .93]],
  b: [[0, 0], [1, 0], [1, .06], [.88, .1], [.8, .14], [.55, .2], [.42, .45], [.36, .6], [.6, .63], [.6, .66], [.3, .68], [.44, .74], [.5, .8], [.42, .88], [.2, .93], [.24, .96], [.16, .99], [0, 1]],
  q: [[0, 0], [1, 0], [1, .05], [.88, .09], [.8, .12], [.52, .18], [.4, .42], [.32, .6], [.58, .63], [.58, .66], [.3, .68], [.36, .72], [.62, .86], [.64, .88], [.4, .9], [.26, .93], [.2, .96], [0, 1]],
  k: [[0, 0], [1, 0], [1, .05], [.88, .09], [.8, .12], [.52, .18], [.4, .42], [.32, .6], [.58, .63], [.58, .66], [.3, .68], [.36, .72], [.6, .84], [.6, .86], [.36, .88], [0, .88]],
  n: [[0, 0], [1, 0], [1, .07], [.9, .12], [.84, .17], [.8, .22], [0, .22]],
};
const geoCache = {};
function pieceGeo(t) {
  if (geoCache[t]) return geoCache[t];
  const R = BASE[t] / 2, Ht = HEIGHT[t];
  const parts = [new THREE.LatheGeometry(PROFILES[t].map(([r, h]) => new THREE.Vector2(r * R, h * Ht)), 48)];
  if (t === 'k') {
    const v = new RoundedBoxGeometry(3.4, Ht * 0.14, 3.4, 2, 0.8); v.translate(0, Ht * 0.94, 0);
    const h = new RoundedBoxGeometry(9, 3.2, 3.4, 2, 0.8); h.translate(0, Ht * 0.95, 0);
    parts.push(v, h);
  }
  if (t === 'n') {
    // Horse head: a side profile extruded and bevelled.
    const s = new THREE.Shape();
    const pts = [[-9, 13], [9, 13], [7.5, 21], [6, 27], [11, 32], [14.5, 37], [14, 42], [8.5, 46], [5.5, 51], [3.5, 58], [0.5, 53.5],
      [-2.5, 56], [-5, 50], [-9.5, 44], [-11.5, 35], [-11, 24]];
    s.moveTo(...pts[0]);
    for (let i = 1; i < pts.length; i++) s.lineTo(...pts[i]);
    s.lineTo(...pts[0]);
    const head = new THREE.ExtrudeGeometry(s, { depth: 10, bevelEnabled: true, bevelSize: 1.4, bevelThickness: 2.2, bevelSegments: 4 });
    head.computeVertexNormals();
    head.translate(0, 0, -5);
    head.scale(R / 13, Ht / 58, 1);
    parts.push(head);
  }
  return (geoCache[t] = parts);
}
function makePiece(p) {
  const t = p.toLowerCase(), g = new THREE.Group();
  for (const geo of pieceGeo(t)) g.add(mesh(geo, p === p.toUpperCase() ? mat.white : mat.black));
  if (p === 'n') g.rotation.y = Math.PI;   // knights face each other across the files, profile toward the players
  return g;
}

// Position after 1.e4 d5 2.exd5 Qxd5 3.Nc3 Qa5: the gantry has parked White's pawn,
// White's captured black pawn sits in the front capture tray, and the LEDs point at a5.
let pos = parseFEN(START_FEN);
for (const u of ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5a5']) pos = makeMove(pos, uciToMove(pos, u));
function buildPieces() {
  pos.board.forEach((p, sq) => {
    if (!p) return;
    const c = sqCenter(sq), o = makePiece(p);
    o.position.copy(P(c.x, c.y, 0));
    layers.pieces.add(o);
  });
  const parked = makePiece('P'); parked.position.copy(P(PARK_SLOTS[4].x, PARK_SLOTS[4].y, 0)); layers.pieces.add(parked);
  const aside = makePiece('p'); aside.position.copy(P(BOARD - 40, -SQ / 2, 0)); layers.pieces.add(aside);   // in the front capture tray
  lightSquare(sqIndex('a5'));
}

// ---------- Iteration 2 gantry ----------
function motor28BYJ() {
  const g = new THREE.Group();
  const can = mesh(new THREE.CylinderGeometry(14, 14, 19, 40), mat.motor); can.position.y = 9.5; g.add(can);
  const cap = mesh(new RoundedBoxGeometry(17, 16, 16, 2, 2), mat.motorCap); cap.position.set(-14, 8, 0); g.add(cap);
  const ears = mesh(new RoundedBoxGeometry(42, 1, 7, 1, 0.4), mat.motor); ears.position.y = 18.5; g.add(ears);
  const shaft = mesh(new THREE.CylinderGeometry(2.5, 2.5, 10, 16), mat.steel); shaft.position.set(8, 24, 0); g.add(shaft);
  return g;
}
function pinion(r = 10, w = 6) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(r - 1, r - 1, w, 32), mat.rack));
  const tooth = new THREE.BoxGeometry(2, w, 2.2);
  const teeth = new THREE.InstancedMesh(tooth, mat.rack, 20);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    teeth.setMatrixAt(i, m4.makeRotationY(-a).setPosition(Math.cos(a) * (r - 0.2), 0, Math.sin(a) * (r - 0.2)));
  }
  teeth.castShadow = true; g.add(teeth);
  return g;
}
function rack(len, along = 'y') {
  const g = new THREE.Group();
  const bar = mesh(new RoundedBoxGeometry(10, 8, len, 2, 1.5), mat.rack); bar.position.y = 4; g.add(bar);
  const n = Math.floor(len / 3.14);
  const teeth = new THREE.InstancedMesh(new THREE.BoxGeometry(10, 2, 1.6), mat.rack, n);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < n; i++) teeth.setMatrixAt(i, m4.makeTranslation(0, 9, -len / 2 + 1.6 + i * 3.14));
  teeth.castShadow = true; g.add(teeth);
  if (along === 'x') g.rotation.y = Math.PI / 2;
  return g;
}
const gantryState = { y: 75, x: 125 };   // carriage parked near the front after its last move
function buildGantry() {
  const g = layers.gantry;
  g.clear();
  // Heights and offsets follow cad/gantry.py roughly: rail-and-rack bars on the side walls' inner faces (z 8-25),
  // beam at z 44-62, just under the deck (z 71). This is a sketch; the CAD is the real thing.
  const floor = 12, RACK_X = [-81, BOARD + 81];
  // Y rack-and-rail bars along both sides, slid into dovetails in the walls.
  for (const x of RACK_X) { const r = rack(BOARD + 50); r.position.copy(P(x, BOARD / 2, floor)); g.add(r); }
  // The moving beam. One Y motor at each end, each with its own pinion on its own rack: no cross shaft.
  // Both motors get the same coil signals (mirrored wiring on one side), and homing squares the beam every time.
  const beamY = gantryState.y, beamH = 53;
  const beam = mesh(new RoundedBoxGeometry(TOP_X1 - TOP_X0 + 60, 12, 22, 3, 3), mat.beam);
  beam.position.copy(P((TOP_X0 + TOP_X1) / 2, beamY, beamH)); g.add(beam);
  for (const [x, side] of [[RACK_X[0], -1], [RACK_X[1], 1]]) {
    const pn = pinion(10, 7); pn.rotation.z = Math.PI / 2; pn.position.copy(P(x, beamY - 16, floor + 19)); g.add(pn);
    const ym = motor28BYJ(); ym.rotation.z = -side * Math.PI / 2; ym.scale.setScalar(0.95);
    ym.position.copy(P(x - side * 16, beamY - 16, floor + 19)); g.add(ym);
    // Y driver board clipped to the beam end.
    const uln = mesh(new RoundedBoxGeometry(32, 1.6, 35, 1, 0.6), mat.pcb);
    uln.position.copy(P(x - side * 40, beamY + 2, beamH + 7)); g.add(uln);
  }
  // Solderless junction on the beam: a 170-point mini breadboard under a clip-on lid.
  const bb = mesh(new RoundedBoxGeometry(46, 9, 34, 1.5, 1), mat.rack);
  bb.position.copy(P(TOP_X1 - 70, beamY - 2, beamH + 10)); g.add(bb);
  // X rack along the beam, and the carriage riding on it with the X motor, servo and magnet.
  const xr = rack(TOP_X1 - TOP_X0, 'x'); xr.position.copy(P((TOP_X0 + TOP_X1) / 2, beamY + 14, beamH - 4)); xr.scale.set(0.8, 0.7, 1); g.add(xr);
  const car = new THREE.Group();
  car.add(mesh(new RoundedBoxGeometry(46, 10, 40, 3, 2.5), mat.rack));
  const xm = motor28BYJ(); xm.scale.setScalar(0.9); xm.position.set(4, -22, 10); xm.rotation.x = Math.PI; car.add(xm);
  const servo = mesh(new RoundedBoxGeometry(23, 22, 12, 2, 1.5), mat.servo); servo.position.set(-14, 9, -8); car.add(servo);
  const arm = mesh(new RoundedBoxGeometry(18, 3, 6, 1, 1), mat.motorCap); arm.position.set(-2, 15, -8); arm.rotation.z = 0.25; car.add(arm);
  const magnetPost = mesh(new THREE.CylinderGeometry(3, 3, 6, 16), mat.rack); magnetPost.position.set(5, 18, -4); car.add(magnetPost);
  const magnet = mesh(new THREE.CylinderGeometry(7.5, 7.5, 5, 40), mat.magnet); magnet.position.set(5, 23.5, -4); car.add(magnet);
  car.position.copy(P(gantryState.x - 5, beamY + 4, beamH + 11));
  g.add(car);
  // The hub on the tray floor: ESP32-C3 SuperMini and both 74HC595s on one stripboard (built with Iteration 1).
  const board = (w, d, m, x, y) => {
    const b = mesh(new RoundedBoxGeometry(w, 1.6, d, 1, 0.6), m); b.position.copy(P(x, y, 0.8)); g.add(b);
    const c = mesh(new RoundedBoxGeometry(w * 0.45, 2.5, d * 0.35, 1, 0.5), mat.chip); c.position.copy(P(x, y, 2.6)); g.add(c);
  };
  board(48, 30, mat.pcbBlue, 200, -55);   // on the table under the front capture tray
}

// ---------- ornate designs: the frame ring and walls straight from the CAD (cad/export_mockup.py) ----------
const DESIGNS = {
  plain: { title: 'Plain', frame: C.gradient[1], tiles: C.data[2] },
  regency: { title: 'Regency', frame: '#6B4630', tiles: '#6E5240' },
  deco: { title: 'Art Deco', frame: '#C29A45', tiles: '#2A2A2D' },
  alhambra: { title: 'Alhambra', frame: '#2F6C6E', tiles: '#9A5B3A' },
};
const BASE_H = { 1: H.tray1 - 3, 2: H.tray2 - 3 };   // wall height = deck underside - ring ledge
const STEP = 0.02;
const cadCache = new Map();
async function cadGeometry(key) {
  if (cadCache.has(key)) return cadCache.get(key);
  const bytes = Uint8Array.from(atob(DESIGN_MESHES[key]), (c) => c.charCodeAt(0));
  const buf = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const [nv, nt] = new Uint32Array(buf.slice(0, 8));
  const q = new Int16Array(buf.slice(8, 8 + nv * 6));
  const idx = new Uint32Array(buf.slice(8 + nv * 6, 8 + nv * 6 + nt * 12));
  const pos = new Float32Array(nv * 3);
  for (let i = 0; i < nv; i++) {   // CAD (x, y, z) -> mockup (x - 200, z, 200 - y)
    pos[i * 3] = q[i * 3] * STEP - BOARD / 2; pos[i * 3 + 1] = q[i * 3 + 2] * STEP; pos[i * 3 + 2] = BOARD / 2 - q[i * 3 + 1] * STEP;
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g = g.toNonIndexed();          // flat shading: crisp edges on the relief and carving
  g.computeVertexNormals();
  cadCache.set(key, g);
  return g;
}
const frameMats = {};
let design = 'plain', designToken = 0;
async function applyDesign() {
  const token = ++designToken, it = iteration, d = DESIGNS[design];
  const [ringG, wallG] = await Promise.all([cadGeometry(`${design}_${it}_ring`), cadGeometry(`${design}_${it}_walls`)]);
  if (token !== designToken) return;   // the user switched again while this was loading
  const m = frameMats[design] ??= new THREE.MeshPhysicalMaterial({ color: new THREE.Color(d.frame), roughness: 0.6, clearcoat: 0.12 });
  layers.tray.children.filter((o) => !o.userData.keep).forEach((o) => layers.tray.remove(o));
  layers.tray.add(mesh(wallG, m));
  if (ringBody) layers.ring.remove(ringBody);
  ringBody = mesh(ringG, m);
  ringBody.position.y = -BASE_H[it];   // the ring layer sits at the walls' top
  layers.ring.add(ringBody);
  setTopColor(d.tiles);
  updateUI();
}

// ---------- assembly & explode ----------
let iteration = 2, explode = 0;
const stack = () => {
  const trayH = iteration === 2 ? H.tray2 : H.tray1;
  return { tray: 0, gantry: 0, grid: trayH, top: trayH + H.grid, ring: trayH + H.grid + H.card - H.ring, pieces: trayH + H.grid + H.card + 0.1 };
};
const EXPLODE = { tray: 0, gantry: 0, grid: 150, top: 285, ring: 285, pieces: 400 };
// Layers also slide back as they rise, like a fanned-out stack, so each one shows below the next.
const SLIDE = { tray: 0, gantry: 0, grid: 150, top: 300, ring: 300, pieces: 300 };
function layout() {
  const s = stack();
  for (const [name, g] of Object.entries(layers)) { g.position.y = s[name] + EXPLODE[name] * explode; g.position.z = -SLIDE[name] * explode; }
  layers.gantry.visible = iteration === 2;
  // The captured pawn beside the board sits on the table, and the parked pawn only exists with the gantry.
  layers.pieces.children.forEach((o) => { if (o.userData.onTable) { o.position.y = -s.pieces - EXPLODE.pieces * explode; o.position.z = P(0, -60).z + SLIDE.pieces * explode; } });
}

function setIteration(n) {
  iteration = n;
  applyDesign();
  ledMeshes.forEach((m) => { m.visible = n === 1; });
  if (statusDot) statusDot.visible = n === 2;
  const ringNote = calloutEls[CALLOUTS.findIndex((c) => c.layer === 'ring')];
  if (ringNote) ringNote.firstChild.textContent = n === 1 ? '16 edge LEDs (file + rank)' : 'No edge LEDs · status light + phone page';
  layout();
  updateUI();
}

buildGrid(); buildTop(); buildRing(); buildPieces(); buildGantry();
layout();

// ---------- UI ----------
const ui = {
  it: document.querySelector('[data-it]'), ex: document.querySelector('[data-ex]'), design: document.querySelector('[data-design]'),
  title: document.querySelector('[data-title]'), cost: document.querySelector('[data-cost]'), size: document.querySelector('[data-size]'),
  callouts: document.querySelector('[data-callouts]'),
};
const COST = { 1: 33, 2: 51 };   // PRICES.md (generated from the CAD)
function updateUI() {
  ui.it.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.n === iteration)));
  ui.ex.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.e === '1') === (explodeTarget === 1))));
  ui.design.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.d === design)));
  ui.title.textContent = (iteration === 2 ? 'Iteration 2 · moving board' : 'Iteration 1 · sensing board') +
    (design === 'plain' ? '' : ` · ${DESIGNS[design].title}`);
  ui.cost.textContent = COST[iteration];
  ui.size.textContent = `${FRAME.x1 - FRAME.x0} × ${FRAME.y1 - FRAME.y0} × ${Math.round(stack().pieces + 3)} mm`;
}
let explodeTarget = 0;
ui.it.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setIteration(+b.dataset.n); });
ui.design.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { design = b.dataset.d; applyDesign(); } });
ui.ex.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { explodeTarget = +b.dataset.e; updateUI(); } });

const CALLOUTS = [
  { layer: 'pieces', at: [sqCenter(sqIndex('e1')).x, sqCenter(sqIndex('e1')).y, 90], text: 'Printed pieces · 10×3 mm magnet sealed in' },
  { layer: 'top', at: [430, 380, 3], text: 'Printed top · light skin + 32 inlaid dark tiles' },
  { layer: 'ring', at: [LED_RANK_X, 330, 8], text: '16 edge LEDs (file + rank)' },
  { layer: 'grid', at: [-30, 60, 3], text: 'Printed grid · 64 reed switches + diodes' },
  { layer: 'gantry', at: [150, 75, 70], text: 'Gantry · 3× 28BYJ-48 (one per beam end), servo-lifted magnet' },
];
ui.callouts.innerHTML = CALLOUTS.map((c) => `<div class="callout"><span class="a-label">${c.text}</span></div>`).join('');
const calloutEls = [...ui.callouts.children];

function placeCallouts() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  CALLOUTS.forEach((c, i) => {
    const el = calloutEls[i];
    const visible = explode > 0.6 && layers[c.layer].visible;
    el.style.opacity = visible ? String((explode - 0.6) / 0.4) : '0';
    if (!visible) return;
    const v = P(...c.at).multiplyScalar(0.01);
    v.y += layers[c.layer].position.y * 0.01;
    v.z += layers[c.layer].position.z * 0.01;
    v.project(camera);
    el.style.transform = `translate(${(v.x * 0.5 + 0.5) * w}px, ${(-v.y * 0.5 + 0.5) * h}px)`;
  });
}

function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

// Start in a 3/4 hero view from White's side (yaw 25°), looking down onto the board.
camera.filmGauge = 36; camera.setFocalLength(50);
{
  const yaw = THREE.MathUtils.degToRad(-25), pitch = THREE.MathUtils.degToRad(34), d = 10.5;
  camera.position.set(Math.sin(yaw) * Math.cos(pitch) * d, Math.sin(pitch) * d + 0.35, Math.cos(yaw) * Math.cos(pitch) * d);
}

const params = new URLSearchParams(location.search);
if (params.get('it') === '1') iteration = 1;
if (params.get('explode') === '1') explodeTarget = 1;
if (DESIGNS[params.get('design')]) design = params.get('design');
setIteration(iteration);
resize();

const tmp = new THREE.Vector3(), sph = new THREE.Spherical();
function frame() {
  const before = explode;
  explode += (explodeTarget - explode) * 0.08;
  if (Math.abs(explodeTarget - explode) < 0.001) explode = explodeTarget;
  if (explode !== before) {
    // Pull back and look down more steeply as the layers spread, keeping the user's orbit direction.
    sph.setFromVector3(tmp.copy(camera.position).sub(controls.target));
    sph.radius *= (1 + 0.42 * explode) / (1 + 0.42 * before);
    const pitch = (e) => THREE.MathUtils.degToRad(90 - (34 + 16 * e));
    sph.phi += pitch(explode) - pitch(before);
    controls.target.set(0, 0.35 + 1.7 * explode, -1.6 * explode);
    camera.position.copy(controls.target).add(tmp.setFromSpherical(sph));
  }
  layout();
  controls.update();
  renderer.render(scene, camera);
  placeCallouts();
  requestAnimationFrame(frame);
}
frame();
window.__ready = true;
