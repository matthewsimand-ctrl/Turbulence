// Performance helpers: static batching (thousands of fixed pieces become one mesh per material), and a
// quality manager that picks a preset for the machine and drops to a cheaper one if the frame rate sags.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const plainRaycast = THREE.Mesh.prototype.raycast;

// Can this mesh be folded into a batch? Only plain, opaque, single-material meshes with no behaviour attached.
function batchable(o) {
  return o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !o.morphTargetInfluences && !Array.isArray(o.material)
    && !o.material.transparent && o.visible && o.raycast === plainRaycast && Object.keys(o.userData).length === 0
    && o.geometry?.attributes?.position && o.geometry.attributes.normal && o.children.length === 0;
}
// Bring a geometry to the common layout every batch shares: non-indexed position, normal and uv
function normalise(geo, matrix) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  g.morphAttributes = {}; g.clearGroups();
  return g.applyMatrix4(matrix);
}

/**
 * Merge every static mesh under `root` into one mesh per (material, shadow flags, bucket).
 * - skip(o): return true to leave an object and its whole subtree alone (interactive, animated, hidden later…)
 * - bucketOf(top): which group a top-level child belongs to (e.g. 'aircraft' vs 'world'), so parts that move
 *   together stay together. Returns { merged: [{ mesh, bucket }], removed: [originals] }.
 */
export function staticBatch(root, { skip = () => false, bucketOf = () => 'world', minCount = 2 } = {}) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), buckets = new Map();
  const visit = (o, bucket) => {
    if (skip(o) || o.userData.kind || !o.visible) return;
    if (batchable(o)) {
      const key = `${bucket}|${o.material.uuid}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}`;
      if (!buckets.has(key)) buckets.set(key, { bucket, material: o.material, cast: o.castShadow, receive: o.receiveShadow, list: [] });
      buckets.get(key).list.push(o);
      return;
    }
    if (o.isMesh) return; // a mesh carrying other parts is usually a moving part (a door with its push bar): leave the lot
    for (const c of [...o.children]) visit(c, bucket);
  };
  for (const top of [...root.children]) visit(top, bucketOf(top));
  const merged = [], removed = [], parents = new Map();
  for (const b of buckets.values()) {
    if (b.list.length < minCount) continue;
    const m4 = new THREE.Matrix4(), geos = b.list.map(o => normalise(o.geometry, m4.multiplyMatrices(inv, o.matrixWorld)));
    const geo = mergeGeometries(geos, false); if (!geo) continue;
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    const mesh = new THREE.Mesh(geo, b.material);
    mesh.name = `Batched ${b.material.name || b.material.type} ×${b.list.length}`; mesh.castShadow = b.cast; mesh.receiveShadow = b.receive;
    mesh.matrixAutoUpdate = false; root.add(mesh); mesh.updateMatrix();
    for (const o of b.list) { parents.set(o, o.parent); o.removeFromParent(); removed.push(o); }
    merged.push({ mesh, bucket: b.bucket });
  }
  // audit(): after play, list batched pieces whose former parent group has since moved or been hidden (a sign
  // that the piece should not have been batched). Used by the debug hooks.
  const snap = new Map(); for (const p of new Set(parents.values())) for (let a = p; a && a !== root; a = a.parent) if (!snap.has(a)) snap.set(a, a.matrixWorld.clone());
  const audit = () => { root.updateMatrixWorld(true); const bad = new Set(); for (const [o, p] of parents) for (let a = p; a && a !== root; a = a.parent) if (!a.visible || !a.parent || !a.matrixWorld.equals(snap.get(a))) { bad.add(`${a.name || a.type} > ${o.name}`); break; } return [...bad]; };
  return { merged, removed, audit };
}

// Quality presets. Each says how sharp the image is, whether ambient occlusion and soft shadows run, and how
// often the shadow map is redrawn (the sun and the cabin barely move, so every few frames is plenty).
export const PRESETS = {
  ultra: { pixelRatio: 1.75, ao: true, bloom: true, shadowSize: 2048, shadowEvery: 6 },
  high: { pixelRatio: 1.75, ao: false, bloom: false, shadowSize: 2048, shadowEvery: 12 },
  medium: { pixelRatio: 1.5, ao: false, bloom: false, shadowSize: 1024, shadowEvery: 16 },
  low: { pixelRatio: 1.25, ao: false, bloom: false, shadowSize: 1024, shadowEvery: 24 },
};
const ORDER = ['ultra', 'high', 'medium', 'low'];

export function createQuality({ renderer, composer, gtao, bloom, sun, isSoftwareGl = false, onChange }) {
  const saved = localStorage.getItem('turbulence.quality');
  const q = { name: saved && PRESETS[saved] ? saved : (isSoftwareGl ? 'low' : 'high'), auto: !saved && !isSoftwareGl, frame: 0, samples: [], useComposer: false };
  function apply(name) {
    q.name = name; const p = PRESETS[name];
    const pr = isSoftwareGl ? 1 : Math.min(devicePixelRatio, p.pixelRatio);
    renderer.setPixelRatio(pr);
    renderer.setSize(innerWidth, innerHeight);
    gtao.enabled = !isSoftwareGl && p.ao;
    if (bloom) bloom.enabled = !isSoftwareGl && p.bloom;
    q.useComposer = !isSoftwareGl && (p.ao || p.bloom);
    if (q.useComposer) {
      composer.setPixelRatio(pr);
      composer.setSize(innerWidth, innerHeight);
      if (bloom) bloom.resolution.set(Math.ceil(innerWidth / 2), Math.ceil(innerHeight / 2));
    }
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
