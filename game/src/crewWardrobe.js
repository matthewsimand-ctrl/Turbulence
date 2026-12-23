// The crew wardrobe on the forward cross-wall of the main-deck lobby, and the fittings of the two crew stations beside it:
// uniform coats on hangers in a lit walnut bay, crew hats on the shelf, drawers, the equipment chart in its own niche, and
// cabinet fronts, kit cases and torches used at the counters. Nothing here moves, so start-up batching folds it together.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PM } from './props.js';
import { SURFACES, dress } from './surfaces.js';

const std = (color, roughness, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
const cloth = (color, tint) => { const m = std(color, 0.9); dress(m, SURFACES.fabric(color), { normalScale: 0.35, tint }); m.map = null; m.userData.tile = 0.07; m.color.set(color); return m; }; // (the weave only: an even colour)
const wood = (a, b, extra = {}) => { const m = std(a, 0.45, 0.05, extra); dress(m, SURFACES.wood(a, b)); m.userData.tile = 0.8; return m; };
export const WM = {
  walnut: wood('#4f3221', '#6e4a31'), inside: wood('#4f3221', '#6e4a31', { emissive: '#3a2110', emissiveIntensity: 0.55 }),
  front: std('#cdc8bb', 0.42, 0.04), edge: std('#b9b4a8', 0.4, 0.25), gap: std('#33363b', 0.8), glassBack: std('#1c2840', 0.28, 0.15), brass: std('#c9a25a', 0.28, 0.9), top: std('#23272e', 0.3, 0.2),
  navy: cloth('#121a30'), charcoal: cloth('#24272d'), cream: cloth('#9c7d55'), lining: std('#0d1220', 0.8), silk: std('#5e1420', 0.42, 0.05, { side: THREE.DoubleSide }), gold: std('#d4ac58', 0.3, 0.85), gloss: std('#0a0b0e', 0.12, 0.1),
  warm: std('#fff3dc', 0.4, 0, { emissive: '#ffdca0', emissiveIntensity: 1.5 }),
};
const Q = Math.PI / 2, cache = new Map(), once = (k, f) => cache.get(k) || (cache.set(k, f()), cache.get(k));
const rb = (w, h, d, r = 0.004) => once(`b${w},${h},${d},${r}`, () => new RoundedBoxGeometry(w, h, d, Math.min(w, h, d) < 0.021 ? 1 : 2, Math.min(r, Math.min(w, h, d) / 2 - 0.0002)));
const cy = (a, b, h, n = 18) => once(`c${a},${b},${h},${n}`, () => new THREE.CylinderGeometry(a, b, h, n));
function put(g, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], name = 'Wardrobe part', cast = true) { const m = new THREE.Mesh(geo, mat); m.position.set(...pos); m.rotation.set(...rot); m.name = name; m.castShadow = cast; m.receiveShadow = true; g.add(m); return m; }
const group = (parent, pos, rotY = 0, name = '') => { const g = new THREE.Group(); g.position.set(...pos); g.rotation.y = rotY; g.name = name; parent.add(g); return g; };
// A surface from a grid of points: f(u, v) -> [x, y, z], u and v 0..1
function sheet(f, nu, nv, { closed = false } = {}) {
  const p = [], idx = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) p.push(...f(i / nu, j / nv));
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals();
  if (closed) { const n = g.attributes.normal; for (let j = 0; j <= nv; j++) { const a = j * (nu + 1), b = a + nu, v = new THREE.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); } }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(p.length / 3 * 2), 2)); return g;
}
const smooth = k => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };
const table = (rows, y) => { let i = 0; while (i < rows.length - 2 && y < rows[i + 1][0]) i++; const [y0, ...a] = rows[i], [y1, ...b] = rows[i + 1], k = smooth((y - y0) / (y1 - y0)); return a.map((v, j) => v + (b[j] - v) * k); };

