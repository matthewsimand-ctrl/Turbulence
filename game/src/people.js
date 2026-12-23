// People: passengers, cabin crew, gate agent and ground crew, built from Microsoft Rocketbox avatars (MIT licence):
// realistic, fully textured adults (about 9,000 triangles each, KTX2 textures) on a shared "Bip01" biped skeleton, animated
// with Rocketbox's motion-captured clips (standing and seated idles, waving, trolley work, walking).
//
// Each person is a THREE.Group returned straight away (so it can be placed, parented and given interactions at once);
// the avatar drops into it as soon as its file and clips have loaded. Only the avatars actually used are fetched.
//
// Per person: the avatar's skinned meshes (body, head, hair) sharing one skeleton, an AnimationMixer, and a small
// procedural layer on top of the clips: Business passengers' legs stretched out on the ottoman, the brace position,
// sleeping, the attendant's point down the aisle, and hands forward on a trolley or a carried case.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { initAssets } from './assets.js';
import { poseCarry } from './carry.js';

const BASE = new URL('../assets/people/', import.meta.url);
const SEAT_HIP_Y = 0.56; // hips on the cushion, in the figure's own space (matches the seat placement in main.js)

// The cast. f / m picks the female or male clip set.
const SEX = {
  Female_Adult_01: 'f', Female_Adult_04: 'f', Female_Adult_05: 'f', Female_Adult_06: 'f', Female_Adult_07: 'f', Female_Adult_08: 'f',
  Female_Adult_09: 'f', Female_Adult_13: 'f', Female_Adult_14: 'f', Female_Adult_15: 'f', Business_Female_02: 'f', Business_Female_03: 'f',
  Male_Adult_02: 'm', Male_Adult_03: 'm', Male_Adult_04: 'm', Male_Adult_05: 'm', Male_Adult_06: 'm', Male_Adult_07: 'm', Male_Adult_08: 'm',
  Male_Adult_09: 'm', Male_Adult_10: 'm', Male_Adult_14: 'm', Male_Adult_16: 'm', Male_Adult_20: 'm', Business_Male_03: 'm', Business_Male_04: 'm',
  Business_Male_05: 'm', Business_Male_07: 'm',
  Business_Female_01: 'f', Business_Female_04: 'f', Business_Male_02: 'm', Pilot_Male_01: 'm',
  Construction_Female_01: 'f', Construction_Male_08: 'm', Construction_Male_07: 'm',
};
// Passengers, interleaved so neighbours rarely match
export const PASSENGERS = ['Female_Adult_01', 'Male_Adult_04', 'Female_Adult_08', 'Business_Male_03', 'Female_Adult_05', 'Male_Adult_09',
  'Female_Adult_14', 'Male_Adult_02', 'Business_Female_02', 'Male_Adult_16', 'Female_Adult_07', 'Male_Adult_06', 'Female_Adult_13',
  'Business_Male_05', 'Female_Adult_04', 'Male_Adult_10', 'Female_Adult_09', 'Male_Adult_03', 'Business_Female_03', 'Male_Adult_08',
  'Female_Adult_15', 'Male_Adult_14', 'Female_Adult_06', 'Business_Male_04', 'Male_Adult_05', 'Male_Adult_07', 'Male_Adult_20', 'Business_Male_07'];
const ROLE_MODELS = {
  crew: ['Business_Female_01', 'Business_Male_02'], agent: ['Business_Female_04'], pilot: ['Pilot_Male_01'],
  ground: ['Construction_Male_08', 'Construction_Female_01', 'Construction_Male_07'],
};
// Older code and story scenes still name the first cast's models: map them onto the new one
const LEGACY = { women_Suit: 'Business_Female_01', men_Suit: 'Business_Male_02', men_Casual_2: 'Male_Adult_08', men_Casual_Hoodie: 'Male_Adult_04',
  women_Casual: 'Female_Adult_01', women_Formal: 'Female_Adult_05' };
export const MODELS = SEX;

const CLIP = {
  stand: ['idle_neutral_01', 'idle_neutral_02', 'idle_look_around_01'],
  sit: ['sit_chair_idle_neutral_01', 'sit_chair_breathe_01', 'sit_chair_idle_relaxed_01', 'sit_chair_idle_look_around'],
};

