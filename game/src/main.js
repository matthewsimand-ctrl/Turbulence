import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { ANSWER, CABINS, AGENT_LINES, checkSeat, isTaken, allSolutions } from './seatPuzzle.js';

// ---------------------------------------------------------------------------
// Renderer, camera, controls
// ---------------------------------------------------------------------------
const host = document.querySelector('#game');
const scene = new THREE.Scene();
scene.background = new THREE.Color('#1a2d3c');
scene.fog = new THREE.Fog('#1a2d3c', 26, 70);
const camera = new THREE.PerspectiveCamera(74, innerWidth / innerHeight, 0.1, 120);
camera.position.set(0, 1.66, 8.2);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
host.appendChild(renderer.domElement);
const controls = new PointerLockControls(camera, renderer.domElement);
scene.add(camera);
const clock = new THREE.Timer();
clock.connect(document);
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2(0, 0);
const keys = new Set();
const world = new THREE.Group();
scene.add(world);
const physicalButtons = [];
const colliders = [];

// Game state
let target = null, terminalActive = false, checkedIn = false, typedSeat = '', retryAt = 0, retrySecondsShown = 0;
let agentLines = ['Gate 03 · EV-312', 'Speak to me to board.'];
let inspecting = null;

// ---------------------------------------------------------------------------
// Materials and helpers
// ---------------------------------------------------------------------------
function material(color, roughness = 0.55, metalness = 0, emissive = null, intensity = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...(emissive ? { emissive, emissiveIntensity: intensity } : {}) });
}
const M = {
  wall: material('#40606b', 0.8, 0.1), wall2: material('#36515a', 0.75, 0.15), floor: material('#5b6a6e', 0.55, 0.1),
  carpet: material('#2b4256', 0.95, 0), ceiling: material('#2a3a42', 0.9, 0.05), navy: material('#0a1720', 0.4, 0.4),
  blue: material('#123642', 0.3, 0.25, '#06212a', 0.22), gold: material('#a97d43', 0.32, 0.72), pale: material('#e0c27d', 0.3, 0.55),
  cyan: material('#47d1c8', 0.25, 0.15, '#22c4bb', 1.15), amber: material('#e6a146', 0.32, 0.18, '#c66b25', 0.65),
  white: material('#dbe5dd', 0.5, 0.05), gray: material('#4c5c5e', 0.65, 0.1), seat: material('#2f4d5a', 0.7, 0.1),
  bag: material('#63331e', 0.4, 0.08), black: material('#030a0e', 0.19, 0.24), wood: material('#6b4a2e', 0.6, 0.05),
  uniform: material('#1f3550', 0.6, 0.05), skin: material('#c99a76', 0.7, 0), apron: material('#2a3236', 0.9, 0),
  fuselage: material('#d7dde0', 0.4, 0.3), light: material('#f4ecd8', 0.4, 0, '#f4e3b8', 1.4),
  glass: new THREE.MeshStandardMaterial({ color: '#8fc6d8', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.12, depthWrite: false }),
};

function box(name, size, pos, mat, opts = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
  m.name = name; m.position.set(...pos);
  m.castShadow = opts.cast ?? true; m.receiveShadow = true;
  world.add(m);
  return m;
}
function cylinder(name, rTop, rBottom, height, pos, mat, segments = 24) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, height, segments), mat);
  m.name = name; m.position.set(...pos); m.castShadow = true; m.receiveShadow = true;
  world.add(m);
  return m;
}
// Axis-aligned blocker on the floor plane: [minX, maxX, minZ, maxZ].
function block(minX, maxX, minZ, maxZ) { colliders.push({ minX, maxX, minZ, maxZ }); }

function canvasTexture(draw, w = 1024, h = 512) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  t.userData.aspect = w / h;
  return t;
}
function screenTexture(title, lines = [], opts = {}) {
  return canvasTexture((g, w, h) => {
    g.fillStyle = opts.bg || '#06131a'; g.fillRect(0, 0, w, h);
    g.strokeStyle = opts.border || '#49646a'; g.lineWidth = 5; g.strokeRect(12, 12, w - 24, h - 24);
    g.fillStyle = opts.accent || '#d4ab63'; g.font = `600 ${opts.titleSize || 42}px monospace`; g.fillText(title.toUpperCase(), 38, 72);
    g.fillStyle = opts.rule || '#273e44'; g.fillRect(38, 92, w - 76, 3);
    let y = 148;
    for (const line of lines) {
      g.fillStyle = line.color || opts.text || '#d0dfdc';
      g.font = `${line.bold ? '600' : '400'} ${line.size || 30}px monospace`;
      for (const p of String(line.text).split('\n')) { g.fillText(p, 42, y); y += line.step || 48; }
    }
  }, opts.w || 1024, opts.h || 512);
}
// Paper-style card used for clue close-ups.
function paperTexture(title, lines, opts = {}) {
  return canvasTexture((g, w, h) => {
    g.fillStyle = opts.bg || '#f1ead6'; g.fillRect(0, 0, w, h);
    g.strokeStyle = opts.border || '#b89a62'; g.lineWidth = 8; g.strokeRect(18, 18, w - 36, h - 36);
    g.fillStyle = opts.accent || '#33494c'; g.font = `700 ${opts.titleSize || 54}px ${opts.font || 'Georgia, serif'}`;
    g.fillText(title, 60, 110);
    let y = 200;
    for (const line of lines) {
      g.fillStyle = line.color || opts.text || '#2a3436';
      g.font = `${line.bold ? '700' : '400'} ${line.size || 40}px ${line.font || opts.font || 'Georgia, serif'}`;
      g.fillText(line.text, 60, y); y += line.step || 62;
    }
  }, opts.w || 1024, opts.h || 768);
}
function plane(name, pos, size, texture, kind, rot = [0, 0, 0], extra = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(...size), new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, toneMapped: false }));
  m.name = name; m.position.set(...pos); m.rotation.set(...rot);
  m.userData.kind = kind; Object.assign(m.userData, extra);
  world.add(m);
  return m;
}
// Make a prop readable: E shows `closeup` texture large in front of the camera.
function clue(mesh, closeup) { mesh.userData.kind = 'clue'; mesh.userData.closeup = closeup; return mesh; }

