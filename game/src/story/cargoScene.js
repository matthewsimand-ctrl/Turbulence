// The secured consignment (Act I foreshadowing). Seen through the Gate 03 windows before boarding:
//  1. A lower-deck container loader drives up and docks at EV-312's aft hold door, raising its bridge.
//  2. An armoured security van pulls up alongside. Its crew carry four black hard cases to the loader's platform;
//     a fifth, aluminium case with a red security seal is carried by an escort in person.
//  3. The platform lifts, the cases roll into the hold, the hold door closes, and both vehicles leave.
// A ground-crew member stands by the baggage carts watching the whole thing, then walks off.
// Nothing is labelled. It should read as ordinary airport work that is slightly too careful.
//
// createCargoScene(deps) builds everything (hidden until start()) and returns { start, update, finish, state }.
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

  // ------------------------------------------------------------------ loader (local +x = the end that docks)
  const loader = new THREE.Group(); loader.name = 'Container loader'; root.add(loader);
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
  const lift = new THREE.Group(); lift.position.set(-1.45, 0.62, 0); loader.add(lift);
  {
    const v = new Vehicle('Loader platform');
    v.box([4.1, 0.16, LW], [0, -0.08, 0], MAT.chassis, { r: 0.02 });
    for (let x = -1.85; x <= 1.86; x += 0.37) v.cyl(0.045, LW - 0.25, [x, 0.03, 0], MAT.steel, { axis: 'z', seg: 10 });
    for (const s of [-1, 1]) v.box([4.1, 0.12, 0.07], [0, 0.12, s * (LW / 2 - 0.04)], yellow, { r: 0.01 });
    v.box([0.07, 0.3, LW], [-2.02, 0.2, 0], yellow, { r: 0.01 }); // end stop
    lift.add(v.finish());
  }
  const armMat = MAT.chassis, ARM = 3.8, arms = [];
  for (const s of [-1, 1]) for (const d of [1, -1]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(ARM, 0.12, 0.07), armMat); m.castShadow = true; m.userData.d = d; m.position.z = s * 1.05; loader.add(m); arms.push(m);
  }
  // Front bridge platform with the operator's cab, on two rams
  const bridge = new THREE.Group(); bridge.position.set(2.15, 1.9, 0); loader.add(bridge);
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
  for (const z of [-0.8, 0.8]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1, 12), MAT.chrome); m.position.set(2.15, 0, z); loader.add(m); rams.push(m); }
  const loaderBeacon = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.15, 14), new THREE.MeshStandardMaterial({ color: '#ff9a1a', emissive: '#ff8a00', emissiveIntensity: 0.2 }));
  loaderBeacon.position.set(-0.6, 1.4, -1.55); bridge.add(loaderBeacon);

  // ------------------------------------------------------------------ armoured van (local +x = front)
  const van = new THREE.Group(); van.name = 'Armoured van'; root.add(van);
  const vanDoors = [];
  {
    const v = new Vehicle('Armoured van'), grey = paint('#3b434f', { rough: 0.5, clearcoat: 0.4 });
    chassis(v, -3.1, 2.5, { y: 0.75, width: 1.0 });
    truckCab(v, 0.95, '#3b434f', { len: 1.75, width: 2.3, h: 2.45 });
    v.box([4.15, 1.85, 2.4], [-1.13, 1.86, 0], grey, { r: 0.07 });
    for (const y of [1.25, 2.35]) for (const s of [-1, 1]) v.box([4.0, 0.05, 0.03], [-1.13, y, s * 1.215], MAT.chassis, { r: 0.01 }); // armour seams
    for (const s of [-1, 1]) for (const x of [0.4, -0.3]) v.box([0.3, 0.16, 0.02], [x, 2.35, s * 1.215], MAT.glass, { r: 0.01 }); // small armoured windows
    for (const s of [-1, 1]) v.box([0.16, 0.16, 0.02], [-0.9, 1.55, s * 1.215], MAT.chassis, { r: 0.04 }); // port
    v.box([1.2, 0.18, 0.8], [-1.6, 2.86, 0], MAT.chassis, { r: 0.05 }); // roof vent
    v.box([0.06, 0.6, 2.3], [-3.22, 2.55, 0], grey, { r: 0.02 });
    v.box([0.22, 0.26, 2.42], [-3.3, 0.7, 0], MAT.blackPlastic, { r: 0.04 });
    for (const s of [-1, 1]) v.box([0.04, 0.3, 0.18], [-3.24, 1.1, s * 1.02], MAT.tailLight, { r: 0.02 });
    for (const z of [-1.05, 1.05]) { v.wheel(1.95, z, { r: 0.46, w: 0.3 }); v.wheel(-1.85, z, { r: 0.46, w: 0.28, dual: true }); }
    v.arches(1.95, 0.46, 1.17);
    v.decals(lettering('HALVARD SECURE', { color: '#d9dee4', size: 104, weight: 700 }), [2.6, 0.34], -1.2, 1.95, 1.2);
    v.decals(decalMaterial(256, 256, g => { g.strokeStyle = '#d9dee4'; g.lineWidth = 18; g.beginPath(); g.arc(128, 128, 96, 0, Math.PI * 2); g.stroke(); g.fillStyle = '#d9dee4'; g.font = '800 120px "Segoe UI", Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', 128, 136); }), [0.5, 0.5], 0.45, 1.65, 1.2);
    van.add(v.finish());
    // rear doors, hinged at the outer edges
    for (const s of [-1, 1]) {
      const pivot = new THREE.Group(); pivot.position.set(-3.25, 1.75, s * 1.18); van.add(pivot);
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.6, 1.16), grey); leaf.position.set(0, 0, -s * 0.58); leaf.castShadow = true; pivot.add(leaf);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.22), MAT.chrome); handle.position.set(-0.04, 0, -s * 1.0); pivot.add(handle);
      pivot.userData.s = s; vanDoors.push(pivot);
    }
  }
  const vanBeacon = loaderBeacon.clone(); vanBeacon.material = loaderBeacon.material.clone(); vanBeacon.position.set(1.8, 2.55, 0); van.add(vanBeacon);

  // ------------------------------------------------------------------ the cases
  const cases = [];
  function hardCase(special) {
    const v = new Vehicle(special ? 'Sealed aluminium case' : 'Hard case');
    const [L, H, W] = special ? [0.5, 0.3, 0.38] : [0.64, 0.42, 0.48];
    const shell = special ? MAT.steel : paint('#22252a', { rough: 0.6, clearcoat: 0.2 });
    v.box([L, H, W], [0, H / 2, 0], shell, { r: 0.035 });
    for (const y of [H * 0.3, H * 0.7]) v.box([L + 0.012, 0.02, W + 0.012], [0, y, 0], special ? MAT.chrome : MAT.chassis, { r: 0.006 });
    for (const x of [-1, 1]) for (const z of [-1, 1]) for (const y of [0.02, H - 0.02]) v.box([0.07, 0.06, 0.07], [x * (L / 2 - 0.02), y, z * (W / 2 - 0.02)], MAT.chrome, { r: 0.01 });
    for (const x of [-0.14, 0.14]) v.box([0.07, 0.05, 0.02], [x, H * 0.62, W / 2 + 0.008], MAT.chrome, { r: 0.008 });
    v.box([0.2, 0.035, 0.04], [0, H + 0.02, 0], MAT.blackPlastic, { r: 0.015 });
    if (special) { // red wire seal through the latches, with its tag
      v.box([0.04, 0.012, 0.012], [0, H * 0.62, W / 2 + 0.02], MAT.reflectiveRed, { r: 0.004 });
      v.box([0.06, 0.09, 0.004], [0.05, H * 0.5, W / 2 + 0.03], MAT.reflectiveRed, { r: 0.004 });
      v.decal(lettering('0074419', { color: '#ffffff', size: 120, bg: '#b3221d' }), [0.2, 0.05], [0, 0.07, W / 2 + 0.006], 1);
    } else v.decal(lettering('VAL', { color: '#e8e8e8', size: 130, weight: 700 }), [0.16, 0.06], [0.16, H * 0.45, W / 2 + 0.006], 1);
    const g = v.finish(); g.userData.size = [L, H, W];
    return g;
  }
  for (let i = 0; i < 5; i++) { const c = hardCase(i === 4); c.visible = false; root.add(c); cases.push(c); }
  // where each case ends up on the platform (lift-local x along the rollers, z across)
  const SLOT = [[-1.4, -0.65], [-1.4, 0.65], [-0.55, -0.65], [-0.55, 0.65], [0.45, 0]];

  // ------------------------------------------------------------------ people
  const handlers = [person({ model: 'men_Suit', role: 'crew', skin: '#c58c66', hair: '#1c1410', seed: 41 }), person({ model: 'women_Suit', role: 'crew', skin: '#e8c3a0', hair: '#3a2416', seed: 42 })];
  const escort = person({ model: 'men_Suit', role: 'crew', skin: '#7a4f33', hair: '#0f0b08', seed: 43 });
  const watcher = person({ model: 'men_Casual_2', role: 'crew', skin: '#d7a884', hair: '#4a3020', seed: 44 });
  for (const p of [...handlers, escort, watcher]) { p.visible = false; p.position.y = apronY; root.add(p); }

  // ------------------------------------------------------------------ choreography (seconds from start)
  // The van comes up the service road, swings left and parks beyond the loader, side-on to the gate windows; its
  // rear doors face the terminal, so the crew carry the cases across open apron in full view.
  const V0 = [-9.8, 56], V1 = [-9.8, doorZ + 6], V2 = [-13.5, doorZ + 6];
  const vbez = k => { const u = 1 - k; return [u * u * V0[0] + 2 * u * k * V1[0] + k * k * V2[0], u * u * V0[1] + 2 * u * k * V1[1] + k * k * V2[1]]; };
  const vbezD = k => [2 * (1 - k) * (V1[0] - V0[0]) + 2 * k * (V2[0] - V1[0]), 2 * (1 - k) * (V1[1] - V0[1]) + 2 * k * (V2[1] - V1[1])];
  const VAN_REAR = () => new THREE.Vector3(-9.4, apronY, doorZ + 4.4);
  const L0 = [-11.4, 52], L1 = [-11.4, doorZ], L2 = [dockX, doorZ];
  const bez = k => { const u = 1 - k; return [u * u * L0[0] + 2 * u * k * L1[0] + k * k * L2[0], u * u * L0[1] + 2 * u * k * L1[1] + k * k * L2[1]]; };
  const bezD = k => [2 * (1 - k) * (L1[0] - L0[0]) + 2 * k * (L2[0] - L1[0]), 2 * (1 - k) * (L1[1] - L0[1]) + 2 * k * (L2[1] - L1[1])];
  const DROP = [new THREE.Vector3(dockX + 2.85, apronY, doorZ + 2.25), new THREE.Vector3(dockX + 1.45, apronY, doorZ + 2.25)];
  // Trips: who carries which case, and when they set off from the van
  const TRIPS = [[0, 0, 24], [1, 1, 27], [0, 2, 30.5], [1, 3, 33.5], [2, 4, 37]];
  const WALK = 1.3, PLACE = 0.7;
  const state = { started: false, t0: 0, done: false, t: 0 };
  let lastBeep = 0;

  function place(p, x, z, yaw, walking, holding) { p.position.set(x, apronY, z); if (yaw !== null) p.rotation.y = yaw; p.userData.walking = walking; p.userData.holding = holding; }
  function walkAlong(p, a, b, t, t0, holding) { // returns the progress 0..1 along a -> b at WALK speed
    const d = Math.hypot(b.x - a.x, b.z - a.z), k = Math.min(1, Math.max(0, (t - t0) / (d / WALK)));
    place(p, lerp(a.x, b.x, k), lerp(a.z, b.z, k), faceYaw(b.x - a.x, b.z - a.z), k > 0 && k < 1, holding);
    return k;
  }

  function walkPath(p, pts, t, t0, holding) { // along several points in turn
    let tt = t0;
    for (let i = 0; i < pts.length - 1; i++) { const d = pts[i].distanceTo(pts[i + 1]) / WALK; if (t < tt + d || i === pts.length - 2) return walkAlong(p, pts[i], pts[i + 1], t, tt, holding); tt += d; }
  }
  function update(now) {
    if (!state.started || state.done) return;
    const t = state.t = (now - state.t0) / 1000;
    const blink = (Math.sin(now / 90) > 0.2) ? 2.6 : 0.15;
    loaderBeacon.material.emissiveIntensity = blink; vanBeacon.material.emissiveIntensity = t < 20 || (t > 63 && t < 80) ? blink : 0.1;

    // Loader in (0-12 s) and out (80-96 s, reversing)
    const kin = span(t, 0, 12), kout = span(t, 80, 96), k = kout > 0 ? 1 - kout : kin;
    const [lx, lz] = bez(k), [dx, dz] = bezD(Math.max(0.001, Math.min(0.999, k)));
    loader.position.set(lx, apronY, lz); loader.rotation.y = yawFor(dx, dz);
    loader.visible = t < 97;
    // Bridge up to the hold sill once docked, the platform's scissor lift up and down
    const hb = lerp(1.9, 3.05, span(t, 10, 15) - span(t, 77, 80));
    bridge.position.y = hb; for (const r of rams) { r.scale.y = hb - 0.75; r.position.y = 0.75 + (hb - 0.75) / 2; }
    const hl = lerp(0.62, 3.05, span(t, 42, 50) - span(t, 62, 69));
    lift.position.y = hl;
    const rise = Math.max(0.06, hl - 0.82), sp = Math.sqrt(Math.max(0.01, ARM * ARM - rise * rise)), ang = Math.atan2(rise, sp);
    for (const m of arms) { m.position.set(-3.4 + sp / 2, 0.82 + rise / 2, m.position.z); m.rotation.z = m.userData.d * ang; }
    // Hold door: opens as the loader docks, closes once the cases are in
    door.setOpen(span(t, 11, 15) - span(t, 66, 70));

    // Van in (6-19 s), rear doors (21-23 open, 64-66 close), reverses out (67-80 s)
    const vin = span(t, 6, 19), vout = span(t, 67, 80);
    const vk = Math.min(0.999, Math.max(0.001, vin - vout)), [vx, vz] = vbez(vk), [vdx, vdz] = vbezD(vk);
    van.position.set(vx, apronY, vz); van.rotation.y = yawFor(vdx, vdz);
    van.visible = t > 5.5 && t < 81;
    const dOpen = span(t, 21, 23) - span(t, 64, 66);
    for (const d of vanDoors) d.rotation.y = d.userData.s * dOpen * 1.9;
    if (vout > 0 && vout < 1 && now - lastBeep > 900) { lastBeep = now; beep?.(van.position); }

    // Van crew: step out of the cab (20 s), walk round to the back, carry the cases, then return to the cab
    const crew = [...handlers, escort], rear = VAN_REAR(), cab = new THREE.Vector3(-15.0, apronY, doorZ + 7.5), corner = new THREE.Vector3(-9.3, apronY, doorZ + 7.5);
    crew.forEach((p, i) => {
      p.visible = t > 18 && t < 67.5;
      const wait = new THREE.Vector3(-8.9 - i * 0.6, apronY, doorZ + 3.7 + i * 0.35);
      if (t < 23.5) { walkPath(p, [cab, corner, wait], t, 18 + i * 0.4, false); return; }
      const trips = TRIPS.filter(tr => tr[0] === i);
      let busy = false;
      for (const [, ci, ts] of trips) {
        const drop = DROP[ci % 2], c = cases[ci], dWalk = rear.distanceTo(drop) / WALK;
        if (t >= ts && t < ts + dWalk + PLACE + dWalk) {
          busy = true;
          if (t < ts + dWalk) { // carrying
            walkAlong(p, rear, drop, t, ts, true);
            const f = new THREE.Vector3(Math.sin(p.rotation.y), 0, Math.cos(p.rotation.y));
            c.visible = true; if (c.parent !== root) root.attach(c);
            c.position.set(p.position.x + f.x * 0.42, apronY + 0.78, p.position.z + f.z * 0.42); c.rotation.set(0, p.rotation.y + Math.PI / 2, 0);
          } else if (t < ts + dWalk + PLACE) { // set it down on the platform and slide it to its slot
            place(p, drop.x, drop.z, faceYaw(0, -1), false, true);
            if (c.parent !== lift) lift.attach(c);
            const kk = ease((t - ts - dWalk) / PLACE), [sx, sz] = SLOT[ci];
            c.position.lerp(new THREE.Vector3(sx, 0.08, sz), kk); c.rotation.set(0, lerp(c.rotation.y, 0, kk), 0);
          } else walkAlong(p, drop, wait, t, ts + dWalk + PLACE, false);
        } else if (t >= ts + dWalk + PLACE + dWalk && c.parent !== lift) { lift.attach(c); c.position.set(SLOT[ci][0], 0.08, SLOT[ci][1]); c.rotation.set(0, 0, 0); c.visible = true; }
      }
      if (busy) return;
      const post = new THREE.Vector3(-12.3, apronY, doorZ + 3.1);
      if (i === 2 && t > 41 && t < 62) { place(p, post.x, post.z, faceYaw(-1, -0.5), false, false); return; } // the escort stays by the loader
      if (t > 62) { walkPath(p, [i === 2 ? post : wait, corner, cab], t, 62 + i * 0.3, false); return; }
      place(p, wait.x, wait.z, faceYaw(-1, -0.6), false, false);
    });
    // Up on the bridge: the cases roll forward across the rollers and into the hold, one after another
    cases.forEach((c, i) => {
      const t1 = 51 + i * 1.6, kk = ease((t - t1) / 2.6);
      if (t < t1 || c.parent !== lift) return;
      const [sx, sz] = SLOT[i];
      c.position.set(lerp(sx, 5.2, kk), 0.08, lerp(sz, 0, Math.min(1, kk * 2)));
      c.visible = kk < 1;
    });

    // The watcher: by the baggage carts from the start, watching the loader; wanders off at 74 s
    watcher.visible = t < 86;
    const wFrom = new THREE.Vector3(-11.9, apronY, 15.6), wTo = new THREE.Vector3(-11.6, apronY, 4.0);
    if (t < 74) place(watcher, wFrom.x, wFrom.z, faceYaw(dockX + 2 - wFrom.x, doorZ - wFrom.z), false, false);
    else walkAlong(watcher, wFrom, wTo, t, 74, false);

    if (t > 97) finish();
  }
  function start(now = performance.now()) { if (state.started) return; state.started = true; state.t0 = now; root.visible = true; }
  // Skip to the end (take-off, or a new game): everything gone, the hold door shut
  function finish() {
    state.done = true; root.visible = false; door.setOpen(0);
    for (const p of [...handlers, escort, watcher]) p.visible = false;
  }
  return { start, update, finish, state, root, van };
}