const PEOPLE = [], files = {}, clipSets = {};
let ready = null;
const loader = () => initAssets(); // the shared loader (meshopt / Draco / KTX2), set up in main.js

function loadClips(sex) {
  return clipSets[sex] ||= loader().loadAsync(new URL(`anim_${sex}.glb`, BASE).href).then(g => {
    const out = {};
    for (const c of g.animations) {
      // In place: the walk's pelvis keeps only its bounce
      for (const t of c.tracks) if (t.name.endsWith('Pelvis.position') && c.name.startsWith('walk')) {
        const v = t.values, x0 = v[0], z0 = v[2]; for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; }
      }
      out[c.name] = c;
    }
    return out;
  });
}
// Hair cards face every which way: light them like a soft shell round the head instead, the same from both sides
function hairNormals(g) {
  const pos = g.attributes.position, nor = g.attributes.normal, c = new THREE.Vector3(), v = new THREE.Vector3(), n = new THREE.Vector3();
  g.computeBoundingBox(); g.boundingBox.getCenter(c);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).sub(c).normalize(); n.fromBufferAttribute(nor, i);
    if (n.dot(v) < 0) n.negate();
    n.multiplyScalar(0.35).add(v).normalize(); nor.setXYZ(i, n.x, n.y, n.z);
  }
  nor.needsUpdate = true;
}
function loadModel(name) {
  return files[name] ||= loader().loadAsync(new URL(`${name}.glb`, BASE).href).then(g => {
    g.scene.traverse(o => {
      if (!o.isMesh) return;
      const m = o.material;
      if (/opacity/.test(m.name)) { // hair, lashes and brows: soft blended strands over the painted scalp (cut-out cards turn into solid grey slabs at a distance)
        m.transparent = true; m.alphaTest = 0.04; m.depthWrite = false; m.side = THREE.DoubleSide; m.roughness = 0.8;
        hairNormals(o.geometry); m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nfaceDirection = 1.0;'); };
        m.customProgramCacheKey = () => 'hair'; o.castShadow = o.receiveShadow = false; // cards sit millimetres off the scalp: shadows there only make dark stripes
      } else o.castShadow = o.receiveShadow = true;
      m.envMapIntensity = 0.7;
    });
    return g.scene;
  });
}

export function loadPeople() {
  ready ||= Promise.all([loadClips('f'), loadClips('m')]);
  return ready;
}

// Which avatar a person gets
function pickModel(o) {
  if (o.model && LEGACY[o.model]) o.model = o.role === 'agent' ? 'Business_Female_04' : LEGACY[o.model];
  if (o.model && SEX[o.model]) return o.model;
  const seed = o.seed ?? Math.floor(Math.random() * 1000);
  const list = ROLE_MODELS[o.role] || PASSENGERS;
  return list[((seed * 7 + 3) % list.length + list.length) % list.length];
}

