import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ANSWER, CABINS, AGENT_LINES, checkSeat, isTaken, allSolutions } from './seatPuzzle.js';
import { PICTURES, DIALS, WINDOWS, TAB_COLOURS, RAMP_ORDER, BIN_ANSWER, checkDials, drawPicture } from './binLock.js';

// ---------------------------------------------------------------------------
// Renderer, camera, controls
// ---------------------------------------------------------------------------
const host = document.querySelector('#game');
const scene = new THREE.Scene();
scene.background = new THREE.Color('#cfe2f0');
scene.fog = new THREE.Fog('#cfe2f0', 40, 140);
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 260);
camera.position.set(0, 1.66, 8.4);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.85;
host.appendChild(renderer.domElement);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;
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
let doorReveal = null, doorsOpening = false;

// ---------------------------------------------------------------------------
// Materials and helpers
// ---------------------------------------------------------------------------
function material(color, roughness = 0.55, metalness = 0, emissive = null, intensity = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...(emissive ? { emissive, emissiveIntensity: intensity } : {}) });
}
const M = {
  white: material('#f2f3f1', 0.6, 0), offwhite: material('#e4e6e3', 0.55, 0), ceiling: material('#e9ebea', 0.9, 0),
  terrazzo: material('#d6d8d3', 0.35, 0), led: material('#ffffff', 0.3, 0, '#ffffff', 2.2),
  steel: material('#c9ced2', 0.28, 0.85), chrome: material('#e2e6ea', 0.15, 1.0), darkSteel: material('#4a5157', 0.35, 0.8),
  mullion: material('#5b636a', 0.4, 0.6), navy: material('#132c5a', 0.45, 0.1), navyDeep: material('#0c1d3d', 0.5, 0.1),
  seatBlue: material('#1f63d6', 0.45, 0.05), seatPad: material('#1d2228', 0.6, 0.05), black: material('#0b0d10', 0.35, 0.2),
  screenBlack: material('#050608', 0.2, 0.3), wood: material('#9b7653', 0.55, 0), stool: material('#1c3f86', 0.5, 0.1),
  uniform: material('#13294f', 0.6, 0.05), shirt: material('#eef1f4', 0.7, 0), skin: material('#c99a76', 0.7, 0), amber: material('#f3b234', 0.4, 0.1),
  apron: material('#a4aaa9', 0.9, 0), grass: material('#7f9b63', 0.95, 0), fuselage: material('#f4f6f7', 0.35, 0.2),
  tail: material('#1f63d6', 0.4, 0.1), gray: material('#c3c7c8', 0.6, 0.2), suitcaseNavy: material('#2b3a5e', 0.32, 0.05),
  suitcaseRed: material('#b0332c', 0.32, 0.05), rubber: material('#141517', 0.8, 0), paper: material('#f4efe3', 0.8, 0),
  glass: new THREE.MeshPhysicalMaterial({ color: '#dff0f8', roughness: 0.05, metalness: 0, transmission: 0, transparent: true, opacity: 0.08, depthWrite: false }),
};

function mesh(geometry, mat, pos, name, parent = world) {
  const m = new THREE.Mesh(geometry, mat);
  m.name = name; m.position.set(...pos); m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}
function box(name, size, pos, mat, opts = {}) {
  const m = mesh(new THREE.BoxGeometry(...size), mat, pos, name, opts.parent);
  m.castShadow = opts.cast ?? true;
  return m;
}
function rbox(name, size, pos, mat, radius = 0.04, parent) {
  return mesh(new RoundedBoxGeometry(size[0], size[1], size[2], 3, Math.min(radius, Math.min(...size) / 2 - 0.001)), mat, pos, name, parent);
}
function cylinder(name, rTop, rBottom, height, pos, mat, segments = 24, parent) {
  return mesh(new THREE.CylinderGeometry(rTop, rBottom, height, segments), mat, pos, name, parent);
}
// Axis-aligned blocker on the floor plane.
// Axis-aligned blocker on the floor plane. It applies while the player's feet are between yMin and yMax (default: ground level).
function block(minX, maxX, minZ, maxZ, yMin = -1, yMax = 2.5) { colliders.push({ minX, maxX, minZ, maxZ, yMin, yMax }); }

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
    g.fillStyle = opts.bg || '#0b1730'; g.fillRect(0, 0, w, h);
    if (opts.border !== false) { g.strokeStyle = opts.border || '#2f4a78'; g.lineWidth = 5; g.strokeRect(12, 12, w - 24, h - 24); }
    g.fillStyle = opts.accent || '#f3b234'; g.font = `600 ${opts.titleSize || 42}px "Segoe UI", Arial, sans-serif`; g.fillText(title, 38, 76);
    g.fillStyle = opts.rule || '#2a3f66'; g.fillRect(38, 96, w - 76, 3);
    let y = 152;
    for (const line of lines) {
      g.fillStyle = line.color || opts.text || '#e8eef6';
      g.font = `${line.bold ? '600' : '400'} ${line.size || 30}px ${line.mono ? 'Consolas, monospace' : '"Segoe UI", Arial, sans-serif'}`;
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
function plane(name, pos, size, texture, rot = [0, 0, 0], parent = world) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(...size), new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, toneMapped: false }));
  m.name = name; m.position.set(...pos); m.rotation.set(...rot);
  parent.add(m);
  return m;
}
// Make an object readable: E shows `closeup` large in front of the camera. `label` drives the on-screen prompt.
function clue(obj, closeup, label) { obj.userData.kind = 'clue'; obj.userData.closeup = closeup; obj.userData.label = label; return obj; }

