// The secured consignment (Act I foreshadowing). A short film as you walk down the jet bridge:
//  1. From the jet bridge you see an armoured security van coming up the service road (main.js turns your head).
//  2. The film cuts to the apron (SHOTS): the van backs up to a container loader standing at EV-312's aft hold door.
//  3. Under the eyes of two guards, four locked and sealed steel crates roll from the van onto the loader; an escort
//     sets a fifth piece, a sealed aluminium case, beside them. The platform lifts, all five roll into the hold, and
//     the hold door closes. Both vehicles leave once you are back on the jet bridge.
// A ground-crew member stands by the baggage carts watching the whole thing.
// Nothing says what is inside. It should read as ordinary airport work that is slightly too careful.
//
// createCargoScene(deps) builds everything (hidden until prep()) and returns
// { prep, start, update, shot, skip, finish, state }.
// The hold door itself belongs to the aircraft and is passed in as deps.door: { setOpen(k 0..1) }.
import * as THREE from 'three';
import { Vehicle, MAT, paint, lettering, chassis, truckCab, decalMaterial } from '../gse/kit.js';

const ease = k => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };
const span = (t, a, b) => ease((t - a) / (b - a));
const lerp = (a, b, k) => a + (b - a) * k;
// Vehicle convention (gse/kit.js): local +x is the front. Heading a vehicle along world (dx, dz):
const yawFor = (dx, dz) => Math.atan2(-dz, dx);
// People face local +z
const faceYaw = (dx, dz) => Math.atan2(dx, dz);

