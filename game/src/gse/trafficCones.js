// Airside traffic cones: a row of five 750 mm fluorescent-orange PVC cones with two retro-reflective collars,
// square black recycled-rubber bases with rounded corners, and open tops. One telescopic cone bar spans the
// first pair. Spacing and rotation are slightly irregular, as if a ramp agent set them out by hand.
import * as THREE from 'three';
import { Vehicle, MAT } from './kit.js';

let orange;
function coneMaterial() {
  return orange || (orange = new THREE.MeshPhysicalMaterial({ color: '#ff5512', roughness: 0.42, metalness: 0, clearcoat: 0.3, clearcoatRoughness: 0.4, emissive: '#ff3a00', emissiveIntensity: 0.12, vertexColors: true }));
}
// Cone body outline (radius, height), from the base flange up to the open top and a little way back down inside
const H = 0.75, BASE = 0.04;
const rAt = y => 0.155 - (y - BASE) / (H - BASE) * 0.125; // tapers from 155 mm to 30 mm
function coneBody(y0, y1, grow = 0) {
  const pts = [];
  for (let i = 0; i <= 8; i++) { const y = y0 + (y1 - y0) * i / 8; pts.push(new THREE.Vector2(rAt(y) + grow, y)); }
  return pts;
}

export function buildTrafficCones() {
  const v = new Vehicle('Traffic cones'), mat = coneMaterial();
  const spots = [[-2.25, 0.05, 0.2], [-1.12, -0.04, -0.15], [0.02, 0.06, 0.4], [1.1, -0.03, 0.05], [2.24, 0.03, -0.3]];
  const tops = [];
  for (const [x, z, yaw] of spots) {
    // Base: rounded square slab with a raised boss the cone sits in
    v.plan([[-0.19, -0.19, 0.05], [0.19, -0.19, 0.05], [0.19, 0.19, 0.05], [-0.19, 0.19, 0.05]].map(([a, b, r]) => {
      const c = Math.cos(yaw), s = Math.sin(yaw); return [x + a * c - b * s, z + a * s + b * c, r];
    }), 0, BASE - 0.008, MAT.rubber, { r: 0.05, bevel: 0.008 });
    v.cyl(0.175, 0.03, [x, BASE, z], MAT.rubber, { seg: 28, r2: 0.185 });
    // Body: lathe from the flange up to an open rim, then back down inside so the top reads as hollow
    const pts = [new THREE.Vector2(0.185, BASE + 0.005), new THREE.Vector2(0.17, BASE + 0.02), ...coneBody(BASE + 0.02, H - 0.012),
      new THREE.Vector2(rAt(H) + 0.004, H), new THREE.Vector2(rAt(H) - 0.006, H), new THREE.Vector2(rAt(H) - 0.009, H - 0.06)];
    v.add(new THREE.LatheGeometry(pts, 32), mat, [x, 0, z]);
    // Retro-reflective collars: 150 mm upper, 100 mm lower, standing proud of the PVC
    v.add(new THREE.LatheGeometry(coneBody(0.46, 0.61, 0.0035), 32), MAT.reflectiveWhite, [x, 0, z]);
    v.add(new THREE.LatheGeometry(coneBody(0.27, 0.37, 0.0035), 32), MAT.reflectiveWhite, [x, 0, z]);
    tops.push([x, H - 0.03, z]);
  }
  // Telescopic cone bar resting in the tops of the first two cones: yellow/black sleeves with end hooks
  const [a, b] = tops, len = Math.hypot(b[0] - a[0], b[2] - a[2]), yaw = Math.atan2(-(b[2] - a[2]), b[0] - a[0]);
  const bar = new THREE.CylinderGeometry(0.022, 0.022, len - 0.08, 16, 1); bar.rotateZ(Math.PI / 2);
  v.add(bar, MAT.hazard, [(a[0] + b[0]) / 2, H + 0.005, (a[2] + b[2]) / 2], [0, yaw, 0]);
  for (const p of [a, b]) v.cyl(0.028, 0.06, [p[0], H - 0.005, p[2]], MAT.blackPlastic, { seg: 12 });
  const g = v.finish();
  g.userData.eye = 0.4;
  return g;
}
