// Fittings used in several rooms, modelled once: turn-latches, door handles and locks, fire extinguishers, oxygen bottles,
// and the crew galley's ovens, brewers, crockery and food. Everything is origin-based (see each comment) and shares its
// geometry, so the static batching folds it all together. Moving parts are left to the caller.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const std = (color, roughness, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
export const PM = {
  steel: std('#c6cbd0', 0.3, 0.85), satin: std('#a9afb6', 0.42, 0.7), dark: std('#2a2e34', 0.45, 0.35), black: std('#0e1013', 0.4, 0.1), rubber: std('#17191c', 0.9),
  red: std('#b8201f', 0.35, 0.05), redGloss: std('#c01d1c', 0.22, 0.08), brass: std('#c39a4e', 0.28, 0.9), cream: std('#efeade', 0.6), white: std('#f1f0eb', 0.3, 0.02),
  green: std('#2f7d4f', 0.3, 0.15), key: std('#d9dcdf', 0.5), yellow: std('#e9b32c', 0.5),
  glass: std('#e4f1f7', 0.05, 0.1, { transparent: true, opacity: 0.32, depthWrite: false }), smoke: std('#39424c', 0.08, 0.2, { transparent: true, opacity: 0.45, depthWrite: false }),
};
const cache = new Map(), once = (key, make) => cache.get(key) || (cache.set(key, make()), cache.get(key));
const rb = (w, h, d, r) => once(`rb${w},${h},${d},${r}`, () => new RoundedBoxGeometry(w, h, d, Math.min(w, h, d) < 0.021 ? 1 : 2, Math.min(r, Math.min(w, h, d) / 2 - 0.0002)));
const cy = (a, b, h, n = 16) => once(`cy${a},${b},${h},${n}`, () => new THREE.CylinderGeometry(a, b, h, n));
const lathe = (key, pts, n = 24) => once(`la${key}`, () => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), n));
const tube = (key, pts, r, n = 14, sides = 8) => once(`tu${key}`, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'catmullrom', 0.3), n, r, sides, false));
function put(g, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], name = 'Fitting', cast = false) {
  const m = new THREE.Mesh(geo, mat); m.position.set(...pos); m.rotation.set(...rot); m.name = name; m.castShadow = cast; m.receiveShadow = true; g.add(m); return m;
}
const group = (parent, pos, rot = [0, 0, 0], name = '') => { const g = new THREE.Group(); g.position.set(...pos); g.rotation.set(...rot); g.name = name; parent.add(g); return g; };
const Q = Math.PI / 2;

