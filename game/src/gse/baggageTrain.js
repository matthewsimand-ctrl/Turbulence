// Baggage tug and enclosed baggage carts, modelled on common airport equipment: a compact yellow tug with
// an open operator seat under a roll-over canopy, towing a train of steel-framed carts with arched roofs,
// solid end walls and canvas side curtains. The curtains on the +z side are rolled up, so the stacked
// passenger bags inside are visible from the aircraft windows.
import * as THREE from 'three';
import { Vehicle, MAT, paint, beacon, lettering } from './kit.js';

const TUG_YELLOW = '#e3b11b';
const CART_FRAME = '#a9b0b5', CART_ROOF = '#d9dcdc';
const BAG_COLOURS = ['#2b3a5e', '#b0332c', '#1d1f23', '#3d6f73', '#8b8f94', '#c8b896', '#6b2a3a', '#5a4a8a', '#c7c9cc', '#2f6b4e', '#d58a1c', '#43464c'];

function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// ---------------------------------------------------------------------------------------------------
// One passenger bag: hard-shell suitcase (ribs, spinner wheels, handle) or soft duffel, lying on its side
// ---------------------------------------------------------------------------------------------------
function bag(v, r, x, y, z, maxL, maxD, maxH) {
  const col = BAG_COLOURS[Math.floor(r() * BAG_COLOURS.length)];
  const kind = r();
  if (kind < 0.18) { // duffel: a soft rounded roll with a strap
    const len = Math.min(maxL, 0.55 + r() * 0.25), rad = Math.min(maxH / 2, maxD / 2, 0.15 + r() * 0.05);
    const m = paint(col, { rough: 0.85, clearcoat: 0 });
    v.cyl(rad, len - rad, [x, y + rad, z], m, { axis: 'x', seg: 12 });
    for (const s of [-1, 1]) v.sphere(rad, [x + s * (len - rad) / 2, y + rad, z], m, { seg: 10, scale: [0.55, 1, 1] });
    v.box([0.05, 0.02, rad * 2.05], [x, y + rad * 2 + 0.005, z], MAT.blackPlastic, { r: 0 });
    return rad * 2;
  }
  const L = Math.min(maxL, 0.5 + r() * 0.28), H = Math.min(maxH, 0.22 + r() * 0.12), D = Math.min(maxD, 0.36 + r() * 0.16);
  const hard = kind < 0.7, m = paint(col, hard ? { rough: 0.3, clearcoat: 0.5 } : { rough: 0.8, clearcoat: 0 });
  v.box([L, H, D], [x, y + H / 2, z], m, { r: hard ? 0.05 : 0.07 });
  if (hard) for (const k of [-0.3, 0.3]) v.box([0.03, H - 0.04, D + 0.008], [x + k * L, y + H / 2, z], m, { r: 0 });
  else v.box([L + 0.006, 0.02, D + 0.006], [x, y + H * 0.55, z], MAT.blackPlastic, { r: 0 }); // zip line
  // carry handle on the top face, and a luggage tag on some
  v.box([0.16, 0.03, 0.035], [x, y + H + 0.012, z], MAT.blackPlastic, { r: 0 });
  if (r() < 0.4) v.box([0.05, 0.08, 0.006], [x + 0.1, y + H - 0.02, z + D / 2 + 0.01], MAT.reflectiveWhite, { r: 0 });
  return H;
}

// Small solid-tyre cart wheel: a light lathe (low triangle count, there are a dozen of these per train)
function castor(v, x, z, r = 0.2, w = 0.13) {
  const side = Math.sign(z) || 1, sh = 0.035;
  const pts = [[r * 0.55, -w / 2], [r - sh, -w / 2], [r - sh * 0.3, -w / 2 + sh * 0.3], [r, -w / 2 + sh], [r, w / 2 - sh], [r - sh * 0.3, w / 2 - sh * 0.3], [r - sh, w / 2], [r * 0.55, w / 2]].map(([a, b]) => new THREE.Vector2(a, b));
  v.add(new THREE.LatheGeometry(pts, 18), MAT.tyre, [x, r, z], [Math.PI / 2, 0, 0]);
  const rim = [[r * 0.56, -0.01], [r * 0.5, 0.02], [r * 0.22, 0.03], [r * 0.18, 0.06], [0.001, 0.065]].map(([a, b]) => new THREE.Vector2(a, b));
  v.add(new THREE.LatheGeometry(rim, 16), MAT.rimWhite, [x, r, z + side * (w / 2 - 0.035)], [side * Math.PI / 2, 0, 0]);
}

