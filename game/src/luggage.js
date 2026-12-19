// Realistic luggage, modelled after real cases rather than boxes:
//  - spinner(): polycarbonate hard-shell case. Two bevelled shell halves meeting at a zip band, moulded ribs,
//    two-stage aluminium telescoping handle, top and side carry handles, TSA combination lock, zip pullers,
//    four double-wheel spinner casters on swivel housings.
//  - softCase(): ballistic-nylon upright. Padded, slightly bulging panels with piped seams, zipped front pocket,
//    recessed inline wheels in moulded housings, rubber feet, telescoping handle, carry handles.
//  - duffel(): rounded holdall with a top zip, twin grab handles and webbing reinforcement.
// Reference proportions: IATA carry-on 55 x 40 x 23 cm, medium checked 68 x 46 x 28 cm.
//
// Performance: each variant (type + size + colour) is built once, merged into one mesh per material
// (5 to 7 draw calls per bag) and cached; every further bag of that variant shares the geometry.
// Textures (weave, micro-grain, zip teeth) are painted on small canvases at start-up: no downloads.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// --- procedural maps --------------------------------------------------------------------------------
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function canvasFrom(size, fn) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), img = g.createImageData(size, size);
  for (let i = 0; i < size * size; i++) { const v = fn(i % size, (i / size) | 0); img.data.set([v[0], v[1], v[2], 255], i * 4); }
  g.putImageData(img, 0, 0); return c;
}
function normalCanvas(h, size, strength) {
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  return canvasFrom(size, (x, y) => {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength, l = Math.hypot(dx, dy, 1);
    return [(-dx / l * 0.5 + 0.5) * 255, (-dy / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255];
  });
}
// Tileable smoothed noise
function noise(size, cell, seed) {
  const r = rng(seed), n = Math.ceil(size / cell), grid = Array.from({ length: n * n }, r), out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const fx = x / cell, fy = y / cell, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty), g = (i, j) => grid[(j % n) * n + (i % n)];
    out[y * size + x] = (g(x0, y0) * (1 - sx) + g(x0 + 1, y0) * sx) * (1 - sy) + (g(x0, y0 + 1) * (1 - sx) + g(x0 + 1, y0 + 1) * sx) * sy;
  }
  return out;
}

// --- geometry helpers --------------------------------------------------------------------------------
function roundedRect(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
// Closed loop around a rounded rectangle in the xy plane at depth z (seam piping)
function rectLoop(w, h, r, z, radius) {
  const pts = [], hw = w / 2 - r, hh = h / 2 - r;
  for (const [cx, cy, a0] of [[hw, hh, 0], [-hw, hh, Math.PI / 2], [-hw, -hh, Math.PI], [hw, -hh, Math.PI * 1.5]])
    for (let i = 0; i <= 6; i++) { const a = a0 + (i / 6) * Math.PI / 2; pts.push(new THREE.Vector3(cx + Math.cos(a) * r, cy + Math.sin(a) * r, z)); }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'centripetal'), 96, radius, 6, true);
}
// Arched handle between two points, bowing out along `out`
function arch(a, b, out, rise, radius) {
  const mid = a.clone().add(b).multiplyScalar(0.5).addScaledVector(out, rise * 1.35);
  const c = new THREE.CatmullRomCurve3([a, a.clone().lerp(mid, 0.5).addScaledVector(out, rise * 0.25), mid, b.clone().lerp(mid, 0.5).addScaledVector(out, rise * 0.25), b]);
  return new THREE.TubeGeometry(c, 20, radius, 8, false);
}
// Padded panel: a rounded box whose front and back faces swell outward like a filled soft bag
function padded(w, h, d, r, swell) {
  let g = new RoundedBoxGeometry(w, h, d, 5, r);
  g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g, 1e-5);
  const p = g.attributes.position, hw = w / 2, hh = h / 2, hd = d / 2;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const f = Math.max(0, 1 - (x / hw) ** 2) * Math.max(0, 1 - (y / hh) ** 2), s = Math.min(1, Math.max(0, (Math.abs(z) - (hd - r)) / r));
    p.setZ(i, z + Math.sign(z) * swell * f * s);
  }
  g.computeVertexNormals();
  return g;
}
// Box-projected UVs in metres, so every tiled map has the same real-world density on every part
function metreUV(g) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const [u, v] = ax >= ay && ax >= az ? [p.getZ(i), p.getY(i)] : ay >= az ? [p.getX(i), p.getZ(i)] : [p.getX(i), p.getY(i)];
    uv[i * 2] = u; uv[i * 2 + 1] = v;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();

