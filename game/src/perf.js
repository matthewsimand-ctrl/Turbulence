// Performance helpers: static batching (thousands of fixed pieces become a few hundred draw calls), and a
// quality manager that picks a preset for the machine and drops to a cheaper one if the frame rate sags.
import * as THREE from 'three';

const plainRaycast = THREE.Mesh.prototype.raycast;
const plainCompile = THREE.Material.prototype.onBeforeCompile;

// ---------------------------------------------------------------------------------------------------
// Static batching
//
// The scene is written the readable way: every part is its own mesh and most have their own material. Before play
// starts, the fixed parts are folded together. Materials that differ only in colour, roughness, metalness or glow
// share ONE material: those values move into the vertices. The result is cut into cells of a few metres, so
// whatever is behind you is skipped.
//
// An object is left alone if it (or a parent) has userData.noBatch, is interactive (userData.kind), carries any
// other userData, or is hidden. Keep a reference to something you mean to move, hide or recolour later? Mark it
// userData.noBatch = true, or it will be baked in. A material that changes for everything using it (the seat belt
// signs) can stay batched: mark the material userData.live = true. audit() lists anything that was baked and has since changed.
// ---------------------------------------------------------------------------------------------------
function batchable(o) {
  return o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !o.morphTargetInfluences && !Array.isArray(o.material)
    && o.visible && Object.keys(o.userData).length === 0 && o.geometry?.attributes?.position && o.geometry.attributes.normal
    && o.children.length === 0 && o.renderOrder === 0 && o.layers.mask === 1;
}
const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'lightMap'];
// The part of a material that vertices cannot carry. Two materials with the same key can share a draw call.
function shaderKey(m) {
  const plain = !m.userData.live && m.onBeforeCompile === plainCompile && !m.transparent && !m.alphaTest && !m.envMap;
  if (!plain || !(m.type === 'MeshStandardMaterial' || m.type === 'MeshPhysicalMaterial' || m.type === 'MeshBasicMaterial')) return null;
  const k = [m.type, m.side, m.toneMapped, m.fog, m.flatShading, m.wireframe, m.depthWrite, m.depthTest, m.polygonOffset ? `${m.polygonOffsetFactor}/${m.polygonOffsetUnits}` : ''];
  for (const n of MAPS) k.push(m[n] ? m[n].uuid : '');
  if (m.normalMap) k.push(m.normalScale.x.toFixed(3), m.normalScale.y.toFixed(3));
  if (m.emissiveMap) k.push(m.emissive.getHexString(), m.emissiveIntensity);
  if (m.type === 'MeshPhysicalMaterial') k.push(m.clearcoat, m.clearcoatRoughness, m.sheen, m.sheenRoughness, m.sheenColor.getHexString(), m.transmission, m.iridescence, m.ior, m.specularIntensity);
  return k.join('|');
}
// One material for a whole key: white and neutral, with the real values read from the vertices
const sharedMats = new Map();
function sharedMaterial(key, src) {
  if (sharedMats.has(key)) return sharedMats.get(key);
  const m = src.clone(); m.userData = {};
  m.name = `Shared ${src.type}`; m.vertexColors = true; m.color.set('#ffffff');
  if (m.type !== 'MeshBasicMaterial') {
    m.roughness = 1; m.metalness = 1; if (!m.emissiveMap) m.emissive.set('#000000');
    const ownGlow = !m.emissiveMap;
    m.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 surf; varying vec4 vSurf;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vSurf;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= vColor.a;')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= vSurf.a;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${ownGlow ? 'totalEmissiveRadiance = vSurf.rgb;' : ''}`);
    };
    m.customProgramCacheKey = () => 'shared' + (ownGlow ? 1 : 0);
  }
  sharedMats.set(key, m);
  return m;
}

