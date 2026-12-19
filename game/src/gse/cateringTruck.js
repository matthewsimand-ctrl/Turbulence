// Hi-lift catering truck: a cab-over chassis carrying an insulated box body on a scissor lift, raised to a
// cabin door. Modelled on typical airline catering hi-loaders: white panel body with an orange stripe and
// CATERING titles, a front service platform with a bridge plate and folding handrails, a rear roll-up door,
// twin scissor stacks with hydraulic rams, and four stabiliser legs down on the apron.
import { Vehicle, truckCab, chassis, MAT, paint, lettering, decalMaterial } from './kit.js';

const WHITE = '#f4f4f1', ORANGE = '#ef7a1f', YELLOW = '#f2c018', NAVY = '#13294f';
export const CATERING_LIFT = 3.2; // body floor height above the apron

let decals = null;
function decalSet() {
  if (decals) return decals;
  const word = lettering('CATERING', { color: '#e2620f', size: 150, weight: 900, w: 1024, h: 200 });
  const fleet = decalMaterial(1024, 200, (g, w, h) => {
    g.fillStyle = NAVY; g.font = 'italic 800 110px "Segoe UI", Arial, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left';
    g.fillText('EV AIR', 20, h / 2 + 4);
    g.fillStyle = '#f3b234'; g.fillRect(24, h - 34, 360, 12);
    g.fillStyle = '#3a4352'; g.font = '600 46px "Segoe UI", Arial, sans-serif'; g.fillText('INFLIGHT SERVICES', 430, h / 2 + 6);
  });
  const unit = lettering('C-12', { color: NAVY, size: 120, weight: 800, w: 400, h: 160 });
  const warn = lettering('DANGER  ·  KEEP CLEAR OF LIFT', { color: '#c8432e', size: 54, weight: 800, w: 1024, h: 90 });
  const maxload = lettering('MAX LOAD 4500 kg', { color: '#2b3446', size: 60, weight: 700, w: 700, h: 90 });
  return (decals = { word, fleet, unit, warn, maxload });
}