export function createLuggage(renderer) {
  const aniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
  const tex = (canvas, srgb, tileMetres) => {
    const t = new THREE.CanvasTexture(canvas); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.repeat.set(1 / tileMetres, 1 / tileMetres); return t;
  };

  // Polycarbonate micro-grain (moulded orange-peel finish): normal map only
  const S = 128, grain = noise(S, 2, 7), soft = noise(S, 16, 3), gh = new Float32Array(S * S);
  for (let i = 0; i < gh.length; i++) gh[i] = grain[i] * 0.7 + soft[i] * 0.3;
  const grainNormal = tex(normalCanvas(gh, S, 1.2), false, 0.05);

  // 1680D ballistic nylon: 2 x 2 basket weave with fibre noise
  const W = 128, fib = noise(W, 1, 11), wh = new Float32Array(W * W), wt = new Float32Array(W * W);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const cx = (x / 8) | 0, cy = (y / 8) | 0, horiz = ((cx >> 1) + (cy >> 1)) % 2 === 0, t = horiz ? (y % 4) / 4 : (x % 4) / 4;
    const i = y * W + x; wh[i] = Math.sin(t * Math.PI) * 0.8 + fib[i] * 0.2; wt[i] = 0.82 + wh[i] * 0.18 + (horiz ? 0.02 : -0.02);
  }
  const weaveMap = tex(canvasFrom(W, (x, y) => { const v = wt[y * W + x] * 255; return [v, v, v]; }), true, 0.024);
  const weaveRough = tex(canvasFrom(W, (x, y) => { const v = (0.95 - wh[y * W + x] * 0.25) * 255; return [v, v, v]; }), false, 0.024);
  const weaveNormal = tex(normalCanvas(wh, W, 2.2), false, 0.024);

  // Coil zip teeth: tight rows of bumps
  const Z = 64, zh = new Float32Array(Z * Z);
  for (let y = 0; y < Z; y++) for (let x = 0; x < Z; x++) zh[y * Z + x] = Math.max(0, Math.sin((x / Z) * Math.PI * 16)) * Math.max(0, Math.sin((y / Z) * Math.PI * 16));
  const zipNormal = tex(normalCanvas(zh, Z, 3), false, 0.03);

  // Shared materials
  const trim = new THREE.MeshStandardMaterial({ color: '#1c1e21', roughness: 0.55, normalMap: grainNormal, normalScale: new THREE.Vector2(0.4, 0.4) });
  const rubber = new THREE.MeshStandardMaterial({ color: '#111214', roughness: 0.92 });
  const hub = new THREE.MeshStandardMaterial({ color: '#7b8187', roughness: 0.35, metalness: 0.6 });
  const alu = new THREE.MeshStandardMaterial({ color: '#c3c8cd', roughness: 0.3, metalness: 1 });
  const zip = new THREE.MeshStandardMaterial({ color: '#202225', roughness: 0.5, metalness: 0.25, normalMap: zipNormal });
  const leather = new THREE.MeshStandardMaterial({ color: '#5b3a25', roughness: 0.6, normalMap: grainNormal, normalScale: new THREE.Vector2(0.6, 0.6) });
  const shells = {}, nylons = {};
  const shellMat = c => shells[c] ??= new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.28, normalMap: grainNormal, normalScale: new THREE.Vector2(0.25, 0.25) });
  const nylonMat = c => nylons[c] ??= new THREE.MeshStandardMaterial({ color: c, map: weaveMap, roughnessMap: weaveRough, normalMap: weaveNormal, normalScale: new THREE.Vector2(0.7, 0.7) });
  const leathers = {}, leatherMat = c => leathers[c] ??= new THREE.MeshStandardMaterial({ color: c, roughness: 0.48, normalMap: grainNormal, normalScale: new THREE.Vector2(0.5, 0.5) });

  // Part list -> one merged geometry per material
  function builder() {
    const parts = new Map();
    const add = (geom, mat, pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) => {
      let g = geom.index ? geom.toNonIndexed() : geom.clone();
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      g.applyMatrix4(_m.compose(_p.set(...pos), _q.setFromEuler(_e.set(...rot)), _s.set(...scl)));
      metreUV(g);
      if (!parts.has(mat)) parts.set(mat, []);
      parts.get(mat).push(g);
    };
    const finish = () => [...parts].map(([mat, list]) => { const g = mergeGeometries(list, false); g.computeBoundingSphere(); g.computeBoundingBox(); return [mat, g]; });
    return { add, finish };
  }
  const rb = (w, h, d, r, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, Math.min(w, h, d) / 2 - 1e-4));
  const cyl = (r, len, seg = 16) => new THREE.CylinderGeometry(r, r, len, seg);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  // Two-stage telescoping handle on the back panel, collapsed or pulled up
  function trolley(B, top, backZ, span, up) {
    B.add(rb(span + 0.07, 0.022, 0.055, 0.009), trim, [0, top + 0.006, backZ + 0.032]);
    const ext = up ? 0.42 : 0;
    for (const x of [-span / 2, span / 2]) {
      if (up) {
        B.add(rb(0.024, 0.24, 0.014, 0.003), alu, [x, top + 0.12, backZ + 0.032]);
        B.add(rb(0.019, 0.22, 0.011, 0.003), alu, [x, top + 0.31, backZ + 0.032]);
        B.add(rb(0.03, 0.016, 0.02, 0.004), trim, [x, top + 0.235, backZ + 0.032]);
      }
    }
    B.add(rb(span + 0.05, 0.034, 0.05, 0.015, 3), trim, [0, top + 0.03 + ext, backZ + 0.032]);
    B.add(rb(0.05, 0.008, 0.022, 0.004), alu, [0, top + 0.049 + ext, backZ + 0.032]);
  }

  // --- hard-shell spinner --------------------------------------------------------------------------
  function buildSpinner({ w, h, d, color, up }) {
    const B = builder(), shell = shellMat(color), y0 = 0.085, yc = y0 + h / 2, top = y0 + h, gap = 0.011;
    const bev = 0.024, cr = 0.065;
    const half = new THREE.ExtrudeGeometry(roundedRect(w - 2 * bev, h - 2 * bev, cr - bev * 0.6), {
      depth: d / 2 - gap - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 6, curveSegments: 12,
    });
    B.add(half, shell, [0, yc, gap + bev]);
    B.add(half, shell, [0, yc, -gap - bev], [0, Math.PI, 0]);
    // Zip band between the halves, slightly recessed, with a black rubber lip either side
    const ring = roundedRect(w - 0.014, h - 0.014, cr - 0.01); ring.holes.push(roundedRect(w - 0.06, h - 0.06, cr - 0.03));
    B.add(new THREE.ExtrudeGeometry(ring, { depth: gap * 2, bevelEnabled: false, curveSegments: 10 }), zip, [0, yc, -gap]);
    for (const s of [-1, 1]) B.add(rectLoop(w - 0.008, h - 0.008, cr - 0.01, s * (gap + 0.001), 0.0035), rubber, [0, yc, 0]);
    // Moulded ribs on both faces, running top to bottom
    const n = w > 0.42 ? 5 : 4, ribH = h - 0.17;
    for (let i = 0; i < n; i++) {
      const x = -(w / 2 - 0.085) + i * (w - 0.17) / (n - 1);
      for (const s of [-1, 1]) B.add(rb(0.026, ribH, 0.016, 0.006, 3), shell, [x, yc, s * (d / 2 - 0.004)]);
    }
    // Top carry handle and side carry handle on recessed mounts
    for (const x of [-0.08, 0.08]) B.add(rb(0.04, 0.016, 0.045, 0.007), trim, [x, top + 0.004, 0.045]);
    B.add(arch(V(-0.075, top + 0.008, 0.045), V(0.075, top + 0.008, 0.045), V(0, 1, 0), 0.026, 0.0105), trim);
    for (const y of [-0.08, 0.08]) B.add(rb(0.016, 0.04, 0.045, 0.007), trim, [w / 2 + 0.004, yc + y, 0.045]);
    B.add(arch(V(w / 2 + 0.008, yc - 0.075, 0.045), V(w / 2 + 0.008, yc + 0.075, 0.045), V(1, 0, 0), 0.026, 0.0105), trim);
    // TSA combination lock on the other side, by the zip
    B.add(rb(0.016, 0.085, 0.06, 0.006), trim, [-w / 2 - 0.004, top - 0.11, 0]);
    for (let i = 0; i < 3; i++) B.add(cyl(0.0075, 0.006, 12), hub, [-w / 2 - 0.013, top - 0.135 + i * 0.016, 0.012], [0, 0, Math.PI / 2]);
    B.add(rb(0.004, 0.018, 0.012, 0.002), hub, [-w / 2 - 0.013, top - 0.08, -0.014]);
    // Zip pullers parked together on top
    for (const x of [-0.03, 0.012]) { B.add(rb(0.03, 0.005, 0.013, 0.0025), alu, [x + 0.009, top - 0.001, 0], [0, 0, 0.12]); }
    trolley(B, top, -d / 2, 0.24 * Math.min(1, w / 0.42), up);
    // Spinner casters: swivel housing, fork and twin rubber wheels with grey hubs
    for (const x of [-w / 2 + 0.048, w / 2 - 0.048]) for (const z of [-d / 2 + 0.048, d / 2 - 0.048]) {
      B.add(rb(0.078, 0.03, 0.078, 0.013, 3), trim, [x, y0 - 0.004, z]);
      B.add(cyl(0.012, 0.016, 12), trim, [x, y0 - 0.025, z]);
      B.add(rb(0.008, 0.04, 0.034, 0.003), trim, [x, 0.045, z]);
      for (const dx of [-0.0145, 0.0145]) {
        B.add(cyl(0.028, 0.017, 20), rubber, [x + dx, 0.028, z], [0, 0, Math.PI / 2]);
        B.add(cyl(0.013, 0.019, 12), hub, [x + dx, 0.028, z], [0, 0, Math.PI / 2]);
      }
    }
    return { parts: B.finish(), front: d / 2 + 0.004, top, handle: [0.075, top + 0.03, 0.045] };
  }

  // --- soft-side upright -----------------------------------------------------------------------------
  function buildSoft({ w, h, d, color, up }) {
    const B = builder(), nylon = nylonMat(color), y0 = 0.07, yc = y0 + h / 2, top = y0 + h, bd = d - 0.05, r = 0.045;
    B.add(padded(w, h, bd, r, 0.014), nylon, [0, yc, -0.025]);
    const pip = (pw, ph, pd, pr, zc, yy) => {
      const k = pd / 2 - pr + pr * 0.707, e = pr - pr * 0.707;
      for (const s of [-1, 1]) B.add(rectLoop(pw - 2 * e, ph - 2 * e, pr * 0.9, s * k, 0.0055), trim, [0, yy, zc]);
    };
    pip(w, h, bd, r, -0.025, yc);
    // Zipped front pocket on the lower two-thirds
    const ph = h * 0.62, pw = w - 0.07, pyc = y0 + 0.035 + ph / 2, pz = -0.025 + bd / 2 + 0.012;
    B.add(padded(pw, ph, 0.05, 0.02, 0.012), nylon, [0, pyc, pz]);
    B.add(rectLoop(pw - 0.012, ph - 0.012, 0.016, 0.019, 0.005), trim, [0, pyc, pz]);
    B.add(rb(pw - 0.07, 0.014, 0.006, 0.003), zip, [0, pyc + ph / 2 - 0.03, pz + 0.033]);
    // Upper organiser zip across the body above the pocket
    B.add(rb(w - 0.11, 0.013, 0.006, 0.003), zip, [0, pyc + ph / 2 + 0.06, -0.025 + bd / 2 + 0.012]);
    for (const [x, yy, zz] of [[pw / 2 - 0.07, pyc + ph / 2 - 0.03, pz + 0.037], [-0.04, pyc + ph / 2 + 0.06, -0.025 + bd / 2 + 0.016]]) {
      B.add(rb(0.016, 0.03, 0.005, 0.003), alu, [x, yy - 0.016, zz]);
      B.add(rb(0.012, 0.045, 0.004, 0.002), trim, [x, yy - 0.05, zz]);
    }
    // Base: moulded bumper plate, rubber feet at the front, recessed inline wheels at the back
    B.add(rb(w - 0.01, 0.024, bd - 0.01, 0.01), trim, [0, y0 + 0.008, -0.025]);
    for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) B.add(rb(0.05, y0, 0.035, 0.008), rubber, [x, y0 / 2, -0.025 + bd / 2 - 0.035]);
    for (const x of [-w / 2 + 0.034, w / 2 - 0.034]) {
      B.add(rb(0.058, 0.11, 0.09, 0.022, 3), trim, [x, 0.075, -0.025 - bd / 2 + 0.035]);
      B.add(cyl(0.04, 0.03, 24), rubber, [x, 0.04, -0.025 - bd / 2 + 0.03], [0, 0, Math.PI / 2]);
      B.add(cyl(0.022, 0.033, 16), hub, [x, 0.04, -0.025 - bd / 2 + 0.03], [0, 0, Math.PI / 2]);
    }
    // Carry handles: padded webbing on top and side
    for (const x of [-0.08, 0.08]) B.add(rb(0.035, 0.012, 0.04, 0.005), trim, [x, top + 0.002, 0]);
    B.add(arch(V(-0.075, top + 0.006, 0), V(0.075, top + 0.006, 0), V(0, 1, 0), 0.024, 0.012), trim);
    for (const y of [-0.075, 0.075]) B.add(rb(0.012, 0.035, 0.04, 0.005), trim, [w / 2 + 0.002, yc + 0.06 + y, -0.025]);
    B.add(arch(V(w / 2 + 0.005, yc - 0.015, -0.025), V(w / 2 + 0.005, yc + 0.135, -0.025), V(1, 0, 0), 0.024, 0.012), trim);
    trolley(B, top, -0.025 - bd / 2, 0.22 * Math.min(1, w / 0.4), up);
    return { parts: B.finish(), front: pz + 0.035, top, handle: [0.075, top + 0.03, 0] };
  }

  // --- duffel / holdall (length along x) -------------------------------------------------------------
  function buildDuffel({ w, h, d, color }) {
    const B = builder(), nylon = nylonMat(color), r = Math.min(h, d) * 0.3, yc = h / 2;
    B.add(padded(w, h, d, r, 0.02), nylon, [0, yc, 0]);
    // Piped end seams
    const e = r - r * 0.707;
    for (const s of [-1, 1]) B.add(rectLoop(d - 2 * e, h - 2 * e, r * 0.75, 0, 0.0055), trim, [s * (w / 2 - e), yc, 0], [0, Math.PI / 2, 0]);
    B.add(rb(w * 0.78, 0.006, 0.02, 0.003), zip, [0, h - 0.002, 0]);
    for (const x of [-w * 0.2, w * 0.18]) B.add(rb(0.012, 0.004, 0.035, 0.002), alu, [x, h + 0.002, 0.03]);
    // Webbing bands and twin grab handles over the top
    // Webbing bands hug the body all the way round; the grab handles are sewn into them, with leather grip wraps
    const band = roundedRect(d + 0.05, h + 0.008, r + 0.004); band.holes.push(roundedRect(d + 0.038, h - 0.002, r));
    const bandG = new THREE.ExtrudeGeometry(band, { depth: 0.034, bevelEnabled: false, curveSegments: 12 });
    for (const x of [-0.13, 0.13]) {
      B.add(bandG, trim, [x - 0.017, yc, 0], [0, Math.PI / 2, 0]);
      B.add(arch(V(x, h - 0.02, -d / 2 + 0.035), V(x, h - 0.02, d / 2 - 0.035), V(0, 1, 0), 0.06, 0.011), trim);
      B.add(cyl(0.016, 0.09, 14), leather, [x, h + 0.061, 0], [Math.PI / 2, 0, 0]);
    }
    return { parts: B.finish(), front: d / 2 + 0.02, top: h, handle: [0.13, h + 0.02, 0] };
  }

  // --- hard leather attaché (briefcase), standing on its long edge, front facing +z ---------------------
  function buildBriefcase({ w, h, d, color }) {
    const B = builder(), hide = leatherMat(color), brass = new THREE.MeshStandardMaterial({ color: '#b8964f', roughness: 0.32, metalness: 1 });
    const y0 = 0.012, yc = y0 + h / 2, top = y0 + h;
    B.add(rb(w, h, d, 0.012, 3), hide, [0, yc, 0]);
    B.add(rectLoop(w - 0.004, d - 0.004, 0.01, 0, 0.004), trim, [0, yc + h * 0.3, 0], [Math.PI / 2, 0, 0]); // lid seam
    for (const s of [-1, 1]) B.add(rb(w + 0.002, 0.012, 0.006, 0.003), trim, [0, yc + h * 0.3, s * (d / 2 + 0.001)]);
    for (const x of [-w / 2 + 0.06, w / 2 - 0.06]) for (const z of [-d / 2 + 0.02, d / 2 - 0.02]) B.add(cyl(0.007, 0.012, 10), brass, [x, y0 / 2, z]); // feet
    // two combination locks with their thumb-wheels, and the latch tabs
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - 0.085), z = d / 2 + 0.004;
      B.add(rb(0.07, 0.034, 0.008, 0.003), brass, [x, yc + h * 0.3, z]);
      for (let i = 0; i < 3; i++) B.add(cyl(0.0065, 0.005, 12), trim, [x - 0.016 + i * 0.012, yc + h * 0.3 - 0.003, z + 0.005], [0, 0, Math.PI / 2]);
      B.add(rb(0.02, 0.012, 0.006, 0.002), brass, [x + s * 0.024, yc + h * 0.3 + 0.008, z + 0.004]);
    }
    // carry handle on the top edge, on two brass loops
    for (const x of [-0.065, 0.065]) B.add(rb(0.02, 0.016, 0.022, 0.004), brass, [x, top + 0.004, 0]);
    B.add(arch(V(-0.06, top + 0.01, 0), V(0.06, top + 0.01, 0), V(0, 1, 0), 0.026, 0.009), hide);
    return { parts: B.finish(), front: d / 2 + 0.002, top, handle: [0.06, top + 0.03, 0] };
  }

  const builders = { spinner: buildSpinner, soft: buildSoft, duffel: buildDuffel, briefcase: buildBriefcase };
  const cache = new Map();
  function variant(type, o) {
    const key = `${type}|${o.w}|${o.h}|${o.d}|${o.color}|${!!o.up}`;
    if (!cache.has(key)) cache.set(key, builders[type](o));
    return cache.get(key);
  }
  // A fresh bag sharing the variant's geometry. Upright, base on y = 0, front facing +z.
  function make(type, { name = 'Luggage', w, h, d, color = '#2b3a5e', up = false, shadows = true } = {}) {
    const defaults = { spinner: [0.37, 0.47, 0.23], soft: [0.38, 0.48, 0.24], duffel: [0.56, 0.3, 0.3], briefcase: [0.45, 0.33, 0.11] }[type];
    const o = { w: w ?? defaults[0], h: h ?? defaults[1], d: d ?? defaults[2], color, up };
    const v = variant(type, o), g = new THREE.Group(); g.name = name;
    for (const [mat, geom] of v.parts) {
      const m = new THREE.Mesh(geom, mat); m.name = `${name} ${type}`; m.castShadow = shadows; m.receiveShadow = true; m.userData.luggage = true; g.add(m);
    }
    g.userData.luggage = { type, front: v.front, top: v.top, handle: v.handle, ...o };
    return g;
  }
  // Wrap a bag so it lies in a pose, centred on its footprint with its lowest point on y = 0.
  // pose: 'upright' | 'back' (lying on its back, front up, wheels toward -z) | 'side' (lying on its side)
  function posed(type, opts = {}, pose = 'upright') {
    const bag = make(type, opts), holder = new THREE.Group(); holder.name = bag.name;
    if (pose === 'back') bag.rotation.x = -Math.PI / 2;
    if (pose === 'side') bag.rotation.z = Math.PI / 2;
    holder.add(bag); bag.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(bag), c = bb.getCenter(new THREE.Vector3());
    bag.position.set(-c.x, -bb.min.y, -c.z);
    holder.userData.size = bb.getSize(new THREE.Vector3());
    holder.userData.luggage = bag.userData.luggage;
    return holder;
  }

  // Leather luggage tag hanging off the top handle on a strap, label facing the front
  function tag(bag, labelTexture, name = 'Luggage tag') {
    const L = bag.userData.luggage, [hx, hy, hz] = L.handle, front = L.front;
    const g = new THREE.Group(); g.name = name; g.position.set(hx - 0.01, hy - 0.01, hz); bag.add(g);
    const strap = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 0, 0), V(0.006, -0.02, (front - hz) * 0.6), V(0.01, -0.06, front - hz + 0.012)]), 12, 0.0035, 6), leather);
    g.add(strap);
    const body = new THREE.Mesh(rb(0.15, 0.082, 0.006, 0.012), leather); body.position.set(0.04, -0.105, front - hz + 0.016); body.rotation.z = -0.08; g.add(body);
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.062), new THREE.MeshStandardMaterial({ map: labelTexture, roughness: 0.75 }));
    label.name = name; label.position.set(0, 0, 0.0035); body.add(label);
    for (const m of [strap, body, label]) { m.castShadow = true; m.receiveShadow = true; }
    return g;
  }

  // Static batching: merge every bag mesh under `root` into one mesh per material (a cart of eight bags becomes
  // about seven draw calls). Use for scenery bags that never move on their own.
  function bake(root) {
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), byMat = new Map(), found = [];
    root.traverse(o => { if (o.isMesh && o.userData.luggage) found.push(o); });
    if (found.length < 2) return root;
    let cast = false;
    for (const m of found) {
      const g = m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      if (!byMat.has(m.material)) byMat.set(m.material, []);
      byMat.get(m.material).push(g); cast ||= m.castShadow; m.parent.remove(m);
    }
    for (const [mat, list] of byMat) {
      const m = new THREE.Mesh(mergeGeometries(list, false), mat); m.name = 'Luggage';
      m.castShadow = cast; m.receiveShadow = true; m.userData.luggage = true; root.add(m);
    }
    return root;
  }

  return { make, posed, tag, bake, materials: { trim, rubber, alu, hub, leather } };
}

// Realistic colourways for scattered luggage (polycarbonate and nylon)
export const LUGGAGE_COLOURS = ['#1e2a44', '#2b3a5e', '#8e1f24', '#3c4146', '#b9bcbf', '#55606b', '#1f4d3a', '#c7a46a', '#16181b', '#7c2f45', '#9fb4c7'];