// Aiming at a merged mesh: test the box round each small run of triangles first, and only look inside the few the ray meets
const _inv = new THREE.Matrix4(), _ray = new THREE.Ray(), _ends = new THREE.Box3();
function chunkBoxes(geo, size = 96) {
  const I = geo.index, P = geo.attributes.position, total = I ? I.count : P.count, n = Math.ceil(total / size), out = new Float32Array(n * 6);
  for (let c = 0; c < n; c++) {
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let k = c * size, e = Math.min(total, k + size); k < e; k++) { const v = I ? I.getX(k) : k; for (let a = 0; a < 3; a++) { const x = P.array[v * 3 + a]; if (x < b[a]) b[a] = x; if (x > b[a + 3]) b[a + 3] = x; } }
    out.set(b, c * 6);
  }
  return { size, out };
}
function chunkRaycast(raycaster, hits) {
  const g = this.geometry, { size, out } = g.userData.chunks ||= chunkBoxes(g);
  _ray.copy(raycaster.ray).applyMatrix4(_inv.copy(this.matrixWorld).invert());
  // the box round the part of the ray that counts, then the usual slab test
  const o = _ray.origin, d = _ray.direction, far = Math.min(raycaster.far, 1e4);
  _ends.makeEmpty().expandByPoint(o).expandByPoint(_v.copy(d).multiplyScalar(far).add(o)); const { min, max } = _ends, keep = { ...g.drawRange };
  for (let i = 0, c = 0; i < out.length; i += 6, c++) {
    if (out[i] > max.x || out[i + 3] < min.x || out[i + 1] > max.y || out[i + 4] < min.y || out[i + 2] > max.z || out[i + 5] < min.z) continue;
    let t0 = 0, t1 = far;
    const slab = (lo, hi, oo, dd) => { if (Math.abs(dd) < 1e-9) return; const a = (lo - 1e-4 - oo) / dd, b = (hi + 1e-4 - oo) / dd; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); };
    slab(out[i], out[i + 3], o.x, d.x); slab(out[i + 1], out[i + 4], o.y, d.y); slab(out[i + 2], out[i + 5], o.z, d.z);
    if (t0 > t1) continue;
    g.setDrawRange(c * size, size); plainRaycast.call(this, raycaster, hits);
  }
  g.setDrawRange(keep.start, keep.count);
}

// The same shortcut for any other big fixed mesh (the window frames run the length of the aircraft)
export function fastAim(root, min = 1500) {
  root.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && !o.morphTargetInfluences && o.raycast === plainRaycast && !Array.isArray(o.material) && o.geometry.attributes.position?.count > min && o.geometry.attributes.position.isBufferAttribute) o.raycast = chunkRaycast; });
}

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3(), _box = new THREE.Box3(), _c = new THREE.Vector3(), _s = new THREE.Vector3();
// Fold a list of meshes into one indexed geometry in the space of `inv`. Compact attributes: about half the memory.
function fold(list, inv, shared, material) {
  let nv = 0, ni = 0;
  for (const o of list) { const g = o.geometry, n = g.attributes.position.count; nv += n; ni += g.index ? g.index.count : n; }
  const pos = new Float32Array(nv * 3), nor = new Int16Array(nv * 4), uv = new Float32Array(nv * 2), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const col = shared || material.vertexColors ? new Uint16Array(nv * 4) : null, lit = shared && material.type !== 'MeshBasicMaterial';
  const surf = lit ? new Uint16Array(nv * 4) : null, half = THREE.DataUtils.toHalfFloat, u16 = x => Math.round(Math.min(1, Math.max(0, x)) * 65535);
  const m4 = new THREE.Matrix4(); let v = 0, i = 0;
  for (const o of list) {
    const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, C = o.material.vertexColors ? g.attributes.color : null, m = o.material;
    m4.multiplyMatrices(inv, o.matrixWorld); _nm.getNormalMatrix(m4);
    const flip = m4.determinant() < 0, glow = m.emissive ? m.emissiveIntensity : 0;
    const sf = lit ? [half(m.emissive.r * glow), half(m.emissive.g * glow), half(m.emissive.b * glow), half(m.metalness)] : null, rough = u16(m.roughness ?? 1);
    for (let k = 0; k < P.count; k++) {
      const d = v + k;
      _v.fromBufferAttribute(P, k).applyMatrix4(m4); pos[d * 3] = _v.x; pos[d * 3 + 1] = _v.y; pos[d * 3 + 2] = _v.z;
      _n.fromBufferAttribute(N, k).applyMatrix3(_nm).normalize(); nor[d * 4] = _n.x * 32767; nor[d * 4 + 1] = _n.y * 32767; nor[d * 4 + 2] = _n.z * 32767;
      if (U) { uv[d * 2] = U.getX(k); uv[d * 2 + 1] = U.getY(k); }
      if (col) {
        const r = shared ? m.color.r : 1, gg = shared ? m.color.g : 1, b = shared ? m.color.b : 1;
        col[d * 4] = u16(r * (C ? C.getX(k) : 1)); col[d * 4 + 1] = u16(gg * (C ? C.getY(k) : 1)); col[d * 4 + 2] = u16(b * (C ? C.getZ(k) : 1)); col[d * 4 + 3] = lit ? rough : 65535;
      }
      if (surf) surf.set(sf, d * 4);
    }
    const I = g.index, n = I ? I.count : P.count;
    for (let k = 0; k < n; k += 3) {
      const a = I ? I.getX(k) : k, b = I ? I.getX(k + 1) : k + 1, c = I ? I.getX(k + 2) : k + 2;
      idx[i++] = v + a; idx[i++] = v + (flip ? c : b); idx[i++] = v + (flip ? b : c);
    }
    v += P.count;
  }
  const out = new THREE.BufferGeometry();
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
  if (surf) out.setAttribute('surf', new THREE.Float16BufferAttribute(surf, 4));
  out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}