const depth = n => { let d = 0; for (let a = n; a; a = a.parent) d++; return d; };
// Drop the avatar into a person's group once loaded
async function attach(p) {
  const o = p.userData.opts, sex = SEX[o.model];
  const [src, clips] = await Promise.all([loadModel(o.model), loadClips(sex)]);
  if (p.userData.model) return;
  const model = cloneSkinned(src);
  const meshes = []; model.traverse(m => { if (m.isSkinnedMesh) meshes.push(m); });
  const mesh = meshes[0], sk = mesh.skeleton;
  for (const m of meshes) { m.skeleton = sk; m.raycast = () => {}; if (p.userData.seated) m.castShadow = false; // (seated: the seat around them already shades them)
    m.frustumCulled = false; // (updatePeople hides the whole avatar when it is out of view)
  } // one skeleton drives body, head and hair
  if (o.scale) model.scale.setScalar(o.scale);
  p.add(model);
  // Precision: after take-off the cabin is tens of kilometres from the origin, and three.js uploads world-space bone
  // matrices as 32-bit floats, so people shook. Bone matrices are computed relative to the mesh instead (in 64-bit
  // on the CPU), with the bind inverse left as identity; the result is the same pose, without the jitter.
  {
    const inv = new THREE.Matrix4(), rel = new THREE.Matrix4();
    const chain = new Set(); for (const m of meshes) for (let a = m; a && a !== model; a = a.parent) chain.add(a);
    const order = [...chain].sort((a, b) => depth(a) - depth(b));
    for (const m of meshes) { const umw = m.updateMatrixWorld.bind(m); m.updateMatrixWorld = force => { umw(force); m.bindMatrixInverse.identity(); }; }
    // The pose only changes when updatePeople() poses this person, so the renderer's per-frame visit to every bone is
    // skipped: the scene only refreshes the few nodes between the person and the meshes, and `bake` uploads a new pose.
    const full = model.updateMatrixWorld.bind(model);
    model.updateMatrixWorld = () => {
      if (model.matrixAutoUpdate) model.updateMatrix();
      model.matrixWorld.multiplyMatrices(p.matrixWorld, model.matrix);
      for (const n of order) { if (n.matrixAutoUpdate) n.updateMatrix(); n.matrixWorld.multiplyMatrices(n.parent.matrixWorld, n.matrix); if (n.isSkinnedMesh) n.bindMatrixInverse.identity(); }
    };
    sk.update = () => {};
    p.userData.solve = () => full(true);
    p.userData.bake = () => {
      full(true); inv.copy(mesh.matrixWorld).invert();
      for (let i = 0; i < sk.bones.length; i++) {
        rel.multiplyMatrices(inv, sk.bones[i].matrixWorld).multiply(sk.boneInverses[i]);
        rel.toArray(sk.boneMatrices, i * 16);
      }
      if (sk.boneTexture) sk.boneTexture.needsUpdate = true;
    };
  }
  const bones = {}; model.traverse(b => { if (b.isBone) bones[b.name.replace(/^Bip01_/, '')] = b; }); // 'Bip01 L Thigh' -> 'L_Thigh'
  const mixer = new THREE.AnimationMixer(model), actions = {};
  for (const [k, c] of Object.entries(clips)) actions[k] = mixer.clipAction(c);
  const seed = o.seed ?? 0, list = o.seated ? CLIP.sit : CLIP.stand;
  const idle = actions[o.asleep ? 'sit_chair_breathe_01' : list[(seed * 3 + 1) % list.length]];
  idle.play(); idle.time = Math.random() * idle.getClip().duration; idle.timeScale = 0.9 + Math.random() * 0.2;
  // Per bone: the pose the clips last gave it, and the pose we left it in after the procedural layer. The mixer only
  // writes a bone when its value changes, so a bone still in our pose gets its clip pose back before we pose again.
  const track = Object.values(bones).map(b => ({ b, anim: b.quaternion.clone(), posed: b.quaternion.clone() }));
  Object.assign(p.userData, { model, mesh, meshes, mixer, actions, bones, track, current: idle, idle });
  if (o.seated) { // settle the hips onto the cushion
    mixer.update(0); p.updateWorldMatrix(true, false); p.userData.solve();
    const hips = new THREE.Vector3(); bones.Pelvis.getWorldPosition(hips); p.worldToLocal(hips);
    model.position.y += SEAT_HIP_Y - hips.y;
    model.position.z += -hips.z - 0.02;
  }
  mixer.update(0); p.updateWorldMatrix(true, false); pose(p, performance.now()); p.userData.bake();
  if (['crew', 'agent', 'pilot'].includes(o.role) && !o.noBadge) { p.userData.solve(); crewBadge(p); }
}


