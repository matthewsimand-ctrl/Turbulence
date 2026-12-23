// People: passengers, gate agent and cabin crew, built from Quaternius "Ultimate Modular Men / Women" (CC0) rigged models.
// Each person is a THREE.Group returned straight away (so it can be placed, parented and given interactions at once);
// the animated model drops into it as soon as the shared files have loaded.
//
// Per person: one skinned mesh (all parts merged, colours in vertex colours, one shared material), its own skeleton,
// an AnimationMixer playing the shared Idle / Walk / Wave clips, and a few procedural poses layered on top:
// sitting (legs and arms aimed into a seated pose), pointing down the aisle, and hands on a trolley.
import { poseCarry } from './carry.js';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { initAssets } from './assets.js';

const BASE = new URL('../assets/people/', import.meta.url);
const SEAT_HIP_Y = 0.56; // hips on the cushion, in the figure's own space (matches the seat placement in main.js)

// Which material slots in each model are hair, top, bottoms and shoes ("Node/Material" or just "Material")
export const MODELS = {
  men_Casual_2: { hair: ['Hair', 'Eyebrows'], top: ['Casual2_Body/LightBrown'], bottom: ['LightBlue'], shoes: ['Casual2_Feet/Red_Dark'] },
  men_Casual_Hoodie: { hair: ['Hair', 'Eyebrows'], top: ['Casual_Body/Purple'], bottom: ['LightBlue'], shoes: ['Casual_Feet/Purple'] },
  men_Suit: { hair: ['Hair', 'Eyebrows'], top: ['Suit'], bottom: [], accent: ['Tie'], shirt: ['White'] },
  women_Casual: { hair: ['Hair_Blond', 'Hair_Brown'], top: ['Casual_Body/White'], bottom: ['Orange'], shoes: ['Casual_Feet/Grey'] },
  women_Formal: { hair: ['Formad_Head/Red'], top: ['LimeGreen'], bottom: [], shoes: ['Formal_Feet/Red'] },
  women_Suit: { hair: ['Hair_Blond', 'Hair_Brown'], top: ['Black'], bottom: [], shirt: ['White'] },
};
export const PALETTE = {
  skins: ['#f1d0b5', '#e3b896', '#cf9c74', '#b07a52', '#8a5a3a', '#5e3b25'],
  hairs: ['#17110d', '#2e1f14', '#4a311e', '#6e4a2a', '#a8864f', '#c9ae78', '#8c8c8c', '#7a2f1c'],
  tops: ['#7d2f34', '#33566e', '#4f6a35', '#b99a52', '#4a3a6e', '#2b2b2f', '#cfcac0', '#2f6e62', '#9a4a60', '#e6e1d8', '#5b6b7a', '#8a6a4a'],
  bottoms: ['#262a33', '#33415c', '#46382c', '#1d1d20', '#5f646b', '#6b604f'],
  shoes: ['#1b1b1d', '#3a2a20', '#e8e6e0', '#5a4636'],
};
const UNIFORM = { navy: '#16264a', gold: '#d2a03a', shirt: '#eef1f4' };

let ready = null, templates = {}, clips = {};
const sharedMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0 });
const PEOPLE = [];