function addKey(label, pos, kind = 'key') {
  const base = new THREE.Mesh(new RoundedBoxGeometry(0.19, 0.12, 0.05, 2, 0.015), label === 'ENTER' ? M.amber : M.darkSteel);
  base.position.set(...pos); base.name = `Keypad ${label}`; base.userData.kind = kind; base.userData.value = label;
  world.add(base);
  const capTex = canvasTexture((g, w, h) => {
    g.fillStyle = label === 'ENTER' ? '#b97d10' : '#22303f'; g.fillRect(0, 0, w, h);
    g.fillStyle = label === 'ENTER' ? '#fff2cf' : '#f1f4f7';
    g.font = `700 ${label.length > 2 ? 92 : 170}px "Segoe UI", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(label, w / 2, h / 2 + 6);
  }, 384, 240);
  const front = new THREE.Mesh(new THREE.PlaneGeometry(0.165, 0.1), new THREE.MeshBasicMaterial({ map: capTex, toneMapped: false }));
  front.position.set(pos[0], pos[1], pos[2] + 0.027);
  front.userData.kind = kind; front.userData.value = label; front.name = `${label} key face`;
  world.add(front);
  physicalButtons.push(base, front);
}

// ---------------------------------------------------------------------------
// Textures
// ---------------------------------------------------------------------------
function ticketTexture(seat) {
  return screenTexture('EV AIR · BOARDING PASS', [
    { text: 'PASSENGER   M. VALE', size: 30, mono: true },
    { text: 'FLIGHT      EV-312', size: 30, mono: true },
    { text: 'GATE        03', size: 30, mono: true },
    { text: `SEAT        ${seat || '____'}`, color: seat ? '#1d6f69' : '#a5762f', size: 40, bold: true, step: 60, mono: true },
    { text: 'T  POCKET PASS', size: 20, color: '#6b7b7c', mono: true },
  ], { bg: '#f0ead7', border: '#bc9d64', accent: '#1c3566', titleSize: 34, text: '#2c3d40', rule: '#cbb98f' });
}

// Picture-only sticker: one bold aircraft window.
const windowStickerTexture = canvasTexture((g, w, h) => {
  g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(16, 16, w - 32, h - 32, 90); g.fill();
  g.strokeStyle = '#1c3566'; g.lineWidth = 22; g.stroke();
  // window frame
  g.fillStyle = '#1c3566'; g.beginPath(); g.roundRect(w / 2 - 190, 110, 380, 540, 190); g.fill();
  const sky = g.createLinearGradient(0, 150, 0, 610); sky.addColorStop(0, '#2f8de0'); sky.addColorStop(1, '#a8dcfb');
  g.fillStyle = sky; g.beginPath(); g.roundRect(w / 2 - 140, 160, 280, 440, 140); g.fill();
  // half-drawn blind
  g.save(); g.beginPath(); g.roundRect(w / 2 - 140, 160, 280, 440, 140); g.clip();
  g.fillStyle = '#e6ecf2'; g.fillRect(w / 2 - 140, 160, 280, 120); g.restore();
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(w / 2 - 20, 440, 52, 0, Math.PI * 2); g.arc(w / 2 + 40, 425, 62, 0, Math.PI * 2); g.arc(w / 2 + 95, 450, 42, 0, Math.PI * 2); g.fill();
}, 760, 760);

function seatChartTexture() {
  return canvasTexture((g, w, h) => {
    g.fillStyle = '#f7f8f6'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#132c5a'; g.fillRect(0, 0, w, 140);
    g.fillStyle = '#ffffff'; g.font = '700 54px "Segoe UI", Arial, sans-serif'; g.fillText('EV-312  SEAT MAP', 52, 90);
    g.fillStyle = '#f3b234'; g.font = '600 26px "Segoe UI", Arial, sans-serif'; g.fillText('GATE 03 · LIVE AVAILABILITY', 54, 126);
    g.font = '24px "Segoe UI", Arial, sans-serif';
    g.fillStyle = '#2bb3a7'; g.fillRect(620, 160, 34, 26); g.fillStyle = '#1d3438'; g.fillText('OPEN', 662, 182);
    g.fillStyle = '#9aa3a6'; g.fillRect(770, 160, 34, 26); g.fillStyle = '#1d3438'; g.fillText('TAKEN', 812, 182);
    const rowH = 46, seatW = 66, seatH = 34;
    let y = 210;
    const lav = (x0, x1) => {
      g.fillStyle = '#e2bd6b'; g.fillRect(x0, y, x1 - x0, seatH);
      g.fillStyle = '#3d2c10'; g.font = '700 22px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.fillText('LAVATORY', (x0 + x1) / 2, y + 25); g.textAlign = 'left';
      y += rowH;
    };
    for (const cabin of CABINS) {
      const letters = cabin.letters.split('');
      const xs = {}; let x = 150;
      for (const L of letters) { xs[L] = x; x += seatW + 12; if (cabin.aisleAfter.includes(L)) x += 50; }
      const xEnd = x - 12;
      g.fillStyle = '#132c5a'; g.font = '700 30px "Segoe UI", Arial, sans-serif'; g.fillText(cabin.name.toUpperCase(), 52, y + 26);
      g.font = '24px "Segoe UI", Arial, sans-serif'; g.fillStyle = '#4a6064';
      g.fillText(`WINDOW SEATS: ${cabin.windows.split('').join(' + ')}`, 330 + (letters.length > 4 ? 170 : 0), y + 26);
      y += rowH;
      g.font = '700 24px "Segoe UI", Arial, sans-serif'; g.fillStyle = '#132c5a';
      for (const L of letters) g.fillText(L, xs[L] + 25, y + 24);
      y += rowH - 10;
      if (cabin.lavBefore) lav(150, xEnd);
      for (const row of cabin.rows) {
        g.fillStyle = '#132c5a'; g.font = '700 26px "Segoe UI", Arial, sans-serif'; g.fillText(String(row), 78, y + 26);
        for (const L of letters) {
          const taken = isTaken(cabin, row, L);
          g.fillStyle = taken ? '#9aa3a6' : '#2bb3a7'; g.beginPath(); g.roundRect(xs[L], y, seatW, seatH, 7); g.fill();
          g.fillStyle = taken ? '#eef0f0' : '#06302d'; g.font = '600 20px "Segoe UI", Arial, sans-serif';
          g.fillText(taken ? 'X' : `${row}${L}`, xs[L] + (taken ? 27 : 12), y + 24);
        }
        y += rowH;
      }
      if (cabin.lavAfter) lav(150, xEnd);
      y += 18;
    }
    g.fillStyle = '#4a6064'; g.font = '22px "Segoe UI", Arial, sans-serif'; g.fillText('FRONT OF AIRCRAFT AT TOP', 52, h - 36);
  }, 1024, 1150);
}

function carpetTexture() {
  const t = canvasTexture((g, w, h) => {
    g.fillStyle = '#4a515a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(20,24,30,0.35)' : 'rgba(150,158,168,0.25)'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.strokeStyle = 'rgba(200,206,214,0.45)'; g.lineWidth = 2;
    // Irregular hexagon-ish network, like modern terminal carpet
    const s = 64;
    for (let y = 0; y <= h + s; y += s) for (let x = 0; x <= w + s; x += s) {
      const ox = x + (Math.random() - 0.5) * 18 + ((y / s) % 2) * s / 2, oy = y + (Math.random() - 0.5) * 18;
      g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox + s * 0.55, oy + (Math.random() - 0.5) * 20); g.lineTo(ox + s * 0.4, oy + s * 0.6); g.stroke();
    }
  }, 512, 512);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 4);
  return t;
}

// ---------------------------------------------------------------------------
// World
// ---------------------------------------------------------------------------
const ROOM = { minX: -7.55, maxX: 7.6, minZ: -9.6, maxZ: 9.6 };
const H = 5.2;
const APRON_Y = -4.6;
// Aircraft: a large double-decker. Centreline x, fuselage centre height, half-width, vertical stretch, nose/tail z,
// boarding door z (starboard, +x side) and the upper deck floor height.
const AC = { x: -23, cy: 2.6, r: 4.2, sy: 1.24, noseZ: -31.5, tailZ: 24, doorZ: -20, doorHalf: 0.7, upperY: 3.0 };
// Cabin layout along z (front of aircraft at -z), matching the seat map.
// Windows sit every 0.8 m; Business rows are two windows apart and Economy rows one, so every seat lines up with a window.
const WIN_PITCH = 0.8, WIN_Z0 = -16.1;
const CABIN = {
  front: -31, back: 6, cockpitWall: -27.5, upperFront: -27,
  rowZ(row) { return row <= 7 ? WIN_Z0 + 0.1 + (row - 1) * 2 * WIN_PITCH : WIN_Z0 + 0.1 + (18 + row - 10) * WIN_PITCH; },
  // seat centre x by letter, relative to the centreline; window seats sit against the wall
  business: { A: -3.2, B: -2.2, C: 2.2, D: 3.2 },
  economy: { A: -3.25, B: -2.72, C: -0.27, D: 0.27, E: 2.72, F: 3.25 },
  aisle: 1.85, // half-width of the aisle (edge of the seat blocks and overhead bins)
  // staircase to the upper deck, on the port side behind the cockpit (x relative to the centreline)
  stair: { x0: -3.3, x1: -1.8, z0: -25.6, z1: -21.0 },
};

function makeShell() {
  box('Terrazzo floor', [16, 0.2, 20], [0, -0.1, 0], M.terrazzo);
  const carpet = new THREE.Mesh(new THREE.PlaneGeometry(11, 9.5), new THREE.MeshStandardMaterial({ map: carpetTexture(), roughness: 0.95 }));
  carpet.rotation.x = -Math.PI / 2; carpet.position.set(-1.2, 0.006, -0.6); carpet.receiveShadow = true; world.add(carpet);

  // Ceiling with long LED strips and a lowered soffit band near the gate wall
  box('Ceiling', [16, 0.2, 20], [0, H + 0.1, 0], M.ceiling, { cast: false });
  for (let x = -6.5; x <= 7; x += 1.5) box('LED strip', [0.06, 0.03, 18.5], [x, H - 0.01, 0], M.led, { cast: false });
  box('Ceiling soffit', [16, 0.7, 2.2], [0, H - 0.35, -8.9], M.white, { cast: false });
  box('Soffit LED', [15.5, 0.04, 0.06], [0, H - 0.71, -7.85], M.led, { cast: false });

  // Walls
  box('Right wall', [0.28, H, 20], [8, H / 2, 0], M.offwhite);
  box('Front wall', [16, H, 0.28], [0, H / 2, 10], M.offwhite);
  box('Back wall left', [6.8, H, 0.28], [-4.6, H / 2, -10], M.offwhite);
  box('Back wall right', [6.8, H, 0.28], [4.6, H / 2, -10], M.offwhite);
  box('Back wall lintel', [2.4, H - 2.6, 0.28], [0, 2.6 + (H - 2.6) / 2, -10], M.offwhite);

  // Floor-to-ceiling curtain wall on the left
  const glass = box('Curtain wall glass', [0.04, H, 20], [-8, H / 2, 0], M.glass, { cast: false });
  glass.receiveShadow = false;
  for (let z = -10; z <= 10.01; z += 2) box('Mullion', [0.12, H, 0.08], [-7.98, H / 2, z], M.mullion);
  for (const y of [0.05, 3.2, H - 0.05]) box('Transom', [0.12, 0.08, 20], [-7.98, y, 0], M.mullion);

  // Round white columns along the window line
  for (const z of [-5.0, 4.0]) {
    cylinder('Column', 0.42, 0.42, H, [-6.6, H / 2, z], M.white, 40);
    block(-7.05, -6.15, z - 0.45, z + 0.45);
  }
}

// ---------------------------------------------------------------------------
// Aircraft exterior: smooth lathed nose and tail, painted belly and cheatline, rounded windows, swept wings.
// ---------------------------------------------------------------------------
// Fuselage paint: white body, navy belly and an EV-blue cheatline, painted by world height so every piece matches.
function liveryMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: '#f5f7f8', roughness: 0.32, metalness: 0.15 });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float belly = 1.0 - smoothstep(-0.86, -0.8, vWPos.y);
        float cheat = smoothstep(-0.72, -0.68, vWPos.y) * (1.0 - smoothstep(-0.46, -0.42, vWPos.y));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.08, 0.2), belly);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.2, 0.62), cheat);`);
  };
  return m;
}
// Lathe along the aircraft axis. profile: [radius, distance] pairs; dir -1 runs forward (-z), +1 aft (+z).
// lift(t) moves the centreline up (tail upsweep) or down (nose droop) as t goes 0..1.
function fuselageLathe(name, profile, z0, dir, mat, lift = () => 0, phi = [0, Math.PI * 2]) {
  const L = profile.at(-1)[1];
  const geo = new THREE.LatheGeometry(profile.map(([r, d]) => new THREE.Vector2(Math.max(r, 0.001), d)), 64, phi[0], phi[1]);
  // After rotating, local z becomes world y (forward) or -y (aft); bend the centreline before the rotation.
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) + (dir < 0 ? 1 : -1) * lift(pos.getY(i) / L) / AC.sy);
  geo.computeVertexNormals();
  const m = mesh(geo, mat, [AC.x, AC.cy, z0], name);
  m.rotation.x = dir < 0 ? -Math.PI / 2 : Math.PI / 2; m.scale.z = AC.sy;
  return m;
}
function roundedRectShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
}
function sweptPlan(points, depth, mat, name) {
  const shape = new THREE.Shape(points.map(([a, b]) => new THREE.Vector2(a, b)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: depth * 0.35, bevelSize: 0.08, bevelSegments: 3 });
  return mesh(geo, mat, [0, 0, 0], name);
}
// ---------------------------------------------------------------------------
// Fuselage hull with real window openings.
// The barrel is built as a grid over (angle around the fuselage, z) that leaves out every window and the boarding door,
// so you can see out of the cabin and into it from outside. Angle 0 is the starboard (+x) side, PI the port side.
// ---------------------------------------------------------------------------
const WIN = { w: 0.3, h: 0.42, holeW: 0.34, holeH: 0.46, mainY: 1.2, upperY: AC.upperY + 1.2, rMid: AC.r - 0.05 };
const DOORS_Z = [AC.doorZ, -3.7]; // door positions on both decks and sides; windows skip them
// A seat's key window is the one just ahead of its row, so it faces the gap you can step into and you look straight out of it.
const keyWindowZ = seat => CABIN.rowZ(+seat.slice(0, -1)) - 0.9;
const WINDOW_Z = [];
for (let k = -13; k <= 27; k++) { const z = +(WIN_Z0 + k * WIN_PITCH).toFixed(3); if (DOORS_Z.every(d => Math.abs(z - d) > 0.95)) WINDOW_Z.push(z); }
function hullAngle(y, side, r = WIN.rMid) { const a = Math.asin(THREE.MathUtils.clamp((y - AC.cy) / (r * AC.sy), -1, 1)); return side > 0 ? a : Math.PI - a; }
function hullPoint(r, phi, z) { return new THREE.Vector3(AC.x + r * Math.cos(phi), AC.cy + r * AC.sy * Math.sin(phi), z); }
function hullNormal(phi) { return new THREE.Vector3(Math.cos(phi) / AC.r, Math.sin(phi) / (AC.r * AC.sy), 0).normalize(); }
const HULL_HOLES = [];
for (const side of [-1, 1]) for (const yc of [WIN.mainY, WIN.upperY]) {
  const a = hullAngle(yc - WIN.holeH / 2, side), b = hullAngle(yc + WIN.holeH / 2, side);
  for (const z of WINDOW_Z) HULL_HOLES.push({ p0: Math.min(a, b), p1: Math.max(a, b), z0: z - WIN.holeW / 2, z1: z + WIN.holeW / 2 });
}
HULL_HOLES.push({ p0: hullAngle(-0.05, 1), p1: hullAngle(2.4, 1), z0: AC.doorZ - AC.doorHalf, z1: AC.doorZ + AC.doorHalf, door: true });
const HULL_PS = (() => {
  const P = new Set();
  for (let i = 0; i <= 128; i++) P.add(-Math.PI / 2 + 2 * Math.PI * i / 128);
  for (const h of HULL_HOLES) { P.add(h.p0); P.add(h.p1); }
  return [...P].sort((a, b) => a - b);
})();
function hullInHole(p, z) { return HULL_HOLES.some(h => p > h.p0 && p < h.p1 && z > h.z0 && z < h.z1); }
// One layer of the hull between z0 and z1. inward: faces point into the cabin (the cabin's inner wall).
function hullGeometry(r, z0, z1, inward) {
  const Z = new Set([z0, z1]);
  for (const h of HULL_HOLES) for (const z of [h.z0, h.z1]) if (z > z0 && z < z1) Z.add(z);
  const zs = [...Z].sort((a, b) => a - b), ps = HULL_PS, pos = [], nor = [];
  const vert = (p, z) => { const v = hullPoint(r, p, z), n = hullNormal(p); if (inward) n.negate(); pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); };
  for (let i = 0; i < ps.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
    const pa = ps[i], pb = ps[i + 1], za = zs[j], zb = zs[j + 1];
    if (hullInHole((pa + pb) / 2, (za + zb) / 2)) continue;
    const quad = inward ? [[pa, za], [pb, zb], [pb, za], [pa, za], [pa, zb], [pb, zb]] : [[pa, za], [pb, za], [pb, zb], [pa, za], [pb, zb], [pa, zb]];
    for (const [p, z] of quad) vert(p, z);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return geo;
}
// The short walls inside each opening, joining the outer skin to the cabin wall.
function hullReveals(rIn, rOut) {
  const pos = [], ps = HULL_PS;
  const quad = (a, b, c, d) => { for (const v of [a, b, c, a, c, d]) pos.push(v.x, v.y, v.z); };
  for (const h of HULL_HOLES) {
    const inner = ps.filter(p => p >= h.p0 - 1e-9 && p <= h.p1 + 1e-9);
    for (const p of [h.p0, h.p1]) quad(hullPoint(rIn, p, h.z0), hullPoint(rOut, p, h.z0), hullPoint(rOut, p, h.z1), hullPoint(rIn, p, h.z1));
    for (const z of [h.z0, h.z1]) for (let i = 0; i < inner.length - 1; i++)
      quad(hullPoint(rIn, inner[i], z), hullPoint(rOut, inner[i], z), hullPoint(rOut, inner[i + 1], z), hullPoint(rIn, inner[i + 1], z));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}
// A small flat part laid on the hull at (side, y, z), facing out (or into the cabin), offset from the surface.
function hullFrame(r, side, y, z, inward, offset = 0) {
  const phi = hullAngle(y, side, r), n = hullNormal(phi);
  if (inward) n.negate();
  const o = new THREE.Object3D(); o.position.copy(hullPoint(r, phi, z)).addScaledVector(n, offset);
  o.lookAt(o.position.clone().add(n)); o.updateMatrix();
  return o;
}
// Many copies of one shape merged into a single mesh.
function mergedMesh(name, shapeGeo, frames, mat) {
  const m = mesh(mergeGeometries(frames.map(f => shapeGeo.clone().applyMatrix4(f.matrix))), mat, [0, 0, 0], name);
  m.castShadow = false;
  return m;
}
const windowRingShape = (() => { const s = roundedRectShape(0.5, 0.62, 0.17); s.holes.push(roundedRectShape(WIN.w, WIN.h, 0.12)); return s; })();
const windowRingGeo = new THREE.ShapeGeometry(windowRingShape, 6);
const windowPaneGeo = new THREE.ShapeGeometry(roundedRectShape(WIN.w + 0.02, WIN.h + 0.02, 0.12), 6);
// Fuselage-hugging copy of a flat shape centred at (side, y, z): x runs along the fuselage, y around it.
function hullConforming(shapeGeo, r, side, yc, zc) {
  const g = shapeGeo.clone(), pos = g.attributes.position, nor = g.attributes.normal;
  const phiC = hullAngle(yc, side, r), rate = Math.hypot(r * Math.sin(phiC), r * AC.sy * Math.cos(phiC));
  for (let i = 0; i < pos.count; i++) {
    const phi = phiC + side * pos.getY(i) / rate, p = hullPoint(r, phi, zc + pos.getX(i)), n = hullNormal(phi);
    pos.setXYZ(i, p.x, p.y, p.z); nor.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}

function makeAircraftExterior() {
  const ax = AC.x, ay = AC.cy, R = AC.r, SY = AC.sy;
  const paint = liveryMaterial();
  const skinXOut = y => R * Math.sqrt(Math.max(0, 1 - ((ay - y) / (R * SY)) ** 2));
  const barrel = mesh(hullGeometry(R, AC.noseZ, AC.tailZ, false), paint, [0, 0, 0], 'Fuselage');
  barrel.raycast = () => {}; // too big to test every frame, and nothing on it is interactive
  barrel.castShadow = true;
  // Window frames and tinted glass on every cabin window
  const ringMat = material('#aab2b8', 0.45, 0.3); ringMat.side = THREE.DoubleSide;
  const glassOut = new THREE.MeshStandardMaterial({ color: '#30475e', roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide });
  const rings = [], panes = [], fakes = [], fakePanes = [];
  for (const side of [-1, 1]) for (const y of [WIN.mainY, WIN.upperY]) {
    for (const z of WINDOW_Z) { rings.push(hullFrame(R, side, y, z, false, 0.012)); panes.push(hullFrame(R, side, y, z, false, -0.025)); }
    // Behind the cabin's aft wall the windows are painted on
    for (let z = CABIN.back + 0.5; z < AC.tailZ - 3; z += WIN_PITCH) if (Math.abs(z - 13) > 0.95) { fakes.push(hullFrame(R, side, y, z, false, 0.012)); fakePanes.push(hullFrame(R, side, y, z, false, 0.006)); }
  }
  mergedMesh('Window frames', windowRingGeo, [...rings, ...fakes], ringMat);
  mergedMesh('Window glass', windowPaneGeo, panes, glassOut);
  mergedMesh('Painted windows', windowPaneGeo, fakePanes, material('#14243c', 0.2, 0.5));

  // Nose: smooth taper with a slight droop; cockpit windows wrapping the upper nose
  const NL = 9, nose = [];
  for (let i = 0; i <= 28; i++) { const t = i / 28; nose.push([R * Math.pow(1 - Math.pow(t, 1.7), 0.58), t * NL]); }
  const droop = t => -1.1 * t * t;
  fuselageLathe('Nose', nose, AC.noseZ, -1, paint, droop);
  const glass = material('#0f1a2c', 0.15, 0.6);
  const noseR = d => R * Math.pow(1 - Math.pow(d / NL, 1.7), 0.58);
  const noseAt = (d, phi) => new THREE.Vector3(ax + noseR(d) * Math.sin(phi), ay + SY * noseR(d) * Math.cos(phi) + droop(d / NL), AC.noseZ - d);
  const paneGeo = new THREE.ShapeGeometry(roundedRectShape(0.78, 0.52, 0.12), 4);
  for (const phi of [-1.2, -0.72, -0.24, 0.24, 0.72, 1.2]) {
    const d = NL * 0.8, p = noseAt(d, phi);
    const n = new THREE.Vector3().subVectors(noseAt(d, phi + 0.01), p).cross(new THREE.Vector3().subVectors(noseAt(d + 0.01, phi), p)).normalize();
    if (n.dot(new THREE.Vector3().subVectors(p, new THREE.Vector3(ax, ay - 0.6, AC.noseZ - d))) < 0) n.negate();
    const pane = new THREE.Mesh(paneGeo, glass); pane.name = 'Cockpit window';
    pane.position.copy(p).addScaledVector(n, 0.03); pane.lookAt(pane.position.clone().add(n));
    pane.rotateZ(-phi * 0.15); world.add(pane);
  }

  // Tail cone with upsweep
  const TL = 13, tail = [];
  for (let i = 0; i <= 24; i++) { const t = i / 24; tail.push([R * (1 - 0.86 * Math.pow(t, 1.4)), t * TL]); }
  fuselageLathe('Tail cone', tail, AC.tailZ, 1, paint, t => 2.7 * Math.pow(t, 1.6));

  // Door outlines on both decks, hugging the skin (the starboard main door is the open boarding door)
  const ring = roundedRectShape(1.12, 2.0, 0.24); ring.holes.push(roundedRectShape(1.02, 1.9, 0.2));
  const ringGeo = new THREE.ShapeGeometry(ring, 6), doorRingMat = material('#8b9399', 0.4, 0.4); doorRingMat.side = THREE.DoubleSide;
  const doorRings = [];
  const doorShape = roundedRectShape(1.64, 2.66, 0.28); doorShape.holes.push(roundedRectShape(1.46, 2.52, 0.22));
  const boardingRingGeo = new THREE.ShapeGeometry(doorShape, 6);
  for (const side of [-1, 1]) for (const z of [...DOORS_Z, 13]) for (const y of [1.15, AC.upperY + 1.15]) {
    const boarding = side > 0 && z === AC.doorZ && y < 2;
    doorRings.push(hullConforming(boarding ? boardingRingGeo : ringGeo, R + 0.015, side, boarding ? 1.18 : y, z));
  }
  mesh(mergeGeometries(doorRings), doorRingMat, [0, 0, 0], 'Door outlines').castShadow = false;

  // Swept wings with winglets, engines on pylons. The wing sits mid-fuselage, aft of the Business cabin.
  const wingMat = material('#e9ecee', 0.35, 0.25), WY = -1.2, WZ = 4, tipX = 13.5;
  for (const side of [-1, 1]) {
    const wing = sweptPlan([[0, -12.5], [side * 3.1, -13.1], [side * tipX, -0.6], [side * tipX, 2.75], [side * 3.1, 3.1], [0, 3.1]], 0.4, wingMat, 'Wing');
    wing.rotation.x = Math.PI / 2; wing.position.set(ax, WY, WZ);
    const winglet = box('Winglet', [0.2, 2.6, 2.4], [ax + side * tipX, WY + 1.2, WZ + 1.3], M.tail); winglet.rotation.z = -side * 0.2;
    for (const ex of [6.0, 10.0]) {
      const ez = WZ + -13.1 + (ex - 3.1) / 10.4 * 12.5 + 0.9;
      const nacelleProfile = [[0.001, -0.2], [1.08, 0], [1.35, 0.9], [1.35, 3.0], [1.0, 4.5], [0.7, 4.9], [0.001, 4.95]];
      const nac = mesh(new THREE.LatheGeometry(nacelleProfile.map(([r, d]) => new THREE.Vector2(r, d)), 40), material('#dfe3e6', 0.3, 0.4), [ax + side * ex, WY - 1.5, ez - 2.0], 'Engine');
      nac.rotation.x = Math.PI / 2;
      const intake = cylinder('Engine intake', 1.05, 1.05, 0.02, [ax + side * ex, WY - 1.5, ez - 2.0 + 0.02], M.black, 32); intake.rotation.x = Math.PI / 2;
      box('Engine pylon', [0.36, 1.0, 4.0], [ax + side * ex, WY - 0.55, ez], wingMat);
    }
  }
  // Tail fin with the EV logo, and swept stabilisers
  const finY = ay + 3.2, finZ = AC.tailZ + 4.2;
  const fin = sweptPlan([[0, 0], [8.5, 0], [13.6, 12.4], [9.9, 12.4]], 0.44, M.tail, 'Tail fin');
  fin.rotation.y = -Math.PI / 2; fin.position.set(ax + 0.22, finY, finZ);
  const logo = canvasTexture((g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = '#ffffff'; g.font = '800 300px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('EV', w / 2, h / 2 + 20); g.fillStyle = '#f3b234'; g.fillRect(w * 0.2, h * 0.82, w * 0.6, 26);
  }, 512, 512);
  for (const side of [-1, 1]) {
    const p = plane('Tail logo', [ax + side * 0.42, finY + 5.1, finZ + 8.7], [3.4, 3.4], logo, [0, side * Math.PI / 2, 0]);
    p.material.transparent = true; p.material.side = THREE.FrontSide;
    const stab = sweptPlan([[0, 0], [side * 10.4, 4.2], [side * 10.4, 6.5], [0, 7.3]], 0.28, wingMat, 'Stabiliser');
    stab.rotation.x = Math.PI / 2; stab.position.set(ax, ay + 2.0, AC.tailZ + 6);
  }
  // Fuselage titles above the upper-deck windows, laid flat against the curved skin so nothing is cut off
  const titles = canvasTexture((g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = '#13294f'; g.font = 'italic 800 150px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('EV AIR', w / 2, h / 2 - 8);
    g.fillStyle = '#f3b234'; g.fillRect(w * 0.22, h - 34, w * 0.56, 14);
  }, 900, 220);
  for (const side of [-1, 1]) {
    const y = 5.1, sx = skinXOut(y), nx = side * sx / (R * R), ny = (y - ay) / (R * SY) ** 2, nl = Math.hypot(nx, ny);
    const t = plane('Fuselage titles', [ax + side * sx + 0.07 * nx / nl, y + 0.07 * ny / nl, -14], [4.4, 1.07], titles);
    t.lookAt(t.position.x + nx / nl, t.position.y + ny / nl, -14);
    t.material.transparent = true; t.material.side = THREE.FrontSide;
  }

  // Landing gear: twin nose wheels and four-wheel main bogies under the wing
  const belly = ay - R * SY;
  const wheel = (x, z, r = 0.65) => { const w = cylinder('Gear wheel', r, r, 0.42, [x, APRON_Y + r, z], M.black, 24); w.rotation.z = Math.PI / 2; cylinder('Hub', r * 0.45, r * 0.45, 0.44, [x, APRON_Y + r, z], M.gray, 16).rotation.z = Math.PI / 2; };
  const noseGearZ = AC.noseZ + 3.5;
  cylinder('Nose gear strut', 0.14, 0.14, belly - APRON_Y + 0.6, [ax, (belly + APRON_Y) / 2 + 0.3, noseGearZ], M.darkSteel, 12);
  wheel(ax - 0.3, noseGearZ, 0.5); wheel(ax + 0.3, noseGearZ, 0.5);
  for (const dx of [-3.2, -1.6, 1.6, 3.2]) {
    cylinder('Main gear strut', 0.16, 0.16, belly - APRON_Y + 0.8, [ax + dx, (belly + APRON_Y) / 2 + 0.4, WZ - 1.5], M.darkSteel, 12);
    for (const dz of [-1.5, 0, 1.5]) wheel(ax + dx, WZ - 1.5 + dz);
  }

  // Apron: lead-in line, stop bar, gate sign on a pole, baggage dollies and a belt loader
  for (let z = AC.noseZ - 30; z < 45; z += 0.8) box('Lead-in line', [0.22, 0.01, 0.55], [ax, APRON_Y + 0.02, z], M.amber, { cast: false });
  box('Stop bar', [5, 0.01, 0.3], [ax, APRON_Y + 0.02, AC.noseZ - NL + 0.3], M.amber, { cast: false });
  box('Safety line', [0.15, 0.01, 70], [ax + 11.5, APRON_Y + 0.02, -5], material('#c33', 0.6, 0), { cast: false });
  cylinder('Gate sign pole', 0.1, 0.1, 7, [ax + 5, APRON_Y + 3.5, AC.noseZ - NL - 2], M.darkSteel, 10);
  plane('Apron gate sign', [ax + 5, APRON_Y + 7.3, AC.noseZ - NL - 1.95], [1.6, 1.0], canvasTexture((g, w, h) => {
    g.fillStyle = '#0c1d3d'; g.fillRect(0, 0, w, h); g.fillStyle = '#f3b234'; g.font = '700 240px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('03', w / 2, h / 2 + 12);
  }, 400, 250), [0, Math.PI, 0]);
  const dollyMat = material('#e3b11b', 0.5, 0.1);
  for (let i = 0; i < 4; i++) baggageDolly(ax + 8.5, 10 + i * 2.6, 0, i, dollyMat);
  const loader = box('Belt loader', [1.0, 0.25, 8], [ax + 5.4, APRON_Y + 2.0, 9.0], dollyMat); loader.rotation.x = -0.42;
  box('Belt loader base', [1.8, 0.8, 3.2], [ax + 5.4, APRON_Y + 0.6, 10.6], M.gray);
  makeApronVehicles();
}

// ---------------------------------------------------------------------------
// Ground vehicles. Each key window on the D side has one parked straight out from it (see binLock.js).
// ---------------------------------------------------------------------------
function baggageDolly(x, z, rotY, i, mat, covered = true) {
  const g = new THREE.Group(); g.position.set(x, APRON_Y, z); g.rotation.y = rotY; g.name = 'Baggage cart'; world.add(g);
  box('Baggage dolly', [1.5, 0.12, 2.1], [0, 0.55, 0], mat, { parent: g });
  if (covered) for (const sx of [-0.72, 0.72]) box('Dolly rail', [0.06, 0.9, 2.1], [sx, 1.05, 0], mat, { parent: g });
  if (covered) box('Dolly roof', [1.55, 0.06, 2.15], [0, 1.52, 0], mat, { parent: g });
  for (const [wx, wz] of [[-0.6, -0.8], [0.6, -0.8], [-0.6, 0.8], [0.6, 0.8]]) cylinder('Dolly wheel', 0.2, 0.2, 0.12, [wx, 0.2, wz], M.black, 12, g).rotation.z = Math.PI / 2;
  rbox('Bag', [0.5, 0.35, 0.7], [-0.3, 0.8, -0.4], i % 2 ? M.suitcaseRed : M.suitcaseNavy, 0.05, g);
  rbox('Bag', [0.45, 0.3, 0.6], [0.25, 0.78, 0.45], i % 2 ? M.suitcaseNavy : M.suitcaseRed, 0.05, g);
  return g;
}
function vehicleCab(g, x, colourMat) {
  rbox('Vehicle cab', [1.6, 1.6, 2.0], [x, 1.45, 0], colourMat, 0.14, g);
  box('Cab windscreen', [0.04, 0.7, 1.7], [x + 0.81, 1.8, 0], M.screenBlack, { parent: g });
  for (const dz of [-0.98, 0.98]) box('Cab side window', [1.0, 0.55, 0.03], [x + 0.1, 1.8, dz], M.screenBlack, { parent: g });
}
function vehicleWheels(g, xs, r = 0.45) {
  for (const x of xs) for (const dz of [-0.9, 0.9]) cylinder('Vehicle wheel', r, r, 0.3, [x, r, dz], M.black, 16, g).rotation.x = Math.PI / 2;
}
// A painted word on both sides of a vehicle body
function vehicleLabel(g, text, x, y, halfWidth, size, colours = {}) {
  const tex = signTexture(text, { size: 120, w: 640, h: 180, ...colours });
  for (const s of [-1, 1]) plane('Vehicle lettering', [x, y, s * (halfWidth + 0.01)], size, tex, [0, s < 0 ? Math.PI : 0, 0], g).material.side = THREE.FrontSide;
}
function makeApronVehicles() {
  for (const w of WINDOWS) {
    // Parked straight out from its key window and side-on to it, so you see the same profile as the dial picture
    const g = new THREE.Group(), dist = w.view === 'aircraft' ? 11 : 9.5;
    g.position.set(AC.x + w.side * dist, APRON_Y, keyWindowZ(w.seat) + (w.view === 'fuel truck' ? 0.3 : 0));
    g.rotation.y = Math.PI / 2; g.name = `Apron ${w.view}`; world.add(g);
    if (w.view === 'fuel truck') {
      const red = material('#c8432e', 0.5, 0.1), white = material('#eef1f3', 0.3, 0.5);
      box('Truck chassis', [4.4, 0.35, 2.0], [0, 0.75, 0], M.darkSteel, { parent: g });
      vehicleCab(g, 1.4, red);
      const tank = cylinder('Fuel tank', 0.9, 0.9, 2.9, [-0.75, 1.85, 0], white, 28, g); tank.rotation.z = Math.PI / 2;
      for (const x of [-2.0, 0.5]) { const band = cylinder('Tank band', 0.92, 0.92, 0.18, [x, 1.85, 0], red, 28, g); band.rotation.z = Math.PI / 2; }
      vehicleLabel(g, 'JET A-1', -0.75, 1.85, 0.9, [1.7, 0.48], { bg: '#eef1f3', color: '#c8432e' });
      vehicleWheels(g, [-1.6, -0.6, 1.4]);
    } else if (w.view === 'baggage cart') {
      rbox('Baggage tug', [1.6, 1.0, 1.5], [2.3, 0.9, 0], material('#3d6fb6', 0.5, 0.1), 0.12, g);
      box('Tug seat back', [0.1, 0.6, 1.0], [1.9, 1.7, 0], M.black, { parent: g });
      vehicleWheels(g, [1.9, 2.7], 0.35);
      const bagMats = [M.suitcaseRed, M.suitcaseNavy, material('#2f9a55', 0.35, 0.05), material('#e3b11b', 0.35, 0.05)];
      [0.3, -2.0].forEach((x, i) => {
        const d = baggageDolly(0, 0, Math.PI / 2, i, material('#9aa3a8', 0.5, 0.3), false); world.remove(d); d.position.set(x, 0, 0); g.add(d);
        for (let b = 0; b < 4; b++) rbox('Bag', [0.62, 0.42, 0.44], [x - 0.6 + (b % 2) * 1.1, 0.83 + Math.floor(b / 2) * 0.43, (b % 2 ? 0.3 : -0.3)], bagMats[(b + i) % 4], 0.06, g);
      });
    } else if (w.view === 'stair truck') {
      const white = material('#f1f1ee', 0.5, 0.1);
      box('Truck chassis', [4.4, 0.35, 2.0], [0, 0.75, 0], M.darkSteel, { parent: g });
      vehicleCab(g, 1.5, material('#2f9a55', 0.5, 0.1));
      vehicleWheels(g, [-1.5, 1.5]);
      const x0 = 0.6, x1 = -1.6, y0 = 1.0, y1 = 4.2, len = Math.hypot(x0 - x1, y1 - y0), ang = Math.atan2(y1 - y0, x0 - x1);
      const ramp = box('Stair ramp', [len, 0.2, 1.4], [(x0 + x1) / 2, (y0 + y1) / 2, 0], white, { parent: g }); ramp.rotation.z = -ang;
      for (let i = 0; i <= 12; i++) { const t = i / 12; box('Stair tread', [0.32, 0.06, 1.4], [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + 0.14, 0], M.darkSteel, { parent: g, cast: false }); }
      for (const dz of [-0.72, 0.72]) {
        const r = box('Stair rail', [len, 0.06, 0.06], [(x0 + x1) / 2, (y0 + y1) / 2 + 0.95, dz], white, { parent: g }); r.rotation.z = -ang;
        for (const t of [0.1, 0.5, 0.9]) box('Rail post', [0.05, 0.95, 0.05], [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + 0.5, dz], white, { parent: g });
      }
      box('Stair platform', [1.2, 0.18, 1.6], [x1 - 0.5, y1, 0], white, { parent: g });
      for (const dz of [-0.78, 0.78]) box('Platform rail', [1.2, 0.06, 0.05], [x1 - 0.5, y1 + 0.95, dz], white, { parent: g });
      box('Platform legs', [0.15, y1 - 0.9, 0.15], [x1 - 0.5, (y1 + 0.9) / 2, 0], M.darkSteel, { parent: g });
    } else if (w.view === 'traffic cone') {
      const orange = material('#ff6a1a', 0.5, 0), stripe = material('#f6f6f2', 0.4, 0);
      for (let i = 0; i < 5; i++) {
        const x = -2 + i, s = 1.4;
        cylinder('Traffic cone', 0.05 * s, 0.3 * s, 0.9 * s, [x, 0.05 + 0.45 * s, 0], orange, 18, g);
        cylinder('Cone stripe', 0.14 * s, 0.19 * s, 0.14 * s, [x, 0.05 + 0.5 * s, 0], stripe, 18, g);
        box('Cone base', [0.7 * s, 0.07, 0.7 * s], [x, 0.035, 0], orange, { parent: g });
      }
    } else if (w.view === 'catering truck') {
      const white = material('#f4f4f1', 0.45, 0.05), orange = material('#ef7a1f', 0.5, 0.05);
      box('Truck chassis', [4.4, 0.35, 2.0], [0, 0.75, 0], M.darkSteel, { parent: g });
      vehicleCab(g, 1.5, white);
      vehicleWheels(g, [-1.5, 1.5]);
      rbox('Catering box', [3.0, 1.7, 2.1], [-0.6, 3.15, 0], white, 0.06, g);
      box('Catering stripe', [3.02, 0.25, 2.12], [-0.6, 2.75, 0], orange, { parent: g });
      vehicleLabel(g, 'CATERING', -0.6, 3.45, 1.05, [2.2, 0.6], { bg: '#f4f4f1', color: '#ef7a1f' });
      for (const dz of [-0.9, 0.9]) for (const r of [0.52, -0.52]) { const leg = box('Scissor lift', [2.4, 0.08, 0.08], [-0.6, 1.8, dz], M.darkSteel, { parent: g }); leg.rotation.z = r; }
    } else if (w.view === 'aircraft') {
      // A small business jet parked across the apron
      const white = material('#f4f6f7', 0.35, 0.2), red = material('#c8432e', 0.45, 0.1);
      const body = cylinder('Jet fuselage', 0.7, 0.7, 6.0, [0, 1.6, 0], white, 24, g); body.rotation.z = Math.PI / 2;
      const nose = cylinder('Jet nose', 0.05, 0.7, 1.4, [3.7, 1.55, 0], white, 24, g); nose.rotation.z = -Math.PI / 2;
      const tail = cylinder('Jet tail cone', 0.7, 0.2, 1.6, [-3.8, 1.75, 0], white, 24, g); tail.rotation.z = -Math.PI / 2;
      box('Jet wing', [1.5, 0.1, 7.5], [0.2, 1.15, 0], white, { parent: g });
      box('Jet fin', [1.2, 1.6, 0.1], [-4.0, 2.8, 0], red, { parent: g });
      box('Jet tailplane', [0.8, 0.08, 2.8], [-4.3, 3.6, 0], red, { parent: g });
      for (const dz of [-0.95, 0.95]) { const e = cylinder('Jet engine', 0.32, 0.32, 1.3, [-2.6, 2.0, dz], material('#c3c7c8', 0.4, 0.4), 16, g); e.rotation.z = Math.PI / 2; }
      for (let i = 0; i < 6; i++) for (const s of [-1, 1]) box('Jet window', [0.22, 0.18, 0.02], [1.8 - i * 0.6, 1.8, s * 0.69], M.screenBlack, { parent: g, cast: false });
      box('Jet cheatline', [6.0, 0.12, 1.42], [0, 1.45, 0], red, { parent: g });
      for (const x of [2.8, -0.4]) { cylinder('Jet gear', 0.05, 0.05, 1.0, [x, 0.5, 0], M.darkSteel, 8, g); const wh = cylinder('Jet wheel', 0.25, 0.25, 0.2, [x, 0.25, 0], M.black, 12, g); wh.rotation.x = Math.PI / 2; }
    }
  }
}

function makeOutside() {
  // The gate lounge is on the upper level; the apron is one storey below.
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), M.apron); apron.rotation.x = -Math.PI / 2; apron.position.set(-108, APRON_Y, 0); apron.receiveShadow = true; world.add(apron);
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(40, 200), M.grass); grass.rotation.x = -Math.PI / 2; grass.position.set(-72, APRON_Y + 0.02, 0); world.add(grass);
  for (let z = -60; z < 60; z += 6) box('Taxi line', [0.25, 0.01, 3], [-30, APRON_Y + 0.02, z], M.amber, { cast: false });
  box('Terminal facade below gate level', [0.4, -APRON_Y, 30], [-8.1, APRON_Y / 2, 0], M.offwhite);

  // EV-312: a double-decker parked at the gate. Nose points -z; main deck floor is level with the terminal (y = 0).
  makeAircraftExterior();
  // Distant skyline and tower
  for (let i = 0; i < 14; i++) box('Skyline', [4 + Math.random() * 6, 4 + Math.random() * 14, 6], [-95 - Math.random() * 8, APRON_Y + 3, -60 + i * 9], material('#9fb2c2', 0.9, 0), { cast: false });
  cylinder('Control tower', 1.2, 1.6, 22, [-70, APRON_Y + 11, 30], M.white, 20);
  cylinder('Tower cab', 3.2, 2.4, 3, [-70, APRON_Y + 23, 30], M.mullion, 20);
  makeAirportSurroundings();
}