// Signs, placards and labels: each is a small canvas of its own, so each was a draw call of its own. Paint them all
// onto a few big sheets, point every sign at its patch, and they fold together like everything else.
const SHEET = 4096, GAP = 8;
function packSigns(root, skip) {
  const users = new Map();
  (function find(o) {
    if (skip(o) || o.userData.kind || !o.visible) return;
    if (batchable(o)) {
      const m = o.material, t = m.map, i = t?.image, U = o.geometry.attributes.uv;
      if (t?.isCanvasTexture && U && i.width <= 1024 && i.height <= 1024 && t.wrapS === THREE.ClampToEdgeWrapping && t.wrapT === THREE.ClampToEdgeWrapping && t.repeat.x === 1 && t.repeat.y === 1
        && !t.offset.x && !t.offset.y && !t.userData.live && shaderKey(m) && MAPS.every(k => k === 'map' || !m[k]) && U.array.every(v => v >= -1e-4 && v <= 1.0001)) {
        if (!users.has(t)) users.set(t, []); users.get(t).push(o);
      }
    } else if (o.isMesh) return;
    for (const c of o.children) find(c);
  })(root);
  const list = [...users.keys()].sort((a, b) => b.image.height - a.image.height); let x = 0, y = 0, row = 0, sheet = null; const sheets = [];
  const open = () => { const c = document.createElement('canvas'); c.width = c.height = SHEET; sheet = { c, g: c.getContext('2d'), t: new THREE.CanvasTexture(c), h: 0 }; sheet.t.colorSpace = THREE.SRGBColorSpace; sheet.t.anisotropy = 8; sheets.push(sheet); x = y = row = 0; };
  for (const t of list) {
    const w = t.image.width, h = t.image.height;
    if (!sheet) open(); if (x + w + GAP * 2 > SHEET) { x = 0; y += row; row = 0; } if (y + h + GAP * 2 > SHEET) open();
    const px = x + GAP, py = y + GAP; x += w + GAP * 2; row = Math.max(row, h + GAP * 2); sheet.h = y + row;
    sheet.g.drawImage(t.image, px - GAP, py - GAP, w + GAP * 2, h + GAP * 2); sheet.g.clearRect(px, py, w, h); sheet.g.drawImage(t.image, px, py); // edges bleed outward, so smaller mip levels never show a neighbour
    for (const o of users.get(t)) {
      o.material = o.material.clone(); o.material.map = sheet.t; o.geometry = o.geometry.clone();
      const U = o.geometry.attributes.uv; for (let i = 0; i < U.count; i++) U.setXY(i, (px + U.getX(i) * w) / SHEET, 1 - (py + (1 - U.getY(i)) * h) / SHEET);
    }
  }
  return sheets;
}