// Merge a loaded model's skinned parts into one geometry with per-vertex colours, and remember which vertices belong to
// which material slot so each person can be recoloured cheaply.
function buildTemplate(gltf) {
  const root = gltf.scene, parts = [], slots = [];
  let skeleton = null, bindMatrix = null, offset = 0;
  root.updateMatrixWorld(true);
  root.traverse(o => {
    if (!o.isSkinnedMesh) return;
    skeleton ||= o.skeleton; bindMatrix ||= o.bindMatrix.clone();
    const src = o.geometry, n = src.attributes.position.count, g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'skinIndex', 'skinWeight']) {
      const a = src.attributes[k], f = new Float32Array(n * a.itemSize);
      for (let i = 0; i < n; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
      g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
    }
    const base = new THREE.Color().copy(o.material.color), vc = src.attributes.color, shade = new Float32Array(n);
    for (let i = 0; i < n; i++) shade[i] = vc ? (vc.getX(i) + vc.getY(i) + vc.getZ(i)) / 3 : 1; // keep any painted shading
    g.setIndex(src.index ? Array.from(src.index.array) : null);
    // Each part has its own skin, whose inverse bind matrices carry that part's dequantisation transform:
    // bring every part into the first part's bind space so one skeleton drives them all
    const j = o.skeleton.bones[0], k = skeleton.bones.findIndex(b => b.name === j.name);
    const fix = new THREE.Matrix4().copy(skeleton.boneInverses[k]).invert().multiply(o.skeleton.boneInverses[0])
      .premultiply(new THREE.Matrix4().copy(bindMatrix).invert()).multiply(o.bindMatrix);
    g.applyMatrix4(fix);
    parts.push(g);
    const node = (o.parent && o.parent.type !== 'Bone' && o.parent.name && !o.parent.isBone) ? o.parent.name : o.name;
    slots.push({ start: offset, count: n, mat: o.material.name, node: o.userData.name || node, base, shade });
    offset += n;
  });
  const geometry = mergeGeometries(parts, false);
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(offset * 3), 3));
  // Strip the meshes from the loaded scene; keep the armature (bones) for cloning
  const meshes = []; root.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
  const mesh = new THREE.SkinnedMesh(geometry, sharedMat);
  mesh.name = 'Person body'; mesh.castShadow = true; mesh.frustumCulled = false;
  mesh.position.copy(meshes[0].position); mesh.quaternion.copy(meshes[0].quaternion); mesh.scale.copy(meshes[0].scale);
  meshes[0].parent.add(mesh);
  for (const m of meshes) m.parent.remove(m);
  mesh.bind(skeleton, bindMatrix);
  return { root, slots };
}

export function loadPeople() {
  const loader = initAssets(); // the shared loader (meshopt / Draco / KTX2), set up in main.js
  ready ||= Promise.all([
    loader.loadAsync(new URL('animations.glb', BASE).href).then(g => { for (const c of g.animations) clips[c.name] = c; }),
    ...Object.keys(MODELS).map(name => loader.loadAsync(new URL(`${name}.glb`, BASE).href).then(g => {
      // GLTFLoader names a skinned primitive after its mesh; recover the node name from the glTF node for slot matching
      g.scene.traverse(o => { if (o.isSkinnedMesh) o.userData.name = (o.parent && !o.parent.isBone && o.parent.name && o.parent !== g.scene && !/Armature/.test(o.parent.name)) ? o.parent.name : o.name.replace(/_\d+$/, ''); });
      templates[name] = buildTemplate(g);
    })),
  ]).then(() => { for (const p of PEOPLE) attach(p); });
  return ready;
}

const pick = (arr, k) => arr[((k % arr.length) + arr.length) % arr.length];
function slotMatch(list, s) { return (list || []).some(key => key.includes('/') ? key === `${nodeKey(s.node)}/${s.mat}` : key === s.mat); }
function nodeKey(n) { return n.replace(/_\d+$/, ''); }