// A simple airliner for the other gates and the far apron (nose points -z before rotation)
function distantJet(x, z, rotY, tail = '#2f6fd6', scale = 1) {
  const g = new THREE.Group(); g.position.set(x, APRON_Y, z); g.rotation.y = rotY; g.scale.setScalar(scale); g.name = 'Parked airliner'; world.add(g);
  const white = material('#f2f4f6', 0.4, 0.15), grey = material('#c3c8cc', 0.45, 0.3), fin = material(tail, 0.45, 0.1);
  const body = cylinder('Airliner fuselage', 2.0, 2.0, 30, [0, 4.2, 0], white, 20, g); body.rotation.x = Math.PI / 2;
  const nose = new THREE.Mesh(new THREE.SphereGeometry(2.0, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), white); nose.rotation.x = -Math.PI / 2; nose.position.set(0, 4.2, -15); nose.scale.set(1, 1.6, 1); g.add(nose);
  const tailCone = cylinder('Airliner tail cone', 2.0, 0.4, 6, [0, 4.6, 18], white, 20, g); tailCone.rotation.x = Math.PI / 2;
  box('Airliner wing', [32, 0.4, 5], [0, 3.4, 1], grey, { parent: g });
  box('Airliner tailplane', [11, 0.3, 2.6], [0, 5.2, 19], grey, { parent: g });
  const f = box('Airliner fin', [0.4, 6.5, 4.2], [0, 8.6, 19.2], fin, { parent: g }); f.rotation.x = -0.35;
  for (const s of [-1, 1]) { const e = cylinder('Airliner engine', 1.1, 1.0, 3.6, [s * 6.5, 2.4, -0.8], grey, 16, g); e.rotation.x = Math.PI / 2; }
  box('Airliner cheatline', [4.06, 0.3, 26], [0, 4.3, 0], fin, { parent: g, cast: false });
  for (const [gx, gz] of [[0, -11], [-2.6, 2], [2.6, 2]]) cylinder('Airliner gear', 0.15, 0.15, 2.4, [gx, 1.2, gz], M.darkSteel, 8, g);
  return g;
}

// Fills the view out to the horizon: more terminal and gates along the same frontage, ground on every side,
// a far runway, and a ring of mountains (unfogged so they read as a distant range through the haze).
function makeAirportSurroundings() {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), M.apron); ground.rotation.x = -Math.PI / 2; ground.position.set(0, APRON_Y - 0.03, 0); ground.receiveShadow = true; world.add(ground);
  const landside = new THREE.Mesh(new THREE.PlaneGeometry(160, 420), M.grass); landside.rotation.x = -Math.PI / 2; landside.position.set(110, APRON_Y - 0.02, 0); world.add(landside);
  // Runway and grass strip beyond the taxiway
  box('Runway', [45, 0.02, 380], [-150, APRON_Y + 0.01, 0], material('#5c6268', 0.95, 0), { cast: false });
  for (let z = -180; z < 180; z += 14) box('Runway centreline', [0.6, 0.01, 7], [-150, APRON_Y + 0.03, z], M.white, { cast: false });
  // The concourse continues either side of Gate 03, with glass, roof and more gates
  const facade = material('#e7e9ec', 0.6, 0.05), glass = material('#8fb6cf', 0.15, 0.4, '#5d87a3', 0.15), roof = material('#b9bfc6', 0.7, 0.2);
  // (the stretch beside Gate 03's own jet bridge is set back so the bridge runs alongside it)
  for (const [z0, z1, fx] of [[-150, -23, -2], [-23, -10, 1.7], [10, 150, -2]]) {
    const len = z1 - z0, zc = (z0 + z1) / 2, cxB = fx + 9;
    box('Concourse', [18, 8.4, len], [cxB, APRON_Y + 4.2, zc], facade);
    box('Concourse glazing', [0.1, 3.4, len - 1], [fx - 0.06, 1.9, zc], glass, { cast: false });
    box('Concourse roof', [20, 0.4, len + 0.5], [cxB, APRON_Y + 8.6, zc], roof);
    for (let z = z0 + 8; z < z1 - 4; z += 16) box('Rooftop plant', [4, 1.2, 3], [cxB + 2, APRON_Y + 9.4, z], material('#a7adb3', 0.7, 0.3));
    for (let z = z0 + 3; z < z1; z += 6) box('Concourse mullion', [0.14, 3.4, 0.12], [fx - 0.1, 1.9, z], M.mullion, { cast: false });
  }
  // Other gates: a jet bridge to a parked airliner at each
  const tails = ['#c8432e', '#2f9a55', '#e8b21c', '#8a4fd1', '#13294f', '#ef7a1f'];
  [-100, -140, -175, 48, 90, 132].forEach((z, i) => {
    box('Other jet bridge', [18, 2.8, 2.6], [-11, 1.4, z], material('#d9dcdf', 0.55, 0.1));
    for (const dz of [-0.9, 0.9]) cylinder('Other jet bridge leg', 0.15, 0.15, -APRON_Y, [-17, APRON_Y / 2, z + dz], M.darkSteel, 8);
    box('Gate number board', [0.1, 1.4, 2.2], [-2.2, 3.6, z], M.navyDeep);
    distantJet(-26, z - 1, 0, tails[i]);
  });
  // A few aircraft taxiing or parked out on the far apron
  distantJet(-80, -40, Math.PI / 2, '#c8432e', 0.9);
  distantJet(-95, 55, -Math.PI / 2, '#13294f', 0.9);
  // Mountain range on the horizon, all the way round
  const mtn = new THREE.MeshBasicMaterial({ color: '#9db3c4', fog: false }), mtnFar = new THREE.MeshBasicMaterial({ color: '#b5c7d5', fog: false }), snow = new THREE.MeshBasicMaterial({ color: '#eef3f7', fog: false });
  let rnd = 7; const rand = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2 + rand() * 0.08, far = i % 2 === 0, r = far ? 188 : 176;
    const h = (far ? 34 : 22) + rand() * 26, w = 26 + rand() * 22;
    const peak = new THREE.Mesh(new THREE.ConeGeometry(w, h, 5 + Math.floor(rand() * 3)), far ? mtnFar : mtn);
    peak.position.set(Math.cos(a) * r, APRON_Y + h / 2 - 2, Math.sin(a) * r); peak.rotation.y = rand() * Math.PI; peak.name = 'Mountain'; peak.raycast = () => {}; world.add(peak);
    if (far && h > 46) { const cap = new THREE.Mesh(new THREE.ConeGeometry(w * 0.26, h * 0.26, peak.geometry.parameters.radialSegments), snow); cap.position.set(peak.position.x, APRON_Y + h - 2 - h * 0.13 + 0.2, peak.position.z); cap.rotation.y = peak.rotation.y; cap.raycast = () => {}; world.add(cap); }
  }
}

function makeGate() {
  // Navy feature wall with backlit gate number
  box('Gate feature wall left', [2.0, H - 0.7, 0.1], [-2.3, (H - 0.7) / 2, -9.82], M.navy);
  box('Gate feature wall right', [2.0, H - 0.7, 0.1], [2.3, (H - 0.7) / 2, -9.82], M.navy);
  box('Gate feature wall top', [2.6, H - 0.7 - 2.6, 0.1], [0, 2.6 + (H - 0.7 - 2.6) / 2, -9.82], M.navy);
  box('Gate number box', [1.7, 0.95, 0.25], [-2.2, 3.55, -9.65], M.navyDeep);
  plane('Gate number', [-2.2, 3.55, -9.52], [1.55, 0.82], canvasTexture((g, w, h) => {
    g.fillStyle = '#0c1d3d'; g.fillRect(0, 0, w, h); g.fillStyle = '#f3b234'; g.font = '700 300px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('03', w / 2, h / 2 + 15);
  }, 512, 272));
  const gateSign = plane('Gate departures monitor', [1.6, 3.55, -9.68], [2.6, 0.9], screenTexture('EV-312 · HALIFAX', [{ text: 'Departs 20:40 · Now boarding', color: '#7fe3d8', size: 40 }, { text: 'Boarding pass with seat required', size: 30 }], { titleSize: 62 }));
  box('Gate monitor bezel', [2.7, 1.0, 0.08], [1.6, 3.55, -9.73], M.black);
  scene.userData.gateSign = gateSign;

  // Stainless double doors to the jet bridge
  const doorL = rbox('Jet bridge door left', [1.2, 2.55, 0.08], [-0.6, 1.3, -9.74], M.steel, 0.02);
  const doorR = rbox('Jet bridge door right', [1.2, 2.55, 0.08], [0.6, 1.3, -9.74], M.steel, 0.02);
  for (const d of [doorL, doorR]) {
    box('Door window', [0.5, 0.7, 0.01], [0, 0.55, 0.045], M.screenBlack, { parent: d, cast: false });
    box('Door push bar', [0.8, 0.05, 0.05], [0, -0.1, 0.06], M.chrome, { parent: d });
  }
  scene.userData.doors = [doorL, doorR];
  box('Door frame', [2.6, 0.12, 0.14], [0, 2.62, -9.72], M.darkSteel);

}

// Jet bridge: straight out behind the gate doors, then a left turn out to the aircraft's door.
const BRIDGE = { z0: -10, zTurn: AC.doorZ, half: 1.3, xEnd: AC.x + 3.75 };
function makeJetBridge() {
  const { z0, zTurn, half, xEnd } = BRIDGE;
  const wallH = 2.6, zFar = zTurn - half, zNear = zTurn + half;
  const panel = material('#f4f5f6', 0.5, 0.02), seam = material('#9aa1a8', 0.6, 0.2), bridgeFloor = material('#4a525c', 0.92, 0);
  const steel = material('#b9bec3', 0.22, 0.85), slat = material('#f7f8f9', 0.5, 0), stripLight = material('#ffffff', 0.3, 0, '#ffffff', 1.4);
  const mat = material('#1d1f22', 0.95, 0), yellow = material('#f2c230', 0.5, 0), outerSkin = material('#d9dcdf', 0.55, 0.1);
  const hazard = canvasTexture((g, w, h) => { g.fillStyle = '#f2c230'; g.fillRect(0, 0, w, h); g.fillStyle = '#16181b'; for (let x = -h; x < w; x += 48) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 24, h); g.lineTo(x + 24 + h, 0); g.lineTo(x + h, 0); g.fill(); } }, 512, 32);
  hazard.wrapS = THREE.RepeatWrapping;

  // --- Section A: enclosed tunnel straight out behind the gate doors (white panels, slatted ceiling, steel frames)
  const lenA = z0 - zNear, zcA = (z0 + zNear) / 2;
  box('Jet bridge floor A', [2 * half, 0.2, lenA], [0, -0.1, zcA], bridgeFloor);
  box('Jet bridge wall A left', [0.12, wallH, lenA], [-half, wallH / 2, zcA], panel);
  box('Jet bridge wall A right', [0.12, wallH, z0 - zFar], [half, wallH / 2, (z0 + zFar) / 2], panel);
  box('Jet bridge roof A', [2 * half + 0.3, 0.2, z0 - zFar], [0, wallH + 0.1, (z0 + zFar) / 2], outerSkin, { cast: false });
  for (let z = z0 - 0.6; z > zNear; z -= 0.6) for (const s of [-1, 1]) box('Wall panel seam', [0.01, wallH - 0.1, 0.012], [s * (half - 0.065), wallH / 2, z], seam, { cast: false });
  for (let z = z0 - 0.3; z > zFar; z -= 0.42) box('Ceiling slat', [2 * half, 0.03, 0.36], [0, wallH - 0.03, z], slat, { cast: false });
  for (let z = z0 - 1.6; z > zNear + 0.5; z -= 2.6) box('Strip light', [1.3, 0.02, 0.22], [0, wallH - 0.05, z], stripLight, { cast: false });
  // Telescoping joints: a stainless portal where each tunnel section slides into the next, with a ribbed mat and yellow nosing
  for (const z of [z0 - 2.9, z0 - 6.0]) {
    for (const s of [-1, 1]) {
      box('Telescope frame post', [0.16, wallH, 0.3], [s * (half - 0.14), wallH / 2, z], steel);
      box('Telescope frame plate', [0.03, wallH - 0.2, 0.8], [s * (half - 0.075), wallH / 2, z + 0.45], steel, { cast: false });
    }
    box('Telescope frame header', [2 * half, 0.24, 0.3], [0, wallH - 0.12, z], steel);
    box('Ribbed threshold mat', [2 * half - 0.4, 0.025, 0.7], [0, 0.012, z + 0.15], mat, { cast: false });
    for (let k = 0; k < 7; k++) box('Mat rib', [2 * half - 0.42, 0.01, 0.03], [0, 0.03, z - 0.15 + k * 0.1], material('#2c2f33', 0.9, 0), { cast: false });
    box('Yellow nosing', [2 * half - 0.4, 0.03, 0.08], [0, 0.015, z + 0.54], yellow, { cast: false });
  }
  // Green EXIT sign hanging from the first frame, facing back toward the gate
  box('Exit sign box', [0.62, 0.22, 0.08], [0, wallH - 0.36, z0 - 2.9 + 0.12], M.black);
  plane('Exit sign', [0, wallH - 0.36, z0 - 2.9 + 0.165], [0.58, 0.18], canvasTexture((g, w, h) => {
    g.fillStyle = '#0f8a46'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffffff'; g.font = '700 150px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('EXIT', w * 0.58, h / 2 + 6);
    g.beginPath(); g.arc(w * 0.18, h * 0.3, 18, 0, Math.PI * 2); g.fill(); g.lineWidth = 16; g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(w * 0.17, h * 0.42); g.lineTo(w * 0.15, h * 0.68); g.lineTo(w * 0.1, h * 0.88); g.moveTo(w * 0.15, h * 0.68); g.lineTo(w * 0.22, h * 0.88); g.moveTo(w * 0.1, h * 0.5); g.lineTo(w * 0.24, h * 0.52); g.stroke();
  }, 640, 200));

  // --- Section B: glass-walled run out to the aircraft, with diagonal white truss bracing outside the glass.
  // The floor reaches the door; walls and roof stop just outside the fuselage skin, and stepped bellows seal the gap.
  const xSkin = AC.x + AC.r + 0.05;
  const skinOut = y => AC.r * Math.sqrt(Math.max(0, 1 - ((AC.cy - y) / (AC.r * AC.sy)) ** 2));
  const len = half - xEnd, cx = (half + xEnd) / 2, glassL = -half - xSkin;
  box('Jet bridge floor B', [len, 0.2, 2 * half], [cx, -0.1, zTurn], bridgeFloor);
  box('Jet bridge threshold', [0.5, 0.2, 2 * AC.doorHalf], [xEnd - 0.15, -0.088, zTurn], M.darkSteel);
  const truss = material('#f1f2f3', 0.45, 0.25);
  for (const [zw, s] of [[zFar, -1], [zNear, 1]]) {
    const x0 = zw === zFar ? half : -half, x1 = xSkin; // the far wall starts at the corner, the near wall at the tunnel side
    const L = x0 - x1, xc = (x0 + x1) / 2;
    box('Jet bridge glass', [L, wallH - 0.25, 0.03], [xc, wallH / 2 + 0.05, zw], M.glass, { cast: false });
    box('Truss bottom chord', [L, 0.22, 0.14], [xc, 0.11, zw + s * 0.05], truss);
    box('Truss top chord', [L, 0.2, 0.14], [xc, wallH - 0.05, zw + s * 0.05], truss);
    // Diagonal bracing in a zig-zag, the way the reference bridge is built
    const bays = Math.max(2, Math.round(L / 2.2)), bw = L / bays, dl = Math.hypot(bw, wallH - 0.2), ang = Math.atan2(wallH - 0.2, bw);
    for (let b = 0; b < bays; b++) {
      const bx = x1 + (b + 0.5) * bw;
      const d = box('Truss diagonal', [dl, 0.1, 0.1], [bx, wallH / 2, zw + s * 0.09], truss); d.rotation.z = b % 2 ? ang : -ang;
      box('Truss post', [0.1, wallH - 0.2, 0.1], [x1 + b * bw, wallH / 2, zw + s * 0.09], truss);
    }
    // Yellow and black hazard striping along the floor edge
    const h = plane('Hazard stripe', [xc, 0.012, zw - s * 0.14], [L, 0.14], hazard, [-Math.PI / 2, 0, 0]); h.material.map = hazard.clone(); h.material.map.repeat.set(L * 3, 1); h.material.map.needsUpdate = true;
  }
  box('Jet bridge roof B', [glassL + 0.15, 0.2, 2 * half + 0.3], [(xSkin - half - 0.15) / 2, wallH + 0.1, zTurn], outerSkin, { cast: false });
  for (let x = half - 0.3; x > xSkin + 0.2; x -= 0.42) box('Ceiling slat', [0.36, 0.03, 2 * half], [x, wallH - 0.03, zTurn], slat, { cast: false });
  for (const x of [-4.5, -10.5, -16]) {
    box('Ceiling light panel', [1.3, 0.03, 1.0], [x, wallH - 0.06, zTurn], material('#fff6e0', 0.3, 0, '#fff1cc', 1.1), { cast: false });
    box('Light panel frame', [1.4, 0.04, 1.1], [x, wallH - 0.045, zTurn], truss, { cast: false });
  }
  // Support legs down to the apron
  for (const x of [-9, -13, -17]) for (const dz of [-0.9, 0.9]) cylinder('Jet bridge leg', 0.12, 0.12, -APRON_Y, [x, APRON_Y / 2 - 0.1, zTurn + dz], M.darkSteel, 10);
  // Flexible bellows where the bridge meets the aircraft, stepped in to follow the curve of the skin
  for (const dz of [-half, half]) {
    box('Jet bridge bellows side', [0.6, wallH + 0.3, 0.15], [xSkin + 0.3, wallH / 2, zTurn + dz], M.black);
    for (let y = 0; y < wallH; y += 0.25) {
      const x0 = AC.x + skinOut(y + 0.25) + 0.04;
      if (xSkin - x0 > 0.02) box('Jet bridge bellows seal', [xSkin - x0, 0.25, 0.15], [(x0 + xSkin) / 2, y + 0.125, zTurn + dz], M.black, { cast: false });
    }
  }
  box('Jet bridge bellows top', [0.6, 0.2, 2 * half + 0.15], [xSkin + 0.3, wallH + 0.1, zTurn], M.black);
  for (let i = 0; i < 6; i++) {
    const x = xSkin + 0.05 + i * 0.1, grow = 0.06 + (i % 2) * 0.05;
    for (const dz of [-half - grow, half + grow]) box('Canopy fold', [0.07, wallH + 0.3 + 2 * grow, 0.08], [x, wallH / 2 + 0.05, zTurn + dz], M.rubber, { cast: false });
    box('Canopy fold', [0.07, 0.08, 2 * (half + grow) + 0.08], [x, wallH + 0.2 + grow, zTurn], M.rubber, { cast: false });
  }
  // Wayfinding: a crisp backlit lightbox on the end wall where the tunnel turns toward the aircraft
  box('Halifax lightbox', [2.1, 0.62, 0.12], [0, 1.95, zFar + 0.08], M.black);
  plane('Jet bridge sign', [0, 1.95, zFar + 0.145], [2.0, 0.54], canvasTexture((g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#12254a'); grd.addColorStop(1, '#0a1630'); g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f3b234'; g.fillRect(0, h - 22, w, 22);
    // arrow pointing left (toward the aircraft)
    g.beginPath(); g.moveTo(70, h / 2 - 8); g.lineTo(170, h / 2 - 98); g.lineTo(170, h / 2 - 44); g.lineTo(290, h / 2 - 44); g.lineTo(290, h / 2 + 28); g.lineTo(170, h / 2 + 28); g.lineTo(170, h / 2 + 82); g.closePath(); g.fill();
    g.fillStyle = '#ffffff'; g.textBaseline = 'alphabetic'; g.font = '700 150px "Segoe UI", Arial, sans-serif'; g.fillText('HALIFAX', 350, 180);
    g.fillStyle = '#9fc4e8'; g.font = '600 66px "Segoe UI", Arial, sans-serif'; g.fillText('EV-312  ·  Forward door  ·  Gate 03', 354, 268);
    g.fillStyle = '#f3b234'; g.font = '700 70px "Segoe UI", Arial, sans-serif'; g.textAlign = 'right'; g.fillText('EV AIR', w - 50, 92);
  }, 2048, 552));
  plane('Jet bridge carpet arrow', [-4, 0.01, zTurn], [1.2, 0.5], canvasTexture((g, w, h) => {
    g.fillStyle = '#4a525c'; g.fillRect(0, 0, w, h); g.fillStyle = '#f3b234';
    g.beginPath(); g.moveTo(40, h / 2 - 30); g.lineTo(w - 140, h / 2 - 30); g.lineTo(w - 140, 20); g.lineTo(w - 20, h / 2); g.lineTo(w - 140, h - 20); g.lineTo(w - 140, h / 2 + 30); g.lineTo(40, h / 2 + 30); g.fill();
  }, 512, 200), [-Math.PI / 2, 0, Math.PI]);
}

