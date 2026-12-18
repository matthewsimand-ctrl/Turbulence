// Ground-support equipment (GSE) modelling kit.
// Every apron vehicle is built from these parts in metres, modelled on real equipment: side profiles are
// extruded with bevelled edges, tyres are lathed with sidewalls and tread, glass is tinted and reflective,
// and paint has an orange-peel normal map with grime that builds up toward the ground. At the end, `finish()`
// merges all parts that share a material, so a whole vehicle costs only a handful of draw calls.
//
// Vehicle convention: +x is the front, y is up, the vehicle's two sides face +z and -z, ground is y = 0.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SURFACES } from '../surfaces.js';

// ---------------------------------------------------------------------------------------------------
// Materials (cached: every vehicle shares them)
// ---------------------------------------------------------------------------------------------------
const cache = new Map();
const once = (key, make) => cache.get(key) || cache.set(key, make()).get(key);

// Glossy fleet paint with clear coat. Grime comes from vertex colours, so the paint takes `vertexColors`.
export function paint(color, { rough = 0.38, clearcoat = 0.7, metal = 0.1 } = {}) {
  return once('paint' + color + rough, () => {
    const s = SURFACES.composite(color);
    const m = new THREE.MeshPhysicalMaterial({
      color: '#ffffff', map: s.map, roughness: rough / 0.57, roughnessMap: s.roughnessMap, normalMap: s.normalMap,
      metalness: metal, clearcoat, clearcoatRoughness: 0.22, vertexColors: true,
    });
    m.normalScale.set(0.25, 0.25);
    return m;
  });
}
export const MAT = {
  get chassis() { return once('chassis', () => new THREE.MeshStandardMaterial({ color: '#2a2d31', roughness: 0.62, metalness: 0.55, vertexColors: true })); },
  get blackPlastic() { return once('blackPlastic', () => new THREE.MeshStandardMaterial({ color: '#16181b', roughness: 0.72, metalness: 0, vertexColors: true })); },
  get rubber() { return once('rubber', () => new THREE.MeshStandardMaterial({ color: '#121314', roughness: 0.92, metalness: 0, vertexColors: true })); },
  get tyre() { return once('tyre', () => new THREE.MeshStandardMaterial({ color: '#1a1b1d', roughness: 0.88, metalness: 0, vertexColors: true })); },
  get rim() { return once('rim', () => new THREE.MeshStandardMaterial({ color: '#b9bec3', roughness: 0.35, metalness: 0.75, vertexColors: true })); },
  get rimWhite() { return once('rimWhite', () => new THREE.MeshStandardMaterial({ color: '#e4e5e2', roughness: 0.4, metalness: 0.2, vertexColors: true })); },
  get chrome() { return once('chrome', () => new THREE.MeshStandardMaterial({ color: '#e8ecef', roughness: 0.12, metalness: 1, vertexColors: true })); },
  get steel() {
    return once('steel', () => {
      const s = SURFACES.brushed('#b5bbc0');
      return new THREE.MeshStandardMaterial({ color: '#ffffff', map: s.map, roughnessMap: s.roughnessMap, normalMap: s.normalMap, roughness: 1, metalness: 0.85, vertexColors: true });
    });
  },
  // Aluminium diamond (checker) plate for steps, walkways and platforms
  get treadPlate() {
    return once('treadPlate', () => {
      const n = canvas(128, 128, (g, w, h) => {
        g.fillStyle = 'rgb(128,128,255)'; g.fillRect(0, 0, w, h);
        for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
          const cx = x * 32 + (y % 2) * 16 + 8, cy = y * 32 + 16, a = (x + y) % 2 ? 0.8 : -0.8;
          g.save(); g.translate(cx, cy); g.rotate(a);
          const grad = g.createLinearGradient(0, -4, 0, 4); grad.addColorStop(0, 'rgb(128,200,240)'); grad.addColorStop(1, 'rgb(128,56,240)');
          g.fillStyle = grad; g.beginPath(); g.ellipse(0, 0, 11, 3.2, 0, 0, Math.PI * 2); g.fill(); g.restore();
        }
      });
      const t = texture(n, false); t.repeat.set(3, 3);
      return new THREE.MeshStandardMaterial({ color: '#aeb3b7', roughness: 0.42, metalness: 0.85, normalMap: t, vertexColors: true });
    });
  },
  get glass() { return once('glass', () => new THREE.MeshPhysicalMaterial({ color: '#0f1820', roughness: 0.04, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6 })); },
  get headlight() { return once('headlight', () => new THREE.MeshPhysicalMaterial({ color: '#f4f6f8', roughness: 0.08, metalness: 0.3, clearcoat: 1, emissive: '#fff7e6', emissiveIntensity: 0.35 })); },
  get tailLight() { return once('tail', () => new THREE.MeshPhysicalMaterial({ color: '#8c0d0d', roughness: 0.15, clearcoat: 1, emissive: '#c01010', emissiveIntensity: 0.25 })); },
  get amberLens() { return once('amber', () => new THREE.MeshPhysicalMaterial({ color: '#ff9a1a', roughness: 0.12, clearcoat: 1, emissive: '#ff8a00', emissiveIntensity: 0.9, transmission: 0 })); },
  // Retro-reflective conspicuity tape: bright, slightly metallic
  get reflectiveWhite() { return once('reflW', () => new THREE.MeshStandardMaterial({ color: '#f4f6f6', roughness: 0.3, metalness: 0.35, emissive: '#ffffff', emissiveIntensity: 0.06 })); },
  get reflectiveRed() { return once('reflR', () => new THREE.MeshStandardMaterial({ color: '#d0202a', roughness: 0.3, metalness: 0.35, emissive: '#d0202a', emissiveIntensity: 0.06 })); },
  // Black and yellow hazard chevrons (bumpers, platform edges)
  get hazard() {
    return once('hazard', () => {
      const c = canvas(256, 64, (g, w, h) => {
        g.fillStyle = '#f2c018'; g.fillRect(0, 0, w, h); g.fillStyle = '#121212';
        for (let x = -h; x < w + h; x += 64) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 32, h); g.lineTo(x + 32 + h, 0); g.lineTo(x + h, 0); g.closePath(); g.fill(); }
      });
      const t = texture(c, true);
      return new THREE.MeshStandardMaterial({ color: '#ffffff', map: t, roughness: 0.5, metalness: 0.05, vertexColors: true });
    });
  },
  get belt() { return once('belt', () => new THREE.MeshStandardMaterial({ color: '#1e2023', roughness: 0.95, metalness: 0, vertexColors: true })); },
  get canvasCurtain() {
    return once('curtain', () => {
      const s = SURFACES.fabric('#33455e');
      return new THREE.MeshStandardMaterial({ color: '#ffffff', map: s.map, normalMap: s.normalMap, roughness: 0.95, metalness: 0, vertexColors: true });
    });
  },
};

