// Carrying things in both hands. The arms are solved to wherever the hands have to be, from the character's own arm
// lengths, so the same code fits any character whose bones are named UpperArm/LowerArm/Wrist + L/R.
//
//   setGrips(object, [x, y, z])        where the palms go, in the object's own space; mirrored across x for the other hand
//   carry(person, object, { w, lean, back, open })
//     call it every frame: w 0..1 how firmly the arms follow, lean = bend forward (radians),
//     back / open / up = metres the hands have drawn back / apart / up from the grips (letting go)
//   letGo(person)
// people.js calls poseCarry() while posing.
import * as THREE from 'three';

export function setGrips(object, [x, y, z]) { object.userData.grips = { L: new THREE.Vector3(x, y, z), R: new THREE.Vector3(-x, y, z) }; }
export function carry(person, object, { w = 1, lean = 0, back = 0, open = 0, up = 0 } = {}) { const c = person.userData.carry ||= {}; Object.assign(c, { object, w, lean, back, open, up }); }
export function letGo(person) { person.userData.carry = null; }

const _s = new THREE.Vector3(), _e = new THREE.Vector3(), _h = new THREE.Vector3(), _t = new THREE.Vector3(), _u = new THREE.Vector3(), _pole = new THREE.Vector3(), _q = new THREE.Quaternion();
// aim(person, bone, x, y, z, w): turn a bone along a direction given in the person's own space
export function poseCarry(p, bones, aim, curl) {
  const c = p.userData.carry; if (!c || c.w <= 0 || !c.object.userData.grips) return;
  if (c.lean && bones.Torso) { bones.Torso.rotateX(c.lean * c.w); bones.Torso.updateMatrixWorld(true); bones.Neck?.rotateX(-c.lean * 0.4 * c.w); bones.Neck?.updateMatrixWorld(true); }
  c.object.updateWorldMatrix(true, false); p.getWorldQuaternion(_q).invert();
  for (const [s, sx] of [['L', 1], ['R', -1]]) {
    const upper = bones[`UpperArm${s}`], lower = bones[`LowerArm${s}`], wrist = bones[`Wrist${s}`]; if (!upper || !lower || !wrist) continue;
    upper.getWorldPosition(_s); lower.getWorldPosition(_e); wrist.getWorldPosition(_h);
    const a = _s.distanceTo(_e), b = _e.distanceTo(_h);
    _t.copy(c.object.userData.grips[s]).applyMatrix4(c.object.matrixWorld).sub(_s).applyQuaternion(_q); // shoulder to grip, in the person's space
    _t.x += sx * c.open; _t.y += c.up; _t.z -= c.back;
    const d = Math.min(_t.length(), (a + b) * 0.995); _t.setLength(d);
    // the elbow hangs down and a little out
    const along = (a * a - b * b + d * d) / (2 * d), off = Math.sqrt(Math.max(0, a * a - along * along));
    _u.copy(_t).normalize(); _pole.set(sx * 0.45, -1, -0.25); _pole.addScaledVector(_u, -_pole.dot(_u)).normalize();
    _e.copy(_u).multiplyScalar(along).addScaledVector(_pole, off);
    aim(p, upper, _e.x, _e.y, _e.z, c.w);
    aim(p, lower, _t.x - _e.x, _t.y - _e.y, _t.z - _e.z, c.w);
    aim(p, wrist, sx * 0.02, -0.12, 1, c.w); // palms flat against the sides, fingers forward
    curl(bones, s, 0.12 * c.w);
  }
}