// ---------------------------------------------------------------------------
// Cabin interior (double-decker)
// Main deck: cockpit, entry with stairs, Business 1–7, Economy 10–14, and walk-in bathrooms where the seat map
// puts its lavatories (forward, between rows 7 and 10, aft). Upper deck: Sky Bar lounge, spa bathrooms, aft lounge.
// ---------------------------------------------------------------------------
const cabinMat = {
  shell: material('#eceee9', 0.7, 0), reveal: material('#dfe2dd', 0.6, 0), bezel: material('#f4f4f0', 0.4, 0),
  wall: material('#e8eae6', 0.7, 0), carpet: material('#2b3a5e', 0.95, 0), upperCarpet: material('#3b2f4f', 0.95, 0), bin: material('#f3f4f1', 0.5, 0),
  bizSeat: material('#1d2a44', 0.55, 0.05), bizShell: material('#e1d7c6', 0.5, 0.05), ecoSeat: material('#3a5d8f', 0.6, 0.05),
  pilotSeat: material('#4a3424', 0.6, 0.05), curtain: material('#2b3a5e', 0.8, 0),
  lavDoor: material('#b89a72', 0.45, 0.05), tile: material('#3f454d', 0.3, 0.05), marble: material('#a59c8e', 0.2, 0.05),
  mirror: material('#dfe6ea', 0.05, 1.0), porcelain: material('#fbfbf8', 0.15, 0), barWood: material('#5b3a26', 0.45, 0.05),
  brass: material('#c9a25a', 0.3, 0.9), leather: material('#7a4b2e', 0.55, 0.05), panel: material('#22262c', 0.5, 0.3),
  glassRail: new THREE.MeshPhysicalMaterial({ color: '#cfe8f2', roughness: 0.05, transparent: true, opacity: 0.25, depthWrite: false }),
  warmLight: material('#ffffff', 0.3, 0, '#fff1d6', 0.8), lavWall: material('#cbb99d', 0.5, 0.05), rope: material('#9b1f2a', 0.7, 0),
  pillow: material('#b8862b', 0.8, 0),
};
cabinMat.reveal.side = THREE.DoubleSide; cabinMat.bezel.side = THREE.DoubleSide;
M.brass = cabinMat.brass;
const MAIN = [-1, 2.5], UPPER = [2.6, 6.5]; // collider height ranges per deck
const MAIN_CEIL = AC.upperY - 0.3, UPPER_CEIL = AC.upperY + 2.38;
function skinX(y) { const R = AC.r - 0.1, t = (AC.cy - y) / (R * AC.sy); return R * Math.sqrt(Math.max(0, 1 - t * t)); }
function signTexture(text, opts = {}) {
  return canvasTexture((g, w, h) => {
    g.fillStyle = opts.bg || '#1d2a44'; g.fillRect(0, 0, w, h);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    // Shrink the type until the line fits with a margin, so no sign is ever cut off at the edges
    const fit = (str, weight, size) => { do g.font = `${weight} ${size}px "Segoe UI", Arial, sans-serif`; while (g.measureText(str).width > w * 0.88 && --size > 10); };
    g.fillStyle = opts.color || '#ffffff'; fit(text, 700, opts.size || 110);
    if (opts.sub) {
      g.fillText(text, w / 2, h * 0.36);
      g.fillStyle = opts.subColor || '#f3b234'; fit(opts.sub, 600, opts.subSize || 52); g.fillText(opts.sub, w / 2, h * 0.76);
    } else g.fillText(text, w / 2, h / 2 + 6);
  }, opts.w || 512, opts.h || 200);
}

// Signs never use a double-sided plane, because the back of one reads mirrored. A wall sign has one face;
// a hanging sign is a panel with a face on each side (optionally saying something different on the back).
function wallSign(name, pos, size, tex, rotY = 0) {
  const p = plane(name, pos, size, tex, [0, rotY, 0]); p.material.side = THREE.FrontSide;
  return p;
}
function hangingSign(name, pos, size, tex, rotY = 0, ceilingY = null, backTex = tex) {
  const g = new THREE.Group(); g.position.set(...pos); g.rotation.y = rotY; g.name = name; world.add(g);
  box(`${name} panel`, [size[0] + 0.04, size[1] + 0.04, 0.05], [0, 0, 0], cabinMat.panel, { parent: g, cast: false });
  for (const [z, ry, t] of [[0.027, 0, tex], [-0.027, Math.PI, backTex]]) plane(name, [0, 0, z], size, t, [0, ry, 0], g).material.side = THREE.FrontSide;
  if (ceilingY) {
    const len = ceilingY - pos[1] - size[1] / 2;
    for (const dx of [-size[0] * 0.38, size[0] * 0.38]) box('Sign hanger', [0.015, len, 0.015], [dx, size[1] / 2 + len / 2, 0], M.chrome, { parent: g, cast: false });
  }
  return g;
}
function cabinSeat(x, z, business, name, y0 = 0, matOverride, lamp = false) {
  const g = new THREE.Group(); g.position.set(x, y0, z); g.name = name; world.add(g);
  const d = business ? { w: 0.72, depth: 0.8, backH: 1.0, backZ: 0.36, head: 1.5 } : { w: 0.46, depth: 0.5, backH: 0.75, backZ: 0.22, head: 1.22 };
  const mat = matOverride || (business ? cabinMat.bizSeat : cabinMat.ecoSeat);
  rbox(`${name} base`, [d.w - 0.08, 0.3, d.depth - 0.1], [0, 0.18, 0], M.darkSteel, 0.03, g);
  rbox(`${name} cushion`, [d.w, business ? 0.18 : 0.12, d.depth - 0.04], [0, business ? 0.42 : 0.4, -0.02], mat, business ? 0.07 : 0.04, g);
  const back = rbox(`${name} back`, [d.w, d.backH, business ? 0.2 : 0.1], [0, 0.45 + d.backH / 2, d.backZ], mat, business ? 0.08 : 0.04, g);
  back.rotation.x = 0.12;
  rbox(`${name} headrest`, [d.w * 0.8, 0.18, 0.1], [0, d.head, d.backZ + 0.07], business ? cabinMat.bizShell : mat, 0.04, g);
  if (!business) {
    for (const s of [-1, 1]) box(`${name} armrest`, [0.05, 0.05, d.depth * 0.7], [s * (d.w / 2 + 0.02), 0.6, 0], M.darkSteel, { parent: g });
    return g;
  }
  // Business: a cream privacy shell with walnut trim, padded armrests, a cushion, and a reading lamp between pairs
  rbox(`${name} shell`, [d.w + 0.1, 1.42, 0.06], [0, 0.71, d.backZ + 0.16], cabinMat.bizShell, 0.03, g);
  box(`${name} shell trim`, [d.w + 0.12, 0.03, 0.08], [0, 1.43, d.backZ + 0.16], cabinMat.barWood, { parent: g });
  for (const s of [-1, 1]) {
    rbox(`${name} wing`, [0.04, 1.0, d.depth + 0.1], [s * (d.w / 2 + 0.03), 0.5, 0.02], cabinMat.bizShell, 0.015, g);
    box(`${name} wing trim`, [0.06, 0.025, d.depth + 0.1], [s * (d.w / 2 + 0.03), 1.01, 0.02], cabinMat.barWood, { parent: g });
    rbox(`${name} armrest`, [0.09, 0.07, d.depth * 0.7], [s * (d.w / 2 - 0.04), 0.66, 0], cabinMat.leather, 0.03, g);
  }
  rbox(`${name} cushion pillow`, [d.w * 0.55, 0.26, 0.09], [0, 0.82, d.backZ - 0.14], cabinMat.pillow, 0.04, g).rotation.x = 0.12;
  if (lamp) {
    cylinder(`${name} lamp stem`, 0.012, 0.012, 0.22, [d.w / 2 + 0.03, 1.12, -0.2], M.brass, 8, g);
    cylinder(`${name} lamp shade`, 0.04, 0.06, 0.07, [d.w / 2 + 0.03, 1.25, -0.2], cabinMat.warmLight, 14, g).castShadow = false;
  }
  return g;
}
// A low-poly but properly proportioned person, facing +z, feet at y = 0 (standing) or hips on a seat at y = 0.55 (seated).
// opts: { seated, skin, hair, hairStyle: 'short' | 'long' | 'bun' | 'bald', top, bottom, shoes, scarf, female, tall }
const humanMats = new Map();
const hmat = (c, r = 0.7) => { const k = c + r; if (!humanMats.has(k)) humanMats.set(k, material(c, r, 0)); return humanMats.get(k); };
const limbGeo = new Map();
function limb(name, a, b, r, mat, parent) {
  const len = a.distanceTo(b), key = `${r.toFixed(3)}_${len.toFixed(3)}`;
  if (!limbGeo.has(key)) limbGeo.set(key, new THREE.CapsuleGeometry(r, Math.max(0.001, len), 4, 10));
  const m = new THREE.Mesh(limbGeo.get(key), mat); m.name = name; m.castShadow = true;
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  parent.add(m); return m;
}
function humanFigure(opts = {}) {
  const g = new THREE.Group(), V = (x, y, z) => new THREE.Vector3(x, y, z);
  const skin = hmat(opts.skin || '#c99a76'), hair = hmat(opts.hair || '#2a1d14', 0.85), top = hmat(opts.top || '#3b6e8c'), bottom = hmat(opts.bottom || '#2b2f38'), shoe = hmat(opts.shoes || '#1b1b1d', 0.5);
  const f = opts.female, sc = opts.tall ? 1.05 : 1, seated = !!opts.seated;
  const hipY = seated ? 0.56 : 0.92 * sc, shW = f ? 0.17 : 0.2, hipW = f ? 0.11 : 0.1, lean = seated ? 0.06 : 0;
  const chestY = hipY + 0.5 * sc, neckY = chestY + 0.05, headY = neckY + 0.17;
  // Torso: a tapered body from hips to shoulders, plus a pelvis
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(shW * 0.95, hipW + 0.05, chestY - hipY, 12), top); torso.scale.z = 0.62;
  torso.position.set(0, (hipY + chestY) / 2, -lean); torso.rotation.x = seated ? -0.1 : 0; torso.castShadow = true; g.add(torso);
  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), top); shoulders.scale.set(shW + 0.03, 0.07, 0.12); shoulders.position.set(0, chestY - 0.02, -lean * 1.6); g.add(shoulders);
  const pelvis = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), bottom); pelvis.scale.set(hipW + 0.07, 0.09, 0.12); pelvis.position.set(0, hipY, 0); g.add(pelvis);
  if (opts.scarf) { const s = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.025, 6, 14), hmat(opts.scarf, 0.5)); s.rotation.x = Math.PI / 2; s.position.set(0, neckY - 0.01, -lean * 1.6 + 0.01); g.add(s); }
  if (opts.shirt) { const s = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.22), hmat(opts.shirt)); s.position.set(0, chestY - 0.13, -lean * 1.6 + 0.085); g.add(s); }
  // Neck and head
  limb('Neck', V(0, chestY - 0.02, -lean * 1.6), V(0, neckY + 0.04, -lean * 1.8), 0.045, skin, g);
  const head = new THREE.Group(); head.position.set(0, headY, -lean * 2); g.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 14), skin); skull.scale.set(0.92, 1.18, 1.0); skull.castShadow = true; head.add(skull);
  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), skin); jaw.position.set(0, -0.055, 0.02); jaw.scale.set(1, 0.9, 1); head.add(jaw);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), skin); ear.scale.set(0.5, 1, 0.8); ear.position.set(s * 0.093, 0, -0.005); head.add(ear);
    const eyeW = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), hmat('#f6f4ef', 0.3)); eyeW.scale.set(1.3, 0.8, 0.6); eyeW.position.set(s * 0.036, 0.018, 0.088); head.add(eyeW);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 8, 6), hmat('#2a2320', 0.3)); eye.position.set(s * 0.036, 0.018, 0.097); head.add(eye);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.007, 0.01), hair); brow.position.set(s * 0.037, 0.044, 0.094); brow.rotation.z = s * -0.12; head.add(brow);
  }
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.042, 6), skin); nose.rotation.x = Math.PI * 0.42; nose.position.set(0, -0.008, 0.103); head.add(nose);
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.006, 0.006), hmat(f ? '#a4483e' : '#7a4a3a', 0.5)); mouth.position.set(0, -0.05, 0.094); head.add(mouth);
  // Hair
  const style = opts.hairStyle || 'short';
  if (style !== 'bald') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.106, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), hair); cap.scale.set(0.95, 1.18, 1.04); cap.position.set(0, 0.006, -0.008); cap.rotation.x = -0.25; head.add(cap);
    if (style === 'long') { const back = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.24, 0.07), hair); back.position.set(0, -0.08, -0.07); head.add(back); }
    if (style === 'bun') { const bun = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), hair); bun.position.set(0, 0.07, -0.1); head.add(bun); }
  } else { const fringe = new THREE.Mesh(new THREE.SphereGeometry(0.104, 14, 8, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.2), hair); fringe.scale.set(0.95, 1.18, 1.04); head.add(fringe); }
  // Arms: shoulder, elbow, wrist
  for (const s of [-1, 1]) {
    const sh = V(s * (shW + 0.02), chestY - 0.04, -lean * 1.6);
    const el = seated ? V(s * (shW + 0.06), hipY + 0.2, 0.06) : V(s * (shW + 0.05), chestY - 0.3, -0.01);
    const wr = seated ? V(s * (hipW + 0.1), hipY + 0.12, 0.3) : V(s * (shW + 0.04), chestY - 0.55, 0.03);
    limb('Upper arm', sh, el, 0.042, top, g);
    limb('Forearm', el, wr, 0.035, opts.shortSleeves ? skin : top, g);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), skin); hand.scale.set(0.7, 1.1, 0.9); hand.position.copy(wr).add(V(0, seated ? 0 : -0.05, seated ? 0.05 : 0)); g.add(hand);
  }
  // Legs: hip, knee, ankle, then a shoe
  for (const s of [-1, 1]) {
    const hp = V(s * hipW, hipY, 0);
    const kn = seated ? V(s * (hipW + 0.01), hipY + 0.02, 0.44) : V(s * hipW, 0.5 * sc, 0.01);
    const an = seated ? V(s * (hipW + 0.01), 0.1, 0.5) : V(s * hipW, 0.1, 0);
    limb('Thigh', hp, kn, 0.065, bottom, g);
    limb('Shin', kn, an, 0.05, bottom, g);
    const sh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.24), shoe); sh.position.set(an.x, 0.04, an.z + 0.06); g.add(sh);
  }
  return g;
}
const PEOPLE = {
  skins: ['#f1c9a5', '#e0ac88', '#c68e64', '#9c6a45', '#6f4a31', '#4a3122'],
  hairs: ['#1b1410', '#3b2716', '#6b4423', '#a8864f', '#d9c08a', '#8a8a8a', '#b04a2a'],
  tops: ['#8c3b3b', '#3b6e8c', '#5f7d3a', '#c8a24a', '#5a3b8c', '#2f2f33', '#d6d1c4', '#3b8c7a', '#b5546e', '#e8e3da'],
  bottoms: ['#2b2f38', '#3a4a66', '#4b3a2e', '#1f1f22', '#6b6f75'],
  styles: ['short', 'long', 'short', 'bun', 'bald', 'long', 'short'],
};
function seatedPassenger(x, z, business, seed) {
  const r = (n, k) => (seed * k + 3) % n;
  const style = PEOPLE.styles[r(PEOPLE.styles.length, 5)];
  const p = humanFigure({
    seated: true, skin: PEOPLE.skins[r(PEOPLE.skins.length, 7)], hair: PEOPLE.hairs[r(PEOPLE.hairs.length, 3)], hairStyle: style,
    top: PEOPLE.tops[r(PEOPLE.tops.length, 11)], bottom: PEOPLE.bottoms[r(PEOPLE.bottoms.length, 13)], female: style === 'long' || style === 'bun',
    shortSleeves: seed % 3 === 0,
  });
  // Facing forward (-z), hips on the cushion
  p.rotation.y = Math.PI; p.position.set(x, business ? -0.02 : -0.08, z + (business ? 0.12 : 0.04)); p.name = 'Passenger';
  world.add(p);
  return p;
}