// ---------------------------------------------------------------------------------------------------------------- coats
// A coat on its hanger, facing local +z; origin at the hanger's hook. len: hem below the neck. rows: [y, half width, half depth]
function coat(parent, pos, { mat = WM.navy, len = 1.02, buttons = WM.gold, rows = 2, stripes = 0, scarf = false, belt = false, lapel = mat, rotY = 0, seed = 1 } = {}) {
  const g = group(parent, pos, rotY, 'Crew coat'), N = -0.085; // the neck
  const T = [[0, 0.062, 0.046], [-0.03, 0.115, 0.055], [-0.065, 0.186, 0.066], [-0.11, 0.203, 0.08], [-0.26, 0.2, 0.094], [-0.44, belt ? 0.176 : 0.186, 0.082], [-0.62, 0.206, 0.094], [-len, 0.206 + 0.05 * (len - 0.6), 0.105]];
  const at = (th, y) => {
    const [a, b] = table(T, y), c = Math.cos(th), s = Math.sin(th), e = 0.82, low = smooth((-y - 0.4) / (len - 0.35));
    const fold = low * (0.011 * Math.sin(th * 7 + seed) + 0.007 * Math.sin(th * 11 + seed * 2.3)) * (0.35 + 0.65 * Math.abs(c)) + 0.0025 * Math.sin(th * 5 + y * 16 + seed);
    return [Math.sign(c) * Math.abs(c) ** e * (a + fold), y, Math.sign(s) * Math.abs(s) ** e * (b + fold)];
  };
  put(g, sheet((u, v) => { const y = -len * v; const p = at(-Q + u * Math.PI * 2, y); return [p[0], N + p[1], p[2]]; }, 56, 34, { closed: true }), mat, [0, 0, 0], [0, 0, 0], 'Coat body');
  // z of the front at (x, y): solve the outline for the angle
  const front = (x, y) => { const [a] = table(T, y); let lo = 0, hi = Q; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (at(m, y)[0] > Math.abs(x)) lo = m; else hi = m; } return at(x < 0 ? Math.PI - lo : lo, y)[2]; };
  const strip = (inner, outer, lift, m, nu = 5, nv = 14, name = 'Coat front') => put(g, sheet((u, v) => { const i = inner(v), o = outer(v), x = i[0] + (o[0] - i[0]) * u, y = i[1] + (o[1] - i[1]) * u; return [x, N + y, front(x, y) + lift * (u < 0.01 || u > 0.99 ? 0.25 : 1)]; }, nu, nv), m, [0, 0, 0], [0, 0, 0], name);
  const lap = rows === 2 ? 0.05 : 0.018, vTop = -0.02, vEnd = rows === 2 ? -0.33 : -0.27; // the front edge, overlapping left over right
  strip(v => [lap - 0.02, vEnd - (len + vEnd - 0.004) * v], v => [lap + 0.004, vEnd - (len + vEnd - 0.004) * v], 0.0055, mat, 3, 26, 'Coat front edge');
  // shirt-dark opening at the neck, then the lapels turned back over the chest
  strip(v => [-0.052 * (1 - v) + lap * v * 0.4, vTop + (vEnd - vTop) * v], v => [0.052 * (1 - v) + lap * v * 0.4 + 0.001, vTop + (vEnd - vTop) * v], 0.003, WM.lining, 4, 12, 'Coat lining');
  for (const s of [-1, 1]) strip(v => [s * 0.05 * (1 - v) + lap * v * (s > 0 ? 1 : 0.35), vTop + (vEnd - vTop) * v], v => { const w = v < 0.3 ? 0.05 + 0.045 * (v / 0.3) : 0.095 * (1 - (v - 0.3) / 0.7); return [s * (0.05 * (1 - v) + w) + lap * v * (s > 0 ? 1 : 0.35), vTop + (vEnd - vTop) * v + 0.012 * (1 - v)]; }, 0.011, lapel, 6, 18, 'Coat lapel');
  // collar: up round the neck and folded down over the shoulders
  put(g, sheet((u, v) => { const th = -Q + 0.0 + (u - 0.5) * 4.7, k = v < 0.45 ? v / 0.45 : 1, d = v < 0.45 ? 0 : (v - 0.45) / 0.55, r = 1 + 0.05 * k + 0.42 * d; return [Math.cos(th) * 0.066 * r, N - 0.016 + 0.052 * k - 0.062 * d - 0.02 * (Math.sin(th) > 0 ? Math.sin(th) : 0), Math.sin(th) * 0.052 * r + 0.004]; }, 30, 10), lapel, [0, 0, 0], [0, 0, 0], 'Coat collar').material.side = THREE.DoubleSide;
  // sleeves, hanging a little forward, with cuffs
  for (const s of [-1, 1]) {
    const L = 0.6, path = v => [s * (0.186 + 0.06 * smooth(v * 2.6) + 0.012 * v), N - 0.075 - L * v, 0.004 + 0.035 * v * v], rad = v => 0.062 - 0.017 * v;
    const ring = (u, v, grow = 0) => { const c = path(v), th = u * Math.PI * 2 + Q, r = (rad(v) + grow) * (v < 0.08 ? Math.sqrt(1 - (1 - v / 0.08) ** 2) : 1) + 0.0035 * Math.sin(v * 26 + th * 2 + seed) * smooth(v * 3) * (1 - v); return [c[0] + Math.cos(th) * r * 0.86, c[1], c[2] + Math.sin(th) * r]; };
    put(g, sheet((u, v) => ring(s > 0 ? u : 1 - u, v), 20, 24, { closed: true }), mat, [0, 0, 0], [0, 0, 0], 'Coat sleeve').material.side = THREE.DoubleSide;
    put(g, sheet((u, v) => ring(s > 0 ? u : 1 - u, 0.87 + v * 0.131, 0.0035), 20, 3, { closed: true }), lapel, [0, 0, 0], [0, 0, 0], 'Coat cuff');
    for (let i = 0; i < stripes; i++) put(g, sheet((u, v) => ring(s > 0 ? u : 1 - u, 0.8 - i * 0.032 + v * 0.017, 0.003), 20, 1, { closed: true }), WM.gold, [0, 0, 0], [0, 0, 0], 'Sleeve stripe', false);
    const e = path(1); put(g, cy(0.036, 0.036, 0.004, 16), WM.lining, [e[0], e[1] + 0.006, e[2]], [0, 0, 0], 'Sleeve opening', false);
    // pocket flaps, set at a slight angle
    const px = s * 0.118, py = -0.6; if (len > 0.75) put(g, rb(0.105, 0.036, 0.009, 0.004), mat, [px, N + py, front(px, py) + 0.004], [0.04, s * 0.62, s * -0.1], 'Coat pocket');
  }
  // buttons
  const bg = cy(0.0125, 0.0115, 0.007, 18), by = rows === 2 ? [-0.36, -0.46, -0.56] : [-0.31, -0.41, -0.51];
  for (const y of by) for (const x of rows === 2 ? [lap - 0.018, -0.052] : [lap - 0.008]) put(g, bg, buttons, [x, N + y, front(x, y) + 0.0095], [Q, 0, 0], 'Coat button', false);
  if (belt) { // a tied belt
    put(g, sheet((u, v) => { const p = at(-Q + u * Math.PI * 2, -0.44 - 0.034 * (v - 0.5)); return [p[0] * 1.03, N + p[1], p[2] * 1.06]; }, 44, 1, { closed: true }), mat, [0, 0, 0], [0, 0, 0], 'Coat belt');
    put(g, rb(0.05, 0.05, 0.014, 0.005), WM.gold, [0.02, N - 0.44, front(0.02, -0.44) + 0.008], [0, 0, 0], 'Belt buckle', false); put(g, rb(0.032, 0.034, 0.016, 0.003), mat, [0.02, N - 0.44, front(0.02, -0.44) + 0.0082], [0, 0, 0], 'Belt buckle', false);
  }
  if (scarf) for (const s of [-1, 1]) strip(v => [s * (0.03 + 0.012 * v), 0.026 - (0.34 + 0.05 * s) * v], v => [s * (0.062 + 0.018 * v), 0.0 - (0.34 + 0.05 * s) * v], 0.018, WM.silk, 6, 18, 'Silk scarf');
  // hanger: shaped walnut shoulders just showing at the neck, and a brass hook over the rail
  put(g, rb(0.13, 0.022, 0.026, 0.01), WM.walnut, [0, N + 0.012, 0], [0, 0, 0], 'Hanger');
  put(g, once('hook', () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, -0.075, 0], [0, -0.035, 0], [0, -0.016, 0.017], [0, 0.007, 0.021], [0, 0.024, 0.004], [0, 0.014, -0.016]].map(p => new THREE.Vector3(...p))), 20, 0.0028, 8)), WM.brass, [0, 0, 0], [0, 0, 0], 'Hanger hook');
  return g;
}

