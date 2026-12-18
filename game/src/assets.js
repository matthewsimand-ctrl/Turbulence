// Shared loader for high-detail models. Every GLB goes through one GLTFLoader set up for the compressed formats
// premium assets ship in: Draco or meshopt geometry and KTX2 (Basis) textures. Each file is fetched and decoded
// once; later requests get a cheap clone that shares its geometry and textures.
//
//   import { initAssets, loadModel } from './assets.js';
//   initAssets(renderer);                       // once, after the renderer exists
//   const truck = await loadModel('assets/vehicles/fuel-truck.glb', { scale: 1, shadows: true });
//
// Put model files under game/assets/. Run them through gltf-transform before committing, for example:
//   npx @gltf-transform/cli optimize in.glb out.glb --compress meshopt --texture-compress ktx2 --texture-size 2048
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

const LIBS = 'https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/';
let loader = null, maxAnisotropy = 8;
const cache = new Map();

export function initAssets(renderer) {
  if (loader) return loader;
  const draco = new DRACOLoader().setDecoderPath(LIBS + 'draco/gltf/');
  const ktx2 = new KTX2Loader().setTranscoderPath(LIBS + 'basis/').detectSupport(renderer);
  loader = new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return loader;
}

// Tidy a freshly loaded scene once: shadows, texture filtering, and bounding volumes for frustum culling
function prepare(root, { shadows = true } = {}) {
  root.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = shadows;
    o.geometry.computeBoundingSphere();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) if (m[k]) m[k].anisotropy = maxAnisotropy;
      if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
    }
  });
  return root;
}

// Load (or reuse) a model. Resolves to a new copy each call: { scene, animations }. Options:
// scale, shadows (default true). Skinned models (characters) are cloned with their skeletons.
export async function loadModel(url, { scale = 1, shadows = true } = {}) {
  if (!loader) throw new Error('initAssets(renderer) must run before loadModel');
  if (!cache.has(url)) cache.set(url, loader.loadAsync(url).then(g => ({ scene: prepare(g.scene, { shadows }), animations: g.animations })));
  const src = await cache.get(url);
  let skinned = false; src.scene.traverse(o => { if (o.isSkinnedMesh) skinned = true; });
  const scene = skinned ? cloneSkinned(src.scene) : src.scene.clone(true);
  scene.scale.multiplyScalar(scale);
  return { scene, animations: src.animations };
}

// Many copies of one static model (luggage, cones, chairs) as InstancedMeshes: one draw call per part.
// placements: [{ position: [x, y, z], rotationY, scale }]. Returns a Group holding the instanced parts.
export async function instanceModel(url, placements, { shadows = true } = {}) {
  const { scene } = await loadModel(url, { shadows });
  const group = new THREE.Group(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  scene.updateMatrixWorld(true);
  scene.traverse(o => {
    if (!o.isMesh) return;
    const inst = new THREE.InstancedMesh(o.geometry, o.material, placements.length);
    inst.castShadow = inst.receiveShadow = shadows;
    placements.forEach((pl, i) => {
      p.set(...pl.position); q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, pl.rotationY || 0); s.setScalar(pl.scale || 1);
      inst.setMatrixAt(i, m4.compose(p, q, s).multiply(o.matrixWorld));
    });
    inst.computeBoundingSphere(); group.add(inst);
  });
  return group;
}