// V-Air crew badge: a small enamel-style pin with wings on the jacket's left breast, riding on the chest bone
let badgeTex = null;
function crewBadge(p) {
  const b = p.userData.bones.Spine2; if (!b) return;
  if (!badgeTex) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 96; const g = c.getContext('2d');
    g.fillStyle = '#c9a046'; g.beginPath(); g.roundRect(2, 2, 252, 92, 18); g.fill();
    g.fillStyle = '#13294f'; g.beginPath(); g.roundRect(8, 8, 240, 80, 14); g.fill();
    g.strokeStyle = '#e6c46a'; g.lineWidth = 4;
    for (const s of [-1, 1]) { g.beginPath(); for (let i = 0; i < 4; i++) { g.moveTo(128 + s * 62, 34 + i * 9); g.lineTo(128 + s * (100 + i * 5), 30 + i * 11); } g.stroke(); }
    g.fillStyle = '#f3d27a'; g.font = '700 46px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('V·AIR', 128, 50);
    badgeTex = new THREE.CanvasTexture(c); badgeTex.colorSpace = THREE.SRGBColorSpace; badgeTex.anisotropy = 4;
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.064, 0.024), new THREE.MeshStandardMaterial({ map: badgeTex, metalness: 0.55, roughness: 0.35 }));
  m.name = 'V-Air badge'; m.raycast = () => {};
  // place it in the person's own space at bind, then hand it to the chest bone so it moves with the body
  const chest = new THREE.Vector3(); b.getWorldPosition(chest); p.worldToLocal(chest);
  const at = new THREE.Vector3(0.085, chest.y + 0.07, chest.z + 0.16);
  // find the jacket's surface: one ray from the front at the body mesh, posed
  const body = p.userData.meshes.find(x => /body/.test(x.material.name)) || p.userData.meshes[0];
  const rc = new THREE.Raycaster(p.localToWorld(at.clone().setZ(chest.z + 0.6)), new THREE.Vector3(0, 0, -1).transformDirection(p.matrixWorld), 0, 1);
  const hits = []; THREE.SkinnedMesh.prototype.raycast.call(body, rc, hits);
  if (hits.length) { hits.sort((a, c) => a.distance - c.distance); p.worldToLocal(at.copy(hits[0].point)); at.z += 0.006; }
  p.add(m); m.position.copy(at); m.rotation.x = -0.15; p.updateMatrixWorld(true); b.attach(m);
}

// A person. opts: { model, role: 'passenger' | 'crew' | 'agent' | 'ground' | 'pilot', seated, feetUp, asleep, seed, scale }
export function createPerson(opts = {}) {
  const p = new THREE.Group(); p.name = opts.role === 'passenger' || !opts.role ? 'Passenger' : 'Crew';
  opts.model = pickModel(opts);
  // Invisible stand-in shape used for aiming and blocking the view (much cheaper than ray-testing a skinned mesh)
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const proxy = opts.seated
    ? new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.85, 0.5), proxyMat)
    : new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 1.3, 2, 8), proxyMat);
  proxy.position.set(0, opts.seated ? 0.95 : 0.88, opts.seated ? -0.05 : 0); proxy.name = 'Person'; p.add(proxy);
  Object.assign(p.userData, { opts, seated: !!opts.seated, phase: Math.random() * 10, pointing: 0, holding: false, walking: false, asleep: !!opts.asleep });
  PEOPLE.push(p);
  attach(p);
  return p;
}