// ---------------------------------------------------------------------------------------------------------------- hats
const lathe = (key, pts, n = 32) => once(`l${key}`, () => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), n));
function peakedCap(parent, pos, rotY = 0) { // a captain's cap, resting on its band
  const g = group(parent, pos, rotY, 'Crew cap'); g.scale.set(0.94, 1, 1.08);
  put(g, lathe('cap', [[0.088, 0], [0.09, 0.004], [0.09, 0.045], [0.1, 0.06], [0.126, 0.084], [0.13, 0.091], [0.122, 0.097], [0.07, 0.104], [0, 0.106]]), WM.navy);
  put(g, cy(0.0915, 0.0915, 0.026, 36), WM.lining, [0, 0.022, 0]); put(g, once('braid', () => new THREE.TorusGeometry(0.092, 0.0032, 8, 40, Math.PI)), WM.gold, [0, 0.012, 0], [Q, 0, 0], 'Cap braid');
  put(g, sheet((u, v) => { const a = (u - 0.5) * 2.3, r = 0.088 + v * 0.052 * Math.cos(a * 0.75) ** 0.6; return [Math.sin(a) * r, 0.012 - 0.03 * v ** 1.5 * Math.cos(a) + 0.004 + (1 - Math.cos(a)) * 0.004, Math.cos(a) * r]; }, 22, 6), WM.gloss, [0, 0.0145, 0], [0, 0, 0], 'Cap peak').material.side = THREE.DoubleSide;
  put(g, rb(0.032, 0.03, 0.006, 0.0028), WM.gold, [0, 0.062, 0.104], [0.5, 0, 0], 'Cap badge', false); put(g, rb(0.05, 0.008, 0.005, 0.002), WM.gold, [0, 0.058, 0.102], [0.5, 0, 0], 'Cap badge', false);
}
function cabinHat(parent, pos, rotY = 0) { // the cabin crew's small felt hat with its gold band
  const g = group(parent, pos, rotY, 'Crew hat');
  put(g, lathe('felt', [[0.118, 0.012], [0.121, 0.016], [0.112, 0.012], [0.09, 0.005], [0.083, 0.012], [0.08, 0.06], [0.073, 0.078], [0.052, 0.087], [0, 0.084]]), WM.navy).material.side = THREE.DoubleSide;
  put(g, cy(0.0826, 0.0842, 0.016, 36), WM.gold, [0, 0.022, 0]); put(g, rb(0.022, 0.024, 0.007, 0.003), WM.gold, [0.05, 0.03, 0.068], [0, 0.63, 0], 'Hat badge', false);
}