// ---------------------------------------------------------------------------------------------------
// Canvas helpers (decals, livery text)
// ---------------------------------------------------------------------------------------------------
export function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
export function texture(c, srgb = true) {
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t;
}
// A transparent decal material from a canvas drawing (lettering, placards, logos)
export function decalMaterial(w, h, draw, { rough = 0.4 } = {}) {
  const t = texture(canvas(w, h, draw)); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.02, roughness: rough, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false });
}

// ---------------------------------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------------------------------
// A closed 2D outline with rounded corners. points: [[x, y, radius?], ...] (radius defaults to r).
export function roundedShape(points, r = 0.05) {
  const s = new THREE.Shape(), n = points.length, v = THREE.Vector2;
  for (let i = 0; i < n; i++) {
    const p0 = new v(...points[(i - 1 + n) % n]), p1 = new v(points[i][0], points[i][1]), p2 = new v(...points[(i + 1) % n]);
    const rad = points[i][2] ?? r;
    const d0 = p0.clone().sub(p1), d2 = p2.clone().sub(p1);
    const k = Math.min(rad, d0.length() / 2, d2.length() / 2);
    const a = p1.clone().add(d0.normalize().multiplyScalar(k)), b = p1.clone().add(d2.normalize().multiplyScalar(k));
    if (i === 0) s.moveTo(a.x, a.y); else s.lineTo(a.x, a.y);
    if (k > 1e-4) s.quadraticCurveTo(p1.x, p1.y, b.x, b.y); else s.lineTo(b.x, b.y);
  }
  s.closePath();
  return s;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
function place(geom, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
  _e.set(...rot); _q.setFromEuler(_e); _m.compose(_p.set(...pos), _q, _s.set(...scale));
  return geom.applyMatrix4(_m);
}

// ---------------------------------------------------------------------------------------------------
// The builder
// ---------------------------------------------------------------------------------------------------
export class Vehicle {
  constructor(name) {
    this.group = new THREE.Group(); this.group.name = name;
    this.parts = new Map(); // material -> geometries
    this.extra = [];        // meshes kept separate (decals)
  }
  add(geom, mat, pos, rot, scale) { place(geom, pos, rot, scale); (this.parts.get(mat) || this.parts.set(mat, []).get(mat)).push(geom); return geom; }

  // Box with rounded edges (r = 0 gives a sharp box). size [x, y, z], pos is the centre.
  box(size, pos, mat, { r = 0.02, rot } = {}) {
    const rr = Math.min(r, Math.min(...size) / 2 - 0.001);
    const g = rr > 0.002 ? new RoundedBoxGeometry(size[0], size[1], size[2], 2, rr) : new THREE.BoxGeometry(...size);
    return this.add(g, mat, pos, rot);
  }
  // Cylinder along an axis: 'x', 'y' or 'z'
  cyl(r, len, pos, mat, { axis = 'y', seg = 20, r2 = r, rot } = {}) {
    const g = new THREE.CylinderGeometry(r, r2, len, seg);
    const base = axis === 'x' ? [0, 0, -Math.PI / 2] : axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, 0];
    place(g, [0, 0, 0], base);
    if (rot) place(g, [0, 0, 0], rot);
    return this.add(g, mat, pos);
  }
  sphere(r, pos, mat, { seg = 16, scale } = {}) { return this.add(new THREE.SphereGeometry(r, seg, Math.max(6, seg / 2)), mat, pos, [0, 0, 0], scale); }
  // Side profile in the XY plane, extruded across the vehicle (along z) to `width`, centred on z = zc.
  // All edges get a rounded bevel of `bevel` metres, so nothing reads as a sharp primitive.
  profile(points, width, mat, { r = 0.06, bevel = 0.04, zc = 0, curve = 8 } = {}) {
    const shape = Array.isArray(points) ? roundedShape(points, r) : points;
    const b = Math.min(bevel, width / 2 - 0.001);
    const g = new THREE.ExtrudeGeometry(shape, { depth: width - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: curve });
    return this.add(g, mat, [0, 0, zc - width / 2 + b]);
  }
  // A plan shape (in XZ, as seen from above) extruded upward from y0 to y1
  plan(points, y0, y1, mat, { r = 0.06, bevel = 0.03 } = {}) {
    const shape = roundedShape(points.map(([x, z, rr]) => [x, -z, rr]), r);
    const h = y1 - y0, b = Math.min(bevel, h / 2 - 0.001);
    const g = new THREE.ExtrudeGeometry(shape, { depth: h - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 8 });
    return this.add(g, mat, [0, y0 + b, 0], [-Math.PI / 2, 0, 0]);
  }
  // A tube along a polyline (handrails, hoses, hydraulic lines). Corners are bent with radius `bend`.
  rail(points, radius, mat, { bend = 0.08, seg = 8 } = {}) {
    const path = new THREE.CurvePath(), P = points.map(p => new THREE.Vector3(...p));
    let prev = P[0];
    for (let i = 1; i < P.length; i++) {
      const cur = P[i];
      if (i < P.length - 1) {
        const next = P[i + 1], a = cur.clone().sub(prev), b = next.clone().sub(cur);
        const k = Math.min(bend, a.length() / 2, b.length() / 2);
        const p1 = cur.clone().sub(a.normalize().multiplyScalar(k)), p2 = cur.clone().add(b.normalize().multiplyScalar(k));
        path.add(new THREE.LineCurve3(prev, p1)); path.add(new THREE.QuadraticBezierCurve3(p1, cur, p2)); prev = p2;
      } else path.add(new THREE.LineCurve3(prev, cur));
    }
    const g = new THREE.TubeGeometry(path, Math.max(8, P.length * 8), radius, seg, false);
    return this.add(g, mat);
  }
  // A straight strut between two points
  strut(a, b, radius, mat, seg = 10) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = d.length();
    const g = new THREE.CylinderGeometry(radius, radius, len, seg);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    return this.add(g, mat, A.clone().add(B).multiplyScalar(0.5).toArray());
  }
  // Hydraulic ram: chrome rod sliding out of a painted barrel
  ram(a, b, mat, r = 0.06) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), mid = A.clone().lerp(B, 0.55);
    this.strut(A.toArray(), mid.toArray(), r, mat); this.strut(mid.toArray(), B.toArray(), r * 0.55, MAT.chrome);
    this.sphere(r * 1.15, a, MAT.chassis, { seg: 10 }); this.sphere(r * 1.15, b, MAT.chassis, { seg: 10 });
  }

  // A road wheel at (x, z) with its outer face toward sign(z). Lathed tyre with rounded shoulders and tread
  // grooves, a pressed steel rim with a hub and lug nuts. `dual` adds a second tyre inboard (truck rear axle).
  wheel(x, z, { r = 0.5, w = 0.3, rim = MAT.rim, dual = false, lugs = 8, hubR = 0.55 } = {}) {
    const side = Math.sign(z) || 1;
    const tyre = (zc) => {
      const pts = [], rIn = r * hubR, sh = w * 0.18;
      pts.push(new THREE.Vector2(rIn, -w / 2 + 0.01));
      pts.push(new THREE.Vector2(r * 0.78, -w / 2));
      for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI / 2; pts.push(new THREE.Vector2(r - sh + Math.sin(a) * sh, -w / 2 + sh - Math.cos(a) * sh)); }
      const grooves = 4;
      for (let i = 1; i <= grooves; i++) {
        const y = -w / 2 + sh + (w - 2 * sh) * i / (grooves + 1);
        pts.push(new THREE.Vector2(r, y - 0.012), new THREE.Vector2(r - 0.012, y - 0.008), new THREE.Vector2(r - 0.012, y + 0.008), new THREE.Vector2(r, y + 0.012));
      }
      for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI / 2; pts.push(new THREE.Vector2(r - sh + Math.cos(a) * sh, w / 2 - sh + Math.sin(a) * sh)); }
      pts.push(new THREE.Vector2(r * 0.78, w / 2), new THREE.Vector2(rIn, w / 2 - 0.01));
      const g = new THREE.LatheGeometry(pts, 20);
      this.add(g, MAT.tyre, [x, r, zc], [Math.PI / 2, 0, 0]);
    };
    tyre(z);
    if (dual) tyre(z - side * (w + 0.02));
    // Rim: dished disc with a raised hub, set back from the sidewall
    const face = z + side * (w / 2 - 0.03);
    const rimPts = [[r * hubR * 0.98, -0.02], [r * hubR * 0.98, 0.0], [r * hubR * 0.9, 0.015], [r * 0.3, 0.02], [r * 0.24, 0.05], [0.001, 0.055]].map(([a, b]) => new THREE.Vector2(a, b));
    const rimG = new THREE.LatheGeometry(rimPts, 18);
    this.add(rimG, rim, [x, r, face], [side * Math.PI / 2, 0, 0]);
    for (let i = 0; i < lugs; i++) {
      const a = i / lugs * Math.PI * 2, rr = r * 0.19;
      this.cyl(0.018, 0.03, [x + Math.cos(a) * rr, r + Math.sin(a) * rr, face + side * 0.045], MAT.chrome, { axis: 'z', seg: 6 });
    }
    // Ventilation holes read as dark spots on the rim
    for (let i = 0; i < 6; i++) {
      const a = (i + 0.5) / 6 * Math.PI * 2, rr = r * 0.38;
      this.cyl(0.04 * r / 0.5, 0.01, [x + Math.cos(a) * rr, r + Math.sin(a) * rr, face + side * 0.018], MAT.blackPlastic, { axis: 'z', seg: 10 });
    }
  }
  // Wheel arch / mudguard over a wheel on both sides: a half-ring of black plastic
  arches(x, r, halfWidth, { depth = 0.34, mat = MAT.blackPlastic, gap = 0.08 } = {}) {
    for (const s of [-1, 1]) {
      const R = r + gap, shape = new THREE.Shape();
      shape.absarc(0, 0, R + 0.07, 0, Math.PI, false); shape.lineTo(-R, 0); shape.absarc(0, 0, R, Math.PI, 0, true); shape.closePath();
      const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 1, curveSegments: 16 });
      this.add(g, mat, [x, r, s * halfWidth - (s > 0 ? depth : 0)]);
    }
  }
  // Flat decal plane (lettering, placards). Faces +z when side > 0, -z when side < 0.
  decal(material, size, pos, side = 1, rot = [0, 0, 0]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(...size), material);
    m.position.set(...pos); m.rotation.set(rot[0], rot[1] + (side < 0 ? Math.PI : 0), rot[2]); m.renderOrder = 2;
    m.name = 'Vehicle lettering'; this.extra.push(m); return m;
  }
  // Both sides at once, mirrored: z is the outer face distance from the centreline
  decals(material, size, x, y, z, rot) { this.decal(material, size, [x, y, z + 0.004], 1, rot); this.decal(material, size, [x, y, -z - 0.004], -1, rot); }

  // Merge parts by material, add grime, and return the finished group
  finish() {
    for (const [mat, geoms] of this.parts) {
      const list = geoms.map(g => {
        let n = g.index ? g.toNonIndexed() : g;
        for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
        if (!n.attributes.normal) n.computeVertexNormals();
        return n;
      });
      const merged = mergeGeometries(list, false);
      if (!merged) continue;
      worldUV(merged, mat.map && mat.map.repeat ? 1 : 1);
      if (mat.vertexColors) grime(merged);
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = this.group.name + ' part';
      this.group.add(mesh);
    }
    for (const m of this.extra) this.group.add(m);
    return this.group;
  }
}