// ---------------------------------------------------------------------------
// Procedural posing on top of the clips
// ---------------------------------------------------------------------------
const _q = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _qd = new THREE.Quaternion(), _a = new THREE.Vector3(), _d = new THREE.Vector3(), _ax = new THREE.Vector3();
const AXIS = new WeakMap(); // each bone's length axis in its own space (towards its first child bone)
function axisOf(bone) {
  let a = AXIS.get(bone);
  if (!a) { const c = bone.children.find(x => x.isBone && x.position.lengthSq() > 1e-10); a = c ? c.position.clone().normalize() : new THREE.Vector3(1, 0, 0); AXIS.set(bone, a); }
  return a;
}
// Turn a bone so it points along dir (in the person's own space: +z forward, +x to their left), blended by w
function aim(p, bone, x, y, z, w = 1) {
  if (!bone || w <= 0) return;
  bone.getWorldQuaternion(_q);
  _a.copy(axisOf(bone)).applyQuaternion(_q);
  p.getWorldQuaternion(_qp); _d.set(x, y, z).normalize().applyQuaternion(_qp);
  _qd.setFromUnitVectors(_a, _d).multiply(_q);
  bone.parent.getWorldQuaternion(_qp).invert();
  _qd.premultiply(_qp);
  bone.quaternion.slerp(_qd, w);
  bone.updateMatrixWorld(true);
}
// Turn a bone about an axis given in the person's own space ((1,0,0) pitches forward, (0,1,0) turns, (0,0,1) tilts)
function bend(p, bone, ax, ay, az, a) {
  if (!bone || !a) return;
  p.getWorldQuaternion(_qp); _ax.set(ax, ay, az).normalize().applyQuaternion(_qp);
  bone.getWorldQuaternion(_q); _qd.setFromAxisAngle(_ax, a).multiply(_q);
  bone.parent.getWorldQuaternion(_qp).invert(); bone.quaternion.copy(_qd.premultiply(_qp));
  bone.updateMatrixWorld(true);
}
const ease = k => k * k * (3 - 2 * k);
// Brace: both palms flat on the back of the head, fingers over the crown, elbows forward and out. The arms are solved
// to the head of each body (two-bone IK from the avatar's own arm lengths), so every build ends up with hands on, not above.
export const PALM = { L: 1, R: 1 }; // which way the hand's local Y faces the palm, per side
const _sh = new THREE.Vector3(), _el = new THREE.Vector3(), _wr = new THREE.Vector3(), _hd = new THREE.Vector3(), _up = new THREE.Vector3(), _bk = new THREE.Vector3(),
  _sd = new THREE.Vector3(), _tg = new THREE.Vector3(), _u2 = new THREE.Vector3(), _pl = new THREE.Vector3(), _e2 = new THREE.Vector3(), _qi = new THREE.Quaternion(), _pn = new THREE.Vector3(), _ha = new THREE.Vector3(), _mf = new THREE.Vector3();
function braceHands(p, b, w) {
  if (!b.Head) return;
  p.getWorldQuaternion(_qi).invert(); // world -> the person's own space
  // The head bone's own axes: x up through the crown, y towards the face, z to the person's left. (Not the line from the
  // neck: that leans well forward even when the head is level, which put the hands out over the forehead.)
  b.Head.getWorldPosition(_hd); b.Head.getWorldQuaternion(_q).premultiply(_qi);
  _up.set(1, 0, 0).applyQuaternion(_q); _bk.set(0, -1, 0).applyQuaternion(_q); _sd.set(0, 0, 1).applyQuaternion(_q);
  for (const [s, sx] of [['L', 1], ['R', -1]]) {
    const upper = b[`${s}_UpperArm`], lower = b[`${s}_Forearm`], hand = b[`${s}_Hand`]; if (!upper || !lower || !hand) continue;
    upper.getWorldPosition(_sh); lower.getWorldPosition(_el); hand.getWorldPosition(_wr);
    const a = _sh.distanceTo(_el), c = _el.distanceTo(_wr);
    // wrists low on the back of the skull (which is about 11 cm behind the bone), so the palms lie on it and the fingers reach the crown
    _tg.copy(_hd).sub(_sh).applyQuaternion(_qi);
    _tg.addScaledVector(_up, 0.06).addScaledVector(_bk, 0.135).addScaledVector(_sd, sx * 0.07);
    const d = Math.min(_tg.length(), (a + c) * 0.999); _tg.setLength(d);
    const along = (a * a - c * c + d * d) / (2 * d), off = Math.sqrt(Math.max(0, a * a - along * along));
    _u2.copy(_tg).normalize(); _pl.set(sx * 0.9, -0.35, 0.6); _pl.addScaledVector(_u2, -_pl.dot(_u2)).normalize(); // elbows out, forward and down
    _e2.copy(_u2).multiplyScalar(along).addScaledVector(_pl, off);
    aim(p, upper, _e2.x, _e2.y, _e2.z, w);
    aim(p, lower, _tg.x - _e2.x, _tg.y - _e2.y, _tg.z - _e2.z, w);
    // fingers up to the crown, leaning in towards the other hand
    _ha.copy(_up).multiplyScalar(0.8).addScaledVector(_sd, -sx * 0.4).addScaledVector(_bk, -0.3).normalize();
    const thumbward = axisOf(hand), mid = b[`${s}_Finger2`]; // the hand's first child is the thumb: here its length is the middle finger's line
    if (mid) AXIS.set(hand, _mf.copy(mid.position).normalize());
    aim(p, hand, _ha.x, _ha.y, _ha.z, w);
    // roll the hand about its length so the palm faces the head
    hand.getWorldQuaternion(_q); p.getWorldQuaternion(_qp);
    const ax = _a.copy(axisOf(hand)).applyQuaternion(_q).normalize();
    const pn = _pn.set(0, PALM[s], 0).applyQuaternion(_q); pn.addScaledVector(ax, -pn.dot(ax)).normalize();
    const want = _d.copy(_bk).negate().applyQuaternion(_qp); want.addScaledVector(ax, -want.dot(ax)).normalize();
    const ang = Math.atan2(_ax.crossVectors(pn, want).dot(ax), pn.dot(want));
    _qd.setFromAxisAngle(ax, ang * w).multiply(_q); hand.parent.getWorldQuaternion(_qp).invert(); hand.quaternion.copy(_qd.premultiply(_qp)); hand.updateMatrixWorld(true);
    AXIS.set(hand, thumbward);
    curl(p, 0.3 * w, s, [1, 2, 3, 4]); // fingers relaxed, following the skull
  }
}