const noRay = () => {};
const baked = []; // { o, parent, matrix, visible, look } of everything folded away, for audit()
const look = m => m.userData.live ? 'live' : [m.uuid, m.color?.getHex(), m.emissive?.getHex(), m.emissiveIntensity, m.opacity, m.map?.uuid].join();

// Where a group sits inside `root` (or inside userData.carrier, the moving aircraft), and whether anything on the way there is hidden
function where(p, root) { const m = new THREE.Matrix4(); for (let a = p; a && a !== root && !a.userData.carrier; a = a.parent) { if (a.matrixAutoUpdate) a.updateMatrix(); m.premultiply(a.matrix); if (!a.visible && !a.userData.cleared) return 'hidden'; } return m.elements.map(x => x.toFixed(4)).join(); }

/**
 * Fold every static mesh under `root` together.
 * - skip(o): true leaves an object and everything under it alone
 * - bucketOf(top): which group a top-level child belongs to (e.g. 'aircraft' or 'world'), so parts that move
 *   together stay together
 * - cell(center, size, bucket): a key for the patch of space a part belongs to; each patch is its own mesh
 * - atlas: true packs small one-off pictures (signs, placards, labels) into shared sheets first
 * Returns { merged: [{ mesh, bucket }], removed: [originals] }.
 */
export function staticBatch(root, { skip = () => false, bucketOf = () => 'world', cell = () => '', atlas = false } = {}) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), buckets = new Map();
  if (atlas) packSigns(root, skip);
  const visit = (o, bucket) => {
    if (skip(o) || o.userData.kind || !o.visible) return;
    if (batchable(o)) {
      const sk = shaderKey(o.material), ray = o.raycast === plainRaycast;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      _box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
      const key = [bucket, cell(_box.getCenter(_c), _box.getSize(_s), bucket), sk || o.material.uuid, o.castShadow ? 1 : 0, o.receiveShadow ? 1 : 0, ray ? 1 : 0].join('~');
      if (!buckets.has(key)) buckets.set(key, { bucket, sk, ray, cast: o.castShadow, receive: o.receiveShadow, list: [] });
      buckets.get(key).list.push(o);
      return;
    }
    if (o.isMesh) return; // a mesh carrying other parts is usually a moving part (a door with its push bar): leave the lot
    for (const c of [...o.children]) visit(c, bucket);
  };
  for (const top of [...root.children]) visit(top, bucketOf(top));
  const merged = [], removed = [];
  for (const b of buckets.values()) {
    if (b.list.length < 2) continue;
    const src = b.list[0].material, one = b.list.every(o => o.material === src); // all the same material: keep it as it is
    const mat = one || !b.sk ? src : sharedMaterial(b.sk, src);
    const mesh = new THREE.Mesh(fold(b.list, inv, mat !== src, mat), mat);
    mesh.name = `Batched ×${b.list.length}`; mesh.castShadow = b.cast; mesh.receiveShadow = b.receive;
    mesh.raycast = b.ray ? chunkRaycast : noRay; if (b.ray) mesh.geometry.userData.chunks = chunkBoxes(mesh.geometry);
    mesh.matrixAutoUpdate = false; mesh.userData.noSettle = true; root.add(mesh); mesh.updateMatrix();
    for (const o of b.list) {
      if (o.matrixAutoUpdate) o.updateMatrix();
      baked.push({ o, root, parent: o.parent, at: where(o.parent, root), matrix: o.matrix.clone(), look: look(o.material) }); o.removeFromParent(); removed.push(o);
    }
    merged.push({ mesh, bucket: b.bucket });
  }
  return { merged, removed };
}
// Fold the parts inside a group that moves or hides as one piece (a truck, a door): it stays movable, with fewer draws
export function compactGroup(group, skip = o => o.userData.noBatch) {
  return staticBatch(group, { skip: o => o !== group && skip(o) });
}
// Baked parts that have since been moved, hidden or recolored: each one is a missing userData.noBatch
export function auditBatches() {
  const bad = new Set();
  for (const b of baked) {
    if (b.o.matrixAutoUpdate) b.o.updateMatrix();
    const why = !b.o.visible ? 'hidden' : !b.o.matrix.equals(b.matrix) ? 'moved' : look(b.o.material) !== b.look ? 'recolored' : b.o.parent ? 'reparented' : where(b.parent, b.root) !== b.at ? 'parent moved or hidden' : null;
    if (why) bad.add(`${b.parent?.name || '(group)'} > ${b.o.name || b.o.type}: ${why}`);
  }
  return [...bad];
}