// Fill a cart bed with bags in layers
function loadBags(v, r, cx, y0, len, depth, height, layers) {
  let top = y0;
  for (let layer = 0; layer < layers; layer++) {
    const yl = y0 + layer * 0.34;
    if (yl + 0.22 > y0 + height) break;
    for (const zrow of [-depth / 4, depth / 4]) {
      let x = cx - len / 2 + 0.05;
      while (x < cx + len / 2 - 0.3) {
        const L = Math.min(cx + len / 2 - 0.05 - x, 0.5 + r() * 0.28);
        if (L < 0.4) break;
        if (layer > 0 && r() < 0.25) { x += L * 0.7; continue; } // gaps in the upper layers
        const h = bag(v, r, x + L / 2, yl, zrow + (r() - 0.5) * 0.06, L - 0.03, depth / 2 - 0.04, Math.min(0.34, y0 + height - yl));
        top = Math.max(top, yl + h);
        x += L + 0.02;
      }
    }
  }
  return top;
}

// ---------------------------------------------------------------------------------------------------
// Baggage cart, centred on (cx, 0, 0), front (drawbar) toward +x
// ---------------------------------------------------------------------------------------------------
const CART = { len: 2.5, width: 1.45, deck: 0.52, roof: 1.86, wheelX: 0.85, drawbar: 0.75 };
function cart(v, cx, { covered = true, bags = true, seed = 1 } = {}) {
  const r = rng(seed), { len, width, deck, roof } = CART, hw = width / 2;
  const frame = paint(CART_FRAME, { rough: 0.45, metal: 0.4, clearcoat: 0.2 });
  // Chassis: two longitudinal channels, cross members, and a treadplate deck with a painted rim
  for (const s of [-1, 1]) v.box([len - 0.1, 0.12, 0.07], [cx, 0.36, s * 0.48], MAT.chassis, { r: 0.01 });
  for (const dx of [-0.95, 0, 0.95]) v.box([0.07, 0.08, 0.98], [cx + dx, 0.38, 0], MAT.chassis, { r: 0 });
  v.box([len, 0.045, width - 0.04], [cx, deck - 0.022, 0], MAT.treadPlate, { r: 0.008 });
  for (const s of [-1, 1]) {
    v.box([len + 0.02, 0.09, 0.05], [cx, deck - 0.03, s * hw], frame, { r: 0.015 });
    v.box([len - 0.3, 0.03, 0.012], [cx, deck - 0.03, s * (hw + 0.028)], MAT.reflectiveRed, { r: 0 });
  }
  for (const s of [-1, 1]) v.box([0.05, 0.09, width + 0.02], [cx + s * len / 2, deck - 0.03, 0], frame, { r: 0.015 });
  // Wheels: front pair on a turntable steered by the drawbar, fixed rear pair; small solid tyres
  for (const dx of [-CART.wheelX, CART.wheelX]) for (const s of [-1, 1]) castor(v, cx + dx, s * 0.55);
  v.cyl(0.32, 0.05, [cx + CART.wheelX, 0.3, 0], MAT.chassis, { seg: 20 });
  for (const dx of [-CART.wheelX, CART.wheelX]) v.cyl(0.035, 1.02, [cx + dx, 0.2, 0], MAT.chassis, { axis: 'z', seg: 8 });
  // Drawbar: A-frame from the front axle to a towing eye, resting slightly raised; rear tow pin and jaw
  const tip = cx + len / 2 + CART.drawbar;
  for (const s of [-1, 1]) v.strut([cx + CART.wheelX + 0.05, 0.26, s * 0.38], [tip - 0.2, 0.36, 0], 0.03, frame, 10);
  v.strut([tip - 0.22, 0.36, 0], [tip - 0.04, 0.38, 0], 0.032, frame, 10);
  v.add(new THREE.TorusGeometry(0.06, 0.017, 8, 16), MAT.chassis, [tip, 0.38, 0], [Math.PI / 2, 0, 0]);
  v.box([0.16, 0.08, 0.16], [cx - len / 2 - 0.08, 0.38, 0], MAT.chassis, { r: 0.015 });
  v.cyl(0.02, 0.18, [cx - len / 2 - 0.1, 0.42, 0], MAT.chrome, { seg: 8 });
  // Hazard markers on the corners
  for (const s of [-1, 1]) v.box([0.012, 0.08, 0.2], [cx - len / 2 - 0.03, deck - 0.03, s * (hw - 0.14)], MAT.hazard, { r: 0 });

  if (covered) {
    // Corner posts, solid ribbed end walls, and an arched roof with a drip rail
    for (const dx of [-1, 1]) for (const s of [-1, 1]) v.box([0.06, roof - deck, 0.06], [cx + dx * (len / 2 - 0.03), (roof + deck) / 2, s * (hw - 0.03)], frame, { r: 0.012 });
    for (const dx of [-1, 1]) {
      v.box([0.035, roof - deck - 0.06, width - 0.1], [cx + dx * (len / 2 - 0.03), (roof + deck) / 2, 0], frame, { r: 0.01 });
      for (const z of [-0.36, 0, 0.36]) v.box([0.03, roof - deck - 0.16, 0.05], [cx + dx * (len / 2 - 0.005), (roof + deck) / 2, z], frame, { r: 0 });
      v.box([0.012, 0.07, 0.4], [cx + dx * (len / 2 + 0.008), deck + 0.25, 0.32], MAT.reflectiveWhite, { r: 0 });
    }
    // Arched roof: a shallow barrel, extruded along the cart
    const arc = new THREE.Shape(), R = 2.2, half = hw + 0.06, ang = Math.asin(half / R), cy = -R * Math.cos(ang);
    arc.absarc(0, cy, R, Math.PI / 2 + ang, Math.PI / 2 - ang, true);
    arc.absarc(0, cy, R - 0.04, Math.PI / 2 - ang, Math.PI / 2 + ang, false);
    arc.closePath();
    const rg = new THREE.ExtrudeGeometry(arc, { depth: len + 0.1, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1, curveSegments: 18 });
    v.add(rg, paint(CART_ROOF, { rough: 0.5, clearcoat: 0.3 }), [cx - len / 2 - 0.05, roof, 0], [0, Math.PI / 2, 0]);
    for (const s of [-1, 1]) v.box([len + 0.1, 0.05, 0.04], [cx, roof - 0.02, s * (half - 0.01)], frame, { r: 0.012 });
    // Curtain track rails under the roof edges
    for (const s of [-1, 1]) v.cyl(0.018, len - 0.1, [cx, roof - 0.07, s * (hw - 0.02)], MAT.steel, { axis: 'x', seg: 8 });
    // -z side: curtain down, gently folded, held by straps and buckles
    const folds = 9, fw = (len - 0.12) / folds;
    for (let i = 0; i < folds; i++) {
      v.box([fw + 0.02, roof - deck - 0.14, 0.03], [cx - len / 2 + 0.06 + fw * (i + 0.5), (roof + deck) / 2, -(hw - 0.01) - (i % 2) * 0.018], MAT.canvasCurtain, { r: 0 });
    }
    for (const dx of [-0.8, 0, 0.8]) {
      v.box([0.05, roof - deck - 0.12, 0.01], [cx + dx, (roof + deck) / 2, -(hw + 0.03)], MAT.blackPlastic, { r: 0 });
      v.box([0.07, 0.05, 0.02], [cx + dx, deck + 0.1, -(hw + 0.035)], MAT.chrome, { r: 0 });
    }
    // +z side: curtain rolled up under the roof and tied with two straps
    v.cyl(0.085, len - 0.16, [cx, roof - 0.2, hw - 0.02], MAT.canvasCurtain, { axis: 'x', seg: 14 });
    for (const dx of [-0.7, 0.7]) v.cyl(0.092, 0.05, [cx + dx, roof - 0.2, hw - 0.02], MAT.blackPlastic, { axis: 'x', seg: 14 });
  } else {
    // Open dolly: low mesh side rails on stanchions
    for (const s of [-1, 1]) {
      for (const dx of [-1.1, -0.37, 0.37, 1.1]) v.strut([cx + dx, deck, s * (hw - 0.03)], [cx + dx, deck + 0.42, s * (hw - 0.03)], 0.022, frame, 8);
      v.rail([[cx - len / 2 + 0.1, deck + 0.42, s * (hw - 0.03)], [cx + len / 2 - 0.1, deck + 0.42, s * (hw - 0.03)]], 0.024, frame);
      v.rail([[cx - len / 2 + 0.1, deck + 0.22, s * (hw - 0.03)], [cx + len / 2 - 0.1, deck + 0.22, s * (hw - 0.03)]], 0.016, frame);
    }
  }
  if (bags) loadBags(v, r, cx, deck, len - 0.14, width - 0.12, (covered ? roof - 0.28 : 1.0) - deck, covered ? 3 : 2);
}