// ------------------------------------------------------------------------------------------------------ station fittings
// Cabinet front: a panel with an eased edge standing off a dark shadow gap, a fine metal edge, and a steel pull. Local +z faces out.
export function cabinetFront(g, [x, y], [w, h], { pull = 'bar', tag = null, tagTex = null, vent = false } = {}) {
  put(g, rb(w - 0.002, h - 0.002, 0.012, 0.002), WM.gap, [x, y, -0.02], [0, 0, 0], 'Cabinet gap', false);
  put(g, rb(w - 0.01, h - 0.01, 0.02, 0.006), WM.edge, [x, y, -0.008], [0, 0, 0], 'Cabinet edge'); put(g, rb(w - 0.016, h - 0.016, 0.02, 0.005), WM.front, [x, y, -0.0055], [0, 0, 0], 'Cabinet front');
  const f = 0.0045;
  if (pull === 'bar') { const pw = Math.min(0.16, w * 0.42), py = h > 0.5 ? y + h / 2 - 0.075 : y - h / 2 + 0.05; for (const s of [-1, 1]) put(g, cy(0.0036, 0.0036, 0.022, 10), PM.satin, [x + s * (pw / 2 - 0.012), py, f + 0.011], [Q, 0, 0], 'Pull post', false); put(g, rb(pw, 0.011, 0.009, 0.004), PM.steel, [x, py, f + 0.024], [0, 0, 0], 'Pull'); }
  // the red latch every galley door has, small and set into a steel plate
  const lx = x + w / 2 - 0.036, ly = h > 0.5 ? y + h / 2 - 0.075 : y + h / 2 - 0.042;
  put(g, rb(0.026, 0.042, 0.004, 0.0018), PM.satin, [lx, ly, f + 0.001], [0, 0, 0], 'Latch plate', false); put(g, rb(0.012, 0.03, 0.009, 0.004), PM.red, [lx, ly - 0.001, f + 0.006], [0, 0, 0], 'Latch', false);
  if (tagTex) { const [tw, th] = tag, tx = h > 0.5 ? x : x - w / 2 + tw / 2 + 0.026, ty = h > 0.5 ? y + h / 2 - 0.17 : y + h / 2 - th / 2 - 0.022; put(g, rb(tw + 0.008, th + 0.008, 0.004, 0.0018), PM.satin, [tx, ty, f + 0.0008], [0, 0, 0], 'Tag plate', false); put(g, once(`p${tw},${th}`, () => new THREE.PlaneGeometry(tw, th)), tagTex, [tx, ty, f + 0.0034], [0, 0, 0], 'Tag', false); }
  if (vent) { put(g, rb(w * 0.5, 0.1, 0.004, 0.0018), WM.gap, [x, y - h / 2 + 0.13, f], [0, 0, 0], 'Vent', false); for (let k = 0; k < 6; k++) put(g, rb(w * 0.5, 0.008, 0.008, 0.003), WM.edge, [x, y - h / 2 + 0.09 + k * 0.016, f + 0.002], [0.5, 0, 0], 'Vent slat', false); }
}
// A hard kit case standing on the worktop: seamed lid, clasps, handle and a printed panel. Origin at its base; +z faces out.
export function kitCase(parent, pos, rotY, [w, h, d], mat, labelTex, label) {
  const g = group(parent, pos, rotY, 'Kit case');
  put(g, rb(w, h, d, 0.018), mat, [0, h / 2, 0]); put(g, rb(w + 0.003, 0.006, d + 0.003, 0.002), PM.dark, [0, h * 0.66, 0], [0, 0, 0], 'Case seam', false);
  for (const s of [-1, 1]) { put(g, rb(0.03, 0.042, 0.009, 0.004), PM.steel, [s * w * 0.33, h * 0.66, d / 2 + 0.003], [0, 0, 0], 'Case clasp', false); put(g, rb(0.018, 0.03, 0.026, 0.006), PM.dark, [s * 0.052, h + 0.008, 0], [0, 0, 0], 'Handle post'); }
  put(g, rb(0.128, 0.013, 0.024, 0.006), PM.dark, [0, h + 0.026, 0], [0, 0, 0], 'Case handle');
  put(g, new THREE.PlaneGeometry(...label), labelTex, [0, h * 0.33, d / 2 + 0.0008], [0, 0, 0], 'Case label', false);
  for (const a of [-1, 1]) for (const b of [-1, 1]) put(g, cy(0.012, 0.012, 0.006, 10), PM.rubber, [a * (w / 2 - 0.03), 0.001, b * (d / 2 - 0.03)], [0, 0, 0], 'Case foot', false);
  return g;
}
// An emergency torch in its charging cradle. Origin on the wall; +z faces out.
export function wallTorch(parent, pos, rotY) {
  const g = group(parent, pos, rotY, 'Torch');
  put(g, rb(0.066, 0.2, 0.012, 0.005), PM.dark, [0, 0, 0.006]); for (const y of [-0.062, 0.03]) { put(g, rb(0.058, 0.018, 0.05, 0.006), PM.dark, [0, y, 0.03]); }
  put(g, lathe('torch', [[0, -0.095], [0.016, -0.095], [0.019, -0.09], [0.019, 0.045], [0.028, 0.066], [0.029, 0.096], [0.026, 0.1], [0, 0.1]], 22), PM.yellow, [0, 0, 0.036]);
  put(g, cy(0.0295, 0.0295, 0.01, 22), PM.black, [0, 0.09, 0.036]); put(g, cy(0.0196, 0.0196, 0.03, 20), PM.rubber, [0, -0.02, 0.036]); put(g, rb(0.012, 0.022, 0.006, 0.0025), PM.red, [0, 0.03, 0.056], [0, 0, 0], 'Torch switch', false);
  put(g, cy(0.004, 0.004, 0.003, 10), once('ready', () => std('#0c2a1b', 0.4, 0, { emissive: '#59e6a0', emissiveIntensity: 1.6 })), [0.022, -0.09, 0.013], [Q, 0, 0], 'Torch charge light', false);
}