// Colours for one person: by role, or picked from the palette by seed
function lookFor(opts) {
  const seed = opts.seed ?? Math.floor(Math.random() * 1000);
  if (opts.role === 'crew' || opts.role === 'agent') {
    return { skin: opts.skin || pick(PALETTE.skins, seed), hair: opts.hair || pick(PALETTE.hairs, seed * 3 + 1), top: UNIFORM.navy, bottom: UNIFORM.navy, accent: UNIFORM.gold, shirt: UNIFORM.shirt, shoes: '#141414' };
  }
  return {
    skin: opts.skin || pick(PALETTE.skins, seed * 7 + 3), hair: opts.hair || pick(PALETTE.hairs, seed * 3 + 2),
    top: pick(PALETTE.tops, seed * 11 + 5), bottom: pick(PALETTE.bottoms, seed * 13 + 1), shoes: pick(PALETTE.shoes, seed * 5 + 2),
    accent: pick(PALETTE.tops, seed * 17 + 9), shirt: '#e9e6df', keepOriginal: seed % 4 === 0,
  };
}
function paint(geometry, slots, spec, look) {
  const col = geometry.attributes.color.array, c = new THREE.Color(), skin = new THREE.Color(look.skin);
  for (const s of slots) {
    if (/^Skin_Darker$/.test(s.mat)) c.copy(skin).multiplyScalar(0.9);
    else if (/^Skin/.test(s.mat)) c.copy(skin);
    else if (/^(Eye|Brown)$/.test(s.mat) && !slotMatch(spec.hair, s)) c.copy(s.base);
    else if (slotMatch(spec.hair, s)) c.set(look.hair);
    else if (look.keepOriginal) c.copy(s.base);
    else if (slotMatch(spec.top, s)) c.set(look.top);
    else if (slotMatch(spec.bottom, s)) c.set(look.bottom);
    else if (slotMatch(spec.shoes, s)) c.set(look.shoes);
    else if (slotMatch(spec.accent, s)) c.set(look.accent);
    else if (slotMatch(spec.shirt, s)) c.set(look.shirt);
    else c.copy(s.base);
    for (let i = 0; i < s.count; i++) { const k = (s.start + i) * 3, sh = s.shade[i]; col[k] = c.r * sh; col[k + 1] = c.g * sh; col[k + 2] = c.b * sh; }
  }
  geometry.attributes.color.needsUpdate = true;
}