// Things that start locked and open later in the game. Each lock is a collider that can be switched off.
const LOCKS = {};
function lockable(id, minX, maxX, minZ, maxZ, level, onOpen) {
  const c = { minX, maxX, minZ, maxZ, yMin: level[0], yMax: level[1], on: true };
  colliders.push(c);
  LOCKS[id] = { collider: c, open() { c.on = false; onOpen?.(); } };
}
const lockedCard = (title, lines) => paperTexture(title, lines.map((text, i) => ({ text, size: i ? 38 : 44, bold: !i })),
  { bg: '#f4f6f8', border: '#1d2a44', accent: '#1d2a44', font: '"Segoe UI", Arial, sans-serif' });
const lavLockedCard = lockedCard('Lavatory', ['Locked.', 'The lavatories stay closed until', 'the seatbelt sign goes off.']);

// Wall across the cabin (along x) at z, clipped so it never pokes through the fuselage; collider keeps the full width.
function crossWall(z, x0, x1, y0, h, mat, level, name = 'Cabin partition') {
  const lim = Math.min(skinX(y0), skinX(y0 + h)) - 0.03;
  const a = Math.max(x0, AC.x - lim), b = Math.min(x1, AC.x + lim);
  if (b > a) box(name, [b - a, h, 0.08], [(a + b) / 2, y0 + h / 2, z], mat);
  block(x0, x1, z - 0.04, z + 0.04, ...level);
}
// Bulkhead filling the fuselage cross-section above height y0 (e.g. the upper deck's front wall).
function bulkheadAbove(z, y0, mat, name = 'Upper bulkhead') {
  const r = AC.r - 0.12, s = new THREE.Shape();
  const a0 = Math.asin(Math.max(-1, Math.min(1, (y0 - AC.cy) / (r * AC.sy))));
  for (let i = 0; i <= 40; i++) { const a = a0 + (Math.PI - 2 * a0) * i / 40; const p = [r * Math.cos(a), AC.cy + r * AC.sy * Math.sin(a)]; i ? s.lineTo(...p) : s.moveTo(...p); }
  s.closePath();
  const m = mesh(new THREE.ShapeGeometry(s, 1), mat, [AC.x, 0, z], name); m.material = mat; m.castShadow = false;
  m.material.side = THREE.DoubleSide;
  return m;
}
// A wall running along the cabin (along z) at x, with a doorway between dz0 and dz1.
function sideWallWithDoor(x, z0, z1, dz0, dz1, y0, h, mat, level, name = 'Bathroom wall') {
  for (const [a, b] of [[z0, dz0], [dz1, z1]]) if (b - a > 0.01) {
    box(name, [0.08, h, b - a], [x, y0 + h / 2, (a + b) / 2], mat);
    block(x - 0.04, x + 0.04, a, b, ...level);
  }
  box(`${name} header`, [0.08, h - 2.05, dz1 - dz0], [x, y0 + 2.05 + (h - 2.05) / 2, (dz0 + dz1) / 2], mat);
}
// Walk-in bathroom against the fuselage side (side -1 port, +1 starboard), door facing the aisle.
// opts.lock: id of a lock that keeps the door shut until it is opened.
function bathroom(side, z0, z1, y0, opts = {}) {
  const cx = AC.x, level = y0 > 1 ? UPPER : MAIN, h = opts.height || (y0 > 1 ? 2.3 : MAIN_CEIL - 0.02);
  const inner = cx + side * CABIN.aisle, outer = cx + side * (Math.min(skinX(y0), skinX(y0 + h)) - 0.06);
  const lo = Math.min(inner, outer), hi = Math.max(inner, outer), mid = (z0 + z1) / 2;
  sideWallWithDoor(inner, z0, z1, mid - 0.4, mid + 0.4, y0, h, cabinMat.lavWall, level);
  crossWall(z0, lo, hi, y0, h, cabinMat.lavWall, level);
  crossWall(z1, lo, hi, y0, h, cabinMat.lavWall, level);
  // Door hinged at the aft side of the doorway; shut when locked, swung into the room when open
  const hinge = new THREE.Group(); hinge.position.set(inner, y0, mid + 0.4); world.add(hinge);
  const door = box('Bathroom door', [0.04, 2.0, 0.8], [0, 1.0, -0.4], cabinMat.lavDoor, { parent: hinge });
  box('Door handle', [0.04, 0.03, 0.14], [-side * 0.04, 1.0, -0.68], M.chrome, { parent: hinge, cast: false });
  const swing = () => { hinge.rotation.y = -side * Math.PI / 2; };
  if (opts.lock) {
    lockable(opts.lock, inner - 0.04, inner + 0.04, mid - 0.4, mid + 0.4, level, swing);
    clue(door, lavLockedCard, 'Try the lavatory door');
    wallSign('Lock indicator', [inner - side * 0.03, y0 + 1.2, mid - 0.25], [0.16, 0.06], signTexture('LOCKED', { size: 120, bg: '#7a1414', w: 400, h: 150 }), side < 0 ? Math.PI / 2 : -Math.PI / 2);
  } else swing();
  box('Bathroom floor', [hi - lo - 0.05, 0.01, z1 - z0 - 0.06], [(lo + hi) / 2, y0 + 0.006, mid], cabinMat.tile, { cast: false });
  box('Bathroom ceiling light', [0.5, 0.02, 0.5], [(inner + outer) / 2, y0 + h - 0.02, mid], cabinMat.warmLight, { cast: false });
  wallSign('Bathroom sign', [inner - side * 0.045, y0 + 2.05 + (h - 2.05) / 2, mid], [0.62, 0.17], signTexture(opts.label || 'LAVATORY', { size: 70, color: '#f3b234' }), side < 0 ? Math.PI / 2 : -Math.PI / 2);
  // toilet near the front wall
  const tx = outer - side * 0.42, tz = z0 + 0.42;
  rbox('Toilet base', [0.4, 0.42, 0.5], [tx, y0 + 0.21, tz], cabinMat.porcelain, 0.12);
  rbox('Toilet seat', [0.42, 0.04, 0.48], [tx, y0 + 0.44, tz], cabinMat.porcelain, 0.02);
  rbox('Toilet tank', [0.42, 0.4, 0.16], [tx + side * 0.18, y0 + 0.65, tz], cabinMat.porcelain, 0.04).rotation.y = Math.PI / 2;
  block(tx - 0.25, tx + 0.25, tz - 0.3, tz + 0.3, ...level);
  // vanity, basin, mirror near the back wall
  const vx = outer - side * 0.32, vz = z1 - 0.45;
  rbox('Vanity', [0.55, 0.85, 0.7], [vx, y0 + 0.43, vz], cabinMat.marble, 0.03);
  cylinder('Basin', 0.17, 0.13, 0.08, [vx - side * 0.04, y0 + 0.86, vz], cabinMat.porcelain, 24);
  cylinder('Tap', 0.015, 0.015, 0.16, [vx + side * 0.15, y0 + 0.95, vz], M.chrome, 10);
  plane('Mirror', [outer - side * 0.03, y0 + 1.5, vz], [0.62, 0.7], null, [0, side < 0 ? Math.PI / 2 : -Math.PI / 2, 0]).material = cabinMat.mirror;
  block(vx - 0.3, vx + 0.3, vz - 0.37, vz + 0.37, ...level);
  if (opts.shower) {
    const sz = mid, sx = outer - side * 0.45;
    box('Shower tray', [0.8, 0.05, 0.8], [sx, y0 + 0.03, sz], cabinMat.marble);
    for (const dz of [-0.4, 0.4]) box('Shower glass', [0.8, 2.0, 0.02], [sx, y0 + 1.0, sz + dz], cabinMat.glassRail, { cast: false });
    cylinder('Shower head', 0.1, 0.1, 0.03, [sx, y0 + 2.05, sz], M.chrome, 20);
  }
}

function makeCockpit() {
  const cx = AC.x, F = CABIN.front, W = CABIN.cockpitWall, h = MAIN_CEIL;
  crossWall(W, cx - 4.1, cx - 0.5, 0, h, cabinMat.wall, MAIN, 'Cockpit wall');
  crossWall(W, cx + 0.5, cx + 4.1, 0, h, cabinMat.wall, MAIN, 'Cockpit wall');
  box('Cockpit door header', [1.0, h - 2.05, 0.08], [cx, 2.05 + (h - 2.05) / 2, W], cabinMat.wall);
  // Locked flight deck door with a keypad
  const cdoor = rbox('Cockpit door', [0.98, 2.05, 0.07], [cx, 1.03, W], cabinMat.lavDoor, 0.02);
  rbox('Cockpit keypad', [0.12, 0.18, 0.03], [cx + 0.62, 1.25, W + 0.05], cabinMat.panel, 0.01);
  box('Cockpit keypad light', [0.02, 0.02, 0.01], [cx + 0.62, 1.33, W + 0.07], material('#d12a2a', 0.3, 0, '#ff3030', 2), { cast: false });
  box('Cockpit door handle', [0.14, 0.03, 0.04], [cx + 0.32, 1.0, W + 0.05], M.chrome, { cast: false });
  lockable('flightDeck', cx - 0.5, cx + 0.5, W - 0.04, W + 0.04, MAIN, () => { cdoor.rotation.y = -Math.PI / 2; cdoor.position.set(cx - 0.5, 1.03, W - 0.5); });
  clue(cdoor, lockedCard('Flight deck', ['Crew only.', 'The door is locked from the inside,', 'and the keypad light is red.']), 'Try the flight deck door');
  wallSign('Cockpit sign', [cx, 2.05 + (h - 2.05) / 2, W + 0.045], [0.8, 0.2], signTexture('FLIGHT DECK', { size: 76 }));
  // Windshield on the front bulkhead
  for (const [x, rotY] of [[-1.25, 0.35], [-0.42, 0], [0.42, 0], [1.25, -0.35]]) {
    const w = box('Windshield', [0.78, 0.5, 0.03], [cx + x, 1.8, F + 0.08], material('#9fd3f2', 0.1, 0, '#bfe6fb', 1.1), { cast: false });
    w.rotation.set(-0.25, rotY, 0);
  }
  box('Windshield frame', [3.4, 0.08, 0.1], [cx, 2.08, F + 0.1], cabinMat.panel);
  // Instrument panel with readable displays
  const panel = rbox('Instrument panel', [3.0, 0.55, 0.45], [cx, 1.05, F + 0.55], cabinMat.panel, 0.04); panel.rotation.x = -0.35;
  box('Glareshield', [3.0, 0.1, 0.35], [cx, 1.38, F + 0.45], cabinMat.panel);
  const display = (title, value, sub, color) => canvasTexture((g, w, h) => {
    g.fillStyle = '#05080c'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#2b3b4c'; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#7fe3d8'; g.font = '600 46px Consolas, monospace'; g.fillText(title, 30, 70);
    g.fillStyle = color; g.font = '700 120px Consolas, monospace'; g.fillText(value, 30, 205);
    g.fillStyle = '#9fb1c2'; g.font = '36px Consolas, monospace'; g.fillText(sub, 30, 265);
  }, 512, 300);
  const displays = [['SPD', '250', 'KNOTS', '#f3f6f8'], ['ALT', '36000', 'FEET', '#f3b234'], ['HDG', '047', 'DEGREES', '#f3f6f8'], ['FUEL', '82%', 'TOTAL', '#7fe3d8']];
  displays.forEach(([t, v, s, c], i) => {
    const p = wallSign(`Display ${t}`, [cx - 1.08 + i * 0.72, 1.07, F + 0.79], [0.6, 0.35], display(t, v, s, c)); p.rotation.x = -0.35;
    clue(p, display(t, v, s, c), `Read the ${t} display`);
  });
  block(cx - 1.6, cx + 1.6, F, F + 0.85, ...MAIN);
  // Centre pedestal with thrust levers, overhead panel, pilot seats
  rbox('Centre pedestal', [0.45, 0.75, 0.95], [cx, 0.38, F + 1.25], cabinMat.panel, 0.04);
  for (const dx of [-0.12, -0.04, 0.04, 0.12]) box('Thrust lever', [0.04, 0.18, 0.04], [cx + dx, 0.85, F + 1.0], M.chrome);
  block(cx - 0.25, cx + 0.25, F + 0.75, F + 1.75, ...MAIN);
  const ovh = box('Overhead panel', [1.6, 0.06, 0.9], [cx, 2.3, F + 1.0], cabinMat.panel); ovh.rotation.x = 0.3;
  for (let i = 0; i < 18; i++) box('Overhead switch', [0.05, 0.02, 0.05], [cx - 0.6 + (i % 9) * 0.15, 2.25, F + 0.8 + Math.floor(i / 9) * 0.3], i % 4 === 0 ? M.amber : M.chrome, { cast: false });
  for (const dx of [-0.65, 0.65]) {
    cabinSeat(cx + dx, F + 1.75, true, 'Pilot seat', 0, cabinMat.pilotSeat);
    box('Sidestick', [0.04, 0.22, 0.04], [cx + dx * 1.7, 0.78, F + 1.4], cabinMat.panel);
    block(cx + dx - 0.4, cx + dx + 0.4, F + 1.3, F + 2.2, ...MAIN);
  }
}

function makeStairs() {
  const cx = AC.x, S = CABIN.stair, U = AC.upperY, n = 15;
  const dz = (S.z1 - S.z0) / n, width = S.x1 - S.x0, xc = cx + (S.x0 + S.x1) / 2;
  for (let i = 0; i < n; i++) {
    const top = (i + 1) * (U / n);
    box('Stair step', [width, top, dz], [xc, top / 2, S.z0 + (i + 0.5) * dz], i % 2 ? cabinMat.carpet : material('#33456d', 0.95, 0));
    box('Stair nosing', [width, 0.02, 0.03], [xc, top + 0.01, S.z0 + i * dz + 0.015], M.brass, { cast: false });
  }
  // glass balustrade with brass handrail on the open side, rising with the stairs
  const len = Math.hypot(S.z1 - S.z0, U), angle = Math.atan2(U, S.z1 - S.z0);
  const rail = box('Stair balustrade', [0.03, 0.9, len], [cx + S.x1, U / 2 + 0.45, (S.z0 + S.z1) / 2], cabinMat.glassRail, { cast: false });
  rail.rotation.x = -angle;
  const hand = cylinder('Stair handrail', 0.025, 0.025, len, [cx + S.x1, U / 2 + 0.92, (S.z0 + S.z1) / 2], M.brass, 10);
  hand.rotation.x = Math.PI / 2 - angle;
  // Closed for now: a rope across the foot of the stairs, and a sign on the side of the staircase facing the aisle
  const ropeZ = S.z0 - 0.15;
  for (const x of [S.x0 + 0.12, S.x1 - 0.12]) {
    cylinder('Stanchion', 0.03, 0.03, 0.95, [cx + x, 0.48, ropeZ], M.brass, 12);
    cylinder('Stanchion base', 0.16, 0.18, 0.04, [cx + x, 0.02, ropeZ], M.brass, 20);
  }
  const rope = cylinder('Velvet rope', 0.025, 0.025, width - 0.24, [xc, 0.88, ropeZ], cabinMat.rope, 10); rope.rotation.z = Math.PI / 2;
  const closedCard = lockedCard('Upper deck', ['Closed for boarding.', 'The Sky Bar and the upper lounge', 'open after take-off.']);
  clue(rope, closedCard, 'Read the rope sign');
  // A sign on a stand in front of the rope, at eye height, with room in front of it to stand and read it
  const stand = new THREE.Group(); stand.position.set(xc, 0, ropeZ - 0.4); stand.rotation.y = Math.PI; world.add(stand);
  cylinder('Sign stand pole', 0.025, 0.025, 1.2, [0, 0.6, 0], M.brass, 10, stand);
  cylinder('Sign stand base', 0.2, 0.22, 0.03, [0, 0.015, 0], M.brass, 20, stand);
  box('Sign stand board', [0.74, 0.5, 0.03], [0, 1.35, -0.02], cabinMat.panel, { parent: stand });
  const ropeSign = wallSign('Rope sign', [0, 1.35, 0.0], [0.7, 0.46], signTexture('UPPER DECK', { sub: 'Opens after take-off', size: 90, subSize: 50, w: 512, h: 336 }));
  world.remove(ropeSign); stand.add(ropeSign);
  clue(ropeSign, closedCard, 'Read the sign');
  lockable('upperDeck', cx + S.x0, cx + S.x1, ropeZ - 0.55, S.z0 + 0.5, MAIN, () => { rope.visible = false; stand.visible = false; });
  wallSign('Upper deck sign', [cx + S.x1 + 0.005, 1.7, S.z1 - 1.0], [1.0, 0.4], signTexture('UPPER DECK · SKY BAR', { sub: 'Opens after take-off', size: 62, subSize: 46, w: 640, h: 256 }), Math.PI / 2);
}

function makeUpperDeck() {
  const cx = AC.x, U = AC.upperY, B = CABIN.back, S = CABIN.stair, front = CABIN.upperFront, half = 4.05;
  // Floor slab (also the main deck ceiling), with the stairwell left open
  const slab = (x0, x1, z0, z1) => {
    box('Deck slab', [x1 - x0, 0.3, z1 - z0], [(x0 + x1) / 2, U - 0.15, (z0 + z1) / 2], cabinMat.bin, { cast: false });
    box('Upper carpet', [x1 - x0, 0.01, z1 - z0], [(x0 + x1) / 2, U + 0.005, (z0 + z1) / 2], cabinMat.upperCarpet, { cast: false });
  };
  slab(cx - half, cx + half, CABIN.front, S.z0);
  slab(cx + S.x1, cx + half, S.z0, S.z1);
  slab(cx - half, cx + S.x0, S.z0, S.z1);
  slab(cx - half, cx + half, S.z1, B);
  box('Main deck light', [0.3, 0.02, B - CABIN.cockpitWall - 1], [cx, U - 0.31, (B + CABIN.cockpitWall) / 2], material('#ffffff', 0.3, 0, '#fff6e6', 0.9), { cast: false });
  crossWall(front, cx - half, cx + half, U, 2.5, cabinMat.wall, UPPER, 'Upper deck front wall');
  bulkheadAbove(front, U, material('#e8eae6', 0.7, 0), 'Upper deck front bulkhead');
  // Stairwell railing and its collider
  box('Stairwell glass', [0.03, 1.0, S.z1 - 0.4 - front], [cx + S.x1, U + 0.5, (front + S.z1 - 0.4) / 2], cabinMat.glassRail, { cast: false });
  cylinder('Stairwell handrail', 0.025, 0.025, S.z1 - 0.4 - front, [cx + S.x1, U + 1.02, (front + S.z1 - 0.4) / 2], M.brass, 10).rotation.x = Math.PI / 2;
  block(cx - half, cx + S.x1 + 0.02, front, S.z1 - 0.7, ...UPPER);
  // Ceiling and lights
  box('Upper ceiling', [2 * skinX(UPPER_CEIL) - 0.05, 0.06, B - front], [cx, UPPER_CEIL, (B + front) / 2], cabinMat.bin, { cast: false });
  box('Upper ceiling light', [0.16, 0.02, B - front - 0.6], [cx, UPPER_CEIL - 0.03, (B + front) / 2], cabinMat.warmLight, { cast: false });

  // Sky Bar: island bar on the starboard side, back bar with bottles, stools
  const barZ0 = -19.2, barZ1 = -13.2, barX = cx + 2.0, barMid = (barZ0 + barZ1) / 2;
  rbox('Bar counter', [0.7, 1.05, barZ1 - barZ0], [barX, U + 0.525, barMid], cabinMat.barWood, 0.05);
  rbox('Bar top', [0.85, 0.05, barZ1 - barZ0 + 0.15], [barX, U + 1.075, barMid], cabinMat.marble, 0.02);
  box('Bar foot rail', [0.03, 0.03, barZ1 - barZ0], [barX - 0.42, U + 0.25, barMid], M.brass);
  block(barX - 0.35, barX + 0.35, barZ0, barZ1, ...UPPER);
  const backX = cx + skinX(U + 2.0) - 0.25;
  box('Back bar glow', [0.04, 1.2, barZ1 - barZ0], [backX + 0.12, U + 1.5, barMid], material('#ffd9a0', 0.3, 0, '#ffb85c', 0.9), { cast: false });
  let bottleIndex = 0;
  for (const y of [1.05, 1.45, 1.85]) {
    box('Back bar shelf', [0.28, 0.03, barZ1 - barZ0], [backX, U + y, barMid], M.brass);
    for (let z = barZ0 + 0.2; z < barZ1 - 0.1; z += 0.22) {
      const c = ['#3f7a45', '#7a2f22', '#c9a25a', '#2f5a8c', '#b8862b', '#5a2f6e'][bottleIndex++ % 6];
      cylinder('Bottle', 0.04, 0.045, 0.28, [backX, U + y + 0.155, z], new THREE.MeshStandardMaterial({ color: c, roughness: 0.15, transparent: true, opacity: 0.85 }), 10);
    }
  }
  block(backX - 0.2, cx + half, barZ0, barZ1, ...UPPER);
  for (let z = barZ0 + 0.5; z < barZ1; z += 1.05) {
    cylinder('Bar stool seat', 0.2, 0.2, 0.07, [barX - 0.75, U + 0.78, z], cabinMat.leather, 24);
    cylinder('Bar stool post', 0.025, 0.025, 0.75, [barX - 0.75, U + 0.39, z], M.brass, 10);
  }
  for (let z = barZ0 + 0.4; z < barZ1; z += 1.3) {
    const l = cylinder('Bar pendant', 0.1, 0.16, 0.18, [barX, U + 2.0, z], M.brass, 16);
    box('Pendant cord', [0.01, UPPER_CEIL - U - 2.09, 0.01], [barX, (U + 2.09 + UPPER_CEIL) / 2, z], M.black, { cast: false });
    l.castShadow = false;
  }
  hangingSign('Sky Bar sign', [barX - 0.1, U + 2.05, barZ0 - 0.35], [1.2, 0.3], signTexture('SKY BAR', { size: 110, color: '#f3d58e', bg: '#2a1d14' }), Math.PI, UPPER_CEIL);
  const menuTex = paperTexture('SKY BAR · Cocktails', [
    { text: 'Gate 03 Sour', size: 42, bold: true }, { text: '2 gin  ·  1 lemon  ·  4 dashes bitters', size: 34 },
    { text: 'Jet Stream', size: 42, bold: true }, { text: '3 rum  ·  1 lime  ·  2 ginger', size: 34 },
    { text: 'Red Eye', size: 42, bold: true }, { text: '1 vodka  ·  5 tomato  ·  2 dashes hot sauce', size: 34 },
  ], { bg: '#2a1d14', border: '#c9a25a', accent: '#f3d58e', text: '#f4efe3', font: 'Georgia, serif' });
  rbox('Menu stand', [0.04, 0.24, 0.18], [barX - 0.2, U + 1.2, barMid], cabinMat.barWood, 0.01);
  clue(wallSign('Cocktail menu', [barX - 0.225, U + 1.2, barMid], [0.16, 0.22], menuTex, -Math.PI / 2), menuTex, 'Read the cocktail menu');

  // Lounge on the port side: banquette and low tables
  const loungeX = cx - skinX(U + 0.6) + 0.45;
  rbox('Banquette seat', [0.6, 0.42, 6.0], [loungeX, U + 0.21, barMid], cabinMat.leather, 0.08);
  rbox('Banquette back', [0.18, 0.7, 6.0], [loungeX - 0.25, U + 0.75, barMid], cabinMat.leather, 0.06);
  block(loungeX - 0.4, loungeX + 0.3, barMid - 3, barMid + 3, ...UPPER);
  for (const z of [barMid - 2, barMid, barMid + 2]) {
    cylinder('Lounge table', 0.3, 0.3, 0.04, [loungeX + 0.75, U + 0.55, z], cabinMat.marble, 24);
    cylinder('Lounge table stem', 0.04, 0.04, 0.52, [loungeX + 0.75, U + 0.27, z], M.brass, 10);
    block(loungeX + 0.45, loungeX + 1.05, z - 0.3, z + 0.3, ...UPPER);
  }

  // Spa bathrooms behind the bar (port has a shower) and an aft lounge with club chairs
  bathroom(-1, -10.0, -7.2, U, { shower: true, label: 'SPA · SHOWER' });
  bathroom(1, -10.0, -7.2, U);
  for (const z of [-4.5, -2.0, 0.5, 3.0]) for (const s of [-1, 1]) {
    const chair = cabinSeat(cx + s * 2.4, z, true, 'Club chair', U, cabinMat.leather);
    if (z === -2.0 || z === 3.0) chair.rotation.y = Math.PI;
    block(cx + s * 2.4 - 0.45, cx + s * 2.4 + 0.45, z - 0.5, z + 0.5, ...UPPER);
  }
  hangingSign('Lounge sign', [cx, U + 2.05, -6.4], [1.4, 0.26], signTexture('UPPER DECK LOUNGE', { size: 72 }), 0, UPPER_CEIL);
  crossWall(B, cx - half, cx + half, U, 2.5, cabinMat.wall, UPPER, 'Upper deck aft wall');
}

