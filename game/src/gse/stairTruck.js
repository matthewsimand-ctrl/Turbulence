// Self-propelled passenger boarding stairs on a cab-over truck chassis, after the TLD / Phoenix airside stair
// trucks: navy cab, white enclosed stair body with the airline's livery on its side panels, tread-plate steps
// with yellow nosings, tubular handrails, and a covered top platform with a rubber bumper, held up by
// telescopic columns and hydraulic rams, with stabiliser legs down at the back.
// Vehicle space: +x front, sides face ±z, ground y = 0. The stairs climb toward -x.
import * as THREE from 'three';
import { Vehicle, truckCab, chassis, MAT, paint, decalMaterial } from './kit.js';

const NAVY = '#13294f', WHITE = '#f2f2ee', GOLD = '#f3b234';

export function buildStairTruck() {
  const v = new Vehicle('Stair truck');
  const white = paint(WHITE), navy = paint(NAVY), gold = paint(GOLD, { rough: 0.35 });
  const yellow = paint('#f2c018', { rough: 0.5, clearcoat: 0.2 });

  // --- truck: chassis, cab, wheels, body skirts --------------------------------------------------------
  chassis(v, -3.6, 1.8, { width: 1.0 });
  truckCab(v, 1.5, NAVY);
  const FX = 2.55, RX = -1.75, WR = 0.5;
  for (const z of [-1.05, 1.05]) { v.wheel(FX, z, { r: WR, w: 0.32 }); v.wheel(RX, z, { r: WR, w: 0.3, dual: true }); }
  v.arches(FX, WR, 1.2);
  v.arches(RX, WR, 1.22, { depth: 0.66 });
  // Deck behind the cab, closed in by white side skirts with tool lockers (gap for the rear wheels)
  v.box([5.1, 0.08, 2.3], [-1.05, 1.0, 0], MAT.treadPlate, { r: 0.01 });
  for (const s of [-1, 1]) {
    for (const [x0, x1] of [[-1.1, 1.4], [-3.62, -2.42]]) {
      v.box([x1 - x0, 0.5, 0.06], [(x0 + x1) / 2, 0.73, s * 1.17], white, { r: 0.02 });
      v.box([x1 - x0, 0.06, 0.07], [(x0 + x1) / 2, 0.49, s * 1.17], navy, { r: 0.012 });
    }
    // locker doors: shut lines, recessed handles
    for (const x of [-0.6, 0.65]) {
      for (const dx of [-0.55, 0.55]) v.box([0.012, 0.38, 0.008], [x + dx, 0.75, s * 1.202], MAT.blackPlastic, { r: 0 });
      v.box([0.14, 0.04, 0.02], [x + 0.4, 0.86, s * 1.205], MAT.chrome, { r: 0.008 });
    }
    // rear light cluster and reflectors
    v.box([0.04, 0.12, 0.3], [-3.63, 0.72, s * 0.95], MAT.tailLight, { r: 0.02 });
    v.box([0.04, 0.07, 0.12], [-3.63, 0.72, s * 0.7], MAT.amberLens, { r: 0.015 });
    // mud flap behind the rear wheels
    v.box([0.02, 0.42, 0.62], [RX - 0.62, 0.44, s * 1.0], MAT.rubber, { r: 0.01 });
    // reflective conspicuity tape along the skirts
    v.box([2.6, 0.04, 0.008], [0.1, 0.6, s * 1.205], MAT.reflectiveRed, { r: 0 });
  }
  // rear under-run bar
  v.box([0.1, 0.12, 2.0], [-3.64, 0.42, 0], MAT.hazard, { r: 0.02 });
  for (const s of [-1, 1]) v.box([0.08, 0.3, 0.08], [-3.59, 0.57, s * 0.8], MAT.chassis, { r: 0.01 });

  // --- stair geometry --------------------------------------------------------------------------------
  const BX = 1.35, BY = 1.25, TX = -2.55, TY = 4.4;  // bottom nosing and top landing
  const N = 16, run = (BX - TX) / N, rise = (TY - BY) / N, ang = Math.atan2(TY - BY, BX - TX);
  const y = x => BY + (BX - x) * (TY - BY) / (BX - TX);
  const HW = 0.78; // half-width between the side panels

  // Treads: diamond plate with a yellow safety nosing, closed risers
  for (let i = 0; i < N; i++) {
    const xn = BX - i * run, yt = BY + (i + 1) * rise - rise;
    v.box([run + 0.02, 0.045, HW * 2 - 0.02], [xn - run / 2, yt + rise * 0.5, 0], MAT.treadPlate, { r: 0 });
    v.box([0.05, 0.05, HW * 2 - 0.04], [xn - 0.025, yt + rise * 0.5 + 0.004, 0], yellow, { r: 0 });
    v.box([0.02, rise, HW * 2 - 0.02], [xn + 0.005, yt, 0], white, { r: 0 });
  }
  // Closed soffit under the treads and a pair of steel stringers
  const sl = Math.hypot(BX - TX, TY - BY), smx = (BX + TX) / 2, smy = (BY + TY) / 2;
  v.box([sl, 0.05, HW * 2], [smx + 0.08, smy - 0.32, 0], white, { r: 0.01, rot: [0, 0, -ang] });
  for (const s of [-1, 1]) v.box([sl, 0.22, 0.12], [smx + 0.1, smy - 0.45, s * (HW - 0.12)], MAT.chassis, { r: 0.015, rot: [0, 0, -ang] });

  // Enclosed side panels: a trapezoid following the stair line, with a navy band and gold pinstripe
  const bot = 0.8;
  const kx = BX - (1.0 + bot - BY) * (BX - TX) / (TY - BY);
  const band = (o0, o1) => [[BX, 1.0 + o0, 0.01], [kx, 1.0 + o0, 0.01], [TX, TY - bot + o0, 0.01], [TX, TY - bot + o1, 0.01], [kx, 1.0 + o1, 0.01], [BX, 1.0 + o1, 0.01]];
  for (const s of [-1, 1]) {
    v.profile([[BX, 1.0, 0.03], [BX, y(BX) + 0.14, 0.05], [TX, TY + 0.14, 0.03], [TX, TY - bot, 0.03], [kx, 1.0, 0.03]], 0.05, white, { zc: s * (HW + 0.03), bevel: 0.012, r: 0.03 });
    v.profile(band(0.0, 0.22), 0.012, navy, { zc: s * (HW + 0.06), bevel: 0.004 });
    v.profile(band(0.27, 0.31), 0.012, gold, { zc: s * (HW + 0.06), bevel: 0.004 });
    // capping strip along the top edge of the panel
    v.box([sl + 0.05, 0.05, 0.09], [smx, smy + 0.15, s * (HW + 0.03)], MAT.steel, { r: 0.02, rot: [0, 0, -ang] });
  }
  // Livery along the panels: reads uphill from the left side and downhill from the right
  const livery = decalMaterial(1024, 192, (g, w, h) => {
    g.fillStyle = NAVY; g.font = 'italic 800 150px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('EV AIR', w / 2 - 60, h / 2 + 6);
    g.fillStyle = GOLD; g.fillRect(w / 2 + 210, h / 2 - 14, 150, 28);
  });
  const lx = -0.7, ly = y(lx) - bot + 0.6;
  v.decal(livery, [2.3, 0.43], [lx, ly, HW + 0.057], 1, [0, 0, -ang]);
  v.decal(livery, [2.3, 0.43], [lx, ly, -HW - 0.057], -1, [0, 0, ang]);

  // Handrails: a top rail and a knee rail on each side, carried on posts, running on along the landing
  const PX0 = -2.47, PX1 = -3.72, RAIL = 1.0;
  for (const s of [-1, 1]) {
    const z = s * (HW + 0.02);
    v.rail([[BX + 0.04, y(BX) + 0.16, z], [BX + 0.04, y(BX) + RAIL, z], [TX, TY + RAIL, z], [PX1 + 0.05, TY + RAIL, z], [PX1 + 0.05, TY + 0.1, z]], 0.024, MAT.steel, { bend: 0.12 });
    v.rail([[BX - 0.3, y(BX - 0.3) + 0.55, z], [TX, TY + 0.55, z], [PX1 + 0.05, TY + 0.55, z]], 0.018, MAT.steel, { bend: 0.1 });
    for (let x = BX - 0.9; x > TX + 0.2; x -= 0.95) v.strut([x, y(x) + 0.14, z], [x, y(x) + RAIL, z], 0.018, MAT.steel);
    v.strut([TX, TY + 0.1, z], [TX, TY + RAIL, z], 0.022, MAT.steel);
  }

  // --- top landing --------------------------------------------------------------------------------------
  const LW = 0.98; // half-width of the landing
  v.box([PX0 - PX1, 0.05, LW * 2], [(PX0 + PX1) / 2, TY - 0.02, 0], MAT.treadPlate, { r: 0.01 });
  v.box([PX0 - PX1, 0.28, LW * 2 + 0.04], [(PX0 + PX1) / 2, TY - 0.19, 0], white, { r: 0.03 });
  v.box([0.04, 0.16, LW * 2 + 0.04], [PX1 - 0.005, TY - 0.15, 0], MAT.hazard, { r: 0.01 });
  // Rubber bumper that rests against the fuselage, and an adjustable foot plate
  v.box([0.14, 0.12, LW * 2 - 0.2], [PX1 - 0.08, TY - 0.28, 0], MAT.rubber, { r: 0.05 });
  v.box([0.16, 0.025, LW * 2 - 0.1], [PX1 - 0.06, TY - 0.01, 0], MAT.treadPlate, { r: 0.008, rot: [0, 0, 0.06] });
  // Landing side panels (kick panels up to the rail) in the same white with the navy band
  for (const s of [-1, 1]) {
    v.box([PX0 - PX1, 0.95, 0.05], [(PX0 + PX1) / 2, TY + 0.47, s * (LW + 0.01)], white, { r: 0.015 });
    v.box([PX0 - PX1, 0.22, 0.012], [(PX0 + PX1) / 2, TY + 0.11, s * (LW + 0.04)], navy, { r: 0.004 });
    v.box([PX0 - PX1, 0.04, 0.012], [(PX0 + PX1) / 2, TY + 0.29, s * (LW + 0.04)], gold, { r: 0.004 });
  }
  // Canopy: four posts, tinted side windows in frames, an arched white roof with a navy fascia
  const CY = TY + 2.2, cx0 = PX0 + 0.05, cx1 = PX1 - 0.02;
  for (const x of [cx0, cx1]) for (const s of [-1, 1]) v.box([0.07, CY - TY - 0.95, 0.07], [x, TY + 0.95 + (CY - TY - 0.95) / 2, s * (LW + 0.01)], white, { r: 0.02 });
  for (const s of [-1, 1]) {
    v.box([cx0 - cx1 - 0.06, 0.06, 0.06], [(cx0 + cx1) / 2, TY + 0.98, s * (LW + 0.01)], white, { r: 0.02 });
    v.box([cx0 - cx1 - 0.08, CY - TY - 1.2, 0.02], [(cx0 + cx1) / 2, (TY + 1.0 + CY - 0.2) / 2, s * (LW + 0.01)], MAT.glass, { r: 0.01 });
  }
  const roofMat = paint(WHITE).clone(); roofMat.side = THREE.DoubleSide;
  const R = 1.3, half = Math.asin((LW + 0.08) / R);
  const roof = new THREE.CylinderGeometry(R, R, cx0 - cx1 + 0.25, 28, 1, true, Math.PI / 2 - half, half * 2);
  v.add(roof, roofMat, [(cx0 + cx1) / 2, CY - R * Math.cos(half), 0], [0, 0, Math.PI / 2]);
  // fascia across the front and back, and a roof beacon
  for (const x of [cx0 + 0.12, cx1 - 0.12]) v.box([0.05, 0.2, LW * 2 + 0.16], [x, CY - 0.02, 0], navy, { r: 0.02 });
  for (const s of [-1, 1]) v.box([cx0 - cx1 + 0.25, 0.08, 0.05], [(cx0 + cx1) / 2, CY - 0.04, s * (LW + 0.09)], navy, { r: 0.02 });
  v.cyl(0.07, 0.05, [(cx0 + cx1) / 2, CY + 0.3, 0], MAT.blackPlastic, { seg: 16 });
  v.cyl(0.06, 0.13, [(cx0 + cx1) / 2, CY + 0.39, 0], MAT.amberLens, { seg: 16, r2: 0.07 });
  // landing work light
  v.box([0.1, 0.06, 0.18], [cx1 + 0.15, CY - 0.18, 0], MAT.headlight, { r: 0.02 });

  // --- lifting structure -------------------------------------------------------------------------------
  // Telescopic columns under the landing (outer and inner tube), braced to the chassis
  for (const s of [-1, 1]) {
    const z = s * 0.55, x = -3.1;
    v.box([0.22, 1.7, 0.22], [x, 1.0 + 0.85, z], white, { r: 0.03 });
    v.box([0.16, TY - 2.9, 0.16], [x, 2.7 + (TY - 0.32 - 2.7) / 2, z], MAT.steel, { r: 0.02 });
    v.box([0.3, 0.05, 0.3], [x, 1.05, z], MAT.chassis, { r: 0.01 });
    v.strut([x, 2.6, z], [-2.0, 1.05, z * 0.9], 0.04, MAT.chassis);
  }
  // Hydraulic rams lifting the stair flight
  for (const s of [-1, 1]) v.ram([0.1, 1.08, s * 0.42], [-1.35, y(-1.35) - 0.52, s * 0.42], white, 0.07);
  // Hinge at the foot of the flight
  v.cyl(0.07, HW * 2, [BX - 0.15, 1.08, 0], MAT.chassis, { axis: 'z', seg: 14 });

  // Stabiliser legs at the back corners: outrigger beam, jack and a ground pad
  for (const s of [-1, 1]) {
    const x = -3.35, zo = s * 1.12;
    v.box([0.16, 0.16, 0.3], [x, 0.62, s * 0.98], yellow, { r: 0.02 });
    v.box([0.14, 0.5, 0.14], [x, 0.4, zo], yellow, { r: 0.02 });
    v.cyl(0.04, 0.2, [x, 0.12, zo], MAT.chrome, { seg: 10 });
    v.cyl(0.14, 0.04, [x, 0.02, zo], MAT.rubber, { seg: 18 });
    v.box([0.04, 0.4, 0.144], [x + 0.075, 0.42, zo], MAT.hazard, { r: 0 });
  }

  const g = v.finish();
  g.userData.eye = 3.8;
  return g;
}