// Drop the model into a person's group once loaded
function attach(p) {
  if (p.userData.model) return;
  const o = p.userData.opts, t = templates[o.model];
  const model = cloneSkinned(t.root);
  let mesh = null; model.traverse(m => { if (m.isSkinnedMesh) mesh = m; });
  // Own colour buffer, every other attribute shared with the template
  const g = new THREE.BufferGeometry(), src = mesh.geometry;
  for (const k of ['position', 'normal', 'skinIndex', 'skinWeight']) g.setAttribute(k, src.attributes[k]);
  g.setIndex(src.index); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(src.attributes.color.count * 3), 3));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.2);
  paint(g, t.slots, MODELS[o.model], lookFor(o));
  mesh.geometry = g; mesh.raycast = () => {}; // aiming uses the simple proxy shape instead
  // Precision: after take-off the cabin is tens of kilometres from the origin, and three.js uploads world-space bone
  // matrices as 32-bit floats, so people shook. Bone matrices are computed relative to the mesh instead (in 64-bit
  // on the CPU), with the bind inverse left as identity; the result is the same pose, without the jitter.
  {
    const sk = mesh.skeleton, inv = new THREE.Matrix4(), rel = new THREE.Matrix4(), umw = mesh.updateMatrixWorld.bind(mesh);
    mesh.updateMatrixWorld = force => { umw(force); mesh.bindMatrixInverse.identity(); };
    mesh.boundingSphere = g.boundingSphere.clone();
    // The pose only changes when updatePeople() poses this person. Because the bones are relative to the mesh, a moving
    // aircraft needs nothing recalculated, so the renderer's per-frame visit to ~60 bones per person is skipped:
    // the scene only refreshes the few nodes between the person and their mesh, and `bake` uploads a new pose.
    const chain = []; for (let a = mesh; a !== model; a = a.parent) chain.unshift(a);
    const full = model.updateMatrixWorld.bind(model);
    model.updateMatrixWorld = force => {
      if (model.matrixAutoUpdate) model.updateMatrix();
      model.matrixWorld.multiplyMatrices(p.matrixWorld, model.matrix);
      for (const n of chain) { if (n === mesh) continue; if (n.matrixAutoUpdate) n.updateMatrix(); n.matrixWorld.multiplyMatrices(n.parent.matrixWorld, n.matrix); }
      mesh.updateMatrixWorld(true);
    };
    sk.update = () => {};
    p.userData.solve = () => full(true);
    p.userData.bake = () => {
      full(true); inv.copy(mesh.matrixWorld).invert();
      for (let i = 0; i < sk.bones.length; i++) { rel.multiplyMatrices(inv, sk.bones[i].matrixWorld).multiply(sk.boneInverses[i]); rel.toArray(sk.boneMatrices, i * 16); }
      if (sk.boneTexture) sk.boneTexture.needsUpdate = true;
    };
  }
  const bones = {}; model.traverse(b => { if (b.isBone) bones[b.name] = b; }); // names as GLTFLoader gives them: 'UpperArm.R' -> 'UpperArmR'
  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  for (const [k, c] of Object.entries(clips)) actions[k] = mixer.clipAction(c);
  const idle = actions[o.seated ? 'Idle_Neutral' : 'Idle'];
  idle.play(); idle.time = Math.random() * idle.getClip().duration; idle.timeScale = 0.85 + Math.random() * 0.3;
  if (o.scale) model.scale.setScalar(o.scale);
  p.add(model);
  // Per bone: the pose the clips last gave it, and the pose we left it in after the procedural layer. The mixer only
  // writes a bone when its value changes, so a bone still in our pose gets its clip pose back before we pose again.
  const track = Object.values(bones).map(b => ({ b, anim: b.quaternion.clone(), posed: b.quaternion.clone() }));
  // Compute exact bind-pose ankle offset in each LowerLeg's local space (Foot.L / Foot.R are root-level IK bones, not children of LowerLeg)
  const sk = mesh.skeleton, ankleOffset = {};
  for (const s of ['L', 'R']) {
    const llIdx = sk.bones.findIndex(b => b.name === `LowerLeg${s}`);
    const ftIdx = sk.bones.findIndex(b => b.name === `Foot${s}`);
    const v = new THREE.Vector3(0, 0.42, 0);
    if (llIdx >= 0 && ftIdx >= 0) {
      const m = new THREE.Matrix4().copy(sk.boneInverses[llIdx]).multiply(new THREE.Matrix4().copy(sk.boneInverses[ftIdx]).invert());
      v.setFromMatrixPosition(m);
      if (!Number.isFinite(v.length()) || v.length() < 0.1 || v.length() > 0.9) v.set(0, 0.42, 0);
    }
    ankleOffset[s] = v;
  }
  Object.assign(p.userData, { model, mesh, mixer, actions, bones, track, ankleOffset, current: idle });
  if (o.seated) { // settle the hips onto the cushion
    mixer.update(0); p.updateWorldMatrix(true, false); p.userData.solve();
    const hips = new THREE.Vector3(); bones.Hips.getWorldPosition(hips); p.worldToLocal(hips);
    model.position.y = SEAT_HIP_Y - hips.y - 0.02;
    model.position.z = -hips.z;
  }
}

// A person. opts: { model, role: 'passenger' | 'crew' | 'agent', seated, feetUp, seed, skin, hair, scale }
export function createPerson(opts = {}) {
  const p = new THREE.Group(); p.name = opts.role === 'passenger' || !opts.role ? 'Passenger' : 'Crew';
  if (!opts.model) {
    const names = Object.keys(MODELS), seed = opts.seed ?? Math.floor(Math.random() * 1000);
    opts.model = names[(seed * 5 + 1) % names.length];
  }
  // Invisible stand-in shape used for aiming and blocking the view (much cheaper than ray-testing a skinned mesh)
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const proxy = opts.seated
    ? new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.85, 0.5), proxyMat)
    : new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 1.3, 2, 8), proxyMat);
  proxy.position.set(0, opts.seated ? 0.95 : 0.88, opts.seated ? -0.05 : 0); proxy.name = 'Person'; p.add(proxy);
  Object.assign(p.userData, { opts, seated: !!opts.seated, phase: Math.random() * 10, pointing: 0, holding: false, walking: false });
  PEOPLE.push(p);
  if (Object.keys(templates).length === Object.keys(MODELS).length) attach(p);
  else loadPeople();
  return p;
}