// Window shades: E raises or lowers the shade on the window you are looking at.
const shades = [];
const SHADE_H = WIN.h + 0.04;
const shadeGeo = new THREE.PlaneGeometry(WIN.w + 0.04, SHADE_H).translate(0, -SHADE_H / 2, 0);
const shadeMat = material('#e6e1d6', 0.7, 0); shadeMat.side = THREE.DoubleSide;
const paneInMat = new THREE.MeshStandardMaterial({ color: '#d8ecf6', roughness: 0.05, transparent: true, opacity: 0.1, depthWrite: false });
function cabinWindow(side, z, open, tabHex) {
  const f = hullFrame(AC.r - 0.1, side, WIN.mainY, z, true, 0);
  const g = new THREE.Group(); g.position.copy(f.position); g.quaternion.copy(f.quaternion); g.name = 'Cabin window'; world.add(g);
  const pane = new THREE.Mesh(windowPaneGeo, paneInMat); pane.position.z = -0.04; pane.name = 'Window pane'; g.add(pane);
  const shade = new THREE.Mesh(shadeGeo, shadeMat); shade.position.set(0, SHADE_H / 2, 0.004); shade.name = 'Window shade'; g.add(shade);
  const tab = box('Shade pull tab', [0.1, 0.035, 0.02], [0, 0, 0.016], material(tabHex || '#c9c4b8', 0.5, 0), { parent: g, cast: false });
  const s = { group: g, shade, tab, open, t: open ? 1 : 0, side, z };
  g.userData.kind = 'window'; g.userData.shade = s;
  updateShade(s); shades.push(s);
  return s;
}
function updateShade(s) {
  const k = 1 - 0.88 * s.t;
  s.shade.scale.y = k; s.tab.position.y = SHADE_H / 2 - SHADE_H * k + 0.02;
  s.group.userData.label = s.open ? 'Lower the shade' : 'Raise the shade';
}
function toggleShade(s) { s.open = !s.open; updateShade(s); }
function animateShades(dt) {
  for (const s of shades) {
    const goal = s.open ? 1 : 0;
    if (Math.abs(s.t - goal) < 0.001) continue;
    s.t = Math.abs(s.t - goal) < 0.01 ? goal : THREE.MathUtils.damp(s.t, goal, 7, dt);
    updateShade(s);
  }
}

// Bin lock state
let binOpen = false;
const dialValues = DIALS.map(() => PICTURES.length - 1);
const dialTextures = DIALS.map(d => PICTURES.map(p => canvasTexture((g, w, h) => {
  g.fillStyle = '#2b3446'; g.beginPath(); g.roundRect(0, 0, w, h, 34); g.fill();
  g.fillStyle = '#f7f6f1'; g.beginPath(); g.roundRect(22, 22, w - 44, h - 44, 22); g.fill();
  drawPicture(g, p, w / 2, h / 2 + 18, 150);
  g.fillStyle = '#2b3446'; g.font = '700 40px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.fillText(d.label, w / 2, 66);
}, 256, 256)));
function binPlateTexture(open) {
  return canvasTexture((g, w, h) => {
    g.fillStyle = '#1d2a44'; g.fillRect(0, 0, w, h);
    g.strokeStyle = open ? '#7fe3d8' : '#f3b234'; g.lineWidth = 14;
    g.beginPath(); g.arc(open ? 140 : 110, 85, 40, Math.PI, open ? -0.4 : 0); g.stroke();
    g.fillStyle = open ? '#7fe3d8' : '#f3b234'; g.beginPath(); g.roundRect(55, 90, 110, 85, 12); g.fill();
    g.fillStyle = '#ffffff'; g.font = '700 74px "Segoe UI", Arial, sans-serif'; g.fillText(open ? 'OPEN' : 'LOCKED', 200, 160);
  }, 512, 220);
}
const BIN = { y0: 1.95, y1: 2.45 }; // overhead bin bottom and top
function makeBinLock(faceX, zc) {
  // Hinged door on the bin face; it swings up when the dials are right.
  const hinge = new THREE.Group(); hinge.position.set(faceX - 0.02, BIN.y1 - 0.01, zc); world.add(hinge);
  box('Bin door 5CD', [0.03, 0.47, 1.0], [0, -0.235, 0], cabinMat.bin, { parent: hinge });
  const plate = wallSign('Bin lock plate', [0, 0, 0], [0.3, 0.1], binPlateTexture(false), -Math.PI / 2);
  world.remove(plate); hinge.add(plate); plate.position.set(-0.02, -0.08, 0);
  const card = paperTexture('Overhead bin · Row 5 C D', [
    { text: 'Four dials, numbered 1 to 4.', size: 44, bold: true },
    { text: 'Crew: set them in ramp service order.', size: 38 },
    { text: 'Please stow all bags before departure.', size: 38 },
  ], { bg: '#f4f6f8', border: '#1d2a44', accent: '#1d2a44', font: '"Segoe UI", Arial, sans-serif' });
  clue(plate, card, 'Read the bin lock');
  const dials = DIALS.map((d, i) => {
    const m = plane(`Bin dial ${d.label}`, [-0.02, -0.29, -0.3 + i * 0.2], [0.17, 0.17], dialTextures[i][dialValues[i]], [0, -Math.PI / 2, 0], hinge);
    m.material.side = THREE.FrontSide;
    m.userData.kind = 'dial'; m.userData.index = i; m.userData.label = `Turn dial ${d.label}`;
    return m;
  });
  // The bag, hidden in the bin until it opens
  const bag = rbox('Your bag in the bin', [0.5, 0.32, 0.7], [faceX + 0.45, BIN.y0 + 0.2, zc], M.suitcaseNavy, 0.05);
  bag.visible = false;
  scene.userData.binLock = { hinge, plate, dials, bag };
}
function turnDial(obj) {
  if (binOpen) return;
  const i = obj.userData.index;
  dialValues[i] = (dialValues[i] + 1) % PICTURES.length;
  obj.material.map = dialTextures[i][dialValues[i]]; obj.material.needsUpdate = true;
  if (checkDials(dialValues)) openBin();
}
const binOpenedCard = paperTexture('Click.', [
  { text: 'The bin swings open.', size: 44, bold: true },
  { text: 'You lift your bag in and close it.', size: 40 },
  { text: 'Now take your seat, 5D.', size: 40 },
], { bg: '#13294f', border: '#7fe3d8', accent: '#7fe3d8', text: '#eef2ef', font: '"Segoe UI", Arial, sans-serif' });
const stowFirstCard = paperTexture('Not yet', [
  { text: 'Your bag is still at your feet.', size: 44, bold: true },
  { text: 'The bin above 5D is locked.', size: 40 },
  { text: 'Stow your bag before you sit down.', size: 40 },
], { bg: '#f4f6f8', border: '#1d2a44', accent: '#1d2a44', font: '"Segoe UI", Arial, sans-serif' });
function openBin() {
  binOpen = true;
  const { hinge, plate, dials, bag } = scene.userData.binLock;
  hinge.rotation.z = -1.25;
  plate.material.map = binPlateTexture(true); plate.material.needsUpdate = true;
  for (const d of dials) { d.userData.kind = null; }
  bag.visible = true;
  showInspect(binOpenedCard);
}

function makeCabin() {
  const cx = AC.x, front = CABIN.front, back = CABIN.back, door = AC.doorZ, dh = AC.doorHalf, A = CABIN.aisle;
  // Cabin wall: the inside of the hull, with the window openings, and the reveals joining it to the outer skin
  const wall = mesh(hullGeometry(AC.r - 0.1, front, back, true), cabinMat.shell, [0, 0, 0], 'Cabin wall'); wall.castShadow = false; wall.raycast = () => {};
  mesh(hullReveals(AC.r - 0.1, AC.r), cabinMat.reveal, [0, 0, 0], 'Window reveals').castShadow = false;
  for (const [z, ry] of [[front, 0], [back, Math.PI]]) {
    const disc = mesh(new THREE.CircleGeometry(AC.r - 0.1, 56), cabinMat.wall, [cx, AC.cy, z], 'Cabin bulkhead');
    disc.rotation.y = ry; disc.scale.y = AC.sy;
  }
  box('Cabin floor', [2 * skinX(0), 0.1, back - front], [cx, -0.05, (front + back) / 2], cabinMat.carpet);
  box('Aisle runner', [1.4, 0.012, back - CABIN.cockpitWall - 1], [cx, 0.006, (back + CABIN.cockpitWall) / 2], material('#3d4f78', 0.95, 0), { cast: false });

  makeCockpit();
  makeStairs();
  makeUpperDeck();

  // Window bezels on both decks; main deck windows also get shades (see cabinWindow)
  const bezels = [], upperPanes = [];
  for (const side of [-1, 1]) for (const z of WINDOW_Z) for (const y of [WIN.mainY, WIN.upperY]) {
    if (y > 2 && z < CABIN.upperFront) continue;
    bezels.push(hullFrame(AC.r - 0.1, side, y, z, true, 0.012));
    if (y > 2) upperPanes.push(hullFrame(AC.r - 0.1, side, y, z, true, -0.04));
  }
  mergedMesh('Window bezels', windowRingGeo, bezels, cabinMat.bezel).userData.nearestShade = true;
  mergedMesh('Upper window panes', windowPaneGeo, upperPanes, paneInMat);
  const keyWindow = (side, z) => WINDOWS.find(w => w.side === side && Math.abs(keyWindowZ(w.seat) - z) < 0.05);
  WINDOW_Z.forEach((z, i) => {
    for (const side of [-1, 1]) {
      const key = keyWindow(side, z);
      const tabHex = key?.tab ? TAB_COLOURS[key.tab] : null;
      // Shades start in a mix of up and down; the ones with a coloured tab start down so the tabs show.
      cabinWindow(side, z, key?.tab ? false : (i * 7 + (side > 0 ? 3 : 0)) % 5 < 3, tabHex);
    }
  });

  // Overhead bins: Business has one run per side; Economy's two aisles get side bins plus a centre bin
  const ECO_EDGE = 2.49;
  const bin = (x0, x1, z0, z1) => {
    rbox('Overhead bin', [x1 - x0, BIN.y1 - BIN.y0, z1 - z0], [(x0 + x1) / 2, (BIN.y0 + BIN.y1) / 2, (z0 + z1) / 2], cabinMat.bin, 0.08);
    for (const x of [x0, x1]) if (Math.abs(x - cx) < 3) box('Overhead bin lip', [0.04, 0.05, z1 - z0], [x + (x === x0 ? 0.02 : -0.02), BIN.y0 - 0.02, (z0 + z1) / 2], M.darkSteel, { cast: false });
  };
  const wallX = skinX(BIN.y1) - 0.12;
  for (const s of [-1, 1]) {
    bin(s < 0 ? cx - wallX : cx + A, s < 0 ? cx - A : cx + wallX, -17.0, -5.6);
    bin(s < 0 ? cx - wallX : cx + ECO_EDGE, s < 0 ? cx - ECO_EDGE : cx + wallX, -2.2, 2.4);
    box('Side ledge', [0.12, 0.05, 23], [cx + s * (skinX(0.62) - 0.08), 0.62, -6.0], cabinMat.wall, { cast: false });
  }
  bin(cx - 0.5, cx + 0.5, -2.2, 2.4);

  // Seats, passengers and row placards, straight from the seat map data
  let seed = 0;
  for (const cabin of CABINS) {
    const business = cabin.name === 'Business';
    const xs = business ? CABIN.business : CABIN.economy, half = business ? 0.36 : 0.23;
    // Seat blocks between the aisles: Business A B | C D, Economy A B | C D | E F
    const sections = []; let cur = '';
    for (const L of cabin.letters) { cur += L; if (cabin.aisleAfter.includes(L)) { sections.push(cur); cur = ''; } }
    sections.push(cur);
    for (const row of cabin.rows) {
      const z = CABIN.rowZ(row);
      for (const L of cabin.letters) {
        const seat = cabinSeat(cx + xs[L], z, business, `Seat ${row}${L}`, 0, null, business && (L === 'A' || L === 'C'));
        if (isTaken(cabin, row, L)) seatedPassenger(cx + xs[L], z, business, seed++ * 7 + row);
        // 5D is the player's seat; the empty 5C beside it sits between 5D and the aisle, so it also leads there.
        if (`${row}${L}` === ANSWER) scene.userData.mySeat = seat;
        if (`${row}${L}` === ANSWER || `${row}${L}` === '5C') { seat.userData.kind = 'seat'; seat.userData.label = 'Take your seat, 5D'; }
        // Business seats block one at a time, so you can step between the rows to a window
        if (business) block(cx + xs[L] - 0.41, cx + xs[L] + 0.41, z - 0.42, z + 0.44, ...MAIN);
      }
      sections.forEach((sec, si) => {
        const sx = sec.split('').map(L => xs[L]), lo = Math.min(...sx) - half, hi = Math.max(...sx) + half;
        const label = signTexture(`${row}  ${sec.split('').join(' ')}`, { size: 96 }), pz = z + (business ? 0.68 : 0);
        // placards on the aisle faces of the bins above this block
        if (si > 0) wallSign('Row placard', [cx + lo - 0.005, BIN.y1 - 0.12, pz], [0.34, 0.13], label, -Math.PI / 2);
        if (si < sections.length - 1) wallSign('Row placard', [cx + hi + 0.005, BIN.y1 - 0.12, pz], [0.34, 0.13], label, Math.PI / 2);
        if (!business) block(cx + lo - (si === 0 ? 1 : 0.02), cx + hi + (si === sections.length - 1 ? 1 : 0.02), z - 0.33, z + 0.33, ...MAIN);
      });
    }
  }

  // ROOM 02: the bin above 5D is locked with four colour-framed picture dials (see binLock.js).
  makeBinLock(cx + A, CABIN.rowZ(5));

  // Full-size bathrooms where the seat map puts the lavatories. All locked for now.
  bathroom(-1, -20.6, -17.8, 0, { lock: 'lavForward' });
  bathroom(-1, -5.4, -2.5, 0, { lock: 'lavMidPort' }); bathroom(1, -5.4, -2.5, 0, { lock: 'lavMidStarboard' });
  bathroom(-1, 2.6, 5.4, 0, { lock: 'lavAftPort' }); bathroom(1, 2.6, 5.4, 0, { lock: 'lavAftStarboard' });
  // Economy is behind a drawn curtain for now
  const curtainZ = -2.42;
  cylinder('Curtain rail', 0.02, 0.02, 2 * A, [cx, MAIN_CEIL - 0.08, curtainZ], M.chrome, 8).rotation.z = Math.PI / 2;
  const curtain = new THREE.Group(); world.add(curtain);
  for (let i = 0; i < 14; i++) {
    const w = 2 * A / 14;
    box('Cabin curtain', [w + 0.02, MAIN_CEIL - 0.12, 0.03], [cx - A + w * (i + 0.5), (MAIN_CEIL - 0.1) / 2, curtainZ + (i % 2 ? 0.025 : -0.025)], cabinMat.curtain, { parent: curtain });
  }
  const curtainCard = lockedCard('Economy', ['The curtain is drawn and pinned shut.', 'Economy is closed off while', 'Business boards.']);
  for (const c of curtain.children) clue(c, curtainCard, 'Look at the curtain');
  lockable('economy', cx - A, cx + A, curtainZ - 0.05, curtainZ + 0.05, MAIN, () => { curtain.visible = false; });
  hangingSign('Economy sign', [cx, 2.0, curtainZ - 0.12], [1.0, 0.24], signTexture('ECONOMY  10 – 14', { size: 70 }), Math.PI, null, signTexture('BUSINESS  1 – 7', { size: 70 }));
  hangingSign('Business sign', [cx, 2.35, -17.6], [1.1, 0.26], signTexture('BUSINESS  1 – 7', { size: 70 }), Math.PI, MAIN_CEIL, signTexture('EXIT  ·  FLIGHT DECK', { size: 62 }));
  crossWall(back, cx - 4.1, cx + 4.1, 0, MAIN_CEIL, cabinMat.wall, MAIN, 'Main deck aft wall');

  // Entry: door frame, crew closet, galley, flight attendant
  box('Door frame top', [0.12, 0.12, 2 * dh], [cx + skinX(2.3) - 0.06, 2.36, door], M.darkSteel);
  for (const dz of [-dh, dh]) box('Door frame side', [0.12, 2.36, 0.08], [cx + skinX(1.0) - 0.06, 1.18, door + dz], M.darkSteel);
  rbox('Crew closet', [1.3, MAIN_CEIL - 0.05, 0.9], [cx + 2.6, (MAIN_CEIL - 0.05) / 2, CABIN.cockpitWall + 0.5], cabinMat.wall, 0.04);
  block(cx + 1.9, cx + 4.1, CABIN.cockpitWall, CABIN.cockpitWall + 0.95, ...MAIN);
  rbox('Galley counter', [0.7, 1.0, 3.6], [cx + 3.0, 0.5, -24.3], cabinMat.wall, 0.03);
  box('Galley worktop', [0.74, 0.04, 3.64], [cx + 3.0, 1.02, -24.3], M.steel);
  rbox('Galley cabinets', [0.45, 0.6, 3.6], [cx + 3.35, 1.95, -24.3], cabinMat.bin, 0.03);
  for (let z = -25.8; z < -22.6; z += 0.6) box('Galley drawer', [0.02, 0.12, 0.5], [cx + 2.64, 0.75, z], M.chrome, { cast: false });
  // ROOM 02 clue: the crew's ramp service card, clipped to the galley cabinets. It lists shade-tab colours in order.
  const rampTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#f7f5ee'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1d2a44'; g.fillRect(0, 0, w, 70);
    g.fillStyle = '#ffffff'; g.font = '700 38px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.fillText('RAMP SERVICE ORDER', w / 2, 48);
    g.textAlign = 'left';
    RAMP_ORDER.forEach((c, i) => {
      const y = 100 + i * 70;
      g.fillStyle = '#1d2a44'; g.font = '700 40px "Segoe UI", Arial, sans-serif'; g.fillText(`${i + 1}`, 40, y + 42);
      g.fillStyle = TAB_COLOURS[c]; g.beginPath(); g.roundRect(90, y + 8, 120, 44, 8); g.fill();
      g.fillStyle = '#4a5560'; g.font = '30px "Segoe UI", Arial, sans-serif'; g.fillText('see window tab', 230, y + 41);
    });
  }, 512, 400);
  const rampCard = wallSign('Ramp service card', [cx + 3.12, 1.92, -23.0], [0.36, 0.28], rampTex, -Math.PI / 2);
  clue(rampCard, paperTexture('Ramp service order', [
    { text: 'Crew card, clipped in the galley:', size: 40, bold: true },
    ...RAMP_ORDER.map((c, i) => ({ text: `${i + 1}.  ${c[0].toUpperCase() + c.slice(1)} tab`, size: 40 })),
    { text: 'Service each in turn before doors close.', size: 34 },
  ], { bg: '#f7f5ee', border: '#1d2a44', accent: '#1d2a44', font: '"Segoe UI", Arial, sans-serif' }), 'Read the crew card');
  block(cx + 2.6, cx + 4.1, -26.15, -22.45, ...MAIN);
  const fa = humanFigure({ skin: '#e1b899', hair: '#2a1d14', hairStyle: 'short', top: '#13294f', bottom: '#13294f', scarf: '#f3b234', shirt: '#eef1f4', tall: true });
  fa.position.set(cx + 1.6, 0, door + 1.5); fa.rotation.y = Math.PI * 0.75; world.add(fa);
  const faCard = paperTexture('Welcome aboard EV-312', [
    { text: 'Good evening, M. Vale.', size: 44 },
    { text: 'Business is rows 1 to 7, just aft of here.', size: 38 },
    { text: 'The Sky Bar upstairs opens after take-off.', size: 38 },
    { text: 'Please stow your bag before departure.', size: 38 },
  ], { bg: '#13294f', border: '#f3b234', accent: '#f3d58e', text: '#eef2ef', font: '"Segoe UI", Arial, sans-serif' });
  clue(fa, faCard, 'Talk to the flight attendant');
  block(cx + 1.35, cx + 1.85, door + 1.25, door + 1.75, ...MAIN);

  // Seat-back screen in front of 5D (on the back of 4D)
  const z4 = CABIN.rowZ(4);
  const ife = wallSign('Seat-back screen 4D', [cx + CABIN.business.D, 1.08, z4 + 0.565], [0.36, 0.22], screenTexture('EV-312 · HALIFAX', [{ text: 'Welcome aboard', size: 44 }], { titleSize: 54 }));
  ife.rotation.x = 0.12;
  scene.userData.ife = ife;

  // Cabin lighting: main deck and upper deck
  for (let z = -27; z < 6; z += 5.5) { const l = new THREE.PointLight('#fff1dc', 6, 10, 2); l.position.set(cx, 2.45, z); scene.add(l); }
  for (let z = -25; z < 6; z += 6) { const l = new THREE.PointLight('#ffd7a3', 5, 9, 2); l.position.set(cx, AC.upperY + 2.1, z); scene.add(l); }
}

