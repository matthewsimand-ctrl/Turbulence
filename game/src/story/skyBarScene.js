// Puzzle 7 in the lounge: the mood lighting (two switch panels), the Light List on the bar, and the Sky Chart on the wall
// behind it with its brass aircraft and the drawer that opens at the end. Rules and artwork: story/skyChart.js.
// Everything is built at load, so nothing is compiled during play. The room's own lights are changed in main.js, from tint.
import * as THREE from 'three';
import { CHART, LIGHTS, MAX_LIT, MENU, PALE, POINTS, START, drawChart, drawMenu, drawLine, byWhiteLight, createSkyPuzzle } from './skyChart.js';

const W = 1.36, H = W * CHART.h / CHART.w, CHART_Y = 1.475, LINE_SCALE = 0.8;
const LED = [[1, 0.045, 0.03], [0.05, 0.78, 0.2], [0.06, 0.22, 1]].map(c => new THREE.Vector3(...c)); // linear light

export function createSkyBar({ kit, camera, cx, U, barZ, wallZ, onEvent }) {
  const { material, canvasTexture, rbox, box, cylinder, mesh, add, brass } = kit;
  const own = (...list) => { for (const o of list) o.userData.noBatch = true; }; // moves, changes or is aimed at: everything else is folded together at load
  const walnut = material('#3c2618', 0.42, 0.06), dark = material('#17191d', 0.45, 0.35), marble = material('#2c2a29', 0.22, 0.1);
  const aniso = t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

  // --- printed in three inks: how the paper answers each light ---
  const led = new THREE.Vector3(), room = { led: { value: led }, white: { value: 1 } }, hand = { led: { value: new THREE.Vector3() }, white: { value: 1 } };
  const inkMaterial = (map, u) => new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, led: u.led, white: u.white, sun: { value: LED[0] }, aur: { value: LED[1] }, mid: { value: LED[2] } }, toneMapped: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    // red, green and blue in the print say how much of each circuit's light comes back. By white light the inks are only a ghost.
    fragmentShader: `varying vec2 vUv; uniform sampler2D map; uniform vec3 led, sun, aur, mid; uniform float white;
      void main() { vec3 ink = texture2D(map, vUv).rgb; float k = max(ink.r, max(ink.g, ink.b)); vec3 ghost = mix(vec3(1.0), ink / max(k, 0.001), vec3(${PALE.join(', ')}));
        vec3 c = white * vec3(0.72, 0.68, 0.59) * k * ghost + led.x * ink.r * sun + led.y * ink.g * aur + led.z * ink.b * mid;
        gl_FragColor = vec4(min(c, 1.0) * 0.92, 1.0);
        #include <colorspace_fragment>
      }`,
  });

  // --- the chart, over a walnut console, on the wall behind the bar (local +z faces the room) ---
  const wall = new THREE.Group(); wall.name = 'Sky Chart'; wall.position.set(cx + 2.72, U, wallZ); wall.rotation.y = Math.PI; add(wall);
  const flat = (name, w, h, mat, pos, rot = [0, 0, 0], parent = wall) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.name = name; m.position.set(...pos); m.rotation.set(...rot); parent.add(m); return m; };
  for (const [n, s, p] of [['top', [W + 0.12, 0.06, 0.05], [0, CHART_Y + H / 2 + 0.03, 0.025]], ['foot', [W + 0.12, 0.06, 0.05], [0, CHART_Y - H / 2 - 0.03, 0.025]], ['left', [0.06, H + 0.02, 0.05], [-W / 2 - 0.03, CHART_Y, 0.025]], ['right', [0.06, H + 0.02, 0.05], [W / 2 + 0.03, CHART_Y, 0.025]]]) rbox(`Chart frame ${n}`, s, p, walnut, 0.012, wall);
  for (const [s, p] of [[[W + 0.01, 0.006, 0.03], [0, CHART_Y + H / 2, 0.03]], [[W + 0.01, 0.006, 0.03], [0, CHART_Y - H / 2, 0.03]], [[0.006, H, 0.03], [-W / 2, CHART_Y, 0.03]], [[0.006, H, 0.03], [W / 2, CHART_Y, 0.03]]]) box('Chart brass bead', s, p, brass, { parent: wall, cast: false });
  cylinder('Chart picture light', 0.016, 0.016, 0.62, [0, CHART_Y + H / 2 + 0.115, 0.13], brass, 16, wall).rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) box('Picture light arm', [0.012, 0.012, 0.13], [s * 0.22, CHART_Y + H / 2 + 0.1, 0.07], brass, { parent: wall, cast: false });
  const chart = flat('Sky Chart print', W, H, inkMaterial(aniso(new THREE.CanvasTexture(drawChart())), room), [0, CHART_Y, 0.02]);
  const lineCanvas = document.createElement('canvas'); lineCanvas.width = CHART.w * LINE_SCALE; lineCanvas.height = CHART.h * LINE_SCALE;
  const lineTex = aniso(new THREE.CanvasTexture(lineCanvas)), lineCtx = lineCanvas.getContext('2d');
  const lines = flat('Sky Chart line', W, H, new THREE.MeshBasicMaterial({ map: lineTex, transparent: true, depthWrite: false, toneMapped: false }), [0, CHART_Y, 0.0225]); lines.raycast = () => {};
  const at = p => new THREE.Vector3((POINTS[p][0] / CHART.w - 0.5) * W, CHART_Y + (0.5 - POINTS[p][1] / CHART.h) * H, 0.032);
  // the brass aircraft
  const shape = new THREE.Shape(); [[0, 40], [4.5, 30], [5, 12], [36, -8], [36, -14], [5, -4], [4, -24], [14, -32], [14, -37], [0, -33]].forEach(([x, y], i) => shape[i ? 'lineTo' : 'moveTo'](x, y)); [[-14, -37], [-14, -32], [-4, -24], [-5, -4], [-36, -14], [-36, -8], [-5, 12], [-4.5, 30]].forEach(p => shape.lineTo(...p)); shape.closePath();
  const planeGeo = new THREE.ExtrudeGeometry(shape, { depth: 5, bevelEnabled: true, bevelThickness: 2, bevelSize: 1.6, bevelSegments: 2 }); planeGeo.scale(0.00088, 0.00088, 0.0012);
  const craft = new THREE.Mesh(planeGeo, new THREE.MeshStandardMaterial({ color: '#d9a441', metalness: 0.75, roughness: 0.28, emissive: '#c98a26', emissiveIntensity: 0.55 })); craft.name = 'Brass aircraft'; craft.raycast = () => {}; craft.castShadow = false; wall.add(craft);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0028, 8, 32), new THREE.MeshBasicMaterial({ color: '#fff3d0', toneMapped: false })); ring.name = 'Chart pointer'; ring.visible = false; ring.raycast = () => {}; wall.add(ring);
  // the console, and the drawer that is hidden in its moulding
  rbox('Chart console', [1.42, 0.7, 0.24], [0, 0.35, 0.12], walnut, 0.012, wall);
  box('Chart console plinth', [1.36, 0.06, 0.25], [0, 0.03, 0.121], brass, { parent: wall, cast: false });
  for (const [x, w] of [[-0.44, 0.54], [0.61, 0.2]]) rbox('Chart console rail', [w, 0.16, 0.24], [x, 0.78, 0.12], walnut, 0.006, wall);
  box('Chart console well', [0.7, 0.16, 0.02], [0.17, 0.78, 0.02], dark, { parent: wall, cast: false });
  rbox('Chart console top', [1.46, 0.035, 0.28], [0, 0.878, 0.135], marble, 0.01, wall);
  for (let i = -3; i <= 3; i++) box('Chart console flute', [0.012, 0.56, 0.01], [i * 0.2, 0.37, 0.243], brass, { parent: wall, cast: false });
  const drawer = new THREE.Group(); drawer.name = 'Hidden drawer'; drawer.position.set(0.17, 0.78, 0.12); wall.add(drawer);
  rbox('Drawer front', [0.67, 0.155, 0.02], [0, 0, 0.11], walnut, 0.005, drawer);
  box('Drawer floor', [0.62, 0.012, 0.21], [0, -0.05, 0], dark, { parent: drawer, cast: false });
  for (const s of [-1, 1]) box('Drawer side', [0.012, 0.1, 0.21], [s * 0.315, -0.01, 0], walnut, { parent: drawer, cast: false });
  box('Drawer back', [0.62, 0.1, 0.012], [0, -0.01, -0.1], walnut, { parent: drawer, cast: false });

  // --- switch panels: one at the chart, one on the bar ---
  const glows = [[], [], []];
  const label = canvasTexture((g, w, h) => {
    g.fillStyle = '#17191d'; g.fillRect(0, 0, w, h); g.strokeStyle = '#b08a4a'; g.lineWidth = 5; g.strokeRect(9, 9, w - 18, h - 18);
    g.textAlign = 'center'; g.fillStyle = '#e8d2a0'; g.font = '600 33px "Segoe UI", Arial, sans-serif'; if ('letterSpacing' in g) g.letterSpacing = '7px'; g.fillText('LOUNGE LIGHTING', w / 2, 56); if ('letterSpacing' in g) g.letterSpacing = '2px';
    LIGHTS.forEach((l, i) => { g.fillStyle = l.colour; g.font = '700 31px "Segoe UI", Arial, sans-serif'; g.fillText(l.name, w * (i + 0.5) / 3, h - 74); });
    g.fillStyle = '#b9b3a6'; g.font = '600 23px "Segoe UI", Arial, sans-serif'; if ('letterSpacing' in g) g.letterSpacing = '1px'; g.fillText('EMERGENCY POWER · TWO CIRCUITS AT ONCE', w / 2, h - 28);
  }, 840, 330);
  const buttons = [];
  function panel(parent, pos, tilt, turn = 0) {
    const p = new THREE.Group(); p.name = 'Lounge lighting panel'; p.position.set(...pos); p.rotation.set(-tilt, 0, 0); const holder = new THREE.Group(); holder.rotation.y = turn; holder.position.copy(p.position); p.position.set(0, 0, 0); holder.add(p); parent.add(holder);
    rbox('Lighting panel body', [0.36, 0.146, 0.022], [0, 0, 0], dark, 0.008, p);
    flat('Lighting panel face', 0.35, 0.1375, new THREE.MeshStandardMaterial({ map: label, roughness: 0.5, emissive: '#ffffff', emissiveMap: label, emissiveIntensity: 0.55 }), [0, 0, 0.0117], [0, 0, 0], p);
    LIGHTS.forEach((l, i) => {
      const x = (i - 1) * 0.1167, glow = new THREE.MeshStandardMaterial({ color: '#2a2622', emissive: l.colour, emissiveIntensity: 0.25, roughness: 0.3 }); glows[i].push(glow);
      const rim = cylinder(`${l.name} rim`, 0.0225, 0.0235, 0.008, [x, 0.012, 0.015], brass, 28, p); rim.rotation.x = Math.PI / 2;
      const b = cylinder(`${l.name} button`, 0.018, 0.0185, 0.014, [x, 0.012, 0.0185], glow, 28, p); b.rotation.x = Math.PI / 2;
      const hit = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.125, 0.03), new THREE.MeshBasicMaterial({ visible: false })); hit.position.set(x, 0, 0.022); p.add(hit); // easy to aim at
      Object.assign(hit.userData, { kind: 'moodLight', light: i, label: '' }); hit.name = `${l.name} switch`; buttons.push(hit); b.userData.rest = b.position.z; (b.userData.set = hit).userData.cap = b;
    });
    return holder;
  }
  const chartPanel = panel(wall, [-0.44, 0.945, 0.17], 0.95);

  // --- on the bar: the Light List on its stand, the second panel, three poured drinks ---
  const bar = new THREE.Group(); bar.name = 'Sky Bar service'; bar.position.set(cx, U + 1.1, barZ); bar.rotation.y = Math.PI; add(bar);
  const menuCanvas = drawMenu(), menuTex = aniso(new THREE.CanvasTexture(menuCanvas)), menuW = 0.34 * MENU.w / MENU.h;
  const stand = new THREE.Group(); stand.position.set(0, 0.175, 0.8); stand.rotation.x = -0.14; bar.add(stand);
  rbox('Light List stand', [menuW + 0.03, 0.37, 0.018], [0, 0, 0], walnut, 0.006, stand); rbox('Light List foot', [menuW + 0.05, 0.022, 0.1], [0, -0.178, -0.02], brass, 0.006, stand);
  const menu = flat('Light List', menuW, 0.34, inkMaterial(menuTex, room), [0, 0.004, 0.0105], [0, 0, 0], stand);
  const heldMenu = new THREE.Mesh(new THREE.PlaneGeometry(MENU.w / MENU.h, 1), inkMaterial(menuTex, hand)); heldMenu.name = 'Light List, held up';
  const menuItem = { object: heldMenu, aspect: MENU.w / MENU.h, image: null, held: [0.86, 420] };
  panel(bar, [0.4, 0.045, 0.62], 0.75, 0.45);
  const lathe = pts => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), 28), glass = new THREE.MeshPhysicalMaterial({ color: '#eef6fb', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide, clearcoat: 1 });
  const coupe = lathe([[0, 0], [0.034, 0.001], [0.035, 0.004], [0.005, 0.009], [0.004, 0.085], [0.012, 0.094], [0.038, 0.108], [0.049, 0.13], [0.05, 0.146]]), fill = lathe([[0, 0.096], [0.012, 0.0965], [0.037, 0.11], [0.0465, 0.13], [0, 0.13]]);
  const drinks = LIGHTS.map((l, i) => {
    const g = new THREE.Group(); g.position.set(-0.27 - i * 0.12, 0, 0.72 - i * i * 0.055 - i * 0.07); bar.add(g);
    mesh(coupe, glass, [0, 0, 0], `${l.drink} glass`, g).castShadow = false;
    const m = new THREE.MeshStandardMaterial({ color: l.colour, roughness: 0.12, emissive: l.colour, emissiveIntensity: 0.12, transparent: true, opacity: 0.86 }); mesh(fill, m, [0, 0, 0], l.drink, g).castShadow = false;
    cylinder('Coaster', 0.046, 0.046, 0.004, [0, 0.002, 0], material('#e9dfc8', 0.9, 0), 24, g); return m;
  });
  own(wall, bar, drawer, chart, lines, craft, ring, menu, ...buttons, ...buttons.map(b => b.userData.cap));
  for (const g of [...glows.flat(), ...drinks]) g.userData.live = true;
  chart.userData.kind = 'skyChart'; chart.userData.label = 'Look closely at the Sky Chart';
  menu.userData.kind = 'lightList'; menu.userData.label = 'Read the Light List';

  // --- the aircraft and the line ---
  let route = [], heading = 0, headingTo = 0, result = null, resultAt = 0, slide = 0, slideTo = 0, dirty = true;
  const pos = at(START), turnTo = v => { headingTo = Math.atan2(-(v.x), v.y); };
  const puzzle = createSkyPuzzle({ onChange() { dirty = true; }, onArrive(bad) { result = { bad }; resultAt = 0; } });
  { const d = at('HND').sub(pos); turnTo(d); heading = headingTo; }

  // --- the lights ---
  const lit = []; // circuits that are on, oldest first
  const tint = { colour: new THREE.Color(), amount: 0 };
  function toggle(i) {
    const j = lit.indexOf(i); let dropped = null;
    if (j >= 0) lit.splice(j, 1); else { if (lit.length === MAX_LIT) dropped = lit.shift(); lit.push(i); }
    for (const b of buttons) if (b.userData.light === i) b.userData.pressed = 1;
    label_(); onEvent('light', { i, on: j < 0, dropped, count: lit.length });
  }
  const label_ = () => { for (const b of buttons) b.userData.label = `${LIGHTS[b.userData.light].name[0]}${LIGHTS[b.userData.light].name.slice(1).toLowerCase()} light ${lit.includes(b.userData.light) ? 'off' : 'on'}`; };
  label_();

  // --- standing at the chart: the view moves up to it and the cursor is free ---
  let view = null; const m4 = new THREE.Matrix4(), ray = new THREE.Raycaster(), v = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const eye = new THREE.Vector3(cx + 2.72, U + 1.5, wallZ - 1.06), aim = new THREE.Vector3(cx + 2.72, U + 1.385, wallZ), low = new THREE.Vector3(cx + 2.6, U + 0.98, wallZ - 0.1), lowEye = new THREE.Vector3(cx + 2.6, U + 1.5, wallZ - 0.86);
  const facing = (from, to) => new THREE.Quaternion().setFromRotationMatrix(m4.lookAt(from, to, Y));
  const fitFov = () => 2 * THREE.MathUtils.radToDeg(Math.atan(Math.max(0.61, 0.8 / camera.aspect) / 1.06)); // the frame and the switches, whatever the window's shape
  function open() { if (view) return; view = { pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov, k: 0, down: 0 }; }
  function close() { if (!view) return; camera.position.copy(view.pos); camera.quaternion.copy(view.quat); camera.fov = view.fov; camera.updateProjectionMatrix(); view = null; ring.visible = false; }
  function pick(pointer) { // what the cursor is on: a switch, a waypoint, or nothing
    camera.updateMatrixWorld(); ray.setFromCamera(pointer, camera); const hit = ray.intersectObjects([chart, ...buttons], false)[0]; if (!hit) return null;
    if (hit.object !== chart) return { light: hit.object.userData.light };
    const x = hit.uv.x * CHART.w, y = (1 - hit.uv.y) * CHART.h; let best = null, d = 52;
    for (const [n, p] of Object.entries(POINTS)) { const q = Math.hypot(p[0] - x, p[1] - 6 - y); if (q < d) { d = q; best = n; } }
    return best ? { point: best } : { paper: true };
  }
  function fly(to) { const r = puzzle.move(to); if (r === 'moved' || r === 'arrived' || r === 'back') route.push(at(to)); onEvent(r, { to }); }
  const api = {
    puzzle, tint, lit, menuItem, buttons, toggle, open, close, wall, drawer, glows, chart,
    get isOpen() { return !!view; }, get solved() { return puzzle.state.done; },
    menuImage: () => (menuItem.image ||= byWhiteLight(menuCanvas)),
    hover(pointer) { if (!view) return 'default'; const p = pick(pointer), can = p?.point && !puzzle.state.done && !puzzle.state.waiting; ring.visible = !!can; if (can) ring.position.copy(at(p.point)); return can || p?.light >= 0 ? 'pointer' : 'default'; },
    click(pointer, cross) { const p = pick(pointer); if (!p) return; if (p.light >= 0) { if (!cross) toggle(p.light); } else if (p.point) { if (cross) { puzzle.cross(p.point); onEvent('cross', {}); } else fly(p.point); } },
    undo() { const l = puzzle.state.line; if (l.length > 1) fly(l[l.length - 2]); },
    fly,
    // how far across the screen the switch panel reaches, from 0 to 1
    panelEdge() { camera.updateMatrixWorld(); return Math.max(...[-0.073, 0.073].map(y => (chartPanel.children[0].localToWorld(v.set(0.18, y, 0.011)).project(camera).x + 1) / 2)); },
    solve() { if (puzzle.state.done) return; puzzle.state.done = true; slideTo = 1; route = []; pos.copy(at('HND')); dirty = true; }, // testing
    update(dt, inLounge) {
      const ease = 1 - Math.exp(-dt * 7);
      for (let i = 0; i < 3; i++) {
        const on = lit.includes(i) ? 1 : 0, k = led.getComponent(i); led.setComponent(i, Math.abs(on - k) < 0.002 ? on : k + (on - k) * ease);
        for (const g of glows[i]) g.emissiveIntensity = 0.25 + 1.9 * led.getComponent(i); drinks[i].emissiveIntensity = 0.12 + 1.3 * led.getComponent(i);
      }
      tint.amount = Math.max(led.x, led.y, led.z); room.white.value = 1 - 0.95 * tint.amount;
      tint.colour.setRGB(0, 0, 0); for (let i = 0; i < 3; i++) { const l = LED[i], k = led.getComponent(i); tint.colour.r += l.x * k; tint.colour.g += l.y * k; tint.colour.b += l.z * k; }
      hand.led.value.copy(led).multiplyScalar(inLounge ? 1 : 0); hand.white.value = inLounge ? room.white.value : 1;
      if (!inLounge && !view) return;
      for (const b of buttons) if (b.userData.pressed > 0) { b.userData.pressed = Math.max(0, b.userData.pressed - dt * 5); b.userData.cap.position.z = b.userData.cap.userData.rest - 0.005 * b.userData.pressed; }
      if (dirty) { dirty = false; drawLine(lineCtx, puzzle.state, LINE_SCALE); lineTex.needsUpdate = true; }
      // the aircraft
      if (route.length) { v.copy(route[0]).sub(pos); const d = v.length(), step = dt * 0.62; if (d > 0.002) turnTo(v); if (d <= step) { pos.copy(route.shift()); } else pos.addScaledVector(v, step / d); }
      else if (result) { // at Tokyo: a moment's pause, then the verdict
        resultAt += dt;
        if (resultAt > 0.7) { const { bad } = result; result = null; puzzle.finish(bad); if (bad) route.push(at(puzzle.state.line[puzzle.state.line.length - 1])); else { slideTo = 1; if (view) view.done = 1; } onEvent(bad ? 'wrong' : 'solved', { bad, tries: puzzle.state.tries }); }
      }
      let turn = headingTo - heading; turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI; heading += turn * (1 - Math.exp(-dt * 12)); craft.position.copy(pos); craft.rotation.z = heading;
      if (slide !== slideTo) { slide = Math.min(1, slide + dt * 0.75); const e = 1 - (1 - slide) ** 3; drawer.position.z = 0.12 + 0.17 * e; }
      if (view) { // glide in, and down to the drawer once it opens
        view.k = Math.min(1, view.k + dt * 2.6); if (view.done) view.down = Math.min(1, view.down + dt * 0.8);
        const s = view.k * view.k * (3 - 2 * view.k), d = view.down * view.down * (3 - 2 * view.down), to = eye.clone().lerp(lowEye, d), look = aim.clone().lerp(low, d);
        camera.position.lerpVectors(view.pos, to, s); camera.quaternion.slerpQuaternions(view.quat, facing(to, look), s); camera.fov = view.fov + (fitFov() - view.fov) * s; camera.updateProjectionMatrix();
      }
    },
  };
  return api;
}