// ---------------------------------------------------------------------------
// Procedural posing on top of the animation
// ---------------------------------------------------------------------------
const _q = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _qd = new THREE.Quaternion(), _a = new THREE.Vector3(), _d = new THREE.Vector3(), _v = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);
// Turn a bone so it points along dir (in the person's own space: +z forward, +x to their left), blended by w
function aim(p, bone, x, y, z, w = 1) {
  if (!bone || w <= 0) return;
  bone.getWorldQuaternion(_q);
  _a.copy(Y).applyQuaternion(_q);
  p.getWorldQuaternion(_qp); _d.set(x, y, z).normalize().applyQuaternion(_qp);
  _qd.setFromUnitVectors(_a, _d).multiply(_q);
  bone.parent.getWorldQuaternion(_qp).invert();
  _qd.premultiply(_qp);
  bone.quaternion.slerp(_qd, w);
  bone.updateMatrixWorld(true);
}
// Curl fingers into a loose fist (index finger optionally left straight, for pointing)
function curl(b, side, amount, keepIndex) {
  for (const f of ['Middle', 'Ring', 'Pinky', ...(keepIndex ? [] : ['Index'])]) for (let i = 1; i <= 3; i++) {
    const bone = b[`${f}${i}${side}`]; if (bone) bone.rotateX(-amount * (i === 1 ? 0.9 : 1.2));
  }
  const th = b[`Thumb2${side}`]; if (th) th.rotateX(-amount * 0.5);
}
const ease = k => k * k * (3 - 2 * k);

function pose(p, now) {
  const u = p.userData, b = u.bones, t = now / 1000;
  u.solve();
  if (u.seated) {
    const up = u.opts.feetUp;
    // lean back into the seat a touch
    b.Torso?.rotateX(-0.06); b.Torso?.updateMatrixWorld(true);
    for (const [s, sx] of [['L', 1], ['R', -1]]) {
      const ul = b[`UpperLeg${s}`], ll = b[`LowerLeg${s}`], ft = b[`Foot${s}`];
      aim(p, ul, sx * 0.05, up ? -0.06 : -0.02, 1);
      aim(p, ll, sx * 0.02, up ? -0.58 : -1, up ? 0.82 : 0.16);
      if (ft && ll && ft.parent) {
        // Move the root-parented Foot bone to the true end of LowerLeg so the shin never stretches backward under the seat
        _v.copy(u.ankleOffset?.[s] || Y);
        ll.localToWorld(_v);
        ft.parent.worldToLocal(_v);
        ft.position.copy(_v);
        ft.updateMatrixWorld(true);
      }
      aim(p, ft, 0, up ? 0.35 : -0.08, 1);
      aim(p, b[`UpperArm${s}`], sx * 0.22, -0.95, 0.12);
      aim(p, b[`LowerArm${s}`], -sx * 0.1 + sx * 0.04 * Math.sin(t * 0.3 + u.phase), -0.5, 1);
    }
    if (u.brace > 0 && !up) { // the brace position: folded forward, head down, hands over the head (0 to 1)
      const w = ease(Math.min(1, u.brace));
      b.Torso?.rotateX(1.0 * w); b.Torso?.updateMatrixWorld(true); b.Neck?.rotateX(0.4 * w); b.Neck?.updateMatrixWorld(true);
      for (const [s, sx] of [['L', 1], ['R', -1]]) { aim(p, b[`UpperArm${s}`], sx * 0.35, 0.1, 1, w); aim(p, b[`LowerArm${s}`], -sx * 0.75, 0.55, -0.1, w); }
    }
  }
  if (u.carry) poseCarry(p, b, aim, curl); // carrying something: see carry.js
  if (u.holding) { // both hands forward on a trolley handle
    for (const [s, sx] of [['L', 1], ['R', -1]]) {
      aim(p, b[`UpperArm${s}`], sx * 0.1, -0.75, 0.55);
      aim(p, b[`LowerArm${s}`], -sx * 0.12, -0.15, 1);
    }
  }
  if (u.pointing) { // wave hello, then point down the aisle with the right arm, then relax
    const k = (now - u.pointing) / 1000;
    const pk = k < 1.8 ? 0 : Math.min(1, (k - 1.8) / 0.6) * (k > 6.3 ? Math.max(0, 1 - (k - 6.3) / 0.8) : 1), w = ease(pk);
    if (w > 0) {
      const d = u.pointDir || new THREE.Vector3(-0.82, 0.12, 0.56);
      aim(p, b['UpperArmR'], d.x, d.y, d.z, w);
      aim(p, b['LowerArmR'], d.x, d.y + 0.05, d.z, w);
      aim(p, b['WristR'], d.x, d.y, d.z, w);
      curl(b, 'R', 1.1 * w, true);
      b.Neck?.rotateY(-0.5 * w); b.Neck?.updateMatrixWorld(true);
    }
  }
  // glances: a slow, small turn of the head
  if (b.Head) { b.Head.rotateY(0.25 * Math.sin(t * 0.21 + u.phase) + 0.1 * Math.sin(t * 0.57 + u.phase * 2)); b.Head.rotateX(0.04 * Math.sin(t * 0.37 + u.phase)); }
}

