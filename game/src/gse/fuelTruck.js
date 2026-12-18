// Rigid aircraft refueller on a cab-over chassis (Garsite / Rampmaster / Esterer style): a red cab, an
// elliptical white aluminium tank (wider than tall) with dished ends and baffle bands, a top walkway with
// fold-up handrails and a rear ladder, and a rear equipment cabinet whose roll-up shutter is half open on one
// side to show the hose reel, filter vessel and meters. Hazard placards (UN 1863, class 3) and JET A-1 titles.
import * as THREE from 'three';
import { Vehicle, truckCab, chassis, MAT, paint, lettering, decalMaterial } from './kit.js';

const RED = '#c8432e', WHITE = '#eef0ee', YELLOW = '#f2c018';

// Elliptical tank cross-section: half-width A (z), half-height B (y), centred at height Y
const A = 1.2, B = 0.8, Y = 1.92;

function ellipticalShell(v, x0, x1, mat, grow = 0) {
  const g = new THREE.CylinderGeometry(B + grow, B + grow, x1 - x0, 48, 1, true);
  g.rotateZ(-Math.PI / 2);
  v.add(g, mat, [(x0 + x1) / 2, Y, 0], [0, 0, 0], [1, 1, A / B]);
}
function dishedEnd(v, x, dir, mat) {
  // Half ellipsoid with a knuckle: a squashed hemisphere facing `dir` (+1 front, -1 rear)
  const g = new THREE.SphereGeometry(B, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  g.rotateZ(-dir * Math.PI / 2);
  v.add(g, mat, [x, Y, 0], [0, 0, 0], [0.3, 1, A / B]);
}
// A decal bent to follow the tank's elliptical side, so lettering sits on the skin
function tankDecal(v, material, w, h, x, yc, side) {
  const g = new THREE.PlaneGeometry(w, h, 1, 12), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = yc + p.getY(i) - Y, z = A * Math.sqrt(Math.max(0, 1 - (y / B) ** 2)) + 0.006;
    p.setXYZ(i, p.getX(i), p.getY(i), z);
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, material);
  m.position.set(x, yc, 0); if (side < 0) m.rotation.y = Math.PI;
  m.renderOrder = 2; m.name = 'Vehicle lettering'; v.extra.push(m);
}
let placards = null;
function placardMaterials() {
  if (placards) return placards;
  const un = decalMaterial(256, 192, (g, w, h) => {
    g.fillStyle = '#111'; g.fillRect(0, 0, w, h); g.fillStyle = '#f07a12'; g.fillRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#111'; g.fillRect(8, h / 2 - 4, w - 16, 8);
    g.font = '800 70px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('30', w / 2, h * 0.27 + 4); g.fillText('1863', w / 2, h * 0.73 + 4);
  });
  const flame = decalMaterial(256, 256, (g, w, h) => {
    g.translate(w / 2, h / 2); g.rotate(Math.PI / 4);
    g.fillStyle = '#fff'; g.fillRect(-86, -86, 172, 172); g.fillStyle = '#d4202a'; g.fillRect(-80, -80, 160, 160);
    g.strokeStyle = '#111'; g.lineWidth = 3; g.strokeRect(-72, -72, 144, 144);
    g.rotate(-Math.PI / 4); g.fillStyle = '#111';
    g.beginPath(); g.moveTo(0, -60); g.bezierCurveTo(26, -30, 30, -6, 22, 10); g.bezierCurveTo(16, 0, 10, -6, 8, -14);
    g.bezierCurveTo(6, 4, -8, 6, -6, -24); g.bezierCurveTo(-26, -4, -28, 12, -22, 22); g.lineTo(22, 22); g.closePath(); g.fill();
    g.fillRect(-28, 26, 56, 5);
    g.font = '800 30px Arial, sans-serif'; g.textAlign = 'center'; g.fillText('3', 0, 80);
  });
  const jet = lettering('JET A-1', { color: '#c8432e', size: 150, weight: 900, w: 1024, h: 200 });
  const fleet = lettering('EV AIR  FUELLING SERVICES', { color: '#13294f', size: 64, weight: 700, w: 1024, h: 110 });
  const noSmoke = lettering('NO SMOKING  ·  NO NAKED FLAMES WITHIN 15 m', { color: '#c8432e', size: 38, weight: 700, w: 1024, h: 80 });
  const unit = lettering('F-07', { color: '#ffffff', size: 120, weight: 800, w: 400, h: 160 });
  return (placards = { un, flame, jet, fleet, noSmoke, unit });
}