// A quarter-turn latch as on every aircraft galley: a steel pivot and a red paddle. Local +z faces the crew.
export function turnLatch(parent, pos, { across = false, size = 1 } = {}) {
  const g = group(parent, pos, [0, 0, across ? Q : 0], 'Turn latch'); g.scale.setScalar(size);
  put(g, rb(0.02, 0.054, 0.012, 0.005), PM.red, [0, -0.008, 0.012]);
  put(g, cy(0.0125, 0.0125, 0.016, 14), PM.red, [0, 0.014, 0.01], [Q, 0, 0]);
  put(g, cy(0.0065, 0.0065, 0.004, 12), PM.steel, [0, 0.014, 0.019], [Q, 0, 0]);
  return g;
}
// A recessed pull: a dark cup with a steel lip you hook your fingers under. Local +z faces out.
export function cupPull(parent, pos, w = 0.16) {
  const g = group(parent, pos, [0, 0, 0], 'Cup pull');
  put(g, rb(w, 0.034, 0.006, 0.0028), PM.black, [0, -0.004, 0.001]);
  put(g, rb(w + 0.012, 0.012, 0.02, 0.005), PM.satin, [0, 0.014, 0.008]);
  return g;
}
// Lever handle on a long backplate with a keyhole. Local +z faces out; `dir` is the way the lever points along x.
export function leverHandle(parent, pos, rot, dir = 1, { mat = PM.steel, lock = true } = {}) {
  const g = group(parent, pos, rot, 'Lever handle');
  put(g, rb(0.052, 0.21, 0.009, 0.004), mat, [0, lock ? -0.02 : 0, 0.004]);
  put(g, cy(0.017, 0.019, 0.016, 18), mat, [0, 0.03, 0.015], [Q, 0, 0]);
  put(g, tube(`lever${dir}`, [[0, 0.03, 0.012], [0, 0.03, 0.044], [dir * 0.02, 0.03, 0.054], [dir * 0.115, 0.027, 0.052]], 0.0085, 16, 10), mat);
  put(g, once('sph.0085', () => new THREE.SphereGeometry(0.0085, 10, 8)), mat, [dir * 0.115, 0.027, 0.052]);
  if (lock) { put(g, cy(0.012, 0.012, 0.006, 16), PM.satin, [0, -0.062, 0.009], [Q, 0, 0]); put(g, rb(0.003, 0.012, 0.002, 0.0008), PM.black, [0, -0.062, 0.0125]); }
  return g;
}
// Stand-by fire extinguisher in its cradle. Origin at the bottle's middle; local +z faces out from the wall, `back` metres behind.
export function extinguisher(parent, pos, rotY = 0, { r = 0.058, h = 0.36, back = 0.07 } = {}) {
  const g = group(parent, pos, [0, rotY, 0], 'Fire extinguisher'), t = h / 2;
  put(g, lathe(`ext${r},${h}`, [[0, -t], [r * 0.8, -t], [r * 0.96, -t + 0.008], [r, -t + 0.022], [r, t - 0.062], [r * 0.93, t - 0.036], [r * 0.7, t - 0.014], [r * 0.36, t - 0.002], [r * 0.32, t + 0.006], [0, t + 0.006]]), PM.redGloss, [0, 0, 0], [0, 0, 0], 'Extinguisher bottle', true);
  put(g, cy(r * 1.012, r * 1.012, h * 0.3, 24), PM.cream, [0, -0.045, 0], [0, 0, 0], 'Extinguisher label');
  put(g, cy(r * 1.016, r * 1.016, h * 0.04, 24), PM.red, [0, -0.02, 0]);
  put(g, cy(0.017, 0.02, 0.034, 14), PM.brass, [0, t + 0.02, 0]);
  put(g, rb(0.024, 0.026, 0.05, 0.005), PM.dark, [0, t + 0.044, 0]);
  put(g, rb(0.02, 0.009, 0.105, 0.004), PM.dark, [0, t + 0.075, 0.034], [-0.32, 0, 0]); // squeeze lever
  put(g, rb(0.02, 0.009, 0.09, 0.004), PM.dark, [0, t + 0.044, 0.05]); // carry handle
  put(g, cy(0.0125, 0.0125, 0.01, 14), PM.white, [0.018, t + 0.026, 0.006], [0, 0, Q]); // gauge
  put(g, once('pin', () => new THREE.TorusGeometry(0.011, 0.0018, 6, 16)), PM.yellow, [-0.02, t + 0.052, 0.012], [0, Q, 0]);
  put(g, tube(`hose${r},${h}`, [[0, t + 0.04, -0.012], [-r * 0.7, t + 0.045, 0.0], [-r - 0.013, t - 0.02, 0.012], [-r - 0.013, 0.03, 0.012]], 0.0075, 18, 7), PM.rubber);
  put(g, cy(0.009, 0.014, 0.05, 12), PM.rubber, [-r - 0.013, 0.008, 0.012]);
  // cradle: a backplate and a sprung steel band with its catch
  put(g, rb(0.075, h * 0.86, 0.01, 0.004), PM.satin, [0, 0, -back + 0.006]);
  put(g, rb(0.05, 0.05, Math.max(0.012, back - r + 0.006), 0.004), PM.dark, [0, h * 0.2, (-back - r) / 2]);
  put(g, cy(r + 0.0035, r + 0.0035, 0.02, 26), PM.satin, [0, h * 0.2, 0]);
  put(g, rb(0.026, 0.028, 0.012, 0.004), PM.steel, [0, h * 0.2, r + 0.006]);
  put(g, rb(0.09, 0.012, back + r * 0.6, 0.004), PM.satin, [0, -t - 0.007, -back + (back + r * 0.6) / 2]);
  return g;
}
// Interphone handset hung on its cradle. Origin on the wall at the cradle's middle; local +z faces out.
export function interphone(parent, pos, rotY) {
  const g = group(parent, pos, [0, rotY, 0], 'Interphone');
  put(g, rb(0.096, 0.3, 0.024, 0.01), PM.satin, [0, 0, 0.012]); put(g, rb(0.07, 0.262, 0.008, 0.0035), PM.dark, [0, 0, 0.024]);
  put(g, rb(0.044, 0.19, 0.02, 0.009), PM.cream, [0, 0.005, 0.06], [0, 0, 0], 'Interphone grip', true); // grip, standing clear of the cradle
  for (const s of [-1, 1]) { put(g, rb(0.056, 0.062, 0.036, 0.014), PM.cream, [0, 0.005 + s * 0.092, 0.05], [-s * 0.16, 0, 0], 'Interphone cup', true); put(g, cy(0.019, 0.019, 0.004, 18), PM.dark, [0, 0.005 + s * 0.092, 0.0315], [Q, 0, 0]); }
  for (let r = 0; r < 4; r++) for (let k = 0; k < 3; k++) put(g, rb(0.0085, 0.0085, 0.004, 0.0015), PM.dark, [(k - 1) * 0.0115, 0.035 - r * 0.0125, 0.0705]);
  put(g, cy(0.0045, 0.0045, 0.05, 10), PM.dark, [0.018, -0.132, 0.045]);
  return g;
}
// Portable oxygen bottle with its regulator and straps; same origin and facing as the extinguisher
export function oxygenBottle(parent, pos, rotY = 0, { r = 0.052, h = 0.4, back = 0.06 } = {}) {
  const g = group(parent, pos, [0, rotY, 0], 'Portable oxygen'), t = h / 2;
  put(g, lathe(`oxy${r},${h}`, [[0, -t], [r * 0.6, -t], [r * 0.9, -t + 0.012], [r, -t + 0.034], [r, t - 0.07], [r * 0.85, t - 0.034], [r * 0.5, t - 0.008], [r * 0.36, t], [0, t]]), PM.green, [0, 0, 0], [0, 0, 0], 'Oxygen bottle', true);
  put(g, cy(r * 1.012, r * 1.012, 0.07, 24), PM.white);
  put(g, cy(0.017, 0.019, 0.034, 14), PM.brass, [0, t + 0.014, 0]); put(g, rb(0.034, 0.03, 0.036, 0.006), PM.steel, [0, t + 0.042, 0]);
  put(g, cy(0.019, 0.019, 0.014, 18), PM.steel, [0, t + 0.045, 0.026], [Q, 0, 0]); put(g, cy(0.016, 0.016, 0.002, 18), PM.white, [0, t + 0.045, 0.034], [Q, 0, 0]);
  put(g, cy(0.02, 0.02, 0.014, 10), PM.green, [0, t + 0.066, 0]);
  for (const y of [-h * 0.24, h * 0.2]) { put(g, cy(r + 0.003, r + 0.003, 0.018, 24), PM.dark, [0, y, 0]); put(g, rb(0.022, 0.026, 0.01, 0.004), PM.steel, [0, y, r + 0.004]); }
  put(g, rb(0.07, h * 0.9, 0.01, 0.004), PM.satin, [0, 0, -back + 0.006]);
  return g;
}