function play(p, name, fade = 0.35) {
  const u = p.userData, next = u.actions[name];
  if (!next || u.current === next) return;
  next.reset().setEffectiveWeight(1).fadeIn(fade).play();
  if (name === 'Wave') { next.setLoop(THREE.LoopOnce, 1); next.clampWhenFinished = false; }
  u.current.fadeOut(fade); u.current = next;
}

// Call every frame
const _cam = new THREE.Vector3(), _pp = new THREE.Vector3(), _frustum = new THREE.Frustum(), _vp = new THREE.Matrix4(), _ball = new THREE.Sphere(new THREE.Vector3(), 1.4);
export function updatePeople(dt, now, camera) {
  camera.getWorldPosition(_cam); // (also brings the camera's matrices up to date)
  _frustum.setFromProjectionMatrix(_vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse.copy(camera.matrixWorld).invert()));
  for (const p of PEOPLE) {
    const u = p.userData; if (!u.model || !p.parent || (!p.visible && u.lastAnim)) continue;
    p.getWorldPosition(_pp);
    const d2 = _pp.distanceToSquared(_cam);
    _ball.center.copy(_pp); _ball.center.y += 0.9;
    if (u.lastAnim && (d2 > 22 * 22 || !_frustum.intersectsSphere(_ball))) continue; // nobody to see them: skip (after a first pose)
    // Seated cabin passengers barely move: update them at ~10 Hz (instead of 60 Hz × 12 recursive updateMatrixWorld calls)
    if (u.seated && u.lastAnim && now - u.lastAnim < 100) continue;
    const step = u.lastAnim ? Math.min(0.12, (now - u.lastAnim) / 1000) : dt;
    u.lastAnim = now;
    if (!u.seated) {
      const k = u.pointing ? (now - u.pointing) / 1000 : -1;
      if (k >= 0 && k < 1.6) play(p, 'Wave', 0.25);
      else if (u.walking) play(p, 'Walk', 0.3);
      else play(p, 'Idle', 0.4);
      if (u.pointing && k > 7.2) u.pointing = 0;
    }
    u.mixer.update(step);
    for (const t of u.track) { if (t.b.quaternion.equals(t.posed)) t.b.quaternion.copy(t.anim); else t.anim.copy(t.b.quaternion); }
    pose(p, now);
    for (const t of u.track) t.posed.copy(t.b.quaternion);
    u.bake();
  }
}