export function buildFuelTruck() {
  const v = new Vehicle('fuelTruck');
  const red = paint(RED), white = paint(WHITE, { rough: 0.32 }), yellow = paint(YELLOW, { rough: 0.45 });
  const P = placardMaterials();
  const W = 2.4, tx0 = -2.6, tx1 = 0.95; // tank cylinder from tx0 to tx1

  chassis(v, -3.75, 3.1, { y: 0.8, width: 1.0 });
  truckCab(v, 1.4, RED, { len: 1.9, width: W });

  // Wheels: steer axle under the cab, dual-tyre drive axle under the tank
  for (const z of [-1.03, 1.03]) { v.wheel(2.55, z, { r: 0.5, w: 0.32 }); v.wheel(-1.75, z, { r: 0.5, w: 0.3, dual: true }); }
  v.arches(2.55, 0.5, 1.2);
  // Rear mudguards: flat black wings over the duals with rubber flaps behind
  for (const s of [-1, 1]) {
    v.box([1.35, 0.05, 0.72], [-1.75, 1.12, s * 0.98], MAT.blackPlastic, { r: 0.02 });
    v.box([0.03, 0.5, 0.62], [-2.45, 0.6, s * 0.98], MAT.rubber, { r: 0.01 });
  }

  // Tank on cradles
  ellipticalShell(v, tx0, tx1, white);
  dishedEnd(v, tx1, 1, white); dishedEnd(v, tx0, -1, white);
  for (const x of [tx0 + 0.12, tx1 - 0.12]) ellipticalShell(v, x - 0.04, x + 0.04, red, 0.012); // red baffle bands
  for (const x of [tx0 + 0.35, -0.2, tx1 - 0.35]) v.box([0.22, 0.35, 1.5], [x, Y - B + 0.02, 0], MAT.chassis, { r: 0.02 }); // cradles
  v.box([tx1 - tx0 + 0.3, 0.12, 1.12], [(tx0 + tx1) / 2, 0.98, 0], MAT.chassis, { r: 0.015 }); // subframe
  // Reflective conspicuity stripe along the lower tank, and a thin red coach line above it
  for (const s of [-1, 1]) {
    const y = Y - 0.36, z = A * Math.sqrt(1 - ((y - Y) / B) ** 2);
    v.box([tx1 - tx0 - 0.3, 0.05, 0.01], [(tx0 + tx1) / 2, y, s * (z + 0.002)], MAT.reflectiveRed, { r: 0 });
  }

  // Top walkway: diamond plate on brackets, two manway domes, vent valves, and fold-up handrails (raised)
  const topY = Y + B;
  v.box([tx1 - tx0 + 0.2, 0.04, 0.55], [(tx0 + tx1) / 2, topY + 0.07, 0], MAT.treadPlate, { r: 0.008 });
  for (const x of [tx0 + 0.2, -0.85, tx1 - 0.1]) v.box([0.05, 0.08, 0.5], [x, topY + 0.02, 0], MAT.chassis, { r: 0 });
  for (const x of [-1.6, 0.1]) {
    v.cyl(0.26, 0.14, [x, topY + 0.15, 0.48], MAT.steel, { seg: 24 });
    v.cyl(0.28, 0.04, [x, topY + 0.24, 0.48], MAT.steel, { seg: 24 });
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; v.cyl(0.02, 0.05, [x + Math.cos(a) * 0.24, topY + 0.27, 0.48 + Math.sin(a) * 0.24], MAT.chrome, { seg: 6 }); }
  }
  v.cyl(0.05, 0.22, [-0.75, topY + 0.18, -0.45], MAT.steel, { seg: 10 }); v.cyl(0.08, 0.06, [-0.75, topY + 0.32, -0.45], MAT.blackPlastic, { seg: 12 });
  for (const s of [-1, 1]) {
    const z = s * 0.34, xs = [tx0 + 0.1, -1.6, -0.3, tx1 - 0.05];
    for (const x of xs) v.box([0.04, 0.62, 0.04], [x, topY + 0.4, z], yellow, { r: 0.01 });
    v.rail([[xs[0], topY + 0.71, z], [xs[3], topY + 0.71, z]], 0.022, yellow);
    v.rail([[xs[0], topY + 0.42, z], [xs[3], topY + 0.42, z]], 0.016, yellow);
  }

  // Rear equipment cabinet (white, aluminium roll-up shutters on both sides) with a hydrant deck on top
  const cx0 = -3.8, cx1 = -2.95, cy0 = 0.62, cy1 = 2.25;
  v.profile([[cx0, cy0, 0.04], [cx1, cy0, 0.04], [cx1, cy1, 0.06], [cx0, cy1, 0.08]], W, white, { bevel: 0.03 });
  for (const s of [-1, 1]) {
    const zf = s * (W / 2 + 0.006), open = s > 0 ? 0.5 : 1; // +z side shutter half rolled up
    const sx0 = cx0 + 0.08, sx1 = cx1 - 0.08, sy1 = cy1 - 0.12, sy0 = sy1 - (sy1 - cy0 - 0.12) * open;
    v.box([sx1 - sx0 + 0.04, 0.12, 0.05], [(sx0 + sx1) / 2, sy1 + 0.04, zf], MAT.steel, { r: 0.02 }); // roller housing
    for (let y = sy1 - 0.035; y > sy0; y -= 0.07) v.box([sx1 - sx0, 0.062, 0.018], [(sx0 + sx1) / 2, y, zf], MAT.steel, { r: 0 });
    v.box([sx1 - sx0, 0.05, 0.03], [(sx0 + sx1) / 2, sy0 + 0.02, zf + s * 0.008], MAT.chrome, { r: 0.01 }); // bottom bar
    if (open < 1) {
      // Inside: dark cavity, a hose reel with black hose, a filter vessel and a meter head
      const cyc = (sy0 + cy0 + 0.1) / 2, ch = sy0 - cy0 - 0.1;
      v.box([sx1 - sx0, ch, 0.01], [(sx0 + sx1) / 2, cyc, s * (W / 2 + 0.002)], MAT.blackPlastic, { r: 0 });
      // hose reel: flanges and a coil of black hose, standing slightly proud of the opening
      const rx = cx0 + 0.3, ry = cy0 + 0.05 + ch / 2, rz = s * (W / 2 + 0.01);
      for (const dz of [-0.06, 0.06]) v.cyl(0.25, 0.015, [rx, ry, rz + dz], MAT.chassis, { axis: 'z', seg: 24 });
      v.cyl(0.21, 0.11, [rx, ry, rz], MAT.rubber, { axis: 'z', seg: 24 });
      v.cyl(0.05, 0.16, [rx, ry, rz], MAT.steel, { axis: 'z', seg: 10 });
      // filter vessel with a gauge, and a meter head
      v.cyl(0.08, ch - 0.1, [cx1 - 0.2, cyc, s * (W / 2 - 0.02)], MAT.steel, { seg: 14 });
      v.cyl(0.035, 0.02, [cx1 - 0.2, cyc + 0.15, s * (W / 2 + 0.065)], MAT.chrome, { axis: 'z', seg: 12 });
    }
  }
  // Rear face: tail lights, reflective chevrons, ladder to the deck, extinguisher locker, underrun bar
  for (const s of [-1, 1]) {
    v.box([0.03, 0.14, 0.24], [cx0 - 0.03, 0.82, s * 0.98], MAT.tailLight, { r: 0.02 });
    v.box([0.03, 0.08, 0.12], [cx0 - 0.03, 0.82, s * 0.78], MAT.amberLens, { r: 0.015 });
  }
  v.box([0.04, 0.3, W - 0.3], [cx0 - 0.03, 1.2, 0], MAT.hazard, { r: 0 });
  v.box([0.14, 0.14, 2.1], [cx0 - 0.1, 0.48, 0], MAT.hazard, { r: 0.03 });
  for (const s of [-1, 1]) v.box([0.08, 0.3, 0.08], [cx0 - 0.05, 0.6, s * 0.7], MAT.chassis, { r: 0 });
  v.decal(P.un, [0.4, 0.3], [cx0 - 0.055, 1.75, 0.45], 1, [0, -Math.PI / 2, 0]);
  v.decal(P.flame, [0.38, 0.38], [cx0 - 0.055, 1.75, -0.35], 1, [0, -Math.PI / 2, 0]);
  // Ladder up the rear of the tank to the walkway
  for (const z of [-0.85, -0.45]) v.rail([[cx1 + 0.05, cy1, z], [cx1 + 0.12, topY + 0.15, z], [cx1 + 0.12, topY + 0.45, z]], 0.02, MAT.steel);
  for (let y = cy1 + 0.25; y < topY + 0.1; y += 0.28) v.cyl(0.015, 0.4, [cx1 + 0.1, y, -0.65], MAT.steel, { axis: 'z', seg: 6 });
  // Hydrant deck on the cabinet roof with a fold-up guard rail
  v.box([cx1 - cx0 + 0.15, 0.05, W - 0.1], [(cx0 + cx1) / 2, cy1 + 0.08, 0], MAT.treadPlate, { r: 0.01 });
  for (const s of [-1, 1]) {
    for (const x of [cx0 + 0.05, cx1 - 0.05]) v.box([0.04, 0.9, 0.04], [x, cy1 + 0.55, s * (W / 2 - 0.08)], yellow, { r: 0.01 });
    v.rail([[cx0 + 0.05, cy1 + 1.0, s * (W / 2 - 0.08)], [cx1 - 0.05, cy1 + 1.0, s * (W / 2 - 0.08)]], 0.022, yellow);
  }
  v.rail([[cx0 + 0.05, cy1 + 1.0, -(W / 2 - 0.08)], [cx0 + 0.05, cy1 + 1.0, W / 2 - 0.08]], 0.022, yellow);
  v.box([0.05, 0.15, W - 0.2], [cx0 + 0.05, cy1 + 0.18, 0], MAT.hazard, { r: 0 });

  // Between the cab and the tank: pump/PTO housing, exhaust stack, and a fire extinguisher on each side
  v.box([0.35, 1.0, 1.6], [1.18, 1.45, 0], MAT.chassis, { r: 0.04 });
  v.cyl(0.07, 1.3, [1.22, 2.55, -0.95], MAT.chrome, { seg: 14 });
  v.cyl(0.09, 0.4, [1.22, 2.2, -0.95], MAT.steel, { seg: 14 });
  for (const s of [-1, 1]) {
    v.cyl(0.09, 0.55, [1.15, 1.35, s * 1.02], paint('#c41e1e', { rough: 0.3 }), { seg: 16 });
    v.sphere(0.09, [1.15, 1.62, s * 1.02], paint('#c41e1e', { rough: 0.3 }), { seg: 12 });
    v.box([0.06, 0.12, 0.05], [1.15, 1.72, s * 1.02], MAT.blackPlastic, { r: 0.01 });
    v.box([0.24, 0.04, 0.24], [1.15, 1.06, s * 1.02], MAT.chassis, { r: 0.01 });
    // Aluminium side under-run guards and tool lockers between the axles
    for (const y of [0.55, 0.85]) v.box([2.2, 0.08, 0.04], [0.15, y, s * 1.14], MAT.steel, { r: 0.012 });
    v.box([0.9, 0.5, 0.36], [-0.5, 1.22, s * 0.95], white, { r: 0.03 });
    v.box([0.04, 0.03, 0.12], [-0.5, 1.4, s * 1.13], MAT.chrome, { r: 0.008 });
    // Earth (static) reel and grounding cable coiled by the cabinet
    v.cyl(0.14, 0.08, [-2.75, 1.0, s * 1.08], yellow, { axis: 'z', seg: 18 });
    v.cyl(0.11, 0.09, [-2.75, 1.0, s * 1.1], paint('#2b7a3a'), { axis: 'z', seg: 18 });
  }
  // Delivery hose from the cabinet, slung along the side to a nozzle parked in a holster
  v.rail([[cx1 - 0.05, 0.9, 1.22], [-2.3, 0.72, 1.24], [-1.0, 0.7, 1.24], [-0.4, 0.95, 1.22]], 0.04, MAT.rubber, { bend: 0.4 });
  v.box([0.18, 0.12, 0.1], [-0.33, 1.0, 1.21], MAT.steel, { r: 0.02 });

  // Lettering and placards on both sides
  for (const s of [-1, 1]) {
    tankDecal(v, P.jet, 2.3, 0.45, -0.85, Y + 0.12, s);
    tankDecal(v, P.fleet, 2.2, 0.24, -0.85, Y - 0.2, s);
    tankDecal(v, P.noSmoke, 2.0, 0.16, -0.85, Y + 0.45, s);
    const zc = s * (W / 2 + 0.012);
    v.decal(P.un, [0.34, 0.25], [(cx0 + cx1) / 2, 2.05, zc], s);
    v.decal(P.flame, [0.32, 0.32], [tx1 - 0.15, Y + 0.05, s * (A * 0.995 + 0.01)], s);
    v.decal(P.unit, [0.5, 0.2], [2.95, 2.3, s * (W / 2 + 0.012)], s);
  }

  const g = v.finish(); g.userData.eye = Y; return g;
}