// --- crew galley appliances -----------------------------------------------------------------------------------------
// A galley oven, 0.50 wide, 0.56 high: control strip on top, a drop-down door with a window, a bar handle and vents.
// Origin at the middle of its FRONT face, local +z out. Returns the window mesh for the caller to tint.
export function ovenFront(parent, pos, canvasTexture) {
  const g = group(parent, pos, [0, 0, 0], 'Galley oven');
  put(g, rb(0.476, 0.1, 0.012, 0.005), PM.black, [0, 0.205, 0.002]); // control strip (the readout sits on it)
  put(g, rb(0.47, 0.385, 0.026, 0.01), PM.steel, [0, -0.052, 0.006], [0, 0, 0], 'Oven door', true);
  put(g, rb(0.37, 0.235, 0.008, 0.003), PM.dark, [0, -0.082, 0.0175]); // window surround
  put(g, once('ovenBar', () => new THREE.CapsuleGeometry(0.0095, 0.34, 4, 12)), PM.steel, [-0.02, 0.098, 0.056], [0, 0, Q], 'Oven handle', true);
  for (const s of [-1, 1]) put(g, cy(0.0075, 0.0095, 0.042, 12), PM.satin, [-0.02 + s * 0.15, 0.098, 0.036], [Q, 0, 0]);
  for (let i = 0; i < 12; i++) put(g, rb(0.026, 0.0075, 0.004, 0.0015), PM.black, [-0.187 + i * 0.034, -0.262, 0.001]); // vents
  turnLatch(g, [0.21, 0.1, 0.014], { size: 0.8 });
  // behind the glass: racks and foil dishes, greys only so the state colour can tint them
  const tex = once('ovenTex', () => canvasTexture((c, w, h) => {
    const grd = c.createRadialGradient(w / 2, h * 0.45, 10, w / 2, h * 0.5, w * 0.6); grd.addColorStop(0, '#ffffff'); grd.addColorStop(1, '#6a6a6a'); c.fillStyle = grd; c.fillRect(0, 0, w, h);
    for (const y of [0.42, 0.86]) {
      c.fillStyle = '#4a4a4a'; for (let i = 0; i < 3; i++) { c.beginPath(); c.roundRect(w * (0.08 + i * 0.29), h * (y - 0.17), w * 0.25, h * 0.16, 8); c.fill(); }
      c.fillStyle = '#9a9a9a'; for (let i = 0; i < 3; i++) c.fillRect(w * (0.08 + i * 0.29), h * (y - 0.175), w * 0.25, 5);
      c.fillStyle = '#2c2c2c'; c.fillRect(0, h * y, w, 6); for (let x = 0; x < w; x += 18) c.fillRect(x, h * y, 3, 13);
    }
    c.globalAlpha = 0.16; c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(w * 0.62, 0); c.lineTo(w * 0.8, 0); c.lineTo(w * 0.56, h); c.lineTo(w * 0.38, h); c.fill(); c.globalAlpha = 1;
  }, 340, 206));
  const win = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.206), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  win.position.set(0, -0.082, 0.0222); win.name = 'Oven window'; win.userData.noBatch = true; win.raycast = () => {}; g.add(win);
  return win;
}
// A coffee or hot-water machine, 0.36 wide, standing on the worktop. Origin on the worktop at the middle of its back;
// local +z out. The cup stands at z = 0.475 under the spout; the front of the head (for the readout) is at z = 0.5075.
export function brewer(parent, pos, kind) {
  const g = group(parent, pos, [0, 0, 0], kind === 'coffee' ? 'Coffee machine' : 'Hot water machine'), body = kind === 'coffee' ? PM.dark : PM.satin;
  put(g, rb(0.36, 0.45, 0.28, 0.022), body, [0, 0.235, 0.2], [0, 0, 0], 'Machine body', true);
  put(g, rb(0.36, 0.165, 0.2, 0.026), body, [0, 0.375, 0.404], [0, 0, 0], 'Machine head', true);
  put(g, rb(0.33, 0.1, 0.008, 0.0035), PM.black, [0, 0.39, 0.5035]); // display glass
  put(g, rb(0.29, 0.23, 0.006, 0.0025), PM.steel, [0, 0.165, 0.341]); // splash plate behind the cup
  for (const s of [-1, 1]) put(g, rb(0.012, 0.44, 0.012, 0.005), PM.steel, [s * 0.174, 0.235, 0.336]);
  put(g, rb(0.3, 0.018, 0.27, 0.007), PM.steel, [0, 0, 0.46], [0, 0, 0], 'Drip tray');
  put(g, rb(0.25, 0.004, 0.2, 0.0015), PM.black, [0, 0.0085, 0.468]);
  for (let i = 0; i < 9; i++) put(g, rb(0.24, 0.003, 0.007, 0.0012), PM.satin, [0, 0.0105, 0.384 + i * 0.021]);
  // spout and buttons
  put(g, cy(0.03, 0.036, 0.022, 20), PM.steel, [0, 0.284, 0.475]); put(g, cy(0.0125, 0.009, 0.036, 14), PM.steel, [0, 0.258, 0.475]);
  for (const s of [-1, 1]) for (const k of [0, 1]) put(g, cy(0.0095, 0.0095, 0.006, 16), k ? PM.key : PM.steel, [s * (0.1 + k * 0.032), 0.319, 0.505], [Q, 0, 0]);
  if (kind === 'coffee') { // a hopper of beans on top
    put(g, rb(0.2, 0.014, 0.17, 0.006), PM.black, [0, 0.464, 0.2]);
    put(g, rb(0.17, 0.05, 0.14, 0.02), once('beans', () => std('#2b170d', 0.5)), [0, 0.49, 0.2]);
    put(g, rb(0.19, 0.085, 0.16, 0.014), PM.smoke, [0, 0.511, 0.2]); put(g, rb(0.2, 0.012, 0.17, 0.005), PM.black, [0, 0.557, 0.2]);
  } else { // the boiler's dome and safety valve
    put(g, lathe('dome', [[0.095, 0], [0.095, 0.05], [0.085, 0.074], [0.05, 0.09], [0, 0.094]], 26), PM.steel, [0, 0.456, 0.2]);
    put(g, cy(0.012, 0.014, 0.026, 12), PM.brass, [0, 0.556, 0.2]);
  }
  return g;
}