function makePodium() {
  // Modern white gate podium with steel top; agent behind it
  rbox('Gate podium', [2.4, 1.05, 0.85], [2.6, 0.525, -7.25], M.white, 0.06);
  rbox('Gate podium top', [2.5, 0.06, 0.95], [2.6, 1.08, -7.25], M.steel, 0.02);
  box('Gate podium kick', [2.3, 0.1, 0.8], [2.6, 0.05, -7.25], M.darkSteel);
  plane('Podium gate sign', [2.6, 0.7, -6.81], [1.0, 0.36], canvasTexture((g, w, h) => {
    g.fillStyle = '#0c1d3d'; g.fillRect(0, 0, w, h); g.fillStyle = '#f3b234'; g.font = '700 150px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('GATE 03', w / 2, h / 2 + 8);
  }, 720, 260));
  block(1.35, 3.85, -10, -6.75);

  // Agent dialogue monitor (left) and seat keypad (right), on arms
  for (const x of [1.95, 3.25]) cylinder('Monitor arm', 0.03, 0.03, 0.4, [x, 1.3, -7.1], M.chrome, 12);
  rbox('Agent monitor bezel', [0.95, 0.62, 0.05], [1.95, 1.62, -7.05], M.black, 0.02);
  const monitor = plane('Agent monitor', [1.95, 1.62, -7.02], [0.88, 0.54], screenTexture('Gate agent'));
  monitor.userData.kind = 'agent'; monitor.userData.label = 'Talk to the gate agent';
  scene.userData.monitor = monitor;
  rbox('Keypad panel', [0.95, 0.86, 0.05], [3.25, 1.66, -7.05], M.black, 0.02);
  const layout = [['1', '2', '3', '4'], ['5', '6', '7', '8'], ['9', '0', 'A', 'B'], ['C', 'D', 'E', 'F']];
  layout.forEach((row, r) => row.forEach((label, c) => addKey(label, [2.92 + c * 0.22, 1.98 - r * 0.15, -7.0])));
  addKey('CLEAR', [3.03, 1.37, -7.0]);
  addKey('ENTER', [3.47, 1.37, -7.0], 'enter');

  // Agent figure
  const agent = humanFigure({ skin: '#c99a76', hair: '#3a2a1e', hairStyle: 'bun', top: '#13294f', bottom: '#0f1f3d', scarf: '#f3b234', shirt: '#eef1f4', female: true });
  agent.position.set(2.6, 0, -8.0); world.add(agent);
  agent.userData.kind = 'agent'; agent.userData.label = 'Talk to the gate agent';
}

function seatBank(x0, z, count, name) {
  // Linked gate seats facing the gate (-z): blue shells, black pads, chrome legs
  const g = new THREE.Group(); g.position.set(x0, 0, z); world.add(g);
  for (let i = 0; i < count; i++) {
    const x = i * 0.64;
    rbox(`${name} pad`, [0.56, 0.08, 0.52], [x, 0.46, 0], M.seatPad, 0.03, g);
    rbox(`${name} shell`, [0.56, 0.72, 0.08], [x, 0.86, 0.27], M.seatBlue, 0.035, g).rotation.x = -0.12;
    rbox(`${name} seat shell`, [0.56, 0.06, 0.5], [x, 0.41, 0.02], M.seatBlue, 0.02, g);
    if (i < count - 1) {
      box(`${name} armrest`, [0.04, 0.04, 0.42], [x + 0.32, 0.66, -0.02], M.chrome, { parent: g });
      box(`${name} armrest post`, [0.03, 0.2, 0.03], [x + 0.32, 0.55, -0.2], M.chrome, { parent: g });
    }
  }
  const span = (count - 1) * 0.64;
  box(`${name} beam`, [span + 0.4, 0.06, 0.08], [span / 2, 0.34, 0.05], M.chrome, { parent: g });
  for (const lx of [0.15, span - 0.15]) {
    for (const dz of [-0.22, 0.28]) box(`${name} leg`, [0.04, 0.36, 0.04], [lx, 0.17, dz], M.chrome, { parent: g }).rotation.x = dz < 0 ? 0.25 : -0.25;
  }
  block(x0 - 0.35, x0 + span + 0.35, z - 0.3, z + 0.38);
  return g;
}

// Hard-shell spinner suitcase. Front (with sticker) faces +z of the group.
function suitcase(name, pos, rotY, shellMat, w = 0.48, h = 0.66, d = 0.28) {
  const g = new THREE.Group(); g.position.set(...pos); g.rotation.y = rotY; g.name = name; world.add(g);
  const y0 = 0.12 + h / 2;
  rbox(`${name} shell`, [w, h, d], [0, y0, 0], shellMat, 0.05, g);
  // Horizontal ribs on front and back
  for (let i = 0; i < 7; i++) {
    const y = 0.12 + 0.08 + i * (h - 0.16) / 6;
    for (const s of [1, -1]) rbox(`${name} rib`, [w - 0.06, 0.035, 0.02], [0, y, s * (d / 2 + 0.004)], shellMat, 0.01, g);
  }
  // Zip seam around the middle
  rbox(`${name} seam`, [w + 0.008, h + 0.008, 0.02], [0, y0, -0.02], M.rubber, 0.05, g);
  // Telescoping handle and top carry handle
  for (const x of [-0.12, 0.12]) cylinder(`${name} handle tube`, 0.012, 0.012, 0.4, [x, 0.12 + h + 0.2, -d / 2 + 0.035], M.chrome, 10, g);
  rbox(`${name} handle grip`, [0.3, 0.05, 0.05], [0, 0.12 + h + 0.41, -d / 2 + 0.035], M.rubber, 0.02, g);
  rbox(`${name} carry handle`, [0.18, 0.03, 0.04], [0, 0.12 + h + 0.02, 0.02], M.rubber, 0.012, g);
  // Four double spinner wheels
  for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) for (const z of [-d / 2 + 0.05, d / 2 - 0.05]) {
    rbox(`${name} caster`, [0.06, 0.05, 0.06], [x, 0.1, z], M.rubber, 0.01, g);
    for (const dx of [-0.018, 0.018]) cylinder(`${name} wheel`, 0.035, 0.035, 0.022, [x + dx, 0.038, z], M.rubber, 14, g).rotation.z = Math.PI / 2;
  }
  return g;
}
// Hanging luggage tag on the handle
function luggageTag(parent, text, y, z) {
  const tex = canvasTexture((g, w, h) => {
    g.fillStyle = '#f4efe3'; g.fillRect(0, 0, w, h); g.fillStyle = '#132c5a'; g.font = '700 54px "Segoe UI", Arial, sans-serif'; g.fillText(text, 24, 90);
    g.font = '36px "Segoe UI", Arial, sans-serif'; g.fillText('EV-312', 24, 150);
  }, 420, 200);
  plane('Luggage tag', [0.17, y, z], [0.13, 0.062], tex, [0, 0, -0.15], parent);
}

function makeSeating() {
  seatBank(-5.1, -3.2, 5, 'Gate seats A');
  seatBank(0.3, -3.2, 5, 'Gate seats B');
  seatBank(-5.1, 0.9, 5, 'Gate seats C');
  seatBank(0.3, 0.9, 5, 'Gate seats D');

  // WINDOW clue: M. Vale's navy spinner suitcase next to bank B
  const vale = suitcase('M. Vale suitcase', [3.65, 0, -2.6], -0.35, M.suitcaseNavy);
  plane('Window sticker', [0, 0.44, 0.162], [0.3, 0.3], windowStickerTexture, [0, 0, 0], vale);
  luggageTag(vale, 'M. VALE', 0.95, 0.16);
  const valeCard = canvasTexture((g, w, h) => {
    g.fillStyle = '#20304f'; g.fillRect(0, 0, w, h);
    g.drawImage(windowStickerTexture.image, 60, 60, 560, 560);
    g.fillStyle = '#f4efe3'; g.fillRect(680, 200, 300, 190);
    g.fillStyle = '#132c5a'; g.font = '700 50px "Segoe UI", Arial, sans-serif'; g.fillText('M. VALE', 704, 280);
    g.font = '34px "Segoe UI", Arial, sans-serif'; g.fillText('EV-312', 704, 340);
    g.fillStyle = '#c9d3e6'; g.font = '30px "Segoe UI", Arial, sans-serif'; g.fillText('Sticker on the suitcase,', 680, 470); g.fillText('and its luggage tag.', 680, 512);
  }, 1040, 680);
  clue(vale, valeCard, 'Look at the navy suitcase');
  block(3.35, 3.95, -2.85, -2.35);

  // RED HERRING: someone else's red suitcase with a beach sticker
  const okafor = suitcase('R. Okafor suitcase', [-1.55, 0, 1.2], 0.5, M.suitcaseRed, 0.44, 0.6, 0.26);
  const beach = canvasTexture((g, w, h) => {
    g.fillStyle = '#fff6df'; g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 10, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f3b234'; g.beginPath(); g.arc(w / 2, h / 2 - 40, 110, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2f8de0'; g.fillRect(40, h / 2 + 40, w - 80, 120);
    g.fillStyle = '#c03a2b'; g.font = '700 70px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.fillText('SUN CLUB', w / 2, h - 70);
  }, 512, 512);
  plane('Beach sticker', [0.04, 0.42, 0.145], [0.2, 0.2], beach, [0, 0, 0], okafor);
  luggageTag(okafor, 'R. OKAFOR', 0.89, 0.15);
  const okaforCard = canvasTexture((g, w, h) => {
    g.fillStyle = '#4a1d1a'; g.fillRect(0, 0, w, h);
    g.drawImage(beach.image, 60, 80, 520, 520);
    g.fillStyle = '#f4efe3'; g.fillRect(680, 200, 320, 190);
    g.fillStyle = '#132c5a'; g.font = '700 50px "Segoe UI", Arial, sans-serif'; g.fillText('R. OKAFOR', 700, 280);
    g.font = '34px "Segoe UI", Arial, sans-serif'; g.fillText('EV-312', 700, 340);
  }, 1040, 680);
  clue(okafor, okaforCard, 'Look at the red suitcase');
  block(-1.85, -1.25, 0.95, 1.45);

  // LAVATORY clue: M. Vale's notebook on the end seat of bank C
  const notebookTex = paperTexture('Travel notes', [
    { text: 'Flight EV-312, Gate 03', size: 36 },
    { text: '' },
    { text: 'Seat rule I learned the hard way:', size: 38 },
    { text: 'Third row from the loo.', size: 52, bold: true, color: '#7a2f22', step: 74 },
    { text: 'Close enough to dash,', size: 40 },
    { text: 'far enough not to smell it.', size: 40 },
    { text: '                         - M. Vale', size: 36 },
  ], { font: '"Segoe Print", "Bradley Hand", cursive', bg: '#fbf6e3', border: '#9fb3c8' });
  box('Notebook cover', [0.42, 0.02, 0.3], [-5.1, 0.51, 0.88], M.navy);
  clue(plane('Notebook page', [-5.1, 0.522, 0.88], [0.4, 0.28], notebookTex, [-Math.PI / 2, 0, 0]), notebookTex, 'Read the open notebook');

  // RED HERRING: in-flight magazine left on bank D
  const magTex = paperTexture('SKYWARD  ·  December', [
    { text: '5 reasons the exit row', size: 50, bold: true, color: '#c03a2b' },
    { text: 'is the best seat on the plane', size: 44, bold: true, color: '#c03a2b', step: 90 },
    { text: 'Plus: the quiet charm of the aisle seat,', size: 34 },
    { text: 'and why the back row boards first.', size: 34 },
  ], { bg: '#eaf2fb', border: '#1f63d6', accent: '#132c5a', font: '"Segoe UI", Arial, sans-serif' });
  box('Magazine', [0.3, 0.01, 0.4], [1.58, 0.505, 0.88], M.paper);
  clue(plane('Magazine cover', [1.58, 0.512, 0.88], [0.28, 0.38], magTex, [-Math.PI / 2, 0, 0.2]), magTex, 'Read the magazine');

  // RED HERRING: someone else's boarding pass stub dropped in the aisle
  const stubTex = screenTexture('EV AIR · BOARDING PASS', [
    { text: 'PASSENGER   D. PARK', size: 30, mono: true }, { text: 'FLIGHT      EV-312', size: 30, mono: true },
    { text: 'CABIN       ECONOMY', size: 30, mono: true }, { text: 'SEAT        11B', size: 40, bold: true, mono: true, color: '#1d6f69' },
  ], { bg: '#f0ead7', border: '#bc9d64', accent: '#1c3566', titleSize: 34, text: '#2c3d40', rule: '#cbb98f' });
  clue(plane('Dropped boarding pass', [-0.9, 0.012, 3.4], [0.32, 0.16], stubTex, [-Math.PI / 2, 0, 0.6]), stubTex, 'Pick up the boarding pass');
}

function makeBar() {
  // High-top bar counter along the window, with stools
  rbox('Bar counter', [0.75, 1.05, 4.4], [-7.0, 0.525, 7.0], M.white, 0.04);
  rbox('Bar top', [0.9, 0.05, 4.6], [-7.0, 1.075, 7.0], M.wood, 0.02);
  block(-7.6, -6.55, 4.7, 9.3);
  for (const z of [5.3, 6.4, 7.5, 8.6]) {
    cylinder('Stool seat', 0.2, 0.2, 0.07, [-6.25, 0.78, z], M.stool, 24);
    cylinder('Stool post', 0.025, 0.025, 0.75, [-6.25, 0.39, z], M.chrome, 10);
    cylinder('Stool foot', 0.18, 0.18, 0.02, [-6.25, 0.01, z], M.chrome, 20);
  }
  cylinder('Coffee cup', 0.045, 0.035, 0.1, [-7.0, 1.15, 5.7], M.white, 16);

  // BUSINESS clue: M. Vale's amenity kit on the bar
  const kitTex = paperTexture('EV AIR  BUSINESS', [
    { text: 'Amenity kit', size: 44, color: '#d1a751' },
    { text: '' },
    { text: 'Prepared for:  M. VALE', size: 46, bold: true },
    { text: 'Flight EV-312', size: 40 },
    { text: '' },
    { text: 'Sleep mask  ·  Socks  ·  Lip balm', size: 36, color: '#9fb0b3' },
  ], { bg: '#13294f', border: '#d1a751', accent: '#f3d58e', text: '#eef2ef', font: 'Georgia, serif' });
  rbox('Amenity kit pouch', [0.34, 0.1, 0.22], [-7.0, 1.15, 5.15], M.navyDeep, 0.03);
  clue(plane('Amenity kit tag', [-7.0, 1.202, 5.15], [0.3, 0.2], kitTex, [-Math.PI / 2, 0, Math.PI / 2]), kitTex, 'Read the amenity kit');

  // RED HERRING: another passenger's tablet with the opposite preferences
  const tabletTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#f4f6f8'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#132c5a'; g.font = '600 34px "Segoe UI", Arial, sans-serif'; g.fillText('Notes · T. Ruiz', 40, 64);
    g.fillStyle = '#1d2228'; g.font = '42px "Segoe UI", Arial, sans-serif';
    ['Seat request for EV-312:', '- AISLE. Never the window.', '- Right next to the lavatory.', '- Sit with Sam if possible.'].forEach((t, i) => g.fillText(t, 40, 150 + i * 70));
  }, 900, 460);
  rbox('Tablet', [0.36, 0.015, 0.25], [-7.0, 1.11, 7.6], M.black, 0.01);
  clue(plane('Tablet screen', [-7.0, 1.12, 7.6], [0.33, 0.22], tabletTex, [-Math.PI / 2, 0, Math.PI / 2]), tabletTex, 'Read the tablet');
}

function makeKiosk() {
  // NO-NEIGHBOUR clue: M. Vale's phone on a charging station
  rbox('Charging station', [0.6, 1.1, 0.4], [3.2, 0.55, 5.6], M.white, 0.05);
  rbox('Charging station top', [0.7, 0.04, 0.5], [3.2, 1.12, 5.6], M.steel, 0.015);
  plane('Charging station sign', [3.2, 0.78, 5.81], [0.46, 0.18], screenTexture('CHARGE', [], { titleSize: 120, border: false, bg: '#1f63d6', accent: '#ffffff', rule: '#1f63d6' }));
  block(2.85, 3.55, 5.35, 5.85);
  const phoneTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#0c1418'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#9fb1b5'; g.font = '30px "Segoe UI", sans-serif'; g.fillText('M. Vale · Messages', 40, 70);
    g.fillStyle = '#e9eef0'; g.font = '600 44px "Segoe UI", sans-serif'; g.fillText('Jo', 40, 140);
    g.fillStyle = '#26363c'; g.beginPath(); g.roundRect(40, 190, w - 120, 260, 36); g.fill();
    g.fillStyle = '#e9eef0'; g.font = '40px "Segoe UI", sans-serif';
    ['Have a good flight!!', 'And this time get a seat', 'with NOBODY next to you.', 'Remember the snorer? lol'].forEach((t, i) => g.fillText(t, 70, 255 + i * 54));
    g.fillStyle = '#7e9095'; g.font = '28px "Segoe UI", sans-serif'; g.fillText('Today 18:42', 40, 500);
    g.fillStyle = '#3a8fd6'; g.beginPath(); g.roundRect(w - 520, 540, 480, 120, 36); g.fill();
    g.fillStyle = '#ffffff'; g.font = '40px "Segoe UI", sans-serif'; g.fillText('Ha. Already on it.', w - 480, 615);
  }, 720, 720);
  rbox('Phone body', [0.2, 0.36, 0.03], [3.2, 1.33, 5.48], M.black, 0.01).rotation.x = -0.25;
  clue(plane('Phone screen', [3.2, 1.33 + 0.004, 5.48 + 0.017], [0.17, 0.32], phoneTex, [-0.25, 0, 0]), phoneTex, 'Read the phone');
}