// ---------------------------------------------------------------------------------------------------
// Baggage tug: rear of the tug (tow hitch) at x = x0
// ---------------------------------------------------------------------------------------------------
function tug(v, x0) {
  const body = paint(TUG_YELLOW), dark = paint('#2c2f33', { rough: 0.55, clearcoat: 0.2 }), W = 1.46, L = 2.7, fx = x0 + L;
  // Side profile: rear counterweight with the seat on top, a low operator well, and a sloped front hood
  v.profile([
    [x0, 0.3, 0.06], [fx - 0.05, 0.3, 0.06], [fx + 0.02, 0.66, 0.1], [fx - 0.34, 1.1, 0.16], [x0 + 1.72, 1.12, 0.08],
    [x0 + 1.62, 0.62, 0.05], [x0 + 1.08, 0.62, 0.05], [x0 + 1.02, 0.98, 0.06], [x0 + 0.06, 1.0, 0.1],
  ], W, body, { bevel: 0.04 });
  // Hood details: radiator louvres on the nose, access panel seams on the sides
  for (let i = 0; i < 5; i++) v.box([0.02, 0.022, W * 0.6], [fx - 0.02 - i * 0.055, 0.58 + i * 0.075, 0], MAT.blackPlastic, { r: 0.006, rot: [0, 0, 0.85] });
  for (const s of [-1, 1]) {
    v.box([L - 0.2, 0.05, 0.012], [x0 + L / 2, 0.42, s * (W / 2 + 0.045)], MAT.reflectiveWhite, { r: 0.004 });
  }
  // Bumpers: wraparound black rubber at the front, steel at the rear with the tow jaw and pin
  v.box([0.16, 0.24, W + 0.06], [fx + 0.05, 0.42, 0], MAT.rubber, { r: 0.05 });
  v.box([0.1, 0.26, W], [x0 - 0.04, 0.48, 0], MAT.hazard, { r: 0.02 });
  v.box([0.2, 0.06, 0.2], [x0 - 0.14, 0.42, 0], MAT.chassis, { r: 0.01 });
  v.box([0.2, 0.06, 0.2], [x0 - 0.14, 0.3, 0], MAT.chassis, { r: 0.01 });
  v.cyl(0.022, 0.26, [x0 - 0.16, 0.4, 0], MAT.chrome, { seg: 8 });
  v.add(new THREE.TorusGeometry(0.04, 0.01, 6, 12), MAT.chrome, [x0 - 0.16, 0.54, 0], [Math.PI / 2, 0, 0]);
  // Lights
  for (const s of [-1, 1]) {
    v.box([0.04, 0.1, 0.2], [fx - 0.06, 0.76, s * 0.5], MAT.headlight, { r: 0.03, rot: [0, 0, 0.6] });
    v.box([0.03, 0.08, 0.12], [x0 - 0.0, 0.75, s * 0.58], MAT.tailLight, { r: 0.015 });
    v.box([0.06, 0.04, 0.02], [fx - 0.1, 0.5, s * (W / 2 + 0.05)], MAT.amberLens, { r: 0.01 });
  }
  // Wheels: big pneumatic tyres with black fenders
  for (const x of [x0 + 0.5, x0 + 2.15]) {
    for (const s of [-1, 1]) v.wheel(x, s * 0.66, { r: 0.33, w: 0.26, lugs: 6 });
    v.arches(x, 0.33, W / 2 + 0.06, { depth: 0.32, gap: 0.04 });
  }
  // Operator well: treadplate floor, pedals, dashboard and steering wheel
  v.box([0.54, 0.02, W - 0.16], [x0 + 1.35, 0.64, 0], MAT.treadPlate, { r: 0.005 });
  for (const z of [0.12, 0.3]) v.box([0.08, 0.02, 0.1], [x0 + 1.55, 0.72, z], MAT.blackPlastic, { r: 0.008, rot: [0, 0, 0.6] });
  v.box([0.14, 0.22, W - 0.3], [x0 + 1.66, 1.2, 0], MAT.blackPlastic, { r: 0.03 });
  v.strut([x0 + 1.6, 1.15, 0.18], [x0 + 1.42, 1.45, 0.18], 0.028, MAT.blackPlastic, 10);
  v.add(new THREE.TorusGeometry(0.17, 0.018, 8, 24), MAT.blackPlastic, [x0 + 1.41, 1.46, 0.18], [0, Math.PI / 2, -0.9]);
  // Seat on the counterweight: cushion, high back, armrest
  v.box([0.48, 0.12, 0.56], [x0 + 0.7, 1.07, 0.12], MAT.blackPlastic, { r: 0.05 });
  v.box([0.12, 0.55, 0.54], [x0 + 0.42, 1.38, 0.12], MAT.blackPlastic, { r: 0.05, rot: [0, 0, -0.12] });
  v.box([0.34, 0.05, 0.06], [x0 + 0.72, 1.25, 0.42], MAT.blackPlastic, { r: 0.02 });
  // Roll-over protection canopy: four tubular posts and a black roof with a beacon
  const top = 2.2;
  for (const s of [-1, 1]) {
    v.rail([[x0 + 0.12, 0.98, s * 0.64], [x0 + 0.12, top, s * 0.64], [x0 + 1.72, top, s * 0.64], [x0 + 1.8, 1.1, s * 0.64]], 0.045, MAT.chassis, { bend: 0.12 });
  }
  v.box([1.9, 0.09, 1.46], [x0 + 0.95, top + 0.06, 0], MAT.blackPlastic, { r: 0.035 });
  // Rear guard behind the seat: mesh panel between the rear posts
  v.box([0.03, 0.7, 1.2], [x0 + 0.12, 1.5, 0], MAT.chassis, { r: 0.01 });
  for (let i = 0; i < 5; i++) v.box([0.035, 0.03, 1.24], [x0 + 0.12, 1.2 + i * 0.15, 0], MAT.chassis, { r: 0 });
  v.box([1.7, 0.03, 1.3], [x0 + 0.93, top + 0.095, 0], dark, { r: 0.012 });
  beacon(v, [x0 + 0.5, top + 0.11, 0], 0.07);
  // Fleet number on both sides of the hood
  v.decals(lettering('TUG 12', { color: '#16181b', size: 120 }), [0.5, 0.1], x0 + 2.2, 0.94, W / 2 + 0.04);
}

// A tug towing three baggage carts (the 'baggage cart' view outside window 7A). Roughly centred on x = 0.
export function buildBaggageTrain() {
  const v = new Vehicle('baggage cart');
  const step = CART.len + CART.drawbar + 0.06, c0 = 1.42;
  tug(v, c0 + CART.len / 2 + CART.drawbar + 0.14);
  [0, 1, 2].forEach(i => cart(v, c0 - i * step, { seed: 7 + i * 13 }));
  const g = v.finish();
  g.userData.eye = 1.0;
  return g;
}

// A single baggage cart for dressing the apron. covered: roof, ends and curtains (else an open dolly).
export function buildBaggageCart({ covered = true, bags = true, seed = 1 } = {}) {
  const v = new Vehicle('baggage cart');
  cart(v, 0, { covered, bags, seed });
  const g = v.finish();
  g.userData.eye = 1.0;
  return g;
}