// Box-projected UVs in metres so tiled detail maps keep a constant real-world scale on every part
function worldUV(g, metersPerTile = 1) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v; if (ax >= ay && ax >= az) { u = p.getZ(i); v = p.getY(i); } else if (ay >= az) { u = p.getX(i); v = p.getZ(i); } else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u / metersPerTile; uv[i * 2 + 1] = v / metersPerTile;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
// Road grime and weathering: darker and browner toward the ground, with faint streaks and blotches
function grime(g) {
  const p = g.attributes.position, c = new Float32Array(p.count * 3);
  const hash = (x, y, z) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return s - Math.floor(s); };
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const low = 1 - THREE.MathUtils.smoothstep(y, 0.15, 1.3);
    const streak = 0.5 + 0.5 * Math.sin(x * 9.1 + Math.sin(x * 2.3) * 3) * Math.sin(z * 0.7 + 1.3);
    const blot = hash(Math.floor(x * 3), Math.floor(y * 3), Math.floor(z * 3));
    const k = 1 - low * 0.38 - streak * 0.035 - blot * 0.04;
    c[i * 3] = k * (1 - low * 0.02); c[i * 3 + 1] = k * (1 - low * 0.05); c[i * 3 + 2] = k * (1 - low * 0.1);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
}

// ---------------------------------------------------------------------------------------------------
// Shared components
// ---------------------------------------------------------------------------------------------------
// Forward-control ("cab-over") truck cab, as used on airport refuellers, catering hi-lifts and stair trucks.
// Rear of the cab at x = x0; returns { front, top, width } for placing whatever sits behind it.
export function truckCab(v, x0, color, { len = 1.9, h = 2.55, width = 2.4, floor = 0.95, crew = false } = {}) {
  const L = crew ? len + 0.8 : len, fx = x0 + L, W = width, body = paint(color);
  // Side profile: vertical rear, rounded roof, gently raked windscreen, rounded nose above the bumper
  v.profile([[x0, floor, 0.02], [fx - 0.02, floor, 0.06], [fx + 0.02, floor + 0.62, 0.12], [fx - 0.16, h - 0.05, 0.14], [fx - 0.5, h, 0.3], [x0, h, 0.12]], W, body, { bevel: 0.07 });
  // Windscreen: a large pane laid on the raked front face (outer surface = profile + bevel), in a rubber gasket
  const bv = 0.07, f0 = [fx + 0.02, floor + 0.62], f1 = [fx - 0.16, h - 0.05], fd = Math.hypot(f1[0] - f0[0], f1[1] - f0[1]);
  const fn = [(f1[1] - f0[1]) / fd, -(f1[0] - f0[0]) / fd], wa = Math.atan2(f1[1] - f0[1], f1[0] - f0[0]);
  const onFace = (t, out) => [f0[0] + (f1[0] - f0[0]) * t + fn[0] * (bv + out), f0[1] + (f1[1] - f0[1]) * t + fn[1] * (bv + out)];
  const t0 = 0.36 / fd, t1 = 1 - 0.1 / fd, wl = (t1 - t0) * fd, wc = onFace((t0 + t1) / 2, 0);
  v.box([wl + 0.08, 0.03, W - 0.12], [wc[0], wc[1], 0], MAT.rubber, { r: 0.012, rot: [0, 0, wa] });
  const wg = onFace((t0 + t1) / 2, 0.012);
  v.box([wl, 0.03, W - 0.2], [wg[0], wg[1], 0], MAT.glass, { r: 0.012, rot: [0, 0, wa] });
  // Wipers parked at the bottom of the screen
  const wp = onFace(t0 + 0.03 / fd, 0.035);
  for (const z of [-0.5, 0.4]) v.box([0.02, 0.02, 0.7], [wp[0], wp[1], z], MAT.blackPlastic, { r: 0.005, rot: [0, 0, 0] });
  // Door with a drop glass, seam lines, handle, and a two-step ladder below it, on both sides
  const dx0 = x0 + 0.25, dx1 = fx - 0.38;
  for (const s of [-1, 1]) {
    const zf = s * (W / 2 + 0.003);
    v.box([dx1 - dx0 - 0.12, 0.62, 0.012], [(dx0 + dx1) / 2 - 0.02, h - 0.62, zf + s * 0.002], MAT.rubber, { r: 0.004 });
    v.box([dx1 - dx0 - 0.2, 0.54, 0.014], [(dx0 + dx1) / 2 - 0.02, h - 0.62, zf + s * 0.005], MAT.glass, { r: 0.004 });
    // quarter window between the door and the windscreen
    v.box([0.2, 0.42, 0.014], [fx - 0.25, h - 0.66, zf + s * 0.004], MAT.glass, { r: 0.004 });
    // door shut lines
    for (const x of [dx0, dx1]) v.box([0.012, h - floor - 0.25, 0.006], [x, (h + floor) / 2 + 0.02, zf], MAT.blackPlastic, { r: 0 });
    v.box([dx1 - dx0, 0.012, 0.006], [(dx0 + dx1) / 2, floor + 0.2, zf], MAT.blackPlastic, { r: 0 });
    v.box([0.16, 0.035, 0.03], [dx1 - 0.18, h - 1.08, zf + s * 0.015], MAT.blackPlastic, { r: 0.01 });
    // steps
    for (const [y, d] of [[0.42, 0.22], [0.72, 0.2]]) v.box([0.56, 0.04, d], [(dx0 + dx1) / 2, y, s * (W / 2 - d / 2 - 0.08)], MAT.treadPlate, { r: 0.008 });
    v.box([0.6, 0.5, 0.03], [(dx0 + dx1) / 2, 0.62, s * (W / 2 - 0.2)], MAT.chassis, { r: 0.005 });
    // Mirror on a tubular arm, angled back
    v.rail([[fx - 0.1, h - 0.45, s * (W / 2)], [fx + 0.05, h - 0.4, s * (W / 2 + 0.22)], [fx + 0.05, h - 0.55, s * (W / 2 + 0.3)]], 0.015, MAT.blackPlastic);
    v.box([0.06, 0.38, 0.2], [fx + 0.06, h - 0.72, s * (W / 2 + 0.32)], MAT.blackPlastic, { r: 0.03, rot: [0, s * 0.25, 0] });
    v.box([0.012, 0.32, 0.16], [fx + 0.095, h - 0.72, s * (W / 2 + 0.32)], MAT.chrome, { r: 0.005, rot: [0, s * 0.25, 0] });
    // Amber side marker and grab handle
    v.box([0.08, 0.04, 0.02], [fx - 0.1, floor + 0.3, zf + s * 0.008], MAT.amberLens, { r: 0.01 });
    v.rail([[fx - 0.3, floor + 0.55, zf + s * 0.01], [fx - 0.3, floor + 0.62, zf + s * 0.05], [fx - 0.3, h - 0.95, zf + s * 0.05], [fx - 0.3, h - 0.9, zf + s * 0.01]], 0.014, MAT.chrome, { bend: 0.04 });
  }
  // Front: black grille with slats, headlights, indicators, a heavy bumper with a number plate
  const nose = fx + 0.09 + 0.02;
  v.box([0.06, 0.4, W * 0.62], [nose - 0.03, floor + 0.36, 0], MAT.blackPlastic, { r: 0.02 });
  for (let i = 0; i < 4; i++) v.box([0.02, 0.025, W * 0.58], [nose + 0.008, floor + 0.25 + i * 0.085, 0], MAT.chrome, { r: 0.006 });
  for (const s of [-1, 1]) {
    v.box([0.04, 0.17, 0.34], [nose - 0.005, floor + 0.36, s * (W / 2 - 0.3)], MAT.blackPlastic, { r: 0.03 });
    v.box([0.03, 0.13, 0.2], [nose + 0.012, floor + 0.36, s * (W / 2 - 0.34)], MAT.headlight, { r: 0.03 });
    v.box([0.03, 0.1, 0.07], [nose + 0.012, floor + 0.36, s * (W / 2 - 0.16)], MAT.amberLens, { r: 0.02 });
  }
  v.box([0.28, 0.32, W + 0.04], [fx + 0.16, 0.8, 0], MAT.blackPlastic, { r: 0.05 });
  v.box([0.03, 0.12, 0.52], [fx + 0.305, 0.8, 0], MAT.reflectiveWhite, { r: 0.006 });
  // Roof: amber rotating beacon on a base, sun visor and marker lights
  v.cyl(0.11, 0.05, [x0 + L * 0.45, h + 0.03, 0], MAT.blackPlastic, { seg: 18 });
  v.cyl(0.085, 0.16, [x0 + L * 0.45, h + 0.13, 0], MAT.amberLens, { seg: 18, r2: 0.095 });
  v.box([0.3, 0.035, W - 0.2], [fx - 0.2, h - 0.02, 0], MAT.blackPlastic, { r: 0.015, rot: [0, 0, -0.12] });
  for (const z of [-0.6, -0.2, 0.2, 0.6]) v.box([0.05, 0.035, 0.08], [fx - 0.33, h + 0.015, z], MAT.amberLens, { r: 0.012 });
  return { front: fx, top: h, width: W };
}