// ------------------------------------------------------------------------------------------------------------ the wardrobe
// Local origin on the wall at floor level, at the wardrobe's left (inboard) end; +x runs outboard and +z comes out of the wall.
// size: { w, d, top (to the ceiling), open (where the counter starts, so nothing low is needed beyond it) }
export function buildWardrobe(parent, pos, { w, d, top, open }, { canvasTexture, chartTex, glow }) {
  const g = group(parent, pos, 0, 'Crew wardrobe'), H = 2.22, B = 1.16, C = open - B - 0.03; // carcass height, coat bay, equipment column
  const box = (sx, sy, sz, x, y, z, m, r = 0.004, n = 'Wardrobe part', cast = true) => put(g, rb(sx, sy, sz, r), m, [x, y, z], [0, 0, 0], n, cast);
  const sign = (draw, tw, th, x, y, z, px = 512, extra = {}) => { const t = canvasTexture(draw, px, Math.round(px * th / tw)); return put(g, new THREE.PlaneGeometry(tw, th), new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, ...extra }), [x, y, z], [0, 0, 0], 'Wardrobe sign', false); };
  // plinth, back, sides, header and the panel up to the ceiling
  box(open, 0.07, d - 0.03, open / 2, 0.035, (d - 0.03) / 2, WM.gap, 0.004);
  box(w, H - 0.07, 0.012, w / 2, 0.07 + (H - 0.07) / 2, 0.006, WM.inside, 0.003);
  box(0.036, H, d, 0.018, H / 2, d / 2, WM.walnut, 0.008); box(0.03, H - 0.07, d - 0.004, B + 0.015, 0.07 + (H - 0.07) / 2, d / 2 - 0.002, WM.walnut, 0.006); box(0.03, H - 0.07, d - 0.004, open + 0.015, 0.07 + (H - 0.07) / 2, d / 2 - 0.002, WM.walnut, 0.006);
  box(w, 0.2, d + 0.012, w / 2, H - 0.1, (d + 0.012) / 2, WM.walnut, 0.008); box(w + 0.004, 0.01, 0.006, w / 2, H - 0.2, d + 0.011, WM.brass, 0.002, 'Brass line', false); box(w + 0.004, 0.01, 0.006, w / 2, H - 0.004, d + 0.011, WM.brass, 0.002, 'Brass line', false);
  box(w, top - H, d - 0.05, w / 2, H + (top - H) / 2, (d - 0.05) / 2, WM.front, 0.003, 'Wardrobe ceiling panel');
  // name on the header, in brass
  sign((c, W, h) => { c.fillStyle = '#3c2518'; c.fillRect(0, 0, W, h); c.fillStyle = '#e2bd76'; c.font = `600 ${h * 0.56}px "Segoe UI", Arial, sans-serif`; c.textBaseline = 'middle'; c.textAlign = 'center'; [...'CREW'].forEach((t, i) => c.fillText(t, W * (0.2 + i * 0.2), h * 0.53)); }, 0.42, 0.085, B / 2 + 0.02, H - 0.1, d + 0.0128, 512, { metalness: 0.25, roughness: 0.4 });

  // coat bay: two drawers below, an open lit bay with a brass rail, a hat shelf above
  const bx = 0.036 + (B - 0.036) / 2, bw = B - 0.036, floor = 0.44, shelf = 1.74;
  box(bw, 0.03, d - 0.012, bx, floor - 0.015, 0.006 + (d - 0.012) / 2, WM.walnut, 0.005); box(bw, 0.022, d - 0.07, bx, shelf, 0.006 + (d - 0.07) / 2, WM.walnut, 0.005);
  box(bw, 0.006, 0.006, bx, floor - 0.002, d - 0.003, WM.brass, 0.002, 'Brass line', false); box(bw, 0.006, 0.006, bx, shelf + 0.004, d - 0.063, WM.brass, 0.002, 'Brass line', false);
  for (const s of [-1, 1]) {
    const x = bx + s * bw / 4; box(bw / 2 - 0.004, floor - 0.11, 0.012, x, 0.075 + (floor - 0.11) / 2, d - 0.03, WM.gap, 0.002); box(bw / 2 - 0.014, floor - 0.12, 0.022, x, 0.075 + (floor - 0.11) / 2, d - 0.014, WM.walnut, 0.006, 'Wardrobe drawer');
    for (const k of [-1, 1]) put(g, cy(0.0042, 0.0042, 0.022, 10), WM.brass, [x + k * 0.075, 0.31, d + 0.008], [Q, 0, 0], 'Pull post', false); box(0.19, 0.011, 0.01, x, 0.31, d + 0.021, WM.brass, 0.0045, 'Drawer pull');
  }
  put(g, cy(0.0125, 0.0125, bw - 0.01, 18), WM.brass, [bx, 1.665, d * 0.46], [0, 0, Q], 'Coat rail'); for (const s of [-1, 1]) put(g, cy(0.024, 0.024, 0.008, 20), WM.brass, [bx + s * (bw / 2 - 0.006), 1.665, d * 0.46], [0, 0, Q], 'Rail end', false);
  // light: strips under the header and the shelf, tucked behind the front edge
  box(bw - 0.06, 0.008, 0.014, bx, H - 0.206, d - 0.05, glow, 0.003, 'Wardrobe light', false); box(bw - 0.06, 0.007, 0.012, bx, shelf - 0.015, d - 0.09, glow, 0.003, 'Wardrobe light', false);
  const z = d * 0.46;
  coat(g, [bx - 0.27, 1.665, z], { mat: WM.navy, len: 1.03, rows: 2, seed: 1.2, rotY: 0.1 });
  coat(g, [bx + 0.265, 1.665, z], { mat: WM.cream, len: 0.99, rows: 1, buttons: WM.gloss, scarf: true, belt: true, seed: 3.4, rotY: -0.1 });
  peakedCap(g, [bx - 0.3, shelf + 0.012, d * 0.45], 0.35); cabinHat(g, [bx + 0.28, shelf + 0.008, d * 0.45], -0.4);
  { // folded blankets between the hats
    const m = [WM.navy, WM.cream, WM.charcoal]; for (let i = 0; i < 3; i++) for (const k of [0, 1]) put(g, rb(0.25, 0.026, 0.23, 0.0125), m[i], [bx - 0.005, shelf + 0.026 + i * 0.05 + k * 0.024, d * 0.44], [0, 0.02 * (i - 1), 0], 'Folded blanket');
  }

  // equipment column: spare masks below, the chart in a lit niche, two small doors above
  const cxm = B + 0.03 + C / 2, col = group(g, [cxm, 0, d], 0, 'Equipment column');
  const tag = (text) => { const t = canvasTexture((c, W, h) => { c.fillStyle = '#20252d'; c.fillRect(0, 0, W, h); c.fillStyle = '#f1ede2'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `600 ${h * 0.42}px "Segoe UI", Arial, sans-serif`; c.fillText(text, W / 2, h * 0.53); }, 512, 96); return new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 }); };
  cabinetFront(col, [0, 0.075 + 0.44], [C, 0.88], { tag: [Math.min(0.21, C - 0.12), 0.034], tagTex: tag('SPARE O2 MASKS'), vent: true });
  box(C, 0.03, d + 0.02, cxm, 0.975, (d + 0.02) / 2, WM.top, 0.006); box(C, 0.03, d - 0.01, cxm, 1.545, (d - 0.01) / 2, WM.walnut, 0.005);
  box(C - 0.04, 0.007, 0.012, cxm, 1.525, d - 0.05, glow, 0.003, 'Wardrobe light', false);
  { // the chart stands out in its frame, leaned to the reader
    const cw = C - 0.05, ch = cw * 640 / 1200, f = group(g, [cxm, 1.29, d - 0.1], 0, 'Chart frame'); f.rotation.x = -0.06;
    put(f, rb(cw + 0.026, ch + 0.026, 0.018, 0.006), WM.brass, [0, 0, 0]); put(f, new THREE.PlaneGeometry(cw, ch), new THREE.MeshStandardMaterial({ map: chartTex, roughness: 0.5, emissive: '#ffffff', emissiveMap: chartTex, emissiveIntensity: 0.12 }), [0, 0, 0.0095], [0, 0, 0], 'Emergency equipment chart', false);
    box(C - 0.004, 0.55, 0.012, cxm, 1.26, d - 0.13, WM.inside, 0.003);
  }
  cabinetFront(col, [0, 1.785], [C, 0.44], { tag: [0.12, 0.03], tagTex: tag('CREW DOCS') });

  // beyond the counter's end: fluted walnut with the airline's name in brass
  const ex = open + 0.03, ew = w - ex, n = Math.floor(ew / 0.032); box(ew, 1.1, 0.02, ex + ew / 2, 1.02 + 0.5, d - 0.03, WM.walnut, 0.003);
  for (let i = 0; i < n; i++) put(g, cy(0.0125, 0.0125, 1.04, 10), WM.walnut, [ex + (i + 0.5) * ew / n, 1.5, d - 0.018], [0, 0, 0], 'Walnut flute');
  box(ew, 1.0, 0.02, ex + ew / 2, 0.5, d - 0.02, WM.walnut, 0.003);
  return g;
}