export const FINGER_CURL = { axis: new THREE.Vector3(0, 0, 1), sign: 1 };
const _fq = new THREE.Quaternion();
// Fold the right hand's middle, ring and little fingers, leaving the index finger straight
function curl(p, w, s = 'R', fingers = [2, 3, 4]) {
  const b = p.userData.bones;
  for (const f of fingers) for (const j of ['', '1', '2']) {
    const bone = b[`${s}_Finger${f}${j}`]; if (!bone) continue;
    bone.quaternion.multiply(_fq.setFromAxisAngle(FINGER_CURL.axis, FINGER_CURL.sign * (j ? 1.25 : 0.95) * w)); bone.updateMatrixWorld(true);
  }
}
// carry.js poses the arms by its own bone names: point them at this rig's bones
function carryBones(p) {
  const b = p.userData.bones;
  return p.userData.carryBones ||= { UpperArmL: b.L_UpperArm, LowerArmL: b.L_Forearm, WristL: b.L_Hand, UpperArmR: b.R_UpperArm, LowerArmR: b.R_Forearm, WristR: b.R_Hand, Torso: b.Spine1, Neck: b.Neck };
}

function pose(p, now) {
  const u = p.userData, b = u.bones, t = now / 1000;
  u.solve();
  if (u.seated && u.opts.feetUp) { // Business: the ottoman sits right at the cushion edge, so knees forward and feet tucked in behind it (legs out would poke through the pod shell)
    for (const [s, sx] of [['L', 1], ['R', -1]]) {
      aim(p, b[`${s}_Thigh`], sx * 0.1, -0.08, 1);
      aim(p, b[`${s}_Calf`], sx * 0.03, -1, -0.1);
      aim(p, b[`${s}_Foot`], 0, -0.25, 1, 0.6);
    }
  }
  if (u.asleep) { // head lolled to one side and forward
    bend(p, b.Neck, 0, 0, 1, 0.38); bend(p, b.Head, 0, 0, 1, 0.12); bend(p, b.Head, 1, 0, 0, 0.12 + 0.02 * Math.sin(t * 0.4 + u.phase));
  }
  if (u.seated && u.brace > 0 && !u.opts.feetUp) { // the brace position: folded forward, head down, hands over the head (0 to 1)
    const w = ease(Math.min(1, u.brace));
    bend(p, b.Spine1, 1, 0, 0, 0.45 * w); bend(p, b.Spine2, 1, 0, 0, 0.4 * w); bend(p, b.Neck, 1, 0, 0, 0.35 * w);
    braceHands(p, b, ease(Math.min(1, u.brace / 0.25))); // hands stay on the head as they sit back up, and only drop at the very end
  }
  if (u.carry) poseCarry(p, carryBones(p), aim, (_, side, w) => curl(p, w, side, [1, 2, 3, 4])); // carrying something in both hands: see carry.js
  else if (u.holding && u.walking) { // hands forward on a trolley handle or round a carried case
    for (const [s, sx] of [['L', 1], ['R', -1]]) {
      aim(p, b[`${s}_UpperArm`], sx * 0.12, -0.78, 0.5);
      aim(p, b[`${s}_Forearm`], -sx * 0.15, -0.12, 1);
    }
  }
  if (u.pointing) { // wave hello (clip), then point down the aisle with the right arm, then relax
    const k = (now - u.pointing) / 1000;
    const pk = k < 2.6 ? 0 : Math.min(1, (k - 2.6) / 0.6) * (k > 7 ? Math.max(0, 1 - (k - 7) / 0.8) : 1), w = ease(pk);
    if (w > 0) {
      const d = u.pointDir || new THREE.Vector3(-0.82, 0.12, 0.56);
      aim(p, b.R_UpperArm, d.x, d.y, d.z, w);
      aim(p, b.R_Forearm, d.x, d.y + 0.05, d.z, w);
      aim(p, b.R_Hand, d.x, d.y, d.z, w);
      curl(p, w);
      bend(p, b.Neck, 0, 1, 0, -0.45 * w);
    }
  }
}

