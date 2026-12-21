// Puzzle 5 in the world: the stations of the crew galley (ingredients, ovens, brewers, worktop, amber bottle, trays,
// waste), the food models, what the player is carrying, and the meals once served. Rules and timings are in
// galleyService.js; this file only draws that state and says which station is being aimed at.
import * as THREE from 'three';
import { heatState, HEAT, HOLD } from './galleyService.js';
import { SEATS, nameOf } from './mealOrders.js';

const OFF_LAYER = 5; // raycasts and cameras use layers 0 and 1: anything on 5 can be neither seen nor aimed at
const TOP = 1.0225; // the worktop surface

export function createGalleyStations({ kit, service, camera, cx, F, W, seats }) {
  const { rbox, box, cylinder, material, canvasTexture, plane, M, world, add } = kit;
  const S = service.state;

  // --- food models: built fresh for each item, origin at the base ---
  const mats = {
    dish: material('#f2f1ec', 0.35, 0.02), rib: material('#5a2f1b', 0.45, 0), glaze: material('#7a3d1c', 0.25, 0), mash: material('#efe2b4', 0.8, 0), green: material('#4f7f35', 0.75, 0), greenLight: material('#86ad4a', 0.75, 0),
    salmon: material('#e98a5b', 0.5, 0), rice: material('#f4f0e4', 0.85, 0), risotto: material('#e2cf9a', 0.8, 0), mushroom: material('#8a6544', 0.7, 0), crust: material('#b9793a', 0.7, 0), burnt: material('#17120f', 0.95, 0),
    tomato: material('#c93a2b', 0.4, 0), melon: material('#f0a24e', 0.5, 0), berry: material('#3f3a7a', 0.45, 0), kiwi: material('#8dbb45', 0.5, 0), glass: material('#cfe6f2', 0.08, 0.1), coffee: material('#24130b', 0.15, 0), water: material('#dbeef6', 0.05, 0.1),
    chamomile: material('#d9a93a', 0.12, 0), breakfast: material('#8a3f16', 0.12, 0), navy: material('#1d2a44', 0.5, 0.1), linen: material('#e9e6dd', 0.95, 0), steel: material('#c9ccd0', 0.28, 0.85), tagY: material('#f3c64a', 0.8, 0), tagR: material('#b3322b', 0.8, 0), paper: material('#efe6cf', 0.9, 0),
    amberGlass: new THREE.MeshStandardMaterial({ color: '#9c5210', roughness: 0.15, metalness: 0.08, transparent: true, opacity: 0.88 }),
    amberRing: new THREE.MeshBasicMaterial({ color: '#4d2b12', transparent: true, opacity: 0.65 }),
  };
  const blob = (g, r, pos, mat, sy = 1) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 9), mat); m.position.set(...pos); m.scale.y = sy; g.add(m); return m; };
  function food(id, burnt = false) {
    const g = new THREE.Group(), c = m => burnt ? mats.burnt : m;
    if (['rib', 'salmon', 'risotto'].includes(id)) { rbox('Dish', [0.2, 0.03, 0.14], [0, 0.015, 0], mats.dish, 0.012, g); }
    if (id === 'rib') {
      rbox('Short rib', [0.085, 0.036, 0.07], [-0.04, 0.045, 0], c(mats.rib), 0.014, g); rbox('Glaze', [0.07, 0.008, 0.055], [-0.04, 0.064, 0], c(mats.glaze), 0.004, g);
      blob(g, 0.034, [0.045, 0.034, -0.028], c(mats.mash), 0.6); for (let i = 0; i < 4; i++) blob(g, 0.013, [0.03 + i * 0.016, 0.037, 0.036], c(mats.green));
    } else if (id === 'salmon') {
      rbox('Salmon', [0.1, 0.026, 0.055], [-0.03, 0.045, -0.02], c(mats.salmon), 0.011, g); rbox('Rice', [0.055, 0.026, 0.1], [0.06, 0.04, 0], c(mats.rice), 0.012, g);
      for (let i = 0; i < 5; i++) blob(g, 0.012, [-0.07 + i * 0.02, 0.036, 0.042], c(mats.green));
    } else if (id === 'risotto') {
      blob(g, 0.075, [0, 0.028, 0], c(mats.risotto), 0.32); for (let i = 0; i < 6; i++) blob(g, 0.014, [Math.cos(i * 2.1) * 0.042, 0.05, Math.sin(i * 2.1) * 0.03], c(mats.mushroom), 0.6);
    } else if (id === 'roll') {
      cylinder('Side plate', 0.055, 0.042, 0.01, [0, 0.005, 0], mats.dish, 20, g); blob(g, 0.04, [0, 0.032, 0], c(mats.crust), 0.72);
    } else if (id === 'salad') {
      cylinder('Bowl', 0.055, 0.036, 0.04, [0, 0.02, 0], mats.dish, 20, g);
      for (let i = 0; i < 9; i++) blob(g, 0.019, [Math.cos(i * 2.4) * 0.03, 0.045 + (i % 3) * 0.006, Math.sin(i * 2.4) * 0.03], i % 4 === 3 ? mats.tomato : i % 2 ? mats.green : mats.greenLight, 0.6);
    } else if (id === 'fruit') {
      cylinder('Fruit cup', 0.04, 0.03, 0.055, [0, 0.0275, 0], mats.glass, 18, g);
      for (let i = 0; i < 8; i++) blob(g, 0.013, [Math.cos(i * 2.4) * 0.022, 0.058, Math.sin(i * 2.4) * 0.022], [mats.melon, mats.berry, mats.kiwi, mats.tomato][i % 4]);
    } else if (id === 'sparkling') {
      cylinder('Water glass', 0.029, 0.025, 0.1, [0, 0.05, 0], mats.glass, 18, g); cylinder('Water', 0.026, 0.026, 0.002, [0, 0.101, 0], mats.water, 18, g);
    }
    return g;
  }
  function cup(it) {
    const g = new THREE.Group();
    cylinder('Saucer', 0.055, 0.04, 0.008, [0, 0.004, 0], mats.dish, 22, g); cylinder('Cup', 0.037, 0.027, 0.065, [0, 0.041, 0], mats.dish, 22, g);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.005, 8, 16), mats.dish); handle.position.set(0.043, 0.042, 0); g.add(handle);
    if (it.liquid) cylinder('Drink', 0.033, 0.033, 0.002, [0, 0.075, 0], it.liquid === 'coffee' ? mats.coffee : it.tea ? mats[it.tea] : mats.water, 22, g);
    if (it.over) cylinder('Spill', 0.052, 0.052, 0.003, [0, 0.01, 0], it.liquid === 'coffee' ? mats.coffee : mats.water, 22, g);
    if (it.tea) box('Tea tag', [0.016, 0.02, 0.002], [0.012, 0.045, 0.039], it.tea === 'chamomile' ? mats.tagY : mats.tagR, { parent: g });
    if (it.dosed) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.016, 0.024, 20), mats.amberRing);
      ring.rotation.x = -Math.PI / 2; ring.position.set(0, 0.077, 0); g.add(ring);
    }
    return g;
  }
  const model = it => it.type === 'cup' ? cup(it) : food(it.id, heatState(it) === 'burnt');
  // A laid tray, long side along x, with whatever has been put on it
  function trayModel(seat, tray) {
    const g = new THREE.Group();
    rbox('Meal tray', [0.46, 0.014, 0.33], [0, 0.007, 0], mats.navy, 0.006, g);
    box('Napkin', [0.07, 0.004, 0.2], [-0.18, 0.016, 0.03], mats.linen, { parent: g });
    for (const dx of [-0.192, -0.168]) box('Cutlery', [0.01, 0.004, 0.15], [dx, 0.02, 0.03], mats.steel, { parent: g });
    const put = (m, x, z) => { m.position.set(x, 0.014, z); g.add(m); };
    if (tray.main) put(model(tray.main), -0.02, 0.05);
    if (tray.side) put(model(tray.side), 0.15, 0.07);
    if (tray.drink) put(model(tray.drink), 0.15, -0.085);
    return g;
  }

  // --- stations: an invisible volume to aim at, plus a slot that shows what is on it ---
  const root = new THREE.Group(); root.name = 'Galley stations'; root.userData.noBatch = true; add(root);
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

  // Port wing: chilled mains by the ovens, then sides and water aft of the sink
  const px = cx - 2.52;
  [['rib', -30.0], ['salmon', -29.74], ['risotto', -29.48], ['salad', -28.66], ['fruit', -28.42], ['roll', -28.18], ['sparkling', -27.92]].forEach(([id, z]) => {
    const kind = HEAT[id] && id !== 'roll' ? 'main' : id === 'sparkling' ? 'drink' : 'side';
    for (const dx of [-0.12, 0.09]) { const m = food(id); m.position.set(px + dx, TOP, z); if (kind === 'main') m.rotation.y = Math.PI / 2; m.scale.setScalar(kind === 'main' ? 0.94 : 1); root.add(m); }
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
    const win = new THREE.Mesh(new THREE.CircleGeometry(0.066, 28), new THREE.MeshBasicMaterial({ color: '#0c0e11', toneMapped: false })); win.position.set(cx + ox, 1.33, F + 0.522); win.raycast = () => {}; root.add(win);
    return { win, show: readout(0.36, 0.085, [cx + ox, 1.515, F + 0.516]) };
  });
  for (const i of [0, 1]) {
    const x = cx - 0.17 + i * 0.34;
    rbox('Worktop mat', [0.28, 0.006, 0.2], [x, TOP + 0.003, F + 0.58], material('#565c64', 0.9, 0), 0.002, root);
    station(`pad:${i}`, [0.3, 0.14, 0.24], [x, TOP + 0.07, F + 0.58]); slot(`pad:${i}`, [x, TOP + 0.006, F + 0.58]);
  }
  // Amber dropper bottle sitting right in front of the lit water niche (between tumblers and worktop mats)
  {
    const vx = cx, vz = F + 0.39;
    const vial = new THREE.Group(); vial.name = 'Amber dropper bottle'; vial.position.set(vx, TOP, vz); root.add(vial);
    cylinder('Bottle body', 0.024, 0.024, 0.082, [0, 0.041, 0], mats.amberGlass, 18, vial);
    cylinder('Bottle shoulder', 0.012, 0.024, 0.018, [0, 0.091, 0], mats.amberGlass, 18, vial);
    cylinder('Bottle collar', 0.013, 0.013, 0.014, [0, 0.107, 0], M.darkSteel, 16, vial);
    cylinder('Dropper bulb', 0.009, 0.011, 0.028, [0, 0.128, 0], material('#1a1d20', 0.85, 0), 14, vial);
    label('DROPS', [vx, TOP + 0.042, vz + 0.026], 0, 0.072, 0.028);
    station('dose:vial', [0.18, 0.18, 0.14], [vx, TOP + 0.09, vz]);
  }
  for (const [id, x, mat] of [['chamomile', 0.41, mats.tagY], ['breakfast', 0.55, mats.tagR]]) {
    rbox('Tea box', [0.11, 0.08, 0.08], [cx + x, TOP + 0.04, F + 0.42], mat, 0.004, root);
    label(id === 'chamomile' ? 'CHAMOMILE' : 'BREAKFAST', [cx + x, TOP + 0.045, F + 0.4615], 0, 0.1, 0.035);
    station(`tea:${id}`, [0.13, 0.14, 0.14], [cx + x, TOP + 0.07, F + 0.42]);
  }
  const taps = {};
  for (const [k, x] of [['coffee', 0.82], ['water', 1.34]]) {
    box('Drip tray', [0.16, 0.01, 0.16], [cx + x, TOP + 0.005, F + 0.56], M.darkSteel, { parent: root });
    rbox('Spout', [0.05, 0.04, 0.13], [cx + x, 1.27, F + 0.51], M.chrome, 0.012, root); cylinder('Nozzle', 0.009, 0.007, 0.03, [cx + x, 1.24, F + 0.555], M.chrome, 12, root);
    const stream = cylinder('Stream', 0.004, 0.004, 0.13, [cx + x, 1.165, F + 0.555], k === 'coffee' ? mats.coffee : mats.water, 8, root); stream.visible = false; stream.raycast = () => {};
    station(`tap:${k}`, [0.4, 0.5, 0.55], [cx + x, 1.26, F + 0.4]); slot(`tap:${k}`, [cx + x, TOP + 0.01, F + 0.555]);
    taps[k] = { stream, show: readout(0.3, 0.08, [cx + x, 1.405, F + 0.458]) };
  }
  for (let i = 0; i < 6; i++) cylinder('Cup stack', 0.037, 0.027, 0.05, [cx + 1.72, TOP + 0.03 + i * 0.026, F + 0.5], mats.dish, 20, root);
  label('CUPS', [cx + 1.72, TOP + 0.022, F + 0.62], 0, 0.1, 0.04); station('take:cup', [0.26, 0.32, 0.3], [cx + 1.74, TOP + 0.16, F + 0.52]);

  // Starboard wing: three tray slots (1C, 6B, 4B), clear of the shifted plates/thermoses/spare trays
  SEATS.forEach((seat, i) => {
    const z = -29.92 + i * 0.52;
    station(`tray:${seat}`, [0.46, 0.2, 0.48], [cx + 2.5, TOP + 0.1, z]); slot(`tray:${seat}`, [cx + 2.47, TOP, z], -Math.PI / 2);
    label(seat, [cx + 2.74, TOP + 0.045, z], -Math.PI / 2, 0.14, 0.09);
  });
  // Waste, by the aft wall
  rbox('Waste bin', [0.34, 0.74, 0.28], [cx + 1.98, 0.37, W - 0.2], material('#8e959c', 0.45, 0.4), 0.02, root);
  box('Waste flap', [0.24, 0.1, 0.012], [cx + 1.98, 0.62, W - 0.345], material('#1d2024', 0.5, 0.2), { parent: root }); label('WASTE', [cx + 1.98, 0.5, W - 0.343], Math.PI, 0.16, 0.05);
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
    rbox('Table leaf', [0.54, 0.018, 0.38], [0, 0, 0], material('#7d848c', 0.5, 0.1), 0.008, table); box('Table arm', [0.03, 0.03, 0.3], [0.255, -0.022, 0.12], M.steel, { parent: table });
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
      if (!it) { o.show('READY', 0, '#5f6f84'); o.win.material.color.set('#0c0e11'); }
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