function addKey(label, pos, kind = 'key') {
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.12, 0.05), label === 'ENTER' ? M.amber : M.wall2);
  base.position.set(...pos); base.name = `Keypad ${label}`; base.userData.kind = kind; base.userData.value = label;
  world.add(base);
  const capTex = canvasTexture((g, w, h) => {
    g.fillStyle = label === 'ENTER' ? '#7a4a1c' : '#1a2d34'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#789197'; g.lineWidth = 10; g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = label === 'ENTER' ? '#ffe0a3' : '#e4e8dd';
    g.font = `700 ${label.length > 2 ? 92 : 170}px monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(label, w / 2, h / 2 + 6);
  }, 384, 240);
  const front = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.105), new THREE.MeshBasicMaterial({ map: capTex, toneMapped: false }));
  front.position.set(pos[0], pos[1], pos[2] + 0.027);
  front.userData.kind = kind; front.userData.value = label; front.name = `${label} key face`;
  world.add(front);
  physicalButtons.push(base, front);
}

// ---------------------------------------------------------------------------
// Clue textures
// ---------------------------------------------------------------------------
function ticketTexture(seat) {
  return screenTexture('EV AIR · BOARDING PASS', [
    { text: 'PASSENGER   M. VALE', size: 30 },
    { text: 'FLIGHT      EV-312', size: 30 },
    { text: 'GATE        03', size: 30 },
    { text: `SEAT        ${seat || '____'}`, color: seat ? '#1d6f69' : '#a5762f', size: 40, bold: true, step: 60 },
    { text: 'T  POCKET PASS', size: 20, color: '#6b7b7c' },
  ], { bg: '#f0ead7', border: '#bc9d64', accent: '#3a5154', titleSize: 34, text: '#2c3d40', rule: '#cbb98f' });
}

// Picture-only luggage sticker: an aircraft window with a seat beside it.
const windowStickerTexture = canvasTexture((g, w, h) => {
  g.fillStyle = '#f3ead2'; g.beginPath(); g.roundRect(10, 10, w - 20, h - 20, 60); g.fill();
  g.strokeStyle = '#b4372e'; g.lineWidth = 16; g.stroke();
  // window
  g.fillStyle = '#c9ccc9'; g.beginPath(); g.roundRect(330, 120, 300, 420, 140); g.fill();
  const sky = g.createLinearGradient(0, 160, 0, 500); sky.addColorStop(0, '#5fb6e6'); sky.addColorStop(1, '#cfeefc');
  g.fillStyle = sky; g.beginPath(); g.roundRect(360, 150, 240, 360, 115); g.fill();
  g.fillStyle = '#ffffff';
  for (const [x, y, r] of [[430, 300, 40], [470, 285, 48], [515, 305, 38], [440, 420, 30], [478, 412, 36]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
  // seat silhouette
  g.fillStyle = '#2e5566';
  g.beginPath(); g.roundRect(660, 230, 150, 330, 40); g.fill();   // back
  g.beginPath(); g.roundRect(640, 520, 250, 90, 30); g.fill();    // cushion
  g.beginPath(); g.roundRect(675, 180, 120, 70, 25); g.fill();    // headrest
  g.fillStyle = '#b4372e'; g.font = '700 120px Georgia, serif'; g.fillText('♥', 150, 400);
}, 1024, 720);

function seatChartTexture() {
  return canvasTexture((g, w, h) => {
    g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#30474c'; g.lineWidth = 6; g.strokeRect(14, 14, w - 28, h - 28);
    g.fillStyle = '#1d3438'; g.font = '700 46px monospace'; g.fillText('EV-312  SEAT CHART', 52, 82);
    g.font = '24px monospace'; g.fillStyle = '#4a6064'; g.fillText('CREW COPY · DO NOT REMOVE', 52, 118);
    // legend
    g.fillStyle = '#41b3aa'; g.fillRect(600, 96, 34, 26); g.fillStyle = '#1d3438'; g.fillText('OPEN', 642, 118);
    g.fillStyle = '#8b9698'; g.fillRect(760, 96, 34, 26); g.fillStyle = '#1d3438'; g.fillText('TAKEN', 802, 118);

    const rowH = 46, seatW = 66, seatH = 34;
    let y = 160;
    const lav = (cols, x0, x1) => {
      g.fillStyle = '#d8b46a'; g.fillRect(x0, y, x1 - x0, seatH);
      g.fillStyle = '#3d2c10'; g.font = '700 22px monospace'; g.fillText('LAVATORY', (x0 + x1) / 2 - 56, y + 24);
      y += rowH;
    };
    for (const cabin of CABINS) {
      const letters = cabin.letters.split('');
      const xs = {}; let x = 150;
      for (const L of letters) { xs[L] = x; x += seatW + 12; if (L === cabin.aisleAfter) x += 60; }
      const xEnd = x - 12;
      g.fillStyle = '#1d3438'; g.font = '700 28px monospace';
      g.fillText(cabin.name.toUpperCase(), 52, y + 26);
      g.font = '24px monospace'; g.fillStyle = '#4a6064';
      g.fillText(`WINDOWS: ${cabin.windows.split('').join(' + ')}`, 360 + (cabin.letters.length > 4 ? 140 : 0), y + 26);
      y += rowH;
      g.font = '700 24px monospace'; g.fillStyle = '#1d3438';
      for (const L of letters) g.fillText(L, xs[L] + 24, y + 24);
      y += rowH - 10;
      if (cabin.lavBefore) lav(letters, 150, xEnd);
      for (const row of cabin.rows) {
        g.fillStyle = '#1d3438'; g.font = '700 26px monospace'; g.fillText(String(row).padStart(2, ' '), 70, y + 26);
        for (const L of letters) {
          const taken = isTaken(cabin, row, L);
          g.fillStyle = taken ? '#8b9698' : '#41b3aa'; g.fillRect(xs[L], y, seatW, seatH);
          g.fillStyle = taken ? '#e9ecec' : '#0b2a2c'; g.font = '20px monospace';
          g.fillText(taken ? 'X' : `${row}${L}`, xs[L] + (taken ? 26 : 8), y + 24);
        }
        y += rowH;
      }
      if (cabin.lavAfter) lav(letters, 150, xEnd);
      y += 18;
    }
    g.fillStyle = '#4a6064'; g.font = '22px monospace'; g.fillText('FORWARD ^ (top of chart)', 52, h - 40);
  }, 1024, 1100);
}

// ---------------------------------------------------------------------------
// World
// ---------------------------------------------------------------------------
const ROOM = { minX: -7.6, maxX: 7.6, minZ: -9.6, maxZ: 9.6 };
const WALL_H = 4.6;

function makeTerminal() {
  // Floor, carpeted seating zone, ceiling with light strips
  box('Terminal floor', [16, 0.2, 20], [0, -0.1, 0], M.floor);
  box('Gate carpet', [10, 0.02, 7.5], [-1.5, 0.01, 0.2], M.carpet);
  const ceiling = box('Terminal ceiling', [16, 0.2, 20], [0, WALL_H + 0.1, 0], M.ceiling, { cast: false });
  for (const x of [-4, 0, 4]) box('Ceiling light strip', [0.25, 0.04, 18], [x, WALL_H - 0.02, 0], M.light, { cast: false });

  // Walls: right (with crew board), front, back (with jet bridge opening)
  box('Right wall', [0.28, WALL_H, 20], [8, WALL_H / 2, 0], M.wall);
  box('Front wall', [16, WALL_H, 0.28], [0, WALL_H / 2, 10], M.wall);
  box('Back wall left', [6.8, WALL_H, 0.28], [-4.6, WALL_H / 2, -10], M.wall);
  box('Back wall right', [6.8, WALL_H, 0.28], [4.6, WALL_H / 2, -10], M.wall);
  box('Jet bridge lintel', [2.4, WALL_H - 2.7, 0.28], [0, 2.7 + (WALL_H - 2.7) / 2, -10], M.wall);
  box('Jet bridge frame left', [0.12, 2.7, 0.34], [-1.26, 1.35, -10], M.gold);
  box('Jet bridge frame right', [0.12, 2.7, 0.34], [1.26, 1.35, -10], M.gold);

  // Window wall on the left, with the aircraft outside
  box('Window sill', [0.4, 0.5, 20], [-8, 0.25, 0], M.wall2);
  box('Window header', [0.4, 0.5, 20], [-8, WALL_H - 0.25, 0], M.wall2);
  const glass = box('Window glass', [0.05, WALL_H - 1, 20], [-8, WALL_H / 2, 0], M.glass, { cast: false });
  glass.receiveShadow = false;
  for (let z = -10; z <= 10; z += 2.5) box('Window mullion', [0.14, WALL_H, 0.12], [-7.95, WALL_H / 2, z], M.gold);
  // Outside: apron and the EV-312 aircraft
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(60, 80), M.apron); apron.rotation.x = -Math.PI / 2; apron.position.set(-38, -0.5, 0); world.add(apron);
  const body = cylinder('Aircraft fuselage', 2.1, 2.1, 34, [-17, 3.6, -4], M.fuselage, 32); body.rotation.x = Math.PI / 2;
  const nose = new THREE.Mesh(new THREE.SphereGeometry(2.1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), M.fuselage);
  nose.rotation.x = Math.PI / 2; nose.position.set(-17, 3.6, 13); world.add(nose);
  box('Aircraft fuselage stripe', [0.1, 0.35, 34], [-14.92, 3.4, -4], M.cyan, { cast: false });
  for (let z = -18; z < 10; z += 1.1) box('Aircraft window', [0.06, 0.32, 0.22], [-14.92, 4.15, z], M.navy, { cast: false });
  box('Aircraft wing', [16, 0.3, 4.5], [-24, 2.4, -6], M.fuselage);
  box('Aircraft tail fin', [0.3, 5, 4], [-17, 7.6, -19], M.fuselage);
  // Jet bridge tube from gate wall to the aircraft door
  box('Jet bridge tube', [7, 3, 2.8], [-11.5, 3.2, 4.5], M.gray);

  // Gate sign over the jet bridge door
  box('Gate sign housing', [4.4, 0.9, 0.2], [0, 3.55, -9.8], M.navy);
  const gateSign = plane('Gate sign', [0, 3.55, -9.69], [4.1, 0.75], screenTexture('GATE 03 · EV-312', [{ text: 'NOW BOARDING · BUSINESS + ECONOMY', color: '#56d9d1', size: 34 }], { titleSize: 62 }), 'label');
  scene.userData.gateSign = gateSign;

  // Jet bridge door slides open when checked in
  const door = box('Jet bridge door', [2.4, 2.7, 0.1], [0, 1.35, -9.82], M.navy);
  scene.userData.door = door;
  scene.userData.doorSign = plane('Jet bridge door sign', [0, 1.75, -9.765], [1.6, 0.5], screenTexture('AUTHORISED ONLY', [{ text: 'BOARDING PASS REQUIRED', size: 34, color: '#e4ae72' }], { titleSize: 56 }), 'label');

  // Jet bridge corridor behind the door
  box('Jet bridge floor', [2.6, 0.2, 7], [0, -0.1, -13.5], M.carpet);
  box('Jet bridge wall left', [0.2, 3, 7], [-1.4, 1.5, -13.5], M.gray);
  box('Jet bridge wall right', [0.2, 3, 7], [1.4, 1.5, -13.5], M.gray);
  box('Jet bridge roof', [3, 0.2, 7], [0, 3.05, -13.5], M.gray, { cast: false });
  box('Jet bridge end', [2.8, 3, 0.2], [0, 1.5, -17], M.wall2);
  plane('Jet bridge end sign', [0, 1.8, -16.88], [2.2, 1.1], screenTexture('WELCOME ABOARD', [{ text: 'EV-312 · ROOM 02 COMING SOON', color: '#56d9d1', size: 32 }], { titleSize: 60 }), 'label');
}

function makePodium() {
  // Gate podium in front of the jet bridge, agent standing behind it
  box('Gate podium', [2.2, 1.1, 0.9], [2.6, 0.55, -7.2], M.blue);
  box('Gate podium top', [2.35, 0.08, 1.0], [2.6, 1.14, -7.2], M.pale);
  box('Gate podium fascia', [2.0, 0.5, 0.05], [2.6, 0.62, -6.73], M.gold);
  plane('Gate podium label', [2.6, 0.62, -6.70], [1.6, 0.36], screenTexture('GATE 03', [], { titleSize: 120 }), 'label');
  block(1.4, 3.8, -10, -6.65);

  // Agent dialogue monitor (left) and seat keypad (right)
  box('Agent monitor bezel', [0.95, 0.62, 0.08], [1.95, 1.55, -7.0], M.gold);
  const monitor = plane('Agent monitor', [1.95, 1.55, -6.955], [0.86, 0.53], screenTexture('AGENT'), 'agent');
  scene.userData.monitor = monitor;
  box('Keypad panel', [0.95, 0.86, 0.06], [3.25, 1.6, -7.0], M.navy);
  const layout = [['1', '2', '3', '4'], ['5', '6', '7', '8'], ['9', '0', 'A', 'B'], ['C', 'D', 'E', 'F']];
  layout.forEach((row, r) => row.forEach((label, c) => addKey(label, [2.92 + c * 0.22, 1.92 - r * 0.15, -6.96])));
  addKey('CLEAR', [3.03, 1.31, -6.96]);
  addKey('ENTER', [3.47, 1.31, -6.96], 'enter');

  // Agent figure
  const agentParts = [
    cylinder('Agent body', 0.26, 0.3, 1.1, [2.6, 1.0, -8.0], M.uniform),
    cylinder('Agent legs', 0.22, 0.22, 0.5, [2.6, 0.25, -8.0], M.navy),
    new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 16), M.skin),
    cylinder('Agent hat', 0.17, 0.19, 0.1, [2.6, 1.93, -8.0], M.uniform),
    box('Agent scarf', [0.3, 0.08, 0.05], [2.6, 1.5, -7.74], M.amber),
  ];
  agentParts[2].position.set(2.6, 1.78, -8.0); agentParts[2].castShadow = true; world.add(agentParts[2]);
  for (const p of agentParts) p.userData.kind = 'agent';
}

function seatBank(x0, z, count, name) {
  // A row of linked gate seats facing the gate (-z)
  for (let i = 0; i < count; i++) {
    const x = x0 + i * 0.62;
    box(`${name} cushion`, [0.54, 0.1, 0.5], [x, 0.46, z], M.seat);
    box(`${name} back`, [0.54, 0.6, 0.08], [x, 0.8, z + 0.26], M.seat);
    if (i < count - 1) box(`${name} armrest`, [0.06, 0.2, 0.45], [x + 0.31, 0.6, z], M.gold);
  }
  box(`${name} beam`, [count * 0.62, 0.08, 0.1], [x0 + (count - 1) * 0.31, 0.33, z + 0.05], M.gold);
  for (const dx of [0, count - 1]) box(`${name} leg`, [0.08, 0.33, 0.4], [x0 + dx * 0.62, 0.165, z], M.gold);
  block(x0 - 0.35, x0 + (count - 1) * 0.62 + 0.35, z - 0.3, z + 0.35);
}

function makeSeating() {
  seatBank(-6.2, -2.0, 6, 'Gate seats A');
  seatBank(-6.2, 1.6, 6, 'Gate seats B');
  seatBank(1.2, 1.6, 5, 'Gate seats C');

  // WINDOW clue: carry-on suitcase with a picture sticker, by bank A
  box('Carry-on suitcase', [0.5, 0.7, 0.3], [-2.25, 0.4, -1.85], M.bag);
  box('Carry-on handle', [0.3, 0.35, 0.04], [-2.25, 0.92, -1.98], M.navy);
  for (const dx of [-0.18, 0.18]) cylinder('Carry-on wheel', 0.04, 0.04, 0.04, [-2.25 + dx, 0.04, -1.75], M.black, 12).rotation.z = Math.PI / 2;
  clue(plane('Carry-on sticker', [-2.25, 0.42, -1.695], [0.34, 0.24], windowStickerTexture, 'clue'), windowStickerTexture);
  block(-2.55, -1.95, -2.05, -1.65);

  // LAVATORY clue: open notebook left on the window-end seat of bank B
  const notebookTex = paperTexture('Travel notes', [
    { text: 'Flight EV-312, Gate 03', size: 36 },
    { text: '' },
    { text: 'Seat rule I learned the hard way:', size: 38 },
    { text: 'Third row from the loo.', size: 52, bold: true, color: '#7a2f22', step: 74 },
    { text: 'Close enough to dash,', size: 40 },
    { text: 'far enough not to smell it.', size: 40 },
    { text: '                         - M.V.', size: 36 },
  ], { font: '"Segoe Print", "Bradley Hand", cursive', bg: '#fbf6e3', border: '#9fb3c8' });
  box('Notebook cover', [0.42, 0.02, 0.3], [-6.2, 0.52, 1.6], M.wood);
  clue(plane('Notebook page', [-6.2, 0.535, 1.6], [0.4, 0.28], notebookTex, 'clue', [-Math.PI / 2, 0, 0]), notebookTex);
}

function makeCafe() {
  // BUSINESS clue: amenity kit on a café table
  box('Café counter', [0.8, 1.05, 3.2], [7.4, 0.525, 6.5], M.wood);
  box('Café counter top', [0.95, 0.06, 3.3], [7.35, 1.08, 6.5], M.pale);
  box('Café sign housing', [0.12, 0.6, 2.2], [7.84, 2.6, 6.5], M.navy);
  plane('Café sign', [7.77, 2.6, 6.5], [2.0, 0.5], screenTexture('CAFÉ', [{ text: 'COFFEE · SNACKS', color: '#e6b66a', size: 34 }], { titleSize: 90 }), 'label', [0, -Math.PI / 2, 0]);
  block(6.9, 8, 4.8, 8.2);
  cylinder('Café table top', 0.5, 0.5, 0.05, [5.0, 0.76, 4.4], M.white, 32);
  cylinder('Café table stem', 0.05, 0.05, 0.74, [5.0, 0.37, 4.4], M.gold, 12);
  cylinder('Café table foot', 0.25, 0.25, 0.03, [5.0, 0.015, 4.4], M.gold, 24);
  for (const [dx, dz] of [[-0.75, 0], [0.75, 0]]) cylinder('Café stool', 0.2, 0.2, 0.5, [5.0 + dx, 0.25, 4.4 + dz], M.seat, 20);
  block(4.1, 5.9, 3.9, 4.9);
  cylinder('Coffee cup', 0.045, 0.035, 0.1, [4.78, 0.84, 4.5], M.white, 16);
  const kitTex = paperTexture('EV AIR  BUSINESS', [
    { text: 'Amenity kit', size: 44, color: '#a07a35' },
    { text: '' },
    { text: 'Prepared for:  M. VALE', size: 46, bold: true },
    { text: 'Flight EV-312', size: 40 },
    { text: '' },
    { text: 'Sleep mask  ·  Socks  ·  Lip balm', size: 36, color: '#9fb0b3' },
  ], { bg: '#1c2b33', border: '#a07a35', accent: '#e4c37f', text: '#eef2ef', font: 'Georgia, serif' });
  box('Amenity kit pouch', [0.34, 0.1, 0.22], [5.15, 0.84, 4.3], M.navy);
  clue(plane('Amenity kit tag', [5.15, 0.892, 4.3], [0.3, 0.2], kitTex, 'clue', [-Math.PI / 2, 0, 0]), kitTex);
}

function makeKiosk() {
  // NO-NEIGHBOUR clue: the player's phone on a charging kiosk near the entrance
  box('Charging kiosk', [0.7, 1.15, 0.5], [-4.6, 0.575, 6.4], M.blue);
  box('Charging kiosk top', [0.8, 0.05, 0.6], [-4.6, 1.17, 6.4], M.gold);
  plane('Charging kiosk sign', [-4.6, 0.85, 6.66], [0.6, 0.25], screenTexture('CHARGE', [], { titleSize: 110 }), 'label');
  block(-5.0, -4.2, 6.1, 6.7);
  const phoneTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#0c1418'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#9fb1b5'; g.font = '30px sans-serif'; g.fillText('Messages', 40, 70);
    g.fillStyle = '#e9eef0'; g.font = '600 44px sans-serif'; g.fillText('Jo', 40, 140);
    g.fillStyle = '#26363c'; g.beginPath(); g.roundRect(40, 190, w - 120, 260, 36); g.fill();
    g.fillStyle = '#e9eef0'; g.font = '40px sans-serif';
    ['Have a good flight!!', 'And this time get a seat', 'with NOBODY next to you.', 'Remember the snorer? lol'].forEach((t, i) => g.fillText(t, 70, 255 + i * 54));
    g.fillStyle = '#7e9095'; g.font = '28px sans-serif'; g.fillText('Today 18:42', 40, 500);
    g.fillStyle = '#3a8fd6'; g.beginPath(); g.roundRect(w - 520, 540, 480, 120, 36); g.fill();
    g.fillStyle = '#ffffff'; g.font = '40px sans-serif'; g.fillText('Ha. Already on it.', w - 480, 615);
  }, 720, 720);
  box('Phone body', [0.2, 0.36, 0.03], [-4.6, 1.38, 6.25], M.black).rotation.x = -0.25;
  clue(plane('Phone screen', [-4.6, 1.38 + 0.004, 6.25 + 0.017], [0.17, 0.32], phoneTex, 'clue', [-0.25, 0, 0]), phoneTex);
}

function makeNoticeboard() {
  // SEAT MAP: crew noticeboard on the right wall, partly hidden behind a pillar
  cylinder('Terminal pillar', 0.45, 0.45, WALL_H, [6.9, WALL_H / 2, -3.3], M.wall2, 32);
  block(6.4, 8, -3.8, -2.8);
  box('Crew noticeboard', [0.06, 1.5, 1.3], [7.83, 1.7, -3.3], M.wood);
  plane('Crew noticeboard header', [7.79, 2.62, -3.3], [1.3, 0.28], screenTexture('CREW NOTICES', [], { titleSize: 80, bg: '#0a1720' }), 'label', [0, -Math.PI / 2, 0]);
  const chart = seatChartTexture();
  clue(plane('EV-312 seat chart', [7.79, 1.62, -3.3], [0.95, 1.02], chart, 'clue', [0, -Math.PI / 2, 0]), chart);
}

makeTerminal();
makePodium();
makeSeating();
makeCafe();
makeKiosk();
makeNoticeboard();

// Lighting
scene.add(new THREE.HemisphereLight('#c3dde2', '#3a4448', 2.4));
const sun = new THREE.DirectionalLight('#f6d6a6', 2.0);
sun.position.set(-14, 9, 3); sun.target.position.set(0, 0, 0); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 40 });
scene.add(sun, sun.target);
for (const [x, z] of [[-3, -5], [3, -5], [-3, 3], [3, 3], [0, 8]]) {
  const l = new THREE.PointLight('#f2e2c2', 22, 14, 2); l.position.set(x, WALL_H - 0.3, z); scene.add(l);
}
const podiumLight = new THREE.PointLight('#57d8d1', 4, 5, 2); podiumLight.position.set(2.6, 2.4, -6.2); scene.add(podiumLight);
const boardLight = new THREE.PointLight('#fff2d6', 6, 5, 2); boardLight.position.set(7.0, 2.6, -3.3); scene.add(boardLight);

// ---------------------------------------------------------------------------
// Held items: boarding pass (T) and clue close-ups (E)
// ---------------------------------------------------------------------------
const ticketGroup = new THREE.Group(); ticketGroup.visible = false; camera.add(ticketGroup);
const ticketCard = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.6, 0.02), M.pale); ticketCard.position.set(0, -0.05, -0.82); ticketGroup.add(ticketCard);
const ticketFace = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.54), new THREE.MeshBasicMaterial({ map: ticketTexture(''), toneMapped: false }));
ticketFace.position.set(0, -0.05, -0.808); ticketGroup.add(ticketFace);

const inspectFace = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ toneMapped: false, depthTest: false }));
inspectFace.renderOrder = 10; inspectFace.visible = false; inspectFace.position.set(0, 0, -0.8); camera.add(inspectFace);

function showInspect(tex) {
  const aspect = tex.userData.aspect || 1;
  const maxH = 0.95, maxW = 1.25;
  let hgt = maxH, wid = maxH * aspect;
  if (wid > maxW) { wid = maxW; hgt = maxW / aspect; }
  inspectFace.material.map = tex; inspectFace.material.needsUpdate = true;
  inspectFace.scale.set(wid, hgt, 1); inspectFace.visible = true;
  ticketGroup.visible = false; inspecting = tex;
}
function hideInspect() { inspectFace.visible = false; inspecting = null; }

// ---------------------------------------------------------------------------
// Agent, keypad and gate state
// ---------------------------------------------------------------------------
function renderMonitor() {
  const lines = agentLines.map(t => ({ text: t, size: 56, step: 72 }));
  let title = 'AGENT', accent = '#d4ab63';
  if (terminalActive && !checkedIn) {
    const waiting = performance.now() < retryAt;
    lines.push({ text: waiting ? `ONE MOMENT... ${retrySecondsShown}` : `SEAT: ${typedSeat}${typedSeat.length < 3 ? '_' : ''}`, size: 54, bold: true, color: waiting ? '#e4b86e' : '#f0d180', step: 70 });
  }
  if (checkedIn) { title = 'BOARDING PASS PRINTED'; accent = '#56ddd3'; }
  const m = scene.userData.monitor;
  m.material.map?.dispose();
  m.material.map = screenTexture(title, lines, { accent, titleSize: 44 });
  m.material.needsUpdate = true;
}
function say(lines) { agentLines = lines; renderMonitor(); }

function openTerminal() {
  if (checkedIn) { say(['You\'re all set, M. Vale.', 'Door\'s open. Seat 5D.']); return; }
  terminalActive = true; hideInspect(); controls.unlock(); renderer.domElement.style.cursor = 'default';
  if (agentLines[0].startsWith('Gate 03')) say(AGENT_LINES.greet); else renderMonitor();
}
function closeTerminal() { terminalActive = false; typedSeat = ''; renderMonitor(); }
function enterKey(k) {
  if (!terminalActive || checkedIn || performance.now() < retryAt) return;
  if (k === 'CLEAR') typedSeat = '';
  else if (k === 'ENTER') return submitSeat();
  else if (typedSeat.length < 3) typedSeat += k.toUpperCase();
  renderMonitor();
}
function submitSeat() {
  if (!terminalActive || checkedIn || performance.now() < retryAt || !typedSeat) return;
  const result = checkSeat(typedSeat);
  typedSeat = '';
  if (result.ok) {
    checkedIn = true; terminalActive = false;
    say(AGENT_LINES.correct);
    ticketFace.material.map = ticketTexture(ANSWER); ticketFace.material.needsUpdate = true;
    ticketGroup.visible = true;
    const sign = scene.userData.gateSign;
    sign.material.map = screenTexture('GATE 03 · EV-312', [{ text: 'M. VALE · SEAT 5D · PLEASE BOARD', color: '#56d9d1', size: 34 }], { titleSize: 62, accent: '#56ddd3' });
    sign.material.needsUpdate = true;
    return;
  }
  retryAt = performance.now() + 3500; retrySecondsShown = 4;
  say(AGENT_LINES[result.reason] || AGENT_LINES.unknown);
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------
function updatePointer(e) {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
  pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
}
// First thing under the reticle (or mouse in keypad mode). Walls and pillars block the view.
function rayTarget(usePointer) {
  raycaster.setFromCamera(usePointer ? pointer : new THREE.Vector2(0, 0), camera);
  if (usePointer) return raycaster.intersectObjects(physicalButtons, false).find(h => h.distance < 3.5)?.object || null;
  const hit = raycaster.intersectObjects(world.children, false).find(h => h.object.material !== M.glass);
  if (!hit || hit.distance > 3.2) return null;
  const kind = hit.object.userData.kind;
  return kind && kind !== 'label' ? hit.object : null;
}
function interact(obj) {
  if (!obj) return;
  const kind = obj.userData.kind;
  if (kind === 'clue') { inspecting === obj.userData.closeup ? hideInspect() : showInspect(obj.userData.closeup); return; }
  if (kind === 'agent' || kind === 'key' || kind === 'enter') openTerminal();
}

const startScreen = document.querySelector('#startScreen');
const reticle = document.querySelector('#reticle');
renderer.domElement.addEventListener('mousemove', updatePointer);
renderer.domElement.addEventListener('click', () => {
  if (terminalActive) {
    const hit = rayTarget(true);
    if (hit) enterKey(hit.userData.value);
    return;
  }
  if (!controls.isLocked) { controls.lock(); return; }
  if (target) interact(target);
});
document.querySelector('#startButton').addEventListener('click', () => controls.lock());
controls.addEventListener('lock', () => { startScreen.hidden = true; renderer.domElement.style.cursor = 'none'; if (terminalActive) closeTerminal(); });
controls.addEventListener('unlock', () => { renderer.domElement.style.cursor = 'default'; });

addEventListener('keydown', e => {
  if (terminalActive) {
    if (e.key === 'Escape') { closeTerminal(); return; }
    if (e.key === 'Enter') { submitSeat(); return; }
    if (e.key === 'Backspace' || e.key === 'Delete') { if (performance.now() >= retryAt) { typedSeat = typedSeat.slice(0, -1); renderMonitor(); } return; }
    if (/^[0-9a-f]$/i.test(e.key)) { enterKey(e.key); return; }
    return;
  }
  const k = e.key.toLowerCase();
  if (k === 't') { hideInspect(); ticketGroup.visible = !ticketGroup.visible; return; }
  if (e.key === 'Escape') { hideInspect(); ticketGroup.visible = false; return; }
  if (k === 'e') { if (inspecting) hideInspect(); else if (target) interact(target); return; }
  keys.add(e.code);
});
addEventListener('keyup', e => keys.delete(e.code));

// ---------------------------------------------------------------------------
// Movement and collisions
// ---------------------------------------------------------------------------
const RADIUS = 0.3;
function blocked(x, z) {
  // Jet bridge corridor opens once checked in
  const inCorridor = checkedIn && Math.abs(x) < 1.1 && z < ROOM.minZ + 0.2;
  if (inCorridor) return z < -16.6;
  if (x < ROOM.minX || x > ROOM.maxX || z > ROOM.maxZ) return true;
  if (z < ROOM.minZ && !(checkedIn && Math.abs(x) < 1.1)) return true;
  return colliders.some(c => x > c.minX - RADIUS && x < c.maxX + RADIUS && z > c.minZ - RADIUS && z < c.maxZ + RADIUS);
}
function move(dt) {
  const prev = camera.position.clone();
  const s = 3.5 * dt;
  if (keys.has('KeyW') || keys.has('ArrowUp')) controls.moveForward(s);
  if (keys.has('KeyS') || keys.has('ArrowDown')) controls.moveForward(-s);
  if (keys.has('KeyA') || keys.has('ArrowLeft')) controls.moveRight(-s);
  if (keys.has('KeyD') || keys.has('ArrowRight')) controls.moveRight(s);
  const next = camera.position.clone();
  camera.position.y = 1.66;
  if (!blocked(next.x, next.z)) return;
  // Slide along whichever axis is free
  if (!blocked(next.x, prev.z)) camera.position.set(next.x, 1.66, prev.z);
  else if (!blocked(prev.x, next.z)) camera.position.set(prev.x, 1.66, next.z);
  else camera.position.copy(prev);
}

function tick() {
  requestAnimationFrame(tick);
  clock.update();
  const dt = Math.min(clock.getDelta(), 0.04);
  if (retryAt > 0) {
    const remaining = Math.ceil((retryAt - performance.now()) / 1000);
    if (remaining <= 0) { retryAt = 0; retrySecondsShown = 0; renderMonitor(); }
    else if (remaining !== retrySecondsShown) { retrySecondsShown = remaining; renderMonitor(); }
  }
  if (controls.isLocked && !terminalActive) { move(dt); target = rayTarget(false); }
  else if (!terminalActive) target = null;
  reticle.classList.toggle('active', !!target);
  const door = scene.userData.door;
  if (checkedIn) {
    door.position.x = THREE.MathUtils.damp(door.position.x, 2.5, 2.4, dt);
    scene.userData.doorSign.position.x = door.position.x;
  }
  renderer.render(scene, camera);
}
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

renderMonitor();
// Self-check: the puzzle must have exactly one answer.
const solutions = allSolutions();
if (solutions.length !== 1 || solutions[0] !== ANSWER) console.error('Seat puzzle has', solutions, 'solutions; expected only', ANSWER);
// Debug hook for playtesting from the console.
window.__gate = {
  checkSeat, allSolutions, camera,
  get checkedIn() { return checkedIn; },
  look(x, z, tx, ty, tz) { camera.position.set(x, 1.66, z); camera.lookAt(tx, ty, tz); },
  aimed() { return rayTarget(false)?.name || null; },
  use() { interact(rayTarget(false)); },
};
tick();
