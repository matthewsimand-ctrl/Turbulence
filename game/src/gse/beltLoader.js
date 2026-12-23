// Self-propelled belt loader, modelled on the common airport type (TLD NBL / Charlotte style): a low yellow
// chassis on four small wheels, an open operator station at the rear beside the boom, and a long cleated
// conveyor boom raised on hydraulic rams toward the aircraft's hold door at the front (+x).
import * as THREE from 'three';
import { Vehicle, MAT, paint, beacon, lettering } from './kit.js';

const YELLOW = '#e8b21c';

export function buildBeltLoader() {
  const v = new Vehicle('belt loader');
  const body = paint(YELLOW), dark = paint('#3a3d42', { rough: 0.5, clearcoat: 0.2 });

  // ---------------- Chassis and body ----------------
  const W = 1.9, x0 = -3.25, x1 = 3.05;
  v.plan([[x0, -W / 2, 0.12], [x1, -W / 2, 0.18], [x1, W / 2, 0.18], [x0, W / 2, 0.12]], 0.32, 0.72, body, { bevel: 0.035 });
  // Engine hood at the front, under the high end of the boom: sloped nose, louvres on both sides
  v.profile([[1.25, 0.7, 0.02], [x1 - 0.02, 0.7, 0.04], [x1 - 0.04, 0.98, 0.1], [x1 - 0.45, 1.18, 0.16], [1.35, 1.2, 0.08]], 1.78, body, { bevel: 0.04 });
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) v.box([0.05, 0.22, 0.02], [1.5 + i * 0.1, 0.95, s * 0.905], MAT.blackPlastic, { r: 0.008 });
    // side skirt line and a reflective strip along the deck edge
    v.box([x1 - x0 - 0.5, 0.05, 0.02], [(x0 + x1) / 2, 0.42, s * (W / 2 + 0.03)], MAT.reflectiveWhite, { r: 0.008 });
  }
  // Hydraulic power pack under the boom: oil tank with filler cap and filter, plus a battery box
  v.box([1.5, 0.3, 0.8], [0.15, 0.87, 0.3], body, { r: 0.05 });
  v.cyl(0.06, 0.05, [0.5, 1.04, 0.3], MAT.blackPlastic, { seg: 14 });
  v.cyl(0.07, 0.22, [-0.25, 1.12, 0.45], MAT.blackPlastic, { seg: 14 });
  v.box([0.7, 0.24, 0.5], [0.2, 0.84, -0.55], dark, { r: 0.03 });
  for (const z of [-0.68, -0.42]) v.cyl(0.025, 0.03, [0.35, 0.98, z], MAT.tailLight, { seg: 8 });
  // Rear deck tread plate (operator station floor)
  v.box([1.95, 0.025, 0.86], [-2.05, 0.735, -0.47], MAT.treadPlate, { r: 0.006 });
  // Bumpers: black rubber blocks at the front, hazard-striped rear beam with a tow eye
  for (const s of [-1, 1]) v.box([0.14, 0.22, 0.34], [x1 + 0.06, 0.55, s * 0.62], MAT.rubber, { r: 0.04 });
  v.box([0.04, 0.16, 1.1], [x1 + 0.005, 0.55, 0], MAT.hazard, { r: 0.01 });
  v.box([0.12, 0.2, W - 0.1], [x0 - 0.05, 0.47, 0], MAT.hazard, { r: 0.02 });
  v.box([0.16, 0.06, 0.14], [x0 - 0.16, 0.4, 0], MAT.chassis, { r: 0.02 });
  v.cyl(0.05, 0.08, [x0 - 0.22, 0.43, 0], MAT.chassis, { seg: 12 });
  // Lights: headlights in the nose, red tails at the rear, amber corner markers
  for (const s of [-1, 1]) {
    v.box([0.03, 0.09, 0.18], [x1 + 0.0, 0.86, s * 0.66], MAT.headlight, { r: 0.02 });
    v.box([0.03, 0.08, 0.14], [x0 - 0.115, 0.6, s * 0.72], MAT.tailLight, { r: 0.015 });
    v.box([0.06, 0.05, 0.03], [x1 - 0.12, 0.6, s * (W / 2 + 0.02)], MAT.amberLens, { r: 0.01 });
  }
  // Wheels: solid tyres on small rims, with black mudguards
  for (const x of [-2.35, 2.25]) {
    for (const z of [-0.8, 0.8]) v.wheel(x, z, { r: 0.33, w: 0.24, lugs: 6, rim: MAT.rimWhite });
    v.arches(x, 0.33, W / 2 + 0.02, { depth: 0.3, gap: 0.04 });
  }
  // Under-body: fuel tank and hydraulic tank boxes between the axles on the +z side, and a step on the -z side
  v.box([0.9, 0.34, 0.06], [-0.4, 0.5, W / 2 + 0.03], dark, { r: 0.03 });
  v.cyl(0.04, 0.03, [-0.6, 0.56, W / 2 + 0.07], MAT.chrome, { axis: 'z', seg: 12 });
  v.box([0.5, 0.035, 0.22], [-1.55, 0.3, -(W / 2 - 0.05)], MAT.treadPlate, { r: 0.006 });

  // ---------------- Conveyor boom ----------------
  // Boom frame: s along the belt from its low rear end, h above the belt surface, z across the vehicle
  const O = [-3.55, 0.95], E = [3.6, 3.55], L = Math.hypot(E[0] - O[0], E[1] - O[1]), a = Math.atan2(E[1] - O[1], E[0] - O[0]);
  const zc = 0.3, BW = 0.92;
  const P = (s, h) => [O[0] + s * Math.cos(a) - h * Math.sin(a), O[1] + s * Math.sin(a) + h * Math.cos(a)];
  const bbox = (size, s, h, z, mat, r = 0.015) => { const [x, y] = P(s, h); return v.box(size, [x, y, z], mat, { r, rot: [0, 0, a] }); };
  const sAtX = x => (x - O[0]) / Math.cos(a);
  // Side channels (deep yellow C-sections) and a bottom pan
  for (const s of [-1, 1]) {
    bbox([L, 0.34, 0.07], L / 2, -0.12, zc + s * (BW / 2), body, 0.02);
    bbox([L - 0.2, 0.05, 0.05], L / 2, 0.06, zc + s * (BW / 2 - 0.02), body, 0.015); // top lip
    bbox([L - 0.4, 0.035, 0.012], L / 2, -0.21, zc + s * (BW / 2 + 0.04), MAT.reflectiveWhite, 0.004);
  }
  bbox([L - 0.1, 0.03, BW - 0.04], L / 2, -0.27, zc, dark, 0.01);
  // Black rubber belt over a bed, with raised cleats
  bbox([L - 0.12, 0.03, BW - 0.16], L / 2, -0.015, zc, MAT.belt, 0.012);
  for (let s = 0.35; s < L - 0.2; s += 0.42) bbox([0.035, 0.035, BW - 0.2], s, 0.012, zc, MAT.belt, 0.008);
  // End rollers
  for (const s of [0.08, L - 0.08]) { const [x, y] = P(s, -0.09); v.cyl(0.11, BW - 0.12, [x, y, zc], MAT.steel, { axis: 'z', seg: 18 }); }
  // Fold-down side rails: posts every 1.3 m along each side, with a continuous top rail
  for (const side of [-1, 1]) {
    const zr = zc + side * (BW / 2 - 0.01), top = [];
    for (let s = 0.7; s <= L - 0.5; s += (L - 1.2) / 5) {
      const [xb, yb] = P(s, 0.08), [xt, yt] = P(s, 0.58);
      v.strut([xb, yb, zr], [xt, yt, zr], 0.018, body, 8);
      v.box([0.07, 0.06, 0.06], [xb, yb, zr], MAT.chassis, { r: 0.01 });
      top.push([xt, yt, zr]);
    }
    v.rail(top, 0.022, body, { bend: 0.05 });
  }
  // Top end: rubber bumper pad and a small control box for the operator at the hold door
  { const [x, y] = P(L + 0.04, -0.1); v.box([0.12, 0.36, BW + 0.12], [x, y, zc], MAT.rubber, { r: 0.04, rot: [0, 0, a * 0.2] }); }
  bbox([0.36, 0.24, 0.16], L - 0.7, 0.2, zc - BW / 2 - 0.12, body, 0.03);
  { const [x, y] = P(L - 0.7, 0.33); v.box([0.06, 0.03, 0.03], [x - 0.05, y, zc - BW / 2 - 0.12], MAT.tailLight, { r: 0.01 }); v.box([0.06, 0.03, 0.03], [x + 0.07, y + 0.02, zc - BW / 2 - 0.12], MAT.headlight, { r: 0.01 }); }
  { const [x, y] = P(L - 0.25, -0.2); v.box([0.04, 0.12, 0.3], [x, y, zc + BW / 2 + 0.01], MAT.hazard, { r: 0.01, rot: [0, 0, a] }); v.box([0.04, 0.12, 0.3], [x, y, zc - BW / 2 - 0.01], MAT.hazard, { r: 0.01, rot: [0, 0, a] }); }
  // Rear pivot brackets on the chassis
  for (const s of [-1, 1]) {
    const [x, y] = P(0.35, -0.29);
    v.box([0.4, y - 0.68, 0.08], [x, (y + 0.7) / 2, zc + s * (BW / 2 - 0.08)], body, { r: 0.015 });
    v.cyl(0.05, 0.12, [x, y - 0.02, zc + s * (BW / 2 - 0.08)], MAT.chrome, { axis: 'z', seg: 10 });
  }
  // Front lift: a pair of painted lift arms and hydraulic rams from the chassis up to the boom
  const under = (x) => { const s = sAtX(x); return P(s, -0.29); };
  for (const s of [-1, 1]) {
    const z = zc + s * 0.3;
    const bf = under(2.35), br = under(-0.55);
    v.strut([1.55, 1.22, z], [bf[0], bf[1], z], 0.06, body, 12);
    v.ram([2.6, 1.22, z + s * 0.08], [under(1.75)[0], under(1.75)[1], z + s * 0.08], dark, 0.055);
    v.ram([-1.25, 0.75, z], [br[0], br[1], z], dark, 0.05);
    v.box([0.18, 0.12, 0.12], [bf[0], bf[1] - 0.02, z], MAT.chassis, { r: 0.02 });
  }
  // Hydraulic hoses along the boom
  { const a1 = P(0.6, -0.3), a2 = P(L - 1, -0.3); v.rail([[a1[0], a1[1], zc - 0.2], [a2[0], a2[1], zc - 0.2]], 0.014, MAT.blackPlastic); }

  // ---------------- Operator station (rear, -z side) ----------------
  const zs = -0.5;
  // Low guard wall along the outer edge and a console in front of the seat
  v.box([1.7, 0.36, 0.06], [-2.0, 0.92, -(W / 2 - 0.03)], body, { r: 0.025 });
  v.profile([[-1.35, 0.72, 0.02], [-1.02, 0.72, 0.02], [-1.02, 1.02, 0.04], [-1.22, 1.16, 0.05], [-1.35, 1.16, 0.02]], 0.7, body, { zc: zs, bevel: 0.025 });
  v.box([0.18, 0.02, 0.5], [-1.26, 1.17, zs], MAT.blackPlastic, { r: 0.005 });
  for (let i = 0; i < 3; i++) v.cyl(0.012, 0.03, [-1.28, 1.19, zs - 0.15 + i * 0.12], i === 1 ? MAT.tailLight : MAT.amberLens, { seg: 8 });
  // Steering column and wheel
  v.strut([-1.3, 0.95, zs], [-1.52, 1.32, zs], 0.03, MAT.blackPlastic, 10);
  { const g = new THREE.TorusGeometry(0.17, 0.018, 8, 24); v.add(g, MAT.blackPlastic, [-1.53, 1.33, zs], [0, Math.PI / 2, -0.95]); }
  { const g = new THREE.TorusGeometry(0.17, 0.008, 4, 3); v.add(g, MAT.blackPlastic, [-1.53, 1.33, zs], [0, Math.PI / 2, -0.95]); }
  // Seat: moulded cushion and backrest on a pedestal
  v.box([0.3, 0.2, 0.22], [-2.25, 0.84, zs], MAT.chassis, { r: 0.02 });
  v.box([0.48, 0.12, 0.5], [-2.2, 1.0, zs], MAT.blackPlastic, { r: 0.05 });
  v.box([0.12, 0.52, 0.48], [-2.48, 1.3, zs], MAT.blackPlastic, { r: 0.05, rot: [0, 0, -0.14] });
  v.box([0.08, 0.04, 0.46], [-2.45, 1.02, zs], MAT.chassis, { r: 0.01 });
  // Control levers on the side
  for (let i = 0; i < 3; i++) { v.strut([-1.75 + i * 0.1, 1.08, -0.86], [-1.75 + i * 0.1, 1.3, -0.84], 0.009, MAT.chrome, 6); v.sphere(0.022, [-1.75 + i * 0.1, 1.31, -0.84], i === 0 ? MAT.tailLight : MAT.blackPlastic, { seg: 8 }); }
  // Grab handle and beacon mast at the back of the station
  v.rail([[-2.95, 0.74, -0.88], [-2.95, 1.55, -0.88], [-2.75, 1.7, -0.88]], 0.02, body, { bend: 0.12 });
  v.strut([-3.05, 0.74, -0.25], [-3.05, 1.95, -0.25], 0.03, MAT.chassis, 10);
  beacon(v, [-3.05, 1.95, -0.25], 0.075);
  // Fleet number and maker-style lettering on the hood and boom
  const num = lettering('BL-07', { color: '#16181b', size: 130 });
  v.decals(num, [0.6, 0.12], 2.55, 0.92, 0.89 + 0.04);
  const ramp = lettering('V-AIR RAMP', { color: '#16181b', size: 110, italic: true });
  { const [x, y] = P(L * 0.52, -0.1); v.decal(ramp, [1.4, 0.18], [x, y, zc + BW / 2 + 0.04], 1, [0, 0, a]); v.decal(ramp, [1.4, 0.18], [x, y, zc - BW / 2 - 0.04], -1, [0, 0, -a]); }

  // ---------------- Suitcases riding up the belt ----------------
  const bag = (s, len, hgt, dep, color, dz = 0) => {
    const m = paint(color, { rough: 0.32, clearcoat: 0.4 });
    bbox([len, hgt, dep], s, hgt / 2 + 0.03, zc + dz, m, 0.05);
    // handle on top and a couple of ribs
    const [hx, hy] = P(s, hgt + 0.06);
    v.box([0.18, 0.03, 0.04], [hx, hy, zc + dz], MAT.blackPlastic, { r: 0.012, rot: [0, 0, a] });
    for (const k of [-0.28, 0.28]) bbox([0.025, hgt + 0.004, dep + 0.004], s + k * len, hgt / 2 + 0.03, zc + dz, m, 0.01);
  };
  bag(2.1, 0.72, 0.3, 0.5, '#b0332c', -0.04);
  bag(3.6, 0.6, 0.26, 0.44, '#2b3a5e', 0.06);
  bag(5.3, 0.66, 0.34, 0.48, '#2f6b4e', -0.02);

  const g = v.finish();
  g.userData.eye = 2.0;
  return g;
}