// Ladder frame chassis with fuel tank, battery box and cross members, from x0 to x1
export function chassis(v, x0, x1, { y = 0.78, width = 1.0, h = 0.24 } = {}) {
  for (const s of [-1, 1]) v.box([x1 - x0, h, 0.09], [(x0 + x1) / 2, y, s * width / 2], MAT.chassis, { r: 0.012 });
  for (let x = x0 + 0.3; x < x1; x += 1.1) v.box([0.08, h * 0.7, width], [x, y, 0], MAT.chassis, { r: 0.01 });
}

// Roof-mounted amber beacon on its own (tugs, belt loaders)
export function beacon(v, pos, r = 0.08) {
  v.cyl(r * 1.3, 0.04, [pos[0], pos[1] + 0.02, pos[2]], MAT.blackPlastic, { seg: 16 });
  v.cyl(r, r * 1.8, [pos[0], pos[1] + 0.04 + r * 0.9, pos[2]], MAT.amberLens, { seg: 16, r2: r * 1.1 });
}

// Side lettering in a fleet font
export function lettering(text, { color = '#13294f', w = 1024, h = 192, size = 120, weight = 800, italic = false, font = '"Segoe UI", Arial, sans-serif', align = 'center', bg = null } = {}) {
  return decalMaterial(w, h, (g) => {
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
    g.fillStyle = color; g.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${font}`; g.textBaseline = 'middle';
    g.textAlign = align; g.fillText(text, align === 'left' ? 16 : align === 'right' ? w - 16 : w / 2, h / 2 + 4);
  });
}