// --- crockery and food: origin at the base; bake() folds each item to one mesh per material ----------------------------
const F = {
  dish: PM.white, rib: std('#4a2413', 0.5), glaze: std('#7a3414', 0.18), mash: std('#efdfa8', 0.75), green: std('#4d7d2f', 0.6), greenLight: std('#8bb14a', 0.65), greenDark: std('#2f5a25', 0.65),
  salmon: std('#e58255', 0.42), salmonFat: std('#f4b592', 0.5), rice: std('#f2ecdc', 0.85), risotto: std('#dfc684', 0.6), mushroom: std('#80593a', 0.6), crust: std('#b5702f', 0.55), crustLight: std('#e0b071', 0.7), burnt: std('#17120f', 0.95),
  tomato: std('#c8321f', 0.3), melon: std('#f09a45', 0.45), berry: std('#34306b', 0.35), kiwi: std('#8fbe3f', 0.4), lemon: std('#eed25a', 0.5), water: std('#dcedf5', 0.04, 0.1, { transparent: true, opacity: 0.5, depthWrite: false }),
  coffee: std('#1d0e07', 0.12), crema: std('#a5713c', 0.35), hot: std('#cfe0e6', 0.05, 0.1), chamomile: std('#d9a93a', 0.12), breakfast: std('#8a3f16', 0.12), navy: std('#1d2a44', 0.45, 0.1), linen: std('#eae6dc', 0.95), steel: std('#cfd3d7', 0.22, 0.9),
  tagY: std('#f0c03e', 0.7), tagR: std('#b02d25', 0.7), ring: std('#4d2b12', 0.4),
};
export const FOOD = F;
function bake(g) {
  g.updateMatrixWorld(true); const inv = g.matrixWorld.clone().invert(), by = new Map();
  g.traverse(o => {
    if (!o.isMesh) return;
    let q = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)); if (q.index) q = q.toNonIndexed();
    if (!by.has(o.material)) by.set(o.material, []); by.get(o.material).push(q);
  });
  g.clear();
  for (const [mat, list] of by) { const m = new THREE.Mesh(mergeGeometries(list), mat); m.castShadow = !mat.transparent; m.receiveShadow = true; m.name = 'Food'; g.add(m); }
  return g;
}
const ball = (n = 14) => once(`ball${n}`, () => new THREE.SphereGeometry(1, n, Math.round(n * 0.7)));
// a lumpy ball: each seed gives its own shape
const lump = (seed, rough = 0.14) => once(`lump${seed},${rough}`, () => {
  const q = new THREE.SphereGeometry(1, 14, 10), P = q.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const n = Math.sin(v.x * 4.1 + seed) * Math.sin(v.y * 3.7 + seed * 2) + Math.sin(v.z * 5.3 + seed * 3) * 0.6; v.multiplyScalar(1 + n * rough); P.setXYZ(i, v.x, v.y, v.z); }
  return q;
});
const part = (g, geo, mat, pos, scale = 1, rot = [0, 0, 0]) => { const m = put(g, geo, mat, pos, rot, 'Food'); Array.isArray(scale) ? m.scale.set(...scale) : m.scale.setScalar(scale); return m; };
// oblong china casserole dish, 0.2 x 0.14, with a wall you can see over
const dishGeo = () => once('dish', () => {
  const rr = (w, h, r, C) => { const s = new C(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Q, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Q); s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Q, Math.PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5); return s; };
  const wall = rr(0.192, 0.132, 0.03, THREE.Shape); wall.holes.push(rr(0.18, 0.12, 0.025, THREE.Path));
  const a = new THREE.ExtrudeGeometry(wall, { depth: 0.026, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2, curveSegments: 5 }).translate(0, 0, 0.003);
  const b = new THREE.ExtrudeGeometry(rr(0.182, 0.122, 0.025, THREE.Shape), { depth: 0.01, bevelEnabled: false, curveSegments: 5 }).translate(0, 0, 0.002);
  return mergeGeometries([a, b]).rotateX(-Q);
});
const mugGeo = () => lathe('cup', [[0, 0.006], [0.02, 0.006], [0.0235, 0], [0.026, 0.002], [0.031, 0.02], [0.036, 0.046], [0.0385, 0.066], [0.0372, 0.0675], [0.0355, 0.066], [0.033, 0.046], [0.027, 0.02], [0.02, 0.011], [0, 0.01]], 28);
const saucerGeo = () => lathe('saucer', [[0, 0], [0.03, 0], [0.034, 0.002], [0.056, 0.0095], [0.0585, 0.0115], [0.056, 0.0125], [0.032, 0.0055], [0, 0.005]], 30);
const handleGeo = () => tube('cupHandle', [[0.034, 0.054, 0], [0.052, 0.055, 0], [0.058, 0.04, 0], [0.047, 0.023, 0], [0.031, 0.02, 0]], 0.0042, 16, 8);
export const tumblerGeo = () => lathe('tumbler', [[0, 0], [0.0245, 0], [0.026, 0.004], [0.031, 0.104], [0.0295, 0.105], [0.0248, 0.012], [0, 0.01]], 24);