function makeTotems() {
  // SEAT MAP: digital totem at the gate, facing the seating area
  cylinder('Seat map pole', 0.06, 0.06, 1.2, [5.4, 0.6, -1.2], M.chrome, 16);
  cylinder('Seat map base', 0.35, 0.35, 0.03, [5.4, 0.015, -1.2], M.chrome, 24);
  rbox('Seat map housing', [1.2, 1.32, 0.1], [5.4, 1.9, -1.2], M.black, 0.03);
  const chart = seatChartTexture();
  clue(plane('EV-312 seat map', [5.4, 1.9, -1.145], [1.1, 1.235], chart), chart, 'Read the EV-312 seat map');
  block(5.0, 5.8, -1.55, -0.85);

  // Ad totem (no puzzle content)
  cylinder('Ad pole', 0.06, 0.06, 2.2, [-2.6, 1.1, 5.0], M.chrome, 16);
  rbox('Ad housing', [1.0, 1.75, 0.12], [-2.6, 2.95, 5.0], M.black, 0.03);
  plane('Ad screen', [-2.6, 2.95, 5.065], [0.9, 1.62], canvasTexture((g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, '#0b2a4a'); grad.addColorStop(0.6, '#1e7a6e'); grad.addColorStop(1, '#a8e6a1');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(150,255,200,0.6)'; g.lineWidth = 18;
    for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(0, 220 + i * 70); g.bezierCurveTo(200, 120 + i * 90, 400, 360 + i * 40, w, 200 + i * 60); g.stroke(); }
    g.fillStyle = '#ffffff'; g.font = '700 64px "Segoe UI", Arial, sans-serif'; g.fillText('CHASE THE', 50, 640); g.fillText('NORTHERN', 50, 715); g.fillText('LIGHTS', 50, 790);
    g.font = '36px "Segoe UI", Arial, sans-serif'; g.fillText('EV Air · Halifax and beyond', 50, 870);
  }, 560, 1000));
  block(-2.9, -2.3, 4.75, 5.25);

  // Flight information display on a pole
  cylinder('FIDS pole', 0.06, 0.06, 2.4, [5.8, 1.2, 5.2], M.chrome, 16);
  rbox('FIDS housing', [1.7, 1.0, 0.1], [5.8, 2.9, 5.2], M.black, 0.03);
  plane('FIDS screen', [5.8, 2.9, 5.255], [1.6, 0.9], screenTexture('Departures', [
    { text: 'EV-312  HALIFAX     20:40  03  BOARDING', size: 34, mono: true, color: '#7fe3d8' },
    { text: 'EV-318  REYKJAVIK   21:05  05  ON TIME', size: 34, mono: true },
    { text: 'EV-204  LISBON      21:20  07  DELAYED', size: 34, mono: true, color: '#f3b234' },
    { text: 'EV-090  BOSTON      21:45  02  ON TIME', size: 34, mono: true },
    { text: 'EV-511  ST. JOHN\'S  22:10  06  ON TIME', size: 34, mono: true },
  ], { titleSize: 58, h: 576 }));
  block(5.5, 6.1, 4.9, 5.5);

  // Right wall: wood slat feature panel with a wall-mounted welcome screen
  for (let z = -8.6; z <= 2.6; z += 0.16) box('Wood slat', [0.04, 3.4, 0.08], [7.84, 1.9, z], M.wood, { cast: false });
  rbox('Welcome screen housing', [0.08, 1.2, 2.1], [7.8, 2.4, -6.0], M.black, 0.02);
  plane('Welcome screen', [7.755, 2.4, -6.0], [2.0, 1.1], canvasTexture((g, w, h) => {
    const grad = g.createLinearGradient(0, 0, w, h); grad.addColorStop(0, '#132c5a'); grad.addColorStop(1, '#1f63d6');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffffff'; g.font = '700 86px "Segoe UI", Arial, sans-serif'; g.fillText('Welcome to', 60, 200); g.fillText('Concourse C', 60, 300);
    g.fillStyle = '#f3b234'; g.font = '40px "Segoe UI", Arial, sans-serif'; g.fillText('Gates 01 – 08 · EV Air', 64, 380);
  }, 1024, 560), [0, -Math.PI / 2, 0]);

  // Planters for life
  for (const [x, z] of [[7.2, -6.5], [7.2, 2.0], [-6.9, -8.4]]) {
    cylinder('Planter', 0.38, 0.32, 0.7, [x, 0.35, z], M.white, 24);
    mesh(new THREE.IcosahedronGeometry(0.55, 1), material('#3f7a45', 0.8, 0), [x, 1.05, z], 'Plant');
    block(x - 0.42, x + 0.42, z - 0.42, z + 0.42);
  }
}

makeShell();
makeOutside();
makeGate();
makeJetBridge();
makeCabin();
makePodium();
makeSeating();
makeBar();
makeKiosk();
makeTotems();

// Lighting: bright daylight through the glass plus even ceiling light
scene.add(new THREE.HemisphereLight('#ffffff', '#b9bcb8', 1.4));
const sun = new THREE.DirectionalLight('#fff1dc', 2.6);
sun.position.set(-18, 14, 5); sun.target.position.set(0, 0, 0); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004;
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 60 });
scene.add(sun, sun.target);
for (const [x, z] of [[-3, -6], [3, -6], [-3, 0], [3, 0], [-3, 6], [3, 6]]) {
  const l = new THREE.PointLight('#fff8ec', 14, 12, 2); l.position.set(x, H - 0.4, z); scene.add(l);
}

// ---------------------------------------------------------------------------
// Held items: boarding pass (T) and clue close-ups (E)
// ---------------------------------------------------------------------------
const ticketGroup = new THREE.Group(); ticketGroup.visible = false; camera.add(ticketGroup);
const ticketCard = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.6, 0.02), material('#e0c27d', 0.4, 0.2)); ticketCard.position.set(0, -0.05, -0.82); ticketGroup.add(ticketCard);
const ticketFace = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.54), new THREE.MeshBasicMaterial({ map: ticketTexture(''), toneMapped: false }));
ticketFace.position.set(0, -0.05, -0.808); ticketGroup.add(ticketFace);

const inspectFace = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ toneMapped: false, depthTest: false }));
inspectFace.renderOrder = 10; inspectFace.visible = false; inspectFace.position.set(0, 0.02, -0.8); camera.add(inspectFace);

function showInspect(tex) {
  const aspect = tex.userData.aspect || 1;
  const maxH = 0.92, maxW = 1.25;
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
  let title = 'Gate agent', accent = '#f3b234';
  if (terminalActive && !checkedIn) {
    const waiting = performance.now() < retryAt;
    lines.push({ text: waiting ? `One moment... ${retrySecondsShown}` : `SEAT: ${typedSeat}${typedSeat.length < 3 ? '_' : ''}`, size: 54, bold: true, color: waiting ? '#f3b234' : '#7fe3d8', step: 70 });
  }
  if (checkedIn) { title = 'Boarding pass printed'; accent = '#7fe3d8'; }
  const m = scene.userData.monitor;
  m.material.map?.dispose();
  m.material.map = screenTexture(title, lines, { accent, titleSize: 46 });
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
    sign.material.map = screenTexture('EV-312 · HALIFAX', [{ text: 'M. Vale · Seat 5D', color: '#7fe3d8', size: 44 }, { text: 'Please board now', size: 34 }], { titleSize: 62 });
    sign.material.needsUpdate = true;
    // Short reveal: after the agent's line, turn the view to the gate doors as they slide open.
    // Take the mouse back right away (this runs inside the Enter key or click, so the browser allows it)
    controls.lock(); renderer.domElement.style.cursor = 'none';
    const start = performance.now() + 600;
    const vantage = new THREE.Vector3(0.9, EYE, -4.4);
    doorReveal = { start, end: start + 1900, vantage, to: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(vantage, new THREE.Vector3(0, 1.3, -9.75), camera.up)) };
    return;
  }
  retryAt = performance.now() + 3500; retrySecondsShown = 4;
  say(AGENT_LINES[result.reason] || AGENT_LINES.unknown);
}

// ---------------------------------------------------------------------------
// Input and on-screen prompt
// ---------------------------------------------------------------------------
const startScreen = document.querySelector('#startScreen');
const reticle = document.querySelector('#reticle');
const promptEl = document.querySelector('#prompt');
let lastPrompt = '';
function setPrompt(html) { if (html !== lastPrompt) { promptEl.innerHTML = html; promptEl.hidden = !html; lastPrompt = html; } }
function updatePrompt() {
  if (!gameStarted) return setPrompt('');
  if (introT >= 0) return setPrompt('<kbd>Space</kbd> skip');
  if (doorReveal) return setPrompt('');
  if (terminalActive) return setPrompt('<kbd>Click</kbd> the keys or type a seat &nbsp; <kbd>Enter</kbd> submit &nbsp; <kbd>Backspace</kbd> delete &nbsp; <kbd>Esc</kbd> step away');
  if (inspecting) return setPrompt('<kbd>E</kbd> put it down');
  if (!controls.isLocked) return setPrompt('<kbd>Click</kbd> to look around');
  if (seated) return setPrompt('<kbd>E</kbd> stand up');
  if (target) return setPrompt(`<kbd>E</kbd> ${target.userData.label}`);
  if (ticketGroup.visible) return setPrompt('<kbd>T</kbd> put away your boarding pass');
  setPrompt('');
}

function updatePointer(e) {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
  pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
}
function interactiveAncestor(obj) {
  while (obj && obj !== world) { if (obj.userData.kind) return obj; obj = obj.parent; }
  return null;
}
// First thing under the reticle (or mouse in keypad mode). Solid objects block the view.
function rayTarget(usePointer) {
  raycaster.setFromCamera(usePointer ? pointer : new THREE.Vector2(0, 0), camera);
  if (usePointer) return raycaster.intersectObjects(physicalButtons, false).find(h => h.distance < 3.5)?.object || null;
  const hit = raycaster.intersectObjects(world.children, true).find(h => h.object.material !== M.glass);
  if (!hit || hit.distance > 3.2) return null;
  // The window bezels are one merged mesh: aiming at one picks the window it surrounds.
  const obj = hit.object.userData.nearestShade ? shades.find(s => s.group.position.distanceTo(hit.point) < 0.4)?.group || null : interactiveAncestor(hit.object);
  if (obj && (obj.userData.kind === 'key' || obj.userData.kind === 'enter')) { obj.userData.label = 'Talk to the gate agent'; }
  return obj;
}
function interact(obj) {
  if (!obj) return;
  const kind = obj.userData.kind;
  if (kind === 'clue') { inspecting === obj.userData.closeup ? hideInspect() : showInspect(obj.userData.closeup); return; }
  if (kind === 'agent' || kind === 'key' || kind === 'enter') openTerminal();
  if (kind === 'dial') turnDial(obj);
  if (kind === 'window') toggleShade(obj.userData.shade);
  if (kind === 'seat') { if (binOpen) sitDown(); else showInspect(stowFirstCard); }
}

// Taking seat 5D ends Room 01 for now.
let seated = false;
function sitDown() {
  const seat = scene.userData.mySeat;
  seated = true; hideInspect(); ticketGroup.visible = false; target = null;
  camera.position.set(seat.position.x, 1.18, seat.position.z + 0.05);
  camera.lookAt(seat.position.x, 1.0, seat.position.z - 3);
  const ife = scene.userData.ife;
  ife.material.map = screenTexture('Welcome aboard, M. Vale', [{ text: 'Seat 5D · EV-312 to Halifax', color: '#7fe3d8', size: 40 }, { text: 'Bag stowed. Room 03 coming soon', size: 36 }], { titleSize: 54 });
  ife.material.needsUpdate = true;
}
function standUp() {
  const seat = scene.userData.mySeat;
  seated = false;
  feetY = 0; camera.position.set(AC.x, EYE, seat.position.z);
}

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
// New Game: the menu sits over a view of EV-312 at the gate; starting glides the camera across the apron,
// through the terminal glass and down to the player's spot in the gate lounge.
const INTRO = {
  duration: 9,
  // One continuous glide: down the starboard side of EV-312, through the terminal glass beside the bar, and round to the player's spot.
  path: new THREE.CatmullRomCurve3([[-5, 4.8, -72], [-12.5, 6.2, -38], [-12, 5.0, -8], [-10.5, 2.7, 6.6], [-5, 2.0, 8.4], [0, 1.66, 8.4]].map(p => new THREE.Vector3(...p)), false, 'centripetal'),
  end: new THREE.Vector3(0, 1.66, 0), // where the player looks when the intro ends
};
let introT = -1, introStart = 0, gameStarted = false;
const fadeEl = document.querySelector('#fade'), introCard = document.querySelector('#introCard');
const introLook = new THREE.Vector3();
function setIntroCamera(t) {
  const e = t * t * t * (t * (t * 6 - 15) + 10); // smootherstep: gentle start and stop
  camera.position.copy(INTRO.path.getPointAt(e));
  // Look a little way ahead along the path, and over the last stretch turn gradually toward the gate.
  INTRO.path.getPointAt(Math.min(1, e + 0.07), introLook);
  introLook.y -= 0.6;
  const k = THREE.MathUtils.smoothstep(e, 0.62, 1);
  introLook.lerp(INTRO.end, k);
  camera.lookAt(introLook);
}
function startNewGame() {
  if (gameStarted) return;
  gameStarted = true; introT = 0; introStart = performance.now();
  startScreen.classList.add('leaving');
  setTimeout(() => { startScreen.hidden = true; }, 650);
  introCard.hidden = false; requestAnimationFrame(() => introCard.classList.add('show'));
  setTimeout(() => introCard.classList.remove('show'), 4200);
  setTimeout(() => { introCard.hidden = true; }, 5400);
}
function finishIntro() {
  introT = -1; feetY = 0;
  camera.position.set(0, EYE, 8.4); camera.lookAt(0, EYE, 0);
  introCard.classList.remove('show');
}
function updateIntro(dt) {
  if (introT < 0) return false;
  introT = Math.min(1, (performance.now() - introStart) / 1000 / INTRO.duration);
  setIntroCamera(introT);
  if (introT >= 1) finishIntro();
  return true;
}
// Page load: fade in on the menu view
setIntroCamera(0);
fadeEl.hidden = false; requestAnimationFrame(() => requestAnimationFrame(() => fadeEl.classList.add('clear')));
setTimeout(() => { fadeEl.hidden = true; }, 1600);
document.querySelector('#startButton').addEventListener('click', () => { startNewGame(); controls.lock(); });
controls.addEventListener('lock', () => { renderer.domElement.style.cursor = 'none'; if (terminalActive) closeTerminal(); });
controls.addEventListener('unlock', () => { renderer.domElement.style.cursor = 'default'; });

addEventListener('keydown', e => {
  if (!gameStarted) return;
  if (introT >= 0) { if (e.code === 'Space') finishIntro(); return; }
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
  if (k === 'e') { if (inspecting) hideInspect(); else if (seated) standUp(); else if (target) interact(target); return; }
  if (e.code === 'Space') { e.preventDefault(); if (!seated && jumpH === 0 && controls.isLocked) vy = 4.3; return; }
  keys.add(e.code);
});
addEventListener('keyup', e => keys.delete(e.code));

// ---------------------------------------------------------------------------
// Movement and collisions
// ---------------------------------------------------------------------------
const RADIUS = 0.3, EYE = 1.66;
let feetY = 0; // height of the floor the player is standing on (0 main deck / terminal, AC.upperY upper deck)
// Walkable floor areas, already inset by the player's radius, each at a floor height. The bridge and cabin open once checked in.
const AREAS = [
  { minX: ROOM.minX, maxX: ROOM.maxX, minZ: ROOM.minZ, maxZ: ROOM.maxZ, y: 0 },
  { minX: -BRIDGE.half + RADIUS, maxX: BRIDGE.half - RADIUS, minZ: BRIDGE.zTurn - BRIDGE.half + RADIUS, maxZ: ROOM.minZ + 0.3, y: 0, boarding: true },
  { minX: BRIDGE.xEnd + 0.3, maxX: BRIDGE.half - RADIUS, minZ: BRIDGE.zTurn - BRIDGE.half + RADIUS, maxZ: BRIDGE.zTurn + BRIDGE.half - RADIUS, y: 0, boarding: true },
  { minX: AC.x + 3.0, maxX: BRIDGE.xEnd + 0.45, minZ: AC.doorZ - AC.doorHalf + RADIUS, maxZ: AC.doorZ + AC.doorHalf - RADIUS, y: 0, boarding: true },
  { minX: AC.x - 3.2, maxX: AC.x + 3.2, minZ: CABIN.front + RADIUS, maxZ: CABIN.back - RADIUS, y: 0, boarding: true, main: true },
  { minX: AC.x - 3.35, maxX: AC.x + 3.35, minZ: CABIN.upperFront + RADIUS, maxZ: CABIN.back - RADIUS, y: AC.upperY, boarding: true },
];
const STAIR = CABIN.stair;
// Floor height for (x, z) reached from a floor at `from`, or null if the player can't stand there.
function floorAt(x, z, from) {
  if (!checkedIn && x < ROOM.minX - 1) return null;
  const lx = x - AC.x;
  // On the staircase: a ramp from the main deck (front, z0) up to the upper deck (aft, z1).
  if (checkedIn && lx >= STAIR.x0 + RADIUS && lx <= STAIR.x1 - RADIUS && z >= STAIR.z0 && z <= STAIR.z1) {
    const y = AC.upperY * (z - STAIR.z0) / (STAIR.z1 - STAIR.z0);
    if (Math.abs(y - from) < 0.5) return y;
  }
  for (const a of AREAS) {
    if ((a.boarding && !checkedIn) || Math.abs(a.y - from) >= 0.5) continue;
    if (x < a.minX || x > a.maxX || z < a.minZ || z > a.maxZ) continue;
    // On the main deck you can't walk into the side of the staircase.
    if (a.main && lx > STAIR.x0 - RADIUS && lx < STAIR.x1 + RADIUS && z > STAIR.z0 + 0.3 && z < STAIR.z1 + RADIUS) continue;
    return a.y;
  }
  return null;
}
function blocked(x, z, from = feetY) {
  const y = floorAt(x, z, from);
  if (y === null) return true;
  return colliders.some(c => c.on !== false && y >= c.yMin && y < c.yMax && x > c.minX - RADIUS && x < c.maxX + RADIUS && z > c.minZ - RADIUS && z < c.maxZ + RADIUS);
}
function placeAt(x, z) { feetY = floorAt(x, z, feetY) ?? feetY; camera.position.set(x, feetY + EYE + jumpH, z); }
// Jumping: Space gives an upward kick; the jump is a height above whatever floor you are on.
let vy = 0, jumpH = 0;
const GRAVITY = 13;
function move(dt) {
  const prev = camera.position.clone();
  const s = 3.5 * dt;
  if (keys.has('KeyW') || keys.has('ArrowUp')) controls.moveForward(s);
  if (keys.has('KeyS') || keys.has('ArrowDown')) controls.moveForward(-s);
  if (keys.has('KeyA') || keys.has('ArrowLeft')) controls.moveRight(-s);
  if (keys.has('KeyD') || keys.has('ArrowRight')) controls.moveRight(s);
  const next = camera.position.clone();
  if (!blocked(next.x, next.z)) placeAt(next.x, next.z);
  else if (!blocked(next.x, prev.z)) placeAt(next.x, prev.z);
  else if (!blocked(prev.x, next.z)) placeAt(prev.x, next.z);
  else camera.position.copy(prev);
  if (vy !== 0 || jumpH > 0) {
    vy -= GRAVITY * dt; jumpH = Math.max(0, jumpH + vy * dt);
    if (jumpH === 0) vy = 0;
    camera.position.y = feetY + EYE + jumpH;
  }
}

// Gate door reveal after check-in. Returns true while it holds the camera.
function updateDoorReveal() {
  if (!doorReveal) return false;
  const now = performance.now();
  if (now < doorReveal.start) return true;
  if (!doorsOpening) { doorsOpening = true; ticketGroup.visible = false; hideInspect(); doorReveal.from = camera.quaternion.clone(); doorReveal.fromPos = camera.position.clone(); }
  const t = Math.min(1, (now - doorReveal.start) / 1300), e = t * t * (3 - 2 * t);
  camera.quaternion.slerpQuaternions(doorReveal.from, doorReveal.to, e);
  camera.position.lerpVectors(doorReveal.fromPos, doorReveal.vantage, e);
  if (now >= doorReveal.end) doorReveal = null;
  return true;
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
  if (!gameStarted || updateIntro(dt) || updateDoorReveal()) target = null;
  else if (controls.isLocked && !terminalActive) { if (!seated) move(dt); target = inspecting || seated ? null : rayTarget(false); }
  else if (!terminalActive) target = null;
  reticle.classList.toggle('active', !!target);
  reticle.hidden = terminalActive || !!doorReveal || introT >= 0;
  updatePrompt();
  animateShades(dt);
  if (doorsOpening) {
    const [l, r] = scene.userData.doors;
    l.position.x = THREE.MathUtils.damp(l.position.x, -1.75, 2.4, dt);
    r.position.x = THREE.MathUtils.damp(r.position.x, 1.75, 2.4, dt);
  }
  renderer.render(scene, camera);
}
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

renderMonitor();
// Self-check: the puzzle must have exactly one answer.
const solutions = allSolutions();
if (solutions.length !== 1 || solutions[0] !== ANSWER) console.error('Seat puzzle has', solutions, 'solutions; expected only', ANSWER);
// Debug hooks for playtesting from the console.
window.__gate = {
  skipIntro() { startNewGame(); finishIntro(); },
  checkSeat, allSolutions, camera, BIN_ANSWER, get binOpen() { return binOpen; }, dials: () => dialValues.map(v => PICTURES[v]),
  LOCKS, shades, jump() { vy = 4.3; }, get jumpH() { return jumpH; }, step(dt) { move(dt); }, AC, CABIN,
  get checkedIn() { return checkedIn; },
  look(x, z, tx, ty, tz, feet = 0) { feetY = feet; camera.position.set(x, feet + EYE, z); camera.lookAt(tx, ty, tz); camera.updateMatrixWorld(); },
  aimed() { const t = rayTarget(false); return t ? `${t.name || t.userData.kind} -> ${t.userData.label}` : null; },
  use() { interact(rayTarget(false)); },
  walkable(x, z, feet = 0) { return !blocked(x, z, feet); }, floorAt, get feetY() { return feetY; },
  hits() { raycaster.setFromCamera(new THREE.Vector2(0, 0), camera); return raycaster.intersectObjects(world.children, true).slice(0, 4).map(h => `${h.object.name} ${h.distance.toFixed(2)}`); },
  promptFor() { target = rayTarget(false); updatePrompt(); return promptEl.textContent; },
};
tick();