export function buildCateringTruck() {
  const v = new Vehicle('cateringTruck');
  const white = paint(WHITE, { rough: 0.34 }), orange = paint(ORANGE), yellow = paint(YELLOW, { rough: 0.45 });
  const navy = paint(NAVY, { rough: 0.36 });
  const liftGrey = paint('#b9bec4', { rough: 0.45, metal: 0.35 });
  const D = decalSet();
  const W = 2.45, lift = CATERING_LIFT;

  chassis(v, -3.8, 3.1, { y: 0.8, width: 1.0 });
  truckCab(v, 1.4, WHITE, { len: 1.9, width: 2.4 });
  // Orange band across the cab under the windows, cleanly proud of cab side faces (±1.20)
  for (const s of [-1, 1]) v.box([1.5, 0.12, 0.016], [2.3, 1.55, s * 1.216], orange, { r: 0 });
  for (const z of [-1.03, 1.03]) { v.wheel(2.55, z, { r: 0.5, w: 0.32 }); v.wheel(-1.7, z, { r: 0.5, w: 0.3, dual: true }); }
  v.arches(2.55, 0.5, 1.2);
  for (const s of [-1, 1]) {
    v.box([1.35, 0.05, 0.72], [-1.7, 1.12, s * 0.98], MAT.blackPlastic, { r: 0.02 });
    v.box([0.03, 0.5, 0.62], [-2.4, 0.6, s * 0.98], MAT.rubber, { r: 0.01 });
    for (const y of [0.55, 0.85]) v.box([1.9, 0.08, 0.04], [0.35, y, s * 1.14], MAT.steel, { r: 0.012 });
  }

  // Lower lift frame on the chassis, with the hydraulic tank and valve block
  const by0 = 1.05, by1 = 1.22, bx0 = -3.75, bx1 = 1.2;
  v.box([bx1 - bx0, by1 - by0, 2.2], [(bx0 + bx1) / 2, (by0 + by1) / 2, 0], MAT.chassis, { r: 0.02 });
  for (const s of [-1, 1]) v.box([bx1 - bx0, 0.06, 0.08], [(bx0 + bx1) / 2, by1 + 0.03, s * 1.05], MAT.steel, { r: 0 }); // guide rails
  v.box([0.8, 0.5, 0.45], [0.2, 0.85, 0.78], MAT.chassis, { r: 0.04 });
  v.box([0.6, 0.35, 0.3], [0.2, 0.82, -0.85], paint('#2b3446'), { r: 0.04 });

  // Upper body frame (sub-floor) at the lifted height
  const fy1 = lift, fy0 = lift - 0.22, fx0 = -3.85, fx1 = 0.95;
  v.box([fx1 - fx0, fy1 - fy0, 2.3], [(fx0 + fx1) / 2, (fy0 + fy1) / 2, 0], MAT.chassis, { r: 0.02 });
  for (const s of [-1, 1]) v.box([fx1 - fx0, 0.06, 0.08], [(fx0 + fx1) / 2, fy0 - 0.03, s * 1.05], MAT.steel, { r: 0 });

  // Twin scissor stacks: two stages of crossed flat arms, pinned at the ends and centres, cross tubes between
  const n = 2, x0 = -3.5, x1 = 0.75, ya = by1 + 0.06, yb = fy0 - 0.06, stage = (yb - ya) / n;
  for (let k = 0; k < n; k++) {
    const yl = ya + stage * k, yh = yl + stage;
    for (const z of [-1.0, 1.0]) {
      for (const [p, q] of [[[x0, yl], [x1, yh]], [[x0, yh], [x1, yl]]]) {
        const ang = Math.atan2(q[1] - p[1], q[0] - p[0]), len = Math.hypot(q[0] - p[0], q[1] - p[1]);
        v.box([len + 0.12, 0.16, 0.06], [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, z + Math.sign(ang) * 0.038], liftGrey, { r: 0.02, rot: [0, 0, ang] });
      }
      v.cyl(0.06, 0.2, [(x0 + x1) / 2, (yl + yh) / 2, z], MAT.chrome, { axis: 'z', seg: 12 });
      for (const x of [x0, x1]) for (const y of [yl, yh]) v.cyl(0.05, 0.18, [x, y, z], MAT.chassis, { axis: 'z', seg: 10 });
    }
    v.cyl(0.045, 2.0, [(x0 + x1) / 2, (yl + yh) / 2, 0], liftGrey, { axis: 'z', seg: 10 });
    for (const x of [x0, x1]) v.cyl(0.04, 2.0, [x, yh, 0], liftGrey, { axis: 'z', seg: 10 });
  }
  // Lift rams pushing the first stage up, and hydraulic hoses running up an arm
  for (const z of [-0.45, 0.45]) v.ram([x0 + 0.4, by1 + 0.1, z], [(x0 + x1) / 2 - 0.2, ya + stage * 0.95, z], paint('#2b3446'), 0.075);
  v.rail([[0.2, 1.1, 0.6], [0.5, ya + 0.2, 0.92], [x1 - 0.2, ya + stage * 1.6, 0.92], [x1 - 0.2, yb - 0.1, 0.92]], 0.018, MAT.rubber, { bend: 0.3 });

  // Stabiliser legs at the body's four corners, feet down on the apron
  for (const x of [-3.5, 0.9]) for (const s of [-1, 1]) {
    v.box([0.14, 0.9, 0.14], [x, 0.75, s * 1.18], yellow, { r: 0.02 });
    v.cyl(0.045, 0.5, [x, 0.25, s * 1.18], MAT.chrome, { seg: 10 });
    v.cyl(0.16, 0.06, [x, 0.03, s * 1.18], MAT.chassis, { seg: 16 });
    v.box([0.24, 0.1, 0.3], [x, 1.1, s * 1.08], MAT.chassis, { r: 0.01 });
  }

  // Insulated box body: rounded aluminium-framed panels, stepped livery stripes with zero overlap, roof marker lights
  const bh = 2.35, top = lift + bh;
  v.profile([[fx0, lift, 0.05], [fx1, lift, 0.05], [fx1, top, 0.1], [fx0, top, 0.1]], W, white, { bevel: 0.05 });
  const zWall = W / 2; // exact flat outer wall face of the extruded body (±1.225)
  for (const s of [-1, 1]) {
    // Structural corner posts and top extrusion cleanly seated proud of wall
    for (const x of [fx0 + 0.04, fx1 - 0.04]) v.box([0.075, bh - 0.14, 0.032], [x, lift + bh / 2, s * (zWall + 0.008)], MAT.steel, { r: 0.01 });
    v.box([fx1 - fx0 - 0.14, 0.065, 0.03], [(fx0 + fx1) / 2, top - 0.03, s * (zWall + 0.008)], MAT.steel, { r: 0.01 });
    // Panel seam lines (layer 1: +0.006 to +0.014 past wall)
    for (const x of [-2.65, -1.45, -0.25]) v.box([0.016, bh - 0.22, 0.008], [x, lift + bh / 2, s * (zWall + 0.010)], paint('#c5c9cc'), { r: 0 });
    // Livery stripes (layer 2: +0.015 to +0.027 past wall, clear of seams)
    v.box([fx1 - fx0 - 0.22, 0.14, 0.012], [(fx0 + fx1) / 2, lift + 0.14, s * (zWall + 0.021)], navy, { r: 0 });
    v.box([fx1 - fx0 - 0.22, 0.28, 0.012], [(fx0 + fx1) / 2, lift + 0.37, s * (zWall + 0.021)], orange, { r: 0 });
    v.box([fx1 - fx0 - 0.22, 0.04, 0.012], [(fx0 + fx1) / 2, lift + 0.58, s * (zWall + 0.021)], orange, { r: 0 });
    v.box([fx1 - fx0 - 0.22, 0.042, 0.010], [(fx0 + fx1) / 2, lift + 0.04, s * (zWall + 0.022)], MAT.reflectiveWhite, { r: 0 });
    // Amber side markers along the bottom rail
    for (const x of [-3.4, -1.45, 0.5]) v.box([0.09, 0.04, 0.02], [x, lift + 0.04, s * (zWall + 0.036)], MAT.amberLens, { r: 0.008 });
  }
  for (const z of [-0.9, 0.9]) for (const x of [fx0 + 0.15, fx1 - 0.15]) v.box([0.08, 0.04, 0.06], [x, top + 0.02, z], MAT.amberLens, { r: 0.012 });
  v.box([0.6, 0.18, 0.6], [-1.6, top + 0.09, 0], paint('#d9dbd8'), { r: 0.05 }); // roof refrigeration unit
  for (let i = 0; i < 4; i++) v.box([0.5, 0.012, 0.03], [-1.6, top + 0.185, -0.2 + i * 0.13], MAT.blackPlastic, { r: 0 });

  // Rear: roll-up door with a handle, hinged ladder and tail lights
  const rx = fx0 - 0.05;
  v.box([0.05, bh - 0.3, W - 0.4], [rx + 0.02, lift + bh / 2 - 0.05, 0], MAT.steel, { r: 0.02 });
  for (let y = lift + 0.2; y < top - 0.25; y += 0.13) v.box([0.014, 0.012, W - 0.42], [rx - 0.012, y, 0], MAT.chassis, { r: 0 });
  v.box([0.04, 0.05, 0.35], [rx - 0.026, lift + 0.32, 0], MAT.chrome, { r: 0.015 });
  for (const s of [-1, 1]) {
    v.box([0.03, 0.16, 0.12], [fx0 - 0.065, lift + 0.2, s * 1.05], MAT.tailLight, { r: 0.02 });
    v.box([0.03, 0.14, 0.24], [-3.82, 0.82, s * 0.98], MAT.tailLight, { r: 0.02 });
  }
  v.box([0.14, 0.14, 2.1], [-3.9, 0.48, 0], MAT.hazard, { r: 0.03 });

  // Front service platform with bridge: diamond plate deck over the cab roof, folding yellow handrails,
  // a rubber-bumpered bridge plate that meets the aircraft door sill, and a front door into the body.
  const px0 = fx1, px1 = 2.35, py = lift;
  v.box([px1 - px0, 0.1, W], [(px0 + px1) / 2, py - 0.05, 0], MAT.chassis, { r: 0.02 });
  v.box([px1 - px0, 0.04, W - 0.04], [(px0 + px1) / 2, py + 0.02, 0], MAT.treadPlate, { r: 0.008 });
  v.box([0.35, 0.05, W - 0.4], [px1 + 0.17, py + 0.01, 0], MAT.treadPlate, { r: 0.01 }); // bridge plate
  v.box([0.12, 0.18, W - 0.3], [px1 + 0.38, py - 0.02, 0], MAT.rubber, { r: 0.05 });     // door bumper
  v.box([px1 - px0, 0.1, 0.016], [(px0 + px1) / 2, py - 0.05, zWall + 0.014], MAT.hazard, { r: 0 });
  v.box([px1 - px0, 0.1, 0.016], [(px0 + px1) / 2, py - 0.05, -(zWall + 0.014)], MAT.hazard, { r: 0 });
  for (const s of [-1, 1]) {
    const z = s * (W / 2 - 0.06);
    for (const x of [px0 + 0.1, (px0 + px1) / 2, px1 - 0.06]) v.box([0.045, 1.05, 0.045], [x, py + 0.55, z], yellow, { r: 0.012 });
    v.rail([[px0 + 0.1, py + 1.08, z], [px1 - 0.06, py + 1.08, z], [px1 + 0.25, py + 1.0, z + s * 0.02]], 0.024, yellow, { bend: 0.1 });
    v.rail([[px0 + 0.1, py + 0.58, z], [px1 - 0.06, py + 0.58, z]], 0.018, yellow);
    // platform support struts down to the body frame
    v.strut([px1 - 0.15, py - 0.1, s * 0.9], [px0 + 0.04, fy0 + 0.04, s * 0.9], 0.04, MAT.chassis);
  }
  // Front of body: door with window and handle
  v.box([0.04, 1.95, 0.95], [fx1 + 0.05, lift + 1.02, 0.55], MAT.steel, { r: 0.02 });
  v.box([0.03, 0.4, 0.55], [fx1 + 0.075, lift + 1.5, 0.55], MAT.glass, { r: 0.02 });
  v.box([0.05, 0.04, 0.16], [fx1 + 0.08, lift + 1.0, 0.2], MAT.chrome, { r: 0.012 });
  // Floodlight above the door
  v.box([0.12, 0.08, 0.22], [fx1 + 0.09, top - 0.12, -0.6], MAT.blackPlastic, { r: 0.02 });
  v.box([0.02, 0.06, 0.18], [fx1 + 0.155, top - 0.12, -0.6], MAT.headlight, { r: 0.01 });

  // Lettering on both sides (layer 3: cleanly proud of seams and stripes)
  const zs = zWall + 0.032;
  v.decals(D.word, [2.9, 0.57], -1.45, lift + 1.5, zs);
  v.decals(D.fleet, [1.9, 0.37], -2.35, lift + 0.92, zs);
  v.decals(D.maxload, [0.7, 0.09], 0.38, lift + 0.92, zs);
  v.decals(D.unit, [0.5, 0.2], 2.95, 2.3, 1.228);
  v.decals(D.warn, [1.4, 0.13], -1.3, by0 + 0.085, 1.132);

  const g = v.finish(); g.userData.eye = lift + bh / 2; return g;
}