export function foodModel(id, burnt = false) {
  const g = new THREE.Group(), c = m => burnt ? F.burnt : m;
  if (['rib', 'salmon', 'risotto'].includes(id)) part(g, dishGeo(), F.dish, [0, 0, 0]);
  if (id === 'rib') {
    part(g, lump(1, 0.05), c(F.glaze), [-0.035, 0.013, 0.002], [0.05, 0.003, 0.043]); // sauce
    for (const [x, z, r] of [[-0.058, 0, 0.1], [-0.018, 0.004, -0.12]]) { part(g, rb(0.034, 0.03, 0.078, 0.011), c(F.rib), [x, 0.029, z], 1, [0, r, 0.05]); part(g, rb(0.03, 0.005, 0.07, 0.002), c(F.glaze), [x, 0.0445, z], 1, [0, r, 0.05]); }
    part(g, lump(2), c(F.mash), [0.048, 0.022, -0.022], [0.032, 0.02, 0.026]); part(g, lump(3), c(F.mash), [0.058, 0.03, -0.014], [0.02, 0.014, 0.018]);
    for (let i = 0; i < 5; i++) part(g, once('bean', () => new THREE.CapsuleGeometry(0.0042, 0.052, 3, 8)), c(i % 2 ? F.green : F.greenDark), [0.05 + (i % 2) * 0.004, 0.017 + (i % 3) * 0.004, 0.018 + i * 0.0068], 1, [0, i * 0.09 - 0.15, Q]);
  } else if (id === 'salmon') {
    part(g, rb(0.108, 0.022, 0.054, 0.009), c(F.salmon), [-0.03, 0.026, -0.02], 1, [0, 0.06, 0]);
    for (let i = 0; i < 6; i++) part(g, rb(0.003, 0.0015, 0.046, 0.0006), c(F.salmonFat), [-0.072 + i * 0.0165, 0.0372, -0.018], 1, [0, 0.35, 0]);
    part(g, cy(0.017, 0.017, 0.003, 18), c(F.lemon), [-0.018, 0.0395, -0.018], 1, [0.1, 0, 0.12]);
    part(g, lump(4, 0.08), c(F.rice), [0.061, 0.022, 0.002], [0.027, 0.018, 0.05]);
    for (let i = 0; i < 4; i++) { const x = -0.07 + i * 0.026; part(g, cy(0.0035, 0.005, 0.016, 7), c(F.greenLight), [x, 0.018, 0.036]); for (let k = 0; k < 4; k++) part(g, lump(5 + k, 0.2), c(F.green), [x + Math.cos(k * 1.6) * 0.006, 0.029 + (k === 3 ? 0.004 : 0), 0.036 + Math.sin(k * 1.6) * 0.006], 0.0082); }
  } else if (id === 'risotto') {
    part(g, lump(6, 0.06), c(F.risotto), [0, 0.017, 0], [0.078, 0.015, 0.05]);
    for (let i = 0; i < 46; i++) { const a = i * 2.4, r = Math.sqrt(i / 46); part(g, ball(6), c(i % 3 ? F.risotto : F.rice), [Math.cos(a) * r * 0.072, 0.031 - r * r * 0.009, Math.sin(a) * r * 0.045], [0.0048, 0.0026, 0.0028], [0, a * 3, 0]); }
    for (let i = 0; i < 6; i++) { const x = Math.cos(i * 2.1) * 0.043, z = Math.sin(i * 2.1) * 0.025; part(g, rb(0.024, 0.0045, 0.015, 0.002), c(F.mushroom), [x, 0.034, z], 1, [0.25, i, 0.1]); part(g, rb(0.006, 0.0045, 0.018, 0.002), c(F.crustLight), [x, 0.0345, z], 1, [0.25, i + 0.2, 0.1]); }
    for (let i = 0; i < 5; i++) part(g, ball(6), c(F.green), [Math.cos(i * 1.4 + 1) * 0.026, 0.0365, Math.sin(i * 1.4 + 1) * 0.02], [0.0045, 0.0014, 0.003], [0, i, 0]);
  } else if (id === 'roll') {
    part(g, saucerGeo(), F.dish, [0, 0, 0]); part(g, lump(7, 0.03), c(F.crust), [0, 0.03, 0], [0.041, 0.027, 0.035]);
    for (let i = -1; i <= 1; i++) part(g, ball(10), c(F.crustLight), [i * 0.019, 0.0535 - Math.abs(i) * 0.0035, 0], [0.0036, 0.0034, 0.02], [0, 0.45, 0]);
  } else if (id === 'salad') {
    part(g, lathe('bowl', [[0, 0], [0.028, 0], [0.031, 0.003], [0.05, 0.024], [0.058, 0.042], [0.0565, 0.0435], [0.047, 0.026], [0.028, 0.008], [0, 0.007]], 28), F.dish, [0, 0, 0]);
    for (let i = 0; i < 16; i++) { const a = i * 2.4, r = 0.012 + (i % 4) * 0.0095; part(g, lump(8 + i % 5, 0.3), [F.green, F.greenLight, F.greenDark][i % 3], [Math.cos(a) * r, 0.035 + (i % 3) * 0.006, Math.sin(a) * r], [0.017, 0.0045, 0.012], [Math.sin(i * 5) * 0.7, a, Math.cos(i * 3) * 0.6]); }
    for (let i = 0; i < 4; i++) part(g, ball(12), F.tomato, [Math.cos(i * 1.7) * 0.026, 0.049, Math.sin(i * 1.7) * 0.026], 0.0092);
    for (let i = 0; i < 3; i++) part(g, cy(0.0115, 0.0115, 0.003, 14), F.greenLight, [Math.cos(i * 2.1 + 0.8) * 0.02, 0.052, Math.sin(i * 2.1 + 0.8) * 0.02], 1, [0.4, i, 0.3]);
  } else if (id === 'fruit') {
    part(g, lathe('coupe', [[0, 0], [0.022, 0], [0.026, 0.004], [0.036, 0.03], [0.041, 0.056], [0.0398, 0.057], [0.034, 0.031], [0.022, 0.007], [0, 0.006]], 24), PM.glass, [0, 0, 0]);
    for (let i = 0; i < 20; i++) {
      const lv = Math.floor(i / 6), a = i * 2.4, r = (0.013 + lv * 0.0035) * (i % 6 ? 1 : 0.2), p = [Math.cos(a) * r, 0.014 + lv * 0.0135, Math.sin(a) * r], k = i % 4;
      if (k === 1) part(g, ball(9), F.berry, p, 0.0078); else part(g, rb(0.014, 0.012, 0.013, 0.003), [F.melon, 0, F.kiwi, F.tomato][k], p, 1, [i, a, 0.3]);
    }
  } else if (id === 'sparkling') {
    part(g, tumblerGeo(), PM.glass, [0, 0, 0]); part(g, cy(0.0285, 0.0246, 0.074, 22), F.water, [0, 0.05, 0]);
    part(g, cy(0.013, 0.013, 0.003, 16), F.lemon, [0.018, 0.099, 0], 1, [Q, 0, 0.2]);
    for (let i = 0; i < 9; i++) part(g, ball(6), PM.white, [Math.cos(i * 2.4) * 0.017, 0.022 + i * 0.0068, Math.sin(i * 2.4) * 0.017], 0.0013);
  }
  return bake(g);
}
export function cupModel(it) {
  const g = new THREE.Group();
  part(g, saucerGeo(), F.dish, [0, 0, 0]); part(g, mugGeo(), F.dish, [0, 0.0075, 0]); part(g, handleGeo(), F.dish, [0, 0.0075, 0]);
  if (it.liquid) {
    const coffee = it.liquid === 'coffee', mat = coffee ? F.coffee : it.tea ? F[it.tea] : F.hot;
    part(g, cy(0.0345, 0.034, 0.002, 26), mat, [0, 0.065, 0]);
    if (coffee) part(g, once('crema', () => new THREE.TorusGeometry(0.0315, 0.0021, 6, 28)), F.crema, [0, 0.0655, 0], 1, [Q, 0, 0]);
    if (it.over) { part(g, cy(0.05, 0.036, 0.003, 26), mat, [0, 0.0085, 0]); for (let i = 0; i < 5; i++) part(g, ball(8), mat, [Math.cos(i * 1.3) * 0.037, 0.045 - (i % 3) * 0.009, Math.sin(i * 1.3) * 0.037], [0.0035, 0.018, 0.0035]); }
  }
  if (it.tea) { part(g, rb(0.017, 0.02, 0.0016, 0.0006), it.tea === 'chamomile' ? F.tagY : F.tagR, [0.012, 0.04, 0.0385], 1, [-0.12, 0.3, 0]); part(g, rb(0.0012, 0.028, 0.0012, 0.0004), PM.white, [0.012, 0.062, 0.0385]); }
  if (it.dosed) part(g, once('dose', () => new THREE.TorusGeometry(0.02, 0.0024, 6, 24)), F.ring, [0, 0.0662, 0], [1, 1, 0.3], [Q, 0, 0]);
  return bake(g);
}
// The empty tray: raised rim, a folded napkin and cutlery. 0.46 x 0.33, what goes on it stands at y = 0.014
export function trayBase() {
  const g = new THREE.Group();
  part(g, rb(0.46, 0.012, 0.33, 0.005), F.navy, [0, 0.007, 0]);
  for (const s of [-1, 1]) { part(g, rb(0.46, 0.017, 0.011, 0.005), F.navy, [0, 0.0135, s * 0.16]); part(g, rb(0.011, 0.017, 0.33, 0.005), F.navy, [s * 0.2255, 0.0135, 0]); }
  part(g, rb(0.078, 0.005, 0.21, 0.002), F.linen, [-0.178, 0.0155, 0.02]); part(g, rb(0.078, 0.003, 0.07, 0.0014), F.linen, [-0.178, 0.0185, 0.09]);
  // fork, knife and spoon on the napkin
  for (const [x, kind] of [[-0.2, 0], [-0.178, 1], [-0.156, 2]]) {
    part(g, rb(0.0075, 0.0028, 0.1, 0.0013), F.steel, [x, 0.0205, 0.055]);
    if (kind === 0) { for (let i = -1; i <= 1; i++) part(g, rb(0.0022, 0.0022, 0.045, 0.001), F.steel, [x + i * 0.004, 0.0205, -0.014]); part(g, rb(0.0115, 0.0026, 0.02, 0.0012), F.steel, [x, 0.0205, 0.012]); }
    if (kind === 1) part(g, rb(0.0125, 0.0018, 0.082, 0.0008), F.steel, [x, 0.0205, -0.028]);
    if (kind === 2) part(g, ball(12), F.steel, [x, 0.0205, -0.012], [0.0095, 0.0022, 0.017]);
  }
  return bake(g);
}
// A nested stack of n cups, and one of saucers
export function cupStack(parent, pos, n) { const g = group(parent, pos, [0, 0, 0], 'Cup stack'); for (let i = 0; i < n; i++) { part(g, mugGeo(), F.dish, [0, i * 0.031, 0]); part(g, handleGeo(), F.dish, [0, i * 0.031, 0], 1, [0, -1.2 + i * 0.12, 0]); } return g; }
export function saucerStack(parent, pos, n) { const g = group(parent, pos, [0, 0, 0], 'Saucer stack'); for (let i = 0; i < n; i++) part(g, saucerGeo(), F.dish, [0, i * 0.0062, 0]); return g; }
// An open carton of tea sachets, printed on the front: 0.11 x 0.08 x 0.08
export function teaBox(parent, pos, name, id, canvasTexture) {
  const g = group(parent, pos, [0, 0, 0], `Tea box ${name}`), mat = id === 'chamomile' ? F.tagY : F.tagR, inner = once('carton', () => std('#e7dcc2', 0.9));
  for (const s of [-1, 1]) { put(g, rb(0.114, s > 0 ? 0.066 : 0.086, 0.003, 0.001), mat, [0, s > 0 ? 0.033 : 0.043, s * 0.041]); put(g, rb(0.003, 0.074, 0.082, 0.001), mat, [s * 0.0555, 0.037, 0]); }
  put(g, rb(0.108, 0.004, 0.08, 0.0015), inner, [0, 0.003, 0]);
  put(g, rb(0.114, 0.003, 0.08, 0.001), mat, [0, 0.12, -0.061], [Q - 0.5, 0, 0]); // lid, folded back
  for (let i = 0; i < 9; i++) put(g, rb(0.094, 0.066 + (i % 3) * 0.004, 0.0055, 0.002), i % 4 === 1 ? mat : inner, [(i % 2) * 0.003, 0.038 + (i % 3) * 0.002, -0.034 + i * 0.0083]);
  const tex = canvasTexture((c, w, h) => {
    c.fillStyle = id === 'chamomile' ? '#e8b22f' : '#a3281f'; c.fillRect(0, 0, w, h); c.fillStyle = '#f7f1e0'; c.fillRect(0, h * 0.5, w, h * 0.36);
    c.fillStyle = '#23303f'; c.textAlign = 'center'; c.textBaseline = 'middle'; let px = h * 0.3; do { c.font = `700 ${px}px "Segoe UI", Arial, sans-serif`; px -= 1; } while (c.measureText(name).width > w * 0.92); c.fillText(name, w / 2, h * 0.685);
    c.save(); c.translate(w / 2, h * 0.27); // a chamomile flower, or a pair of tea leaves
    if (id === 'chamomile') { c.fillStyle = '#fffdf4'; for (let i = 0; i < 10; i++) { c.save(); c.rotate(i * Math.PI / 5); c.beginPath(); c.ellipse(0, -h * 0.125, h * 0.035, h * 0.08, 0, 0, 7); c.fill(); c.restore(); } c.fillStyle = '#c97f14'; c.beginPath(); c.arc(0, 0, h * 0.058, 0, 7); c.fill(); }
    else { c.fillStyle = '#f3d9a4'; for (const s of [-1, 1]) { c.save(); c.rotate(s * 0.8); c.beginPath(); c.ellipse(0, -h * 0.09, h * 0.055, h * 0.13, 0, 0, 7); c.fill(); c.restore(); } }
    c.restore();
  }, 440, 256);
  put(g, once('teaFront', () => new THREE.PlaneGeometry(0.11, 0.064)), std('#d8d8d8', 0.7, 0, { map: tex }), [0, 0.033, 0.0428]);
  return g;
}