function play(p, name, fade = 0.35, once = false) {
  const u = p.userData, next = u.actions[name];
  if (!next || u.current === next) return;
  next.reset().setEffectiveWeight(1).fadeIn(fade).play();
  if (once) { next.setLoop(THREE.LoopOnce, 1); next.clampWhenFinished = true; } else next.setLoop(THREE.LoopRepeat, Infinity);
  u.current.fadeOut(fade); u.current = next;
}

// Call every frame. hidden(position), if given, says who is out of sight behind a floor or a drawn curtain.
const _cam = new THREE.Vector3(), _pp = new THREE.Vector3(), _frustum = new THREE.Frustum(), _vp = new THREE.Matrix4(), _ball = new THREE.Sphere(new THREE.Vector3(), 1.4);
export function updatePeople(dt, now, camera, hidden) {
  camera.getWorldPosition(_cam); // (also brings the camera's matrices up to date)
  _frustum.setFromProjectionMatrix(_vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse.copy(camera.matrixWorld).invert()));
  for (const p of PEOPLE) {
    const u = p.userData; if (!u.model || !p.parent || (!p.visible && u.lastAnim)) continue;
    p.getWorldPosition(_pp);
    const d2 = _pp.distanceToSquared(_cam);
    _ball.center.copy(_pp); _ball.center.y += 0.9;
    const inView = _frustum.intersectsSphere(_ball) && !hidden?.(_pp);
    u.model.visible = inView || !u.lastAnim; // out of view: not drawn at all (three can't cull skinned meshes cheaply)
    if (u.lastAnim && (d2 > 22 * 22 || !inView)) continue; // nobody to see them: skip (after a first pose)
    // Seated passengers move slowly: update them at ~20 Hz, and the far ones at ~8 Hz
    if (u.seated && u.lastAnim && now - u.lastAnim < (d2 > 36 ? 120 : 50)) continue;
    const step = u.lastAnim ? Math.min(0.15, (now - u.lastAnim) / 1000) : dt;
    u.lastAnim = now;
    if (!u.seated) {
      const k = u.pointing ? (now - u.pointing) / 1000 : -1;
      if (k >= 0 && k < 2.6) play(p, 'wave_01', 0.3, true);
      else if (u.walking) play(p, 'walk_neutral', 0.3);
      else if (u.holding) play(p, 'trolley_idle', 0.4);
      else play(p, u.idle.getClip().name, 0.5);
      if (u.pointing && k > 8) u.pointing = 0;
    } else if (u.asleep && u.current !== u.actions.sit_chair_breathe_01) play(p, 'sit_chair_breathe_01', 1.5);
    u.mixer.update(step);
    for (const t of u.track) { if (t.b.quaternion.equals(t.posed)) t.b.quaternion.copy(t.anim); else t.anim.copy(t.b.quaternion); }
    pose(p, now);
    for (const t of u.track) t.posed.copy(t.b.quaternion);
    u.bake();
  }
}