// Quality presets. Each says how sharp the image is, whether ambient occlusion and soft shadows run, and how
// often the shadow map is redrawn (the sun and the cabin barely move, so every few frames is plenty).
export const PRESETS = {
  ultra: { pixelRatio: 2, post: true, ao: true, bloom: true, msaa: 4, shadowSize: 4096, shadowEvery: 6 },
  high: { pixelRatio: 1.5, post: true, ao: true, bloom: false, msaa: 4, shadowSize: 2048, shadowEvery: 12 },
  medium: { pixelRatio: 1.25, post: true, ao: true, bloom: false, msaa: 2, shadowSize: 1024, shadowEvery: 16 },
  low: { pixelRatio: 1, post: false, ao: false, bloom: false, msaa: 0, shadowSize: 1024, shadowEvery: 24 },
};
const ORDER = ['ultra', 'high', 'medium', 'low'];

export function createQuality({ renderer, view, sun, isSoftwareGl = false, onChange }) {
  const saved = localStorage.getItem('turbulence.quality');
  const q = { name: saved && PRESETS[saved] ? saved : (isSoftwareGl ? 'low' : 'high'), auto: !saved && !isSoftwareGl, frame: 0, samples: [] };
  function apply(name) {
    q.name = name; const p = PRESETS[name];
    const pr = isSoftwareGl ? 1 : Math.min(devicePixelRatio, p.pixelRatio);
    renderer.setPixelRatio(pr);
    renderer.setSize(innerWidth, innerHeight);
    view.set({ on: !isSoftwareGl && p.post, ao: p.ao, glow: p.bloom, samples: p.msaa });
    renderer.shadowMap.enabled = !isSoftwareGl;
    if (!isSoftwareGl && sun.shadow.mapSize.x !== p.shadowSize) { sun.shadow.mapSize.set(p.shadowSize, p.shadowSize); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = !isSoftwareGl;
    onChange?.(name, p);
  }
  q.set = (name, manual = true) => { if (manual) { q.auto = false; localStorage.setItem('turbulence.quality', name); } apply(name); };
  q.cycle = () => q.set(ORDER[(ORDER.indexOf(q.name) + 1) % ORDER.length]);
  q.refreshShadows = () => { if (!isSoftwareGl) renderer.shadowMap.needsUpdate = true; };
  // Called every frame with the frame time: refresh shadows on schedule, and step down only if sustained lag persists
  q.tick = (dt, active) => {
    q.frame++;
    if (!isSoftwareGl && q.frame % PRESETS[q.name].shadowEvery === 0) renderer.shadowMap.needsUpdate = true;
    if (!q.auto || !active) return;
    q.samples.push(dt);
    if (q.samples.length >= 180) {
      const avg = q.samples.reduce((a, b) => a + b, 0) / q.samples.length; q.samples.length = 0;
      const i = ORDER.indexOf(q.name);
      if (avg > 1 / 32 && i < ORDER.length - 1) apply(ORDER[i + 1]);
    }
  };
  apply(q.name);
  return q;
}