export function createCargoScene({ world, person, apronY, door, doorZ, dockX, beep }) {
  const root = new THREE.Group(); root.name = 'Secured consignment'; root.userData.noBatch = true; root.visible = false; world.add(root);
  // Every part that moves on its own is marked, or start-up folds it into its parent and freezes it (see perf.js)
  const moving = o => { o.userData.noBatch = true; return o; };

  // ------------------------------------------------------------------ loader (local +x = the end that docks)
  const loader = moving(new THREE.Group()); loader.name = 'Container loader'; root.add(loader);
  const LW = 3.0, body = paint('#e9e6dc'), yellow = paint('#f2c018');
  {
    const v = new Vehicle('Container loader');
    v.box([6.8, 0.32, 2.5], [0, 0.55, 0], MAT.chassis, { r: 0.03 });
    for (const s of [-1, 1]) v.box([6.9, 0.48, 0.06], [0, 0.6, s * 1.47], body, { r: 0.02 });
    for (const x of [-2.5, 2.5]) for (const z of [-1.22, 1.22]) v.wheel(x, z, { r: 0.32, w: 0.22, lugs: 6 });
    for (const x of [-3.45, 3.45]) v.box([0.1, 0.26, LW], [x, 0.56, 0], MAT.hazard, { r: 0.01 });
    v.box([4.0, 0.14, 2.3], [-1.45, 0.78, 0], MAT.chassis, { r: 0.02 }); // scissor base frame
    v.box([0.6, 0.55, 1.2], [0.75, 0.98, 0.5], MAT.chassis, { r: 0.04 }); // hydraulic power pack
    v.box([0.5, 0.4, 0.5], [0.75, 0.92, -0.75], body, { r: 0.04 });
    const logo = lettering('EV GROUND', { color: '#13294f', size: 110, italic: true });
    v.decals(logo, [1.5, 0.28], 1.6, 0.62, 1.5);
    v.decals(lettering('L-07', { color: '#23292f', size: 120 }), [0.5, 0.22], -2.6, 0.62, 1.5);
    loader.add(v.finish());
  }
  // Rear lift platform on scissors
  const lift = moving(new THREE.Group()); lift.position.set(-1.45, 0.62, 0); loader.add(lift);
  {
    const v = new Vehicle('Loader platform');
    v.box([4.1, 0.16, LW], [0, -0.08, 0], MAT.chassis, { r: 0.02 });
    for (let x = -1.85; x <= 1.86; x += 0.37) v.cyl(0.045, LW - 0.25, [x, 0.03, 0], MAT.steel, { axis: 'z', seg: 10 });
    v.box([4.1, 0.12, 0.07], [0, 0.12, LW / 2 - 0.04], yellow, { r: 0.01 }); v.box([4.1, 0.05, 0.07], [0, 0.0, -LW / 2 + 0.04], yellow, { r: 0.01 }); // the van side is folded flat
    v.box([0.07, 0.3, LW], [-2.02, 0.2, 0], yellow, { r: 0.01 }); // end stop
    lift.add(v.finish());
  }
  const armMat = MAT.chassis, ARM = 3.8, arms = [];
  for (const s of [-1, 1]) for (const d of [1, -1]) {
    const m = moving(new THREE.Mesh(new THREE.BoxGeometry(ARM, 0.12, 0.07), armMat)); m.castShadow = true; m.userData.d = d; m.position.z = s * 1.05; loader.add(m); arms.push(m);
  }
  // Front bridge platform with the operator's cab, on two rams
  const bridge = moving(new THREE.Group()); bridge.position.set(2.15, 1.9, 0); loader.add(bridge);
  {
    const v = new Vehicle('Loader bridge');
    v.box([2.9, 0.16, 2.6], [0, -0.08, 0], MAT.chassis, { r: 0.02 });
    for (let x = -1.25; x <= 1.26; x += 0.36) v.cyl(0.045, 2.35, [x, 0.03, 0], MAT.steel, { axis: 'z', seg: 10 });
    v.box([0.16, 0.26, 2.5], [1.52, 0.0, 0], MAT.rubber, { r: 0.04 }); // docking bumper
    for (const s of [-1, 1]) v.box([2.9, 0.1, 0.06], [0, 0.12, s * 1.27], yellow, { r: 0.01 });
    // operator's cab on the left of the bridge
    const cz = -1.0, cx = -0.6;
    v.box([0.95, 0.08, 0.8], [cx, 0.04, cz - 0.55], body, { r: 0.02 });
    for (const x of [cx - 0.45, cx + 0.45]) for (const z of [cz - 0.92, cz - 0.18]) v.box([0.05, 1.2, 0.05], [x, 0.64, z], body, { r: 0.01 });
    v.box([1.0, 0.07, 0.86], [cx, 1.27, cz - 0.55], body, { r: 0.02 });
    v.box([0.88, 1.05, 0.68], [cx, 0.62, cz - 0.55], MAT.glass, { r: 0.01 });
    v.box([0.36, 0.5, 0.3], [cx + 0.1, 0.35, cz - 0.55], MAT.blackPlastic, { r: 0.05 }); // control desk
    bridge.add(v.finish());
  }
  const rams = [];
  for (const z of [-0.8, 0.8]) { const m = moving(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1, 12), MAT.chrome)); m.position.set(2.15, 0, z); loader.add(m); rams.push(m); }
  const loaderBeacon = moving(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.15, 14), new THREE.MeshStandardMaterial({ color: '#ff9a1a', emissive: '#ff8a00', emissiveIntensity: 0.2 })));
  loaderBeacon.position.set(-0.6, 1.4, -1.55); bridge.add(loaderBeacon);

  // ------------------------------------------------------------------ armoured van (local +x = front)
  const van = moving(new THREE.Group()); van.name = 'Armoured van'; root.add(van);
  const vanDoors = [];
  {
    const v = new Vehicle('Armoured van'), grey = paint('#3b434f', { rough: 0.5, clearcoat: 0.4 });
    chassis(v, -3.1, 2.5, { y: 0.75, width: 1.0 });
    truckCab(v, 0.95, '#3b434f', { len: 1.75, width: 2.3, h: 2.45 });
    // The cargo box is hollow, so the open rear doors show the crates waiting inside
    for (const s of [-1, 1]) v.box([4.15, 1.85, 0.09], [-1.13, 1.86, s * 1.155], grey, { r: 0.03 });
    v.box([4.15, 0.09, 2.4], [-1.13, 2.74, 0], grey, { r: 0.03 }); v.box([4.15, 0.1, 2.4], [-1.13, 0.96, 0], grey, { r: 0.03 }); v.box([0.09, 1.85, 2.4], [0.9, 1.86, 0], grey, { r: 0.03 });
    for (const s of [-1, 1]) v.box([4.0, 1.66, 0.012], [-1.16, 1.86, s * 1.1], MAT.chassis, { r: 0 });
    v.box([3.98, 0.012, 2.18], [-1.16, 1.016, 0], MAT.treadPlate, { r: 0 }); v.box([0.012, 1.66, 2.18], [0.845, 1.86, 0], MAT.chassis, { r: 0 });
    for (const s of [-1, 1]) v.box([3.9, 0.06, 0.05], [-1.16, 1.04, s * 0.52], MAT.steel, { r: 0.01 }); // guide rails for the crates
    for (const y of [1.25, 2.35]) for (const s of [-1, 1]) v.box([4.0, 0.05, 0.03], [-1.13, y, s * 1.215], MAT.chassis, { r: 0.01 }); // armour seams
    for (const s of [-1, 1]) for (const x of [0.4, -0.3]) v.box([0.3, 0.16, 0.02], [x, 2.35, s * 1.215], MAT.glass, { r: 0.01 }); // small armoured windows
    for (const s of [-1, 1]) v.box([0.16, 0.16, 0.02], [-0.9, 1.55, s * 1.215], MAT.chassis, { r: 0.04 }); // port
    v.box([1.2, 0.18, 0.8], [-1.6, 2.86, 0], MAT.chassis, { r: 0.05 }); // roof vent
    v.box([0.06, 0.16, 2.3], [-3.22, 2.68, 0], grey, { r: 0.02 });
    v.box([0.22, 0.26, 2.42], [-3.3, 0.7, 0], MAT.blackPlastic, { r: 0.04 });
    for (const s of [-1, 1]) v.box([0.04, 0.3, 0.18], [-3.24, 1.1, s * 1.02], MAT.tailLight, { r: 0.02 });
    for (const z of [-1.05, 1.05]) { v.wheel(1.95, z, { r: 0.46, w: 0.3 }); v.wheel(-1.85, z, { r: 0.46, w: 0.28, dual: true }); }
    v.arches(1.95, 0.46, 1.17);
    v.decals(lettering('HALVARD SECURE', { color: '#d9dee4', size: 104, weight: 700 }), [2.6, 0.34], -1.2, 1.95, 1.2);
    v.decals(decalMaterial(256, 256, g => { g.strokeStyle = '#d9dee4'; g.lineWidth = 18; g.beginPath(); g.arc(128, 128, 96, 0, Math.PI * 2); g.stroke(); g.fillStyle = '#d9dee4'; g.font = '800 120px "Segoe UI", Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', 128, 136); }), [0.5, 0.5], 0.45, 1.65, 1.2);
    van.add(v.finish());
    // rear doors, hinged at the outer edges
    for (const s of [-1, 1]) {
      const pivot = moving(new THREE.Group()); pivot.position.set(-3.25, 1.75, s * 1.18); van.add(pivot);
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.6, 1.16), grey); leaf.position.set(0, 0, -s * 0.58); leaf.castShadow = true; pivot.add(leaf);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.22), MAT.chrome); handle.position.set(-0.04, 0, -s * 1.0); pivot.add(handle);
      pivot.userData.s = s; vanDoors.push(pivot);
    }
  }
  const vanBeacon = loaderBeacon.clone(); vanBeacon.material = loaderBeacon.material.clone(); vanBeacon.position.set(1.8, 2.55, 0); van.add(vanBeacon);

  // ------------------------------------------------------------------ the pieces: four secured crates, and the escorted case
  const cases = [], CR = 0.86, CH = 0.8; // crate footprint and height
  const caution = decalMaterial(512, 128, g => {
    g.fillStyle = '#b3221d'; g.fillRect(0, 0, 512, 128); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '800 58px "Segoe UI", Arial'; g.fillText('DO NOT OPEN', 256, 46); g.font = '600 30px "Segoe UI", Arial'; g.fillText('HALVARD SECURE · ESCORT ONLY', 256, 98);
  });
  const val = lettering('VAL', { color: '#e8e8e8', size: 170, weight: 800 });
  function crate(n) { // armoured steel box: corner castings, ribbed walls, two locking bars with padlocks, bands and a seal
    const v = new Vehicle('Secured crate'), shell = paint('#39414b', { rough: 0.55, clearcoat: 0.25 }), h = CR / 2;
    for (const x of [-0.3, 0.3]) v.box([0.12, 0.07, CR - 0.06], [x, 0.035, 0], MAT.chassis, { r: 0.01 }); // skids
    v.box([CR - 0.06, CH - 0.16, CR - 0.06], [0, 0.39, 0], shell, { r: 0.02 });
    v.box([CR, 0.09, CR], [0, CH - 0.045, 0], shell, { r: 0.025 }); // lid
    v.box([CR, 0.06, CR], [0, 0.1, 0], MAT.chassis, { r: 0.015 });
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      v.box([0.07, CH - 0.1, 0.07], [x * (h - 0.03), CH / 2 + 0.02, z * (h - 0.03)], MAT.chassis, { r: 0.012 });
      for (const y of [0.11, CH - 0.05]) v.box([0.12, 0.11, 0.12], [x * (h - 0.045), y, z * (h - 0.045)], MAT.steel, { r: 0.02 }); // corner castings
    }
    for (const s of [-1, 1]) {
      for (const k of [-0.27, 0.27]) { // locking bars over the lid and down the ends, each with its padlock
        v.box([0.06, CH - 0.12, 0.03], [k, CH / 2 + 0.02, s * (h - 0.01)], MAT.steel, { r: 0.008 });
        v.box([0.09, 0.1, 0.045], [k, 0.5, s * (h + 0.025)], MAT.chrome, { r: 0.014 });
        v.rail([[k - 0.028, 0.54, s * (h + 0.025)], [k - 0.028, 0.6, s * (h + 0.025)], [k + 0.028, 0.6, s * (h + 0.025)], [k + 0.028, 0.54, s * (h + 0.025)]], 0.008, MAT.chrome, { bend: 0.025, seg: 6 });
      }
      for (const z of [-0.24, 0, 0.24]) v.box([0.03, CH - 0.26, 0.09], [s * (h - 0.025), 0.42, z], shell, { r: 0.012 }); // ribs
      v.box([0.09, 0.16, 0.004], [0.27, 0.39, s * (h + 0.05)], MAT.reflectiveRed, { r: 0.001 }); // seal tag on the padlock
    }
    for (const k of [-0.27, 0.27]) v.box([0.06, 0.02, CR + 0.01], [k, CH + 0.005, 0], MAT.steel, { r: 0.006 });
    v.box([0.16, 0.02, 0.12], [0, CH + 0.008, 0.2], MAT.blackPlastic, { r: 0.008 }); // tracker, with its light
    v.box([0.02, 0.01, 0.02], [0.05, CH + 0.02, 0.2], MAT.tailLight, { r: 0.003 });
    v.decals(caution, [0.4, 0.1], 0, 0.27, h - 0.026); v.decals(val, [0.36, 0.1], 0, 0.66, h - 0.026);
    v.decals(lettering(`PIECE ${n} / 4`, { color: '#d9dee4', size: 110 }), [0.32, 0.06], 0, 0.41, h - 0.026);
    return v.finish();
  }
  function sealedCase() {
    const v = new Vehicle('Sealed aluminium case'), [L, H, W] = [0.5, 0.36, 0.3];
    v.box([L, H, W], [0, H / 2, 0], MAT.steel, { r: 0.035 });
    for (const y of [H * 0.3, H * 0.7]) v.box([L + 0.012, 0.02, W + 0.012], [0, y, 0], MAT.chrome, { r: 0.006 });
    for (const x of [-1, 1]) for (const z of [-1, 1]) for (const y of [0.02, H - 0.02]) v.box([0.07, 0.06, 0.07], [x * (L / 2 - 0.02), y, z * (W / 2 - 0.02)], MAT.chrome, { r: 0.01 });
    v.box([0.2, 0.035, 0.04], [0, H + 0.02, 0], MAT.blackPlastic, { r: 0.015 });
    v.box([0.06, 0.09, 0.004], [0.05, H * 0.5, W / 2 + 0.012], MAT.reflectiveRed, { r: 0.001 }); // the numbered red seal
    v.decal(lettering('0074419', { color: '#ffffff', size: 120, bg: '#b3221d' }), [0.2, 0.05], [0, 0.07, W / 2 + 0.006], 1);
    return v.finish();
  }
  for (let i = 0; i < 5; i++) { const c = moving(i < 4 ? crate(i + 1) : sealedCase()); c.visible = false; root.add(c); cases.push(c); }
  // Where each piece rests on the platform (loader-local x along the rollers, z across; the van is on the -z side)
  const SLOT = [[1.45, 0], [0.5, 0], [-0.45, 0], [-1.4, 0], [-1.72, -0.95]];

  // ------------------------------------------------------------------ people
  const handlers = [person({ model: 'men_Suit', role: 'crew', skin: '#c58c66', hair: '#1c1410', seed: 41 }), person({ model: 'women_Suit', role: 'crew', skin: '#e8c3a0', hair: '#3a2416', seed: 42 })];
  const escort = person({ model: 'men_Suit', role: 'crew', skin: '#7a4f33', hair: '#0f0b08', seed: 43 });
  const watcher = person({ model: 'men_Casual_2', role: 'crew', skin: '#d7a884', hair: '#4a3020', seed: 44 });
  for (const p of [...handlers, escort, watcher]) { p.visible = false; p.position.y = apronY; root.add(p); }

  // ------------------------------------------------------------------ choreography (seconds from start)
  // The van drives up the service road while you watch from the jet bridge. At the cut it is already turned round and
  // backing towards the loader, until its rear doors meet the side of the platform.
  const ROAD = { x: -9.8, z0: 56, z1: 35 }, LIFT_X = dockX + 1.45, VAN_X = LIFT_X + 1.4, VAN_Z = doorZ + LW / 2 + 0.08 + 3.33;
  const FLOOR = 1.02, TOP = 3.05; // height of the van's floor, and of the hold's
  const CUT = 5.4, OUT = 11.8, UP = 20.4, IN = 25.0, SHUT = 31.0, END = 34.6, GONE = 50; // the van's crates out, platform up, into the hold, door shut, film over, all clear
  const caseFrom = new THREE.Vector3(VAN_X + 1.9, 0, doorZ + 7.4), caseTo = new THREE.Vector3(LIFT_X + 2.55, 0, doorZ + 0.95), CASE_T = 13.6, WALK = 1.35;
  const caseWalk = caseFrom.distanceTo(caseTo) / WALK, CASE_DOWN = CASE_T + caseWalk;
  // The film: [from, until, camera from, camera to, look at from, look at to, field of view]. y is above the apron.
  const SHOTS = [
    [CUT, OUT - 1.4, [-9.4, 1.35, 20.0], [-9.9, 1.35, 19.3], [VAN_X, 1.4, doorZ + 9], [VAN_X, 1.3, doorZ + 3.2], 46], // backing up to the loader
    [OUT - 1.4, 15.6, [VAN_X - 0.7, 2.75, 15.2], [VAN_X - 0.4, 2.6, 15.7], [VAN_X, 1.35, doorZ + 3], [VAN_X, 1.25, doorZ + 2], 40], // the doors open; the first crates
    [15.6, UP, [-9.6, 2.3, 16.6], [-10.2, 2.2, 16.2], [LIFT_X + 0.6, 1.25, doorZ + 0.7], [LIFT_X + 0.4, 1.25, doorZ + 0.5], 38], // the rest, and the escort's case
    [UP, IN - 0.2, [-10.0, 0.8, 17.0], [-10.0, 1.1, 16.8], [LIFT_X, 1.6, doorZ], [LIFT_X - 0.6, 3.1, doorZ], 48], // the platform rises
    [IN - 0.2, SHUT, [-11.9, 5.3, 15.4], [-12.5, 5.1, 15.9], [LIFT_X - 1.0, 3.5, doorZ], [LIFT_X - 2.2, 3.4, doorZ], 44], // into the hold
    [SHUT, END, [-10.6, 1.75, 12.6], [-10.75, 1.75, 12.9], [LIFT_X - 1.2, 2.7, doorZ], [LIFT_X - 1.2, 2.7, doorZ], 42], // the door closes, watched
  ];
  const state = { prepped: false, started: false, t0: 0, done: false, t: 0, vanGone: false };
  let lastBeep = 0;

  function stand(p, x, z, yaw) { p.position.set(x, apronY, z); p.rotation.y = yaw; p.userData.walking = false; p.userData.holding = false; }
  function setLoader(x, bridgeY, liftY) {
    loader.position.set(x, apronY, doorZ); loader.rotation.y = yawFor(-1, 0);
    bridge.position.y = bridgeY; for (const r of rams) { r.scale.y = bridgeY - 0.75; r.position.y = 0.75 + (bridgeY - 0.75) / 2; }
    lift.position.y = liftY;
    const rise = Math.max(0.06, liftY - 0.82), sp = Math.sqrt(Math.max(0.01, ARM * ARM - rise * rise)), ang = Math.atan2(rise, sp);
    for (const m of arms) { m.position.set(-3.4 + sp / 2, 0.82 + rise / 2, m.position.z); m.rotation.z = m.userData.d * ang; }
  }
  // Before the van comes: the loader stands ready at the open hold, with the watcher by the baggage carts
  function prep() {
    if (state.prepped || state.done) return;
    state.prepped = true; root.visible = true; van.visible = false;
    setLoader(dockX, TOP, FLOOR); door.setOpen(1);
    watcher.visible = true; stand(watcher, -11.9, 15.6, faceYaw(LIFT_X + 11.9, doorZ - 15.6));
  }
  function update(now) {
    if (!state.started || state.done) return;
    const t = state.t = (now - state.t0) / 1000;
    const blink = (Math.sin(now / 90) > 0.2) ? 2.6 : 0.15;
    loaderBeacon.material.emissiveIntensity = blink; vanBeacon.material.emissiveIntensity = t < OUT || t > END ? blink : 0.1;

    // Loader: the platform waits level with the van's floor, lifts to the hold, and afterwards it all backs away
    const away = span(t, END + 2, END + 14);
    setLoader(dockX + away * 5.2, lerp(TOP, 1.9, span(t, END, END + 2)), lerp(FLOOR, TOP, span(t, UP + 0.2, IN - 0.5) - span(t, END, END + 2)));
    door.setOpen(1 - span(t, SHUT + 0.3, END - 0.9));

    // Van: up the road, then (after the cut) backing up; it drives off when the film is over
    if (t < CUT) { van.position.set(ROAD.x, apronY, lerp(ROAD.z0, ROAD.z1, t / CUT)); van.rotation.y = yawFor(0, -1); }
    else { van.position.set(VAN_X, apronY, VAN_Z + 7.2 * (1 - span(t, CUT - 1.6, OUT - 2)) + 34 * Math.max(0, (t - END - 1) / 12) ** 1.6); van.rotation.y = yawFor(0, 1); }
    state.vanGone = t > END + 13; van.visible = !state.vanGone;
    const dOpen = span(t, OUT - 1.3, OUT + 0.2) - span(t, UP - 0.4, UP + 1.4);
    for (const d of vanDoors) d.rotation.y = d.userData.s * dOpen * 1.9;
    if (t > CUT && t < OUT - 2.2 && now - lastBeep > 700) { lastBeep = now; beep?.(van.position); }

    // The crates wait nose to tail in the van, roll out one by one onto the platform, turn along it, and go up
    for (let i = 0; i < 4; i++) {
      const c = cases[i], t0 = OUT + i * 1.75, tIn = IN + i * 1.1;
      const z0 = -(VAN_Z - doorZ - 3.33) - 0.68 - i * 0.93, across = ease((t - t0) / 1.5), along = i === 3 ? 0 : ease((t - t0 - 1.35) / 0.9), k = ease((t - tIn) / 2.1);
      if (t < OUT) { // still riding in the van
        if (c.parent !== van) van.add(c);
        c.position.set(-3.33 + 0.68 + i * 0.93, FLOOR, 0); c.rotation.y = Math.PI / 2; c.visible = van.visible && t > CUT;
      } else {
        if (c.parent !== lift) lift.add(c);
        c.rotation.y = 0; c.position.set(lerp(lerp(SLOT[3][0], SLOT[i][0], along), 5.4, k), 0.08 * across, lerp(z0, 0, across)); c.visible = k < 1;
      }
    }
    // The escort brings the fifth piece in person, sets it down on the platform and stays with it
    const c = cases[4], film = t > CUT && t < END, wk = Math.min(1, Math.max(0, (t - CASE_T) / caseWalk)), down = ease((t - CASE_DOWN) / 0.8), kIn = ease((t - IN - 4.1) / 2.0);
    escort.visible = film;
    escort.position.set(lerp(caseFrom.x, caseTo.x, wk), apronY, lerp(caseFrom.z, caseTo.z, wk));
    escort.rotation.y = wk < 1 ? faceYaw(caseTo.x - caseFrom.x, caseTo.z - caseFrom.z) : lerp(faceYaw(caseTo.x - caseFrom.x, caseTo.z - caseFrom.z), -Math.PI / 2, down);
    if (wk < 1 && escort.rotation.y > 0) escort.rotation.y -= Math.PI * 2; // turn the short way
    escort.userData.walking = wk > 0 && wk < 1; escort.userData.holding = down < 1;
    if (down <= 0) { // in the escort's hands
      if (c.parent !== root) root.add(c);
      const y = escort.rotation.y; c.visible = film; c.rotation.y = y; c.position.set(escort.position.x + Math.sin(y) * 0.42, apronY + 0.9, escort.position.z + Math.cos(y) * 0.42);
    } else {
      if (c.parent !== lift) lift.attach(c);
      if (down < 1) { const h = { x: caseTo.x - 0.42, z: caseTo.z }; c.position.set(lerp(LIFT_X - h.x, SLOT[4][0], down), lerp(apronY + 0.9 - (apronY + FLOOR), 0.08, down) + Math.sin(down * Math.PI) * 0.3, lerp(doorZ - h.z, SLOT[4][1], down)); c.rotation.y = 0; }
      else c.position.set(lerp(SLOT[4][0], 5.4, kIn), 0.08, lerp(SLOT[4][1], 0, Math.min(1, kIn * 2)));
      c.visible = kIn < 1;
    }
    // Two guards either side of the van's doors, facing out
    handlers.forEach((p, i) => { p.visible = film; stand(p, VAN_X + (i ? -1.95 : 2.9), doorZ + (i ? 2.3 : 6.2), i ? -2.2 : 1.9); });
    watcher.visible = t < END + 6;

    if (t > GONE) finish();
  }
  function start(now = performance.now()) { if (state.started || state.done) return; prep(); state.started = true; state.t0 = now; }
  // Point a camera at the film. Returns false when it is not running.
  const _look = new THREE.Vector3();
  function shot(camera) {
    const t = state.t, s = !state.done && state.started && SHOTS.find(s => t >= s[0] && t < s[1]);
    if (!s) return false;
    const k = (t - s[0]) / (s[1] - s[0]), at = (a, b, i) => lerp(a[i], b[i], k) + (i === 1 ? apronY : 0);
    camera.position.set(at(s[2], s[3], 0), at(s[2], s[3], 1), at(s[2], s[3], 2));
    camera.lookAt(_look.set(at(s[4], s[5], 0), at(s[4], s[5], 1), at(s[4], s[5], 2)));
    if (camera.fov !== s[6]) { camera.fov = s[6]; camera.updateProjectionMatrix(); }
    return true;
  }
  const skip = (now = performance.now()) => { if (state.started && !state.done && state.t < END) { state.t0 = now - END * 1000; update(now); } };
  // Everything gone, the hold door shut (all loaded, or take-off)
  function finish() {
    state.done = true; state.vanGone = true; root.visible = false; door.setOpen(0);
    for (const p of [...handlers, escort, watcher]) p.visible = false;
  }
  return { prep, start, update, shot, skip, finish, state, root, van, CUT, END };
}
