// Puzzle 5 in the world: the stations of the crew galley (ingredients, ovens, brewers, worktop, amber bottle, trays,
// waste), the food models, what the player is carrying, and the meals once served. Rules and timings are in
// galleyService.js; this file only draws that state and says which station is being aimed at.
import * as THREE from 'three';
import { heatState, HEAT, HOLD } from './galleyService.js';
import { SEATS, nameOf } from './mealOrders.js';
import { PM, FOOD, foodModel, cupModel, trayBase, ovenFront, brewer, cupStack, saucerStack, teaBox } from '../props.js';

const OFF_LAYER = 5; // raycasts and cameras use layers 0 and 1: anything on 5 can be neither seen nor aimed at
const TOP = 1.0225; // the worktop surface

export function createGalleyStations({ kit, service, camera, cx, F, W, seats }) {
  const { rbox, box, cylinder, material, canvasTexture, plane, M, world, add } = kit;
  const S = service.state;

  // --- food models (props.js): built fresh for each item, origin at the base ---
  const amberGlass = new THREE.MeshStandardMaterial({ color: '#9c5210', roughness: 0.12, metalness: 0.08, transparent: true, opacity: 0.86 });
  const food = foodModel, cup = cupModel;
  const model = it => it.type === 'cup' ? cup(it) : food(it.id, heatState(it) === 'burnt');
  // A laid tray, long side along x, with whatever has been put on it
  function trayModel(seat, tray) {
    const g = new THREE.Group();
    g.add(trayBase());
    const put = (m, x, z) => { m.position.set(x, 0.014, z); g.add(m); };
    if (tray.main) put(model(tray.main), -0.025, 0.05);
    if (tray.side) put(model(tray.side), 0.15, 0.07);
    if (tray.drink) put(model(tray.drink), 0.15, -0.085);
    return g;
  }

  // --- stations: an invisible volume to aim at, plus a slot that shows what is on it ---
  const root = new THREE.Group(); root.name = 'Galley stations'; root.userData.noBatch = true; add(root);
  const fixed = new THREE.Group(); fixed.name = 'Galley fittings'; add(fixed); // what never changes: folded together by the batching
  const hidden = new THREE.MeshBasicMaterial({ visible: false }), hits = {}, slots = {};
  function volume(name, size, pos, userData, parent) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(...size), hidden); m.name = name; m.position.set(...pos);
    Object.assign(m.userData, userData, { noBatch: true, noSettle: true }); m.layers.set(OFF_LAYER); parent.add(m); return m;
  }
  const station = (id, size, pos) => { hits[id] = volume(`Station ${id}`, size, pos, { kind: 'station', station: id, label: '' }, root); };
  const slot = (id, pos, rotY = 0) => { const g = new THREE.Group(); g.position.set(...pos); g.rotation.y = rotY; root.add(g); return (slots[id] = { g, key: '' }); };
  // small printed cards on the worktops
  const card = (text, w, h) => canvasTexture((g, W2, H2) => {
    g.fillStyle = '#f5f3ec'; g.fillRect(0, 0, W2, H2); g.fillStyle = '#13294f'; g.fillRect(0, 0, W2, 10);
    let px = H2 * 0.5; g.textAlign = 'center'; g.textBaseline = 'middle';
    do { g.font = `700 ${px}px "Segoe UI", Arial, sans-serif`; px -= 2; } while (g.measureText(text).width > W2 - 24 && px > 12);
    g.fillText(text, W2 / 2, H2 / 2 + 6);
  }, Math.round(w * 2000), Math.round(h * 2000));
  function label(text, pos, rotY, w = 0.19, h = 0.05) { const m = plane(`Label ${text}`, pos, [w, h], card(text, w, h), [0, rotY, 0], root); m.material.color.set('#c9c9c9'); m.raycast = () => {}; }
  // a small steel foot for a card that stands on the worktop
  function foot(x, z, len, alongZ) { rbox('Card holder', alongZ ? [0.022, 0.012, len] : [len, 0.012, 0.022], [x, TOP + 0.005, z], PM.steel, 0.004, fixed); }

  // Port wing: chilled mains by the ovens, then sides and water aft of the sink
  const px = cx - 2.52;
  [['rib', -30.0], ['salmon', -29.74], ['risotto', -29.48], ['salad', -28.66], ['fruit', -28.42], ['roll', -28.18], ['sparkling', -27.92]].forEach(([id, z]) => {
    const kind = HEAT[id] && id !== 'roll' ? 'main' : id === 'sparkling' ? 'drink' : 'side';
    for (const dx of [-0.12, 0.09]) { const m = food(id); m.position.set(px + dx, TOP, z); if (kind === 'main') m.rotation.y = Math.PI / 2; m.scale.setScalar(kind === 'main' ? 0.94 : 1); fixed.add(m); }
    // each on its own steel chiller pan, with a card in a holder in front
    rbox('Chiller pan', [0.5, 0.004, 0.225], [px - 0.015, TOP + 0.001, z], PM.satin, 0.0015, fixed);
    for (const s of [-1, 1]) { rbox('Pan rim', [0.5, 0.012, 0.006], [px - 0.015, TOP + 0.005, z + s * 0.111], PM.steel, 0.0025, fixed); rbox('Pan rim', [0.006, 0.012, 0.225], [px - 0.015 + s * 0.248, TOP + 0.005, z], PM.steel, 0.0025, fixed); }
    foot(px + 0.309, z, 0.2, true);
    label(nameOf(kind, id), [px + 0.31, TOP + 0.027, z], Math.PI / 2);
    station(`take:${id}`, [0.62, 0.2, 0.235], [px + 0.02, TOP + 0.1, z]);
  });

  // Forward bank: ovens, a clear worktop, the amber dropper bottle, tea, the brewer and hot water, cups
  const readout = (w, h, pos) => {
    const c = document.createElement('canvas'); c.width = 320; c.height = Math.round(320 * h / w);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, toneMapped: false })); m.position.set(...pos); m.raycast = () => {}; root.add(m);
    let last = '';
    return (text, frac, color) => {
      const key = `${text}|${Math.round(frac * 40)}|${color}`; if (key === last) return; last = key;
      const g = c.getContext('2d'); g.fillStyle = '#07090c'; g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = '#1c232c'; g.fillRect(12, c.height - 18, c.width - 24, 9); g.fillStyle = color; g.fillRect(12, c.height - 18, (c.width - 24) * Math.min(1, frac), 9);
      g.font = '700 34px "DM Mono", Consolas, monospace'; g.textAlign = 'center'; g.fillText(text, c.width / 2, c.height * 0.5); t.needsUpdate = true;
    };
  };
  const ovens = [-1.25, -0.68].map((ox, i) => {
    station(`oven:${i}`, [0.52, 0.58, 0.36], [cx + ox, 1.31, F + 0.37]);
    const win = ovenFront(fixed, [cx + ox, 1.31, F + 0.5], canvasTexture);
    return { win, show: readout(0.36, 0.085, [cx + ox, 1.515, F + 0.5095]) };
  });
  for (const i of [0, 1]) {
    const x = cx - 0.17 + i * 0.34;
    // a rubber set-down mat in a steel frame
    rbox('Set-down frame', [0.3, 0.006, 0.22], [x, TOP + 0.002, F + 0.58], PM.steel, 0.002, fixed); rbox('Set-down mat', [0.286, 0.007, 0.206], [x, TOP + 0.0024, F + 0.58], PM.rubber, 0.002, fixed);
    for (let k = 0; k < 11; k++) rbox('Mat rib', [0.27, 0.0015, 0.007], [x, TOP + 0.0062, F + 0.49 + k * 0.018], PM.dark, 0.0006, fixed);
    station(`pad:${i}`, [0.3, 0.14, 0.24], [x, TOP + 0.07, F + 0.58]); slot(`pad:${i}`, [x, TOP + 0.006, F + 0.58]);
  }
  // Amber dropper bottle sitting right in front of the lit water niche (between tumblers and worktop mats)
  {
    const vx = cx, vz = F + 0.39;
    const vial = new THREE.Group(); vial.name = 'Amber dropper bottle'; vial.position.set(vx, TOP, vz); root.add(vial);
    cylinder('Bottle body', 0.024, 0.024, 0.082, [0, 0.041, 0], amberGlass, 18, vial);
    cylinder('Bottle shoulder', 0.012, 0.024, 0.018, [0, 0.091, 0], amberGlass, 18, vial);
    cylinder('Bottle collar', 0.013, 0.013, 0.014, [0, 0.107, 0], M.darkSteel, 16, vial);
    cylinder('Dropper bulb', 0.009, 0.011, 0.028, [0, 0.128, 0], material('#1a1d20', 0.85, 0), 14, vial);
    label('DROPS', [vx, TOP + 0.042, vz + 0.026], 0, 0.072, 0.028);
    station('dose:vial', [0.18, 0.18, 0.14], [vx, TOP + 0.09, vz]);
  }
  for (const [id, x] of [['chamomile', 0.41], ['breakfast', 0.55]]) {
    teaBox(fixed, [cx + x, TOP, F + 0.42], id === 'chamomile' ? 'CHAMOMILE' : 'BREAKFAST', id, canvasTexture);
    station(`tea:${id}`, [0.13, 0.14, 0.14], [cx + x, TOP + 0.07, F + 0.42]);
  }
  const taps = {};
  for (const [k, x] of [['coffee', 0.82], ['water', 1.34]]) {
    brewer(fixed, [cx + x, TOP, F + 0.08], k);
    const stream = cylinder('Stream', 0.004, 0.0032, 0.17, [cx + x, 1.18, F + 0.555], k === 'coffee' ? FOOD.coffee : FOOD.hot, 8, root); stream.visible = false; stream.raycast = () => {};
    station(`tap:${k}`, [0.4, 0.5, 0.55], [cx + x, 1.26, F + 0.4]); slot(`tap:${k}`, [cx + x, TOP + 0.01, F + 0.555]);
    taps[k] = { stream, show: readout(0.3, 0.08, [cx + x, 1.4125, F + 0.5885]) };
  }
  cupStack(fixed, [cx + 1.66, TOP, F + 0.5], 6); cupStack(fixed, [cx + 1.78, TOP, F + 0.46], 5); saucerStack(fixed, [cx + 1.78, TOP, F + 0.585], 9);
  foot(cx + 1.66, F + 0.62, 0.1); label('CUPS', [cx + 1.66, TOP + 0.03, F + 0.621], 0, 0.1, 0.04); station('take:cup', [0.26, 0.32, 0.3], [cx + 1.74, TOP + 0.16, F + 0.52]);

  // Starboard wing: three tray slots (1C, 6B, 4B), clear of the shifted plates/thermoses/spare trays
  SEATS.forEach((seat, i) => {
    const z = -29.92 + i * 0.52;
    station(`tray:${seat}`, [0.46, 0.2, 0.48], [cx + 2.5, TOP + 0.1, z]); slot(`tray:${seat}`, [cx + 2.47, TOP, z], -Math.PI / 2);
    // a non-slip place for the tray, its corners marked
    rbox('Tray place', [0.37, 0.003, 0.49], [cx + 2.47, TOP + 0.001, z], PM.rubber, 0.001, fixed);
    for (const a of [-1, 1]) for (const b of [-1, 1]) { box('Tray corner', [0.05, 0.001, 0.005], [cx + 2.47 + a * 0.153, TOP + 0.003, z + b * 0.238], PM.yellow, { parent: fixed, cast: false }); box('Tray corner', [0.005, 0.001, 0.05], [cx + 2.47 + a * 0.178, TOP + 0.003, z + b * 0.2135], PM.yellow, { parent: fixed, cast: false }); }
    foot(cx + 2.741, z, 0.15, true); label(seat, [cx + 2.74, TOP + 0.052, z], -Math.PI / 2, 0.14, 0.09);
  });
  // Waste, by the aft wall
  {
    const bx = cx + 1.98, bz = W - 0.2, front = bz - 0.14;
    rbox('Waste bin', [0.34, 0.56, 0.28], [bx, 0.32, bz], PM.satin, 0.022, fixed); rbox('Waste bin base', [0.32, 0.05, 0.26], [bx, 0.028, bz], PM.black, 0.01, fixed);
    rbox('Waste bin hood', [0.35, 0.2, 0.29], [bx, 0.69, bz], PM.dark, 0.045, fixed); rbox('Bin liner', [0.346, 0.014, 0.286], [bx, 0.594, bz], PM.rubber, 0.006, fixed);
    rbox('Waste opening', [0.25, 0.112, 0.006], [bx, 0.69, front - 0.004], PM.black, 0.002, fixed);
    rbox('Waste flap', [0.234, 0.098, 0.008], [bx, 0.69, front - 0.011], PM.steel, 0.003, fixed).rotation.x = 0.09;
    rbox('Waste pedal', [0.1, 0.014, 0.06], [bx, 0.03, front - 0.022], PM.steel, 0.005, fixed);
    label('WASTE', [bx, 0.44, front - 0.002], Math.PI, 0.16, 0.05);
  }
  station('bin', [0.36, 0.8, 0.34], [cx + 1.98, 0.4, W - 0.2]);

  // --- carried in front of the camera, on the overlay layer like the boarding pass ---
  const held = new THREE.Group(); held.visible = false; camera.add(held);
  let heldKey = '';
  const itemKey = it => !it ? '' : it.type === 'tray' ? `tray${it.seat}${SEATS.map(s => Object.values(S.tickets[s]?.tray || {}).map(itemKey)).join()}` : `${it.type}${it.id || ''}${heatState(it)}${it.liquid}${it.tea}${it.over}${it.dosed ? 'D' : ''}`;
  function clear(g) { for (const c of [...g.children]) { g.remove(c); c.traverse(o => o.geometry?.dispose()); } }

  // --- the three seats: where trays are handed over, and the tables that carry them afterwards ---
  const guests = {};
  for (const [seat, pod] of Object.entries(seats)) {
    if (!pod) continue;
    const g = new THREE.Group(); g.userData.noBatch = true; g.position.copy(pod.position); g.rotation.copy(pod.rotation); g.name = `Meal service ${seat}`; add(g);
    const sx = pod.userData.seatX, hit = volume(`Seat ${seat} service`, [1.16, 1.0, 1.2], [0, 0.72, 0], { kind: 'mealSeat', seat, label: '' }, g);
    const table = new THREE.Group(); table.position.set(sx, 0.7, -0.27); table.visible = false; g.add(table);
    rbox('Table leaf', [0.54, 0.018, 0.38], [0, 0, 0], PM.satin, 0.008, table); box('Table arm', [0.03, 0.03, 0.3], [0.255, -0.022, 0.12], M.steel, { parent: table });
    guests[seat] = { g, hit, table };
  }
  const enable = (m, on) => { const l = on ? 0 : OFF_LAYER; if (m.userData.onLayer !== l) { m.userData.onLayer = l; m.layers.set(l); } };
  function served(seat, tray) { const t = guests[seat]?.table; if (!t) return; const m = trayModel(seat, tray); m.position.y = 0.009; t.add(m); t.visible = true; }

  // Every frame: show the state
  function update({ talk }) {
    const run = S.phase === 'running', h = S.hand;
    for (const [id, m] of Object.entries(hits)) { const a = run ? service.action(id) : null; enable(m, !!a); if (a) { m.userData.label = a.label; m.userData.idle = !a.run; } }
    const fill = (id, key, make) => { const s = slots[id]; if (s.key === key) return; s.key = key; clear(s.g); const m = make(); if (m) s.g.add(m); };
    for (const i of [0, 1]) {
      fill(`pad:${i}`, itemKey(S.pads[i]), () => S.pads[i] && model(S.pads[i]));
      const it = S.ovens[i], st = it && heatState(it), o = ovens[i];
      if (!it) { o.show('READY', 0, '#5f6f84'); o.win.material.color.set('#2a3038'); }
      else if (st === 'cold') { o.show('HEATING', it.heat / HEAT[it.id], '#ffb020'); o.win.material.color.set('#a85a12'); }
      else if (st === 'hot') { o.show('TAKE OUT', 1 - (it.heat - HEAT[it.id]) / HOLD, '#3cff8a'); o.win.material.color.set('#2fbf6b'); }
      else { o.show('BURNT', 1, '#ff4b3a'); o.win.material.color.set('#7d1d14'); }
    }
    for (const k of ['coffee', 'water']) {
      const c = S.taps[k], t = taps[k], name = k === 'coffee' ? 'COFFEE' : 'HOT WATER';
      fill(`tap:${k}`, itemKey(c), () => c && cup(c)); t.stream.visible = !!c;
      if (!c) t.show(name, 0, '#7fb6e8'); else if (c.over) t.show('OVER', 1, '#ff4b3a'); else if (c.fill >= 1) t.show('FULL', 1, '#3cff8a'); else t.show(name, c.fill, '#ffb020');
    }
    for (const seat of SEATS) {
      const t = S.tickets[seat];
      fill(`tray:${seat}`, t && !t.out ? `t${Object.values(t.tray).map(itemKey).join()}` : '', () => t && !t.out && trayModel(seat, t.tray));
      const gst = guests[seat]; if (!gst) continue;
      const carrying = run && h?.type === 'tray';
      enable(gst.hit, carrying || (talk && !S.served[seat]));
      gst.hit.userData.label = carrying ? (h.seat !== seat ? `This tray is for ${h.seat}` : `Serve the tray to ${seat}`) : `Talk to the passenger in ${seat}`;
    }
    const key = itemKey(h);
    if (key !== heldKey) {
      heldKey = key; clear(held); held.visible = !!h;
      if (h?.type === 'tray') { held.add(trayModel(h.seat, S.tickets[h.seat].tray)); held.position.set(0, -0.36, -0.62); held.rotation.set(0.22, 0, 0); held.scale.setScalar(1); }
      else if (h) { held.add(model(h)); held.position.set(0.24, -0.27, -0.55); held.rotation.set(0.3, -0.35, 0); held.scale.setScalar(1); }
    }
  }
  return { update, held, served, guests, root };
}
