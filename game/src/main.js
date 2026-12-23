import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { ANSWER, CABINS, AGENT_LINES, checkSeat, isTaken, allSolutions } from './seatPuzzle.js';
import { PICTURES, DIALS, WINDOWS, TAB_COLOURS, RAMP_ORDER, BIN_ANSWER, checkDials, drawPicture } from './binLock.js';
import { buildGroundVehicle } from './gse/index.js';
import { createIFE, TRAINING_CHANNEL } from './ife.js';
import { SURFACES, boxUV, dress, tuneSurfaceAnisotropy } from './surfaces.js';
import { createLuggage, LUGGAGE_COLOURS } from './luggage.js';
import { createView } from './view.js';
import { PM, turnLatch, cupPull, leverHandle, extinguisher as fireExtinguisher, interphone, oxygenBottle, tumblerGeo } from './props.js';
import { staticBatch, compactGroup, fastAim, auditBatches, createQuality } from './perf.js';
import { initAssets } from './assets.js';
import { createPerson, loadPeople, updatePeople } from './people.js';
import { WM, buildWardrobe, cabinetFront, kitCase, wallTorch } from './crewWardrobe.js';
import { drawPhone, phoneBody, createHeldPhone, SCREEN as PHONE } from './phone.js';
import { renderDocument, hand } from './story/documents.js';
import { DOCS, CATEGORIES, LINES } from './story/content.js';
import { instantLook } from './look.js';
import { createJournal } from './story/journal.js';
import { createCargoScene } from './story/cargoScene.js';
import { createGalleyPuzzle, SERVICE_LOG, CLEAR_SEQUENCE } from './story/galleyPuzzle.js';
import { createDevPanel } from './devPanel.js'; // TESTING ONLY: remove before launch
import { createGalleyMonitor } from './story/galleyMonitor.js';
import { createOrderPuzzle, ORDERS, SEATS as MEAL_SEATS } from './story/mealOrders.js';
import { createGalleyService, HEAT } from './story/galleyService.js';
import { createGalleyStations } from './story/galleyStations.js';
import { createOrderTerminal, createTicketHud } from './story/galleyUI.js';
import { createBracePuzzle, checkCard, drawCard, drawCleanCard, drawCover, PULL_ORDER } from './story/braceCard.js';
import { createFoldingCard } from './story/braceFold.js';
import { createBraceScene } from './story/braceScene.js';
import { checkChart, hintFor, drawCoaster } from './story/skyChart.js';
import { createSkyBar } from './story/skyBarScene.js';
import {
  detectSoftwareGl, createSkyDome, createAirportPMREM,
  createGlowSprite, createContactShadow, createMountainRange, createApronLightingRig,
} from './realism.js';

// ---------------------------------------------------------------------------
// Renderer, camera, controls
// ---------------------------------------------------------------------------
const IS_SOFTWARE_GL = detectSoftwareGl();
const SUN_DIR = new THREE.Vector3(-0.78, 0.34, 0.24).normalize();
const FAN_ROTORS = [];
const BEACON_LIGHTS = [];
const STROBE_LIGHTS = [];
const AIRCRAFT_INV_MAT = new THREE.Matrix4();
const host = document.querySelector('#game');
const scene = new THREE.Scene();
scene.background = new THREE.Color('#c8baa8');
scene.fog = new THREE.Fog('#c8baa8', 58, 225);
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 280); // near 0.1 (not 0.05): twice the depth precision, so distant layered surfaces don't flicker
camera.position.set(0, 1.66, 8.4);
const renderer = new THREE.WebGLRenderer({ antialias: !IS_SOFTWARE_GL, powerPreference: 'high-performance' });
renderer.setPixelRatio(IS_SOFTWARE_GL ? 1 : Math.min(devicePixelRatio, 1.6));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = !IS_SOFTWARE_GL;
renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoftShadowMap was removed in this three.js release (it falls back with a warning)
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.94;
host.appendChild(renderer.domElement);
initAssets(renderer); // compressed GLB / KTX2 loading for high-detail models (see assets.js)
window.__loading?.stage('Downloading passengers', 0.5);
THREE.DefaultLoadingManager.onProgress = (url, loaded, total) => window.__loading?.detail(`models ${loaded} / ${total}`);
loadPeople(); // start fetching the character models straight away
const skyDome = createSkyDome(SUN_DIR);
scene.add(skyDome.mesh);
scene.environment = createAirportPMREM(renderer, SUN_DIR);
scene.environmentIntensity = 0.85;
const controls = instantLook(new PointerLockControls(camera, renderer.domElement));
// M. Vale's journal (J): every document you have read, kept without comment (story/journal.js)
const journalHud = document.querySelector('#journalHud');
const journalBadge = document.querySelector('#journalBadge');
const journal = createJournal({
  categories: CATEGORIES,
  onOpen: () => { learn.journal = false; controls.unlock(); hideInspect(); },
  onClose: ({ free }) => { if (!free) resumeLook(); },
  onChange: ({ unread }) => {
    if (!journalBadge) return;
    journalBadge.textContent = String(unread);
    journalBadge.hidden = unread <= 0;
  },
});
journalHud?.addEventListener('click', e => { e.stopPropagation(); journal.open(); });
scene.add(camera);
const clock = new THREE.Timer();
clock.connect(document);
const AIM_LAYER = 6; // things you can aim at that are drawn some other way (instanced)
const raycaster = new THREE.Raycaster(); raycaster.layers.enable(AIM_LAYER);
const pointer = new THREE.Vector2(0, 0);
const keys = new Set();
const world = new THREE.Group();
scene.add(world);
const physicalButtons = [];
const colliders = [];

// Game state
let target = null, terminalActive = false, checkedIn = false, typedSeat = '', retryAt = 0, retrySecondsShown = 0;
let agentLines = ['Gate 03 · V-312', 'Speak to me to board.'];
let inspecting = null, pendingReveal = false; // the item held up; the gate doors waiting for the new pass to be put away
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
  screenBlack: material('#050608', 0.2, 0.3), wood: material('#9b7653', 0.55, 0), stool: material('#22335a', 0.5, 0.1),
  uniform: material('#13294f', 0.6, 0.05), shirt: material('#eef1f4', 0.7, 0), skin: material('#c99a76', 0.7, 0), amber: material('#f3b234', 0.4, 0.1),
  apron: material('#a4aaa9', 0.9, 0), grass: material('#667e4f', 0.95, 0),
  fuselage: new THREE.MeshPhysicalMaterial({ color: '#f4f6f9', roughness: 0.28, metalness: 0.16, clearcoat: 0.85, clearcoatRoughness: 0.16 }),
  tail: new THREE.MeshPhysicalMaterial({ color: '#1b5ac7', roughness: 0.28, metalness: 0.2, clearcoat: 0.88, clearcoatRoughness: 0.15 }),
  gray: material('#c3c7c8', 0.55, 0.24), suitcaseNavy: material('#2b3a5e', 0.32, 0.05),
  suitcaseRed: material('#b0332c', 0.32, 0.05), rubber: material('#141517', 0.85, 0), paper: material('#f4efe3', 0.8, 0),
  glass: new THREE.MeshPhysicalMaterial({ color: '#c8e1f0', roughness: 0.04, metalness: 0.08, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.4, transmission: 0, transparent: true, opacity: 0.14, depthWrite: false }),
};

// Realistic luggage models (see luggage.js), shared by the gate, the cabin bin and the apron
const LUG = createLuggage(renderer);
// One bag in a pose ('upright' | 'back' | 'side'), resting on `pos`, turned by rotY. Variety comes from `i`.
function luggagePiece(parent, i, pos, rotY = 0, pose = 'back', opts = {}) {
  const kinds = [['spinner', { w: 0.46, h: 0.6, d: 0.27 }], ['soft', { w: 0.44, h: 0.58, d: 0.28 }], ['spinner', {}], ['duffel', {}], ['soft', {}]];
  const [type, size] = opts.type ? [opts.type, {}] : kinds[i % kinds.length];
  const b = LUG.posed(type, { name: 'Bag', color: LUGGAGE_COLOURS[(i * 7 + 3) % LUGGAGE_COLOURS.length], ...size, ...opts }, type === 'duffel' ? 'upright' : pose);
  b.position.set(...pos); b.rotation.y = rotY; parent.add(b);
  return b;
}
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
  return mesh(new RoundedBoxGeometry(size[0], size[1], size[2], 2, Math.min(radius, Math.min(...size) / 2 - 0.001)), mat, pos, name, parent);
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
// `note` files it in M. Vale's journal once read: a DOCS key (story/content.js) or { id, cat, title, where }.
// How tall an item is when you hold it up: [share of the window's height, least pixels it stays readable at]. Keyed by journal
// id or document style, and kept on the texture (or held model) as .held. Anything not listed is a full page and fills the space.
const HELD = {
  pass: [0.38, 270], tag: [0.3, 210], sticker: [0.28, 180], display: [0.4, 240], receipt: [0.56, 390], note: [0.48, 320],
  ramp: [0.5, 300], binlock: [0.46, 300], kit: [0.44, 280], travelnotes: [0.52, 340], menu: [0.52, 340], magazine: [0.56, 360],
  ruiz: [0.5, 320], phone: [0.62, 405], safetyCard: [0.5, 340], cleanCard: [0.5, 340], transcript: [0.6, 390], valecase: [0.6, 380], okafor: [0.6, 380],
};
function clue(obj, closeup, label, note) { closeup.held ||= HELD[note?.id?.split('-')[0] || note]; obj.userData.kind = 'clue'; obj.userData.closeup = closeup; obj.userData.label = label; obj.userData.note = note; return obj; }
// Story documents (story/documents.js): one texture per document, drawn once
const DOC_TEX = {};
function docTex(id) {
  if (DOC_TEX[id]) return DOC_TEX[id];
  const c = renderDocument(DOCS[id].spec), t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); t.userData.aspect = c.width / c.height; t.held = HELD[DOCS[id].spec.style];
  return (DOC_TEX[id] = t);
}
// File a document in the journal. note: a DOCS key or { id, cat, title, where }; tex: the texture whose canvas it shows.
function keep(note, tex) {
  if (!note) return false;
  const d = typeof note === 'string' ? { id: note, ...DOCS[note] } : note;
  const t = tex || docTex(d.id);
  return journal.add(d.id || d.title, { cat: d.cat, title: d.title, where: d.where, canvas: t.image, silent: d.silent, open: () => takeOut(t) });
}
// Printed matter lying in the world (labels, covers, pages): lit like paper, so it sits in the scene instead of glowing
function printed(name, pos, size, texture, rot = [0, 0, 0], parent = world) {
  const m = plane(name, pos, size, texture, rot, parent);
  m.material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.82, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.receiveShadow = true; m.userData.noBatch = true;
  return m;
}
// A story document lying in the world: a thin sheet that reads as `id` when you look at it
function docSheet(id, pos, size, rot, label) {
  const t = docTex(id), m = plane(DOCS[id].title, pos, size, t, rot);
  m.material = new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.userData.noBatch = true;
  return clue(m, t, label, id);
}
// A remark: no pop-up card. Trying the thing plays a sound and a short subtitle (a spoken line or your own thought).
function remark(obj, label, line, sound) { obj.userData.kind = 'remark'; obj.userData.label = label; obj.userData.line = line; obj.userData.sound = sound; return obj; }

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
// A traditional two-part boarding pass: blue header band with a plane, barcode, passenger / flight / date / seat,
// a big FROM ✈ TO line, gate and boarding time, and a perforated stub on the right over a faint world map
function passPlane(g, x, y, s, color) {
  g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = color; g.beginPath();
  g.moveTo(30, 0); g.quadraticCurveTo(34, -4, 30, -5); g.lineTo(6, -5); g.lineTo(-8, -26); g.lineTo(-15, -26); g.lineTo(-6, -5);
  g.lineTo(-22, -5); g.lineTo(-28, -13); g.lineTo(-33, -13); g.lineTo(-29, 0); g.lineTo(-33, 13); g.lineTo(-28, 13); g.lineTo(-22, 5);
  g.lineTo(-6, 5); g.lineTo(-15, 26); g.lineTo(-8, 26); g.lineTo(6, 5); g.lineTo(30, 5); g.quadraticCurveTo(34, 4, 30, 0); g.fill(); g.restore();
}
function passBarcode(g, x, y, w, h, seed, vertical = false) {
  let p = 0, i = 0; g.fillStyle = '#16191d';
  while (p < (vertical ? h : w)) { const b = 2 + ((i * 7 + seed.charCodeAt(i % seed.length)) % 4) * 1.6; if (i % 2 === 0) vertical ? g.fillRect(x, y + p, w, b) : g.fillRect(x + p, y, b, h); p += b + 2.4; i++; }
}
function drawBoardingPass(g, W, H, p) {
  const blue = '#1f5fbf', navy = '#13294f', ink = '#1b2430', label = '#6b7685', stubX = Math.round(W * 0.7), R = 26, band = 88;
  g.clearRect(0, 0, W, H);
  const card = (x0, x1, rl, rr) => g.roundRect(x0, 0, x1 - x0, H, [rl, rr, rr, rl]);
  g.save(); g.beginPath(); card(0, stubX - 5, R, 8); card(stubX + 5, W, 8, R); g.clip();
  g.fillStyle = '#eef1f5'; g.fillRect(0, 0, W, H);
  // faint world map
  g.fillStyle = 'rgba(150,165,185,.12)';
  for (const [x, y, rx, ry, r] of [[0.22, 0.42, 0.1, 0.12, 0.3], [0.27, 0.7, 0.05, 0.13, -0.2], [0.47, 0.38, 0.07, 0.08, 0], [0.5, 0.65, 0.06, 0.14, 0.1], [0.66, 0.42, 0.13, 0.1, 0], [0.78, 0.72, 0.05, 0.05, 0], [0.86, 0.48, 0.06, 0.1, 0.4]])
    { g.beginPath(); g.ellipse(x * W, y * H, rx * W, ry * H, r, 0, Math.PI * 2); g.fill(); }
  // header and footer bands
  g.fillStyle = blue; g.fillRect(0, 0, W, band); g.fillRect(0, H - 44, W, 44);
  g.fillStyle = '#f3b234'; g.fillRect(0, band, W, 5);
  passPlane(g, 70, band / 2, 1.05, '#ffffff');
  g.fillStyle = '#ffffff'; g.font = '800 34px "Segoe UI", Arial, sans-serif'; g.fillText('BOARDING PASS', 130, band / 2 + 12);
  g.font = '700 22px "Segoe UI", Arial, sans-serif'; g.textAlign = 'right'; g.fillText('V-AIR', stubX - 30, band / 2 + 9); g.textAlign = 'left';
  g.font = '800 26px "Segoe UI", Arial, sans-serif'; g.fillText('BOARDING PASS', stubX + 30, band / 2 + 10);
  g.restore();
  // perforation
  g.fillStyle = '#ffffff'; for (let y = 6; y < H; y += 16) g.fillRect(stubX - 1.5, y, 3, 8);
  // main part
  passBarcode(g, 34, band + 34, 64, H - band - 110, p.name + p.flight, true);
  const field = (x, y, k, v, vColor = ink, size = 26) => { g.fillStyle = label; g.font = '600 15px "Segoe UI", Arial, sans-serif'; g.fillText(k, x, y); g.fillStyle = vColor; g.font = `700 ${size}px "Segoe UI", Arial, sans-serif`; g.fillText(v, x, y + size + 6); };
  const seatTxt = p.seat || '____', seatCol = p.seat ? ink : '#b07a22';
  const cx = 130, colW = (stubX - 40 - cx) / 4;
  field(cx, band + 40, 'PASSENGER', p.name); field(cx + colW * 1.25, band + 40, 'FLIGHT', p.flight); field(cx + colW * 2.2, band + 40, 'DATE', p.date); field(cx + colW * 3.1, band + 40, 'SEAT', seatTxt, seatCol);
  g.fillStyle = ink; g.font = '800 46px "Segoe UI", Arial, sans-serif'; g.fillText(p.from[0], cx, band + 168);
  const fw = g.measureText(p.from[0]).width; passPlane(g, cx + fw + 62, band + 152, 1.25, ink);
  g.fillText(p.to[0], cx + fw + 124, band + 168);
  g.fillStyle = label; g.font = '600 16px "Segoe UI", Arial, sans-serif'; g.fillText(p.from[1], cx, band + 192); g.fillText(p.to[1], cx + fw + 124, band + 192);
  field(cx, band + 232, 'GATE', p.gate, blue); field(cx + colW * 1.0, band + 232, 'BOARDING', p.boarding, blue); field(cx + colW * 2.2, band + 232, 'CLASS', p.cabin, blue, 22);
  // stub
  const sx = stubX + 30;
  g.fillStyle = ink; g.font = '700 21px "Segoe UI", Arial, sans-serif';
  g.fillText(p.name, sx, band + 46); g.font = '600 18px "Segoe UI", Arial, sans-serif';
  g.fillText(`FROM: ${p.from[1].toUpperCase()}`, sx, band + 76); g.fillText(`TO: ${p.to[1].toUpperCase()}`, sx, band + 102);
  const sw = (W - sx - 26) / 2;
  field(sx, band + 140, 'SEAT', seatTxt, seatCol, 24); field(sx + sw, band + 140, 'BOARDING', p.boarding, ink, 24);
  passBarcode(g, sx, H - 44 - 86, W - sx - 30, 62, p.flight + p.name);
  // footer note
  if (p.footer) { g.fillStyle = 'rgba(255,255,255,.85)'; g.font = '600 15px "DM Mono", monospace'; g.fillText(p.footer, 30, H - 16); }
}
function boardingPassTexture(p) { return Object.assign(canvasTexture((g, w, h) => drawBoardingPass(g, w, h, p), 1100, 500), { held: HELD.pass }); }
function ticketTexture(seat) {
  return boardingPassTexture({ name: 'M. VALE', flight: 'V-312', date: '18 DEC', seat, from: ['YYZ', 'Toronto'], to: ['HND', 'Tokyo'], gate: '03', boarding: '20:10', cabin: 'BUSINESS' });
}

// Picture-only sticker: one bold aircraft window, as a modern die-cut vinyl sticker (flat colours, white cut line)
const windowStickerTexture = canvasTexture((g, w, h) => {
  const cx = w / 2, win = (pad) => { g.beginPath(); g.roundRect(cx - 200 - pad, 80 - pad, 400 + pad * 2, 600 + pad * 2, 200 + pad); };
  g.save(); g.shadowColor = 'rgba(0,0,0,.28)'; g.shadowBlur = 18; g.shadowOffsetY = 6; g.fillStyle = '#ffffff'; win(34); g.fill(); g.restore(); // die-cut border
  g.fillStyle = '#e9edf3'; win(0); g.fill(); // window surround
  const sky = g.createLinearGradient(0, 130, 0, 630); sky.addColorStop(0, '#ff8a5c'); sky.addColorStop(0.55, '#ffc46b'); sky.addColorStop(1, '#ffe2a6');
  g.save(); g.beginPath(); g.roundRect(cx - 150, 130, 300, 500, 150); g.clip();
  g.fillStyle = sky; g.fillRect(cx - 150, 130, 300, 500);
  g.fillStyle = '#fff3d6'; g.beginPath(); g.arc(cx + 50, 400, 56, 0, Math.PI * 2); g.fill(); // low sun
  g.fillStyle = '#ffffff'; for (const [x, y, r] of [[-90, 520, 70], [-20, 540, 80], [70, 530, 70], [140, 545, 60]]) { g.beginPath(); g.arc(cx + x, y, r, 0, Math.PI * 2); g.fill(); } // cloud deck
  g.fillStyle = '#ffffff'; g.fillRect(cx - 150, 545, 300, 100);
  g.fillStyle = '#1f3f7a'; g.beginPath(); g.moveTo(cx - 150, 470); g.lineTo(cx + 40, 500); g.lineTo(cx + 60, 516); g.lineTo(cx - 150, 512); g.closePath(); g.fill(); // wing
  g.fillStyle = 'rgba(255,255,255,.95)'; g.fillRect(cx - 150, 130, 300, 70); // blind, pulled a little down
  g.fillStyle = '#d5dbe4'; g.fillRect(cx - 150, 196, 300, 6);
  g.restore();
  g.strokeStyle = '#c9d1dc'; g.lineWidth = 6; g.beginPath(); g.roundRect(cx - 150, 130, 300, 500, 150); g.stroke();
  g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.ellipse(cx - 120, 300, 18, 120, 0.15, 0, Math.PI * 2); g.fill(); // gloss
}, 760, 760);

function seatChartTexture() {
  return canvasTexture((g, w, h) => {
    g.fillStyle = '#f7f8f6'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#132c5a'; g.fillRect(0, 0, w, 140);
    g.fillStyle = '#ffffff'; g.font = '700 54px "Segoe UI", Arial, sans-serif'; g.fillText('V-312  SEAT MAP', 52, 90);
    g.fillStyle = '#f3b234'; g.font = '600 26px "Segoe UI", Arial, sans-serif'; g.fillText('GATE 03 · LIVE AVAILABILITY', 54, 126);
    g.font = '24px "Segoe UI", Arial, sans-serif';
    g.fillStyle = '#2bb3a7'; g.fillRect(620, 160, 34, 26); g.fillStyle = '#1d3438'; g.fillText('OPEN', 662, 182);
    g.fillStyle = '#9aa3a6'; g.fillRect(770, 160, 34, 26); g.fillStyle = '#1d3438'; g.fillText('TAKEN', 812, 182);
    const rowH = 36, seatW = 66, seatH = 27;
    let y = 198;
    const lav = (x0, x1) => {
      g.fillStyle = '#e2bd6b'; g.fillRect(x0, y, x1 - x0, seatH);
      g.fillStyle = '#3d2c10'; g.font = '700 20px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.fillText('LAVATORY', (x0 + x1) / 2, y + 21); g.textAlign = 'left';
      y += rowH;
    };
    for (const cabin of CABINS) {
      const letters = cabin.letters.split('');
      const xs = {}; let x = 150;
      for (const L of letters) { xs[L] = x; x += seatW + 12; if (cabin.aisleAfter.includes(L)) x += 50; }
      const xEnd = x - 12;
      g.fillStyle = '#132c5a'; g.font = '700 28px "Segoe UI", Arial, sans-serif'; g.fillText(cabin.name.toUpperCase(), 52, y + 23);
      g.font = '22px "Segoe UI", Arial, sans-serif'; g.fillStyle = '#4a6064';
      g.fillText(`WINDOW SEATS: ${cabin.windows.split('').join(' + ')}`, 330 + (letters.length > 4 ? 170 : 0), y + 23);
      y += rowH - 2;
      g.font = '700 22px "Segoe UI", Arial, sans-serif'; g.fillStyle = '#132c5a';
      for (const L of letters) g.fillText(L, xs[L] + 25, y + 20);
      y += rowH - 10;
      if (cabin.lavBefore) lav(150, xEnd);
      for (const row of cabin.rows) {
        g.fillStyle = '#132c5a'; g.font = '700 23px "Segoe UI", Arial, sans-serif'; g.fillText(String(row), 78, y + 21);
        for (const L of letters) {
          const taken = isTaken(cabin, row, L);
          g.fillStyle = taken ? '#9aa3a6' : '#2bb3a7'; g.beginPath(); g.roundRect(xs[L], y, seatW, seatH, 6); g.fill();
          g.fillStyle = taken ? '#eef0f0' : '#06302d'; g.font = '600 18px "Segoe UI", Arial, sans-serif';
          g.fillText(taken ? 'X' : `${row}${L}`, xs[L] + (taken ? 27 : 12), y + 20);
        }
        y += rowH;
      }
      if (cabin.lavAfter) lav(150, xEnd);
      y += 14;
    }
    g.fillStyle = '#4a6064'; g.font = '22px "Segoe UI", Arial, sans-serif'; g.fillText('FRONT OF AIRCRAFT AT TOP  ·  FACING FORWARD: A IS LEFT, D / G IS RIGHT', 52, h - 30);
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
  front: -31, back: 23.9, mainBack: 23.9, salonBack: 15, cockpitWall: -27.5, upperFront: -31,
  rowZ(row) {
    if (row <= 7) return WIN_Z0 + 0.1 + (row - 1) * 2 * WIN_PITCH;
    if (row <= 14) return -1.85 + (row - 10) * 1.1;
    // Aft Economy cabin with two extra-legroom emergency exit rows:
    // Exit Door Pair 1 (z = 6.30) -> Row 15 (7.15); regular Rows 16-17 (8.25, 9.35);
    // Exit Door Pair 2 (z = 10.30) -> Row 18 (10.97) and Row 19 (12.00), which ends just ahead of doors 4L/4R
    return [7.15, 8.25, 9.35, 10.97, 12.00][row - 15];
  }, // Economy: 1.1 m pitch so you can walk between rows
  ecoBins: [[-2.3, 2.95], [6.74, 12.28]], // the overhead bins of the two Economy sections (z), covering every row and its signs
  // seat centre x by letter, relative to the centreline; window seats sit against the wall
  business: { A: -3.15, B: -0.7, C: 0.7, D: 3.15 }, // 1-2-1 pods: aisles run from |x| 1.25 to 2.5
  economy: { A: -3.28, B: -2.76, C: -0.52, D: 0, E: 0.52, F: 2.76, G: 3.28 }, // 2-3-2 with generous 1.74 m aisles matching Business/galley lanes
  aisle: 1.85, // half-width of the aisle (edge of the seat blocks and overhead bins)
  // staircase to the upper deck, in the centre between the two halves of Business: foot forward (z0), top aft (z1)
  stair: { x0: -0.55, x1: 0.55, z0: -21.50, z1: -17.30 },
  // crew ladder replacing the port forward lavatory: foot inside the crew door (x1), climbs sideways toward the port wall (x0) into the enclosed Crew Rest room
  crewStair: { x0: -2.20, x1: -0.96, z0: -26.62, z1: -25.56 },
  // rear crew stairs: a spiral in a closed shaft (half-width `half`) near the tail, as on the A380. The door faces forward on both
  // decks; `gap` is half the angle left without steps, where you stand to go in and out. Both doors stay locked (LOCKS.aftStair).
  aftStair: { z: 21.5, r0: 0.1, r1: 1.2, half: 1.3, gap: 0.61 },
  // Space kept clear under the main deck for the aft cargo hold: 1.82 m high, 3.6 m wide at the floor, behind the wheel bays and in
  // line with the aft cargo door (see HOLD). Nothing is built there yet; keep anything on the main deck above `ceil`.
  cargoHold: { z0: 9.5, z1: 23.5, floor: -1.97, ceil: -0.15, half: 1.8 },
};
// Forward lavatories, one each side of the short hallway to the flight deck door (inner walls at |x| = inner)
const FWD_LAV = { z0: CABIN.cockpitWall + 0.04, z1: -25.4, inner: 0.8 };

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
  box('Back wall left', [6.8, H, 0.28], [-4.6, H / 2, -10], M.offwhite);
  box('Back wall right', [6.8, H, 0.28], [4.6, H / 2, -10], M.offwhite);
  box('Back wall lintel', [2.4, H - 2.6, 0.28], [0, 2.6 + (H - 2.6) / 2, -10], M.offwhite);

  // Back-of-gate wall with a large glazed double door looking out into Concourse C (player stays in Gate 03)
  {
    const wz = 10, doorW = 3.6, doorH = 2.7, transH = 3.45, half = doorW / 2;
    const sideW = (16 - doorW) / 2; // 6.2m each side
    box('Front wall left', [sideW, H, 0.28], [-half - sideW / 2, H / 2, wz], M.offwhite);
    box('Front wall right', [sideW, H, 0.28], [half + sideW / 2, H / 2, wz], M.offwhite);
    box('Front wall lintel', [doorW, H - transH, 0.28], [0, transH + (H - transH) / 2, wz], M.offwhite);
    box('Skirting front left', [sideW, 0.1, 0.02], [-half - sideW / 2, 0.05, wz - 0.15], M.steel, { cast: false });
    box('Skirting front right', [sideW, 0.1, 0.02], [half + sideW / 2, 0.05, wz - 0.15], M.steel, { cast: false });

    // Brushed aluminum doorway frame & transom
    const frameMat = M.mullion;
    box('Door jamb left', [0.1, transH, 0.34], [-half - 0.02, transH / 2, wz], frameMat, { cast: false });
    box('Door jamb right', [0.1, transH, 0.34], [half + 0.02, transH / 2, wz], frameMat, { cast: false });
    box('Door transom bar', [doorW + 0.12, 0.09, 0.34], [0, doorH + 0.045, wz], frameMat, { cast: false });
    box('Door header frame', [doorW + 0.16, 0.1, 0.36], [0, transH + 0.02, wz], frameMat, { cast: false });
    box('Door threshold', [doorW + 0.1, 0.014, 0.42], [0, 0.007, wz], M.steel, { cast: false });

    // Clear low-iron glass so the continuing concourse shows cleanly through the doorway
    const doorGlass = new THREE.MeshStandardMaterial({
      color: '#d4e4f0', transparent: true, opacity: 0.14, roughness: 0.06, metalness: 0.08, depthWrite: false,
    });
    const transGlass = box('Door transom glass', [doorW - 0.04, transH - doorH - 0.09, 0.025], [0, doorH + 0.09 + (transH - doorH - 0.09) / 2, wz], doorGlass, { cast: false });
    transGlass.receiveShadow = false;
    box('Door transom mullion', [0.05, transH - doorH - 0.09, 0.08], [0, doorH + 0.09 + (transH - doorH - 0.09) / 2, wz], frameMat, { cast: false });

    // Double glass door leaves (stiles, rails, kickplates, manifestation dots, pull handles)
    for (const s of [-1, 1]) {
      const leafW = half - 0.03, cx = s * (half / 2 + 0.01);
      const pane = box('Concourse door glass', [leafW - 0.12, doorH - 0.34, 0.025], [cx, 0.22 + (doorH - 0.34) / 2, wz], doorGlass, { cast: false });
      pane.receiveShadow = false;
      box('Door bottom rail', [leafW, 0.22, 0.055], [cx, 0.11, wz], frameMat, { cast: false });
      box('Door kickplate', [leafW - 0.04, 0.18, 0.065], [cx, 0.09, wz], M.steel, { cast: false });
      box('Door top rail', [leafW, 0.11, 0.055], [cx, doorH - 0.055, wz], frameMat, { cast: false });
      box('Door outer stile', [0.075, doorH, 0.055], [cx + s * (leafW / 2 - 0.038), doorH / 2, wz], frameMat, { cast: false });
      box('Door inner stile', [0.055, doorH, 0.055], [cx - s * (leafW / 2 - 0.028), doorH / 2, wz], frameMat, { cast: false });
      // Subtle frosted safety manifestation stripe across mid-height
      box('Door safety stripe', [leafW - 0.14, 0.045, 0.032], [cx, 1.16, wz], new THREE.MeshStandardMaterial({ color: '#eef4f8', transparent: true, opacity: 0.42, roughness: 0.55 }), { cast: false });
      // Vertical brushed-chrome pull handles inside & outside
      const hx = s * 0.16;
      for (const side of [-1, 1]) {
        cylinder('Door handle', 0.014, 0.014, 0.62, [hx, 1.12, wz + side * 0.085], M.chrome, 10);
        for (const hy of [0.86, 1.38]) cylinder('Door handle standoff', 0.01, 0.01, 0.07, [hx, hy, wz + side * 0.048], M.chrome, 8).rotation.x = Math.PI / 2;
      }
    }
    // Center meeting rubber seal & automatic door motion sensor above the doors
    box('Door center seal', [0.028, doorH, 0.06], [0, doorH / 2, wz], M.black, { cast: false });
    rbox('Door motion sensor', [0.34, 0.07, 0.08], [0, doorH + 0.12, wz - 0.14], M.black, 0.01);
    box('Door sensor LED', [0.03, 0.012, 0.01], [0, doorH + 0.12, wz - 0.182], new THREE.MeshStandardMaterial({ color: '#45d48a', emissive: '#2bbf74', emissiveIntensity: 1.1 }), { cast: false });

    // Overhead illuminated sign facing into Gate 03
    rbox('Concourse door sign housing', [2.8, 0.4, 0.09], [0, 3.74, wz - 0.18], material('#0c1d3d', 0.4, 0.2), 0.02);
    plane('Concourse door sign', [0, 3.74, wz - 0.23], [2.66, 0.3], canvasTexture((g, w, h) => {
      g.fillStyle = '#0c1d3d'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#2ecc71'; g.fillRect(0, 0, 18, h);
      g.fillStyle = '#ffffff'; g.font = '700 48px "Segoe UI", Arial, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillText('CONCOURSE C', 42, h / 2 + 1);
      g.textAlign = 'right'; g.fillStyle = '#f3b234'; g.font = '600 40px "Segoe UI", Arial, sans-serif';
      g.fillText('GATES 04–08 · EXIT', w - 34, h / 2 + 1);
    }, 1024, 116), [0, Math.PI, 0]);

    // Entry floor mat inside the glass double door
    rbox('Door mat frame', [3.3, 0.014, 1.32], [0, 0.007, 9.14], material('#3a3e44', 0.85, 0.1), 0.008);
    plane('Door mat', [0, 0.016, 9.14], [3.16, 1.18], canvasTexture((g, w, h) => {
      g.fillStyle = '#272b31'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#333840'; for (let y = 0; y < h; y += 10) g.fillRect(0, y, w, 4);
      g.fillStyle = 'rgba(255,255,255,0.03)'; for (let x = 0; x < w; x += 28) g.fillRect(x, 0, 2, h);
    }, 512, 200), [-Math.PI / 2, 0, 0]);

    // Door-side accessibility push plate + fire extinguisher & AED cabinets
    rbox('Door push plate', [0.16, 0.16, 0.03], [-2.28, 1.08, wz - 0.15], M.steel, 0.01);
    plane('Door push icon', [-2.28, 1.08, wz - 0.168], [0.13, 0.13], canvasTexture((g, w, h) => {
      g.fillStyle = '#1f5fbf'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffffff'; g.font = '700 32px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('PRESS', w / 2, h * 0.38); g.fillText('TO OPEN', w / 2, h * 0.65);
    }, 160, 160), [0, Math.PI, 0]);

    // Fire extinguisher recessed cabinet (right of door)
    rbox('Extinguisher cabinet', [0.4, 0.78, 0.14], [2.55, 1.02, wz - 0.18], material('#b3261e', 0.4, 0.15), 0.02);
    plane('Extinguisher glass', [2.55, 1.02, wz - 0.255], [0.28, 0.62], canvasTexture((g, w, h) => {
      g.fillStyle = '#2b1210'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#d1342a'; g.beginPath(); g.roundRect(w * 0.32, h * 0.28, w * 0.36, h * 0.56, 22); g.fill();
      g.fillStyle = '#202429'; g.fillRect(w * 0.42, h * 0.18, w * 0.16, h * 0.1);
      g.fillStyle = '#ffffff'; g.font = '700 22px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.fillText('FIRE', w / 2, h * 0.12);
    }, 160, 340), [0, Math.PI, 0]);

    // AED defibrillator cabinet (next to extinguisher)
    rbox('AED cabinet', [0.42, 0.44, 0.14], [3.22, 1.38, wz - 0.18], material('#f4f6f5', 0.35, 0.1), 0.02);
    plane('AED face', [3.22, 1.38, wz - 0.255], [0.34, 0.36], canvasTexture((g, w, h) => {
      g.fillStyle = '#1b8a4e'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffffff'; g.font = '800 68px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('AED', w / 2, h * 0.38);
      g.strokeStyle = '#ffffff'; g.lineWidth = 10; g.beginPath();
      g.moveTo(w * 0.16, h * 0.72); g.lineTo(w * 0.38, h * 0.72); g.lineTo(w * 0.46, h * 0.56); g.lineTo(w * 0.55, h * 0.84); g.lineTo(w * 0.63, h * 0.72); g.lineTo(w * 0.84, h * 0.72); g.stroke();
    }, 200, 210), [0, Math.PI, 0]);

    // Continuing Concourse C extension (z = 10..44) visible right through the glass door
    const extLen = 34, extZ = 10 + extLen / 2;
    box('Concourse floor ext', [16, 0.2, extLen], [0, -0.1, extZ], M.terrazzo, { cast: false });
    box('Concourse ceiling ext', [16, 0.2, extLen], [0, H + 0.1, extZ], M.ceiling, { cast: false });
    for (let x = -6.5; x <= 7; x += 1.5) box('Concourse LED ext', [0.06, 0.03, extLen - 1.5], [x, H - 0.01, extZ], M.led, { cast: false });
    box('Concourse right wall ext', [0.28, H, extLen], [8, H / 2, extZ], M.offwhite, { cast: false });
    box('Concourse skirting right ext', [0.02, 0.1, extLen], [7.85, 0.05, extZ], M.steel, { cast: false });
    // Continuing left curtain wall glazing & mullions
    const glassExt = box('Concourse glass ext', [0.04, H, extLen], [-8, H / 2, extZ], M.glass, { cast: false });
    glassExt.receiveShadow = false;
    for (let z = 12; z <= 44.01; z += 2) box('Concourse mullion ext', [0.12, H, 0.08], [-7.98, H / 2, z], M.mullion, { cast: false });
    for (const y of [0.05, 3.2, H - 0.05]) box('Concourse transom ext', [0.12, 0.08, extLen], [-7.98, y, extZ], M.mullion, { cast: false });
    // Continuing window-line columns
    for (const z of [14, 23, 32, 41]) {
      cylinder('Concourse column ext', 0.42, 0.42, H, [-6.6, H / 2, z], M.white, 24);
      cylinder('Concourse column base ext', 0.44, 0.44, 0.12, [-6.6, 0.06, z], M.steel, 24);
    }
    // Continuing wood slat feature wall & distant lit café/retail alcove
    for (let z = 11.4; z <= 21.0; z += 0.32) box('Concourse slat ext', [0.04, 3.4, 0.12], [7.84, 1.9, z], M.wood, { cast: false });
    box('Concourse cafe fascia', [0.9, 0.65, 9.0], [7.45, 3.15, 27.5], material('#13294f', 0.55, 0.1), { cast: false });
    box('Concourse cafe glow', [0.08, 2.3, 8.2], [7.82, 1.5, 27.5], new THREE.MeshStandardMaterial({ color: '#ffecd0', emissive: '#ffcf8f', emissiveIntensity: 0.7, roughness: 0.6 }), { cast: false });
    plane('Concourse cafe sign', [6.98, 3.15, 27.5], [4.2, 0.46], canvasTexture((g, w, h) => {
      g.fillStyle = '#13294f'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#f3b234'; g.font = '700 84px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('CAFE  ·  NEWS  ·  LOUNGE', w / 2, h / 2);
    }, 1024, 112), [0, -Math.PI / 2, 0]);
    // Distant Gate 04 & Gate 05 wall signs
    for (const [gz, label, dest] of [[15.5, 'GATE 04', 'REYKJAVIK · 21:05'], [37.5, 'GATE 05', 'LISBON · 21:20']]) {
      rbox('Distant gate housing', [0.08, 0.9, 2.2], [7.8, 2.55, gz], M.black, 0.02);
      plane('Distant gate sign', [7.74, 2.55, gz], [2.05, 0.78], canvasTexture((g, w, h) => {
        g.fillStyle = '#0c1d3d'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#f3b234'; g.font = '700 96px "Segoe UI", Arial, sans-serif'; g.fillText(label, 38, 120);
        g.fillStyle = '#dce7f5'; g.font = '500 44px "Segoe UI", Arial, sans-serif'; g.fillText(dest, 40, 200);
      }, 640, 240), [0, -Math.PI / 2, 0]);
    }
    // Overhead directional sign hanging in the concourse, facing back toward Gate 03
    for (const sx of [-1.8, 1.8]) cylinder('Wayfind rod', 0.02, 0.02, 0.52, [sx, H - 0.26, 13.8], M.steel, 8);
    rbox('Wayfind housing', [4.8, 0.56, 0.14], [0, H - 0.72, 13.8], material('#0c1d3d', 0.4, 0.2), 0.02);
    plane('Wayfind face', [0, H - 0.72, 13.725], [4.6, 0.44], canvasTexture((g, w, h) => {
      g.fillStyle = '#0c1d3d'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#f3b234'; g.fillRect(0, 0, 20, h);
      g.fillStyle = '#ffffff'; g.font = '700 58px "Segoe UI", Arial, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillText('← GATE 03', 44, h / 2);
      g.textAlign = 'center'; g.fillStyle = '#b9cce6'; g.font = '600 44px "Segoe UI", Arial, sans-serif';
      g.fillText('CAFÉ · LOUNGE', w / 2 + 10, h / 2);
      g.textAlign = 'right'; g.fillStyle = '#f3b234'; g.font = '700 58px "Segoe UI", Arial, sans-serif';
      g.fillText('GATES 04 – 08 →', w - 40, h / 2);
    }, 1280, 128), [0, Math.PI, 0]);
    // Distant decorative seating banks in the concourse (no colliders needed)
    for (const [bx, bz] of [[-4.2, 16.5], [1.2, 16.5], [-4.2, 24.5], [1.2, 24.5], [-4.2, 33.0]]) {
      const seatM = M.seatBlue, frameM = M.steel;
      box('Ext seat beam', [3.2, 0.08, 0.12], [bx + 1.4, 0.36, bz], frameM, { cast: false });
      box('Ext seat row', [3.2, 0.08, 0.48], [bx + 1.4, 0.46, bz - 0.05], seatM, { cast: false });
      box('Ext seat back', [3.2, 0.56, 0.08], [bx + 1.4, 0.78, bz + 0.22], seatM, { cast: false });
    }
    // Far bright atrium wall so the terminal recedes naturally into daylight/interior depth
    box('Concourse far wall', [16, H, 0.3], [0, H / 2, 44], material('#dbe4ec', 0.85, 0), { cast: false });
    box('Concourse far glass', [11, H - 0.7, 0.08], [-1.0, (H - 0.7) / 2 + 0.1, 43.82], new THREE.MeshStandardMaterial({ color: '#bfd2e4', emissive: '#9dbbd8', emissiveIntensity: 0.42, roughness: 0.2 }), { cast: false });
    for (let x = -6; x <= 4.01; x += 2) box('Concourse far mullion', [0.09, H - 0.7, 0.1], [x, (H - 0.7) / 2 + 0.1, 43.78], M.mullion, { cast: false });
    // Soft fill lights down the concourse extension (managed by the fixed-size dynamic light pool)
    for (const lz of [17, 29]) { const l = new THREE.PointLight('#f5f1ea', 12, 24, 1.5); l.position.set(1.5, 3.6, lz); world.add(l); TERMINAL_LIGHTS.push(l); }
  }

  // Floor-to-ceiling curtain wall on the left
  const glass = box('Curtain wall glass', [0.04, H, 20], [-8, H / 2, 0], M.glass, { cast: false });
  glass.receiveShadow = false;
  for (let z = -10; z <= 10.01; z += 2) box('Mullion', [0.12, H, 0.08], [-7.98, H / 2, z], M.mullion);
  for (const y of [0.05, 3.2, H - 0.05]) box('Transom', [0.12, 0.08, 20], [-7.98, y, 0], M.mullion);

  // Finishes: ceiling panel joints between the LED runs, brushed steel skirting, and steel bases on the columns
  {
    const list = [], unit = new THREE.BoxGeometry(1, 1, 1), m4 = (x, y, z, sx, sy, sz) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
    for (let z = -7.6; z <= 43.0; z += 1.2) list.push(m4(0, H - 0.004, z, 16, 0.006, 0.012));
    const joints = mesh(mergeGeometries(list.map(m => unit.clone().applyMatrix4(m))), material('#cfd2cf', 0.8, 0), [0, 0, 0], 'Ceiling joints'); joints.castShadow = false;
    box('Skirting right', [0.02, 0.1, 20], [7.85, 0.05, 0], M.steel, { cast: false });
    for (const x of [-4.6, 4.6]) box('Skirting back', [6.8, 0.1, 0.02], [x, 0.05, -9.85], M.steel, { cast: false });
    for (const z of [-5.0, 4.0]) cylinder('Column base', 0.44, 0.44, 0.12, [-6.6, 0.06, z], M.steel, 40);
  }
  // Round white columns along the window line
  for (const z of [-5.0, 4.0]) {
    cylinder('Column', 0.42, 0.42, H, [-6.6, H / 2, z], M.white, 40);
    block(-7.05, -6.15, z - 0.45, z + 0.45);
  }
}

// ---------------------------------------------------------------------------
// Aircraft exterior: smooth lathed nose and tail, painted belly and cheatline, rounded windows, swept wings.
// ---------------------------------------------------------------------------
// Fuselage paint: white body, navy belly and a V-Air blue cheatline, painted by world height so every piece matches.
function liveryMaterial(opts = {}) { // opts.fade = [d0, d1]: bands fade out between local depths d0 and d1 (the nose)
  const skin = SURFACES.aircraftSkin('#f6f8fb');
  const m = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    map: skin.map,
    roughnessMap: skin.roughnessMap,
    normalMap: skin.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 1.0,
    metalness: 0.18,
    clearcoat: 0.92,
    clearcoatRoughness: 0.13,
    envMapIntensity: 1.15,
  });
  m.userData.tiled = true;
  m.userData.tile = 3.2;
  m.customProgramCacheKey = () => 'livery-pbr' + (opts.fade || '');
  m.onBeforeCompile = s => {
    s.uniforms.uInvPlane = { value: AIRCRAFT_INV_MAT };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uInvPlane;\nvarying vec3 vAirPos; varying float vDepth;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAirPos = (uInvPlane * modelMatrix * vec4(transformed, 1.0)).xyz; vDepth = -transformed.z;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAirPos; varying float vDepth;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float keep = ${opts.fade ? `1.0 - smoothstep(${opts.fade[0].toFixed(3)}, ${opts.fade[1].toFixed(3)}, vDepth)` : '1.0'};
        float belly = (1.0 - smoothstep(-0.86, -0.80, vAirPos.y)) * keep;
        float goldPin = smoothstep(-0.79, -0.765, vAirPos.y) * (1.0 - smoothstep(-0.725, -0.70, vAirPos.y)) * keep;
        float cheat = smoothstep(-0.70, -0.66, vAirPos.y) * (1.0 - smoothstep(-0.46, -0.42, vAirPos.y)) * keep;
        float upperPin = smoothstep(-0.42, -0.40, vAirPos.y) * (1.0 - smoothstep(-0.36, -0.34, vAirPos.y)) * keep;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.05, 0.11, 0.25), belly);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.95, 0.68, 0.16), goldPin * 0.92 + upperPin * 0.55);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.04, 0.24, 0.68), cheat);`);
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
const WIN = { w: 0.34, h: 0.5, holeW: 0.38, holeH: 0.54, mainY: 1.4, upperY: AC.upperY + 1.2, rMid: AC.r - 0.05 };
const DOORS_Z = [AC.doorZ, -3.7]; // door positions on both decks and sides; windows skip them
const EXITS_Z = [6.3, 10.3, 17.05]; // main-deck emergency exits EX-1, EX-2 and EX-3, one each side
// A seat's key window is the one just ahead of its row, so it faces the gap you can step into and you look straight out of it.
const keyWindowZ = seat => CABIN.rowZ(+seat.slice(0, -1)) - 0.9;
const WINDOW_Z = [];
for (let k = -13; k <= 48; k++) { const z = +(WIN_Z0 + k * WIN_PITCH).toFixed(3); if ([...DOORS_Z, 13].every(d => Math.abs(z - d) > 0.95)) WINDOW_Z.push(z); } // 13: doors 4L/4R
function hullAngle(y, side, r = WIN.rMid) { const a = Math.asin(THREE.MathUtils.clamp((y - AC.cy) / (r * AC.sy), -1, 1)); return side > 0 ? a : Math.PI - a; }
function hullPoint(r, phi, z) { return new THREE.Vector3(AC.x + r * Math.cos(phi), AC.cy + r * AC.sy * Math.sin(phi), z); }
function hullNormal(phi) { return new THREE.Vector3(Math.cos(phi) / AC.r, Math.sin(phi) / (AC.r * AC.sy), 0).normalize(); }
// Real airliners blank out fuselage windows across enclosed lavatories, crew rest rooms, and galleys so no window is ever cut by a wall or sits behind a mirror/bunk.
function hasWindowAt(side, isUpper, z) {
  if (isUpper) {
    if (z < CABIN.upperFront) return false;
    if (side < 0 && z >= -27.5 && z <= -22.85) return false; // closed-off port Crew Rest room
    if (z >= -10.1 && z <= -6.9) return false; // upper-deck Spa Shower & lavatory
    if (z > 14.9 && z < 15.3) return false; // salon aft wall
    if (z > 17.0 && z < 19.3) return false; // upper aft lavatories
    if (z > 20.4) return false; // crew berths
    return true;
  }
  if (z >= -27.5 && z <= -25.4) return false; // forward starboard lavatory & port crew ladder bay
  if (z >= -5.3 && z <= -2.9) return false; // mid-cabin lavatories
  if (z >= 3.5 && z <= 5.9) return false; // aft lavatories
  if (z >= 5.95 && z <= 6.65) return false; // emergency exit row 1 plug doors (EX-1L / EX-1R)
  if (z >= 9.95 && z <= 10.65) return false; // emergency exit row 2 plug doors (EX-2L / EX-2R)
  if (z >= 13.95 && z < 19.0) return false; // rear twin washrooms & rear galley (14.0..18.8)
  return true;
}
const HULL_HOLES = [];
for (const side of [-1, 1]) for (const yc of [WIN.mainY, WIN.upperY]) {
  const isUpper = yc > 2;
  const a = hullAngle(yc - WIN.holeH / 2, side), b = hullAngle(yc + WIN.holeH / 2, side);
  for (const z of WINDOW_Z) if (hasWindowAt(side, isUpper, z)) HULL_HOLES.push({ p0: Math.min(a, b), p1: Math.max(a, b), z0: z - WIN.holeW / 2, z1: z + WIN.holeW / 2 });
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

// ---------------------------------------------------------------------------
// Airliner nose: a blunt, rounded nose whose underside stays nearly level while the top curves down to the tip,
// like a real airliner. Built in local space: centre of the barrel at the origin, nose pointing -z.
// ---------------------------------------------------------------------------
function noseShape(R, SY, NL, opts = {}) {
  const p = opts.p ?? 1.8, q = opts.q ?? 0.55, k = opts.droop ?? 0.68;
  const f = t => Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, t), p)), q);
  const r = d => R * f(d / NL), droop = d => -k * SY * R * (1 - f(d / NL));
  const at = (d, phi) => new THREE.Vector3(r(d) * Math.sin(phi), SY * r(d) * Math.cos(phi) + droop(d), -d);
  // Frontmost surface point seen head-on at (x, y), and its outward normal
  const front = (x, y) => {
    const g = d => r(d) ** 2 - x * x - ((y - droop(d)) / SY) ** 2;
    let lo = 0, hi = NL;
    for (let d = NL; d >= 0; d -= NL / 60) if (g(d) >= 0) { lo = d; hi = Math.min(NL, d + NL / 60); break; }
    for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (g(m) >= 0) lo = m; else hi = m; }
    const d = lo, rr = Math.max(1e-4, r(d)), phi = Math.atan2(x / rr, (y - droop(d)) / (SY * rr));
    const e = 0.01, a = at(d, phi), n = new THREE.Vector3().subVectors(at(d, phi + e), a).cross(new THREE.Vector3().subVectors(at(Math.max(0, d - e), phi), a)).normalize();
    if (n.dot(new THREE.Vector3(a.x, a.y - droop(d), -1)) < 0) n.negate();
    return { p: a, n };
  };
  const geometry = () => {
    const N = 40, M = 64, pos = [], idx = [];
    for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) { const v = at(NL * Math.pow(i / N, 0.85), (j / M) * Math.PI * 2); pos.push(v.x, v.y, v.z); }
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + M + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    return geo;
  };
  // A flat-looking patch laid onto the nose: corners given head-on (x, y), pushed out by `lift`
  const decal = (corners, lift = 0.02, nx = 6, ny = 4) => {
    const pos = [], idx = [], [c0, c1, c2, c3] = corners; // bottom-left, bottom-right, top-right, top-left
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const u = i / nx, v = j / ny;
      const x = (c0[0] * (1 - u) + c1[0] * u) * (1 - v) + (c3[0] * (1 - u) + c2[0] * u) * v;
      const y = (c0[1] * (1 - u) + c1[1] * u) * (1 - v) + (c3[1] * (1 - u) + c2[1] * u) * v;
      const s = front(x, y); s.p.addScaledVector(s.n, lift); pos.push(s.p.x, s.p.y, s.p.z);
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    return geo;
  };
  // The wraparound windscreen: six panes (two front, two side, two rear-side), slim frames, a gentle smile underneath
  const windscreen = (y0, h, half, group, glassMat, frameMat) => {
    glassMat.side = THREE.DoubleSide; frameMat.side = THREE.DoubleSide;
    const yb = x => y0 + 0.11 * h * (x / half) ** 2, yt = x => y0 + h - 0.28 * h * (x / half) ** 2;
    const post = 0.035 * half, edges = [0, 0.37, 0.7, 1].map(e => e * half);
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
      const xa = edges[k] + post, xb = edges[k + 1] - post;
      const quad = (gx, gy) => [[s * (xa - gx), yb(xa) - gy], [s * (xb + gx), yb(xb) - gy], [s * (xb + gx), yt(xb) + gy], [s * (xa - gx), yt(xa) + gy]].map(c => s < 0 ? c : c);
      const order = c => s < 0 ? [c[1], c[0], c[3], c[2]] : c;
      const fr = new THREE.Mesh(decal(order(quad(post * 0.45, post * 0.45)), 0.012), frameMat); fr.name = 'Windscreen frame'; group.add(fr);
      const gl = new THREE.Mesh(decal(order(quad(0, 0)), 0.024), glassMat); gl.name = 'Windscreen pane'; group.add(gl);
    }
  };
  // Any flat 2D shape (given head-on, in x/y) laid onto the nose and pushed out by `lift`; subdivided so it hugs the curve
  const shapeDecal = (shape, lift = 0.02, levels = 2) => {
    let p = new THREE.ShapeGeometry(shape, 6).toNonIndexed().attributes.position.array;
    for (let l = 0; l < levels; l++) { // split every triangle into four
      const out = [];
      for (let i = 0; i < p.length; i += 9) {
        const a = [p[i], p[i + 1]], b = [p[i + 3], p[i + 4]], c = [p[i + 6], p[i + 7]], m = (u, v) => [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2];
        const ab = m(a, b), bc = m(b, c), ca = m(c, a);
        for (const t of [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]) for (const v of t) out.push(v[0], v[1], 0);
      }
      p = out;
    }
    const pos = new Float32Array(p.length);
    for (let i = 0; i < p.length; i += 3) { const s = front(p[i], p[i + 1]); s.p.addScaledVector(s.n, lift); pos[i] = s.p.x; pos[i + 1] = s.p.y; pos[i + 2] = s.p.z; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.computeVertexNormals();
    return geo;
  };
  // A polygon with rounded corners, as a THREE.Shape
  const roundedPoly = (pts, r) => {
    const s = new THREE.Shape(), n = pts.length, P = i => pts[(i + n) % n];
    const toward = (a, b, d) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.min(d, L / 2) / L; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; };
    for (let i = 0; i < n; i++) {
      const a = toward(P(i), P(i - 1), r), b = toward(P(i), P(i + 1), r);
      i === 0 ? s.moveTo(...a) : s.lineTo(...a); s.quadraticCurveTo(P(i)[0], P(i)[1], ...b);
    }
    s.closePath(); return s;
  };
  // Modern narrowbody-style flight deck windows: two large centre panes and two smaller, raked side panes, in a gloss
  // black surround, with a centre post and V-set wipers. `half` is the half-width of the whole windscreen.
  const cockpit = (y0, half, group, mats) => {
    const k = half / 2.25, P = (x, y) => [x * k, y0 + y * k];
    const panes = [];
    for (const s of [-1, 1]) {
      const c = [P(0.09, -0.05), P(1.0, 0.04), P(0.98, 0.8), P(0.09, 0.88)];     // centre pane: inner, lower edge dips toward the post
      const sd = [P(1.2, 0.1), P(1.86, 0.26), P(1.82, 0.62), P(1.18, 0.76)];   // side pane: raked back, white skin between it and the centre pane
      for (const q of [c, sd]) panes.push(s < 0 ? q.map(([x, y]) => [-x, y]).reverse() : q);
    }
    const grow = (q, m) => { const cx = q.reduce((a, v) => a + v[0], 0) / 4, cy = q.reduce((a, v) => a + v[1], 0) / 4; return q.map(([x, y]) => [x + Math.sign(x - cx) * m, y + Math.sign(y - cy) * m]); };
    const frames = [], glassG = [];
    for (const q of panes) { frames.push(shapeDecal(roundedPoly(grow(q, 0.05 * k), 0.15 * k), 0.012)); glassG.push(shapeDecal(roundedPoly(q, 0.12 * k), 0.026)); }
    frames.push(shapeDecal(roundedPoly([P(-0.12, -0.1), P(0.12, -0.1), P(0.12, 0.93), P(-0.12, 0.93)], 0.04 * k), 0.012)); // centre post
    const fr = new THREE.Mesh(mergeGeometries(frames), mats.frame); fr.name = 'Windscreen surround'; group.add(fr);
    const gl = new THREE.Mesh(mergeGeometries(glassG), mats.glass); gl.name = 'Windscreen pane'; group.add(gl);
    // wipers: parked in a V from the foot of the centre post
    const wipers = [];
    for (const s of [-1, 1]) {
      const a = P(s * 0.12, 0.0), b = P(s * 0.48, 0.3), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), nx = -dy / L * 0.018 * k, ny = dx / L * 0.014 * k;
      wipers.push(shapeDecal(roundedPoly([[a[0] - nx, a[1] - ny], [b[0] - nx, b[1] - ny], [b[0] + nx, b[1] + ny], [a[0] + nx, a[1] + ny]], 0.005), 0.045, 3));
    }
    const wp = new THREE.Mesh(mergeGeometries(wipers), mats.frame); wp.name = 'Wipers'; group.add(wp);
    // small details: a dark sensor window above the centre post, and the radome seam ahead of the windscreen
    const sensor = new THREE.Mesh(shapeDecal(roundedPoly([P(-0.2, 1.2), P(0.2, 1.2), P(0.2, 1.36), P(-0.2, 1.36)], 0.05 * k), 0.012), mats.frame); sensor.name = 'Nose sensor window'; group.add(sensor);
    for (const m of [fr, gl, wp, sensor]) { m.material.side = THREE.DoubleSide; m.castShadow = false; }
    // radome seam: an oval traced head-on around the nose tip, passing just under the windscreen
    const tipY = droop(NL), top = y0 - 0.22 * k, rx = 1.9 * k, pts = [];
    for (let j = 0; j < 72; j++) { const a = (j / 72) * Math.PI * 2, x = rx * Math.cos(a), y = tipY + (Math.sin(a) > 0 ? top - tipY : (top - tipY) * 1.5) * Math.sin(a); const s = front(x, y); pts.push(s.p.addScaledVector(s.n, 0.006)); }
    const rad = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 144, 0.011 * Math.max(1, k), 5, true), mats.seam || mats.frame); rad.name = 'Radome seam'; group.add(rad);
    return { bottomDepth: -front(0, y0 - 0.14 * k).p.z };
  };
  // Real-world elevated double-decker flight deck glazing (inspired by Boeing 747-8 & Airbus A380):
  // 6 wrap-around panes seated high on the nose shoulder, recessed dark cockpit surround, wipers,
  // eyebrow visor brow, sensor bay, radome bulkhead seam, and 6 longitudinal lightning diverter strips.
  const highCockpit = (y0, half, group, mats) => {
    const sy = y0; // lower sill height in noseGroup local Y
    const paneDefs = [];
    for (const s of [-1, 1]) {
      // #1 tall main forward windscreen (swept ~45° back along the crown)
      const p1 = [[0.10, sy + 0.00], [1.26, sy + 0.08], [1.18, sy + 0.96], [0.10, sy + 1.04]];
      // #2 angled quarter-front wraparound pane
      const p2 = [[1.42, sy + 0.10], [2.42, sy + 0.22], [2.30, sy + 0.94], [1.34, sy + 0.98]];
      // #3 raked side/sliding escape pane with painted skin mullion between #2 and #3
      const p3 = [[2.64, sy + 0.24], [3.38, sy + 0.36], [3.22, sy + 0.88], [2.52, sy + 0.92]];
      for (const q of [p1, p2, p3]) paneDefs.push(s < 0 ? q.map(([x, y]) => [-x, y]).reverse() : q);
    }
    const grow = (q, mx, my = mx) => {
      const cx = q.reduce((a, v) => a + v[0], 0) / 4, cy = q.reduce((a, v) => a + v[1], 0) / 4;
      return q.map(([x, y]) => [x + Math.sign(x - cx) * mx, y + Math.sign(y - cy) * my]);
    };
    const frames = [], glassG = [], glowG = [];
    for (const q of paneDefs) {
      frames.push(shapeDecal(roundedPoly(grow(q, 0.085, 0.09), 0.12), 0.014, 3));
      glassG.push(shapeDecal(roundedPoly(q, 0.08), 0.032, 3));
      // Subtle lower-edge warm avionics reflection band along the bottom sill of forward panes
      const xs = q.map(v => v[0]), ys = q.map(v => v[1]);
      const lo = Math.min(...ys), cxMin = Math.min(...xs), cxMax = Math.max(...xs);
      if (Math.abs((cxMin + cxMax) * 0.5) < 2.3) {
        const gq = [[cxMin + 0.08, lo + 0.06], [cxMax - 0.08, lo + 0.08], [cxMax - 0.10, lo + 0.24], [cxMin + 0.10, lo + 0.22]];
        glowG.push(shapeDecal(roundedPoly(gq, 0.03), 0.037, 2));
      }
    }
    // Thick central structural mullion & brow band linking the forward panes
    frames.push(shapeDecal(roundedPoly([[-0.15, sy - 0.06], [0.15, sy - 0.06], [0.15, sy + 1.12], [-0.15, sy + 1.12]], 0.04), 0.015, 3));
    frames.push(shapeDecal(roundedPoly([[-2.48, sy + 0.90], [2.48, sy + 0.90], [2.36, sy + 1.10], [-2.36, sy + 1.10]], 0.08), 0.013, 3));
    // Anti-glare matte charcoal apron directly under the forward windscreen sill
    const glare = new THREE.Mesh(
      shapeDecal(roundedPoly([[-1.45, sy - 0.24], [1.45, sy - 0.24], [1.36, sy + 0.02], [-1.36, sy + 0.02]], 0.08), 0.012, 3),
      mats.glare || mats.frame
    );
    glare.name = 'Anti-glare mask'; glare.material.side = THREE.DoubleSide; glare.castShadow = false; group.add(glare);

    const fr = new THREE.Mesh(mergeGeometries(frames), mats.frame); fr.name = 'Windscreen surround'; group.add(fr);
    const gl = new THREE.Mesh(mergeGeometries(glassG), mats.glass); gl.name = 'Windscreen pane'; group.add(gl);
    if (glowG.length && mats.cockpitGlow) {
      const gw = new THREE.Mesh(mergeGeometries(glowG), mats.cockpitGlow);
      gw.name = 'Cockpit instrument glow'; gw.castShadow = false; group.add(gw);
    }
    // Articulated pantograph windshield wipers parked cleanly along the lower sill
    const wipers = [];
    for (const s of [-1, 1]) {
      const a = [s * 0.14, sy + 0.04], b = [s * 0.62, sy + 0.42];
      const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
      const nx = -dy / L * 0.024, ny = dx / L * 0.020;
      wipers.push(shapeDecal(roundedPoly([[a[0] - nx, a[1] - ny], [b[0] - nx, b[1] - ny], [b[0] + nx, b[1] + ny], [a[0] + nx, a[1] + ny]], 0.008), 0.052, 3));
      const c = [s * 0.34, sy + 0.02], d = [s * 0.66, sy + 0.38];
      const dx2 = d[0] - c[0], dy2 = d[1] - c[1], L2 = Math.hypot(dx2, dy2);
      const nx2 = -dy2 / L2 * 0.015, ny2 = dx2 / L2 * 0.013;
      wipers.push(shapeDecal(roundedPoly([[c[0] - nx2, c[1] - ny2], [d[0] - nx2, d[1] - ny2], [d[0] + nx2, d[1] + ny2], [c[0] + nx2, c[1] + ny2]], 0.006), 0.049, 2));
    }
    const wp = new THREE.Mesh(mergeGeometries(wipers), mats.frame); wp.name = 'Wipers'; group.add(wp);
    // Forward crown GPS / SATCOM sensor window & eyebrow panel seam
    const sensor = new THREE.Mesh(shapeDecal(roundedPoly([[-0.22, sy + 1.28], [0.22, sy + 1.28], [0.20, sy + 1.48], [-0.20, sy + 1.48]], 0.06), 0.014, 2), mats.frame);
    sensor.name = 'Nose sensor window'; group.add(sensor);
    for (const m of [fr, gl, wp, sensor]) { m.material.side = THREE.DoubleSide; m.castShadow = false; }

    // Curved radome bulkhead seam circling the forward weather-radar cone, well below the elevated cockpit
    const tipY = droop(NL), top = sy - 0.56, bot = tipY - 1.55, rx = 2.55, pts = [];
    for (let j = 0; j < 72; j++) {
      const a = (j / 72) * Math.PI * 2;
      const x = rx * Math.cos(a);
      const y = tipY + (Math.sin(a) > 0 ? (top - tipY) : (tipY - bot)) * Math.sin(a);
      const s = front(x, y); pts.push(s.p.addScaledVector(s.n, 0.008));
    }
    const rad = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 144, 0.013, 5, true), mats.seam || mats.frame);
    rad.name = 'Radome seam'; group.add(rad);

    // 6 longitudinal lightning diverter strips across the weather radar cone (real-world widebody detail)
    const divMat = mats.diverter || mats.seam || mats.frame;
    for (let k = 0; k < 6; k++) {
      const ang = (k / 6) * Math.PI * 2 + Math.PI / 6;
      const dPts = [];
      for (let t = 0.22; t <= 0.96; t += 0.14) {
        const x = rx * t * Math.cos(ang);
        const y = tipY + (Math.sin(ang) > 0 ? (top - tipY) : (tipY - bot)) * t * Math.sin(ang);
        const s = front(x, y); dPts.push(s.p.addScaledVector(s.n, 0.01));
      }
      const strip = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(dPts), 16, 0.009, 4, false), divMat);
      strip.name = 'Lightning diverter'; strip.castShadow = false; group.add(strip);
    }
    return { bottomDepth: -front(0, sy - 0.1).p.z };
  };
  // Thin seam where the radar cone meets the fuselage
  const seam = (t, mat, group, radius = 0.015) => {
    const pts = []; for (let j = 0; j < 64; j++) { const v = at(NL * t, (j / 64) * Math.PI * 2); const n = v.clone().setZ(0).normalize(); pts.push(v.addScaledVector(n, 0.006)); }
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 96, radius, 5, true), mat); m.name = 'Radome seam'; group.add(m);
  };
  return { r, droop, at, front, geometry, decal, windscreen, seam, shapeDecal, cockpit, highCockpit };
}

// Turbofan front: recessed dark acoustic inlet, polished chrome anti-ice lip, and a spinning titanium fan rotor
// with curved/pitched blades and a spiral spinner cone. Faces -z.
// A slim, tapered engine pylon. It starts behind the inlet lip on top of the cowl, sweeps up to the leading edge, and runs
// aft under the wing to a point past the exhaust. Its lower edge stays inside the cowl but clear of the fan.
// yc, zf: centre height and front of the nacelle; S: nacelle scale (radius 1.4 at 1); under: wing underside; le: leading edge z.
function enginePylon(parent, x, yc, zf, S, under, le, mat, width = 0.36) {
  const top = yc + 1.4 * S;
  const pts = [ // [z, y, share of the full width]
    [zf + 1.05 * S, top - 0.06, 0.12], [zf + 1.6 * S, top - 0.3 * S, 0.8], [zf + 4.0 * S, yc + 0.95 * S, 1], [zf + 5.0 * S, yc + 0.98 * S, 0.8],
    [zf + 6.6 * S, under + 0.02, 0.1], [zf + 6.4 * S, under + 0.2, 0.1], [le + 1.2, under + 0.24, 1], [le + 0.15, under + 0.34, 0.75], [le - 0.12, Math.max(top + 0.06, under + 0.16), 0.4],
  ];
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y))), { depth: 1, bevelEnabled: false });
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const q = pts.reduce((a, b) => Math.hypot(b[0] - p.getX(i), b[1] - p.getY(i)) < Math.hypot(a[0] - p.getX(i), a[1] - p.getY(i)) ? b : a);
    p.setZ(i, (p.getZ(i) - 0.5) * width * q[2]);
  }
  geo.rotateY(-Math.PI / 2); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat); m.name = 'Engine pylon'; m.position.x = x; m.castShadow = true; parent.add(m);
  return m;
}
function fanFace(parent, x, y, z, rFan, lipR, spin = true) {
  const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g);
  const lipMat = new THREE.MeshPhysicalMaterial({ color: '#e4e8ec', roughness: 0.12, metalness: 0.96, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 1.6 });
  const lip = new THREE.Mesh(new THREE.TorusGeometry(lipR, lipR * 0.095, 16, 56), lipMat); lip.name = 'Inlet lip'; g.add(lip);
  const tunnel = cylinder('Inlet tunnel', rFan * 1.03, rFan * 1.03, rFan * 0.56, [0, 0, rFan * 0.28], material('#272c32', 0.68, 0.35), 44, g);
  tunnel.rotation.x = Math.PI / 2; tunnel.material.side = THREE.BackSide;
  const rotor = new THREE.Group(); rotor.position.set(0, 0, rFan * 0.36); if (spin) rotor.userData.noBatch = true; g.add(rotor);
  const disc = cylinder('Fan disc', rFan, rFan, 0.03, [0, 0, rFan * 0.1], material('#171a1e', 0.5, 0.72), 40, rotor); disc.rotation.x = Math.PI / 2;
  // Satin, not mirror: polished blades caught the sun as they turned and flashed through the bloom
  const bladeMat = new THREE.MeshStandardMaterial({ color: '#6f7780', roughness: 0.55, metalness: 0.6 });
  const leadMat = new THREE.MeshStandardMaterial({ color: '#b9c0c7', roughness: 0.5, metalness: 0.6 });
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    const holder = new THREE.Group(); holder.rotation.z = a; rotor.add(holder);
    const b = new THREE.Mesh(new THREE.BoxGeometry(rFan * 0.18, rFan * 0.78, 0.022), bladeMat);
    b.position.set(0, rFan * 0.56, 0.04); b.rotation.y = 0.52; b.rotation.z = 0.12; holder.add(b);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.022, rFan * 0.76, 0.026), leadMat);
    edge.position.set(-rFan * 0.075, rFan * 0.56, 0.015); edge.rotation.y = 0.52; edge.rotation.z = 0.12; holder.add(edge);
  }
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(rFan * 0.24, rFan * 0.52, 28), new THREE.MeshStandardMaterial({ color: '#1b1f25', roughness: 0.28, metalness: 0.65 }));
  spinner.rotation.x = -Math.PI / 2; spinner.position.z = -rFan * 0.14; rotor.add(spinner);
  const swirl = new THREE.Mesh(new THREE.TorusGeometry(rFan * 0.11, 0.014, 6, 24, Math.PI * 1.45), material('#f5f7fa', 0.35, 0));
  swirl.position.z = -rFan * 0.24; rotor.add(swirl);
  if (spin) FAN_ROTORS.push(rotor);
  return g;
}

function makeAircraftExterior() {
  const acStart = world.children.length; // everything up to the apron details belongs to the aircraft (it moves at take-off)
  const ax = AC.x, ay = AC.cy, R = AC.r, SY = AC.sy;
  const paint = liveryMaterial();
  const skinXOut = y => R * Math.sqrt(Math.max(0, 1 - ((ay - y) / (R * SY)) ** 2));
  const barrel = mesh(hullGeometry(R, AC.noseZ, AC.tailZ, false), paint, [0, 0, 0], 'Fuselage');
  barrel.raycast = () => {}; // too big to test every frame, and nothing on it is interactive
  barrel.castShadow = true;
  // Window frames and tinted reflective sapphire glass on every cabin window
  const ringMat = material('#9ba4ad', 0.32, 0.55); ringMat.side = THREE.DoubleSide;
  const glassOut = new THREE.MeshPhysicalMaterial({ color: '#1b3148', roughness: 0.04, metalness: 0.15, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.6, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide });
  const rings = [], panes = [];
  for (const side of [-1, 1]) for (const y of [WIN.mainY, WIN.upperY]) {
    const isUpper = y > 2;
    for (const z of WINDOW_Z) if (hasWindowAt(side, isUpper, z)) { rings.push(hullFrame(R, side, y, z, false, 0.012)); panes.push(hullFrame(R, side, y, z, false, -0.025)); }
  }
  mergedMesh('Window frames', windowRingGeo, rings, ringMat);
  mergedMesh('Window glass', windowPaneGeo, panes, glassOut);

  // Nose: sculpted Boeing 747-8 / A380 double-deck nose profile with elevated upper-deck 6-pane flight deck
  // (windshield bottom sill sits at world y = 3.88 m, matching the internal upper-deck cockpit floor at y = 3.0 m)
  const NL = 10.0, NS = noseShape(R, SY, NL, { p: 1.85, q: 0.50, droop: 0.42 });
  const noseGroup = new THREE.Group(); noseGroup.position.set(ax, ay, AC.noseZ); noseGroup.name = 'Nose'; world.add(noseGroup);
  const nosePaint = liveryMaterial({ fade: [1.0, 5.2] });
  const noseMesh = new THREE.Mesh(NS.geometry(), nosePaint); noseMesh.castShadow = true; noseMesh.receiveShadow = true; noseMesh.name = 'Nose skin'; noseGroup.add(noseMesh);
  const glass = new THREE.MeshPhysicalMaterial({ color: '#0e1d30', roughness: 0.04, metalness: 0.78, clearcoat: 1.0, clearcoatRoughness: 0.025, envMapIntensity: 2.0 });
  const surround = new THREE.MeshPhysicalMaterial({ color: '#0d1014', roughness: 0.28, metalness: 0.35, clearcoat: 0.45 });
  const glareMat = new THREE.MeshStandardMaterial({ color: '#14171c', roughness: 0.78, metalness: 0.12 });
  const cockpitGlow = new THREE.MeshBasicMaterial({ color: '#ffca7a', transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
  const seamMat = material('#9ba3ab', 0.45, 0.35);
  const divMat = material('#c9cfd6', 0.32, 0.68);
  NS.highCockpit(1.28, 3.38, noseGroup, { glass, frame: surround, glare: glareMat, cockpitGlow, seam: seamMat, diverter: divMat });
  // Forward pressure-bulkhead ring seam and fuselage panel seams
  NS.seam(0.62, material('#d4d9df', 0.45, 0.25), noseGroup, 0.008);
  NS.seam(0.88, material('#dce0e5', 0.48, 0.2), noseGroup, 0.009);
  // Probes below the elevated cockpit line: dual heated pitot tubes, AoA vanes, TAT probe, static port plates — each bolted flush onto the curved skin
  const probeMat = material('#b9bec4', 0.22, 0.88);
  const flangeMat = material('#8f98a2', 0.35, 0.72);
  const _upY = new THREE.Vector3(0, 1, 0);
  const mountFlange = (p, n, r, h = 0.03) => {
    const fl = cylinder('Probe flange', r, r * 1.12, h, [0, 0, 0], flangeMat, 10, noseGroup);
    fl.position.copy(p).addScaledVector(n, 0.002);
    fl.quaternion.setFromUnitVectors(_upY, n);
    return fl;
  };
  for (const s of [-1, 1]) {
    for (const [x, y, len] of [[3.25, 0.15, 0.34], [3.48, 0.55, 0.30]]) {
      const f = NS.front(s * x, y);
      mountFlange(f.p, f.n, 0.036, 0.034);
      const strut = cylinder('Pitot strut', 0.011, 0.014, 0.075, [0, 0, 0], probeMat, 8, noseGroup);
      strut.position.copy(f.p).addScaledVector(f.n, 0.035);
      strut.quaternion.setFromUnitVectors(_upY, f.n);
      const t = cylinder('Pitot probe', 0.015, 0.022, len, [0, 0, 0], probeMat, 8, noseGroup);
      t.position.copy(f.p).addScaledVector(f.n, 0.068).add(new THREE.Vector3(0, 0, -len * 0.34));
      t.rotation.x = Math.PI / 2;
    }
    const v = NS.front(s * 3.55, -0.35);
    mountFlange(v.p, v.n, 0.048, 0.03);
    const vane = rbox('AoA vane', [0.014, 0.09, 0.16], [0, 0, 0], probeMat, 0.004, noseGroup);
    vane.position.copy(v.p).addScaledVector(v.n, 0.028); vane.rotation.x = 0.4;
    const tat = NS.front(s * 2.85, -1.15);
    mountFlange(tat.p, tat.n, 0.044, 0.03);
    const tprobe = rbox('TAT probe', [0.04, 0.06, 0.14], [0, 0, 0], probeMat, 0.008, noseGroup);
    tprobe.position.copy(tat.p).addScaledVector(tat.n, 0.024);
    const port = new THREE.Mesh(NS.shapeDecal(new THREE.Shape().absarc(s * 3.65, 0.92, 0.095, 0, Math.PI * 2), 0.01, 1), material('#aeb4ba', 0.4, 0.6));
    port.material.side = THREE.DoubleSide; port.name = 'Static port'; noseGroup.add(port);
  }
  const droop = t => NS.droop(t * NL);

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
  const exitShape = roundedRectShape(0.86, 1.76, 0.16); exitShape.holes.push(roundedRectShape(0.78, 1.68, 0.12));
  const exitRingGeo = new THREE.ShapeGeometry(exitShape, 6);
  for (const side of [-1, 1]) for (const z of EXITS_Z) doorRings.push(hullConforming(exitRingGeo, R + 0.015, side, 1.27, z));
  mesh(mergeGeometries(doorRings), doorRingMat, [0, 0, 0], 'Door outlines').castShadow = false;

  // Swept wings with winglets, leading-edge chrome slats, flap-track fairings, navigation lights, strobes & engines.
  const wingSurf = SURFACES.wingSkin('#cfd6dc');
  const wingMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff', map: wingSurf.map, roughnessMap: wingSurf.roughnessMap, normalMap: wingSurf.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7), roughness: 1.0, metalness: 0.34, clearcoat: 0.58, clearcoatRoughness: 0.24, envMapIntensity: 1.15,
  });
  wingMat.userData.tiled = true; wingMat.userData.tile = 3.8;
  const nacSurf = SURFACES.aircraftSkin('#e7ebf0');
  const nacMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff', map: nacSurf.map, roughnessMap: nacSurf.roughnessMap, normalMap: nacSurf.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45), roughness: 1.0, metalness: 0.22, clearcoat: 0.9, clearcoatRoughness: 0.14, envMapIntensity: 1.25,
  });
  nacMat.userData.tiled = true; nacMat.userData.tile = 2.6;
  const slatMat = new THREE.MeshStandardMaterial({ color: '#dce2e8', roughness: 0.16, metalness: 0.92, envMapIntensity: 1.5 });
  const hotMat = new THREE.MeshStandardMaterial({ color: '#53575d', roughness: 0.36, metalness: 0.88, envMapIntensity: 1.2 });
  const WY = -1.2, WZ = 4, tipX = 13.5;

  // Each wing hangs in a group hinged at the root and rises towards the tip (6 degrees), which gives the engines room below it
  const ROOT = 3.1, DIHEDRAL = 0.105;
  for (const side of [-1, 1]) {
    const wg = new THREE.Group(); wg.position.set(ax + side * ROOT, WY, WZ); wg.rotation.z = side * DIHEDRAL; wg.name = 'Wing'; world.add(wg);
    const at = (x, y, z) => [side * (x - ROOT), y, z]; // x from the centreline, y and z from the wing datum
    const wing = sweptPlan([[0, -12.5], [side * 3.1, -13.1], [side * tipX, -0.6], [side * tipX, 2.75], [side * 3.1, 3.1], [0, 3.1]], 0.4, wingMat, 'Wing');
    wing.rotation.x = Math.PI / 2; wing.position.set(-side * ROOT, 0, 0); wg.add(wing);
    // Polished leading-edge anti-ice slat strip aligned cleanly along the swept leading edge
    const leP0 = new THREE.Vector3(...at(ROOT, -0.12, -13.14));
    const leP1 = new THREE.Vector3(...at(tipX, -0.12, -0.64));
    const leDir = leP1.clone().sub(leP0), leLen = leDir.length();
    const slat = cylinder('Leading edge slat', 0.16, 0.22, leLen, [0, 0, 0], slatMat, 14, wg);
    slat.position.copy(leP0).add(leP1).multiplyScalar(0.5);
    slat.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), leDir.normalize());
    // Under-wing flap-track fairings (canoes) tucked flush into the wing underside
    for (const fx of [4.8, 7.6, 10.2, 12.1]) {
      const fz = 2.5 - (fx - 3.1) * 0.04;
      const canoe = cylinder('Flap track fairing', 0.16, 0.07, 2.3, at(fx, -0.26, fz), wingMat, 12, wg);
      canoe.rotation.x = Math.PI / 2;
    }
    const winglet = box('Winglet', [0.22, 2.65, 2.4], at(tipX, 1.22, 1.3), M.tail, { parent: wg }); winglet.rotation.z = -side * 0.2;
    // Wingtip navigation light (port red, starboard green) + calm white strobe with subtle glow sprite
    const navColor = side < 0 ? '#ff2a20' : '#18e86a';
    const navPos = at(tipX + 0.16, -0.02, 0.35);
    const navBulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(navColor).multiplyScalar(1.35), toneMapped: false }));
    navBulb.position.set(...navPos); navBulb.name = 'Nav light'; wg.add(navBulb);
    const navGlow = createGlowSprite(navColor, 2.0, 0.52); navGlow.position.set(...navPos); wg.add(navGlow);
    const strobePos = at(tipX + 0.18, 0.02, 2.15);
    const strobeBulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.5, 1.6), toneMapped: false }));
    strobeBulb.position.set(...strobePos); strobeBulb.userData.noBatch = true; wg.add(strobeBulb);
    const strobeGlow = createGlowSprite('#e8f2ff', 2.4, 0.0); strobeGlow.position.set(...strobePos); wg.add(strobeGlow);
    STROBE_LIGHTS.push({ bulb: strobeBulb, glow: strobeGlow, offset: side < 0 ? 0 : 0.5 });

    // Engines hang below and ahead of the wing on slim pylons, as on the A380: the inlet stands clear in front of the
    // leading edge, and the pylon joins the top of the cowl to the underside of the wing behind the fan.
    for (const [ex, yc, fwd] of [[6.0, -2.8, 1.1], [10.0, -2.35, 1.9]]) {
      const S = 0.914, x = ax + side * ex, le = WZ - 13.1 + (ex - ROOT) / (tipX - ROOT) * 12.5, zf = le - fwd;
      const under = WY - 0.54 + Math.tan(DIHEDRAL) * (ex - ROOT);
      const nacelleProfile = [[1.06, 0], [1.22, 0.12], [1.38, 0.72], [1.4, 2.25], [1.24, 3.8], [0.84, 4.7], [0.001, 4.95]];
      const nac = mesh(new THREE.LatheGeometry(nacelleProfile.map(([r, d]) => new THREE.Vector2(r * S, d * S)), 48), nacMat, [x, yc, zf], 'Engine');
      nac.rotation.x = Math.PI / 2;
      fanFace(world, x, yc, zf, S, 1.08 * S, true);
      // Chevron/metallic exhaust collar + hot-section core cone
      cylinder('Exhaust collar', 0.88 * S, 1.04 * S, 0.65 * S, [x, yc, zf + 4.55 * S], hotMat, 28).rotation.x = Math.PI / 2;
      cylinder('Exhaust cone', 0.06, 0.46 * S, 1.35 * S, [x, yc, zf + 5.45 * S], hotMat, 24).rotation.x = Math.PI / 2;
      enginePylon(world, x, yc, zf, S, under, le, wingMat);
      // Nacelle strake (vortex generator fin on inboard side of each cowling)
      box('Nacelle strake', [0.03, 0.18, 0.85], [ax + side * (ex - 1.24 * S), yc + 0.3 * S, zf + 1.1], nacMat).rotation.z = side * 0.25;
    }
  }
  // Upper crown & lower belly anti-collision red beacons (calm, slow pulse)
  for (const [by, bz, sz] of [[ay + R * SY + 0.12, -16.5, 2.2], [ay - R * SY - 0.1, 2.0, 2.0]]) {
    const bm = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.2, 0.16), toneMapped: false }));
    bm.position.set(ax, by, bz); bm.name = 'Beacon light'; bm.userData.noBatch = true; world.add(bm);
    const bg = createGlowSprite('#ff3528', sz, 0.0); bg.position.set(ax, by, bz); world.add(bg);
    BEACON_LIGHTS.push({ bulb: bm, glow: bg, offset: by > 0 ? 0 : 0.5 });
  }
  // Dorsal SATCOM hump & VHF blade antennas
  const satcom = rbox('SATCOM radome', [1.15, 0.36, 3.4], [ax, ay + R * SY + 0.12, -2.5], material('#f2f4f7', 0.28, 0.1), 0.18);
  satcom.castShadow = false;
  for (const az of [-22, 11]) {
    const blade = box('VHF antenna', [0.04, 0.42, 0.26], [ax, ay + R * SY + 0.2, az], material('#dce1e6', 0.4, 0.4));
    blade.rotation.x = -0.35;
  }

  // Tail fin with the V-Air logo, registration & swept stabilisers
  const finY = ay + 3.2, finZ = AC.tailZ + 4.2;
  const fin = sweptPlan([[0, 0], [8.5, 0], [13.6, 12.4], [9.9, 12.4]], 0.44, M.tail, 'Tail fin');
  fin.rotation.y = -Math.PI / 2; fin.position.set(ax + 0.22, finY, finZ);
  const logo = canvasTexture((g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = '#ffffff'; g.font = '800 300px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('V', w / 2, h / 2 + 20); g.fillStyle = '#f3b234'; g.fillRect(w * 0.2, h * 0.82, w * 0.6, 26);
  }, 512, 512);
  for (const side of [-1, 1]) {
    const p = plane('Tail logo', [ax + side * 0.42, finY + 5.1, finZ + 8.7], [3.4, 3.4], logo, [0, side * Math.PI / 2, 0]);
    p.material.transparent = true; p.material.side = THREE.FrontSide;
    const stab = sweptPlan([[0, 0], [side * 10.4, 4.2], [side * 10.4, 6.5], [0, 7.3]], 0.28, wingMat, 'Stabiliser');
    stab.rotation.x = Math.PI / 2; stab.position.set(ax, ay + 2.0, AC.tailZ + 6);
  }
  // Fuselage titles above the upper-deck windows + aft registration marking V-312
  const titles = canvasTexture((g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = '#13294f'; g.font = 'italic 800 150px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('V-AIR', w / 2, h / 2 - 8);
    g.fillStyle = '#f3b234'; g.fillRect(w * 0.22, h - 34, w * 0.56, 14);
  }, 900, 220);
  const regTex = canvasTexture((g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = '#1d2d44'; g.font = '700 110px "DM Mono", Consolas, monospace';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('C-GVAI', w / 2, h / 2);
  }, 600, 160);
  for (const side of [-1, 1]) {
    const y = 5.1, sx = skinXOut(y), nx = side * sx / (R * R), ny = (y - ay) / (R * SY) ** 2, nl = Math.hypot(nx, ny);
    const t = plane('Fuselage titles', [ax + side * sx + 0.07 * nx / nl, y + 0.07 * ny / nl, -14], [4.4, 1.07], titles);
    t.lookAt(t.position.x + nx / nl, t.position.y + ny / nl, -14);
    t.material.transparent = true; t.material.side = THREE.FrontSide;
    const ry = 2.0, rx = skinXOut(ry), rnx = side * rx / (R * R), rny = (ry - ay) / (R * SY) ** 2, rnl = Math.hypot(rnx, rny);
    const reg = plane('Registration', [ax + side * rx + 0.07 * rnx / rnl, ry + 0.07 * rny / rnl, 21.5], [2.4, 0.64], regTex);
    reg.lookAt(reg.position.x + rnx / rnl, reg.position.y + rny / rnl, 21.5);
    reg.material.transparent = true; reg.material.side = THREE.FrontSide;
  }

  // Landing gear: grooved tyres, machined alloy rims & brake rotors, twin nose wheels, four-wheel main bogies, contact shadows
  const belly = ay - R * SY;
  const tread = SURFACES.tyreTread();
  const tyreMat = new THREE.MeshStandardMaterial({ color: '#ffffff', map: tread.map, roughnessMap: tread.roughnessMap, normalMap: tread.normalMap, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 1.0 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#c4cbd2', roughness: 0.25, metalness: 0.88, envMapIntensity: 1.3 });
  const wheel = (x, z, r = 0.65) => {
    const w = cylinder('Gear wheel', r, r, 0.42, [x, APRON_Y + r, z], tyreMat, 28); w.rotation.z = Math.PI / 2;
    cylinder('Hub', r * 0.48, r * 0.48, 0.45, [x, APRON_Y + r, z], rimMat, 20).rotation.z = Math.PI / 2;
    cylinder('Axle cap', r * 0.18, r * 0.18, 0.49, [x, APRON_Y + r, z], M.darkSteel, 14).rotation.z = Math.PI / 2;
  };
  const noseGearZ = AC.noseZ + 1.2; // tucked directly beneath the upper-deck flight deck like a real 747-8/A380
  {
    const gz = noseGearZ, legTop = belly + 0.3, axleY = APRON_Y + 0.5;
    cylinder('Nose gear strut', 0.15, 0.15, legTop - (axleY + 0.9), [ax, (legTop + axleY + 0.9) / 2, gz], material('#e9ecee', 0.32, 0.22), 16);
    cylinder('Nose gear oleo', 0.1, 0.1, 0.95, [ax, axleY + 0.45, gz], M.chrome, 16);
    rbox('Nose gear axle beam', [0.62, 0.14, 0.2], [ax, axleY, gz], M.darkSteel, 0.03);
    for (const [y, rx] of [[axleY + 0.75, -0.5], [axleY + 0.45, 0.5]]) { const l = rbox('Torque link', [0.06, 0.34, 0.08], [ax, y, gz + 0.16], M.darkSteel, 0.02); l.rotation.x = rx; }
    const drag = cylinder('Drag brace', 0.06, 0.06, 2.2, [ax, legTop - 0.7, gz + 0.7], M.darkSteel, 10); drag.rotation.x = -0.75;
    const lensMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.6, 3.2, 2.4), toneMapped: false });
    for (const [dx, y] of [[0, axleY + 1.55], [-0.13, axleY + 1.3], [0.13, axleY + 1.3]]) {
      rbox('Taxi light housing', [0.2, 0.16, 0.14], [ax + dx, y, gz - 0.2], M.darkSteel, 0.03);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.06, 18), lensMat); lens.rotation.y = Math.PI; lens.position.set(ax + dx, y, gz - 0.275); lens.name = 'Taxi light'; world.add(lens);
      const halo = createGlowSprite('#ffecc0', 2.2, 0.65); halo.position.set(ax + dx, y, gz - 0.34); world.add(halo);
    }
    for (const s of [-1, 1]) { const d = box('Nose gear door', [0.04, 1.1, 2.2], [ax + s * 0.55, belly - 0.35, gz + 0.3], paint); d.rotation.z = s * 0.12; }
    box('Nose gear bay', [1.0, 0.05, 2.4], [ax, belly + 0.05, gz + 0.3], material('#2a2e33', 0.7, 0.3), { cast: false });
  }
  wheel(ax - 0.34, noseGearZ, 0.5); wheel(ax + 0.34, noseGearZ, 0.5);
  const noseShadow = createContactShadow(1.6, 1.6, 0.52); noseShadow.position.set(ax, APRON_Y + 0.03, noseGearZ); noseShadow.userData.noSettle = true; world.add(noseShadow);
  for (const dx of [-3.2, -1.6, 1.6, 3.2]) {
    cylinder('Main gear strut', 0.16, 0.16, belly - APRON_Y + 0.8, [ax + dx, (belly + APRON_Y) / 2 + 0.4, WZ - 1.5], M.darkSteel, 14);
    cylinder('Main gear oleo', 0.12, 0.12, 0.9, [ax + dx, APRON_Y + 1.05, WZ - 1.5], M.chrome, 14);
    for (const dz of [-1.5, 0, 1.5]) wheel(ax + dx, WZ - 1.5 + dz);
    const ms = createContactShadow(1.3, 2.6, 0.54); ms.position.set(ax + dx, APRON_Y + 0.03, WZ - 1.5); ms.userData.noSettle = true; world.add(ms);
  }
  // Soft wide fuselage belly ambient grounding shadow on the apron
  const bellyShadow = createContactShadow(5.2, 21.0, 0.34); bellyShadow.position.set(ax, APRON_Y + 0.018, 1.5); bellyShadow.userData.noSettle = true; world.add(bellyShadow);

  AIRCRAFT_PARTS.push(...world.children.slice(acStart));
  // Apron: lead-in line, stop bar, gate sign on a pole, baggage dollies and a belt loader
  for (let z = AC.noseZ - 30; z < 45; z += 0.8) box('Lead-in line', [0.22, 0.01, 0.55], [ax, APRON_Y + 0.02, z], M.amber, { cast: false });
  box('Stop bar', [5, 0.01, 0.3], [ax, APRON_Y + 0.02, AC.noseZ - NL + 0.3], M.amber, { cast: false });
  box('Safety line', [0.15, 0.01, 70], [ax + 11.5, APRON_Y + 0.02, -5], material('#c33', 0.6, 0), { cast: false });
  cylinder('Gate sign pole', 0.1, 0.1, 7, [ax + 5, APRON_Y + 3.5, AC.noseZ - NL - 2], M.darkSteel, 10);
  plane('Apron gate sign', [ax + 5, APRON_Y + 7.3, AC.noseZ - NL - 1.95], [1.6, 1.0], canvasTexture((g, w, h) => {
    g.fillStyle = '#0c1d3d'; g.fillRect(0, 0, w, h); g.fillStyle = '#f3b234'; g.font = '700 240px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('03', w / 2, h / 2 + 12);
  }, 400, 250), [0, Math.PI, 0]);
  // Aft hold being loaded: a belt loader nosed cleanly up to the fuselage and a line of baggage carts clear beside it
  const loader = buildGroundVehicle('belt loader'); loader.rotation.y = Math.PI; world.add(loader);
  const lb = new THREE.Box3().setFromObject(loader); loader.position.set(ax + 4.1 - lb.min.x, APRON_Y, 9.6);
  for (let i = 0; i < 3; i++) {
    const cart = buildGroundVehicle('baggage cart single', { covered: true, seed: 11 + i });
    cart.position.set(ax + 6.2, APRON_Y, 31.5 + i * 3.5); cart.rotation.y = Math.PI / 2 + (i - 1) * 0.03; cart.name = 'Baggage cart'; world.add(cart);
  }
  makeApronVehicles();
}

// ---------------------------------------------------------------------------
// Ground vehicles. Each key window has one parked straight out from it, side-on (see binLock.js). The models
// themselves live in gse/ and are built like the real equipment.
// ---------------------------------------------------------------------------
const KEY_VIEWS = [];
// How far out from the fuselage centreline each one parks, so it sits near eye level through its window:
// tall vehicles (raised catering box, stair platform) close in, low ones further out on the open apron.
const VEHICLE_SPOTS = { // dist: out from the centreline; dz: fore (-) or aft (+) of the window. Neighbours never overlap.
  'catering truck': { dist: 12.6, dz: 3.0 } /* rear clears the jet bridge (-18.7) by ~0.9m and frames full vehicle through 1D */, 'stair truck': { dist: 16.4, dz: 0.2 }, 'traffic cone': { dist: 9.2, dz: 0.4, scale: 1.45 },
  'fuel truck': { dist: 11.4, dz: -0.8 }, 'belt loader': { dist: 9.8, dz: 0.2, flip: true }, 'baggage cart': { dist: 17.5, dz: 0.4 },
};
function makeApronVehicles() {
  for (const w of WINDOWS) {
    const spot = VEHICLE_SPOTS[w.view], scale = spot.scale || 1;
    const g = buildGroundVehicle(w.view);
    g.name = `Apron ${w.view}`; g.scale.setScalar(scale);
    g.userData.noBatch = true; // kept apart so the window view can show it alone (see startPeer)
    // Side-on to the window: the vehicle's +z side faces the aircraft (nose forward on the port side, aft on the starboard)
    g.rotation.y = (w.side < 0 ? Math.PI / 2 : -Math.PI / 2) + (spot.flip ? Math.PI : 0); // flipped: nose the other way (the belt loader's boom rises aft, clear of the fuel truck)
    g.position.set(AC.x + w.side * spot.dist, APRON_Y, keyWindowZ(w.seat) + (spot.dz || 0));
    world.add(g);
    // Where the 'look outside' view aims for this window: the middle of the vehicle at its most telling height
    const mid = new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3());
    // (nearly straight out, so the window frame never hides it)
    const wz = keyWindowZ(w.seat);
    KEY_VIEWS.push({ obj: g, side: w.side, z: wz, at: new THREE.Vector3(mid.x, APRON_Y + (g.userData.eye ?? 1) * scale, wz + (mid.z - wz) * 0.3) });
  }
}

function makeOutside() {
  // Single seamless concrete apron spanning the terminal frontage to the runway edge (no duplicate overlapping ground plane)
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(146, 420), M.apron); apron.rotation.x = -Math.PI / 2; apron.position.set(-55, APRON_Y, 0); apron.receiveShadow = true; apron.userData.noSettle = true; world.add(apron);
  for (let z = -60; z < 60; z += 6) box('Taxi line', [0.25, 0.01, 3], [-30, APRON_Y + 0.025, z], M.amber, { cast: false });
  box('Terminal facade below gate level', [0.4, -APRON_Y, 30], [-8.1, APRON_Y / 2, 0], M.offwhite);

  // V-312: a double-decker parked at the gate. Nose points -z; main deck floor is level with the terminal (y = 0).
  makeAircraftExterior();
  // Distant skyline and control tower with calm red aviation obstruction beacons
  const obsMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 0.24, 0.18), toneMapped: false });
  const skyMat = material('#4f5e70', 0.72, 0.2);
  for (let i = 0; i < 14; i++) {
    const bh = 4 + Math.random() * 14, bx = -95 - Math.random() * 8, bz = -60 + i * 9;
    box('Skyline', [4 + Math.random() * 6, bh, 6], [bx, APRON_Y + bh / 2, bz], skyMat, { cast: false });
    if (bh > 11) {
      const ob = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), obsMat); ob.position.set(bx, APRON_Y + bh + 0.3, bz); ob.userData.noBatch = true; world.add(ob);
      const og = createGlowSprite('#ff3528', 1.8, 0.0); og.position.copy(ob.position); world.add(og);
      BEACON_LIGHTS.push({ bulb: ob, glow: og, offset: i * 0.23 });
    }
  }
  { // downtown Toronto far off: the city's slim broadcast tower above the skyline
    const tx = -112, tz = -8, spire = (r1, r2, h, y) => cylinder('City tower', r1, r2, h, [tx, APRON_Y + y + h / 2, tz], skyMat, 14);
    spire(0.55, 1.5, 27, 0); spire(2.3, 1.5, 1.3, 26.5); spire(1.5, 2.3, 0.9, 27.8); spire(0.34, 0.5, 6, 28.7); spire(0.75, 0.75, 0.6, 34.2); spire(0.05, 0.26, 8.5, 34.8);
  }
  cylinder('Control tower', 1.2, 1.6, 22, [-70, APRON_Y + 11, 30], M.white, 20);
  const cab = cylinder('Tower cab', 3.2, 2.4, 3, [-70, APRON_Y + 23, 30], new THREE.MeshStandardMaterial({ color: '#1b2c40', roughness: 0.16, metalness: 0.58, emissive: '#ffcf88', emissiveIntensity: 0.42 }), 20);
  cylinder('Tower cap', 3.5, 3.2, 0.45, [-70, APRON_Y + 24.7, 30], M.darkSteel, 20);
  const towerObs = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), obsMat); towerObs.position.set(-70, APRON_Y + 26.2, 30); towerObs.userData.noBatch = true; world.add(towerObs);
  const towerGlow = createGlowSprite('#ff3528', 2.4, 0.0); towerGlow.position.copy(towerObs.position); world.add(towerGlow);
  BEACON_LIGHTS.push({ bulb: towerObs, glow: towerGlow, offset: 0.12 });
  makeAirportSurroundings();
  createApronLightingRig(world, APRON_Y, AC.x);
}

// A detailed airliner for the other gates and the far apron (nose points -z before rotation)
function distantJet(x, z, rotY, tail = '#2f6fd6', scale = 1) {
  const g = new THREE.Group(); g.position.set(x, APRON_Y, z); g.rotation.y = rotY; g.scale.setScalar(scale); g.name = 'Parked airliner'; world.add(g);
  const white = new THREE.MeshStandardMaterial({ color: '#f3f5f8', roughness: 0.30, metalness: 0.18 });
  const grey = material('#c8cfd6', 0.36, 0.38);
  const fin = new THREE.MeshStandardMaterial({ color: tail, roughness: 0.36, metalness: 0.18 });
  const R = 2.0, cy = 4.4, L = 28, z0 = -12; // barrel from z0 to z0 + L
  const body = cylinder('Airliner fuselage', R, R, L, [0, cy, z0 + L / 2], white, 40, g); body.rotation.x = Math.PI / 2;
  const NS = noseShape(R, 1, 4.4, { p: 1.75, q: 0.55, droop: 0.62 });
  const nose = new THREE.Group(); nose.position.set(0, cy, z0); g.add(nose);
  const nm = new THREE.Mesh(NS.geometry(), white); nm.castShadow = true; nose.add(nm);
  NS.cockpit(0.15, 1.15, nose, { glass: new THREE.MeshStandardMaterial({ color: '#0a1220', roughness: 0.08, metalness: 0.8 }), frame: material('#0b0c0e', 0.25, 0.3) });
  NS.seam(0.84, material('#b9bfc6', 0.5, 0.2), nose, 0.01);
  // Warm-lit cabin windows & cheatline
  const winGeo = new THREE.CircleGeometry(0.1, 10), winMat = material('#223044', 0.18, 0.4, '#ffd79a', 0.65);
  for (const s of [-1, 1]) {
    for (let wz = z0 + 3; wz < z0 + L - 1; wz += 0.75) { const w = new THREE.Mesh(winGeo, winMat); w.scale.y = 1.35; w.position.set(s * (R + 0.005), cy + 0.55, wz); w.rotation.y = s * Math.PI / 2; g.add(w); }
    box('Cheatline', [0.02, 0.18, L - 2], [s * (R - 0.02), cy - 0.05, z0 + L / 2 + 1], fin, { parent: g, cast: false });
    box('Forward door', [0.02, 1.7, 0.85], [s * (R + 0.004), cy + 0.2, z0 + 1.6], material('#d8dcdf', 0.4, 0.2), { parent: g, cast: false });
  }
  const tc = new THREE.Mesh(new THREE.CylinderGeometry(0.3, R, 7, 40, 1, true), white); tc.rotation.x = Math.PI / 2; tc.position.set(0, cy + 0.6, z0 + L + 3.5); tc.scale.y = 1; g.add(tc);
  for (const s of [-1, 1]) {
    const wingRoot = new THREE.Group(); wingRoot.position.set(0, cy - 1.3, z0 + 10.5); wingRoot.rotation.z = s * 0.09; g.add(wingRoot);
    const wing = sweptPlan([[0, -2.2], [s * 1.6, -2.4], [s * 16.5, 5.2], [s * 16.5, 6.8], [s * 1.6, 4.8], [0, 4.8]], 0.28, grey, 'Airliner wing');
    world.remove(wing); wing.rotation.x = Math.PI / 2; wingRoot.add(wing);
    const tip = box('Winglet', [0.14, 1.9, 1.4], [s * 16.55, 0.85, 6.1], fin, { parent: wingRoot }); tip.rotation.z = -s * 0.25;
    const navCol = s < 0 ? '#ff2a20' : '#18e86a';
    const ng = createGlowSprite(navCol, 1.8, 0.72); ng.position.set(s * 16.65, 0.15, 5.4); wingRoot.add(ng);
    const ex = s * 5.8, ey = cy - 2.6, ez = z0 + 9.2;
    const nac = new THREE.Mesh(new THREE.LatheGeometry([[0.98, 0], [1.1, 0.1], [1.2, 0.6], [1.2, 2.0], [1.0, 3.2], [0.55, 3.9], [0.001, 4.0]].map(([r, d]) => new THREE.Vector2(r, d)), 36), white);
    nac.rotation.x = Math.PI / 2; nac.position.set(ex, ey, ez); nac.castShadow = true; g.add(nac);
    fanFace(g, ex, ey, ez, 0.92, 0.99, false);
    enginePylon(g, ex, ey, ez, 1.2 / 1.4, cy - 1.3 - 0.38 + 5.8 * Math.tan(0.09), z0 + 10.24, grey, 0.3);
  }
  const bPos = [0, cy + R + 0.12, z0 + 9];
  const bm = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.22, 0.16), toneMapped: false }));
  bm.position.set(...bPos); bm.userData.noBatch = true; g.add(bm);
  const bg = createGlowSprite('#ff3528', 1.6, 0.0); bg.position.set(...bPos); g.add(bg);
  BEACON_LIGHTS.push({ bulb: bm, glow: bg, offset: (x * 0.03 + z * 0.01) % 1 });

  for (const s of [-1, 1]) { const st = sweptPlan([[0, 0], [s * 6.4, 2.6], [s * 6.4, 3.9], [0, 4.6]], 0.2, grey, 'Tailplane'); st.rotation.x = Math.PI / 2; st.position.set(0, cy + 1.0, z0 + L + 1.2); g.add(st); }
  const finM = sweptPlan([[0, 0], [5.4, 0], [8.6, 7.2], [6.4, 7.2]], 0.3, fin, 'Airliner fin'); finM.rotation.y = -Math.PI / 2; finM.position.set(0.15, cy + 1.6, z0 + L - 1.5); g.add(finM);
  const tyre = material('#1d1f22', 0.88, 0), hub = material('#a7aeb5', 0.3, 0.8);
  const wheel = (wx, wz, r) => { const w = cylinder('Wheel', r, r, 0.3, [wx, r, wz], tyre, 20, g); w.rotation.z = Math.PI / 2; const h = cylinder('Hub', r * 0.5, r * 0.5, 0.32, [wx, r, wz], hub, 14, g); h.rotation.z = Math.PI / 2; };
  cylinder('Nose gear strut', 0.08, 0.08, cy - R - 0.2, [0, (cy - R) / 2 + 0.25, z0 + 1.4], M.darkSteel, 10, g);
  wheel(-0.22, z0 + 1.4, 0.38); wheel(0.22, z0 + 1.4, 0.38);
  const light = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 2.7, 2.0), toneMapped: false })); light.position.set(0, 1.4, z0 + 1.25); g.add(light);
  const lg = createGlowSprite('#ffe8b8', 1.8, 0.6); lg.position.copy(light.position); g.add(lg);
  for (const s of [-1, 1]) {
    cylinder('Main gear strut', 0.12, 0.12, cy - R - 0.3, [s * 2.9, (cy - R) / 2 + 0.3, z0 + 13.2], M.darkSteel, 10, g);
    for (const dz of [-0.45, 0.45]) wheel(s * 2.9, z0 + 13.2 + dz, 0.55);
  }
  const sh = createContactShadow(4.2, 13.5, 0.32); sh.position.set(0, 0.022, 2); sh.userData.noSettle = true; g.add(sh);
  return g;
}

// Fills the view out to the horizon: non-overlapping grass/apron/runway zones, concourse frontage, and low wooded rises.
function makeAirportSurroundings() {
  // West airfield grass beyond the runway (x: -225 .. -172.5) and east landside grass behind concourse (x: 18 .. 220)
  const westGrass = new THREE.Mesh(new THREE.PlaneGeometry(54, 420), M.grass); westGrass.rotation.x = -Math.PI / 2; westGrass.position.set(-199.5, APRON_Y, 0); westGrass.receiveShadow = true; westGrass.userData.noSettle = true; world.add(westGrass);
  const landside = new THREE.Mesh(new THREE.PlaneGeometry(202, 420), M.grass); landside.rotation.x = -Math.PI / 2; landside.position.set(119, APRON_Y, 0); landside.userData.noSettle = true; world.add(landside);
  const rwSurf = SURFACES.asphalt();
  const rwMat = new THREE.MeshStandardMaterial({ color: '#ffffff', map: rwSurf.map, roughnessMap: rwSurf.roughnessMap, normalMap: rwSurf.normalMap, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 1.0 });
  rwMat.userData.tiled = true; rwMat.userData.tile = 16;
  box('Runway', [45, 0.04, 420], [-150, APRON_Y + 0.015, 0], rwMat, { cast: false });
  for (let z = -180; z < 180; z += 14) box('Runway centreline', [0.6, 0.01, 7], [-150, APRON_Y + 0.045, z], M.white, { cast: false });
  // The concourse continues either side of Gate 03, with reflective glass, warm interior glow & corrugated roof plant
  const facade = material('#d6dadf', 0.56, 0.12);
  const corrSurf = SURFACES.corrugated('#cfd4da');
  const plantMat = new THREE.MeshStandardMaterial({ color: '#ffffff', map: corrSurf.map, roughnessMap: corrSurf.roughnessMap, normalMap: corrSurf.normalMap, roughness: 1.0, metalness: 0.45 });
  plantMat.userData.tiled = true; plantMat.userData.tile = 2.5;
  const glass = new THREE.MeshStandardMaterial({ color: '#42607c', roughness: 0.12, metalness: 0.52, emissive: '#ffcf91', emissiveIntensity: 0.32, envMapIntensity: 1.3 });
  const roof = material('#7e8690', 0.72, 0.25);
  for (const [z0, z1, fx] of [[-150, -23, -2], [-23, -10, 1.7], [10, 150, -2]]) {
    const len = z1 - z0, zc = (z0 + z1) / 2, cxB = fx + 9;
    box('Concourse', [18, 8.4, len], [cxB, APRON_Y + 4.2, zc], facade);
    box('Concourse glazing', [0.1, 3.4, len - 1], [fx - 0.06, 1.9, zc], glass, { cast: false });
    box('Concourse roof', [20, 0.4, len + 0.5], [cxB, APRON_Y + 8.6, zc], roof);
    for (let z = z0 + 8; z < z1 - 4; z += 16) box('Rooftop plant', [4, 1.2, 3], [cxB + 2, APRON_Y + 9.4, z], plantMat);
    for (let z = z0 + 3; z < z1; z += 6) box('Concourse mullion', [0.14, 3.4, 0.12], [fx - 0.1, 1.9, z], M.mullion, { cast: false });
  }
  const tails = ['#c8432e', '#2f9a55', '#e8b21c', '#8a4fd1', '#13294f', '#ef7a1f'];
  [-100, -140, -175, 76, 114, 152].forEach((z, i) => {
    box('Other jet bridge', [18, 2.8, 2.6], [-11, 1.4, z], plantMat);
    for (const dz of [-0.9, 0.9]) cylinder('Other jet bridge leg', 0.15, 0.15, -APRON_Y, [-17, APRON_Y / 2, z + dz], M.darkSteel, 8);
    box('Gate number board', [0.1, 1.4, 2.2], [-2.2, 3.6, z], M.navyDeep);
    distantJet(-26, z - 1, 0, tails[i]);
  });
  distantJet(-80, -40, Math.PI / 2, '#c8432e', 0.9);
  distantJet(-95, 55, -Math.PI / 2, '#13294f', 0.9);
  // Low, hazy ground on the horizon (the country around Toronto is flat)
  world.add(createMountainRange(APRON_Y));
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
  const gateSign = plane('Gate departures monitor', [1.6, 3.55, -9.68], [2.6, 0.9], screenTexture('V-312 · TOKYO', [{ text: 'Departs 20:40 · Now boarding', color: '#7fe3d8', size: 40 }, { text: 'Boarding pass with seat required', size: 30 }], { titleSize: 62 }));
  box('Gate monitor bezel', [2.7, 1.0, 0.08], [1.6, 3.55, -9.73], M.black);
  scene.userData.gateSign = gateSign; gateSign.userData.noBatch = true;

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
  box('Destination lightbox', [2.1, 0.62, 0.12], [0, 1.95, zFar + 0.08], M.black);
  plane('Jet bridge sign', [0, 1.95, zFar + 0.145], [2.0, 0.54], canvasTexture((g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#12254a'); grd.addColorStop(1, '#0a1630'); g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f3b234'; g.fillRect(0, h - 22, w, 22);
    // arrow pointing left (toward the aircraft)
    g.beginPath(); g.moveTo(70, h / 2 - 8); g.lineTo(170, h / 2 - 98); g.lineTo(170, h / 2 - 44); g.lineTo(290, h / 2 - 44); g.lineTo(290, h / 2 + 28); g.lineTo(170, h / 2 + 28); g.lineTo(170, h / 2 + 82); g.closePath(); g.fill();
    g.fillStyle = '#ffffff'; g.textBaseline = 'alphabetic'; g.font = '700 150px "Segoe UI", Arial, sans-serif'; g.fillText('TOKYO', 350, 180);
    g.fillStyle = '#9fc4e8'; g.font = '600 66px "Segoe UI", Arial, sans-serif'; g.fillText('V-312  ·  Forward door  ·  Gate 03', 354, 268);
    g.fillStyle = '#f3b234'; g.font = '700 70px "Segoe UI", Arial, sans-serif'; g.textAlign = 'right'; g.fillText('V-AIR', w - 50, 92);
  }, 2048, 552));
  plane('Jet bridge carpet arrow', [-4, 0.01, zTurn], [1.2, 0.5], canvasTexture((g, w, h) => {
    g.fillStyle = '#4a525c'; g.fillRect(0, 0, w, h); g.fillStyle = '#f3b234';
    g.beginPath(); g.moveTo(40, h / 2 - 30); g.lineTo(w - 140, h / 2 - 30); g.lineTo(w - 140, 20); g.lineTo(w - 20, h / 2); g.lineTo(w - 140, h - 20); g.lineTo(w - 140, h / 2 + 30); g.lineTo(40, h / 2 + 30); g.fill();
  }, 512, 200), [-Math.PI / 2, 0, Math.PI]);
}

// ---------------------------------------------------------------------------
// Cabin interior (double-decker)
// Main deck: cockpit, entry with stairs, Business 1–7, Economy 10–19, and walk-in bathrooms where the seat map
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
  pillow: material('#b8862b', 0.8, 0), runner: material('#1c2742', 0.95, 0),
};
cabinMat.reveal.side = THREE.DoubleSide; cabinMat.bezel.side = THREE.DoubleSide;
// Ensure all interior fuselage, cabin, lavatory & partition materials render solidly from every angle (never see-through)
cabinMat.shell.side = THREE.DoubleSide; cabinMat.wall.side = THREE.DoubleSide;
cabinMat.lavWall.side = THREE.DoubleSide; cabinMat.bin.side = THREE.DoubleSide;
M.brass = cabinMat.brass;
const serviceLightMat = material('#ffffff', 0.3, 0, '#e3edff', 1.2); // cooler light in crew and service areas
// A flush ceiling light: a satin frame, the diffuser sitting just inside it, and two slim cross bars
function lightPanel(name, size, pos, mat = serviceLightMat) {
  const [w, , d] = size, [x, y, z] = pos;
  rbox(`${name} frame`, [w + 0.05, 0.022, d + 0.05], [x, y + 0.004, z], podMat.console, 0.008).castShadow = false;
  box(name, [w - 0.03, 0.012, d - 0.03], [x, y - 0.004, z], mat, { cast: false });
  const long = d > w, n = 2; for (let i = 1; i <= n; i++) box(`${name} bar`, long ? [w, 0.006, 0.012] : [0.012, 0.006, d], long ? [x, y - 0.011, z - d / 2 + d * i / (n + 1)] : [x - w / 2 + w * i / (n + 1), y - 0.011, z], podMat.console, { cast: false });
}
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
// Business pod (1-2-1): tall stone-coloured privacy shell with a champagne rail and inlay, deep navy leather seat, sand headrest, seatbelt,
// a side console with a lamp and a little side table, and an ottoman in front. Faces -z; window pods angle
// slightly toward their window. Returns the pod group (its position is the seat centre on the floor).
const podMat = {
  shell: material('#d3cec4', 0.55, 0.05), shellDark: material('#a09a90', 0.5, 0.1), trim: material('#b79a6c', 0.34, 0.75),
  cushion: material('#22346f', 0.85, 0), head: material('#b3a48f', 0.7, 0), kick: material('#2a2d33', 0.5, 0.3), stitch: material('#8f846f', 0.8, 0), belt: material('#1c1e22', 0.6, 0.2),
  console: material('#5c636b', 0.45, 0.25), table: material('#d9dcdf', 0.35, 0.1), lamp: material('#fff3d6', 0.3, 0, '#ffe6b0', 1.2),
  veneer: material('#6b4a33', 0.45, 0.05),
};
// Sculpted geometry helpers for furniture: walls that follow a curved plan, and profiles extruded sideways.
// A wall `t` thick following the centre line `pts` (plan view, [x, z] pairs), standing `h` tall, edges bevelled.
function planWall(name, pts, t, h, mat, parent, y0 = 0, bevel = 0.012) {
  const L = [], R = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l * t / 2, nz = dx / l * t / 2;
    L.push(new THREE.Vector2(p[0] + nx, -(p[1] + nz))); R.push(new THREE.Vector2(p[0] - nx, -(p[1] - nz)));
  });
  const shape = new THREE.Shape([...L, ...R.reverse()]);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: h - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: Math.min(bevel, t * 0.4), bevelSegments: 3, curveSegments: 6 });
  geo.rotateX(-Math.PI / 2); geo.translate(0, y0 + bevel, 0);
  return mesh(toCreasedNormals(geo, 0.7), mat, [0, 0, 0], name, parent);
}
// Rounded-corner centre line: straight runs joined by an arc of radius r at each inner corner
function roundedPath(corners, r, seg = 8) {
  const out = [corners[0]];
  for (let i = 1; i < corners.length - 1; i++) {
    const [p, c, n] = [corners[i - 1], corners[i], corners[i + 1]];
    const d1 = [p[0] - c[0], p[1] - c[1]], d2 = [n[0] - c[0], n[1] - c[1]], l1 = Math.hypot(...d1), l2 = Math.hypot(...d2);
    const a = [c[0] + d1[0] / l1 * r, c[1] + d1[1] / l1 * r], b = [c[0] + d2[0] / l2 * r, c[1] + d2[1] / l2 * r];
    for (let k = 0; k <= seg; k++) { const t = k / seg, u = 1 - t; out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]); }
  }
  out.push(corners[corners.length - 1]); return out;
}
// A side profile ([z, y] pairs, closed) extruded `w` wide across x, centred on x = 0, with soft bevelled edges
function profileSolid(name, prof, w, mat, parent, bevel = 0.025) {
  const shape = new THREE.Shape(prof.map(([z, y]) => new THREE.Vector2(-z, y)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: w - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 12 });
  geo.rotateY(Math.PI / 2); geo.translate(-w / 2 + bevel, 0, 0);
  return mesh(toCreasedNormals(geo, 0.7), mat, [0, 0, 0], name, parent);
}
function cabinPod(x, z, letter, name, hasBackKit = true) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.name = name; world.add(g);
  const win = letter === 'A' || letter === 'D', dir = letter === 'A' || letter === 'B' ? -1 : 1; // -1 port, +1 starboard
  if (win) g.rotation.y = -dir * 0.1; // angled slightly toward the window
  const so = win ? dir * 0.12 : dir * 0.06; // seat offset toward the window (or toward the aisle-side wall for the centre pair)
  g.userData.seatX = so;
  const inner = new THREE.Group(); g.add(inner);
  // Compact shell (local z -0.5 to 0.55) so there is a walkway between one pod's back and the next pod's ottoman
  const W = 1.04, H = 1.18, zb = 0.52, zf = -0.48;
  const aisleSide = win ? -dir : dir; // side of the pod that faces the aisle
  // Privacy shell: one moulded wall wrapping from the far side, across the back, round a soft corner and down the aisle side
  const path = roundedPath([[-aisleSide * W / 2, zb], [aisleSide * W / 2, zb], [aisleSide * W / 2, zf]], 0.22);
  planWall(`${name} shell`, path, 0.06, H, podMat.shell, inner);
  planWall(`${name} shell trim`, path, 0.085, 0.04, podMat.trim, inner, H - 0.005, 0.015);
  planWall(`${name} shell inlay`, path, 0.0865, 0.009, podMat.trim, inner, 0.72, 0.001); // a fine metal line, and a dark kick band where shoes scuff
  planWall(`${name} shell kick`, path, 0.0845, 0.09, podMat.kick, inner, 0.004, 0.002);
  // Lower wall on the window side, with a wood-veneer cap
  const lowWall = planWall(`${name} low wall`, [[-aisleSide * W / 2, zb - 0.05], [-aisleSide * W / 2, zf + 0.04]], 0.05, 0.7, podMat.shellDark, inner);
  const lowCap = planWall(`${name} low wall cap`, [[-aisleSide * W / 2, zb - 0.05], [-aisleSide * W / 2, zf + 0.04]], 0.07, 0.03, podMat.veneer, inner, 0.7, 0.01);
  // The pod is turned towards the window, so follow the curve of the hull with the low wall or its foot shows outside the plane
  if (win) for (const m of [lowWall, lowCap]) {
    const p = m.geometry.attributes.position, c = Math.cos(g.rotation.y), sn = Math.sin(g.rotation.y);
    for (let i = 0; i < p.count; i++) {
      const over = dir * (x + p.getX(i) * c + p.getZ(i) * sn - AC.x) - (skinX(p.getY(i)) - 0.03);
      if (over > 0) p.setX(i, p.getX(i) - dir * over / c);
    }
    m.geometry.computeBoundingBox(); m.geometry.computeBoundingSphere();
  }
  if (win) {
    // Side console: brushed body, veneer top, a seat-control panel and a reading lamp on a curved arm
    rbox(`${name} console`, [0.2, 0.64, 0.7], [aisleSide * 0.36, 0.32, -0.08], podMat.console, 0.04, inner);
    rbox(`${name} side table`, [0.25, 0.025, 0.72], [aisleSide * 0.36, 0.655, -0.08], podMat.veneer, 0.01, inner);
    rbox(`${name} control panel rim`, [0.1, 0.006, 0.15], [aisleSide * 0.36, 0.6695, 0.12], podMat.trim, 0.0028, inner).castShadow = false;
    rbox(`${name} control panel`, [0.09, 0.008, 0.14], [aisleSide * 0.36, 0.6702, 0.12], M.black, 0.0035, inner).castShadow = false;
    for (let i = 0; i < 3; i++) {
      const bz = 0.075 + i * 0.045;
      cylinder(`${name} seat button ring`, 0.0145, 0.0145, 0.002, [aisleSide * 0.36, 0.6748, bz], PM.satin, 24, inner).castShadow = false;
      cylinder(`${name} seat button`, 0.0115, 0.0125, 0.005, [aisleSide * 0.36, 0.6765, bz], i === 0 ? podMat.lamp : PM.dark, 24, inner).castShadow = false;
      if (i) box(`${name} seat button mark`, [0.009, 0.0008, 0.0018], [aisleSide * 0.36, 0.6794, bz], PM.white, { parent: inner, cast: false });
    }
    const arm = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.26, 0), new THREE.Vector3(-aisleSide * 0.12, 0.3, -0.05)), 12, 0.007, 6), M.chrome);
    arm.position.set(aisleSide * 0.36, 0.66, 0.26); inner.add(arm);
    const shade = cylinder(`${name} lamp`, 0.02, 0.045, 0.05, [aisleSide * 0.36 - aisleSide * 0.12, 0.94, 0.21], podMat.lamp, 16, inner); shade.rotation.x = 0.3;
  }
  // The seat: pedestal, a deep cushion with a piped front edge, a sculpted back with lumbar support, a winged headrest
  rbox(`${name} seat base`, [0.5, 0.3, 0.5], [so, 0.17, 0.06], podMat.console, 0.05, inner);
  const sg = new THREE.Group(); sg.position.x = so; inner.add(sg);
  rbox(`${name} cushion`, [0.58, 0.15, 0.6], [0, 0.415, 0.02], podMat.cushion, 0.065, sg);
  const pipe = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.52, 4, 8), podMat.head); pipe.rotation.z = Math.PI / 2; pipe.position.set(0, 0.47, -0.275); sg.add(pipe);
  profileSolid(`${name} seat back`, [[0.25, 0.47], [0.33, 0.47], [0.4, 0.62], [0.42, 0.8], [0.47, 1.2], [0.33, 1.2], [0.29, 0.8], [0.26, 0.64]], 0.56, podMat.cushion, sg, 0.035);
  for (const s of [-1, 1]) { const bol = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.5, 4, 10), podMat.cushion); bol.position.set(s * 0.25, 0.86, 0.34); bol.rotation.x = 0.16; sg.add(bol); }
  // Channel-stitched back and cushion: soft raised pads with the seams between them
  for (let i = 0; i < 4; i++) {
    const pad = rbox(`${name} back pad`, [0.38, 0.105, 0.05], [0, 0.72 + i * 0.112, 0.3 + i * 0.017], podMat.cushion, 0.022, sg); pad.rotation.x = 0.15; pad.castShadow = false;
  }
  for (let i = 0; i < 3; i++) rbox(`${name} cushion pad`, [0.17, 0.03, 0.42], [(i - 1) * 0.178, 0.487, -0.03], podMat.cushion, 0.013, sg).castShadow = false;
  // Headrest: one curved pad whose ends wrap forward, with a stitched seam and a paper-white cover
  planWall(`${name} headrest`, roundedPath([[-0.27, 0.32], [-0.2, 0.42], [0.2, 0.42], [0.27, 0.32]], 0.06), 0.06, 0.21, podMat.head, sg, 1.2, 0.024);
  planWall(`${name} headrest seam`, roundedPath([[-0.27, 0.32], [-0.2, 0.42], [0.2, 0.42], [0.27, 0.32]], 0.06), 0.107, 0.003, podMat.stitch, sg, 1.302, 0.0008);
  for (const s of [-1, 1]) box(`${name} seatbelt`, [0.06, 0.012, 0.46], [s * 0.12, 0.497, -0.02], podMat.belt, { parent: sg, cast: false });
  rbox(`${name} buckle`, [0.08, 0.02, 0.05], [0, 0.5, -0.24], M.chrome, 0.008, sg);
  for (const s of [-1, 1]) {
    rbox(`${name} armrest`, [0.08, 0.07, 0.5], [s * 0.33, 0.62, 0.04], podMat.head, 0.03, sg);
    rbox(`${name} armrest base`, [0.07, 0.15, 0.46], [s * 0.33, 0.52, 0.05], podMat.console, 0.025, sg);
  }
  // Seat number plate on the aisle side of the shell, so every pod says which seat it is (B and C especially)
  {
    const px = aisleSide * (W / 2 + 0.045), ry = aisleSide * Math.PI / 2;
    rbox(`${name} number plate`, [0.012, 0.15, 0.25], [px, 0.98, 0], podMat.trim, 0.005, inner).castShadow = false;
    const num = plane(`${name} number`, [px + aisleSide * 0.01, 0.98, 0], [0.23, 0.13], signTexture(name.replace('Seat ', ''), { size: 150, w: 256, h: 144 }), [0, ry, 0], inner);
    num.material.side = THREE.FrontSide;
  }
  // Ottoman: a leather-topped footrest on a brushed plinth
  rbox(`${name} ottoman`, [0.46, 0.28, 0.2], [so, 0.14, -0.38], podMat.shellDark, 0.04, inner);
  rbox(`${name} ottoman cushion`, [0.44, 0.06, 0.19], [so, 0.31, -0.38], podMat.cushion, 0.028, inner);
  // On the back of the shell, for whoever sits behind: a seat-back TV, a folded tray table and a seat pocket (omitted on last Business row)
  if (hasBackKit) seatBackKit(inner, 0, zb + 0.035, 1.0, 0.36, name);
  return g;
}
// Seat-back screen (blank until a later puzzle uses it), folded tray table and stowage pocket, on a seat back facing +z
const seatScreens = {};
const kitMat = { tray: material('#7d848c', 0.5, 0.1), latch: material('#c9ccd0', 0.4, 0.4), pocket: material('#3a4150', 0.9, 0), gap: material('#23272d', 0.7, 0.1), inset: material('#8b929a', 0.42, 0.12), hem: material('#2b313d', 0.8, 0), magazine: material('#c9b48c', 0.45, 0) };
function seatBackKit(parent, x, z, screenY, screenW, name, pocketY = 0.34) {
  const sw = screenW, sh = screenW * 0.6;
  rbox(`${name} screen bezel`, [sw + 0.04, sh + 0.04, 0.025], [x, screenY, z], M.black, 0.01, parent);
  const tex = kitMat.idleTex ||= screenTexture('V-AIR', [{ text: 'Welcome aboard', size: 40 }], { titleSize: 70 }); // one picture for every idle screen
  const scr = plane(`${name} seat-back screen`, [x, screenY, z + 0.014], [sw, sh], tex, [0, 0, 0], parent);
  scr.material.side = THREE.FrontSide; scr.userData.seat = name.replace('Seat ', '');
  seatScreens[scr.userData.seat] = scr;
  // Folded tray in a dark surround with a raised rim and a turn-catch; a stitched pocket with a padded hem and a magazine in it.
  // (Low-detail rounding: there is one of these on every seat.)
  const soft = (part, size, pos, mat, r) => { const m = mesh(new RoundedBoxGeometry(...size, 1, r), mat, pos, `${name} ${part}`, parent); m.castShadow = false; return m; };
  const th = sw * 0.62, ty = screenY - sh / 2 - 0.05 - th / 2;
  soft('tray surround', [sw + 0.076, th + 0.016, 0.012], [x, ty, z + 0.002], kitMat.gap, 0.004);
  soft('tray table', [sw + 0.06, th, 0.02], [x, ty, z + 0.006], kitMat.tray, 0.006);
  soft('tray inset', [sw + 0.02, th - 0.055, 0.004], [x, ty - 0.012, z + 0.0155], kitMat.inset, 0.0015);
  soft('tray latch', [0.018, 0.046, 0.014], [x, ty + th / 2 + 0.002, z + 0.021], kitMat.latch, 0.005);
  soft('seat pocket', [sw + 0.02, 0.16, 0.034], [x, pocketY, z + 0.009], kitMat.pocket, 0.012);
  soft('pocket hem', [sw + 0.028, 0.018, 0.039], [x, pocketY + 0.074, z + 0.0095], kitMat.hem, 0.007);
  soft('pocket seam', [sw - 0.02, 0.003, 0.003], [x, pocketY - 0.055, z + 0.026], kitMat.hem, 0.001);
  soft('pocket magazine', [Math.min(0.17, sw * 0.6), 0.1, 0.006], [x + sw * 0.16, pocketY + 0.075, z + 0.006], kitMat.magazine, 0.001);
  box(`${name} pocket card`, [0.1, 0.05, 0.005], [x - 0.05, pocketY + 0.09, z + 0.022], M.white, { parent, cast: false });
}
// Shared console between the centre pair, with a raised privacy divider
function centrePairConsole(x, z) {
  rbox('Centre console', [0.26, 0.66, 0.8], [x, 0.33, z], podMat.console, 0.03);
  box('Centre side table', [0.3, 0.03, 0.36], [x, 0.68, z - 0.2], podMat.table);
  rbox('Privacy divider', [0.04, 0.5, 0.8], [x, 0.98, z], podMat.shell, 0.015);
  box('Privacy divider trim', [0.06, 0.035, 0.8], [x, 1.24, z], podMat.trim);
  for (const dx of [-0.08, 0.08]) cylinder('Console lamp', 0.04, 0.05, 0.1, [x + dx, 0.75, z + 0.25], podMat.lamp, 12);
}

function cabinSeat(x, z, business, name, y0 = 0, matOverride, lamp = false, shellMat = cabinMat.bizShell, trimMat = cabinMat.barWood) {
  const g = new THREE.Group(); g.position.set(x, y0, z); g.name = name; world.add(g);
  const d = business ? { w: 0.72, depth: 0.8, backH: 1.0, backZ: 0.36, head: 1.5 } : { w: 0.46, depth: 0.5, backH: 0.75, backZ: 0.22, head: 1.22 };
  const mat = matOverride || (business ? cabinMat.bizSeat : cabinMat.ecoSeat);
  rbox(`${name} base`, [d.w - 0.08, 0.3, d.depth - 0.1], [0, 0.18, 0], M.darkSteel, 0.03, g);
  rbox(`${name} cushion`, [d.w, business ? 0.18 : 0.12, d.depth - 0.04], [0, business ? 0.42 : 0.4, -0.02], mat, business ? 0.07 : 0.04, g);
  const back = rbox(`${name} back`, [d.w, d.backH, business ? 0.2 : 0.1], [0, 0.45 + d.backH / 2, d.backZ], mat, business ? 0.08 : 0.04, g);
  back.rotation.x = 0.12;
  rbox(`${name} headrest`, [d.w * 0.8, 0.18, 0.1], [0, d.head, d.backZ + 0.07], business ? shellMat : mat, 0.04, g);
  if (!business) {
    // A leather headrest cover with folding ears, and stitched panels down the back
    rbox(`${name} headrest cover`, [d.w * 0.7, 0.15, 0.05], [0, d.head, d.backZ + 0.03], podMat.head, 0.022, g).castShadow = false;
    for (const s of [-1, 1]) { const ear = rbox(`${name} headrest ear`, [0.07, 0.15, 0.04], [s * d.w * 0.38, d.head, d.backZ - 0.005], podMat.head, 0.018, g); ear.rotation.y = -s * 0.6; ear.castShadow = false; }
    for (let i = 0; i < 2; i++) { const p = rbox(`${name} back panel`, [d.w * 0.76, 0.22, 0.03], [0, 0.66 + i * 0.235, d.backZ - 0.066 + i * 0.028], mat, 0.013, g); p.rotation.x = 0.12; p.castShadow = false; }
    for (const s of [-1, 1]) box(`${name} armrest`, [0.05, 0.05, d.depth * 0.7], [s * (d.w / 2 + 0.02), 0.6, 0], M.darkSteel, { parent: g });
    seatBackKit(g, 0, d.backZ + 0.1, 0.98, 0.22, name, 0.56);
    return g;
  }
  // Business: a cream privacy shell with walnut trim, padded armrests, a cushion, and a reading lamp between pairs
  rbox(`${name} shell`, [d.w + 0.1, 1.42, 0.06], [0, 0.71, d.backZ + 0.16], shellMat, 0.03, g);
  box(`${name} shell trim`, [d.w + 0.12, 0.03, 0.08], [0, 1.43, d.backZ + 0.16], trimMat, { parent: g });
  for (const s of [-1, 1]) {
    rbox(`${name} wing`, [0.04, 1.0, d.depth + 0.1], [s * (d.w / 2 + 0.03), 0.5, 0.02], shellMat, 0.015, g);
    box(`${name} wing trim`, [0.06, 0.025, d.depth + 0.1], [s * (d.w / 2 + 0.03), 1.01, 0.02], trimMat, { parent: g });
    rbox(`${name} armrest`, [0.09, 0.07, d.depth * 0.7], [s * (d.w / 2 - 0.04), 0.66, 0], cabinMat.leather, 0.03, g);
  }
  rbox(`${name} cushion pillow`, [d.w * 0.55, 0.26, 0.09], [0, 0.82, d.backZ - 0.14], cabinMat.pillow, 0.04, g).rotation.x = 0.12;
  if (lamp) {
    cylinder(`${name} lamp stem`, 0.012, 0.012, 0.22, [d.w / 2 + 0.03, 1.12, -0.2], M.brass, 8, g);
    cylinder(`${name} lamp shade`, 0.04, 0.06, 0.07, [d.w / 2 + 0.03, 1.25, -0.2], cabinMat.warmLight, 14, g).castShadow = false;
  }
  return g;
}
// People: Quaternius CC0 rigged characters with Idle / Walk / Wave animation (see people.js)
const PEOPLE_ANIM = []; // every person: skipped by static batching, animated in updatePeople
function person(opts) { const p = createPerson(opts); p.userData.noBatch = true; PEOPLE_ANIM.push(p); return p; }
function seatedPassenger(x, z, business, seed) {
  const p = person({ role: 'passenger', seated: true, feetUp: business, seed });
  // Facing forward (-z), hips on the cushion
  p.rotation.y = Math.PI; p.position.set(x, business ? -0.02 : -0.08, z + (business ? 0.12 : 0.04));
  world.add(p);
  return p;
}

// Things that start locked and open later in the game. Each lock is a collider that can be switched off.
const LOCKS = {};
let closeCrewBunks = () => {}; // set by makeCrewRest: draws both bunk curtains once the crew go on their break
function lockable(id, minX, maxX, minZ, maxZ, level, onOpen) {
  const c = { minX, maxX, minZ, maxZ, yMin: level[0], yMax: level[1], on: true };
  colliders.push(c);
  LOCKS[id] = { collider: c, open() { c.on = false; onOpen?.(); } };
}

// Wall across the cabin (along x) at z, clipped so it never pokes through the fuselage; collider keeps the full width.
function crossWall(z, x0, x1, y0, h, mat, level, name = 'Cabin partition') {
  const lim = Math.min(skinX(y0), skinX(y0 + h)) - 0.03;
  const a = Math.max(x0, AC.x - lim), b = Math.min(x1, AC.x + lim);
  if (b > a) box(name, [b - a, h, 0.08], [(a + b) / 2, y0 + h / 2, z], mat);
  block(x0, x1, z - 0.04, z + 0.04, ...level);
}
// Full-height transverse bulkhead whose outer edge hugs the elliptical fuselage inner wall seamlessly from floor to ceiling.
const jointMat = material('#8d877c', 0.7, 0.1), PANELLED = new Set([cabinMat.lavWall, cabinMat.wall]);
function curvedCrossWall(z, x0, x1, y0, h, mat, level, name = 'Cabin partition') {
  const s = new THREE.Shape(), steps = 20;
  const leftHull = x0 <= AC.x - 3.4, rightHull = x1 >= AC.x + 3.4;
  const lx = y => leftHull ? -(skinX(y) + 0.02) : x0 - AC.x;
  const rx = y => rightHull ? (skinX(y) + 0.02) : x1 - AC.x;
  s.moveTo(lx(y0), y0);
  for (let i = 0; i <= steps; i++) s.lineTo(rx(y0 + h * i / steps), y0 + h * i / steps);
  for (let i = steps; i >= 0; i--) s.lineTo(lx(y0 + h * i / steps), y0 + h * i / steps);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: false });
  geo.translate(0, 0, -0.04);
  mesh(geo, mat, [AC.x, 0, z], name);
  // Panel joints, wherever the wall is tall enough to need them
  if (h > 1.8 && PANELLED.has(mat)) {
    const lim = Math.min(skinX(y0), skinX(y0 + h)) - 0.05, a = Math.max(x0, AC.x - lim), b = Math.min(x1, AC.x + lim), n = Math.round((b - a) / 0.8);
    for (let i = 1; i < n; i++) { const j = box('Wall panel joint', [0.005, h - 0.02, 0.083], [a + (b - a) * i / n, y0 + h / 2, z], jointMat, { cast: false }); j.raycast = () => {}; }
  }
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
function exitTex2() {
  return canvasTexture((g, w, h) => {
    g.fillStyle = '#1a1a1a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ff3b2f'; g.font = '800 84px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('EXIT', w / 2, h / 2 + 4);
  }, 256, 112);
}
const LAVS = [];
function vacancyTexture(state) {
  const cols = { LOCKED: ['#7a1414', '#ffd9d4'], OCCUPIED: ['#7a1414', '#ffd9d4'], VACANT: ['#0f5a2c', '#c8ffd8'], OPEN: ['#0f5a2c', '#c8ffd8'] };
  const [bg, fg] = cols[state];
  return canvasTexture((g, w, h) => {
    g.fillStyle = '#15181d'; g.fillRect(0, 0, w, h); g.fillStyle = bg; g.beginPath(); g.roundRect(8, 8, w - 16, h - 16, 14); g.fill();
    g.fillStyle = fg; g.font = '700 84px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(state, w / 2, h / 2 + 4);
  }, 400, 120);
}
let hasHeadphones = false, hasSafetyCard = false;
function setLavSigns(state) { const tex = vacancyTexture(state); for (const l of LAVS) if (!l.open) { l.vac.material.map = tex; l.ind.material.map = tex; l.vac.material.needsUpdate = l.ind.material.needsUpdate = true; } }
function bathroom(side, z0, z1, y0, opts = {}) {
  const cx = AC.x, level = y0 > 1 ? UPPER : MAIN, h = opts.height || (y0 > 1 ? 2.3 : MAIN_CEIL - 0.02);
  const inner = cx + side * (opts.inner || CABIN.aisle), outer = cx + side * (Math.min(skinX(y0), skinX(y0 + h)) - 0.06);
  const lo = Math.min(inner, outer), hi = Math.max(inner, outer), mid = (z0 + z1) / 2;
  const rotIn = side < 0 ? Math.PI / 2 : -Math.PI / 2;
  const brushed = material('#c6cbd1', 0.28, 0.78), satin = material('#d6d9dc', 0.42, 0.22), darkSlot = material('#171a1f', 0.7, 0.15);
  const accentBlue = material('#2574d8', 0.25, 0.1, '#4ea3ff', 1.4), ledWarm = material('#fff5e0', 0.3, 0, '#ffe4b3', 1.35);
  const woodTrim = material('#8f7b65', 0.55, 0.06), amberBottle = material('#7b451c', 0.16, 0.08);
  const soapMat = material('#b7d2de', 0.22, 0.06), paperMat = material('#f4f2ec', 0.92, 0);

  sideWallWithDoor(inner, z0, z1, mid - 0.4, mid + 0.4, y0, h, cabinMat.lavWall, level);
  // Contour both end walls seamlessly all the way into the curved outer fuselage skin
  const wx0 = side < 0 ? cx - 4.15 : inner, wx1 = side < 0 ? inner : cx + 4.15;
  curvedCrossWall(z0, wx0, wx1, y0, h, cabinMat.lavWall, level, 'Bathroom wall');
  curvedCrossWall(z1, wx0, wx1, y0, h, cabinMat.lavWall, level, 'Bathroom wall');
  // Full-height flat composite outer service liner closing the curved fuselage wedge behind toilet, vanity & mirror
  box('Lavatory outer liner', [0.04, h, z1 - z0 - 0.04], [outer + side * 0.02, y0 + h / 2, mid], cabinMat.lavWall);
  // Moulded wall trim strips & baseboard cove for a real widebody composite shell look
  box('Lavatory baseboard', [hi - lo - 0.04, 0.08, 0.018], [(lo + hi) / 2, y0 + 0.04, z0 + 0.01], brushed, { cast: false });
  box('Lavatory baseboard', [hi - lo - 0.04, 0.08, 0.018], [(lo + hi) / 2, y0 + 0.04, z1 - 0.01], brushed, { cast: false });
  box('Lavatory outer wainscot', [0.018, 0.88, z1 - z0 - 0.04], [outer - side * 0.012, y0 + 0.44, mid], satin, { cast: false });

  // Door hinged on the outer corridor face of the aft jamb; swings outward against the aft wall so the interior is fully accessible
  const hinge = new THREE.Group(); hinge.position.set(inner - side * 0.045, y0, mid + 0.4); world.add(hinge);
  hinge.userData.noBatch = true;
  const doorShift = new THREE.Group(); doorShift.position.x = side * 0.045; hinge.add(doorShift);
  const door = rbox('Bathroom door', [0.042, 2.0, 0.8], [0, 1.0, -0.4], cabinMat.lavDoor, 0.006, doorShift);
  // Sculpted brushed-aluminum door frame lip, slatted air-return vent grille, rotary lock knob & handle, coat hook
  for (const f of [-1, 1]) {
    for (const [y, hh] of [[1.48, 0.72], [0.68, 0.56]]) rbox('Door panel inset', [0.01, hh, 0.62], [f * 0.024, y, -0.4], cabinMat.lavDoor, 0.004, doorShift);
    box('Door kick plate', [0.006, 0.16, 0.76], [f * 0.024, 0.085, -0.4], brushed, { parent: doorShift, cast: false });
    // Slatted ventilation grille near the bottom of the door
    box('Door vent frame', [0.008, 0.16, 0.42], [f * 0.024, 0.28, -0.4], darkSlot, { parent: doorShift, cast: false });
    for (let s = 0; s < 5; s++) box('Door vent slat', [0.012, 0.014, 0.4], [f * 0.025, 0.225 + s * 0.027, -0.4], brushed, { parent: doorShift, cast: false });
    // Latch escutcheon & lever handle
    rbox('Door latch plate', [0.01, 0.18, 0.07], [f * 0.026, 0.99, -0.68], brushed, 0.003, doorShift);
    const lever = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(f * 0.032, 0.99, -0.68), new THREE.Vector3(f * 0.058, 0.99, -0.68), new THREE.Vector3(f * 0.058, 0.99, -0.58),
    ]), 10, 0.011, 8, false), M.chrome);
    lever.name = 'Door handle'; doorShift.add(lever);
    // Rotary lock slide knob on interior face
    if (f === side) {
      cylinder('Door lock knob', 0.018, 0.018, 0.018, [f * 0.038, 1.04, -0.68], brushed, 14, doorShift).rotation.z = Math.PI / 2;
      box('Door lock bar', [0.008, 0.008, 0.03], [f * 0.048, 1.04, -0.68], material('#179a48', 0.4, 0, '#1fe368', 0.4), { parent: doorShift, cast: false });
    }
  }
  // Fold-down brushed coat hook inside the door
  const hook = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 0.025, 1.56, -0.25), new THREE.Vector3(side * 0.068, 1.54, -0.25), new THREE.Vector3(side * 0.072, 1.60, -0.25),
  ]), 10, 0.007, 8, false), M.chrome);
  hook.name = 'Coat hook'; doorShift.add(hook);

  const swing = () => { hinge.rotation.y = side * Math.PI * 0.94; };
  if (opts.lock) {
    lockable(opts.lock, inner - 0.04, inner + 0.04, mid - 0.4, mid + 0.4, level, swing);
    remark(door, 'Try the lavatory door', () => (seatbeltOn || !climbDone) ? [null, 'Locked. The lavatories stay shut until the seat belt sign goes off.'] : [null, 'Occupied. A knock comes back from inside.'], 'rattle');
    const vac = wallSign('Vacancy sign', [inner - side * 0.07, y0 > 1 ? y0 + 2.18 : y0 + 2.12, y0 > 1 ? mid + 0.36 : mid], [0.34, 0.1], vacancyTexture('LOCKED'), rotIn);
    const ind = wallSign('Lock indicator', [inner - side * 0.045, y0 + 1.2, mid - 0.25], [0.16, 0.06], vacancyTexture('LOCKED'), rotIn);
    door.userData.lav = { lock: opts.lock, vac, ind, door, open: false };
    LAVS.push(door.userData.lav); vac.userData.noBatch = ind.userData.noBatch = true;
  } else swing();

  // Floor extended to the fuselage curve at floor level with brushed stainless threshold strip
  const floorOuter = cx + side * (skinX(y0 + 0.01) - 0.01);
  const fLo = Math.min(inner, floorOuter), fHi = Math.max(inner, floorOuter);
  box('Bathroom floor', [fHi - fLo, 0.01, z1 - z0 - 0.04], [(fLo + fHi) / 2, y0 + 0.006, mid], cabinMat.tile, { cast: false });
  box('Door threshold strip', [0.09, 0.008, 0.8], [inner, y0 + 0.009, mid], brushed, { cast: false });

  // Moulded recessed ceiling diffuser light, circular air gaspers & illuminated return-to-seat sign
  const ceilX = (inner + outer) / 2;
  rbox('Lav ceiling frame', [0.66, 0.028, 0.66], [ceilX, y0 + h - 0.016, mid], satin, 0.01);
  rbox('Bathroom ceiling light', [0.52, 0.018, 0.52], [ceilX, y0 + h - 0.028, mid], cabinMat.warmLight, 0.006);
  for (const dz of [-0.52, 0.52]) {
    cylinder('Lav air gasper bezel', 0.036, 0.036, 0.02, [ceilX, y0 + h - 0.016, mid + dz], brushed, 16);
    cylinder('Lav air gasper vent', 0.022, 0.022, 0.024, [ceilX, y0 + h - 0.02, mid + dz], darkSlot, 12);
  }
  wallSign('Bathroom sign', [inner - side * 0.045, y0 + 2.05 + (h - 2.05) / 2, y0 > 1 && opts.lock ? mid - 0.16 : mid], [0.62, 0.17], signTexture(opts.label || 'LAVATORY', { size: 70, color: '#f3b234' }), rotIn);
  wallSign('Return to seat sign', [outer - side * 0.032, y0 + h - 0.22, mid], [0.34, 0.085], signTexture('RETURN TO SEAT', { bg: '#221810', color: '#f5b841', size: 32 }), rotIn);

  // --- Sculpted Vacuum Toilet (near forward wall) ---
  const tx = outer - side * 0.44, tz = z0 + 0.42;
  const shroudPts = [
    new THREE.Vector2(0.01, 0), new THREE.Vector2(0.14, 0), new THREE.Vector2(0.16, 0.10),
    new THREE.Vector2(0.19, 0.26), new THREE.Vector2(0.225, 0.36), new THREE.Vector2(0.23, 0.405),
    new THREE.Vector2(0.195, 0.405), new THREE.Vector2(0.145, 0.24), new THREE.Vector2(0.06, 0.14), new THREE.Vector2(0.01, 0.13),
  ];
  const bowlGeo = new THREE.LatheGeometry(shroudPts, 28);
  bowlGeo.scale(1.24, 1.0, 0.94); // elongated oval airplane toilet profile
  const bowl = new THREE.Mesh(bowlGeo, cabinMat.porcelain);
  bowl.name = 'Toilet shroud'; bowl.position.set(tx, y0 + 0.01, tz); bowl.rotation.y = side < 0 ? 0 : Math.PI;
  bowl.castShadow = true; bowl.receiveShadow = true; world.add(bowl);
  // Contoured bevelled toilet seat ring (ExtrudeGeometry oval ring)
  const seatShape = new THREE.Shape(); seatShape.absellipse(0, 0, 0.25, 0.195, 0, Math.PI * 2);
  const seatHole = new THREE.Path(); seatHole.absellipse(0.01, 0, 0.165, 0.125, 0, Math.PI * 2); seatShape.holes.push(seatHole);
  const seatGeo = new THREE.ExtrudeGeometry(seatShape, { depth: 0.018, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 3 });
  seatGeo.rotateX(Math.PI / 2);
  const seatMesh = new THREE.Mesh(seatGeo, cabinMat.porcelain);
  seatMesh.name = 'Toilet seat'; seatMesh.position.set(tx - side * 0.01, y0 + 0.435, tz); world.add(seatMesh);
  // Sculpted hinged cover lid resting upright against the shroud bulkhead (Y = seat depth, Z = seat width after rotateY)
  const lidShape = new THREE.Shape(); lidShape.absellipse(0, 0, 0.188, 0.24, 0, Math.PI * 2);
  const lidGeo = new THREE.ExtrudeGeometry(lidShape, { depth: 0.018, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 3 });
  lidGeo.rotateY(Math.PI / 2);
  const lidMesh = new THREE.Mesh(lidGeo, cabinMat.porcelain);
  lidMesh.name = 'Toilet lid'; lidMesh.position.set(tx + side * 0.21, y0 + 0.67, tz); lidMesh.rotation.z = side * 0.08; world.add(lidMesh);
  // Flush bulkhead housing & glowing blue vacuum flush button
  rbox('Toilet shroud backing', [0.15, 0.88, 0.50], [outer - side * 0.085, y0 + 0.44, tz], satin, 0.03);
  rbox('Flush bezel', [0.025, 0.12, 0.16], [outer - side * 0.162, y0 + 0.82, tz], brushed, 0.008);
  cylinder('Vacuum flush button', 0.032, 0.032, 0.022, [outer - side * 0.175, y0 + 0.82, tz], accentBlue, 20).rotation.z = Math.PI / 2;
  // Wall-mounted brushed stainless toilet roll holder & assist grab bar (TubeGeometry)
  const tpZ = tz + 0.28;
  rbox('TP holder', [0.08, 0.14, 0.16], [outer - side * 0.055, y0 + 0.62, tpZ], brushed, 0.01);
  cylinder('TP roll', 0.048, 0.048, 0.10, [outer - side * 0.075, y0 + 0.60, tpZ], paperMat, 16).rotation.x = Math.PI / 2;
  const grabPath = new THREE.CatmullRomCurve3([
    new THREE.Vector3(outer - side * 0.04, y0 + 0.72, z0 + 0.04),
    new THREE.Vector3(outer - side * 0.16, y0 + 0.72, z0 + 0.04),
    new THREE.Vector3(outer - side * 0.56, y0 + 0.72, z0 + 0.04),
    new THREE.Vector3(outer - side * 0.60, y0 + 0.72, z0 + 0.09),
  ]);
  const gBar = new THREE.Mesh(new THREE.TubeGeometry(grabPath, 16, 0.016, 10, false), brushed);
  gBar.name = 'Toilet grab bar'; world.add(gBar);
  cylinder('Grab flange', 0.032, 0.032, 0.014, [outer - side * 0.03, y0 + 0.72, z0 + 0.04], brushed, 14).rotation.z = Math.PI / 2;
  block(tx - 0.26, tx + 0.26, tz - 0.3, tz + 0.3, ...level);

  // --- Sculpted Vanity Countertop, Hollow Oval Basin, Gooseneck Sensor Faucet & Backlit Mirror (near back wall) ---
  const vx = outer - side * 0.31, vz = z1 - 0.46;
  // Curved corian/marble countertop with rounded bullnose front edge
  const counterShape = new THREE.Shape();
  counterShape.moveTo(0, -0.37); counterShape.lineTo(0.49, -0.37);
  counterShape.quadraticCurveTo(0.58, -0.37, 0.58, -0.26);
  counterShape.lineTo(0.58, 0.26);
  counterShape.quadraticCurveTo(0.58, 0.37, 0.49, 0.37);
  counterShape.lineTo(0, 0.37); counterShape.closePath();
  const cGeo = new THREE.ExtrudeGeometry(counterShape, { depth: 0.042, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 3 });
  cGeo.rotateX(Math.PI / 2);
  if (side > 0) cGeo.rotateY(Math.PI);
  const cTop = new THREE.Mesh(cGeo, cabinMat.marble);
  cTop.name = 'Vanity countertop'; cTop.position.set(outer - side * 0.02, y0 + 0.87, vz); cTop.receiveShadow = true; world.add(cTop);
  // Lower cabinet carcass with seam shadow, recessed stainless TRASH chute flap & kick strip
  rbox('Vanity cabinet', [0.51, 0.82, 0.71], [outer - side * 0.275, y0 + 0.41, vz], satin, 0.018);
  box('Vanity kick plate', [0.46, 0.08, 0.69], [outer - side * 0.26, y0 + 0.04, vz], darkSlot, { cast: false });
  rbox('Trash chute frame', [0.022, 0.19, 0.21], [outer - side * 0.535, y0 + 0.61, vz - 0.14], brushed, 0.01);
  rbox('Trash chute flap', [0.014, 0.14, 0.16], [outer - side * 0.542, y0 + 0.61, vz - 0.14], darkSlot, 0.004);
  // Recessed backsplash curving slightly at bottom
  rbox('Vanity backsplash', [0.04, 0.12, 0.74], [outer - side * 0.035, y0 + 0.93, vz], cabinMat.marble, 0.012);
  // Hollow recessed oval brushed-stainless basin (LatheGeometry) + chrome drain strainer
  const sinkPts = [
    new THREE.Vector2(0.01, 0), new THREE.Vector2(0.04, 0.002), new THREE.Vector2(0.11, 0.02),
    new THREE.Vector2(0.155, 0.075), new THREE.Vector2(0.17, 0.10), new THREE.Vector2(0.195, 0.10),
    new THREE.Vector2(0.195, 0.09), new THREE.Vector2(0.168, 0.088),
  ];
  const sinkGeo = new THREE.LatheGeometry(sinkPts, 28);
  sinkGeo.scale(0.88, 1.0, 1.18);
  const sinkMesh = new THREE.Mesh(sinkGeo, brushed);
  sinkMesh.name = 'Basin'; sinkMesh.position.set(vx - side * 0.04, y0 + 0.785, vz); world.add(sinkMesh);
  cylinder('Basin drain', 0.024, 0.024, 0.01, [vx - side * 0.04, y0 + 0.79, vz], darkSlot, 14);
  // Curved gooseneck chrome sensor faucet (TubeGeometry) + aerator + blue IR eye
  const fBaseX = vx + side * 0.14;
  const fCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(fBaseX, y0 + 0.87, vz),
    new THREE.Vector3(fBaseX, y0 + 1.02, vz),
    new THREE.Vector3(fBaseX - side * 0.04, y0 + 1.09, vz),
    new THREE.Vector3(fBaseX - side * 0.12, y0 + 1.07, vz),
    new THREE.Vector3(fBaseX - side * 0.145, y0 + 1.025, vz),
  ]);
  const faucet = new THREE.Mesh(new THREE.TubeGeometry(fCurve, 20, 0.011, 10, false), M.chrome);
  faucet.name = 'Tap'; world.add(faucet);
  cylinder('Faucet escutcheon', 0.026, 0.028, 0.022, [fBaseX, y0 + 0.88, vz], M.chrome, 16);
  cylinder('Faucet aerator', 0.013, 0.012, 0.016, [fBaseX - side * 0.145, y0 + 1.018, vz], brushed, 12);
  box('Faucet IR eye', [0.008, 0.012, 0.018], [fBaseX - side * 0.015, y0 + 0.91, vz], accentBlue, { cast: false });
  // Sculpted soap dispenser bottle beside the faucet
  const soapPts = [new THREE.Vector2(0.01, 0), new THREE.Vector2(0.032, 0), new THREE.Vector2(0.034, 0.08), new THREE.Vector2(0.024, 0.115), new THREE.Vector2(0.011, 0.12), new THREE.Vector2(0.011, 0.15)];
  const soap = new THREE.Mesh(new THREE.LatheGeometry(soapPts, 16), soapMat);
  soap.name = 'Soap dispenser'; soap.position.set(fBaseX - side * 0.02, y0 + 0.87, vz + 0.22); world.add(soap);
  cylinder('Soap pump collar', 0.015, 0.015, 0.02, [fBaseX - side * 0.02, y0 + 1.015, vz + 0.22], brushed, 12);
  box('Soap pump spout', [0.04, 0.01, 0.012], [fBaseX - side * 0.04, y0 + 1.028, vz + 0.22], brushed, { cast: false });

  // Framed backlit vanity mirror (brushed bezel + glowing warm LED side halos)
  rbox('Mirror frame', [0.032, 0.78, 0.68], [outer - side * 0.03, y0 + 1.46, vz], brushed, 0.01);
  plane('Mirror', [outer - side * 0.048, y0 + 1.46, vz], [0.58, 0.68], null, [0, rotIn, 0]).material = cabinMat.mirror;
  for (const dz of [-0.315, 0.315]) {
    box('Mirror LED strip', [0.012, 0.66, 0.018], [outer - side * 0.05, y0 + 1.46, vz + dz], ledWarm, { cast: false });
  }
  // Recessed brushed-steel paper towel dispenser with folded white towel peeking out
  const ptZ = vz - 0.56;
  rbox('Paper towel cabinet', [0.075, 0.36, 0.26], [outer - side * 0.045, y0 + 1.42, ptZ], brushed, 0.012);
  box('Towel slot', [0.025, 0.022, 0.18], [outer - side * 0.072, y0 + 1.25, ptZ], darkSlot, { cast: false });
  rbox('Paper towel', [0.016, 0.06, 0.14], [outer - side * 0.076, y0 + 1.225, ptZ], paperMat, 0.004);
  // Small wood shelf accent beside mirror
  rbox('Amenity shelf', [0.11, 0.022, 0.24], [outer - side * 0.07, y0 + 1.15, ptZ], woodTrim, 0.006);
  block(vx - 0.3, vx + 0.3, vz - 0.37, vz + 0.37, ...level);

  // --- Upgraded Upper-Deck Spa Shower ---
  if (opts.shower) {
    const sz = mid, sx = outer - side * 0.45;
    rbox('Shower tray', [0.84, 0.055, 0.86], [sx, y0 + 0.028, sz], cabinMat.marble, 0.015);
    box('Shower trench drain', [0.06, 0.008, 0.54], [outer - side * 0.14, y0 + 0.057, sz], brushed, { cast: false });
    for (const dz of [-0.42, 0.42]) {
      box('Shower glass', [0.82, 2.02, 0.018], [sx, y0 + 1.04, sz + dz], cabinMat.glassRail, { cast: false });
      box('Shower glass channel', [0.82, 0.028, 0.032], [sx, y0 + 0.065, sz + dz], brushed, { cast: false });
      box('Shower hinge', [0.038, 0.055, 0.032], [outer - side * 0.06, y0 + 0.52, sz + dz], M.chrome, { cast: false });
      box('Shower hinge', [0.038, 0.055, 0.032], [outer - side * 0.06, y0 + 1.62, sz + dz], M.chrome, { cast: false });
    }
    // Curved rain showerhead arm + wide perforated rain disc
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(outer - side * 0.04, y0 + 1.96, sz),
      new THREE.Vector3(outer - side * 0.24, y0 + 2.08, sz),
      new THREE.Vector3(sx, y0 + 2.09, sz),
      new THREE.Vector3(sx, y0 + 2.03, sz),
    ]);
    const arm = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 18, 0.014, 10, false), M.chrome);
    arm.name = 'Shower arm'; world.add(arm);
    cylinder('Shower head', 0.14, 0.14, 0.022, [sx, y0 + 2.02, sz], M.chrome, 24);
    cylinder('Shower nozzles', 0.125, 0.125, 0.008, [sx, y0 + 2.008, sz], darkSlot, 24);
    // Slide rail + handheld wand + curved hose
    cylinder('Shower slide rail', 0.012, 0.012, 0.68, [outer - side * 0.09, y0 + 1.44, sz - 0.18], brushed, 10);
    cylinder('Shower wand', 0.02, 0.016, 0.18, [outer - side * 0.11, y0 + 1.48, sz - 0.18], M.chrome, 12);
    const hose = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(outer - side * 0.11, y0 + 1.38, sz - 0.18),
      new THREE.Vector3(outer - side * 0.13, y0 + 0.92, sz - 0.14),
      new THREE.Vector3(outer - side * 0.09, y0 + 1.12, sz - 0.02),
    ]), 16, 0.008, 8, false), brushed);
    hose.name = 'Shower hose'; world.add(hose);
    // Backlit recessed shampoo niche with amber apothecary bottles
    rbox('Shampoo niche frame', [0.06, 0.34, 0.42], [outer - side * 0.04, y0 + 1.24, sz + 0.12], brushed, 0.01);
    box('Shampoo niche light', [0.02, 0.015, 0.36], [outer - side * 0.055, y0 + 1.38, sz + 0.12], ledWarm, { cast: false });
    const botPts = [new THREE.Vector2(0.01, 0), new THREE.Vector2(0.03, 0), new THREE.Vector2(0.032, 0.11), new THREE.Vector2(0.016, 0.155), new THREE.Vector2(0.012, 0.185)];
    for (const [dz, bh] of [[0.03, 1.0], [0.14, 0.88]]) {
      const b = new THREE.Mesh(new THREE.LatheGeometry(botPts, 14), amberBottle);
      b.scale.set(1, bh, 1); b.position.set(outer - side * 0.065, y0 + 1.08, sz + dz); world.add(b);
    }
  }
}

// Upper-deck flight deck (Boeing 747-8 / A380 inspired): sits directly on y = AC.upperY so the
// 6-pane wrap-around windshield aligns with the elevated exterior cockpit glazing.
function makeCockpit() {
  const cx = AC.x, U = AC.upperY, F = CABIN.front, W = CABIN.cockpitWall, h = UPPER_CEIL - U;
  const darkTrim = material('#171b21', 0.72, 0.2), slatePanel = material('#262c35', 0.56, 0.28);
  const bezelMat = material('#111419', 0.42, 0.35), rubberMat = material('#16181c', 0.9, 0.05);
  const yokeMat = material('#1e2228', 0.5, 0.25), redGuard = material('#b82424', 0.4, 0.12);
  const greenLed = material('#123018', 0.3, 0, '#3dff85', 1.7), amberLed = material('#3a2608', 0.3, 0, '#ffb233', 1.6);
  const redLed = material('#3a0d0d', 0.3, 0, '#ff3030', 2.0);
  const hudGlass = new THREE.MeshPhysicalMaterial({ color: '#8ff0d8', emissive: '#38e8b8', emissiveIntensity: 0.28, roughness: 0.06, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide });

  // Curved armored rear cockpit bulkhead at W, contoured flush to the fuselage ellipse
  curvedCrossWall(W, cx - 3.95, cx - 0.52, U, h, cabinMat.wall, UPPER, 'Cockpit wall');
  curvedCrossWall(W, cx + 0.52, cx + 3.95, U, h, cabinMat.wall, UPPER, 'Cockpit wall');
  box('Cockpit door header', [1.06, h - 2.04, 0.09], [cx, U + 2.04 + (h - 2.04) / 2, W], cabinMat.wall);
  for (const sx of [-0.52, 0.52]) box('Cockpit door jamb', [0.055, 2.04, 0.13], [cx + sx, U + 1.02, W], cabinMat.panel, { cast: false });

  // Reinforced flight deck door on a dedicated outer-face hinge pivot so peephole, handles & deadbolt all swing cleanly outward with the leaf
  const cdoorPivot = new THREE.Group(); cdoorPivot.name = 'Cockpit door pivot';
  cdoorPivot.position.set(cx - 0.49, U, W + 0.04); cdoorPivot.userData.noBatch = true; world.add(cdoorPivot);
  const cdoor = rbox('Cockpit door', [0.98, 2.02, 0.075], [0.49, 1.01, -0.04], cabinMat.lavDoor, 0.02, cdoorPivot);
  cylinder('Cockpit peephole', 0.022, 0.022, 0.094, [0.49, 1.56, -0.04], M.chrome, 14, cdoorPivot).rotation.x = Math.PI / 2;
  // armoured leaf: raised panels, a steel edge and kick plate, a lever on a long plate and a deadbolt
  for (const f of [-1, 1]) {
    const zf = -0.04 + f * 0.0385;
    for (const [y, hh] of [[1.47, 0.62], [0.62, 0.66]]) { rbox('Cockpit door panel', [0.68, hh, 0.012], [0.43, y, zf], cabinMat.lavDoor, 0.005, cdoorPivot).castShadow = false; }
    rbox('Cockpit kick plate', [0.92, 0.17, 0.006], [0.49, 0.105, zf], PM.satin, 0.0025, cdoorPivot).castShadow = false;
    leverHandle(cdoorPivot, [0.875, 1.02, zf], [0, f > 0 ? 0 : Math.PI, 0], -f);
  }
  cylinder('Cockpit peephole ring', 0.034, 0.034, 0.088, [0.49, 1.56, -0.04], PM.satin, 22, cdoorPivot).rotation.x = Math.PI / 2;
  cylinder('Cockpit deadbolt', 0.024, 0.026, 0.014, [0.875, 1.22, 0.003], PM.steel, 22, cdoorPivot).rotation.x = Math.PI / 2; rbox('Cockpit deadbolt keyway', [0.004, 0.016, 0.003], [0.875, 1.22, 0.0105], PM.black, 0.001, cdoorPivot);
  box('Cockpit deadbolt inside', [0.08, 0.06, 0.035], [0.85, 1.18, -0.092], M.darkSteel, { parent: cdoorPivot, cast: false });
  rbox('Cockpit keypad', [0.12, 0.2, 0.03], [cx + 0.64, U + 1.24, W + 0.05], PM.dark, 0.01); rbox('Cockpit keypad rim', [0.136, 0.216, 0.016], [cx + 0.64, U + 1.24, W + 0.046], PM.steel, 0.007);
  for (let r = 0; r < 4; r++) for (let k = 0; k < 3; k++) rbox('Cockpit key', [0.023, 0.021, 0.008], [cx + 0.609 + k * 0.031, U + 1.284 - r * 0.03, W + 0.067], PM.key, 0.003).castShadow = false;
  const keypadLed = box('Cockpit keypad light', [0.025, 0.02, 0.01], [cx + 0.64, U + 1.32, W + 0.07], redLed, { cast: false });
  keypadLed.userData.noBatch = true;
  lockable('flightDeck', cx - 0.52, cx + 0.52, W - 0.05, W + 0.05, UPPER, () => {
    cdoorPivot.rotation.y = -Math.PI * 0.56;
    cdoor.userData.kind = null;
    keypadLed.material = greenLed;
  });
  remark(cdoor, 'Try the flight deck door', [null, 'Locked from the inside. The keypad light is red.'], 'rattle');
  wallSign('Cockpit sign', [cx, U + 2.04 + (h - 2.04) / 2, W + 0.048], [0.84, 0.2], signTexture('FLIGHT DECK', { sub: 'AUTHORIZED PERSONNEL', size: 68, subSize: 28 }));

  // Dark acoustic cockpit floor mat & side cheek liners grounding the flight deck forward of W
  box('Cockpit acoustic floor', [5.6, 0.014, W - F - 0.04], [cx, U + 0.007, (F + W) / 2], material('#242930', 0.92, 0.04), { cast: false });
  for (const s of [-1, 1]) {
    box('Cockpit side liner', [0.12, h - 0.1, W - F - 0.25], [cx + s * 2.52, U + h / 2, (F + W) / 2 + 0.06], darkTrim, { cast: false });
    box('Cockpit nose cheek', [1.1, 1.32, 0.18], [cx + s * 2.22, U + 0.66, F + 0.42], darkTrim);
  }
  // Forward curved dark nose bulkhead closing off below the windshield sill with zero gaps
  box('Cockpit lower nose wall', [4.8, 0.92, 0.22], [cx, U + 0.46, F + 0.10], darkTrim);
  box('Cockpit upper eyebrow', [4.7, 0.34, 0.56], [cx, U + 2.18, F + 0.32], darkTrim);

  // Elevated wrap-around 6-pane flight deck windshield matching exterior sill (y ≈ 3.9–4.9 m)
  const winGlass = material('#7cb8df', 0.08, 0.15, '#9cd0f2', 0.95); winGlass.side = THREE.DoubleSide;
  const panes = [
    [-1.95, 0.88, 0.72, 0.78], [-1.22, 0.44, 0.78, 0.88], [-0.42, 0.06, 0.84, 0.94],
    [0.42, -0.06, 0.84, 0.94], [1.22, -0.44, 0.78, 0.88], [1.95, -0.88, 0.72, 0.78],
  ];
  for (const [dx, rotY, pw, ph] of panes) {
    const pz = F + 0.14 + Math.abs(dx) * Math.abs(dx) * 0.11;
    const w = box('Windshield', [pw, ph, 0.03], [cx + dx, U + 1.48, pz], winGlass, { cast: false });
    w.rotation.set(-0.32, rotY, 0);
    const fr = box('Windshield mullion', [0.075, ph + 0.14, 0.11], [cx + dx + (dx < 0 ? -pw / 2 : pw / 2), U + 1.48, pz], darkTrim, { cast: false });
    fr.rotation.set(-0.32, rotY, 0);
    // Windshield sill trim rail
    const sill = box('Windshield sill', [pw + 0.08, 0.07, 0.14], [cx + dx, U + 1.07, pz + 0.14], slatePanel, { cast: false });
    sill.rotation.set(0, rotY, 0);
  }
  box('Windshield frame top', [4.55, 0.14, 0.30], [cx, U + 1.94, F + 0.22], darkTrim);
  box('Windshield centre post', [0.11, 0.98, 0.15], [cx, U + 1.48, F + 0.17], darkTrim).rotation.x = -0.32;
  // Overhead windshield assist grab handles for crew entry
  for (const s of [-1, 1]) {
    const gh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(cx + s * 0.42, U + 1.92, F + 0.36),
      new THREE.Vector3(cx + s * 0.42, U + 1.84, F + 0.44),
      new THREE.Vector3(cx + s * 0.86, U + 1.84, F + 0.50),
      new THREE.Vector3(cx + s * 0.86, U + 1.92, F + 0.42),
    ]), 16, 0.014, 8, false), M.darkSteel);
    gh.name = 'Cockpit grab handle'; world.add(gh);
  }
  // Illuminated wet standby magnetic compass suspended from center post
  cylinder('Standby compass strut', 0.013, 0.013, 0.16, [cx, U + 1.88, F + 0.31], M.darkSteel, 10);
  rbox('Standby compass housing', [0.12, 0.085, 0.095], [cx, U + 1.79, F + 0.34], bezelMat, 0.018);
  wallSign('Compass face', [cx, U + 1.79, F + 0.39], [0.095, 0.052], canvasTexture((g, w, h) => {
    g.fillStyle = '#0c0f12'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ffbf5e'; g.lineWidth = 3; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
    g.fillStyle = '#ffe5b0'; g.font = '700 28px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('04  N  06', w / 2, h / 2);
  }, 160, 88));

  // Recessed rudder-pedal footwells & dual pivoting aluminum pedals for Captain and First Officer
  for (const s of [-1, 1]) {
    const px = cx + s * 0.78;
    box('Footwell deck', [0.68, 0.02, 0.48], [px, U + 0.02, F + 0.62], rubberMat, { cast: false });
    box('Footwell back', [0.68, 0.46, 0.04], [px, U + 0.24, F + 0.38], rubberMat, { cast: false });
    for (const dp of [-0.15, 0.15]) {
      box('Rudder strut', [0.022, 0.28, 0.026], [px + dp, U + 0.18, F + 0.56], M.darkSteel, { cast: false }).rotation.x = 0.22;
      const ped = rbox('Rudder pedal', [0.11, 0.18, 0.028], [px + dp, U + 0.20, F + 0.60], material('#8c939b', 0.42, 0.68), 0.006);
      ped.rotation.x = -0.35;
      for (let ry = -0.05; ry <= 0.05; ry += 0.05) box('Pedal rib', [0.095, 0.014, 0.032], [px + dp, U + 0.20 + ry, F + 0.605], rubberMat, { cast: false }).rotation.x = -0.35;
    }
  }

  // Deep sculpted main instrument bay (lower knee pads flanking central pedestal & recessed upper console)
  for (const s of [-1, 1]) {
    rbox('Instrument knee bolster', [1.18, 0.68, 0.42], [cx + s * 1.12, U + 0.34, F + 0.34], darkTrim, 0.025);
    box('Avionics vent grille', [0.46, 0.18, 0.03], [cx + s * 1.38, U + 0.42, F + 0.56], rubberMat, { cast: false });
  }
  box('Instrument console core', [3.55, 0.62, 0.38], [cx, U + 0.72, F + 0.42], darkTrim);
  const panel = rbox('Instrument panel', [3.62, 0.66, 0.36], [cx, U + 0.94, F + 0.58], slatePanel, 0.035); panel.rotation.x = -0.32;
  // Deep hooded anti-glare glareshield overhanging the displays to block reflections
  rbox('Glareshield deck', [3.78, 0.095, 0.54], [cx, U + 1.28, F + 0.49], darkTrim, 0.025);
  box('Glareshield underside LED', [2.8, 0.012, 0.035], [cx, U + 1.23, F + 0.62], material('#3a250e', 0.3, 0, '#ffae52', 1.1), { cast: false });
  // Master Warning / Master Caution glare-shield buttons on both sides
  for (const s of [-1, 1]) {
    rbox('Master Warning bezel', [0.16, 0.055, 0.06], [cx + s * 1.02, U + 1.26, F + 0.74], bezelMat, 0.008);
    box('Master Warning lamp', [0.055, 0.034, 0.012], [cx + s * 0.985, U + 1.26, F + 0.772], redLed, { cast: false });
    box('Master Caution lamp', [0.055, 0.034, 0.012], [cx + s * 1.055, U + 1.26, F + 0.772], amberLed, { cast: false });
    // Cockpit digital chronometer clock beside each pilot's outer display
    cylinder('Cockpit clock', 0.048, 0.052, 0.03, [cx + s * 1.62, U + 1.02, F + 0.75], bezelMat, 16).rotation.x = Math.PI / 2 - 0.32;
  }

  // Full Mode Control Panel (MCP) with glowing 7-segment readouts, knurled knobs & lit mode buttons
  rbox('MCP autopilot panel', [1.46, 0.115, 0.14], [cx, U + 1.24, F + 0.71], bezelMat, 0.014);
  wallSign('MCP readout', [cx, U + 1.258, F + 0.782], [1.28, 0.062], canvasTexture((g, w, h) => {
    g.fillStyle = '#080a0d'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#9aa8b8'; g.font = '600 18px sans-serif';
    g.fillText('IAS / MACH', 34, 24); g.fillText('HDG / TRK', 250, 24); g.fillText('ALTITUDE', 474, 24); g.fillText('VERT SPD', 710, 24);
    g.fillStyle = '#ffbe4f'; g.font = '700 40px Consolas, monospace';
    g.fillText('250', 46, 68); g.fillText('047', 260, 68); g.fillText('36000', 458, 68); g.fillText('+1800', 694, 68);
  }, 896, 86));
  for (let i = 0; i < 6; i++) {
    cylinder('MCP knob', 0.018, 0.02, 0.028, [cx - 0.48 + i * 0.19, U + 1.205, F + 0.79], M.chrome, 12).rotation.x = Math.PI / 2;
  }
  for (const bx of [-0.58, -0.34, 0.0, 0.34, 0.58]) {
    box('MCP lit button', [0.048, 0.018, 0.014], [cx + bx, U + 1.205, F + 0.785], bx === 0 ? greenLed : amberLed, { cast: false });
  }

  // Four primary interactive clue displays (SPD, ALT, HDG, FUEL) framed inside deep recessed bezels
  const display = (title, value, sub, color) => canvasTexture((g, w, h) => {
    g.fillStyle = '#05080c'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#2b3b4c'; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#7fe3d8'; g.font = '600 46px Consolas, monospace'; g.fillText(title, 30, 70);
    g.fillStyle = color; g.font = '700 120px Consolas, monospace'; g.fillText(value, 30, 205);
    g.fillStyle = '#9fb1c2'; g.font = '36px Consolas, monospace'; g.fillText(sub, 30, 265);
  }, 512, 300);
  const displays = [['SPD', '250', 'KNOTS', '#f3f6f8'], ['ALT', '36000', 'FEET', '#f3b234'], ['HDG', '047', 'DEGREES', '#f3f6f8'], ['FUEL', '82%', 'TOTAL', '#7fe3d8']];
  displays.forEach(([t, v, s, c], i) => {
    const dx = cx - 1.11 + i * 0.74;
    const bz = rbox(`Display bezel ${t}`, [0.68, 0.42, 0.042], [dx, U + 1.00, F + 0.775], bezelMat, 0.014);
    bz.rotation.x = -0.32;
    const dt = display(t, v, s, c);
    const p = wallSign(`Display ${t}`, [dx, U + 1.00, F + 0.802], [0.62, 0.36], dt); p.rotation.x = -0.32;
    clue(p, dt, `Read the ${t} display`, { id: `display-${t}`, cat: 'Aircraft documents', title: `${t[0].toUpperCase() + t.slice(1)} display`, where: 'Upper deck flight deck' });
  });

  // Lower synoptic screens beneath the primary row: PFD attitude indicators & Quad-Jet EICAS engine gauges
  const pfdTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#060a0e'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#2072b8'; g.fillRect(96, 28, 220, 92);
    g.fillStyle = '#734a22'; g.fillRect(96, 120, 220, 92);
    g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.moveTo(96, 120); g.lineTo(316, 120); g.stroke();
    g.fillStyle = '#182430'; g.fillRect(14, 28, 66, 184); g.fillRect(332, 28, 66, 184);
    g.fillStyle = '#53ff9c'; g.font = '700 24px monospace'; g.fillText('250', 22, 128); g.fillText('360', 340, 128);
    g.fillStyle = '#f3b234'; g.font = '600 20px monospace'; g.fillText('LNAV  VNAV  CMD', 112, 240);
  }, 412, 260);
  const eicasTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#060a0e'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#7fe3d8'; g.font = '700 22px monospace'; g.fillText('ENG 1    ENG 2    ENG 3    ENG 4', 32, 34);
    for (let e = 0; e < 4; e++) {
      const gx = 68 + e * 96;
      g.strokeStyle = '#405668'; g.lineWidth = 8; g.beginPath(); g.arc(gx, 108, 34, Math.PI * 0.75, Math.PI * 2.2); g.stroke();
      g.strokeStyle = '#3cff8a'; g.lineWidth = 7; g.beginPath(); g.arc(gx, 108, 34, Math.PI * 0.75, Math.PI * 1.9); g.stroke();
      g.fillStyle = '#e8f4ff'; g.font = '700 20px monospace'; g.fillText('89.4', gx - 24, 114);
      g.fillStyle = '#f3b234'; g.font = '600 18px monospace'; g.fillText('EGT 612', gx - 34, 174);
    }
    g.fillStyle = '#3cff8a'; g.font = '600 20px monospace'; g.fillText('CAB ALT 5800   GEAR DN   FLAPS 0', 34, 232);
  }, 430, 260);
  for (const [dx, tex, nm] of [[-1.12, pfdTex, 'PFD Capt'], [-0.42, eicasTex, 'EICAS'], [0.42, eicasTex, 'EICAS Aux'], [1.12, pfdTex, 'PFD FO']]) {
    const bz = rbox(`${nm} bezel`, [0.54, 0.25, 0.036], [cx + dx, U + 0.67, F + 0.87], bezelMat, 0.012);
    bz.rotation.x = -0.32;
    const sc = wallSign(nm, [cx + dx, U + 0.67, F + 0.892], [0.48, 0.21], tex); sc.rotation.x = -0.32;
  }
  // Landing gear lever with 3 glowing green DOWN-AND-LOCKED annunciator lamps
  rbox('Gear lever panel', [0.16, 0.24, 0.04], [cx + 1.54, U + 0.74, F + 0.84], bezelMat, 0.01).rotation.x = -0.32;
  for (const gx of [-0.04, 0, 0.04]) box('Gear light', [0.028, 0.022, 0.012], [cx + 1.54 + gx, U + 0.82, F + 0.835], greenLed, { cast: false });
  box('Gear stalk', [0.018, 0.14, 0.018], [cx + 1.54, U + 0.72, F + 0.88], M.chrome, { cast: false }).rotation.x = 0.25;
  cylinder('Gear handle wheel', 0.032, 0.032, 0.03, [cx + 1.54, U + 0.66, F + 0.91], material('#dfe3e8', 0.45, 0.1), 16).rotation.z = Math.PI / 2;
  // Dual transparent Head-Up Display (HUD) combiner glass panes ahead of both pilots
  for (const s of [-1, 1]) {
    box('HUD projector arm', [0.22, 0.045, 0.20], [cx + s * 0.74, U + 1.66, F + 0.56], bezelMat, { cast: false });
    const hud = box('HUD combiner', [0.34, 0.22, 0.008], [cx + s * 0.74, U + 1.49, F + 0.66], hudGlass, { cast: false });
    hud.rotation.x = -0.58;
  }
  block(cx - 1.95, cx + 1.95, F, F + 0.92, ...UPPER);

  // Richly layered Center Pedestal: triple FMC/CDUs, quad-jet thrust + reverse levers, speedbrake, flaps, trim wheels & radios
  rbox('Centre pedestal', [0.64, 0.74, 1.38], [cx, U + 0.37, F + 1.46], slatePanel, 0.035);
  rbox('Pedestal deck cap', [0.68, 0.032, 1.40], [cx, U + 0.745, F + 1.46], darkTrim, 0.012);
  // Triple FMC/CDU flight computer panels (Captain, FO & center observer)
  const cduTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#07120e'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#3cff8a'; g.font = '700 20px monospace';
    g.fillText('V-312   RTE 1', 10, 26); g.fillText('RJTT  FL360', 10, 52); g.fillText('M0.84  250KT', 10, 78);
    g.fillStyle = '#1e242b'; g.fillRect(0, 92, w, h - 92);
    for (let r = 0; r < 5; r++) for (let c = 0; c < 6; c++) {
      g.fillStyle = r === 0 ? '#3a4654' : '#cbd3dc'; g.fillRect(10 + c * 28, 102 + r * 20, 20, 14);
    }
  }, 190, 210);
  for (const dx of [-0.20, 0, 0.20]) {
    const cdu = plane('FMC CDU', [cx + dx, U + 0.768, F + 0.98], [0.165, 0.19], cduTex, [-Math.PI / 2 + 0.12, 0, 0]);
    cdu.castShadow = false;
  }
  // Quad-jet throttle quadrant with thrust levers, piggyback reverse levers, speedbrake & flap gates
  rbox('Throttle quadrant box', [0.40, 0.09, 0.34], [cx, U + 0.785, F + 1.32], bezelMat, 0.02);
  for (const dx of [-0.125, -0.042, 0.042, 0.125]) {
    box('Thrust slot', [0.02, 0.02, 0.26], [cx + dx, U + 0.83, F + 1.32], rubberMat, { cast: false });
    rbox('Thrust lever', [0.016, 0.17, 0.042], [cx + dx, U + 0.885, F + 1.30], PM.satin, 0.006).rotation.x = -0.2;
    const grip = mesh(new THREE.CapsuleGeometry(0.0165, 0.034, 6, 16), material('#d4d7db', 0.45, 0.05), [cx + dx, U + 0.975, F + 1.281], 'Thrust handle'); grip.rotation.z = Math.PI / 2;
    // Reverse thrust piggyback lever, folded down against the front of the handle
    rbox('Reverse lever', [0.034, 0.05, 0.01], [cx + dx, U + 0.95, F + 1.258], PM.dark, 0.004).rotation.x = -0.35;
  }
  // Speedbrake (left) & Flap lever (right)
  rbox('Speedbrake lever', [0.012, 0.13, 0.03], [cx - 0.24, U + 0.85, F + 1.32], PM.satin, 0.005); rbox('Speedbrake gate', [0.05, 0.02, 0.26], [cx - 0.24, U + 0.785, F + 1.34], bezelMat, 0.008);
  rbox('Speedbrake knob', [0.044, 0.026, 0.05], [cx - 0.24, U + 0.92, F + 1.32], material('#39404a', 0.5, 0.2), 0.012);
  rbox('Flap lever', [0.012, 0.13, 0.026], [cx + 0.24, U + 0.85, F + 1.36], PM.satin, 0.005); rbox('Flap gate', [0.05, 0.02, 0.26], [cx + 0.24, U + 0.785, F + 1.34], bezelMat, 0.008);
  rbox('Flap knob', [0.056, 0.022, 0.034], [cx + 0.24, U + 0.92, F + 1.36], material('#d4d7db', 0.45, 0.05), 0.0105);
  // Dual large side pitch-trim wheels mounted flush outside the pedestal cheeks
  for (const s of [-1, 1]) {
    const tw = cylinder('Trim wheel', 0.16, 0.16, 0.038, [cx + s * 0.335, U + 0.54, F + 1.32], bezelMat, 22);
    tw.rotation.z = Math.PI / 2;
    cylinder('Trim hub', 0.05, 0.05, 0.048, [cx + s * 0.335, U + 0.54, F + 1.32], M.chrome, 14).rotation.z = Math.PI / 2;
    box('Trim stripe', [0.042, 0.022, 0.12], [cx + s * 0.338, U + 0.64, F + 1.32], M.white, { cast: false });
  }
  // 4 red-guarded fuel cutoff switches + prominent parking brake lever aft of throttles
  for (const dx of [-0.12, -0.04, 0.04, 0.12]) {
    rbox('Fuel guard', [0.045, 0.03, 0.06], [cx + dx, U + 0.775, F + 1.56], redGuard, 0.006);
    box('Fuel toggle', [0.016, 0.042, 0.016], [cx + dx, U + 0.805, F + 1.56], M.chrome, { cast: false });
  }
  rbox('Parking brake handle', [0.11, 0.035, 0.05], [cx - 0.20, U + 0.80, F + 1.66], redGuard, 0.01);
  // Aft Radio / VHF / Transponder stack with glowing amber digital frequencies
  const radioTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#15191f'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#323a46'; g.lineWidth = 4; g.strokeRect(4, 4, w - 8, h - 8);
    g.fillStyle = '#090b0d'; g.fillRect(18, 22, 160, 42); g.fillRect(214, 22, 160, 42); g.fillRect(18, 86, 160, 42); g.fillRect(214, 86, 160, 42);
    g.fillStyle = '#ffbb4a'; g.font = '700 30px monospace';
    g.fillText('121.500', 30, 52); g.fillText('118.400', 226, 52); g.fillText('XPDR 4712', 26, 116); g.fillText('WXR AUTO', 224, 116);
    g.fillStyle = '#8b95a0'; g.font = '600 18px sans-serif'; g.fillText('VHF-1    ACTIVE / STBY    VHF-2', 52, 162);
  }, 396, 180);
  plane('Radio stack', [cx, U + 0.768, F + 1.88], [0.56, 0.28], radioTex, [-Math.PI / 2, 0, 0]);
  block(cx - 0.34, cx + 0.34, F + 0.76, F + 2.16, ...UPPER);

  // Sculpted tilted Overhead Systems Panel braced solidly to ceiling with canvas schematics & 4 red fire-pull handles
  const ovhTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#1f242c'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#4f5966'; g.lineWidth = 5;
    for (let c = 1; c < 4; c++) { g.beginPath(); g.moveTo(c * w / 4, 12); g.lineTo(c * w / 4, h - 12); g.stroke(); }
    const titles = ['HYD / FLT CTL', 'ELEC · AC/DC', 'FUEL / PUMPS', 'AIR / ANTI-ICE'];
    g.fillStyle = '#e5ebf2'; g.font = '700 24px sans-serif';
    titles.forEach((t, i) => g.fillText(t, 28 + i * w / 4, 42));
    for (let i = 0; i < 4; i++) {
      const bx = 26 + i * w / 4;
      g.strokeStyle = '#c8d2dc'; g.lineWidth = 3;
      g.strokeRect(bx, 64, 198, 120); g.strokeRect(bx, 206, 198, 150);
      for (let r = 0; r < 4; r++) for (let k = 0; k < 5; k++) {
        g.fillStyle = (r + k + i) % 7 === 0 ? '#ffb53d' : (r + k) % 5 === 0 ? '#4eff95' : '#0f1318';
        g.fillRect(bx + 14 + k * 36, 82 + r * 24, 24, 14);
        g.fillStyle = '#9aa6b4'; g.beginPath(); g.arc(bx + 26 + k * 36, 232 + r * 30, 8, 0, Math.PI * 2); g.fill();
      }
    }
  }, 1024, 420);
  const ovh = rbox('Overhead panel', [1.92, 0.08, 1.18], [cx, U + 2.09, F + 1.18], slatePanel, 0.025); ovh.rotation.x = 0.28;
  const ovhFace = plane('Overhead schematics', [cx, U + 2.046, F + 1.192], [1.80, 1.04], ovhTex, [Math.PI / 2 + 0.28, 0, 0]);
  ovhFace.castShadow = false;
  for (const sx of [-0.82, 0.82]) for (const sz of [F + 0.78, F + 1.56]) {
    box('Overhead mount', [0.045, 0.42, 0.045], [cx + sx, U + 2.25, sz], M.darkSteel, { cast: false });
  }
  // 4 red engine fire-pull handles across the front edge of the overhead panel
  for (let i = 0; i < 4; i++) {
    const fx = cx - 0.54 + i * 0.36;
    const fh = rbox('Fire pull handle', [0.14, 0.045, 0.08], [fx, U + 2.13, F + 0.78], redGuard, 0.01);
    fh.rotation.x = 0.28;
    box('Fire handle light', [0.09, 0.015, 0.025], [fx, U + 2.10, F + 0.79], amberLed, { cast: false }).rotation.x = 0.28;
  }
  // Warm angled cockpit dome map lights flanking the rear overhead panel
  for (const s of [-1, 1]) {
    cylinder('Map light bezel', 0.042, 0.048, 0.04, [cx + s * 0.72, U + 1.94, F + 1.68], bezelMat, 14);
    cylinder('Map light lens', 0.028, 0.028, 0.01, [cx + s * 0.72, U + 1.92, F + 1.68], material('#fff0cc', 0.3, 0, '#ffd48a', 1.4), 12);
  }

  // Captain & First Officer sheepskin seats, sculpted twin-horn control yokes & EFB side flight-bag consoles
  const efbTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#0f1620'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d8e4ef'; g.fillRect(10, 10, w - 20, h - 20);
    g.strokeStyle = '#1f2c3f'; g.lineWidth = 4; g.beginPath(); g.moveTo(40, 210); g.lineTo(140, 50); g.moveTo(20, 120); g.lineTo(180, 140); g.stroke();
    g.fillStyle = '#b32828'; g.beginPath(); g.arc(110, 100, 12, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#132a4c'; g.font = '700 20px sans-serif'; g.fillText('CYYZ RWY 23', 28, 38);
  }, 200, 250);
  const sheepMat = material('#cfc8b8', 0.92, 0.0);
  for (const s of [-1, 1]) {
    const dx = s * 0.76;
    cabinSeat(cx + dx, F + 1.76, true, 'Pilot seat', U, sheepMat, false, podMat.kick, M.darkSteel);
    // Floor-mounted control column with pleated rubber boot & sculpted twin-horn yoke (TubeGeometry)
    cylinder('Yoke dust boot', 0.068, 0.095, 0.14, [cx + dx, U + 0.07, F + 1.04], rubberMat, 14);
    box('Yoke column', [0.055, 0.62, 0.06], [cx + dx, U + 0.42, F + 1.04], M.darkSteel).rotation.x = 0.08;
    const yokeY = U + 0.76, yokeZ = F + 1.07;
    rbox('Yoke hub', [0.16, 0.095, 0.055], [cx + dx, yokeY, yokeZ], yokeMat, 0.02);
    box('Yoke AP button', [0.025, 0.025, 0.015], [cx + dx + s * 0.05, yokeY + 0.02, yokeZ + 0.032], redGuard, { cast: false });
    const yokeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(cx + dx - 0.18, yokeY + 0.13, yokeZ),
      new THREE.Vector3(cx + dx - 0.17, yokeY - 0.03, yokeZ),
      new THREE.Vector3(cx + dx, yokeY - 0.05, yokeZ),
      new THREE.Vector3(cx + dx + 0.17, yokeY - 0.03, yokeZ),
      new THREE.Vector3(cx + dx + 0.18, yokeY + 0.13, yokeZ),
    ]);
    const ym = new THREE.Mesh(new THREE.TubeGeometry(yokeCurve, 26, 0.024, 12, false), yokeMat);
    ym.name = 'Control yoke'; world.add(ym);

    // Side flight-bag console with angled EFB taxi-chart tablet, nosewheel tiller, oxygen mask box & cupholder
    const sx = cx + s * 1.62;
    rbox('Side console', [0.46, 0.70, 1.18], [sx, U + 0.35, F + 1.48], darkTrim, 0.025);
    const efb = rbox('EFB tablet', [0.22, 0.28, 0.022], [sx - s * 0.10, U + 0.84, F + 1.24], bezelMat, 0.012);
    efb.rotation.set(-0.35, -s * 0.42, 0);
    const efbSc = wallSign('EFB chart', [sx - s * 0.106, U + 0.845, F + 1.252], [0.19, 0.24], efbTex, -s * 0.42);
    efbSc.rotation.x = -0.35;
    rbox('Oxygen mask box', [0.18, 0.14, 0.24], [sx + s * 0.06, U + 0.77, F + 1.64], material('#cfd3d7', 0.55, 0.1), 0.015);
    cylinder('Side tiller', 0.065, 0.065, 0.028, [sx - s * 0.06, U + 0.72, F + 1.08], rubberMat, 16);
    cylinder('Cockpit cupholder', 0.048, 0.042, 0.04, [sx - s * 0.08, U + 0.715, F + 1.88], bezelMat, 14);
    block(cx + dx - 0.42, cx + dx + 0.42, F + 1.32, F + 2.24, ...UPPER);
    block(sx - 0.24, sx + 0.24, F + 0.88, F + 2.08, ...UPPER);
  }

  // Armored rear bulkhead interior equipment: twin circuit-breaker panels, coat locker, crash axe, smoke hood & Halon bottle
  const cbTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#1b1f25'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#cbd2db'; g.font = '700 22px monospace'; g.fillText('CIRCUIT BREAKERS', 46, 36);
    for (let r = 0; r < 14; r++) for (let c = 0; c < 8; c++) {
      g.fillStyle = '#0e1116'; g.beginPath(); g.arc(34 + c * 32, 68 + r * 30, 8, 0, Math.PI * 2); g.fill();
      g.fillStyle = (r * 7 + c) % 13 === 0 ? '#e3b23c' : '#d2d8de'; g.beginPath(); g.arc(34 + c * 32, 68 + r * 30, 4.5, 0, Math.PI * 2); g.fill();
    }
  }, 300, 500);
  for (const s of [-1, 1]) {
    rbox('CB panel frame', [0.76, 1.34, 0.055], [cx + s * 1.18, U + 1.24, W - 0.06], darkTrim, 0.015);
    wallSign('CB panel', [cx + s * 1.18, U + 1.24, W - 0.09], [0.68, 1.22], cbTex, Math.PI);
  }
  // Starboard flight-crew coat locker & mounted emergency gear (Halon extinguisher, crash axe, smoke hood box)
  rbox('Cockpit coat locker', [0.58, 1.88, 0.34], [cx + 2.02, U + 0.94, W - 0.22], darkTrim, 0.02);
  box('Locker handle', [0.025, 0.16, 0.03], [cx + 1.82, U + 1.10, W - 0.39], M.chrome, { cast: false });
  cylinder('Cockpit Halon bottle', 0.058, 0.058, 0.42, [cx - 1.72, U + 0.56, W - 0.12], material('#b81d24', 0.36, 0.15), 16);
  cylinder('Cockpit Halon valve', 0.024, 0.032, 0.08, [cx - 1.72, U + 0.80, W - 0.12], M.darkSteel, 12);
  rbox('Smoke hood box', [0.30, 0.24, 0.14], [cx - 1.72, U + 1.36, W - 0.11], material('#d9d4c9', 0.55, 0.05), 0.015);
  box('Crash axe handle', [0.032, 0.34, 0.024], [cx - 2.02, U + 1.32, W - 0.09], material('#d97a26', 0.55, 0.1), { cast: false }).rotation.z = 0.22;
  box('Crash axe blade', [0.12, 0.075, 0.02], [cx - 2.06, U + 1.47, W - 0.09], M.chrome, { cast: false }).rotation.z = 0.22;

  // Dual observer jumpseats tucked behind Captain and First Officer
  cabinSeat(cx - 1.02, F + 2.74, false, 'Observer seat', U, cabinMat.leather);
  cabinSeat(cx + 1.02, F + 2.74, false, 'Observer seat 2', U, cabinMat.leather);
  block(cx - 1.32, cx - 0.72, F + 2.44, F + 3.04, ...UPPER);
  block(cx + 0.72, cx + 1.32, F + 2.44, F + 3.04, ...UPPER);

  // Dual-tone lighting: cool cyan avionics wash forward + subtle warm amber dome glow aft
  const fdCool = new THREE.PointLight('#9cd4ff', 2.8, 5.5, 2);
  fdCool.position.set(cx, U + 1.65, F + 1.05); world.add(fdCool); CABIN_LIGHTS.push(fdCool);
  const fdWarm = new THREE.PointLight('#ffdca8', 2.2, 6.2, 2);
  fdWarm.position.set(cx, U + 2.02, F + 2.38); world.add(fdWarm); CABIN_LIGHTS.push(fdWarm);
}

// Shared sculpted coffee carafe builder (LatheGeometry glass body + handle) for galley brewers
function addGalleyCarafe(x, yBase, z, mat) {
  const pts = [
    new THREE.Vector2(0.008, 0), new THREE.Vector2(0.072, 0), new THREE.Vector2(0.080, 0.038),
    new THREE.Vector2(0.076, 0.092), new THREE.Vector2(0.048, 0.132), new THREE.Vector2(0.054, 0.164),
    new THREE.Vector2(0.060, 0.172), new THREE.Vector2(0.046, 0.172),
  ];
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), mat);
  body.name = 'Galley carafe'; body.position.set(x, yBase, z); body.castShadow = true; world.add(body);
  const handle = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(x + 0.048, yBase + 0.148, z), new THREE.Vector3(x + 0.104, yBase + 0.132, z),
    new THREE.Vector3(x + 0.104, yBase + 0.056, z), new THREE.Vector3(x + 0.076, yBase + 0.046, z),
  ]), 12, 0.008, 8, false), material('#1b1e23', 0.5, 0.2));
  handle.name = 'Carafe handle'; world.add(handle);
}

// Helper to build a wall-mounted light-grey aircraft crew interphone handset with a coiled helical cord (TubeGeometry)
function addCrewInterphone(x, y, z, rotY, namePrefix = 'Crew interphone') {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rotY; world.add(g);
  const grey = material('#c8ccd0', 0.42, 0.12), dark = material('#8f959b', 0.45, 0.15), cordMat = material('#aeb3b8', 0.55, 0.08);
  rbox(`${namePrefix} cradle`, [0.11, 0.29, 0.06], [0, 0, 0.03], grey, 0.015, g);
  rbox(`${namePrefix} recess`, [0.065, 0.21, 0.02], [0, 0.01, 0.054], dark, 0.008, g);
  // Sculpted curved handset
  const hCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.095, 0.072), new THREE.Vector3(0, -0.04, 0.094),
    new THREE.Vector3(0, 0.05, 0.094), new THREE.Vector3(0, 0.105, 0.072),
  ]);
  const handset = new THREE.Mesh(new THREE.TubeGeometry(hCurve, 16, 0.021, 10, false), grey);
  handset.name = `${namePrefix} handset`; g.add(handset);
  // Helical coiled cord looping cleanly down below the cradle and back up into the handset bottom
  const coilPts = [];
  const turns = 15;
  for (let i = 0; i <= 76; i++) {
    const t = i / 76;
    const cx0 = -0.024 + t * 0.048;
    const cy0 = -0.10 - Math.sin(t * Math.PI) * 0.28;
    const cz0 = 0.06 + Math.sin(t * Math.PI) * 0.022;
    const ang = t * Math.PI * 2 * turns;
    coilPts.push(new THREE.Vector3(cx0 + Math.cos(ang) * 0.015, cy0, cz0 + Math.sin(ang) * 0.015));
  }
  const cord = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coilPts), 96, 0.0045, 6, false), cordMat);
  cord.name = `${namePrefix} cord`; g.add(cord);
}

// Upper-deck crew rest directly behind the cockpit door: a closed-off port crew rest room containing the side-climbing
// ladder hatch, rounded cream-laminate bunk alcove facing the hatch, pleated curtains tied with red straps, charcoal
// ribbed carpet with striped corner steps, tubular grab rails with floor flanges, coiled interphone handset, and an
// arched moulded doorway exiting onto the upper corridor (opposite the starboard two-tier bunk pod and lockers).
function makeCrewRest() {
  const cx = AC.x, U = AC.upperY, CS = CABIN.crewStair, zFront = -26.75, zAft = -23.05;
  const wood = cabinMat.barWood, cream = material('#eae6dc', 0.56, 0.05), slate = material('#2e343d', 0.6, 0.2);
  cream.side = THREE.DoubleSide;
  const aluRim = material('#b9c0c8', 0.3, 0.72), railSteel = material('#9ca4ad', 0.32, 0.68);
  const bunkLightMat = material('#fff5df', 0.3, 0, '#ffd99a', 1.25);
  const curtainGrey = material('#5d7085', 0.92, 0); curtainGrey.side = THREE.DoubleSide;
  const redStrap = material('#c8282b', 0.55, 0.04), beltMat = material('#9fa5ac', 0.45, 0.35);

  // Dark charcoal ribbed carpet texture (matching overhead crew rest reference photo)
  const ribTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#262a30'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 8) {
      g.fillStyle = x % 16 === 0 ? '#3a3f47' : '#1b1e23'; g.fillRect(x, 0, 3, h);
    }
  }, 256, 256);
  ribTex.wrapS = ribTex.wrapT = THREE.RepeatWrapping; ribTex.repeat.set(6, 6);
  const ribCarpet = new THREE.MeshStandardMaterial({ map: ribTex, roughness: 0.96 });
  // Striped diagonal carpet for the corner steps beside the hatch
  const stripeTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#22262c'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 10) {
      g.fillStyle = x % 20 === 0 ? '#a9adb2' : '#2d3138'; g.fillRect(x, 0, 4, h);
    }
  }, 256, 256);
  stripeTex.wrapS = stripeTex.wrapT = THREE.RepeatWrapping; stripeTex.repeat.set(3, 2);
  const stepStripeMat = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.94 });

  // Cool-crisp crew station recessed ceiling LEDs & balanced prep-bay lighting (centered atrium archway built by makeUpperDeck)
  for (const zc of [-26.3, -24.9, -23.5]) {
    box('Crew station ceiling LED', [0.58, 0.02, 0.88], [cx + 0.55, UPPER_CEIL - 0.032, zc], serviceLightMat, { cast: false });
  }
  const restLight = new THREE.PointLight('#eef4ff', 2.8, 7.5, 2);
  restLight.position.set(cx + 0.65, U + 2.08, -24.9); world.add(restLight); CABIN_LIGHTS.push(restLight);
  // Dark anti-slip slate walkway mat flanking the flight-deck door inside the crew station
  box('Crew station deck mat', [1.44, 0.012, 4.42], [cx, U + 0.006, -25.18], slate, { cast: false });

  // --- CLOSED-OFF PORT CREW REST ROOM (extended flush to the curved hull, hatch access ONLY, NO aft door) ---
  const rmX0 = cx - 4.10, rmX1 = cx - 0.72, rmZ0 = -27.42, rmZ1 = -22.90, rmH = UPPER_CEIL - U;
  const rmCz = (rmZ0 + rmZ1) / 2;
  // Inboard partition wall separating the closed crew rest room from the crew station hallway
  box('Crew rest inner wall', [0.09, rmH, rmZ1 - rmZ0], [rmX1, U + rmH / 2, rmCz], cream);
  block(rmX1 - 0.06, rmX1 + 0.06, rmZ0, rmZ1, ...UPPER);
  // Contoured forward & aft walls hugging the curved fuselage wall seamlessly from floor to ceiling (solid aft wall — NO door!)
  curvedCrossWall(rmZ0, rmX0, rmX1, U, rmH, cream, UPPER, 'Crew rest forward wall');
  curvedCrossWall(rmZ1, rmX0, rmX1, U, rmH, cream, UPPER, 'Crew rest aft wall');
  block(rmX0, rmX1 + 0.04, rmZ0 - 0.06, rmZ0 + 0.06, ...UPPER);
  block(rmX0, rmX1 + 0.04, rmZ1 - 0.08, rmZ1 + 0.08, ...UPPER);
  // Dark charcoal floor carpet extended all the way to the curved fuselage wall (skinX(U)) around the open hatch cut
  const floorHullX = cx - skinX(U + 0.01) + 0.01;
  const rFloor = (x0, x1, z0, z1) => box('Crew rest carpet', [x1 - x0, 0.014, z1 - z0], [(x0 + x1) / 2, U + 0.008, (z0 + z1) / 2], ribCarpet, { cast: false });
  rFloor(floorHullX, rmX1, rmZ0, CS.z0);
  rFloor(floorHullX, cx + CS.x0, CS.z0, CS.z1);
  rFloor(cx + CS.x1, rmX1, CS.z0, CS.z1);
  rFloor(floorHullX, rmX1, CS.z1, rmZ1);

  // Overhead LED strip, smoke detector puck, air-return louver grille & emergency oxygen drop panel inside Crew Rest
  box('Crew rest room LED', [0.22, 0.02, 2.2], [cx - 1.56, UPPER_CEIL - 0.032, -25.1], material('#f4f8ff', 0.3, 0, '#eef4ff', 1.4), { cast: false });
  cylinder('Crew rest smoke detector', 0.068, 0.075, 0.028, [cx - 1.25, UPPER_CEIL - 0.042, -23.55], cream, 16);
  cylinder('Smoke detector LED', 0.01, 0.01, 0.012, [cx - 1.25, UPPER_CEIL - 0.056, -23.55], material('#1a0', 0.3, 0, '#2dff72', 1.4), 10);
  rbox('Crew rest air grille', [0.28, 0.02, 0.44], [cx - 1.92, UPPER_CEIL - 0.034, -23.75], material('#8c929a', 0.48, 0.45), 0.008);
  for (let g = 0; g < 5; g++) box('Air grille slat', [0.24, 0.01, 0.02], [cx - 1.92, UPPER_CEIL - 0.046, -23.90 + g * 0.075], slate, { cast: false });
  rbox('Oxygen mask panel', [0.22, 0.018, 0.28], [cx - 1.56, UPPER_CEIL - 0.034, -26.78], material('#d9d4c9', 0.55, 0.05), 0.01);
  const rmLight = new THREE.PointLight('#f4f6fa', 3.4, 6.2, 2);
  rmLight.position.set(cx - 1.55, U + 2.08, -25.15); world.add(rmLight); CABIN_LIGHTS.push(rmLight);

  // Outer corridor wall plaque on the closed-off Crew Rest bulkhead & glowing green down-arrow EXIT plaque by the hatch
  const exitDownTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#0d5e31'; g.beginPath(); g.roundRect(6, 6, w - 12, h - 12, 18); g.fill();
    g.strokeStyle = '#d4ffe3'; g.lineWidth = 6; g.stroke();
    g.fillStyle = '#ffffff'; g.font = '800 54px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('↓ EXIT', w / 2, h / 2 + 2);
  }, 280, 100);
  wallSign('Crew rest exit sign', [cx + CS.x1 + 0.19, U + 1.32, (CS.z0 + CS.z1) / 2], [0.28, 0.10], exitDownTex, -Math.PI / 2);
  wallSign('Crew rest hatch placard', [cx - 1.55, U + 2.02, rmZ1 - 0.048], [0.58, 0.15], signTexture('CREW REST  ·  PRIVATE', { bg: '#221b16', color: '#f3d58e', size: 42 }), Math.PI);
  wallSign('Crew rest outside placard', [cx - 1.65, U + 1.72, rmZ1 + 0.048], [0.54, 0.14], signTexture('CREW REST  ·  CREW ONLY', { bg: '#221b16', color: '#f3d58e', size: 38 }), 0);

  // --- ROUNDED BRUSHED-ALUMINUM HATCH COAMING, SAFETY LED & TUBULAR GRAB RAIL ---
  const hx0 = cx + CS.x0, hx1 = cx + CS.x1, hz0 = CS.z0, hz1 = CS.z1;
  const coamOuter = new THREE.Shape();
  const cm = 0.09, hr = 0.11;
  coamOuter.moveTo(hx0 - cm + hr, hz0 - cm);
  coamOuter.lineTo(hx1 + cm - hr, hz0 - cm); coamOuter.quadraticCurveTo(hx1 + cm, hz0 - cm, hx1 + cm, hz0 - cm + hr);
  coamOuter.lineTo(hx1 + cm, hz1 + cm - hr); coamOuter.quadraticCurveTo(hx1 + cm, hz1 + cm, hx1 + cm - hr, hz1 + cm);
  coamOuter.lineTo(hx0 - cm + hr, hz1 + cm); coamOuter.quadraticCurveTo(hx0 - cm, hz1 + cm, hx0 - cm, hz1 + cm - hr);
  coamOuter.lineTo(hx0 - cm, hz0 - cm + hr); coamOuter.quadraticCurveTo(hx0 - cm, hz0 - cm, hx0 - cm + hr, hz0 - cm);
  const coamHole = new THREE.Path();
  const ir = 0.08;
  coamHole.moveTo(hx0 + ir, hz0);
  coamHole.lineTo(hx1 - ir, hz0); coamHole.quadraticCurveTo(hx1, hz0, hx1, hz0 + ir);
  coamHole.lineTo(hx1, hz1 - ir); coamHole.quadraticCurveTo(hx1, hz1, hx1 - ir, hz1);
  coamHole.lineTo(hx0 + ir, hz1); coamHole.quadraticCurveTo(hx0, hz1, hx0, hz1 - ir);
  coamHole.lineTo(hx0, hz0 + ir); coamHole.quadraticCurveTo(hx0, hz0, hx0 + ir, hz0);
  coamOuter.holes.push(coamHole);
  const coamGeo = new THREE.ExtrudeGeometry(coamOuter, { depth: 0.055, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.014, bevelSegments: 3 });
  coamGeo.rotateX(Math.PI / 2);
  const coaming = new THREE.Mesh(coamGeo, aluRim);
  coaming.name = 'Hatch coaming'; coaming.position.set(0, U + 0.072, 0); coaming.castShadow = true; world.add(coaming);
  // Subtle recessed cool-amber hatch edge strip guiding footing in low cabin light
  box('Hatch safety strip', [hx1 - hx0 - 0.22, 0.014, 0.014], [(hx0 + hx1) / 2, U + 0.048, hz0 + 0.008], material('#ffdf9c', 0.3, 0, '#ffae42', 1.3), { cast: false });

  // Curved tubular steel safety rail wrapping around the forward (-Z) and port (-X) edges of the hatch with bolted floor flanges
  const railPts = [
    new THREE.Vector3(hx1 - 0.04, U + 0.02, hz0 - 0.05),
    new THREE.Vector3(hx1 - 0.04, U + 0.88, hz0 - 0.05),
    new THREE.Vector3(hx1 - 0.14, U + 0.94, hz0 - 0.05),
    new THREE.Vector3(hx0 + 0.04, U + 0.94, hz0 - 0.05),
    new THREE.Vector3(hx0 - 0.05, U + 0.94, hz0 + 0.08),
    new THREE.Vector3(hx0 - 0.05, U + 0.88, hz1 - 0.16),
    new THREE.Vector3(hx0 - 0.05, U + 0.02, hz1 - 0.16),
  ];
  const hatchRail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), 40, 0.02, 10, false), railSteel);
  hatchRail.name = 'Hatch safety rail'; hatchRail.castShadow = true; world.add(hatchRail);
  for (const [fx, fz] of [[hx1 - 0.04, hz0 - 0.05], [hx0 - 0.05, hz1 - 0.16]]) {
    cylinder('Rail floor flange', 0.055, 0.058, 0.018, [fx, U + 0.016, fz], aluRim, 16);
  }
  const sideGrab = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(hx1 + 0.06, U + 0.02, hz0 + 0.12),
    new THREE.Vector3(hx1 + 0.06, U + 0.72, hz0 + 0.12),
    new THREE.Vector3(hx1 + 0.06, U + 0.84, (hz0 + hz1) / 2),
    new THREE.Vector3(hx1 + 0.06, U + 0.72, hz1 - 0.12),
    new THREE.Vector3(hx1 + 0.06, U + 0.02, hz1 - 0.12),
  ]), 24, 0.018, 10, false), railSteel);
  sideGrab.name = 'Hatch climber rail'; world.add(sideGrab);

  // Wall-mounted light-grey crew interphone handset with helical coiled cord
  addCrewInterphone(rmX1 - 0.05, U + 1.48, (CS.z0 + CS.z1) / 2 - 0.14, -Math.PI / 2, 'Crew rest interphone');

  // --- TWO PORT CREAM-LAMINATE BUNK ALCOVES against the curved hull, facing the room (+X) ---
  // The main bunk sits alongside the hatch, set outboard so the ladder tops out onto a strip of floor in front of its
  // curtain (not into its frame); a smaller, lower bunk fills the space aft of it. After puzzle 5 the crew are resting:
  // both curtains are drawn (closeCrewBunks).
  const pillowTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#ece9e2'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1b2b4a';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(w * 0.58, 0); g.lineTo(0, h * 0.72); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(w * 0.35, h); g.lineTo(w, h * 0.25); g.lineTo(w, h); g.closePath(); g.fill();
    g.strokeStyle = '#6d82a8'; g.lineWidth = 14; g.beginPath(); g.moveTo(w * 0.1, h * 0.85); g.lineTo(w * 0.92, h * 0.12); g.stroke();
  }, 256, 192);
  const pillowMat = new THREE.MeshStandardMaterial({ map: pillowTex, roughness: 0.88 });
  const clockTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#0e1722'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#9fe2ff'; g.font = '700 48px Consolas, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('22:47', w / 2, h / 2);
  }, 180, 72);
  const sheet = material('#f4f3ef', 0.9, 0), backMat = material('#c2b8a8', 0.82, 0.02), navy = material('#1d2e52', 0.9, 0);
  const closedCurtains = [];
  function crewBunk(name, bZ0, bZ1, bXOut, bXIn, bunkY, openH) {
    const bZm = (bZ0 + bZ1) / 2, bLen = bZ1 - bZ0, bXm = (bXOut + bXIn) / 2, bW = bXIn - bXOut, baseH = bunkY - U;
    // Base cabinet carried into the lower hull curve so no gap shows beneath the bunk
    rbox(`${name} base`, [bW + 0.48, baseH - 0.02, bLen], [bXm - 0.24, U + baseH / 2, bZm], cream, 0.03);
    rbox(`${name} back wall`, [0.08, openH + 0.12, bLen], [bXOut + 0.02, bunkY + (openH + 0.12) / 2, bZm], backMat, 0.02);
    // Contoured end bulkheads closing the alcove into the curved hull
    for (const bz of [bZ0, bZ1]) curvedCrossWall(bz, rmX0, bXIn + 0.04, U, rmH, cream, UPPER, `${name} end`);
    // Rounded surround frame with a wide rounded-corner opening facing the room
    const fr = new THREE.Shape();
    fr.moveTo(0, 0); fr.lineTo(bLen, 0); fr.lineTo(bLen, openH); fr.lineTo(0, openH); fr.closePath();
    const hole = new THREE.Path(), br = 0.16, x0 = 0.10, x1 = bLen - 0.10, y0 = 0.06, y1 = openH - 0.10;
    hole.moveTo(x0 + br, y0);
    hole.lineTo(x1 - br, y0); hole.quadraticCurveTo(x1, y0, x1, y0 + br);
    hole.lineTo(x1, y1 - br); hole.quadraticCurveTo(x1, y1, x1 - br, y1);
    hole.lineTo(x0 + br, y1); hole.quadraticCurveTo(x0, y1, x0, y1 - br);
    hole.lineTo(x0, y0 + br); hole.quadraticCurveTo(x0, y0, x0 + br, y0);
    fr.holes.push(hole);
    const frGeo = new THREE.ExtrudeGeometry(fr, { depth: 0.09, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.015, bevelSegments: 3 });
    frGeo.rotateY(Math.PI / 2);
    const surround = new THREE.Mesh(frGeo, cream);
    surround.name = `${name} surround`; surround.position.set(bXIn - 0.045, bunkY, bZ1); world.add(surround);
    // The front carries on up to the ceiling, flush with the surround
    const topY = bunkY + openH - 0.01, topH = U + rmH - topY;
    box(`${name} upper wall`, [0.128, topH, bLen], [bXIn, topY + topH / 2, bZm], cream);
    // Fitted sheet, striped pillow, folded navy blanket with a buckled strap
    rbox(`${name} mattress`, [bW - 0.08, 0.14, bLen - 0.16], [bXm + 0.02, bunkY + 0.08, bZm], sheet, 0.04);
    rbox(`${name} pillow`, [0.36, 0.17, 0.42], [bXm - 0.1, bunkY + 0.22, bZ0 + 0.36], pillowMat, 0.06).rotation.z = -0.26;
    rbox(`${name} blanket`, [0.36, 0.10, 0.30], [bXm + 0.02, bunkY + 0.20, bZm + 0.14], navy, 0.03);
    rbox(`${name} throw`, [bW - 0.22, 0.045, 0.5], [bXm + 0.02, bunkY + 0.165, bZ1 - 0.4], material('#2a3f66', 0.92, 0), 0.02);
    box(`${name} blanket belt`, [bW - 0.14, 0.015, 0.055], [bXm + 0.02, bunkY + 0.255, bZm + 0.14], beltMat, { cast: false });
    // Reading light and call button at the head end
    rbox(`${name} reading light`, [0.08, 0.045, 0.12], [bXOut + 0.10, bunkY + openH - 0.32, bZ0 + 0.42], bunkLightMat, 0.012);
    box(`${name} call button`, [0.008, 0.026, 0.026], [bXOut + 0.068, bunkY + 0.42, bZ0 + 0.72], material('#320', 0.3, 0, '#ffae3b', 1.3), { cast: false });
    // Pleated curtains tied back at both ends, under a valance
    box(`${name} curtain valance`, [0.06, 0.08, bLen - 0.24], [bXIn - 0.06, bunkY + openH - 0.15, bZm], curtainGrey, { cast: false });
    const pleated = (w, h) => { const geo = new THREE.PlaneGeometry(w, h, Math.max(6, Math.round(w * 40)), 5), pos = geo.attributes.position; for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin((pos.getX(i) + w / 2) / 0.05 * Math.PI) * 0.03); geo.computeVertexNormals(); return geo; };
    // tied back while the bunk is free; the drawn curtain replaces both curtains and their ties when the crew turn in
    const open = new THREE.Group(); open.name = `${name} curtains (open)`; open.userData.noBatch = true; world.add(open);
    for (const cz of [bZ0 + 0.26, bZ1 - 0.26]) {
      const cur = new THREE.Mesh(pleated(0.3, openH - 0.22), curtainGrey); cur.name = `${name} curtain`;
      cur.rotation.y = Math.PI / 2; cur.position.set(bXIn - 0.07, bunkY + openH / 2 - 0.03, cz); open.add(cur);
      rbox('Curtain red tie', [0.055, 0.042, 0.28], [bXIn - 0.055, bunkY + openH * 0.34, cz], redStrap, 0.012, open);
    }
    // Drawn shut while the crew sleep (hidden until then): hung just proud of the frame and a little larger than the opening, so it covers it edge to edge
    const shut = new THREE.Mesh(pleated(bLen - 0.16, openH - 0.105), curtainGrey); shut.name = `${name} curtain (drawn)`;
    shut.rotation.y = Math.PI / 2; shut.position.set(bXIn + 0.105, bunkY + openH / 2 - 0.0175, bZm); shut.visible = false; shut.userData.noBatch = true; world.add(shut);
    // the folds flatten into a straight hem along the bottom
    { const pos = shut.geometry.attributes.position, h = openH - 0.105; for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) * Math.min(1, (pos.getY(i) + h / 2) / 0.18)); shut.geometry.computeVertexNormals(); }
    closedCurtains.push({ shut, open });
    block(rmX0, bXIn + 0.04, bZ0 - 0.04, bZ1 + 0.04, ...UPPER);
    return { bXm, bZm };
  }
  const bZ0 = -26.86, bZ1 = -24.56, bXOut = cx - 3.62, bXIn = cx - 2.62, bunkY = U + 0.86;
  crewBunk('Port bunk', bZ0, bZ1, bXOut, bXIn, bunkY, 1.24);
  // Head-end cubby, power plate and clock in the main bunk
  rbox('Bunk service cubby', [0.06, 0.26, 0.32], [bXOut + 0.09, bunkY + 0.68, bZ0 + 0.68], cream, 0.016);
  rbox('Bunk power plate', [0.02, 0.12, 0.14], [bXOut + 0.075, bunkY + 0.42, bZ0 + 0.98], material('#282e37', 0.4, 0.3), 0.008);
  box('Bunk USB LED', [0.008, 0.012, 0.018], [bXOut + 0.088, bunkY + 0.44, bZ0 + 0.95], material('#130', 0.3, 0, '#4aff95', 1.4), { cast: false });
  wallSign('Bunk clock', [bXOut + 0.095, bunkY + 0.72, bZ0 + 0.32], [0.16, 0.065], clockTex, Math.PI / 2);
  // Two recessed toe steps in the main bunk's base (no step sticking out into the room) and a grab handle on its lip
  for (const [y, dz] of [[0.26, 0], [0.56, 0.08]]) {
    box('Bunk toe step recess', [0.03, 0.12, 0.34], [bXIn + 0.003, U + y, bZ1 - 0.36 - dz], slate, { cast: false });
    box('Bunk toe step tread', [0.04, 0.014, 0.34], [bXIn + 0.01, U + y - 0.055, bZ1 - 0.36 - dz], stepStripeMat, { cast: false });
  }
  const lipGrab = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(bXIn + 0.02, bunkY - 0.06, bZ1 - 0.42),
    new THREE.Vector3(bXIn + 0.09, bunkY + 0.02, bZ1 - 0.42),
    new THREE.Vector3(bXIn + 0.09, bunkY + 0.02, bZ1 - 0.18),
    new THREE.Vector3(bXIn + 0.02, bunkY - 0.06, bZ1 - 0.18),
  ]), 14, 0.014, 8, false), railSteel);
  lipGrab.name = 'Bunk lip grab handle'; world.add(lipGrab);
  // The second, smaller bunk aft of it: shorter, lower and no steps needed
  crewBunk('Aft bunk', bZ1, rmZ1 - 0.08, bXOut, bXIn, U + 0.5, 1.0);
  closeCrewBunks = () => { for (const c of closedCurtains) { c.shut.visible = true; c.open.visible = false; } };

  // BUNK OCCUPANCY placard on the aft end panel facing the room
  const occTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#ece9e2'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1b1e23'; g.font = '800 30px "Segoe UI", Arial, sans-serif'; g.fillText('BUNK OCCUPANCY', 22, 42);
    g.strokeStyle = '#333840'; g.lineWidth = 4; g.strokeRect(20, 62, w - 40, h - 82);
    g.font = '700 44px "Segoe UI", Arial, sans-serif'; g.fillText('1 · 2  [PORT]', 42, 130); g.fillText('OFF-DUTY ONLY', 42, 195);
  }, 340, 240);
  wallSign('Bunk occupancy chart', [rmX1 - 0.05, U + 1.5, -24.1], [0.28, 0.2], occTex, -Math.PI / 2);

  // Rich Crew Rest safety equipment station along solid aft wall (z = rmZ1 - 0.06, NO doorway!)
  const aftWallZ = rmZ1 - 0.065;
  rbox('Safety bracket box', [0.76, 0.62, 0.04], [cx - 1.50, U + 1.18, aftWallZ], material('#dad6cc', 0.55, 0.08), 0.015);
  // Compact red Halon fire extinguisher in bracket
  fireExtinguisher(world, [cx - 1.72, U + 1.12, aftWallZ - 0.088], Math.PI);
  // Hi-vis yellow crew emergency vest pouch + rechargeable flashlight dock
  rbox('Crew vest pouch', [0.20, 0.26, 0.06], [cx - 1.44, U + 1.16, aftWallZ - 0.04], material('#d9b624', 0.72, 0.02), 0.02);
  rbox('Flashlight dock', [0.09, 0.24, 0.06], [cx - 1.24, U + 1.16, aftWallZ - 0.04], slate, 0.012);
  cylinder('Emergency flashlight', 0.022, 0.026, 0.20, [cx - 1.24, U + 1.18, aftWallZ - 0.07], material('#e8c130', 0.45, 0.2), 12);
  // Framed Emergency Hatch Exit procedure diagram
  const procTex = paperTexture('EMERGENCY EGRESS', [
    { text: '1. CLEAR HATCH COAMING', size: 32, bold: true },
    { text: '2. GRIP BOTH TUBULAR RAILS', size: 30 },
    { text: '3. DESCEND FACING LADDER', size: 30 },
    { text: '4. CHECK FOR SMOKE / FIRE', size: 30 },
  ], { bg: '#f4f2ec', border: '#c8282b', accent: '#c8282b', text: '#1d232b' });
  wallSign('Emergency egress card', [cx - 1.50, U + 1.62, aftWallZ - 0.004], [0.42, 0.26], procTex, Math.PI);

  // Forward wall detail inside Crew Rest (vanity mirror, flip shelf, tissue dispenser, coat hooks + crew jacket trim)
  const fwdWallZ = rmZ0 + 0.065;
  rbox('Crew rest vanity frame', [0.42, 0.56, 0.025], [cx - 1.55, U + 1.48, fwdWallZ], aluRim, 0.015);
  box('Crew rest mirror', [0.36, 0.50, 0.015], [cx - 1.55, U + 1.48, fwdWallZ + 0.012], cabinMat.mirror, { cast: false });
  rbox('Crew rest vanity shelf', [0.38, 0.03, 0.14], [cx - 1.55, U + 1.16, fwdWallZ + 0.07], cream, 0.01);
  rbox('Tissue box', [0.16, 0.075, 0.09], [cx - 1.60, U + 1.21, fwdWallZ + 0.07], material('#e9edf2', 0.65, 0), 0.012);
  // Crew coat hooks with hanging navy uniform jacket sleeve / lanyard
  rbox('Coat hook rail', [0.38, 0.06, 0.022], [cx - 1.06, U + 1.64, fwdWallZ], wood, 0.008);
  for (const hx of [-1.18, -1.06, -0.94]) cylinder('Coat hook', 0.012, 0.012, 0.045, [cx + hx, U + 1.64, fwdWallZ + 0.03], M.chrome, 8).rotation.x = Math.PI / 2;
  rbox('Hanging crew lanyard', [0.026, 0.28, 0.012], [cx - 1.06, U + 1.48, fwdWallZ + 0.035], material('#1d2e52', 0.78, 0), 0.006);
  rbox('Crew badge tag', [0.055, 0.08, 0.014], [cx - 1.06, U + 1.32, fwdWallZ + 0.035], material('#e8eaee', 0.4, 0.1), 0.004);
  rbox('Crew jacket hang', [0.22, 0.62, 0.075], [cx - 1.18, U + 1.28, fwdWallZ + 0.055], material('#18243a', 0.88, 0.02), 0.028);

  // =========================================================================
  // --- UPPER-DECK FLIGHT CREW STATION & PREP BAY (Center / Starboard, z = -27.42 .. -22.90) ---
  // =========================================================================
  // 1. Starboard Forward Full-Height Crew Lockers (flight bags, coats, emergency gear — clear of windows!)
  const lkX0 = cx + 1.12, lkX1 = cx + 3.05, lkXm = (lkX0 + lkX1) / 2, lkZ = -27.20;
  rbox('Crew locker cabinet', [lkX1 - lkX0, 2.04, 0.48], [lkXm, U + 1.02, lkZ], wood, 0.02);
  box('Crew locker plinth', [lkX1 - lkX0 - 0.04, 0.10, 0.44], [lkXm, U + 0.05, lkZ + 0.02], slate, { cast: false });
  for (let i = 0; i < 3; i++) {
    const dx = lkX0 + 0.32 + i * 0.64;
    rbox('Crew locker door', [0.58, 1.84, 0.03], [dx, U + 1.06, lkZ + 0.25], cream, 0.01);
    box('Crew locker handle', [0.02, 0.16, 0.025], [dx + 0.21, U + 1.08, lkZ + 0.275], M.chrome, { cast: false });
    for (let v = 0; v < 4; v++) box('Locker vent', [0.24, 0.012, 0.012], [dx, U + 1.72 - v * 0.03, lkZ + 0.27], slate, { cast: false });
  }
  wallSign('Crew locker placard', [lkXm, U + 2.18, lkZ + 0.25], [0.92, 0.15], signTexture('FLIGHT CREW STOWAGE  ·  CAPT / F/O', { bg: '#221b16', color: '#f3d58e', size: 36 }), 0);
  block(lkX0 - 0.04, lkX1 + 0.06, -27.46, lkZ + 0.28, ...UPPER);

  // Cockpit-door security CCTV camera monitor + Halon fire extinguisher beside the armored cockpit door
  const camTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#071412'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#38d39f'; g.lineWidth = 4; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#14302a'; g.fillRect(20, 48, w - 40, h - 72);
    g.fillStyle = '#255c4e'; g.beginPath(); g.arc(w / 2, h * 0.56, 46, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#7dffcf'; g.font = '700 22px Consolas, monospace'; g.fillText('CAM 1 · FLT DECK ENTRY', 20, 34);
    g.fillStyle = '#ff6b6b'; g.fillText('● LOCKED', w - 140, 34);
  }, 360, 220);
  rbox('Door cam bezel', [0.44, 0.29, 0.04], [cx + 0.86, U + 1.62, -27.42], material('#1a1f26', 0.45, 0.35), 0.014);
  wallSign('Door cam screen', [cx + 0.86, U + 1.62, -27.396], [0.38, 0.23], camTex, 0);
  fireExtinguisher(world, [cx + 0.86, U + 0.82, -27.34], 0, { r: 0.068, h: 0.42, back: 0.1 });

  // 2. Starboard Briefing Console / Coffee Service Counter (below U + 0.95 windows!)
  const credZ0 = -26.45, credZ1 = -23.35, credZm = (credZ0 + credZ1) / 2, credLen = credZ1 - credZ0;
  const credXOut = cx + skinX(U + 0.4) - 0.02, credXIn = cx + 2.95, credXm = (credXOut + credXIn) / 2;
  rbox('Crew station counter', [credXOut - credXIn, 0.74, credLen], [credXm, U + 0.37, credZm], cream, 0.02);
  rbox('Crew station worktop', [credXOut - credXIn + 0.08, 0.045, credLen + 0.06], [credXm - 0.02, U + 0.76, credZm], wood, 0.012);
  box('Crew station toe kick', [0.06, 0.10, credLen], [credXIn + 0.02, U + 0.05, credZm], slate, { cast: false });
  for (let i = 0; i < 4; i++) {
    const dz = credZ0 + 0.42 + i * ((credLen - 0.84) / 3);
    box('Station cabinet door', [0.022, 0.56, 0.68], [credXIn - 0.012, U + 0.39, dz], wood, { cast: false });
    box('Station cabinet handle', [0.018, 0.12, 0.02], [credXIn - 0.032, U + 0.56, dz], M.brass, { cast: false });
  }
  // Coffee / espresso prep corner at forward end of crew counter
  rbox('Station espresso brewer', [0.34, 0.36, 0.32], [credXm + 0.12, U + 0.96, -26.05], material('#20242a', 0.42, 0.48), 0.02);
  addGalleyCarafe(credXm - 0.02, U + 0.785, -26.05, material('#0d1013', 0.08, 0.6));
  for (let m = 0; m < 2; m++) cylinder('Station mug', 0.036, 0.03, 0.082, [credXm - 0.18, U + 0.822, -25.72 + m * 0.12], cabinMat.porcelain, 14);
  // Crew Briefing Display / Laptop & flight checklist binders at center
  const brTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#091522'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f3b234'; g.font = '700 28px Consolas, monospace'; g.fillText('V-312 · BRIEFING', 20, 42);
    g.fillStyle = '#9fe2ff'; g.font = '600 22px Consolas, monospace';
    g.fillText('ROUTE: CYYZ -> RJTT', 20, 86);
    g.fillText('CRZ:   FL360  M0.84', 20, 118);
    g.fillText('FUEL:  82%  (OK)', 20, 150);
    g.fillText('WX:    CAVOK  14KT', 20, 182);
  }, 380, 220);
  rbox('Briefing monitor stand', [0.16, 0.02, 0.16], [credXm + 0.08, U + 0.79, -24.55], M.darkSteel, 0.008);
  box('Briefing monitor stem', [0.03, 0.22, 0.04], [credXm + 0.12, U + 0.89, -24.55], M.darkSteel);
  const bm = rbox('Briefing monitor', [0.03, 0.28, 0.44], [credXm + 0.08, U + 1.00, -24.55], M.black, 0.01); bm.rotation.z = 0.08;
  wallSign('Briefing screen', [credXm + 0.062, U + 1.00, -24.55], [0.40, 0.24], brTex, -Math.PI / 2);
  rbox('Flight checklist binder', [0.24, 0.042, 0.30], [credXm - 0.14, U + 0.80, -23.95], material('#1d2e52', 0.72, 0.05), 0.008);
  rbox('Flight logbook', [0.20, 0.032, 0.26], [credXm - 0.12, U + 0.835, -23.95], material('#b33b2e', 0.75, 0.05), 0.008);
  // Tucked leather crew task stool facing the briefing console
  cylinder('Crew stool base', 0.18, 0.20, 0.026, [cx + 2.48, U + 0.013, -24.55], M.chrome, 18);
  cylinder('Crew stool stem', 0.025, 0.025, 0.50, [cx + 2.48, U + 0.26, -24.55], M.darkSteel, 12);
  cylinder('Crew stool seat', 0.20, 0.20, 0.065, [cx + 2.48, U + 0.54, -24.55], cabinMat.leather, 20);
  block(credXIn - 0.04, cx + 4.15, credZ0, credZ1, ...UPPER);
  block(cx + 2.26, cx + 2.70, -24.78, -24.32, ...UPPER);

  // 3. Port Corridor Wall Details (outer face of closed Crew Rest room: interphone, folding jumpseat, duty roster)
  addCrewInterphone(rmX1 + 0.05, U + 1.48, -26.25, Math.PI / 2, 'Crew station interphone');
  const jsZ = -24.85;
  rbox('Station jumpseat back', [0.10, 0.62, 0.52], [rmX1 + 0.095, U + 1.24, jsZ], slate, 0.03);
  rbox('Station jumpseat head', [0.10, 0.20, 0.42], [rmX1 + 0.095, U + 1.66, jsZ], slate, 0.03);
  rbox('Station jumpseat pan', [0.12, 0.42, 0.50], [rmX1 + 0.16, U + 0.72, jsZ], slate, 0.03);
  for (const dz of [-0.12, 0.12]) box('Station harness', [0.015, 0.60, 0.045], [rmX1 + 0.15, U + 1.20, jsZ + dz], M.darkSteel, { cast: false });
  block(rmX1, rmX1 + 0.24, jsZ - 0.28, jsZ + 0.28, ...UPPER);

  const rosterTex = paperTexture('CREW DUTY ROSTER', [
    { text: 'CAPT  H. MARLOW  [FD]', size: 28, bold: true },
    { text: 'F/O   S. NGUYEN  [FD]', size: 28 },
    { text: 'RELIEF  K. PATEL [REST]', size: 26 },
    { text: 'PURSER  E. LOPEZ [2R]', size: 26 },
  ], { bg: '#f3efe6', border: '#22314d', accent: '#1d2e52', text: '#1b1e23' });
  wallSign('Crew duty roster', [rmX1 + 0.052, U + 1.46, -23.68], [0.42, 0.28], rosterTex, Math.PI / 2);
  rbox('Rest status box', [0.04, 0.10, 0.30], [rmX1 + 0.06, U + 1.72, -23.68], slate, 0.01);
  box('Rest status LED', [0.012, 0.032, 0.08], [rmX1 + 0.082, U + 1.72, -23.68], material('#130', 0.3, 0, '#4aff95', 1.4), { cast: false });
}

// Main-deck Forward Crew Galley (replaces old first-floor cockpit at z = -31.0 .. -27.5):
// U-shaped widebody catering prep galley with stainless handwash sink, dual convection ovens,
// double coffee brewer, lit glass niche, ATLAS trolleys & upper standard stowage units.
function makeCrewGalley() {
  const cx = AC.x, F = CABIN.front, W = CABIN.cockpitWall, h = MAIN_CEIL;
  const grey = material('#b4bac0', 0.45, 0.35), greyLight = material('#bfc4c9', 0.55, 0.2), greyDark = material('#8e959c', 0.45, 0.4);
  const red = material('#c8262a', 0.45, 0.05), black = material('#1d2024', 0.5, 0.2), work = material('#3b3f45', 0.35, 0.3);
  const floorMat = material('#6e757d', 0.72, 0.12), steelWall = material('#cfd4da', 0.48, 0.32);

  // Partition separating forward lavatories from Crew Galley, contoured flush to the fuselage ellipse
  curvedCrossWall(W, cx - 4.15, cx - 0.78, 0, h, cabinMat.wall, MAIN, 'Crew galley wall');
  curvedCrossWall(W, cx + 0.78, cx + 4.15, 0, h, cabinMat.wall, MAIN, 'Crew galley wall');
  box('Crew galley header', [1.58, h - 2.12, 0.09], [cx, 2.12 + (h - 2.12) / 2, W], cabinMat.wall);
  for (const sx of [-0.78, 0.78]) box('Archway trim', [0.05, 2.12, 0.12], [cx + sx, 1.06, W], M.steel, { cast: false });
  wallSign('Crew galley sign', [cx, 2.12 + (h - 2.12) / 2, W + 0.048], [1.05, 0.22], signTexture('CREW GALLEY', { sub: 'PREP AREA  ·  CREW ONLY', size: 68, subSize: 28 }));

  // Composite anti-slip floor & overhead cool white-blue LED service lighting
  box('Crew galley floor', [2 * skinX(0.02) - 0.1, 0.012, W - F], [cx, 0.006, (F + W) / 2], floorMat, { cast: false });
  for (const x of [-1.25, 0, 1.25]) lightPanel('Crew galley LED', [0.42, 0.02, 1.4], [cx + x, h - 0.02, (F + W) / 2 + 0.1]);
  const cgLight = new THREE.PointLight('#dceaff', 4.2, 7.5, 2);
  cgLight.position.set(cx, h - 0.28, (F + W) / 2 + 0.15); world.add(cgLight); CABIN_LIGHTS.push(cgLight);

  // Stainless bulkhead panelling & helper builders matching the widebody ATLAS galley family
  const face = (x, z, rotY) => { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rotY; world.add(g); return g; };
  const trolley = (g, u) => {
    box('CG Trolley', [0.29, 0.9, 0.04], [u, 0.47, -0.02], grey, { parent: g });
    box('CG Trolley rim', [0.29, 0.03, 0.05], [u, 0.905, -0.015], greyDark, { parent: g, cast: false });
    turnLatch(g, [u, 0.868, 0.004], { across: true });
    rbox('CG Trolley panel', [0.25, 0.68, 0.012], [u, 0.47, 0.002], greyLight, 0.005, g).castShadow = false;
    cupPull(g, [u, 0.74, 0.008], 0.11);
    for (const s of [-1, 1]) box('CG Trolley vent', [0.09, 0.006, 0.003], [u, 0.2 + s * 0.012, 0.008], black, { parent: g, cast: false });
    for (const [s, m] of [[-1, red], [1, PM.green]]) rbox('CG Trolley brake', [0.055, 0.014, 0.05], [u + s * 0.045, 0.036, 0.018], m, 0.005, g).castShadow = false;
  };
  const unit = (g, u, y, w, uh, plain) => { // plain: a flush front, where a sheet is posted over it
    rbox('CG Unit', [w - 0.012, uh - 0.012, 0.03], [u, y, -0.015], grey, 0.008, g);
    if (plain) return;
    cupPull(g, [u, y - uh * 0.12, 0.001], w * 0.38);
    for (const s of [-1, 1]) turnLatch(g, [u + s * (w / 2 - 0.035), y - uh / 2 + 0.05, 0]);
  };

  // Forward wall bank (z = F + 0.06 .. F + 0.72): 8 ATLAS trolleys, slate counter, dual ovens, brewer, lit niche, upper units
  const fw = 3.8, fz = F + 0.70;
  box('CG forward counter', [fw, 0.978, 0.62], [cx, 0.489, F + 0.36], greyLight);
  box('CG forward worktop', [fw + 0.04, 0.045, 0.70], [cx, 1.0, F + 0.40], work);
  box('CG forward splash', [fw, 0.68, 0.03], [cx, 1.35, F + 0.08], steelWall, { cast: false });
  box('CG forward upper', [fw, 0.60, 0.44], [cx, 1.96, F + 0.28], greyLight);
  const fwdFace = face(cx, fz, 0);
  for (let i = 0; i < 8; i++) trolley(fwdFace, -1.65 + i * 0.30 + (i >= 4 ? 0.8 : 0));
  for (const [y, uh] of [[0.14, 0.24], [0.40, 0.26], [0.68, 0.26]]) unit(fwdFace, 0, y, 0.74, uh);
  const fwdUp = face(cx, F + 0.52, 0);
  for (let i = 0; i < 9; i++) { const ux = -1.6 + i * 0.4; unit(fwdUp, ux, 2.11, 0.4, 0.28); unit(fwdUp, ux, 1.81, 0.4, 0.30); }
  // Dual convection steam ovens on left, lit stainless glass niche in center, double coffee brewer on right
  for (const ox of [-1.25, -0.68]) {
    rbox('CG oven', [0.50, 0.56, 0.40], [cx + ox, 1.31, F + 0.30], grey, 0.015); // its front is in story/galleyStations.js
  }
  box('CG water niche', [0.84, 0.50, 0.014], [cx, 1.31, F + 0.10], material('#dfefff', 0.4, 0, '#cfe6ff', 1.5), { cast: false });
  for (let i = 0; i < 6; i++) mesh(tumblerGeo(), PM.glass, [cx - 0.30 + i * 0.12, 1.0225, F + 0.28], 'CG glass tumbler').castShadow = false;
  rbox('CG niche frame', [0.88, 0.02, 0.03], [cx, 1.57, F + 0.11], M.steel, 0.006); rbox('CG niche frame', [0.88, 0.02, 0.03], [cx, 1.05, F + 0.11], M.steel, 0.006);
  block(cx - 2.3, cx + 2.3, F, F + 0.78, ...MAIN);
  {
    const z = W - 0.045; // aft wall
    for (const s of [-1, 1]) { rbox('Noticeboard frame', [1.16, 0.034, 0.034], [cx - 1.52, 1.5 + s * 0.367, z - 0.006], M.steel, 0.008); rbox('Noticeboard frame', [0.034, 0.768, 0.034], [cx - 1.52 + s * 0.563, 1.5, z - 0.006], M.steel, 0.008); }
    wallSign('Noticeboard header', [cx - 1.52, 1.925, z - 0.02], [0.5, 0.07], signTexture('CREW NOTICES', { size: 58, bg: '#132c5a' }), Math.PI);
    // the order terminal: a deep housing with a visor, a key shelf, a card slot and a status light
    rbox('Terminal housing', [0.7, 0.62, 0.028], [cx + 1.36, 1.41, z - 0.002], PM.dark, 0.02); rbox('Terminal visor', [0.68, 0.016, 0.075], [cx + 1.36, 1.675, z - 0.045], PM.dark, 0.006);
    rbox('Terminal shelf', [0.6, 0.024, 0.14], [cx + 1.36, 1.135, z - 0.08], PM.dark, 0.008).rotation.x = 0.2;
    for (let r = 0; r < 3; r++) for (let k = 0; k < 11; k++) rbox('Terminal key', [0.032, 0.009, 0.026], [cx + 1.36 - 0.2 + k * 0.04, 1.144 + (r - 1) * 0.0066, z - 0.08 - (r - 1) * -0.033], k === 0 ? PM.yellow : PM.key, 0.003).rotation.x = 0.2;
    rbox('Terminal card slot', [0.09, 0.03, 0.03], [cx + 1.13, 1.205, z - 0.036], PM.black, 0.006); box('Terminal light', [0.014, 0.006, 0.004], [cx + 1.13, 1.228, z - 0.052], PM.green, { cast: false });
  }

  // Side wing banks (port: handwash sink + chiller; starboard: plating counter + dishware/thermos jugs)
  const wingZ0 = F + 0.78, wingZ1 = W - 0.12, wingL = wingZ1 - wingZ0, wingZm = (wingZ0 + wingZ1) / 2;
  for (const side of [-1, 1]) {
    const xBack = cx + side * 2.95, xFront = cx + side * 2.25, xm = (xBack + xFront) / 2;
    box('CG wing counter', [0.64, 0.978, wingL], [xm, 0.489, wingZm], greyLight);
    box('CG wing worktop', [0.74, 0.045, wingL + 0.04], [xm - side * 0.04, 1.0, wingZm], work);
    box('CG wing splash', [0.03, 0.68, wingL], [xBack + side * 0.30, 1.35, wingZm], steelWall, { cast: false });
    box('CG wing upper', [0.44, 0.56, wingL], [xBack + side * 0.10, 1.96, wingZm], greyLight);
    const wf = face(xFront, 0, side < 0 ? Math.PI / 2 : -Math.PI / 2);
    const wu = face(xBack - side * 0.14, 0, side < 0 ? Math.PI / 2 : -Math.PI / 2);
    const nTrol = Math.floor(wingL / 0.31);
    for (let i = 0; i < nTrol; i++) {
      const zc = wingZ0 + 0.18 + i * 0.31;
      trolley(wf, side < 0 ? -zc : zc);
    }
    const nUnit = Math.floor(wingL / 0.42);
    for (let i = 0; i < nUnit; i++) {
      const zc = wingZ0 + 0.22 + i * 0.42;
      const posted = Math.abs(zc - (side < 0 ? -29.0 : -29.1)) < 0.44; // the sheets of puzzle 5 hang here
      unit(wu, side < 0 ? -zc : zc, 2.09, 0.4, 0.26, posted); unit(wu, side < 0 ? -zc : zc, 1.81, 0.4, 0.28, posted);
    }
    { // the clip rail and backing board the posted sheet hangs on
      const zs = side < 0 ? -29.0 : -29.1, xs = xBack - side * 0.14;
      rbox('Notice backing', [0.012, 0.45, 0.53], [xs - side * 0.007, 1.95, zs], PM.dark, 0.005); rbox('Notice clip rail', [0.024, 0.02, 0.4], [xs - side * 0.017, 2.158, zs], PM.steel, 0.006);
    }
    if (side < 0) {
      // Port sink & gooseneck faucet
      box('CG sink basin', [0.38, 0.04, 0.46], [xm - 0.02, 1.01, wingZm - 0.15], M.steel, { cast: false });
      cylinder('CG faucet stem', 0.014, 0.014, 0.26, [xm + 0.18, 1.15, wingZm - 0.15], M.chrome, 10);
      { const spout = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.18, 1.26], [0.175, 1.33], [0.12, 1.365], [0.06, 1.34], [0.05, 1.27]].map(([x, y]) => new THREE.Vector3(xm + x, y, wingZm - 0.15))), 22, 0.013, 10), M.chrome); spout.name = 'CG faucet spout'; world.add(spout); }
      rbox('CG sink bowl', [0.32, 0.006, 0.4], [xm - 0.02, 1.029, wingZm - 0.15], PM.dark, 0.0025); cylinder('CG sink drain', 0.024, 0.024, 0.004, [xm - 0.02, 1.0335, wingZm - 0.15], M.chrome, 20);
      rbox('CG tap lever', [0.012, 0.012, 0.07], [xm + 0.18, 1.2, wingZm - 0.11], M.chrome, 0.004);
      rbox('CG soap dispenser', [0.08, 0.18, 0.08], [xBack - 0.24, 1.38, wingZm + 0.26], M.chrome, 0.015);
      rbox('CG towel box', [0.12, 0.24, 0.26], [xBack - 0.22, 1.44, wingZm - 0.56], grey, 0.015);
    } else {
      // Starboard plating station (the three trays of puzzle 5 are laid at its forward end, story/galleyStations.js): meal tray stack, porcelain plates, stainless thermos carafes
      for (let i = 0; i < 4; i++) box('CG meal tray', [0.34, 0.022, 0.44], [xm - 0.06, 1.033 + i * 0.024, wingZm + 1.0], material('#1d2a44', 0.5, 0.1));
      for (let i = 0; i < 5; i++) cylinder('CG dinner plate', 0.11, 0.095, 0.016, [xm - 0.06, 1.03 + i * 0.017, wingZm + 0.54], cabinMat.porcelain, 18);
      for (let i = 0; i < 3; i++) cylinder('CG thermos jug', 0.056, 0.062, 0.24, [xm + 0.20, 1.142, wingZm + 0.48 + i * 0.18], M.chrome, 16);
    }
    block(Math.min(xFront, xBack + side * 0.35), Math.max(xFront, xBack + side * 0.35), wingZ0 - 0.04, wingZ1 + 0.04, ...MAIN);
  }
}

function makeStairs() {
  // Sculpted central grand staircase inspired by Boeing 747-8i / Airbus A380 widebody stairs:
  // sweeping pearlescent white curved side cheeks, glowing ice-blue LED riser strips, brushed-chrome
  // handrails, smoked-glass accents, and a backlit oval ceiling halo framing the stairwell above.
  const cx = AC.x, S = CABIN.stair, U = AC.upperY, n = 16;
  const dz = (S.z1 - S.z0) / n, width = S.x1 - S.x0, xc = cx + (S.x0 + S.x1) / 2;
  const L = S.z1 - S.z0;

  const pearlMat = material('#eef1f5', 0.28, 0.06);
  const pearlTrimMat = material('#dfe5ec', 0.22, 0.12);
  const riserMat = material('#1e2636', 0.85, 0.08);
  const treadMat = material('#243046', 0.92, 0.0);
  const chromeRail = material('#d6dce2', 0.2, 0.88);
  const stepLedMat = new THREE.MeshStandardMaterial({ color: '#e6f7ff', emissive: '#6cc8ff', emissiveIntensity: 1.55, roughness: 0.25 });
  const haloLedMat = new THREE.MeshStandardMaterial({ color: '#d8f2ff', emissive: '#59beff', emissiveIntensity: 1.6, roughness: 0.25 });
  const coveMat = material('#f0f4f9', 0.35, 0.05);

  // Dark carpeted treads with brushed-aluminum nosings and glowing ice-blue recessed riser strips
  for (let i = 0; i < n; i++) {
    const top = (i + 1) * (U / n), zc = S.z0 + (i + 0.5) * dz;
    const zFront = S.z0 + i * dz;
    box('Stair body', [width, top - 0.022, dz], [xc, (top - 0.022) / 2, zc], riserMat);
    box('Stair tread', [width, 0.024, dz + 0.018], [xc, top - 0.011, zc - 0.006], treadMat, { cast: false });
    box('Stair nosing', [width + 0.004, 0.014, 0.024], [xc, top + 0.003, zFront + 0.009], chromeRail, { cast: false });
    // Recessed luminous ice-blue horizontal LED under-nosing strip across each riser
    box('Stair riser LED', [width - 0.06, 0.016, 0.01], [xc, top - 0.028, zFront - 0.002], stepLedMat, { cast: false });
  }

  // Solid lower triangular under-stair skirt panels + sweeping pearl-white S-curved side cheek walls
  for (const side of [-1, 1]) {
    const xBase = side < 0 ? S.x0 - 0.035 : S.x1 + 0.035;
    const cheekShape = new THREE.Shape();
    cheekShape.moveTo(0.02, 0);
    cheekShape.bezierCurveTo(-0.02, 0.42, 0.16, 0.78, 0.62, 1.04);
    cheekShape.lineTo(L + 0.04, U + 0.96);
    cheekShape.lineTo(L + 0.04, 0);
    cheekShape.closePath();
    const cheekGeo = new THREE.ExtrudeGeometry(cheekShape, {
      depth: 0.072, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.014, bevelSegments: 4, curveSegments: 20,
    });
    cheekGeo.rotateY(-Math.PI / 2);
    cheekGeo.translate(0.036, 0, 0);
    const cheek = mesh(cheekGeo, pearlMat, [cx + xBase + side * 0.032, 0, S.z0], 'Stair cheek wall');
    cheek.castShadow = true;
    // Vertical pearl-white end closure flange sealing the back of each cheek seamlessly into the Business bulkhead (z1)
    rbox('Stair aft closure', [0.14, U - 0.02, 0.12], [cx + xBase + side * 0.04, (U - 0.02) / 2, S.z1 + 0.02], pearlMat, 0.012);

    // Recessed ice-blue glowing accent ribbon sweeping along the inner face of each cheek wall
    const ledCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(cx + xBase - side * 0.008, 0.22, S.z0 + 0.08),
      new THREE.Vector3(cx + xBase - side * 0.008, 0.74, S.z0 + 0.56),
      new THREE.Vector3(cx + xBase - side * 0.008, U + 0.16, S.z1 - 0.12),
    ]);
    const ledStrip = new THREE.Mesh(new THREE.TubeGeometry(ledCurve, 24, 0.009, 8, false), stepLedMat);
    ledStrip.name = 'Stair cheek LED'; world.add(ledStrip);

    // Smoked glass inlay rising parallel above the stair pitch inside a brushed-chrome top rail
    const glass = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape([
      new THREE.Vector2(0.08, 0.24), new THREE.Vector2(L, U + 0.16),
      new THREE.Vector2(L, U + 0.94), new THREE.Vector2(0.08, 0.92),
    ]), { depth: 0.016, bevelEnabled: false }), cabinMat.glassRail);
    glass.rotation.y = -Math.PI / 2; glass.position.set(cx + xBase + 0.008, 0, S.z0);
    glass.name = 'Stair glass accent'; world.add(glass);

    // Continuous sweeping brushed-chrome tubular handrail curving neatly to the foot of the cheek wall
    const railCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(cx + xBase + side * 0.025, 0.92, S.z0 + 0.04),
      new THREE.Vector3(cx + xBase + side * 0.018, 0.98, S.z0 + 0.26),
      new THREE.Vector3(cx + xBase + side * 0.015, 1.08, S.z0 + 0.62),
      new THREE.Vector3(cx + xBase + side * 0.015, U + 0.96, S.z1 + 0.02),
    ]);
    const hand = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 28, 0.024, 12, false), chromeRail);
    hand.name = 'Stair handrail'; hand.castShadow = true; world.add(hand);

    // Vertical satin-chrome end cap collar at bottom rail termination
    const term = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 10), chromeRail);
    term.position.set(cx + xBase + side * 0.025, 0.92, S.z0 + 0.04); term.name = 'Stair rail cap'; world.add(term);
  }

  // Sculpted glowing oval ice-blue backlit ceiling cove halo framing the stairwell cutout (visible from main deck)
  const haloRx = (S.x1 - S.x0) / 2 + 0.42, haloRz = L * 0.48 + 0.45, haloZm = S.z0 + L * 0.46;
  const outerShape = new THREE.Shape().absellipse(0, 0, haloRx + 0.24, haloRz + 0.24, 0, Math.PI * 2, false, 0);
  const innerHole = new THREE.Path().absellipse(0, 0, haloRx, haloRz, 0, Math.PI * 2, true, 0);
  outerShape.holes.push(innerHole);
  const bezelGeo = new THREE.ExtrudeGeometry(outerShape, { depth: 0.09, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 3, curveSegments: 40 });
  bezelGeo.rotateX(Math.PI / 2);
  const bezel = mesh(bezelGeo, coveMat, [xc, U - 0.29, haloZm], 'Stairwell ceiling halo bezel');
  bezel.castShadow = false;
  // Inner luminous ice-blue oval glow ring
  const glowShape = new THREE.Shape().absellipse(0, 0, haloRx + 0.02, haloRz + 0.02, 0, Math.PI * 2, false, 0);
  const glowHole = new THREE.Path().absellipse(0, 0, haloRx - 0.07, haloRz - 0.07, 0, Math.PI * 2, true, 0);
  glowShape.holes.push(glowHole);
  const glowGeo = new THREE.ShapeGeometry(glowShape, 40);
  glowGeo.rotateX(Math.PI / 2);
  const glowMesh = mesh(glowGeo, haloLedMat, [xc, U - 0.355, haloZm], 'Stairwell ice-blue halo');
  glowMesh.material.side = THREE.DoubleSide; glowMesh.castShadow = false;
  const stairGlow = new THREE.PointLight('#8ad2ff', 2.2, 6.5, 2);
  stairGlow.position.set(xc, U - 0.48, S.z0 + 0.7); world.add(stairGlow); CABIN_LIGHTS.push(stairGlow);

  // Integrated roped-off banister across the foot of the stairs (no freestanding sign); opens when unlocked
  const ropeZ = S.z0 - 0.14, postXs = [cx + S.x0 - 0.055, cx + S.x1 + 0.055];
  for (const px of postXs) {
    cylinder('Banister newel base', 0.078, 0.09, 0.036, [px, 0.018, ropeZ], chromeRail, 20);
    cylinder('Banister newel post', 0.032, 0.038, 0.88, [px, 0.46, ropeZ], pearlTrimMat, 16);
    cylinder('Banister newel collar', 0.044, 0.044, 0.038, [px, 0.88, ropeZ], M.brass, 16);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.042, 16, 12), chromeRail);
    cap.position.set(px, 0.93, ropeZ); cap.name = 'Banister newel cap'; world.add(cap);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.005, 8, 14), M.brass);
    ring.position.set(px + (px < xc ? 0.044 : -0.044), 0.80, ropeZ); ring.rotation.y = Math.PI / 2; world.add(ring);
  }
  // Draped crimson velvet rope with brass end-clips attached directly to the banister posts
  const ropeGroup = new THREE.Group(); ropeGroup.name = 'Upper deck rope'; ropeGroup.userData.noBatch = true; world.add(ropeGroup);
  const ropeSpan = (postXs[1] - postXs[0]) - 0.1;
  const ropeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(xc - ropeSpan / 2, 0.80, ropeZ),
    new THREE.Vector3(xc - ropeSpan * 0.25, 0.69, ropeZ),
    new THREE.Vector3(xc, 0.65, ropeZ),
    new THREE.Vector3(xc + ropeSpan * 0.25, 0.69, ropeZ),
    new THREE.Vector3(xc + ropeSpan / 2, 0.80, ropeZ),
  ]);
  const rope = new THREE.Mesh(new THREE.TubeGeometry(ropeCurve, 22, 0.022, 10, false), cabinMat.rope);
  rope.castShadow = true; rope.name = 'Velvet rope'; ropeGroup.add(rope);
  for (const s of [-1, 1]) {
    const clip = cylinder('Rope clasp', 0.024, 0.024, 0.055, [xc + s * (ropeSpan / 2), 0.80, ropeZ], M.brass, 12, ropeGroup);
    clip.rotation.z = Math.PI / 2;
  }
  remark(rope, 'Upper deck rope', [null, 'The velvet rope is clipped shut across the banister.']);
  lockable('upperDeck', cx + S.x0 - 0.04, cx + S.x1 + 0.04, ropeZ - 0.16, S.z0 + 0.22, MAIN, () => { ropeGroup.visible = false; });
}

function makeCrewStairs() {
  // Replaces the port forward lavatory (z = -27.46 .. -25.40, aft of the cockpit bulkhead at -27.50) with an enclosed
  // crew-only ladder bay: stepping straight through the crew door (inner wall), the steep aluminium crew ladder climbs
  // sideways towards the port wall (-X) up through the brushed-aluminum hatch into the closed-off Crew Rest room.
  const cx = AC.x, S = CABIN.crewStair, U = AC.upperY, h = MAIN_CEIL - 0.02;
  const innerX = cx - FWD_LAV.inner, zFront = FWD_LAV.z0, zBack = FWD_LAV.z1;
  const zDoor0 = -26.54, zDoor1 = -25.64; // 0.90 m door directly facing the foot of the ladder
  const outerWallX = cx + S.x0 - 0.06, stairW = S.z1 - S.z0, zc = (S.z0 + S.z1) / 2;
  const trimWood = cabinMat.barWood, alu = material('#c3c8ce', 0.32, 0.78), tread = material('#32373e', 0.8, 0.28);
  const railSteel = material('#9ca4ad', 0.32, 0.68);

  sideWallWithDoor(innerX, zFront, zBack, zDoor0, zDoor1, 0, h, cabinMat.lavWall, MAIN);
  curvedCrossWall(zFront, outerWallX, innerX, 0, h, cabinMat.lavWall, MAIN, 'Crew stair wall');
  curvedCrossWall(zBack, outerWallX, innerX + 0.04, 0, h, cabinMat.lavWall, [-1, 2.0], 'Crew ladder aft wall');
  box('Crew stair outer wall', [0.06, h, zBack - zFront], [outerWallX, h / 2, (zFront + zBack) / 2], cabinMat.lavWall);
  block(outerWallX - 0.05, outerWallX + 0.05, zFront, zBack, ...MAIN);
  // Dark ribbed landing floor inside the doorway and crisp overhead illumination
  box('Crew stair landing', [innerX - outerWallX, 0.012, zBack - zFront], [(outerWallX + innerX) / 2, 0.006, (zFront + zBack) / 2], material('#333840', 0.95, 0), { cast: false });
  const landingLight = new THREE.PointLight('#eef3ff', 2.4, 5.2, 2);
  landingLight.position.set(cx - 1.25, 2.25, zc); world.add(landingLight); CABIN_LIGHTS.push(landingLight);

  box('Crew stair door frame trim', [0.06, 2.04, 0.04], [innerX, 1.02, zDoor0], trimWood, { cast: false });
  box('Crew stair door frame trim', [0.06, 2.04, 0.04], [innerX, 1.02, zDoor1], trimWood, { cast: false });
  box('Crew stair door header trim', [0.07, 0.05, zDoor1 - zDoor0 + 0.08], [innerX, 2.02, (zDoor0 + zDoor1) / 2], trimWood, { cast: false });
  // Hinged door leaf: locked (crew only) until the upper deck opens, then swings outward into the lobby & aft clear of both ladder and forward equipment
  const doorLen = zDoor1 - zDoor0;
  const hinge = new THREE.Group(); hinge.position.set(innerX + 0.045, 0, zDoor1); hinge.userData.noBatch = true; world.add(hinge);
  const leafShift = new THREE.Group(); leafShift.position.x = -0.019; hinge.add(leafShift);
  const leaf = rbox('Crew stair door', [0.042, 2.0, doorLen], [0, 1.0, -doorLen / 2], cabinMat.lavDoor, 0.006, leafShift);
  for (const f of [-1, 1]) {
    for (const [y, hh] of [[1.48, 0.72], [0.68, 0.56]]) rbox('Door panel inset', [0.01, hh, doorLen - 0.22], [f * 0.024, y, -doorLen / 2 + 0.03], cabinMat.lavDoor, 0.004, leafShift).castShadow = false;
    rbox('Door kick plate', [0.006, 0.16, doorLen - 0.05], [f * 0.0235, 0.1, -doorLen / 2], PM.satin, 0.0025, leafShift).castShadow = false;
    leverHandle(leafShift, [f * 0.021, 1.02, -doorLen + 0.075], [0, f * Math.PI / 2, 0], -f);
  }
  remark(leaf, 'Try the crew door', () => [null, braceAwake() ? 'Locked. You knock. Nobody answers.' : crewResting ? 'Locked. The crew have gone up for their break.' : 'Locked. Crew only.'], 'rattle');
  lockable('crewStair', innerX - 0.1, innerX + 0.06, zDoor0, zDoor1, MAIN, () => { hinge.rotation.y = -Math.PI * 0.95; leaf.userData.kind = null; });
  { const deck = LOCKS.upperDeck, openDeck = deck.open; deck.openStairs = openDeck; deck.open = () => { openDeck(); LOCKS.crewStair.open(); }; }
  wallSign('Crew stair sign', [innerX + 0.045, 2.34, (zDoor0 + zDoor1) / 2], [0.68, 0.19], signTexture('CREW REST  ↑', { bg: '#221b16', color: '#f3d58e', size: 62 }), Math.PI / 2);

  // Steep aluminium crew ladder climbing from foot (x1 = -0.96, y = 0) portward (-X) to hatch edge (x0 = -2.20, y = U)
  const run = S.x1 - S.x0, len = Math.hypot(run, U), angle = Math.atan2(U, run), xm = cx + (S.x0 + S.x1) / 2;
  for (const dz of [S.z0 + 0.08, S.z1 - 0.08]) {
    const stile = box('Crew ladder stile', [len, 0.12, 0.042], [xm, U / 2, dz], alu);
    stile.rotation.z = -angle;
    // Continuous tubular steel safety handrail following the ladder angle up to the hatch
    const sideOff = dz < zc ? -0.055 : 0.055;
    const gCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(cx + S.x1 + 0.02, 0.72, dz + sideOff),
      new THREE.Vector3(cx + S.x0 + 0.10, U + 0.78, dz + sideOff),
      new THREE.Vector3(cx + S.x0 + 0.02, U + 0.88, dz + sideOff),
    ]);
    const grab = new THREE.Mesh(new THREE.TubeGeometry(gCurve, 22, 0.018, 10, false), railSteel);
    grab.name = 'Crew ladder grab rail'; world.add(grab);
  }
  for (let y = 0.28; y < U - 0.08; y += 0.28) {
    const lx = cx + S.x1 - (y / U) * run;
    rbox('Crew ladder tread', [0.14, 0.028, stairW - 0.18], [lx, y, zc], tread, 0.005);
    box('Crew ladder tread nosing', [0.024, 0.012, stairW - 0.2], [lx + 0.055, y + 0.016, zc], material('#f3b234', 0.45, 0), { cast: false });
  }
  cylinder('Crew ladder foot', 0.032, 0.032, stairW - 0.16, [cx + S.x1 - 0.02, 0.03, zc], tread, 10).rotation.x = Math.PI / 2;
}

function makeMidGalley(zFront = -5.26, z1 = -2.94, signs = ['GALLEY  ·  LAVATORIES', 'ECONOMY  10 – 19']) {
  // Double-sided mid-cabin island galley positioned between the two mid washrooms (lavMidPort / lavMidStarboard at |x|=2.5, z=-5.3..-2.9),
  // creating two symmetrical 1.65 m wide hallways along the washroom doors leading aft to Economy.
  // A cross-aisle runs from aisle to aisle between the signed partition behind Business and the galley, level with the washroom doors.
  const z0 = zFront + 1.12, crossMid = (zFront + 0.1 + z0) / 2;
  const cx = AC.x, xHalf = 0.85, zm = (z0 + z1) / 2, len = z1 - z0, h = MAIN_CEIL;
  rbox('Mid partition', [1.94, h, 0.10], [cx, h / 2, zFront + 0.05], cabinMat.wall, 0.02);
  for (const s of [-1, 1]) box('Mid partition trim', [0.05, h, 0.12], [cx + s * 0.95, h / 2, zFront + 0.05], cabinMat.barWood, { cast: false });
  block(cx - 0.97, cx + 0.97, zFront, zFront + 0.1, ...MAIN);
  box('Cross-aisle runner', [2.6, 0.012, 0.8], [cx, 0.007, crossMid], cabinMat.runner, { cast: false });
  box('Cross-aisle light', [1.5, 0.018, 0.2], [cx, h - 0.018, crossMid], cabinMat.warmLight, { cast: false });
  const grey = material('#b4bac0', 0.45, 0.35), greyLight = material('#bfc4c9', 0.55, 0.2), greyDark = material('#8e959c', 0.45, 0.4);
  const red = material('#c8262a', 0.45, 0.05), black = material('#1d2024', 0.5, 0.2), work = material('#3b3f45', 0.35, 0.3);
  const steelBack = material('#cfd4da', 0.48, 0.32), wood = cabinMat.barWood;

  // Core structural spine, walnut-trimmed bulkhead ends & upper ceiling header
  box('Mid galley core', [0.16, h, len - 0.08], [cx, h / 2, zm], steelBack);
  for (const [ez, ry] of [[z0, Math.PI], [z1, 0]]) {
    rbox('Mid galley end wall', [2 * xHalf, h, 0.10], [cx, h / 2, ez + (ez === z0 ? 0.05 : -0.05)], cabinMat.wall, 0.02);
    for (const s of [-1, 1]) {
      box('Mid galley corner trim', [0.05, h, 0.12], [cx + s * (xHalf - 0.02), h / 2, ez + (ez === z0 ? 0.05 : -0.05)], wood, { cast: false });
    }
    if (ry === Math.PI) {
      // Forward end facing Business Class row 7: clean wood fascia strip, GALLEY header & Economy 10-14 wayfinding sign
      box('Mid galley fascia band', [2 * xHalf - 0.08, 0.05, 0.02], [cx, 2.02, zFront - 0.006], M.brass, { cast: false });
      wallSign('Mid galley sign', [cx, 2.26, zFront - 0.008], [0.92, 0.20], signTexture(signs[0], { size: 54 }), Math.PI);
      if (signs[1]) wallSign('Divider sign', [cx, 1.56, zFront - 0.008], [0.68, 0.17], signTexture(signs[1], { size: 68 }), Math.PI);
    }
  }
  box('Mid galley floor pad', [2 * xHalf + 0.06, 0.008, len], [cx, 0.004, zm], material('#6e757d', 0.72, 0.12), { cast: false });

  // Build matching service faces opening onto both the port (-1) and starboard (+1) hallways
  for (const s of [-1, 1]) {
    const xFace = cx + s * xHalf, xIn = cx + s * 0.08, depth = Math.abs(xFace - xIn), xm = (xFace + xIn) / 2;
    // Lower counter carcass reaching worktop bottom (0.978) & recessed stainless backsplash up to upper cabinets
    box('Mid galley counter', [depth - 0.04, 0.978, len - 0.14], [xm - s * 0.02, 0.489, zm], greyDark);
    rbox('Mid galley worktop', [depth + 0.02, 0.045, len - 0.12], [xm, 1.0, zm], work, 0.01);
    box('Mid galley task light', [0.04, 0.012, len - 0.22], [xFace - s * 0.10, 1.628, zm], serviceLightMat, { cast: false });
    // Upper standard stowage units (ATLAS bins)
    const uH = h - 1.65;
    box('Mid galley upper cabinet', [depth - 0.04, uH, len - 0.12], [xm - s * 0.02, 1.65 + uH / 2, zm], greyLight);
    const nUpper = Math.max(2, Math.floor((len - 0.16) / 0.56));
    const uStep = (len - 0.18) / nUpper;
    for (let i = 0; i < nUpper; i++) {
      const bz = z0 + 0.09 + (i + 0.5) * uStep;
      rbox('Mid galley upper door', [0.02, uH - 0.12, uStep - 0.06], [xFace - s * 0.025, 1.65 + uH / 2, bz], grey, 0.008);
      box('Mid galley latch', [0.015, 0.03, 0.08], [xFace - s * 0.008, 1.65 + uH / 2 - 0.12, bz], black, { cast: false });
      box('Mid galley latch', [0.012, 0.025, 0.04], [xFace - s * 0.006, 1.72, bz + uStep * 0.28], red, { cast: false });
    }
    // Recessed half-height catering trolley bay at forward end + lower drawer stack aft
    rbox('Mid galley trolley face', [0.025, 0.90, 0.46], [xFace - s * 0.02, 0.46, z0 + 0.40], grey, 0.012);
    box('Mid galley trolley bumper', [0.02, 0.05, 0.44], [xFace - s * 0.005, 0.10, z0 + 0.40], black, { cast: false });
    box('Mid galley trolley latch', [0.02, 0.04, 0.10], [xFace - s * 0.005, 0.84, z0 + 0.40], red, { cast: false });
    const dSpan = Math.max(0.54, len - 0.82), nDraw = Math.max(1, Math.round(dSpan / 0.62)), dStep = dSpan / nDraw;
    for (let d = 0; d < nDraw; d++) {
      const dz = z0 + 0.72 + (d + 0.5) * dStep;
      rbox('Mid galley drawer', [0.025, 0.42, dStep - 0.06], [xFace - s * 0.02, 0.25, dz], grey, 0.01);
      rbox('Mid galley drawer', [0.025, 0.42, dStep - 0.06], [xFace - s * 0.02, 0.72, dz], grey, 0.01);
      for (const dy of [0.36, 0.83]) box('Mid galley handle', [0.016, 0.02, 0.14], [xFace - s * 0.004, dy, dz], M.chrome, { cast: false });
    }
    // Dual steam/convection oven at forward half + double coffee brewer aft, seated flush on worktop (1.0225)
    const ovZ = z0 + 0.38;
    rbox('Mid galley oven', [0.46, 0.50, 0.52], [xIn + s * 0.25, 1.2725, ovZ], grey, 0.015);
    box('Mid galley oven door', [0.02, 0.34, 0.42], [xIn + s * 0.485, 1.26, ovZ], black, { cast: false });
    box('Mid galley oven glow', [0.008, 0.18, 0.32], [xIn + s * 0.496, 1.26, ovZ], material('#3a2515', 0.3, 0, '#ffae52', 0.7), { cast: false });
    box('Mid galley oven dial', [0.018, 0.04, 0.16], [xIn + s * 0.49, 1.48, ovZ], red, { cast: false });
    // Coffee brewer + glass carafes + stacked porcelain cups on worktop
    const cfZ = z1 - 0.34;
    rbox('Mid galley brewer', [0.38, 0.48, 0.42], [xIn + s * 0.21, 1.2625, cfZ], black, 0.015);
    for (const dz of [-0.10, 0.10]) {
      addGalleyCarafe(xIn + s * 0.34, 1.038, cfZ + dz, material('#3d2214', 0.16, 0.1));
      cylinder('Mid galley hotplate', 0.075, 0.075, 0.016, [xIn + s * 0.34, 1.0305, cfZ + dz], greyDark, 16);
    }
    // Warm ceiling wash LED strip down each hallway formed between galley and washroom
    box('Hallway ceiling light', [0.22, 0.018, z1 - zFront - 0.2], [cx + s * 1.68, h - 0.018, (zFront + z1) / 2], cabinMat.warmLight, { cast: false });
  }
  block(cx - xHalf, cx + xHalf, z0, z1, ...MAIN);
}

// Traditional full-width rear prep galley spanning wall-to-wall across the curved rear bulkhead behind the twin rear washrooms
function makeRearGalley(z0 = 16.35, z1 = 18.74) {
  const cx = AC.x, h = MAIN_CEIL, zm = (z0 + z1) / 2, len = z1 - z0;
  const wTop = 4.6, workW = 4.6; // an island: a passage each side leads aft to the crew area
  const grey = material('#b4bac0', 0.45, 0.35), greyLight = material('#bfc4c9', 0.55, 0.2), greyDark = material('#8e959c', 0.45, 0.4);
  const red = material('#c8262a', 0.45, 0.05), black = material('#1d2024', 0.5, 0.2), work = material('#3b3f45', 0.35, 0.3);
  const floorMat = material('#6e757d', 0.72, 0.12);

  // Anti-slip slate galley deck spanning strictly behind the twin rear washrooms (16.34 .. 18.74) with zero overlap
  const gmW = 2 * skinX(0.02) - 0.04;
  box('Rear galley floor mat', [gmW, 0.014, 2.40], [cx, 0.007, 17.54], floorMat, { cast: false });
  box('Rear galley threshold', [gmW, 0.016, 0.06], [cx, 0.008, 16.32], M.steel, { cast: false });
  // Full-width cool service ceiling LED strip over the galley prep bay
  for (const sx of [-1.45, 0, 1.45]) {
    box('Rear galley ceiling LED', [0.88, 0.02, 0.44], [cx + sx, h - 0.022, z0 + 0.55], serviceLightMat, { cast: false });
  }

  // Forward-facing lower counter bank along rear wall (depth 0.88 m, front face at zFace)
  const zBack = z1 - 0.02, depth = 0.88, zFace = zBack - depth, zMid = (zBack + zFace) / 2;
  box('Rear galley back wall liner', [workW, h, 0.06], [cx, h / 2, zBack], material('#cfd4da', 0.48, 0.32));
  box('Rear galley lower counter', [workW, 0.978, depth], [cx, 0.489, zMid], greyDark);
  for (const s of [-1, 1]) box('Rear galley end panel', [0.04, h, depth + 0.02], [cx + s * (workW / 2 + 0.01), h / 2, zMid], cabinMat.wall);
  rbox('Rear galley worktop', [workW + 0.04, 0.045, depth + 0.03], [cx, 1.0, zMid - 0.01], work, 0.01);
  // Task lighting strip under upper ATLAS stowage lockers
  box('Rear galley task light', [workW - 0.5, 0.016, 0.045], [cx, 1.635, zFace + 0.12], serviceLightMat, { cast: false });

  // 8 recessed ATLAS catering trolley bays across the bank (red latches & black bumpers)
  const nTrol = 8, tSpan = Math.min(workW - 0.32, 6.0), tStep = tSpan / nTrol;
  for (let i = 0; i < nTrol; i++) {
    const tx = cx - tSpan / 2 + (i + 0.5) * tStep;
    rbox('Rear galley trolley face', [tStep - 0.08, 0.90, 0.026], [tx, 0.46, zFace - 0.012], grey, 0.012);
    box('Rear galley trolley bumper', [tStep - 0.10, 0.055, 0.02], [tx, 0.10, zFace - 0.024], black, { cast: false });
    box('Rear galley trolley latch', [0.10, 0.04, 0.02], [tx, 0.84, zFace - 0.024], red, { cast: false });
  }

  // Full-width upper standard stowage lockers (ATLAS bins) hugging the curved wall
  const uH = h - 1.66;
  box('Rear galley upper cabinet', [wTop, uH, depth - 0.10], [cx, 1.66 + uH / 2, zBack - (depth - 0.10) / 2], greyLight);
  const nUp = 10, uSpan = Math.min(wTop - 0.30, 6.2), uStep = uSpan / nUp;
  const uzFront = zBack - (depth - 0.10);
  for (let i = 0; i < nUp; i++) {
    const ux = cx - uSpan / 2 + (i + 0.5) * uStep;
    rbox('Rear galley upper door', [uStep - 0.06, uH - 0.14, 0.024], [ux, 1.66 + uH / 2, uzFront - 0.01], grey, 0.008);
    box('Rear galley latch', [0.08, 0.032, 0.018], [ux, 1.66 + uH / 2 - 0.14, uzFront - 0.024], black, { cast: false });
    box('Rear galley latch red', [0.04, 0.024, 0.016], [ux + uStep * 0.28, 1.73, uzFront - 0.024], red, { cast: false });
  }
  // Glowing centered AFT GALLEY header sign mounted cleanly above the work zone facing forward down the aisle
  wallSign('Rear galley header sign', [cx, 2.34, uzFront - 0.026], [1.45, 0.24], signTexture('AFT GALLEY', { sub: 'WASHROOMS  ·  EXITS', size: 68, subSize: 28 }), Math.PI);

  // Dual recessed stainless handwash sinks with curved swan-neck faucets flanking the center bank
  for (const sx of [-2.05, 2.05]) {
    box('Rear galley sink rim', [0.50, 0.02, 0.42], [cx + sx, 1.028, zMid - 0.04], M.steel, { cast: false });
    box('Rear galley sink basin', [0.42, 0.016, 0.34], [cx + sx, 1.024, zMid - 0.04], material('#1b2026', 0.4, 0.6), { cast: false });
    const tap = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(cx + sx, 1.028, zMid + 0.14),
      new THREE.Vector3(cx + sx, 1.24, zMid + 0.12),
      new THREE.Vector3(cx + sx, 1.26, zMid + 0.0),
      new THREE.Vector3(cx + sx, 1.20, zMid - 0.04),
    ]), 16, 0.013, 8, false), M.chrome);
    tap.name = 'Rear galley faucet'; world.add(tap);
  }

  // 4 convection steam ovens centered on worktop with warm amber viewing windows & red dials
  for (const ox of [-1.22, -0.62, 0.62, 1.22]) {
    rbox('Rear galley oven', [0.52, 0.52, 0.48], [cx + ox, 1.2825, zBack - 0.26], grey, 0.015);
    box('Rear galley oven door', [0.42, 0.34, 0.02], [cx + ox, 1.27, zBack - 0.505], black, { cast: false });
    box('Rear galley oven glow', [0.32, 0.18, 0.008], [cx + ox, 1.27, zBack - 0.516], material('#3a2515', 0.3, 0, '#ffae52', 0.72), { cast: false });
    box('Rear galley oven dial', [0.16, 0.04, 0.018], [cx + ox, 1.49, zBack - 0.508], red, { cast: false });
  }

  // Triple coffee brewer station centered between ovens with sculpted glass carafes & porcelain cups
  rbox('Rear galley brewer', [0.68, 0.48, 0.40], [cx, 1.2625, zBack - 0.22], black, 0.015);
  for (const dx of [-0.20, 0, 0.20]) {
    cylinder('Rear galley hotplate', 0.072, 0.072, 0.016, [cx + dx, 1.0305, zBack - 0.38], greyDark, 16);
    addGalleyCarafe(cx + dx, 1.038, zBack - 0.38, material('#3d2214', 0.16, 0.1));
  }
  for (let i = 0; i < 4; i++) {
    cylinder('Rear galley cup', 0.04, 0.034, 0.082, [cx + (i - 1.5) * 0.12, 1.064, zFace + 0.14], cabinMat.porcelain, 14);
  }
  // Collide across the full lower counter bank
  block(cx - workW / 2, cx + workW / 2, zFace - 0.04, z1 + 0.04, ...MAIN);
}

// Sculpted compact Airbus-style Emergency Exit Plug Door modeled straight from the attached reference photo:
// pill-shaped green running-man EXIT sign above, rounded cream plug door with recessed porthole, middle handle housing
// with curved blue OPEN arrow & brushed chrome lever, tubular L-shaped assist handle, lower rounded evacuation slide
// bustle with warning stickers, and warm overhead ceiling downlight strip.
function makeEmergencyExitDoor(side, zc, tag) {
  const cx = AC.x, doorW = 0.72, doorH = 1.62, yBase = 0.46;
  const shellCream = material('#ede9df', 0.42, 0.06); shellCream.side = THREE.DoubleSide;
  const bustleCream = material('#e7e3d8', 0.45, 0.06); bustleCream.side = THREE.DoubleSide;
  const gasketMat = material('#1e2228', 0.85, 0.05); gasketMat.side = THREE.DoubleSide;
  const handleGrey = material('#cfd4d9', 0.28, 0.72);
  const g = new THREE.Group(); g.name = `Emergency exit ${tag}`;
  if (side > 0) { g.scale.x = -1; g.position.x = 2 * cx; g.userData.noBatch = true; }
  world.add(g);

  // Port-side exact fuselage inner wall curve (mirrored cleanly to starboard by g.scale.x = -1)
  const wallX = y => cx - skinX(y) + 0.08;
  const hullTilt = y => {
    const eps = 0.01, dx = wallX(y + eps) - wallX(y - eps);
    return -Math.atan2(dx, 2 * eps);
  };
  const placeOn = (obj, y, dz, xExtra) => {
    obj.position.set(wallX(y) + xExtra, y, zc + dz);
    obj.rotation.z = hullTilt(y);
    return obj;
  };

  // Perimeter dark rubber seal gasket & contoured cream molded door surround
  const bezelGeo = new THREE.ExtrudeGeometry(roundedRectShape(doorW + 0.08, doorH + 0.08, 0.11), { depth: 0.05, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2 });
  bezelGeo.rotateY(Math.PI / 2);
  placeOn(mesh(bezelGeo, gasketMat, [0, 0, 0], `Exit ${tag} gasket`, g), yBase + doorH / 2, 0, -0.01);

  const upperDoorGeo = new THREE.ExtrudeGeometry(roundedRectShape(doorW, 0.82, 0.10), { depth: 0.075, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.014, bevelSegments: 3 });
  upperDoorGeo.rotateY(Math.PI / 2);
  const doorMesh = placeOn(mesh(upperDoorGeo, shellCream, [0, 0, 0], `Exit ${tag} upper panel`, g), yBase + 1.18, 0, 0.015);
  remark(doorMesh, `Emergency exit ${tag}`, [null, `Emergency exit ${tag}. Clear and armed.`], 'rattle');

  // Recessed circular viewing porthole on the aft side of the upper door panel (matching photo)
  const portG = new THREE.Group(); placeOn(portG, yBase + 1.06, 0.24, 0.10); g.add(portG);
  const portRim = cylinder(`Exit ${tag} porthole rim`, 0.078, 0.078, 0.025, [0, 0, 0], material('#424850', 0.45, 0.35), 20, portG);
  portRim.rotation.z = Math.PI / 2;
  const portGlass = cylinder(`Exit ${tag} porthole`, 0.056, 0.056, 0.03, [0.005, 0, 0], new THREE.MeshStandardMaterial({ color: '#1b3148', roughness: 0.1, metalness: 0.45, envMapIntensity: 1.4 }), 20, portG);
  portGlass.rotation.z = Math.PI / 2;

  // Molded middle handle housing with curved blue OPEN arrow & recessed chrome pull lever
  const hTex = canvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#ede9df'; ctx.fillRect(0, 0, w, h);
    // Bold sweeping Airbus blue arc arrow pointing down-left toward OPEN
    ctx.strokeStyle = '#0e4c8a'; ctx.lineWidth = 14; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(w * 0.56, h * 0.72, 92, Math.PI * 1.15, Math.PI * 1.92); ctx.stroke();
    // Arrowhead at left end pointing straight down
    ctx.fillStyle = '#0e4c8a';
    ctx.beginPath(); ctx.moveTo(w * 0.27, h * 0.72); ctx.lineTo(w * 0.20, h * 0.55); ctx.lineTo(w * 0.34, h * 0.55); ctx.closePath(); ctx.fill();
    ctx.font = '800 34px "Segoe UI", Arial, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('OPEN', w * 0.27, h * 0.90);
    // Subtle secondary aft arc line
    ctx.strokeStyle = '#0e4c8a'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(w * 0.74, h * 0.36); ctx.lineTo(w * 0.88, h * 0.36); ctx.lineTo(w * 0.88, h * 0.78); ctx.stroke();
  }, 512, 220);
  const midBox = placeOn(rbox(`Exit ${tag} handle housing`, [0.10, 0.34, doorW + 0.02], [0, 0, 0], shellCream, 0.028, g), yBase + 0.62, 0, 0.09);
  const arrowFace = plane(`Exit ${tag} open arrow`, [0.052, 0, 0], [doorW - 0.06, 0.30], hTex, [0, Math.PI / 2, 0]);
  if (side > 0) arrowFace.scale.x = -1;
  world.remove(arrowFace); midBox.add(arrowFace);
  // Recessed dark cavity + sculpted chrome lever handle in center
  rbox(`Exit ${tag} lever pocket`, [0.03, 0.13, 0.19], [0.048, -0.01, 0.04], material('#3a4048', 0.6, 0.25), 0.015, midBox);
  rbox(`Exit ${tag} lever`, [0.038, 0.075, 0.11], [0.068, -0.01, 0.04], M.chrome, 0.014, midBox);

  // Brushed tubular steel L-shaped assist handle curving outward below handle housing
  const ax = wallX(yBase + 0.42) + 0.06;
  const ahCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(ax, yBase + 0.40, zc + 0.12),
    new THREE.Vector3(ax + 0.22, yBase + 0.40, zc + 0.12),
    new THREE.Vector3(ax + 0.24, yBase + 0.40, zc + 0.24),
    new THREE.Vector3(ax + 0.22, yBase + 0.40, zc + 0.36),
  ]);
  const ah = new THREE.Mesh(new THREE.TubeGeometry(ahCurve, 18, 0.02, 10, false), handleGrey);
  ah.name = `Exit ${tag} assist handle`; g.add(ah);

  // Lower molded evacuation slide bustle (bulging cream box resting on floor plinth with flat top shelf & warning decal)
  const bust = placeOn(rbox(`Exit ${tag} slide bustle`, [0.28, 0.56, doorW + 0.06], [0, 0, 0], bustleCream, 0.055, g), 0.30, 0, 0.14);
  // Flat rounded top shelf & amber safety placard decals matching the photo
  rbox(`Exit ${tag} bustle shelf`, [0.30, 0.04, doorW + 0.08], [0.01, 0.27, 0], shellCream, 0.016, bust);
  box(`Exit ${tag} orange decal`, [0.08, 0.008, 0.14], [0.06, 0.292, 0.08], material('#e88a24', 0.55, 0.05), { parent: bust, cast: false });
  box(`Exit ${tag} plinth`, [0.24, 0.08, doorW + 0.02], [wallX(0.04) + 0.10, 0.04, zc], material('#3a3f46', 0.85, 0.05), { parent: g, cast: false });

  // Vertical grip handle molded onto the aft wall beside the door
  placeOn(cylinder(`Exit ${tag} wall grip`, 0.016, 0.016, 0.24, [0, 0, 0], shellCream, 10, g), yBase + 0.90, doorW / 2 + 0.12, 0.08);

  // Pill-shaped green backlit running-man EXIT sign mounted cleanly above the door + warm ceiling downlight strip
  const runExitTex = canvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#f2efe6'; ctx.beginPath(); ctx.roundRect(0, 0, w, h, h / 2); ctx.fill();
    ctx.fillStyle = '#0a5e32'; ctx.beginPath(); ctx.roundRect(22, 16, w - 44, h - 32, (h - 32) / 2); ctx.fill();
    // Crisp white running-man pictogram inside green pill
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 10; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(w / 2 + 12, h * 0.29, 13, 0, Math.PI * 2); ctx.fill(); // head
    ctx.beginPath(); ctx.moveTo(w / 2 + 6, h * 0.42); ctx.lineTo(w / 2 - 6, h * 0.62); ctx.lineTo(w / 2 + 24, h * 0.66); ctx.lineTo(w / 2 + 30, h * 0.84); ctx.stroke(); // torso + front leg
    ctx.beginPath(); ctx.moveTo(w / 2 - 6, h * 0.62); ctx.lineTo(w / 2 - 28, h * 0.78); ctx.stroke(); // back leg
    ctx.beginPath(); ctx.moveTo(w / 2 - 26, h * 0.48); ctx.lineTo(w / 2 + 8, h * 0.45); ctx.lineTo(w / 2 + 30, h * 0.54); ctx.stroke(); // arms
  }, 320, 128);
  const exG = new THREE.Group(); placeOn(exG, yBase + doorH + 0.16, 0, 0.06); g.add(exG);
  const exPl = plane(`Exit ${tag} running man`, [0, 0, 0], [0.42, 0.17], runExitTex, [0, Math.PI / 2, 0]);
  if (side > 0) exPl.scale.x = -1;
  exPl.material.toneMapped = false; world.remove(exPl); exG.add(exPl);
  // Subtle recessed exit tag plaque right below the door edge
  const tagPl = plane(`Exit ${tag} code`, [0, -0.095, -0.28], [0.16, 0.055], signTexture(tag, { size: 76, bg: '#1d2a44', color: '#f3d58e' }), [0, Math.PI / 2, 0]);
  if (side > 0) tagPl.scale.x = -1;
  world.remove(tagPl); exG.add(tagPl);

  // Warm recessed ceiling downlight illuminating the exit door zone (mirrors the photo's warm door wash!)
  box(`Exit ${tag} ceiling light`, [0.16, 0.016, 0.56], [cx + side * (skinX(MAIN_CEIL - 0.1) - 0.45), MAIN_CEIL - 0.02, zc], material('#fff5df', 0.3, 0, '#ffe2b0', 1.35), { cast: false });
}

// The rooms behind the rear galley (main deck), behind the salon (upper deck), and the stair shaft between them. Nobody further
// forward can see in, so each set is left out of the drawing until you come near (updateAftRooms).
const AFT_ROOMS = { aftMain: [], aftStair: [], aftUpper: [] };
function aftRoom(key, build) { const n = world.children.length; build(); AFT_ROOMS[key].push(...world.children.slice(n)); }
function updateAftRooms(zone, deck, z) {
  const main = zone !== 'aircraft' || (deck === 0 && z > -3), upper = zone !== 'aircraft' || (deck === 1 && z > -2);
  for (const [key, on] of [['aftMain', main], ['aftStair', main || upper], ['aftUpper', upper]]) for (const o of AFT_ROOMS[key]) if (!o.isLight) o.visible = on;
}
// Rear crew area on the main deck, between the aft galley and the rear pressure bulkhead: vinyl floor, low stowage under the
// windows, crew jump seats on the back of the galley and a wall of lockers at the very back. Reached by a passage each side.
function makeAftCrewArea(z0) {
  const cx = AC.x, z1 = CABIN.mainBack, h = MAIN_CEIL, zm = (z0 + z1) / 2;
  const grey = material('#b4bac0', 0.45, 0.35), dark = material('#3b3f45', 0.35, 0.3), red = material('#c8262a', 0.45, 0.05), pad = material('#1f2c42', 0.45, 0.2);
  box('Aft crew floor', [2 * skinX(0.02) - 0.04, 0.014, z1 - z0], [cx, 0.007, zm], material('#6e757d', 0.72, 0.12), { cast: false });
  // Back of the galley, and a header over each passage
  curvedCrossWall(z0, cx - 2.32, cx + 2.32, 0, h, cabinMat.wall, MAIN, 'Aft galley back wall');
  for (const s of [-1, 1]) {
    curvedCrossWall(z0, s < 0 ? cx - 4.15 : cx + 2.32, s < 0 ? cx - 2.32 : cx + 4.15, 2.12, h - 2.12, cabinMat.wall, [2.12, 2.5], 'Aft passage header');
    box('Aft passage lintel', [1.2, 0.05, 0.12], [cx + s * 2.92, 2.12, z0], cabinMat.barWood, { cast: false });
    box('Aft passage jamb', [0.05, 2.12, 0.12], [cx + s * 2.345, 1.06, z0], cabinMat.barWood, { cast: false });
    wallSign('Aft passage sign', [cx + s * 2.85, 2.34, z0 - 0.045], [0.62, 0.15], signTexture('CREW AREA', { size: 68 }), Math.PI);
    // Fold-down crew seat with its harness
    const jx = cx + s * 1.7, jz = z0 + 0.07;
    rbox('Aft jump seat back', [0.44, 0.72, 0.07], [jx, 0.98, jz], pad, 0.03);
    rbox('Aft jump seat pad', [0.42, 0.34, 0.07], [jx, 0.44, jz + 0.02], pad, 0.03);
    rbox('Aft jump seat headrest', [0.32, 0.18, 0.08], [jx, 1.5, jz], pad, 0.03);
    for (const d of [-0.11, 0.11]) box('Aft jump seat strap', [0.04, 0.66, 0.012], [jx + d, 1.0, jz + 0.042], red, { cast: false });
    // Low stowage units along the side, under the windows
    const xi = cx + s * 2.92, xo = cx + s * 3.44, n = 6, zs = z0 + 1.0, zl = z1 - 0.5 - zs;
    for (const z of [zs + 0.03, zs + zl - 0.03]) curvedCrossWall(z, s < 0 ? cx - 4.15 : xi, s < 0 ? xi : cx + 4.15, 0, 0.94, grey, MAIN, 'Aft side end');
    box('Aft side stowage', [0.52, 0.94, zl], [(xi + xo) / 2, 0.47, zs + zl / 2], grey);
    rbox('Aft side worktop', [0.8, 0.04, zl + 0.03], [xi + s * 0.385, 0.96, zs + zl / 2], dark, 0.01);
    for (let i = 0; i < n; i++) {
      const dz = zs + (i + 0.5) * zl / n;
      rbox('Aft side door', [0.02, 0.8, zl / n - 0.05], [xi - s * 0.008, 0.48, dz], cabinMat.bin, 0.008);
      box('Aft side latch', [0.02, 0.03, 0.1], [xi - s * 0.02, 0.8, dz], i % 3 ? M.chrome : red, { cast: false });
    }
    block(Math.min(xi, cx + s * 3.6), Math.max(xi, cx + s * 3.6), zs, zs + zl, ...MAIN);
    box('Aft crew ceiling light', [0.3, 0.02, 3.6], [cx + s * 2.05, h - 0.014, z0 + 2.9], serviceLightMat, { cast: false });
  }
  box('Aft crew ceiling light', [2.2, 0.02, 0.24], [cx, h - 0.014, z0 + 0.7], serviceLightMat, { cast: false });
  // Full-height lockers against the rear pressure bulkhead
  const lz = z1 - 0.2, W = 6.0, m = 8;
  box('Aft lockers', [W, 2.1, 0.34], [cx, 1.05, lz], grey);
  curvedCrossWall(z1 - 0.38, cx - 4.15, cx + 4.15, 2.1, h - 2.1, cabinMat.wall, MAIN, 'Aft locker fascia');
  for (const s of [-1, 1]) box('Aft locker filler', [0.6, 2.1, 0.05], [cx + s * 3.28, 1.05, lz], cabinMat.wall, { cast: false });
  for (let i = 0; i < m; i++) for (const [y, hh] of [[0.52, 0.94], [1.54, 1.04]]) {
    const x = cx - W / 2 + (i + 0.5) * W / m;
    rbox('Aft locker door', [W / m - 0.04, hh - 0.04, 0.02], [x, y, lz - 0.175], cabinMat.bin, 0.008);
    box('Aft locker latch', [0.03, 0.09, 0.015], [x + W / m / 2 - 0.09, y, lz - 0.19], M.chrome, { cast: false });
  }
  block(cx - 4, cx + 4, lz - 0.19, z1, ...MAIN);
}

// Rear spiral stairs joining the two decks, in a closed crew shaft. They work, but both doors are locked: open them with
// LOCKS.aftStair.open() when a later puzzle needs them. They must not become a second way upstairs before then.
function makeAftStairs() {
  const cx = AC.x, U = AC.upperY, S = CABIN.aftStair, n = 14, step = (2 * Math.PI - 2 * S.gap) / n, zf = S.z - S.half, zb = S.z + S.half;
  const treadMat = material('#243046', 0.92, 0), steel = material('#d6dce2', 0.2, 0.88), shaft = material('#dfe2dd', 0.6, 0); shaft.side = THREE.DoubleSide;
  const at = (a, r, y) => new THREE.Vector3(cx + Math.sin(a) * r, y, S.z - Math.cos(a) * r);
  // A wedge of the circle from angle a0 to a1, its top at height y
  const wedge = (a0, a1, y, t) => {
    const sh = new THREE.Shape(), k = 8;
    for (let i = 0; i <= k; i++) { const a = a0 + (a1 - a0) * i / k; i ? sh.lineTo(Math.sin(a) * S.r1, Math.cos(a) * S.r1) : sh.moveTo(Math.sin(a) * S.r1, Math.cos(a) * S.r1); }
    for (let i = k; i >= 0; i--) { const a = a0 + (a1 - a0) * i / k; sh.lineTo(Math.sin(a) * S.r0, Math.cos(a) * S.r0); }
    const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(cx, y - t, S.z); return g;
  };
  const treads = [], nosings = [];
  for (let i = 0; i < n; i++) {
    const a = S.gap + i * step, y = (i + 1) * U / (n + 1);
    treads.push(wedge(a, a + step + 0.05, y, 0.06)); nosings.push(wedge(a, a + 0.035, y + 0.006, 0.03));
  }
  treads.push(wedge(-S.gap, S.gap, U, 0.3));
  mesh(mergeGeometries(treads), treadMat, [0, 0, 0], 'Aft stair treads');
  mesh(mergeGeometries(nosings), steel, [0, 0, 0], 'Aft stair nosings').castShadow = false;
  cylinder('Aft stair column', S.r0, S.r0, U + 0.95, [cx, (U + 0.95) / 2, S.z], steel, 20);
  const rail = []; for (let i = 0; i <= 28; i++) rail.push(at(S.gap + (2 * Math.PI - 2 * S.gap) * i / 28, S.r1 - 0.05, 0.95 + U * i / 28));
  mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rail), 72, 0.02, 8, false), steel, [0, 0, 0], 'Aft stair handrail');
  // Round lining, open at the doors
  const open = 0.36, lining = new THREE.CylinderGeometry(S.r1 + 0.04, S.r1 + 0.04, UPPER_CEIL, 40, 1, true, Math.PI + open, 2 * Math.PI - 2 * open);
  mesh(lining, shaft, [cx, UPPER_CEIL / 2, S.z], 'Aft stair lining').castShadow = false;
  box('Aft stair light', [0.9, 0.02, 0.16], [cx, UPPER_CEIL - 0.04, S.z], serviceLightMat, { cast: false });

  // The shaft walls on each deck, with a crew door facing forward
  const dw = 0.42, locks = [];
  for (const [y0, h, level, id, line] of [
    [0, MAIN_CEIL, MAIN, 'aftStair', 'Locked. Crew only. The stairs behind it go up.'],
    [U, UPPER_CEIL - U, UPPER, 'aftStairUpper', 'Locked. Crew only. The stairs behind it go down.'],
  ]) {
    const wall = (x0, x1, za, zc) => { box('Aft stair wall', [x1 - x0, h, zc - za], [(x0 + x1) / 2, y0 + h / 2, (za + zc) / 2], cabinMat.lavWall); block(x0, x1, za, zc, ...level); };
    wall(cx - S.half, cx - dw, zf - 0.03, zf + 0.03); wall(cx + dw, cx + S.half, zf - 0.03, zf + 0.03);
    wall(cx - S.half, cx + S.half, zb - 0.03, zb + 0.03);
    wall(cx - S.half - 0.03, cx - S.half + 0.03, zf, zb); wall(cx + S.half - 0.03, cx + S.half + 0.03, zf, zb);
    box('Aft stair door header', [2 * dw, h - 2.04, 0.06], [cx, y0 + 2.04 + (h - 2.04) / 2, zf], cabinMat.lavWall);
    for (const s of [-1, 1]) box('Aft stair door frame', [0.05, 2.06, 0.1], [cx + s * dw, y0 + 1.03, zf], steel, { cast: false });
    box('Aft stair door frame', [2 * dw + 0.05, 0.05, 0.1], [cx, y0 + 2.06, zf], steel, { cast: false });
    const hinge = new THREE.Group(); hinge.position.set(cx - dw + 0.03, y0, zf); hinge.userData.noBatch = true; world.add(hinge);
    const door = rbox('Aft stair door', [2 * dw - 0.06, 2.0, 0.045], [dw - 0.03, 1.02, 0], cabinMat.lavDoor, 0.006, hinge);
    rbox('Aft stair door handle', [0.12, 0.03, 0.05], [2 * dw - 0.16, 1.0, -0.045], M.chrome, 0.01, hinge);
    rbox('Aft stair door lock', [0.09, 0.15, 0.03], [2 * dw - 0.16, 1.2, -0.03], M.black, 0.008, hinge);
    wallSign('Aft stair sign', [cx, y0 + 2.2, zf - 0.04], [0.66, 0.17], signTexture('CREW ONLY', { size: 74 }), Math.PI);
    remark(door, 'Try the crew door', [null, line], 'rattle');
    lockable(id, cx - dw, cx + dw, zf - 0.04, zf + 0.04, level, () => { hinge.rotation.y = Math.PI * 0.55; door.userData.kind = null; });
    locks.push(LOCKS[id]);
  }
  const both = locks.map(l => l.open); // one call opens both doors
  LOCKS.aftStair.open = () => both.forEach(f => f());
}

// Upper deck behind the salon, up to the rear pressure bulkhead: a small galley, two lavatories, then curtained crew berths each
// side of the rear stair shaft (the A380 carries a crew rest module here).
function makeUpperAftZone(wallMat, wood, cove) {
  const cx = AC.x, U = AC.upperY, B = CABIN.back, z0 = CABIN.salonBack, S = CABIN.aftStair, h = UPPER_CEIL - U;
  const grey = material('#b4bac0', 0.45, 0.35), dark = material('#3b3f45', 0.35, 0.3), black = material('#1d2024', 0.5, 0.2), red = material('#c8262a', 0.45, 0.05);
  // Galley bank on the back of the salon wall, facing aft
  const gz = z0 + 0.05, d = 0.66, W = 3.4, zF = gz + d;
  box('Upper aft galley counter', [W, 0.95, d], [cx, U + 0.475, gz + d / 2], grey);
  rbox('Upper aft galley worktop', [W + 0.04, 0.045, d + 0.03], [cx, U + 0.97, gz + d / 2 + 0.01], dark, 0.01);
  box('Upper aft galley cabinet', [W, h - 1.62, d - 0.14], [cx, U + 1.62 + (h - 1.62) / 2, gz + (d - 0.14) / 2], grey);
  box('Upper aft galley light', [W - 0.4, 0.014, 0.04], [cx, U + 1.61, zF - 0.24], serviceLightMat, { cast: false });
  for (let i = 0; i < 6; i++) {
    const x = cx - W / 2 + (i + 0.5) * W / 6;
    rbox('Upper aft trolley face', [W / 6 - 0.05, 0.86, 0.022], [x, U + 0.47, zF + 0.008], cabinMat.bin, 0.01);
    box('Upper aft trolley latch', [0.1, 0.035, 0.02], [x, U + 0.82, zF + 0.022], red, { cast: false });
    rbox('Upper aft cabinet door', [W / 6 - 0.05, h - 1.72, 0.022], [x, U + 1.62 + (h - 1.62) / 2, zF - 0.135], cabinMat.bin, 0.008);
    box('Upper aft cabinet latch', [0.09, 0.03, 0.02], [x, U + 1.75, zF - 0.12], M.chrome, { cast: false });
  }
  for (const x of [-1.2, 1.2]) {
    rbox('Upper aft oven', [0.52, 0.5, 0.42], [cx + x, U + 1.245, gz + 0.24], grey, 0.015);
    box('Upper aft oven door', [0.42, 0.34, 0.02], [cx + x, U + 1.24, gz + 0.455], black, { cast: false });
  }
  rbox('Upper aft brewer', [0.6, 0.46, 0.36], [cx, U + 1.225, gz + 0.2], black, 0.015);
  for (const x of [-0.16, 0.16]) addGalleyCarafe(cx + x, U + 1.0, gz + 0.46, material('#3d2214', 0.16, 0.1));
  block(cx - W / 2, cx + W / 2, z0, zF, ...UPPER);
  // Lavatories, one each side
  bathroom(-1, 17.05, 19.25, U, { lock: 'lavUpperPort', inner: 1.35, height: h - 0.02 });
  bathroom(1, 17.05, 19.25, U, { lock: 'lavUpperStarboard', inner: 1.35, height: h - 0.02 });
  // Crew berths: two tiers behind curtains on each side, and lockers across the back
  const bz0 = S.z - 1.1, bz1 = B - 0.46, bl = bz1 - bz0, bm = (bz0 + bz1) / 2;
  const drape = cabinMat.curtain, folds = new THREE.PlaneGeometry(bl - 0.16, 0.86, 72, 1), p = folds.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, 0.022 * Math.sin(p.getX(i) * 34));
  folds.computeVertexNormals();
  for (const s of [-1, 1]) {
    const xi = cx + s * 2.4, side = s < 0 ? [cx - 4.15, xi] : [xi, cx + 4.15];
    for (const z of [bz0, bz1]) curvedCrossWall(z, ...side, U, h, wallMat, UPPER, 'Crew berth end');
    for (const [y, hh] of [[0.17, 0.34], [1.27, 0.12], [2.26, h - 2.18]]) box('Crew berth rail', [0.07, hh, bl], [xi, U + y, bm], y > 2 ? wallMat : wood, { cast: false });
    for (const y of [0.78, 1.77]) {
      const c = mesh(folds, drape, [xi + s * 0.05, U + y, bm], 'Crew berth curtain'); c.rotation.y = -s * Math.PI / 2;
      box('Crew berth lamp', [0.02, 0.03, 0.14], [xi - s * 0.04, U + y + 0.47, bz0 + 0.3], cabinMat.warmLight, { cast: false });
    }
    remark(box('Crew berth front', [0.02, 2.1, bl - 0.1], [xi + s * 0.09, U + 1.1, bm], drape, { cast: false }), 'Look at the crew berth', [null, 'Crew berths. The curtains are drawn.'], 'cloth');
    block(...side, bz0, bz1, ...UPPER);
    box('Upper aft ceiling cove', [0.12, 0.022, 4.6], [cx + s * 1.0, UPPER_CEIL - 0.041, 17.7], cove, { cast: false });
    box('Upper aft ceiling light', [0.16, 0.022, 3.2], [cx + s * 1.85, UPPER_CEIL - 0.041, 21.9], cabinMat.warmLight, { cast: false });
  }
  const lz = B - 0.2, LW = 4.7;
  box('Upper aft lockers', [LW, h, 0.36], [cx, U + h / 2, lz], grey);
  for (let i = 0; i < 6; i++) rbox('Upper aft locker door', [LW / 6 - 0.05, 2.0, 0.02], [cx - LW / 2 + (i + 0.5) * LW / 6, U + 1.08, lz - 0.185], cabinMat.bin, 0.008);
  block(cx - 4, cx + 4, lz - 0.2, B, ...UPPER);
  for (const z of [17, 20.6]) { const l = new THREE.PointLight('#ffe2b4', 2.2, 8.0, 2); l.position.set(cx + (z > 20 ? 1.9 : 0), UPPER_CEIL - 0.5, z - (z > 20 ? 0.9 : 0)); world.add(l); CABIN_LIGHTS.push(l); }
  { const l = new THREE.PointLight('#dfe9ff', 5, 9, 2); l.position.set(cx, MAIN_CEIL - 0.25, 19.6); world.add(l); CABIN_LIGHTS.push(l); } // main deck crew area below
}

// The lounge's glowing parts (coves, bar glow, lamps): their own materials, because the mood lighting recolours them (puzzle 7)
const LOUNGE_GLOW = [['cove', '#fff4dc', '#ffd99c', 1.05], ['bar', '#ffe5ba', '#ffbc63', 1.35], ['lamp', '#fff5df', '#ffd48a', 1.45]].map(([id, c, e, i]) => {
  const m = material(c, 0.35, 0, e, i); m.userData.live = true; return { id, m, colour: m.emissive.clone(), i };
});
const loungeGlow = id => LOUNGE_GLOW.find(g => g.id === id).m;
function makeUpperDeck() {
  const cx = AC.x, U = AC.upperY, B = CABIN.back, S = CABIN.stair, CS = CABIN.crewStair, front = CABIN.upperFront, half = 4.05;
  const h = UPPER_CEIL - U;
  // Floor slab (also the main deck ceiling), with both the central and port crew stairwells left open
  const slab = (x0, x1, z0, z1) => {
    box('Deck slab', [x1 - x0, 0.3, z1 - z0], [(x0 + x1) / 2, U - 0.15, (z0 + z1) / 2], cabinMat.bin, { cast: false });
    box('Upper carpet', [x1 - x0, 0.01, z1 - z0], [(x0 + x1) / 2, U + 0.005, (z0 + z1) / 2], cabinMat.upperCarpet, { cast: false });
  };
  slab(cx - half, cx + half, CABIN.front, CS.z0);
  slab(cx - half, cx + CS.x0, CS.z0, CS.z1);
  slab(cx + CS.x1, cx + half, CS.z0, CS.z1);
  slab(cx - half, cx + half, CS.z1, S.z0);
  slab(cx + S.x1 + 0.1, cx + half, S.z0, S.z1); // opening is 0.1 m wider than the flight each side so balustrades clear cleanly
  slab(cx - half, cx + S.x0 - 0.1, S.z0, S.z1);
  const AS = CABIN.aftStair;
  slab(cx - half, cx + half, S.z1, AS.z - AS.half);
  for (const s of [-1, 1]) slab(Math.min(cx + s * AS.half, cx + s * half), Math.max(cx + s * AS.half, cx + s * half), AS.z - AS.half, AS.z + AS.half);
  slab(cx - half, cx + half, AS.z + AS.half, B);

  const deckLightMat = material('#ffffff', 0.3, 0, '#fff6e6', 0.9);
  box('Main deck light', [0.3, 0.02, S.z0 - CABIN.cockpitWall - 0.6], [cx, U - 0.31, (S.z0 + CABIN.cockpitWall) / 2], deckLightMat, { cast: false });
  box('Main deck light', [0.3, 0.02, CABIN.salonBack - S.z1 - 0.6], [cx, U - 0.31, (CABIN.salonBack + S.z1) / 2], deckLightMat, { cast: false });

  // Shared luxury A380 palette
  const pearlMat = material('#eef1f5', 0.3, 0.05);
  const creamWall = material('#ece6da', 0.6, 0.03); creamWall.side = THREE.DoubleSide; PANELLED.add(creamWall);
  const darkWalnut = material('#3c2618', 0.42, 0.06);
  const chrome = material('#d6dce2', 0.2, 0.88);
  const iceLed = new THREE.MeshStandardMaterial({ color: '#d8f2ff', emissive: '#62c4ff', emissiveIntensity: 1.5, roughness: 0.25 });
  const amberLed = new THREE.MeshStandardMaterial({ color: '#ffe5ba', emissive: '#ffbc63', emissiveIntensity: 1.35, roughness: 0.3 });
  const goldCove = new THREE.MeshStandardMaterial({ color: '#fff4dc', emissive: '#ffd99c', emissiveIntensity: 1.05, roughness: 0.32 });
  const frostedMat = new THREE.MeshPhysicalMaterial({ color: '#f5efe2', emissive: '#ffe9c4', emissiveIntensity: 0.35, roughness: 0.35, transparent: true, opacity: 0.82 });
  const runnerMat = material('#241c33', 0.95, 0.0);
  const darkMarble = material('#2c2a29', 0.2, 0.1);
  const lampShade = material('#fff5df', 0.45, 0, '#ffd48a', 1.45);
  const suitArtMat = material('#1f2c42', 0.45, 0.2);

  // Outer forward bulkhead & closed-off port Crew Rest room (untouched)
  curvedCrossWall(front, cx - 4.15, cx + 4.15, U, 2.5, cabinMat.wall, UPPER, 'Upper deck front wall');
  bulkheadAbove(front, U, material('#e8eae6', 0.7, 0), 'Upper deck front bulkhead');
  makeCrewRest();

  // Ceiling slab (tailored segmented architectural lighting per zone below)
  const ceilW = 2 * skinX(UPPER_CEIL) - 0.05;
  box('Upper ceiling', [ceilW, 0.06, B - front], [cx, UPPER_CEIL, (B + front) / 2], cabinMat.bin, { cast: false });
  for (const s of [-1, 1]) {
    box('Upper side cove LED', [0.055, 0.015, B - (-22.9) - 0.8], [cx + s * (ceilW / 2 - 0.16), UPPER_CEIL - 0.036, (B + -22.9) / 2], goldCove, { cast: false });
  }

  // Helper: symmetrical contoured bulkhead archway with walnut pilasters, brass trim & optional sign
  const makeArchway = (z, openHalf, label, opts = {}) => {
    const hdrY = U + (opts.hdrH || 2.08), hdrH = UPPER_CEIL - hdrY;
    for (const s of [-1, 1]) {
      const inner = cx + s * openHalf;
      const x0 = s < 0 ? (opts.outerLim ? cx - opts.outerLim : cx - 4.15) : inner;
      const x1 = s < 0 ? inner : (opts.outerLim ? cx + opts.outerLim : cx + 4.15);
      curvedCrossWall(z, x0, x1, U, h, creamWall, UPPER, `${label || 'Zone'} bulkhead`);
      // Vertical walnut pilaster & brushed-brass inner edge trim framing the portal
      rbox('Arch pilaster', [0.12, hdrY - U, 0.16], [inner + s * 0.04, (U + hdrY) / 2, z], darkWalnut, 0.015);
      box('Arch brass edge', [0.022, hdrY - U, 0.175], [inner, (U + hdrY) / 2, z], M.brass, { cast: false });
      box('Arch baseboard', [Math.max(0.08, Math.abs(x1 - x0) - 0.3), 0.09, 0.11], [(x0 + x1) / 2, U + 0.045, z], M.brass, { cast: false });
    }
    if (hdrH > 0.04) {
      box('Arch header', [openHalf * 2 + 0.08, hdrH, 0.14], [cx, hdrY + hdrH / 2, z], darkWalnut);
      box('Arch header trim', [openHalf * 2 + 0.14, 0.025, 0.165], [cx, hdrY, z], M.brass, { cast: false });
      if (label) {
        const tex = signTexture(label, { bg: '#261b14', color: '#f3d58e', size: 62 });
        wallSign(`${label} sign fwd`, [cx, hdrY + hdrH / 2, z - 0.074], [Math.min(1.5, openHalf * 1.4), Math.min(0.24, hdrH * 0.72)], tex, Math.PI);
        wallSign(`${label} sign aft`, [cx, hdrY + hdrH / 2, z + 0.074], [Math.min(1.5, openHalf * 1.4), Math.min(0.24, hdrH * 0.72)], tex, 0);
      }
    }
  };

  // Helper: warm brass architectural wall sconce
  const addSconce = (x, y, z, rotY = 0) => {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rotY; g.name = 'Wall sconce'; world.add(g);
    rbox('Sconce plate', [0.09, 0.24, 0.02], [0, 0, 0.01], M.brass, 0.008, g);
    cylinder('Sconce shade', 0.038, 0.048, 0.16, [0, 0.02, 0.055], lampShade, 14, g);
    cylinder('Sconce cap', 0.042, 0.042, 0.015, [0, 0.105, 0.055], M.brass, 14, g);
  };

  // =========================================================================
  // ZONE A — Symmetrical Forward Landing & Grand Stair Atrium (-22.90 .. -15.7)
  // =========================================================================
  // Match the closed port Crew Rest wall (z = -22.90) with a symmetrical contoured starboard wall,
  // centering the 1.44 m flight-deck corridor strictly on the aircraft centreline.
  curvedCrossWall(-22.90, cx + 0.72, cx + 4.15, U, h, creamWall, UPPER, 'Forward atrium wall');
  for (const s of [-1, 1]) {
    const px = cx + s * 0.72;
    rbox('Atrium corridor pilaster', [0.12, 2.12, 0.16], [px + s * 0.04, U + 1.06, -22.90], darkWalnut, 0.015);
    box('Atrium brass trim', [0.022, 2.12, 0.175], [px, U + 1.06, -22.90], M.brass, { cast: false });
    // Symmetrical fluted walnut art panel & sconce flanking the centered flight-deck archway
    const artX = cx + s * 2.05;
    rbox('Atrium feature frame', [1.46, 1.32, 0.04], [artX, U + 1.30, -22.84], darkWalnut, 0.02);
    box('Atrium feature backing', [1.34, 1.20, 0.025], [artX, U + 1.30, -22.82], suitArtMat, { cast: false });
    for (let k = -2; k <= 2; k++) box('Atrium brass rib', [0.014, 1.06, 0.032], [artX + k * 0.24, U + 1.30, -22.81], M.brass, { cast: false });
    box('Atrium feature glow', [1.34, 0.025, 0.03], [artX, U + 0.71, -22.81], amberLed, { cast: false });
    addSconce(artX - s * 0.90, U + 1.48, -22.84, 0);
  }
  box('Atrium corridor header', [1.52, UPPER_CEIL - (U + 2.12), 0.14], [cx, (U + 2.12 + UPPER_CEIL) / 2, -22.90], darkWalnut);
  wallSign('Flight deck header sign', [cx, U + 2.24, -22.82], [1.18, 0.19], signTexture('FLIGHT DECK  ·  CREW ONLY', { bg: '#221b16', color: '#f3d58e', size: 50 }), 0);

  // Sculpted A380 pearl-white stairwell surround balustrade with ice-blue skirt & brushed-chrome rails (step off aft)
  const railZ1 = S.z1 - 0.85, railLen = railZ1 - S.z0, railZm = (S.z0 + railZ1) / 2;
  for (const s of [-1, 1]) {
    const rx = cx + (s < 0 ? S.x0 - 0.14 : S.x1 + 0.14);
    rbox('Stairwell pearl skirt', [0.075, 0.22, railLen + 0.04], [rx, U + 0.11, railZm], pearlMat, 0.015);
    box('Stairwell ice LED', [0.022, 0.018, railLen - 0.06], [rx - s * 0.032, U + 0.215, railZm], iceLed, { cast: false });
    box('Stairwell glass', [0.022, 0.76, railLen - 0.02], [rx, U + 0.61, railZm], cabinMat.glassRail, { cast: false });
    cylinder('Stairwell handrail', 0.026, 0.026, railLen + 0.06, [rx, U + 1.01, railZm], chrome, 12).rotation.x = Math.PI / 2;
    for (const pz of [S.z0 - 0.02, railZ1]) cylinder('Stairwell post', 0.03, 0.034, 1.02, [rx, U + 0.51, pz], chrome, 14);
  }
  rbox('Stairwell front skirt', [S.x1 - S.x0 + 0.34, 0.22, 0.075], [cx + (S.x0 + S.x1) / 2, U + 0.11, S.z0 - 0.02], pearlMat, 0.015);
  box('Stairwell front LED', [S.x1 - S.x0 + 0.24, 0.018, 0.022], [cx + (S.x0 + S.x1) / 2, U + 0.215, S.z0 + 0.012], iceLed, { cast: false });
  box('Stairwell front glass', [S.x1 - S.x0 + 0.28, 0.76, 0.022], [cx + (S.x0 + S.x1) / 2, U + 0.61, S.z0 - 0.02], cabinMat.glassRail, { cast: false });
  cylinder('Stairwell front handrail', 0.026, 0.026, S.x1 - S.x0 + 0.30, [cx + (S.x0 + S.x1) / 2, U + 1.01, S.z0 - 0.02], chrome, 12).rotation.z = Math.PI / 2;
  block(cx + S.x0 - 0.18, cx + S.x1 + 0.18, S.z0 - 0.06, railZ1, ...UPPER);

  // Sculpted multi-tier oval ice-blue backlit ceiling dome framing the grand stair arrival (matching A380 reference)
  const atriumZm = (S.z0 + S.z1) / 2;
  const domeOuter = new THREE.Shape().absellipse(0, 0, 1.72, 2.50, 0, Math.PI * 2, false, 0);
  domeOuter.holes.push(new THREE.Path().absellipse(0, 0, 1.18, 1.98, 0, Math.PI * 2, true, 0));
  const domeGeo = new THREE.ExtrudeGeometry(domeOuter, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 3, curveSegments: 44 });
  domeGeo.rotateX(Math.PI / 2);
  mesh(domeGeo, pearlMat, [cx, UPPER_CEIL - 0.02, atriumZm], 'Atrium ceiling dome').castShadow = false;
  const domeGlow = new THREE.Shape().absellipse(0, 0, 1.24, 2.04, 0, Math.PI * 2, false, 0);
  domeGlow.holes.push(new THREE.Path().absellipse(0, 0, 1.12, 1.92, 0, Math.PI * 2, true, 0));
  const domeGlowGeo = new THREE.ShapeGeometry(domeGlow, 44);
  domeGlowGeo.rotateX(Math.PI / 2);
  const dg = mesh(domeGlowGeo, iceLed, [cx, UPPER_CEIL - 0.09, atriumZm], 'Atrium ice-blue halo');
  dg.material.side = THREE.DoubleSide; dg.castShadow = false;
  const atriumLight = new THREE.PointLight('#a6dbff', 2.4, 8.5, 2);
  atriumLight.position.set(cx, UPPER_CEIL - 0.55, atriumZm); world.add(atriumLight); CABIN_LIGHTS.push(atriumLight);

  // Contoured archway into the Onboard Lounge & Sky Bar (z = -15.7, 0.40 m clear of windows -16.1 / -15.3)
  makeArchway(-15.7, 1.48, 'SKY BAR  ·  LOUNGE');

  // =========================================================================
  // ZONE B — Symmetrical Onboard Lounge & Centered Horseshoe Sky Bar (-15.7 .. -10.1)
  // =========================================================================
  const barZ0 = -13.95, barZ1 = -11.95, barMid = (barZ0 + barZ1) / 2, barHalfW = 0.72;
  // Sculpted horseshoe-rounded front island counter centered directly on cx (1.44 m wide, both aisles symmetrical!)
  const barShape = new THREE.Shape();
  barShape.moveTo(-barHalfW, -1.0);
  barShape.lineTo(barHalfW, -1.0);
  barShape.lineTo(barHalfW, 0.28);
  barShape.absarc(0, 0.28, barHalfW, 0, Math.PI, false);
  barShape.closePath();
  const barGeo = new THREE.ExtrudeGeometry(barShape, { depth: 1.03, bevelEnabled: false, curveSegments: 28 });
  barGeo.rotateX(-Math.PI / 2); // rounded horseshoe bow faces forward (-Z) to greet guests arriving from the stairs
  mesh(barGeo, darkWalnut, [cx, U, barMid], 'Sky Bar counter');

  // Overhanging marble horseshoe countertop
  const topShape = new THREE.Shape();
  const topW = barHalfW + 0.11;
  topShape.moveTo(-topW, -1.06);
  topShape.lineTo(topW, -1.06);
  topShape.lineTo(topW, 0.28);
  topShape.absarc(0, 0.28, topW, 0, Math.PI, false);
  topShape.closePath();
  const topGeo = new THREE.ExtrudeGeometry(topShape, { depth: 0.055, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 3, curveSegments: 28 });
  topGeo.rotateX(-Math.PI / 2);
  mesh(topGeo, cabinMat.marble, [cx, U + 1.03, barMid], 'Sky Bar marble top');

  // Amber glowing toe-kick cove & brass vertical fluted slats curving around the bar front
  const kickShape = new THREE.Shape();
  const kickW = barHalfW + 0.015;
  kickShape.moveTo(-kickW, -0.96); kickShape.lineTo(kickW, -0.96); kickShape.lineTo(kickW, 0.28);
  kickShape.absarc(0, 0.28, kickW, 0, Math.PI, false); kickShape.closePath();
  const kickGeo = new THREE.ExtrudeGeometry(kickShape, { depth: 0.055, bevelEnabled: false, curveSegments: 24 });
  kickGeo.rotateX(-Math.PI / 2);
  mesh(kickGeo, loungeGlow('bar'), [cx, U + 0.02, barMid], 'Sky Bar toe kick').castShadow = false;
  for (let i = 0; i <= 14; i++) {
    const a = Math.PI * (i / 14);
    const rx = Math.cos(a) * (barHalfW + 0.012), rz = barMid - 0.28 - Math.sin(a) * (barHalfW + 0.012);
    box('Bar brass slat', [0.016, 0.88, 0.016], [cx + rx, U + 0.56, rz], M.brass, { cast: false });
  }
  for (const s of [-1, 1]) {
    for (let z = barMid - 0.12; z <= barMid + 0.92; z += 0.26) box('Bar brass slat', [0.016, 0.88, 0.016], [cx + s * (barHalfW + 0.012), U + 0.56, z], M.brass, { cast: false });
    cylinder('Bar side footrail', 0.018, 0.018, 1.24, [cx + s * (barHalfW + 0.16), U + 0.24, barMid + 0.34], M.brass, 12).rotation.x = Math.PI / 2;
  }
  block(cx - barHalfW, cx + barHalfW, barZ0, barZ1, ...UPPER);

  // Low tiered backlit crystal & bottle centerpiece (keeps grand sightlines open straight down the upper deck!)
  rbox('Bar bottle plinth', [0.54, 0.16, 0.96], [cx, U + 1.175, barMid + 0.18], darkMarble, 0.02);
  box('Bar bottle glow', [0.46, 0.02, 0.88], [cx, U + 1.26, barMid + 0.18], loungeGlow('bar'), { cast: false });
  rbox('Bar upper riser', [0.28, 0.20, 0.62], [cx, U + 1.36, barMid + 0.18], darkWalnut, 0.02);
  box('Bar upper glow', [0.22, 0.018, 0.56], [cx, U + 1.468, barMid + 0.18], loungeGlow('bar'), { cast: false });
  const bottleColors = ['#3f7a45', '#7a2f22', '#c9a25a', '#2f5a8c', '#b8862b', '#5a2f6e'];
  let bIdx = 0;
  for (const bx of [-0.14, 0.14]) for (let bz = -0.34; bz <= 0.34; bz += 0.17) {
    cylinder('Bar bottle', 0.036, 0.042, 0.24, [cx + bx, U + 1.39, barMid + 0.18 + bz], new THREE.MeshStandardMaterial({ color: bottleColors[bIdx++ % 6], roughness: 0.14, transparent: true, opacity: 0.88 }), 10);
  }
  for (const bz of [-0.18, 0, 0.18]) {
    cylinder('Bar reserve bottle', 0.04, 0.044, 0.26, [cx, U + 1.60, barMid + 0.18 + bz], new THREE.MeshStandardMaterial({ color: bottleColors[bIdx++ % 6], roughness: 0.14, transparent: true, opacity: 0.9 }), 10);
  }

  // Symmetrical bar stools (3 port + 3 starboard) tucked neatly around the horseshoe bar flanks
  for (const s of [-1, 1]) for (const sz of [barMid - 0.52, barMid + 0.12, barMid + 0.72]) {
    const sx = cx + s * (barHalfW + 0.46);
    cylinder('Bar stool base', 0.18, 0.20, 0.026, [sx, U + 0.013, sz], M.brass, 20);
    cylinder('Bar stool footrest', 0.14, 0.14, 0.016, [sx, U + 0.26, sz], M.brass, 16);
    cylinder('Bar stool post', 0.025, 0.025, 0.74, [sx, U + 0.39, sz], M.brass, 12);
    cylinder('Bar stool seat', 0.19, 0.19, 0.068, [sx, U + 0.78, sz], cabinMat.leather, 22);
    rbox('Bar stool low back', [0.06, 0.20, 0.30], [sx + s * 0.15, U + 0.90, sz], cabinMat.leather, 0.025);
  }

  // (the Light List, the lighting panels and the Sky Chart are puzzle 7: see story/skyBarScene.js)
  // Floating brass ring chandelier + warm champagne circular ceiling dome centering the Sky Bar lounge
  const chand = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.028, 12, 48), M.brass);
  chand.rotation.x = Math.PI / 2; chand.position.set(cx, U + 2.02, barMid); chand.name = 'Lounge chandelier'; world.add(chand);
  const chandGlow = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.015, 8, 48), loungeGlow('lamp'));
  chandGlow.rotation.x = Math.PI / 2; chandGlow.position.set(cx, U + 1.995, barMid); world.add(chandGlow);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    box('Chandelier cable', [0.008, UPPER_CEIL - (U + 2.02), 0.008], [cx + Math.cos(a) * 0.95, (U + 2.02 + UPPER_CEIL) / 2, barMid + Math.sin(a) * 0.95], M.brass, { cast: false });
  }
  const barRingOuter = new THREE.Shape().absellipse(0, 0, 1.85, 2.25, 0, Math.PI * 2, false, 0);
  barRingOuter.holes.push(new THREE.Path().absellipse(0, 0, 1.56, 1.96, 0, Math.PI * 2, true, 0));
  const barRingGeo = new THREE.ShapeGeometry(barRingOuter, 44); barRingGeo.rotateX(Math.PI / 2);
  const br = mesh(barRingGeo, loungeGlow('cove'), [cx, UPPER_CEIL - 0.04, barMid], 'Lounge ceiling cove');
  br.material.side = THREE.DoubleSide; br.castShadow = false;
  const loungeLight = new THREE.PointLight('#ffdfae', 2.8, 9.5, 2);
  loungeLight.position.set(cx, U + 2.15, barMid); world.add(loungeLight); CABIN_LIGHTS.push(loungeLight);
  for (const s of [-1, 1]) { const l = new THREE.PointLight('#ffdfae', 1.3, 6, 2); l.position.set(cx + s * 2.3, U + 1.95, -11.3); world.add(l); CABIN_LIGHTS.push(l); }

  // Symmetrical mirrored cream & leather lounge banquette alcoves along BOTH port & starboard windows (backs below U+0.95 window sill!)
  const bqZ0 = -15.05, bqZ1 = -10.85, bqLen = bqZ1 - bqZ0, bqZm = (bqZ0 + bqZ1) / 2;
  for (const s of [-1, 1]) {
    const bqX = cx + s * (skinX(U + 0.5) - 0.42);
    rbox('Lounge banquette base', [0.64, 0.20, bqLen], [bqX, U + 0.10, bqZm], darkWalnut, 0.03);
    rbox('Lounge banquette seat', [0.66, 0.24, bqLen], [bqX, U + 0.32, bqZm], cabinMat.leather, 0.07);
    rbox('Lounge banquette back', [0.16, 0.48, bqLen], [bqX + s * 0.28, U + 0.66, bqZm], cabinMat.leather, 0.05);
    for (const ez of [bqZ0 - 0.04, bqZ1 + 0.04]) rbox('Banquette arm bolster', [0.68, 0.68, 0.10], [bqX, U + 0.34, ez], darkWalnut, 0.025);
    block(Math.min(bqX - 0.36, cx + s * 4.1), Math.max(bqX + 0.36, cx + s * 4.1), bqZ0 - 0.1, bqZ1 + 0.1, ...UPPER);
    for (const tz of [bqZm - 1.4, bqZm, bqZm + 1.4]) {
      const tx = cx + s * 2.56;
      cylinder('Lounge table base', 0.18, 0.21, 0.025, [tx, U + 0.0125, tz], M.brass, 20);
      cylinder('Lounge table stem', 0.038, 0.038, 0.52, [tx, U + 0.27, tz], M.brass, 12);
      cylinder('Lounge table top', 0.28, 0.28, 0.038, [tx, U + 0.54, tz], cabinMat.marble, 24);
      cylinder('Table lamp base', 0.045, 0.055, 0.02, [tx + s * 0.08, U + 0.57, tz], M.brass, 14);
      cylinder('Table lamp shade', 0.058, 0.072, 0.13, [tx + s * 0.08, U + 0.66, tz], loungeGlow('lamp'), 16);
      block(tx - 0.28, tx + 0.28, tz - 0.28, tz + 0.28, ...UPPER);
    }
  }

  // =========================================================================
  // ZONE C — Symmetrical Spa & Shower Suite Gallery (-10.1 .. -6.9)
  // =========================================================================
  makeArchway(-10.1, 1.85, 'SPA  ·  SHOWER SUITES', { outerLim: 1.85 });
  bathroom(-1, -10.1, -6.9, U, { shower: true, label: 'SPA · SHOWER' });
  bathroom(1, -10.1, -6.9, U, { label: 'SPA · POWDER ROOM' });
  for (const s of [-1, 1]) {
    // Decorative walnut doorway pilasters framing each spa door, plus forward marble towel console (aft wall kept completely clear so the outward-swinging spa door tucks flat with zero overlap)
    const wallFace = cx + s * 1.81;
    for (const pz of [-9.02, -7.98]) {
      rbox('Spa door pilaster', [0.04, 2.08, 0.10], [wallFace - s * 0.01, U + 1.04, pz], darkWalnut, 0.01);
    }
    const cz = -9.58;
    rbox('Spa towel console', [0.28, 0.72, 0.56], [wallFace - s * 0.16, U + 0.36, cz], darkWalnut, 0.02);
    rbox('Spa console top', [0.30, 0.04, 0.60], [wallFace - s * 0.16, U + 0.74, cz], cabinMat.marble, 0.01);
    addSconce(wallFace - s * 0.04, U + 1.48, cz, s < 0 ? Math.PI / 2 : -Math.PI / 2);
    for (let t = 0; t < 2; t++) cylinder('Spa rolled towel', 0.042, 0.042, 0.22, [wallFace - s * 0.16, U + 0.80, cz - 0.06 + t * 0.11], pearlMat, 12).rotation.z = Math.PI / 2;
    block(Math.min(wallFace, wallFace - s * 0.30), Math.max(wallFace, wallFace - s * 0.30), cz - 0.30, cz + 0.30, ...UPPER);
    // High wall sconce above the 2.0 m open door height so the aft wall stays warmly lit without clipping the door leaf
    addSconce(wallFace - s * 0.04, U + 2.14, -7.45, s < 0 ? Math.PI / 2 : -Math.PI / 2);
  }
  box('Spa gallery ceiling light', [0.46, 0.022, 2.4], [cx, UPPER_CEIL - 0.032, -8.5], goldCove, { cast: false });
  const spaLight = new THREE.PointLight('#ffe8c4', 1.8, 6.5, 2);
  spaLight.position.set(cx, UPPER_CEIL - 0.45, -8.5); world.add(spaLight); CABIN_LIGHTS.push(spaLight);

  // Transition archway into First Class Private Suites (z = -6.9, connects neatly onto Spa aft walls at |lx| = 1.85)
  makeArchway(-6.9, 0.90, 'FIRST CLASS SUITES', { outerLim: 1.85 });

  // =========================================================================
  // ZONE D — 10 Enclosed First Class Private Suites (-6.9 .. +9.9)
  // Every transverse bulkhead (-2.9, 0.3, 3.5, 6.7, 9.9) sits 0.40 m clear of every window!
  // =========================================================================
  const suiteDivs = [-6.9, -2.9, 0.3, 3.5, 6.7, 9.9];
  const hallHalf = 0.90;
  const suiteRedLed = material('#3a0d0d', 0.3, 0, '#ff3030', 1.8);
  const suiteGreenLed = material('#123018', 0.3, 0, '#3dff85', 1.7);
  // Subtle dark carpet center runner bordered by inlaid brass strips down the entire suite corridor
  box('Suite hall runner', [1.46, 0.014, 16.8], [cx, U + 0.007, 1.5], runnerMat, { cast: false });
  for (const s of [-1, 1]) box('Suite hall brass inlay', [0.026, 0.015, 16.8], [cx + s * 0.74, U + 0.0075, 1.5], M.brass, { cast: false });

  for (let i = 0; i < suiteDivs.length - 1; i++) {
    const z0 = suiteDivs[i], z1 = suiteDivs[i + 1], zm = (z0 + z1) / 2, suiteLen = z1 - z0;
    const rowNum = i + 1;
    // Full-height contoured transverse divider wall behind each suite pair (0.40 m clear of WINDOW_Z)
    if (z1 < 9.9) {
      for (const s of [-1, 1]) {
        const wx0 = s < 0 ? cx - 4.15 : cx + hallHalf;
        const wx1 = s < 0 ? cx - hallHalf : cx + 4.15;
        curvedCrossWall(z1, wx0, wx1, U, h, creamWall, UPPER, `Suite ${rowNum} divider`);
        rbox('Corridor divider pilaster', [0.10, h, 0.14], [cx + s * (hallHalf + 0.04), U + h / 2, z1], darkWalnut, 0.012);
      }
      box('Corridor ceiling beam', [hallHalf * 2 + 0.08, 0.12, 0.14], [cx, UPPER_CEIL - 0.09, z1], darkWalnut, { cast: false });
    }
    // Corridor warm ceiling light coffer per suite bay
    box('Suite hall light', [0.36, 0.02, suiteLen - 0.8], [cx, UPPER_CEIL - 0.032, zm], goldCove, { cast: false });
    const bayLight = new THREE.PointLight('#ffe5bc', 1.45, 6.2, 2);
    bayLight.position.set(cx, UPPER_CEIL - 0.45, zm); world.add(bayLight); CABIN_LIGHTS.push(bayLight);

    // Build symmetrical Port (A) and Starboard (K) private walk-in suites
    for (const s of [-1, 1]) {
      const code = `${rowNum}${s < 0 ? 'A' : 'K'}`;
      const wx = cx + s * hallHalf;
      const doorHalf = 0.48, dz0 = zm - doorHalf, dz1 = zm + doorHalf;
      const hallRot = s < 0 ? Math.PI / 2 : -Math.PI / 2;

      // Inner corridor privacy wall with lockable sliding pocket door (starts closed until later unlocked)
      sideWallWithDoor(wx, z0, z1, dz0, dz1, U, h, creamWall, UPPER, `Suite ${code} wall`);
      // Luminous frosted transom strip along top of corridor wall + dark walnut base/trim rails
      box('Suite transom header', [0.09, 0.34, suiteLen], [wx, U + 2.20, zm], darkWalnut, { cast: false });
      box('Suite transom frost', [0.10, 0.22, suiteLen - 0.28], [wx, U + 2.20, zm], frostedMat, { cast: false });
      box('Suite door lintel', [0.11, 0.06, doorHalf * 2 + 0.12], [wx, U + 2.04, zm], darkWalnut, { cast: false });
      box('Suite door brass trim', [0.12, 0.022, doorHalf * 2 + 0.14], [wx, U + 2.01, zm], M.brass, { cast: false });
      for (const pz of [dz0, dz1]) {
        rbox('Suite door jamb', [0.10, 2.04, 0.06], [wx, U + 1.02, pz], darkWalnut, 0.01);
        box('Suite door brass jamb', [0.11, 2.02, 0.018], [wx, U + 1.01, pz + (pz === dz0 ? 0.032 : -0.032)], M.brass, { cast: false });
      }
      // Overhead pocket rail & floor brass guide track inside the suite wall
      const railLen = (z1 - dz0) - 0.06;
      box('Suite door rail', [0.05, 0.032, railLen], [wx + s * 0.06, U + 2.02, dz0 + railLen / 2], M.brass, { cast: false });
      box('Suite door floor track', [0.028, 0.008, doorHalf * 2 + 0.04], [wx + s * 0.06, U + 0.006, zm], M.brass, { cast: false });
      // Animated sliding suite door (walnut panel, vertical brass inlays, frosted privacy window, dual flush pulls)
      const slideG = new THREE.Group();
      slideG.name = `Suite ${code} sliding door`;
      slideG.position.set(wx + s * 0.06, U, zm);
      slideG.userData.noBatch = true;
      world.add(slideG);
      const sDoorLeaf = rbox(`Suite ${code} door`, [0.042, 2.0, 0.98], [0, 1.01, 0], darkWalnut, 0.008, slideG);
      box('Suite door glass frame', [0.048, 0.48, 0.46], [0, 1.48, 0], M.brass, { parent: slideG, cast: false });
      box('Suite door glass', [0.052, 0.42, 0.40], [0, 1.48, 0], frostedMat, { parent: slideG, cast: false });
      for (const rz of [-0.30, 0.30]) {
        box('Suite door inlay', [0.046, 1.88, 0.014], [0, 1.01, rz], M.brass, { parent: slideG, cast: false });
      }
      for (const f of [-1, 1]) {
        // a flush brass pull: a long plate with a dark finger well and a keyhole below
        rbox('Suite door pull', [0.008, 0.26, 0.05], [f * 0.0225, 1.02, -0.4], M.brass, 0.0035, slideG);
        rbox('Suite door pull well', [0.004, 0.15, 0.024], [f * 0.0262, 1.05, -0.4], PM.black, 0.0015, slideG); rbox('Suite door pull lip', [0.012, 0.15, 0.007], [f * 0.029, 1.05, -0.387], PM.brass, 0.003, slideG);
        cylinder('Suite door keyhole', 0.009, 0.009, 0.004, [f * 0.0265, 0.925, -0.4], PM.black, 14, slideG).rotation.z = Math.PI / 2;
      }
      // a card reader: black glass in a brass frame with a slim status light
      rbox('Suite reader frame', [0.018, 0.15, 0.094], [wx - s * 0.05, U + 1.43, dz0 - 0.28], M.brass, 0.007); rbox('Suite reader', [0.022, 0.134, 0.078], [wx - s * 0.052, U + 1.43, dz0 - 0.28], PM.black, 0.008);
      const lockDot = box(`Suite ${code} lock LED`, [0.004, 0.006, 0.044], [wx - s * 0.0635, U + 1.478, dz0 - 0.28], suiteRedLed, { cast: false });
      lockDot.userData.noBatch = true;
      const slideState = { group: slideG, z: zm, target: zm, openZ: zm + 0.99, open: false, door: sDoorLeaf, led: lockDot };
      SUITE_SLIDES.push(slideState);
      remark(sDoorLeaf, `Try Suite ${code} door`, [null, 'Locked. This private suite is reserved.'], 'rattle');
      lockable(`suite${code}`, wx - 0.08, wx + 0.08, dz0, dz1, UPPER, () => {
        slideState.open = true;
        slideState.target = slideState.openZ;
        sDoorLeaf.userData.kind = null;
        lockDot.material = suiteGreenLed;
      });
      // Glowing suite plaque & warm brass corridor sconce flanking the entry
      wallSign(`Suite ${code} plaque`, [wx - s * 0.055, U + 1.62, dz0 - 0.28], [0.34, 0.14], signTexture(`SUITE ${code}`, { bg: '#221a14', color: '#f3d58e', size: 68 }), hallRot);
      addSconce(wx - s * 0.045, U + 1.56, dz1 + 0.28, hallRot);

      // Inside Suite: plush armchair facing forward toward private wall-mounted cinema IFE TV
      const seatX = cx + s * 2.48, seatZ = zm + 0.44;
      // Backlit walnut headboard feature panel behind armchair
      rbox('Suite headboard', [1.42, 1.48, 0.04], [seatX, U + 0.88, z1 - 0.08], darkWalnut, 0.02);
      for (let r = -2; r <= 2; r++) box('Suite headboard rib', [0.016, 1.32, 0.05], [seatX + r * 0.26, U + 0.88, z1 - 0.07], M.brass, { cast: false });
      box('Suite headboard LED', [1.34, 0.025, 0.045], [seatX, U + 1.60, z1 - 0.07], amberLed, { cast: false });

      cabinSeat(seatX, seatZ, true, `Suite ${code} armchair`, U, cabinMat.leather);
      block(seatX - 0.42, seatX + 0.42, seatZ - 0.42, seatZ + 0.42, ...UPPER);

      // Matching quilted leather ottoman / legrest directly across from the seat
      const ottZ = zm - 0.62;
      rbox(`Suite ${code} ottoman base`, [0.64, 0.28, 0.42], [seatX, U + 0.14, ottZ], darkWalnut, 0.03);
      rbox(`Suite ${code} ottoman pad`, [0.66, 0.12, 0.44], [seatX, U + 0.34, ottZ], cabinMat.leather, 0.04);
      block(seatX - 0.34, seatX + 0.34, ottZ - 0.24, ottZ + 0.24, ...UPPER);

      // Low walnut & marble window credenza (U + 0.72, strictly below U + 0.95 windows!) + warm suite lamp
      const credOut = cx + s * (skinX(U + 0.45) - 0.04), credIn = cx + s * 3.30, credXm = (credOut + credIn) / 2;
      rbox(`Suite ${code} credenza`, [Math.abs(credOut - credIn), 0.70, suiteLen - 0.24], [credXm, U + 0.35, zm], darkWalnut, 0.02);
      rbox(`Suite ${code} credenza top`, [Math.abs(credOut - credIn) + 0.04, 0.038, suiteLen - 0.20], [credXm - s * 0.01, U + 0.72, zm], cabinMat.marble, 0.01);
      cylinder('Suite lamp base', 0.055, 0.068, 0.024, [credXm - s * 0.05, U + 0.75, zm + 0.52], M.brass, 14);
      cylinder('Suite lamp stem', 0.014, 0.014, 0.22, [credXm - s * 0.05, U + 0.87, zm + 0.52], M.brass, 10);
      cylinder('Suite lamp shade', 0.085, 0.11, 0.14, [credXm - s * 0.05, U + 1.00, zm + 0.52], lampShade, 16);
      cylinder('Suite porcelain cup', 0.034, 0.028, 0.072, [credXm - s * 0.06, U + 0.775, zm - 0.18], cabinMat.porcelain, 14);
      block(Math.min(credIn, credOut), Math.max(credIn, credOut), z0 + 0.1, z1 - 0.1, ...UPPER);

      // Large framed wall-mounted IFE Cinema TV on forward divider wall directly facing the armchair
      rbox(`Suite ${code} TV bezel`, [1.06, 0.62, 0.038], [seatX, U + 1.48, z0 + 0.065], M.black, 0.018);
      const tvTex = screenTexture(`SUITE ${code}`, [{ text: 'First Class Private Suite', size: 32 }, { text: 'Welcome aboard V-AIR', size: 28 }], { titleSize: 64 });
      wallSign(`Suite ${code} TV`, [seatX, U + 1.48, z0 + 0.088], [0.96, 0.54], tvTex, 0);
      box('Suite ceiling cove', [0.88, 0.018, 1.35], [seatX, UPPER_CEIL - 0.034, zm], goldCove, { cast: false });
    }
  }

  // Exit archway into Aft VIP Observation Salon (z = 9.9, 0.40 m clear of windows 9.5 / 10.3)
  makeArchway(9.9, 0.90, 'PRIVATE SALON');

  // =========================================================================
  // ZONE E — Symmetrical Aft VIP Observation Salon (+9.9 .. +15.0)
  // =========================================================================
  const salonZm = 12.25;
  for (const s of [-1, 1]) {
    const sofaX = cx + s * 2.68;
    rbox('Salon loveseat base', [0.76, 0.20, 2.25], [sofaX, U + 0.10, salonZm], darkWalnut, 0.03);
    rbox('Salon loveseat seat', [0.78, 0.24, 2.20], [sofaX, U + 0.32, salonZm], cabinMat.leather, 0.07);
    rbox('Salon loveseat back', [0.18, 0.50, 2.20], [sofaX + s * 0.32, U + 0.68, salonZm], cabinMat.leather, 0.05);
    for (const az of [salonZm - 1.12, salonZm + 1.12]) rbox('Salon loveseat arm', [0.78, 0.62, 0.12], [sofaX, U + 0.32, az], darkWalnut, 0.025);
    block(sofaX - 0.44, sofaX + 0.44, salonZm - 1.2, salonZm + 1.2, ...UPPER);
    // Brass standing floor lamps flanking the salon corners
    for (const lz of [10.65, 13.85]) {
      const lx = cx + s * 3.05;
      cylinder('Salon floor lamp base', 0.14, 0.16, 0.03, [lx, U + 0.015, lz], M.brass, 16);
      cylinder('Salon floor lamp pole', 0.018, 0.018, 1.48, [lx, U + 0.76, lz], M.brass, 10);
      cylinder('Salon floor lamp shade', 0.14, 0.18, 0.24, [lx, U + 1.56, lz], lampShade, 18);
    }
  }
  // Centered oval marble & brass salon coffee table
  cylinder('Salon coffee base', 0.38, 0.44, 0.03, [cx, U + 0.015, salonZm], M.brass, 28);
  cylinder('Salon coffee plinth', 0.12, 0.14, 0.44, [cx, U + 0.24, salonZm], darkWalnut, 20);
  const ct = cylinder('Salon coffee top', 0.68, 0.68, 0.045, [cx, U + 0.48, salonZm], cabinMat.marble, 32);
  ct.scale.set(0.72, 1, 1.32);
  block(cx - 0.50, cx + 0.50, salonZm - 0.90, salonZm + 0.90, ...UPPER);

  // Contoured upper-deck aft bulkhead wall (z = 15.0) with backlit walnut & brass triptych centerpiece
  // The wall stands clear of the cabin sides, so a doorway each side leads aft to the galley, lavatories and crew berths.
  const SB = CABIN.salonBack;
  curvedCrossWall(SB, cx - 1.75, cx + 1.75, U, h, creamWall, UPPER, 'Salon aft wall');
  for (const s of [-1, 1]) {
    curvedCrossWall(SB, s < 0 ? cx - 4.15 : cx + 1.75, s < 0 ? cx - 1.75 : cx + 4.15, U + 2.08, h - 2.08, creamWall, [U + 2.08, 6.5], 'Salon doorway header');
    box('Salon doorway jamb', [0.06, 2.08, 0.13], [cx + s * 1.78, U + 1.04, SB], darkWalnut, { cast: false });
    box('Salon doorway lintel', [1.75, 0.05, 0.13], [cx + s * 2.65, U + 2.08, SB], darkWalnut, { cast: false });
  }
  aftRoom('aftUpper', () => makeUpperAftZone(creamWall, darkWalnut, goldCove));
  rbox('Salon art frame', [3.20, 1.38, 0.05], [cx, U + 1.28, SB - 0.08], darkWalnut, 0.025);
  for (const ax of [-1.02, 0, 1.02]) {
    box('Salon art panel', [0.88, 1.16, 0.025], [cx + ax, U + 1.28, SB - 0.095], suitArtMat, { cast: false });
    box('Salon art horizon', [0.76, 0.06, 0.03], [cx + ax, U + 1.18 + (ax === 0 ? 0.08 : 0), SB - 0.105], M.brass, { cast: false });
  }
  box('Salon art backlight', [3.08, 0.03, 0.04], [cx, U + 0.60, SB - 0.085], amberLed, { cast: false });
  box('Salon ceiling cove', [0.64, 0.022, 3.2], [cx, UPPER_CEIL - 0.032, salonZm], goldCove, { cast: false });
  const salonLight = new THREE.PointLight('#ffe2b4', 2.2, 8.0, 2);
  salonLight.position.set(cx, UPPER_CEIL - 0.5, salonZm); world.add(salonLight); CABIN_LIGHTS.push(salonLight);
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
  const tab = rbox('Shade pull tab', tabHex ? [WIN.w + 0.02, 0.06, 0.022] : [0.12, 0.028, 0.022], [0, 0, 0.016], material(tabHex || '#c9c4b8', 0.5, 0, tabHex || '#000000', tabHex ? 0.25 : 0), 0.0095, g); tab.castShadow = false;
  if (tabHex) { // a coloured dot sticker above key windows, so they stand out down the cabin
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.045, 24), new THREE.MeshBasicMaterial({ color: tabHex })); dot.position.set(0, WIN.h / 2 + 0.1, 0.02); dot.name = 'Window colour sticker'; g.add(dot);
  }
  // Drawn as instances (see drawWindows): these meshes stay only so the window can be aimed at
  for (const o of tabHex ? [pane, shade] : [pane, shade, tab]) o.layers.set(AIM_LAYER);
  const s = { group: g, shade, tab, open, t: open ? 1 : 0, side, z, key: !!tabHex, i: shades.length };
  g.userData.kind = 'window'; g.userData.shade = s;
  updateShade(s); shades.push(s);
  return s;
}
function updateShade(s) {
  const k = 1 - 0.88 * s.t;
  s.shade.scale.y = k; s.tab.position.y = SHADE_H / 2 - SHADE_H * k + 0.02;
  if (windowDraw) windowDraw.place(s);
  s.group.userData.label = s.open ? 'Look outside' : 'Raise the shade';
}
// Every pane, shade and plain pull tab in three draw calls instead of over two hundred
let windowDraw = null;
function drawWindows() {
  const n = shades.length, m4 = new THREE.Matrix4(), parts = { pane: new THREE.InstancedMesh(windowPaneGeo, paneInMat, n), shade: new THREE.InstancedMesh(shadeGeo, shadeMat, n), tab: new THREE.InstancedMesh(new RoundedBoxGeometry(0.12, 0.028, 0.022, 3, 0.0095), material('#c9c4b8', 0.5, 0), n) };
  const put = (inst, i, s, child) => { child.updateMatrix(); inst.setMatrixAt(i, m4.multiplyMatrices(s.group.matrix, child.matrix)); inst.instanceMatrix.needsUpdate = true; };
  for (const [k, inst] of Object.entries(parts)) { inst.name = `Cabin window ${k}s`; inst.raycast = () => {}; inst.receiveShadow = k !== 'pane'; inst.userData.noBatch = inst.userData.noSettle = true; world.add(inst); AIRCRAFT_PARTS.push(inst); }
  windowDraw = { place(s) { put(parts.shade, s.i, s, s.shade); if (!s.key) put(parts.tab, s.i, s, s.tab); } };
  for (const s of shades) {
    s.group.updateMatrix(); put(parts.pane, s.i, s, s.group.getObjectByName('Window pane')); windowDraw.place(s);
    if (s.key) parts.tab.setMatrixAt(s.i, m4.makeScale(0, 0, 0)); // the six coloured tabs draw themselves
  }
  for (const inst of Object.values(parts)) inst.computeBoundingSphere();
}
function toggleShade(s) { s.open = !s.open; updateShade(s); }
// Looking out of a window: the view moves right up to the glass (mouse still looks around), so whatever is
// parked outside is in plain sight. E, Esc or a movement key steps back to where you were.
let peering = null;
function startPeer(s) {
  const p = s.group.position, out = Math.sign(p.x - AC.x);
  peering = { shade: s, pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov };
  camera.fov = 40; camera.updateProjectionMatrix(); // a narrower view frames just the vehicle parked outside this window
  camera.position.set(p.x - out * 0.18, p.y + 0.03, p.z);
  const key = KEY_VIEWS.find(k => k.side === s.side && Math.abs(k.z - s.z) < 0.05);
  if (key && !flight) { // only this window's vehicle is out there while you look: the other clue vehicles are out of shot
    peering.hidden = [...KEY_VIEWS.filter(k => k !== key).map(k => k.obj), waitingVan].filter(o => o.visible);
    for (const o of peering.hidden) o.visible = false;
    camera.lookAt(key.at);
  } else camera.lookAt(toWorldFromCabin(new THREE.Vector3(p.x + out * 10, p.y - (flight ? 1.2 : 2.6), p.z)));
}
function endPeer() {
  if (!peering) return;
  for (const o of peering.hidden || []) o.visible = true;
  camera.position.copy(peering.pos); camera.quaternion.copy(peering.quat); camera.fov = peering.fov; camera.updateProjectionMatrix(); peering = null;
}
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
// Paint each dial picture from the real apron vehicle: render it cleanly side-on into a crisp dark-framed card
// (samples: 0 to avoid WebGL2 MSAA readPixels artifacts) so the bin lock matches what you see out the window.
function paintDialSnapshots() {
  const size = 512, rt = new THREE.WebGLRenderTarget(size, size, { samples: 0 });
  const tmp = new THREE.Scene(); tmp.environment = scene.environment; tmp.environmentIntensity = 0.85;
  tmp.add(new THREE.HemisphereLight('#f5f8fc', '#78808a', 2.0));
  const key = new THREE.DirectionalLight('#fff2dc', 2.3); key.position.set(5, 9, 10); tmp.add(key);
  const rim = new THREE.DirectionalLight('#b9d0f0', 0.9); rim.position.set(-7, 5, -6); tmp.add(rim);
  const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 200);
  const pixels = new Uint8Array(size * size * 4);
  const shots = {};
  for (const name of PICTURES) {
    const src = world.getObjectByName(`Apron ${name}`);
    if (!src) continue;
    const c = name === 'baggage cart' ? buildGroundVehicle('baggage cart single', { covered: true, seed: 3 }) : src.clone();
    c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.scale.setScalar(1); tmp.add(c);
    const box3 = new THREE.Box3().setFromObject(c), mid = box3.getCenter(new THREE.Vector3()), dim = box3.getSize(new THREE.Vector3());
    const yaw = name === 'traffic cone' ? 0.95 : 0.28, across = dim.x * Math.cos(yaw) + dim.z * Math.sin(yaw);
    const span = Math.max(across, dim.y) * 0.60, dist = span / Math.tan(THREE.MathUtils.degToRad(14));
    cam.position.set(mid.x + dist * Math.sin(yaw), mid.y + dist * 0.16, mid.z + dist * Math.cos(yaw)); cam.lookAt(mid);
    renderer.setRenderTarget(rt); renderer.setClearColor('#e7ecf1', 1); renderer.clear(); renderer.render(tmp, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, size, size, pixels);
    const cv = document.createElement('canvas'); cv.width = cv.height = size;
    const img = cv.getContext('2d').createImageData(size, size);
    for (let y = 0; y < size; y++) img.data.set(pixels.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);
    cv.getContext('2d').putImageData(img, 0, 0);
    shots[name] = cv; tmp.remove(c);
  }
  renderer.setRenderTarget(null); renderer.setClearColor('#000000', 0); rt.dispose();
  DIALS.forEach((d, i) => PICTURES.forEach((p, v) => {
    const t = dialTextures[i][v], cv = t.image, g = cv.getContext('2d'), w = cv.width, h = cv.height;
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#182230'; g.beginPath(); g.roundRect(0, 0, w, h, 26); g.fill();
    g.strokeStyle = '#3c4d63'; g.lineWidth = 6; g.beginPath(); g.roundRect(3, 3, w - 6, h - 6, 24); g.stroke();
    // Recessed light screen showing the actual GSE model
    g.fillStyle = '#e7ecf1'; g.beginPath(); g.roundRect(14, 14, w - 28, h - 68, 14); g.fill();
    if (shots[p]) {
      g.save(); g.beginPath(); g.roundRect(14, 14, w - 28, h - 68, 14); g.clip();
      g.drawImage(shots[p], 18, 8, w - 36, w - 36);
      g.restore();
    } else drawPicture(g, p, w / 2, h / 2 - 12, 130);
    // Small numbered badge top-left
    g.fillStyle = '#182230'; g.beginPath(); g.roundRect(20, 20, 44, 40, 8); g.fill();
    g.fillStyle = '#f3b234'; g.font = '800 28px "DM Mono", Consolas, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(d.label, 42, 41);
    // Clean bottom caption strip
    g.fillStyle = '#dce6f2'; g.font = '700 22px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(p.toUpperCase(), w / 2, h - 28);
    t.needsUpdate = true;
  }));
}
function binEnterTexture() {
  return canvasTexture((g, w, h) => {
    g.fillStyle = '#182230'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f3b234'; g.beginPath(); g.roundRect(10, 12, w - 20, h - 24, 18); g.fill();
    g.strokeStyle = '#ffd978'; g.lineWidth = 4; g.beginPath(); g.roundRect(14, 16, w - 28, h - 32, 15); g.stroke();
    g.fillStyle = '#132136'; g.font = '800 50px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ENTER', w / 2, h / 2 + 2);
  }, 256, 180);
}
// Short synthesized tones: the cabin ding and button beeps
let audioCtx = null;
// Small procedural sounds for remarks: a locked handle rattling, a murmured voice, a curtain brushed aside
function noiseBurst(dur, gain, freq, q = 1, delay = 0) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const n = Math.ceil(audioCtx.sampleRate * dur), buf = audioCtx.createBuffer(1, n, audioCtx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
    const src = audioCtx.createBufferSource(), f = audioCtx.createBiquadFilter(), g = audioCtx.createGain(), t0 = audioCtx.currentTime + delay;
    src.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.value = gain;
    src.connect(f); f.connect(g); g.connect(audioCtx.destination); src.start(t0);
  } catch { /* audio is optional */ }
}
function playRattle() { for (let i = 0; i < 3; i++) noiseBurst(0.07, 0.5, 900 + i * 120, 4, i * 0.09); }
function playCloth() { noiseBurst(0.35, 0.25, 2400, 0.6); }
function playVoice() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator(), f = audioCtx.createBiquadFilter(), g = audioCtx.createGain(), t0 = audioCtx.currentTime;
    o.type = 'sawtooth'; f.type = 'lowpass'; f.frequency.value = 700; o.connect(f); f.connect(g); g.connect(audioCtx.destination);
    g.gain.setValueAtTime(0, t0);
    for (let i = 0; i < 7; i++) { const t = t0 + i * 0.13; o.frequency.setValueAtTime(190 + Math.random() * 60, t); g.gain.linearRampToValueAtTime(0.035, t + 0.03); g.gain.linearRampToValueAtTime(0.008, t + 0.11); }
    g.gain.linearRampToValueAtTime(0, t0 + 0.95); o.start(t0); o.stop(t0 + 1);
  } catch { /* audio is optional */ }
}
function playTone(freqs, dur = 0.6, gain = 0.18) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    freqs.forEach((f, i) => {
      const o = audioCtx.createOscillator(), gn = audioCtx.createGain(), t0 = audioCtx.currentTime + i * dur * 0.55;
      o.type = 'sine'; o.frequency.value = f; o.connect(gn); gn.connect(audioCtx.destination);
      gn.gain.setValueAtTime(0, t0); gn.gain.linearRampToValueAtTime(gain, t0 + 0.02); gn.gain.exponentialRampToValueAtTime(0.0005, t0 + dur * 1.6);
      o.start(t0); o.stop(t0 + dur * 1.7);
    });
  } catch (e) { /* audio not available */ }
}
const ding = () => playTone([1175, 880], 0.7, 0.2);
// A frightened cabin, some way off: a few voices, each a wavering tone through a mouth-shaped filter
function playScreams(n = 3, gain = 1) {
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    const t0 = audioCtx.currentTime;
    for (let i = 0; i < n; i++) {
      const at = t0 + i * 0.35 + Math.random() * 0.5, len = 0.7 + Math.random() * 0.8, f = 480 + Math.random() * 420;
      const o = audioCtx.createOscillator(), wob = audioCtx.createOscillator(), wg = audioCtx.createGain(), mouth = audioCtx.createBiquadFilter(), far = audioCtx.createBiquadFilter(), g = audioCtx.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 0.8, at); o.frequency.linearRampToValueAtTime(f * 1.25, at + len * 0.25); o.frequency.linearRampToValueAtTime(f * 0.75, at + len);
      wob.frequency.value = 6 + Math.random() * 4; wg.gain.value = 22; wob.connect(wg).connect(o.frequency);
      mouth.type = 'bandpass'; mouth.frequency.value = 1150 + Math.random() * 500; mouth.Q.value = 2.2; far.type = 'lowpass'; far.frequency.value = 1700;
      g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(0.045 * gain, at + 0.09); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      o.connect(mouth).connect(far).connect(g).connect(audioCtx.destination); o.start(at); wob.start(at); o.stop(at + len); wob.stop(at + len);
    }
  } catch (err) { /* no sound: the captions carry it */ }
}
function binPlateTexture(open, text) {
  return canvasTexture((g, w, h) => {
    g.fillStyle = text ? '#68161a' : '#162030'; g.fillRect(0, 0, w, h);
    const accent = open ? '#64e5c8' : (text ? '#ff9f94' : '#f3b234');
    // Status LED strip left side
    g.fillStyle = accent; g.beginPath(); g.roundRect(18, 18, 14, h - 36, 7); g.fill();
    // Crisp lock icon
    g.strokeStyle = accent; g.lineWidth = 9;
    g.beginPath(); g.arc(82, 48, 16, Math.PI, open ? -0.35 : 0); g.stroke();
    g.fillStyle = accent; g.beginPath(); g.roundRect(58, 48, 48, 38, 6); g.fill();
    g.fillStyle = '#e8eef6'; g.font = `700 ${text ? 42 : 46}px "DM Mono", Consolas, monospace`; g.textBaseline = 'middle';
    g.fillText(text || (open ? 'UNLOCKED · 5D' : 'LOCKED · 5D'), 128, h / 2 + 2);
  }, 640, 108);
}
const BIN = { y0: 1.95, y1: 2.45 }; // overhead bin bottom and top
function makeBinLock(faceX, zc, placardTex) {
  // Hinged rounded overhead bin door matching the neighboring bins' profile, seams, latch bar & row placard.
  const hinge = new THREE.Group(); hinge.position.set(faceX - 0.01, BIN.y1 - 0.01, zc); world.add(hinge);
  hinge.userData.noBatch = true;
  const seamMat = material('#8d939a', 0.6, 0.1);
  const bezelMat = new THREE.MeshStandardMaterial({ color: '#1b2434', roughness: 0.34, metalness: 0.62 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#394659', roughness: 0.32, metalness: 0.72 });
  // Rounded bin door shell aligned cleanly with neighboring bins
  rbox('Bin door 5D', [0.06, 0.48, 0.99], [0.0, -0.24, 0], cabinMat.bin, 0.024, hinge);
  for (const dz of [-0.495, 0.495]) box('Bin 5D seam', [0.012, 0.44, 0.008], [-0.032, -0.24, dz], seamMat, { parent: hinge, cast: false });
  box('Bin 5D hinge line', [0.008, 0.005, 0.94], [-0.032, -0.11, 0], seamMat, { parent: hinge, cast: false });
  // Matching chrome latch handle aligned at the same height as adjacent bin doors
  rbox('Bin 5D latch handle', [0.022, 0.032, 0.2], [-0.038, -0.065, -0.29], M.chrome, 0.009, hinge);
  // Row 5 D placard in the exact same header slot as adjacent rows
  if (placardTex) {
    const pl = wallSign('Row placard', [0, 0, 0], [0.3, 0.1], placardTex, -Math.PI / 2);
    world.remove(pl); hinge.add(pl); pl.position.set(-0.036, -0.065, 0.22);
  }
  // Integrated recessed anodized control bezel across the lower bin face (zero floating rectangles)
  rbox('Bin lock bezel', [0.028, 0.31, 0.94], [-0.028, -0.29, 0], bezelMat, 0.014, hinge);
  rbox('Bin lock top trim', [0.032, 0.012, 0.93], [-0.031, -0.142, 0], rimMat, 0.004, hinge);
  // Integrated status header bar (clickable to inspect the crew lock instruction)
  const plate = plane('Bin lock plate', [-0.046, -0.195, -0.10], [0.48, 0.08], binPlateTexture(false), [0, -Math.PI / 2, 0], hinge);
  plate.material.side = THREE.FrontSide;
  const card = paperTexture('Overhead bin · Row 5 D', [
    { text: 'Four dials, numbered 1 to 4.', size: 44, bold: true },
    { text: 'Crew: set them in ramp service order.', size: 38 },
    { text: 'Please stow all bags before departure.', size: 38 },
  ], { bg: '#f4f6f8', border: '#1d2a44', accent: '#1d2a44', font: '"Segoe UI", Arial, sans-serif' });
  clue(plate, card, 'Read the bin lock', { id: 'binlock', cat: 'Aircraft documents', title: 'Bin lock plate, 5D', where: 'Overhead bin above 5D' });
  // Small engraved label beside status bar
  const sub = plane('Bin lock caption', [-0.046, -0.195, 0.30], [0.24, 0.056], signTexture('RAMP ORDER', { size: 52, bg: '#162030', color: '#9eb1c8' }), [0, -Math.PI / 2, 0], hinge);
  sub.material.side = THREE.FrontSide;
  // Four recessed picture dials framed cleanly inside the anodized bezel
  const dials = DIALS.map((d, i) => {
    const dz = -0.35 + i * 0.175;
    rbox('Dial socket', [0.014, 0.17, 0.165], [-0.038, -0.325, dz], rimMat, 0.008, hinge);
    const m = plane(`Bin dial ${d.label}`, [-0.049, -0.325, dz], [0.15, 0.15], dialTextures[i][dialValues[i]], [0, -Math.PI / 2, 0], hinge);
    m.material.side = THREE.FrontSide;
    m.userData.kind = 'dial'; m.userData.index = i; m.userData.label = `Turn dial ${d.label}`;
    return m;
  });
  // Recessed tactile amber ENTER button matching the bezel height
  rbox('Enter button housing', [0.018, 0.125, 0.16], [-0.039, -0.325, 0.365], rimMat, 0.008, hinge);
  const enter = plane('Bin lock enter', [-0.052, -0.325, 0.365], [0.14, 0.1], binEnterTexture(), [0, -Math.PI / 2, 0], hinge);
  enter.material.side = THREE.FrontSide; enter.userData.kind = 'binEnter'; enter.userData.label = 'Press ENTER on the bin lock';
  // Your briefcase, lying flat, hidden inside the bin until it opens
  const bag = new THREE.Group(); bag.name = 'Your bag in the bin'; world.add(bag);
  const carryOn = LUG.posed('briefcase', { name: 'Your briefcase', color: '#3a2418' }, 'back');
  carryOn.rotation.y = Math.PI / 2; carryOn.position.y = -carryOn.userData.size.y / 2; bag.add(carryOn);
  bag.position.set(faceX + 0.3, BIN.y0 + 0.035 + carryOn.userData.size.y / 2, zc);
  bag.visible = false;
  scene.userData.binLock = { hinge, plate, dials, bag, enter };
}
function turnDial(obj) {
  if (binOpen) return;
  const i = obj.userData.index;
  dialValues[i] = (dialValues[i] + 1) % PICTURES.length;
  obj.material.map = dialTextures[i][dialValues[i]]; obj.material.needsUpdate = true;
}
function pressBinEnter() {
  if (binOpen || stowAnim) return;
  if (checkDials(dialValues)) return openBin();
  // Wrong: the plate flashes TRY AGAIN for a moment
  const { plate } = scene.userData.binLock;
  plate.material.map = binPlateTexture(false, 'TRY AGAIN'); plate.material.needsUpdate = true;
  playTone([220, 180], 0.18);
  setTimeout(() => { if (!binOpen) { plate.material.map = binPlateTexture(false); plate.material.needsUpdate = true; } }, 1400);
}
let stowAnim = null;
function openBin() {
  binOpen = true;
  const { plate, dials, enter, bag } = scene.userData.binLock;
  plate.material.map = binPlateTexture(true); plate.material.needsUpdate = true;
  for (const d of dials) d.userData.kind = null;
  enter.userData.kind = null;
  playTone([660, 990], 0.25, 0.15);
  // Animated: the door swings up, your bag rises from the aisle and slides into the bin, then the door closes
  const inBin = bag.position.clone(), start = inBin.clone().add(new THREE.Vector3(-1.05, -1.05, 0));
  bag.position.copy(start); bag.visible = true;
  stowAnim = { t0: performance.now(), inBin, start };
}
function updateStow(now) {
  if (!stowAnim) return;
  const { hinge, bag } = scene.userData.binLock, k = (now - stowAnim.t0) / 1000;
  const sm = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  hinge.rotation.z = -1.25 * (sm(k / 0.7) - sm((k - 2.9) / 0.7));
  const lift = sm((k - 0.6) / 1.0), slide = sm((k - 1.5) / 1.0);
  bag.position.set(stowAnim.start.x + (stowAnim.inBin.x - stowAnim.start.x) * slide, stowAnim.start.y + (stowAnim.inBin.y - stowAnim.start.y) * lift + Math.sin(lift * Math.PI) * 0.12, stowAnim.inBin.z);
  bag.rotation.z = (1 - lift) * 0.25;
  if (k > 2.6 && !stowAnim.thud) { stowAnim.thud = true; playTone([140], 0.15, 0.25); }
  if (k > 3.7) {
    stowAnim = null; hasHeadphones = true; ding(); showHeldHeadphones();
    showCaption(null, 'You take your headphones from the briefcase. At the back of the bin, something that isn\'t yours: a pair of thin gloves with a bag tag through the strap.', 6000);
    setTimeout(() => keep('gloveTag'), 4800);
  }
}

// Cabin signs: NO SMOKING (always lit) and FASTEN SEAT BELT (lit during take-off). On the bulkhead and above every row.
function cabinSignTexture(beltOn) {
  return canvasTexture((g, w, h) => {
    g.fillStyle = '#1b1f26'; g.fillRect(0, 0, w, h);
    const panel = (x, lit, draw, litBg = '#f7f3e6', litInk = '#1b1f26') => {
      g.fillStyle = lit ? litBg : '#3a3f48'; g.beginPath(); g.roundRect(x + 10, 10, w / 2 - 20, h - 20, 14); g.fill();
      g.save(); g.translate(x + w / 4, h / 2); draw(lit ? litInk : '#5a606a'); g.restore();
    };
    panel(0, true, ink => { // no smoking: cigarette with a red circle and slash
      g.fillStyle = ink; g.fillRect(-46, -8, 70, 16); g.fillStyle = '#c8312a'; g.fillRect(24, -8, 14, 16);
      g.strokeStyle = '#d23a32'; g.lineWidth = 9; g.beginPath(); g.arc(0, 0, 50, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(-35, -35); g.lineTo(35, 35); g.stroke();
    });
    panel(w / 2, beltOn, ink => { // seat belt: two straps and a buckle
      g.strokeStyle = ink; g.lineWidth = 12; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-52, -20); g.lineTo(-14, 8); g.stroke(); g.beginPath(); g.moveTo(52, -20); g.lineTo(14, 8); g.stroke();
      g.fillStyle = ink; g.beginPath(); g.roundRect(-20, -2, 40, 26, 6); g.fill();
      g.fillStyle = beltOn ? '#e2372c' : '#3a3f48'; g.fillRect(-10, 6, 20, 10);
    }, '#e2372c', '#ffffff'); // lit red while the seat belt sign is on
  }, 512, 160);
}
const SIGN_TEX = { on: cabinSignTexture(true), off: cabinSignTexture(false) };
const SIGN_MAT = new THREE.MeshBasicMaterial({ map: SIGN_TEX.off, toneMapped: false }); SIGN_MAT.userData.live = true; // shared by every sign, so they all change together
function cabinSign(pos, rot, size = [0.36, 0.11]) {
  const m = plane('Cabin sign: no smoking / seat belt', pos, size, SIGN_TEX.off, rot);
  m.material = SIGN_MAT; return m;
}
function setSeatbeltSign(on) { SIGN_MAT.map = on ? SIGN_TEX.on : SIGN_TEX.off; }
const AIRCRAFT_PARTS = [];
const READING_LIGHTS = {};
const CABIN_LIGHTS = [], TERMINAL_LIGHTS = [], SUITE_SLIDES = []; // virtual light descriptors pooled into a fixed 6-light rig
const BOARDING_DOOR = { closed: false, close() {} };
function setReadingLight(seat, on) {
  const lens = READING_LIGHTS[seat]; if (!lens) return;
  lens.material.emissiveIntensity = on ? 3 : 0; lens.visible = on;
  if (on) { // a narrow warm cone onto the seat below
    READING_SPOT.position.copy(lens.position); READING_SPOT.target.position.set(lens.position.x, 0, lens.position.z + 0.15);
    lens.parent.add(READING_SPOT, READING_SPOT.target);
  }
  READING_SPOT.intensity = on ? 6 : 0;
}
// The one reading light that shines. It is in the scene from the start, switched off: adding a light during play
// makes the browser rebuild every shader, which freezes the picture.
const READING_SPOT = new THREE.SpotLight('#ffe2a8', 0, 3, 0.42, 0.6, 1.6); scene.add(READING_SPOT, READING_SPOT.target);
function makeCabin() {
  const cabinStart = world.children.length;
  const cx = AC.x, front = CABIN.front, back = CABIN.mainBack, door = AC.doorZ, dh = AC.doorHalf, A = CABIN.aisle;
  // Cabin wall: the inside of the hull, with the window openings, and the reveals joining it to the outer skin
  const wall = mesh(hullGeometry(AC.r - 0.1, front, back, true), cabinMat.shell, [0, 0, 0], 'Cabin wall'); wall.castShadow = false; wall.raycast = () => {};
  mesh(hullReveals(AC.r - 0.1, AC.r), cabinMat.reveal, [0, 0, 0], 'Window reveals').castShadow = false;
  for (const [z, ry] of [[front, 0], [back, Math.PI]]) {
    const disc = mesh(new THREE.CircleGeometry(AC.r - 0.1, 56), cabinMat.wall, [cx, AC.cy, z], 'Cabin bulkhead');
    disc.rotation.y = ry; disc.scale.y = AC.sy;
  }
  box('Cabin floor', [2 * skinX(0), 0.1, back - front], [cx, -0.05, (front + back) / 2], cabinMat.carpet);
  const runnerMat = cabinMat.runner, stripMat = material('#8e9484', 0.4, 0, '#dcebc8', 0.12);
  box('Aisle runner', [1.4, 0.012, -17 - CABIN.cockpitWall], [cx, 0.006, (-17 + CABIN.cockpitWall) / 2], runnerMat, { cast: false });
  for (const s of [-1, 1]) {
    box('Aisle runner', [1.1, 0.012, 30.9], [cx + s * 1.85, 0.006, -1.55], runnerMat, { cast: false });
    for (const e of [-0.52, 0.52]) box('Aisle light strip', [0.025, 0.014, 30.9], [cx + s * 1.85 + e, 0.008, -1.55], stripMat, { cast: false });
  }
  // Both aisles carry on past the rear washrooms (z 14.0 .. 16.3) to the aft galley
  for (const s of [-1, 1]) {
    box('Rear aisle runner', [1.1, 0.012, 2.39], [cx + s * 1.85, 0.006, 15.095], runnerMat, { cast: false });
    for (const e of [-0.52, 0.52]) box('Rear aisle light strip', [0.025, 0.014, 2.39], [cx + s * 1.85 + e, 0.008, 15.095], stripMat, { cast: false });
  }

  makeCockpit();
  makeCrewGalley();
  makeStairs();
  makeCrewStairs();
  makeMidGalley();
  makeMidGalley(14.04, 16.26, ['LAVATORIES  ·  AFT GALLEY']); // the same unit between the rear washrooms
  makeRearGalley(16.35, 18.74); // rear prep galley behind the twin rear washrooms
  aftRoom('aftMain', () => makeAftCrewArea(18.8));
  aftRoom('aftStair', makeAftStairs);
  makeEmergencyExitDoor(-1, EXITS_Z[0], 'EX-1L'); makeEmergencyExitDoor(1, EXITS_Z[0], 'EX-1R');
  makeEmergencyExitDoor(-1, EXITS_Z[1], 'EX-2L'); makeEmergencyExitDoor(1, EXITS_Z[1], 'EX-2R');
  makeEmergencyExitDoor(-1, EXITS_Z[2], 'EX-3L'); makeEmergencyExitDoor(1, EXITS_Z[2], 'EX-3R'); // the last pair, in the aft galley behind the washrooms
  makeUpperDeck();

  // Window bezels on both decks (skipping windows blanked behind enclosed lavatories and Crew Rest)
  const bezels = [], upperPanes = [];
  for (const side of [-1, 1]) for (const z of WINDOW_Z) for (const y of [WIN.mainY, WIN.upperY]) {
    if (!hasWindowAt(side, y > 2, z)) continue;
    bezels.push(hullFrame(AC.r - 0.1, side, y, z, true, 0.012));
    if (y > 2) upperPanes.push(hullFrame(AC.r - 0.1, side, y, z, true, -0.04));
  }
  mergedMesh('Window bezels', windowRingGeo, bezels, cabinMat.bezel).userData.nearestShade = true;
  mergedMesh('Upper window panes', windowPaneGeo, upperPanes, paneInMat);
  const keyWindow = (side, z) => WINDOWS.find(w => w.side === side && Math.abs(keyWindowZ(w.seat) - z) < 0.05);
  WINDOW_Z.forEach((z, i) => {
    for (const side of [-1, 1]) {
      if (!hasWindowAt(side, false, z)) continue;
      const key = keyWindow(side, z);
      const tabHex = key?.tab ? TAB_COLOURS[key.tab] : null;
      // Shades start in a mix of up and down; the ones with a coloured tab start down so the tabs show.
      cabinWindow(side, z, key?.tab ? false : (i * 7 + (side > 0 ? 3 : 0)) % 5 < 3, tabHex);
    }
  });

  // Overhead bins: side bins over the window seats and a centre bin over the middle seats, in both cabins
  const ECO_EDGE = 2.5, ECO_MID = 0.5, BIZ_MID = 1.25, binFaces = [];
  const bin = (x0, x1, z0, z1) => {
    rbox('Overhead bin', [x1 - x0, BIN.y1 - BIN.y0, z1 - z0], [(x0 + x1) / 2, (BIN.y0 + BIN.y1) / 2, (z0 + z1) / 2], cabinMat.bin, 0.08);
    for (const x of [x0, x1]) if (Math.abs(x - cx) < 3) binFaces.push({ x, dir: x === x0 ? -1 : 1, z0, z1 });
    for (const x of [x0, x1]) if (Math.abs(x - cx) < 3) box('Overhead bin lip', [0.04, 0.05, z1 - z0], [x + (x === x0 ? 0.02 : -0.02), BIN.y0 - 0.02, (z0 + z1) / 2], M.darkSteel, { cast: false });
  };
  const wallX = skinX(BIN.y1) - 0.12;
  // The bin above 5D is a real, hollow compartment, so the bag can be seen going in
  const hollowBin = (x0, x1, z0, z1) => {
    const t = 0.03, h = BIN.y1 - BIN.y0, xm = (x0 + x1) / 2, zm = (z0 + z1) / 2, inMat = material('#9aa3ae', 0.85, 0);
    box('Bin 5D floor', [x1 - x0, t, z1 - z0], [xm, BIN.y0 + t / 2, zm], cabinMat.bin, { cast: false });
    box('Bin 5D roof', [x1 - x0, t, z1 - z0], [xm, BIN.y1 - t / 2, zm], cabinMat.bin, { cast: false });
    box('Bin 5D back', [t, h, z1 - z0], [x1 - t / 2, (BIN.y0 + BIN.y1) / 2, zm], inMat, { cast: false });
    for (const z of [z0 + t / 2, z1 - t / 2]) box('Bin 5D divider', [x1 - x0, h, t], [xm, (BIN.y0 + BIN.y1) / 2, z], cabinMat.bin, { cast: false });
    box('Bin 5D lining', [x1 - x0 - 0.04, 0.005, z1 - z0 - 0.04], [xm, BIN.y0 + t + 0.003, zm], inMat, { cast: false });
    box('Overhead bin lip', [0.04, 0.05, z1 - z0], [x0 + 0.02, BIN.y0 - 0.02, zm], M.darkSteel, { cast: false });
  };
  const z5 = CABIN.rowZ(5);
  for (const s of [-1, 1]) {
    if (s < 0) bin(cx - wallX, cx - ECO_EDGE, -17.0, -5.6);
    else { bin(cx + ECO_EDGE, cx + wallX, -17.0, z5 - 0.5); hollowBin(cx + ECO_EDGE, cx + wallX, z5 - 0.5, z5 + 0.5); bin(cx + ECO_EDGE, cx + wallX, z5 + 0.5, -5.6); }
    for (const [z0, z1] of CABIN.ecoBins) bin(s < 0 ? cx - wallX : cx + ECO_EDGE, s < 0 ? cx - ECO_EDGE : cx + wallX, z0, z1);
    box('Side ledge', [0.12, 0.05, 23], [cx + s * (skinX(0.62) - 0.08), 0.62, -6.0], cabinMat.wall, { cast: false });
    box('Aft side ledge', [0.12, 0.05, 2.8], [cx + s * (skinX(0.62) - 0.08), 0.62, 8.35], cabinMat.wall, { cast: false });
  }
  bin(cx - BIZ_MID, cx + BIZ_MID, -17.0, -5.6);
  for (const [z0, z1] of CABIN.ecoBins) bin(cx - ECO_MID, cx + ECO_MID, z0, z1);

  // Cabin architecture detail (merged, a few draw calls): bin doors with seams and latch handles, a warm
  // indirect light cove along the ceiling edge, a wash light under the side bins, ceiling panel joints, and
  // air-return grilles along the foot of the sidewalls.
  {
    const seams = [], latches = [], coves = [], joints = [], grilles = [], m4 = (x, y, z, sx, sy, sz) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
    const unit = new THREE.BoxGeometry(1, 1, 1), handle = new RoundedBoxGeometry(1, 1, 1, 2, 0.3), yMid = (BIN.y0 + BIN.y1) / 2;
    for (const f of binFaces) {
      const len = f.z1 - f.z0, n = Math.max(1, Math.round(len / 1.6)), step = len / n, fx = f.x + f.dir * 0.002;
      for (let i = 0; i <= n; i++) seams.push(m4(fx, yMid, f.z0 + i * step, 0.012, BIN.y1 - BIN.y0 - 0.06, 0.008));
      for (let i = 0; i < n; i++) latches.push(m4(fx + f.dir * 0.008, BIN.y1 - 0.07, f.z0 + (i + 0.5) * step, 0.018, 0.032, 0.2));
      seams.push(m4(fx, BIN.y1 - 0.13, (f.z0 + f.z1) / 2, 0.006, 0.004, len - 0.04)); // shut line along the door's hinge
      coves.push(m4(f.x - f.dir * 0.05, MAIN_CEIL - 0.012, (f.z0 + f.z1) / 2, 0.05, 0.008, len)); // indirect cove on the ceiling, just behind the bin
    }
    const sideZ = [[-17.0, -5.6], ...CABIN.ecoBins];
    for (const s of [-1, 1]) for (const [z0, z1] of sideZ) {
      const x = cx + s * (skinX(BIN.y0) - 0.2);
      coves.push(m4(x, BIN.y0 - 0.012, (z0 + z1) / 2, 0.04, 0.008, z1 - z0)); // wash light down the sidewall from under the bin
      const gx = cx + s * (skinX(0.12) - 0.03);
      for (let z = z0; z < z1 - 0.3; z += 0.34) grilles.push(m4(gx, 0.12, z + 0.15, 0.03, 0.08, 0.28));
    }
    for (let z = -16.2; z < -5.6; z += 1.6) joints.push(m4(cx, MAIN_CEIL - 0.004, z, 2 * ECO_EDGE, 0.006, 0.015));
    for (let z = -1.8; z < 2.95; z += 1.1) joints.push(m4(cx, MAIN_CEIL - 0.004, z, 2 * ECO_EDGE, 0.006, 0.015));
    for (let z = 7.1; z < 12.3; z += 1.1) joints.push(m4(cx, MAIN_CEIL - 0.004, z, 2 * ECO_EDGE, 0.006, 0.015));
    const merged = (name, geo, list, mat) => { if (!list.length) return; const mm = mesh(mergeGeometries(list.map(m => geo.clone().applyMatrix4(m))), mat, [0, 0, 0], name); mm.castShadow = false; mm.raycast = () => {}; return mm; };
    merged('Bin door seams', unit, seams, material('#8d939a', 0.6, 0.1));
    merged('Bin latch handles', handle, latches, M.chrome);
    merged('Cove lights', unit, coves, material('#ffffff', 0.4, 0, '#ffd9a6', 1.6));
    merged('Ceiling panel joints', unit, joints, material('#c9ccc8', 0.7, 0));
    merged('Air return grilles', unit, grilles, material('#3a3f46', 0.8, 0.2));
  }
  // Seats, passengers and row placards, straight from the seat map data
  let seed = 0;
  const binEdge = { A: [null, -ECO_EDGE], BC: [-BIZ_MID, BIZ_MID], D: [ECO_EDGE, null] }; // Business placard faces
  for (const cabin of CABINS) {
    const business = cabin.name === 'Business';
    const xs = business ? CABIN.business : CABIN.economy, half = 0.23;
    // Seat blocks between the aisles: Business A | B C | D, Economy A B | C D E | F G
    const sections = []; let cur = '';
    for (const L of cabin.letters) { cur += L; if (cabin.aisleAfter.includes(L)) { sections.push(cur); cur = ''; } }
    sections.push(cur);
    for (const row of cabin.rows) {
      const z = CABIN.rowZ(row);
      if (business) centrePairConsole(cx, z);
      for (const L of cabin.letters) {
        const lastBizRow = business && row === cabin.rows[cabin.rows.length - 1];
        const seat = business ? cabinPod(cx + xs[L], z, L, `Seat ${row}${L}`, !lastBizRow) : cabinSeat(cx + xs[L], z, false, `Seat ${row}${L}`);
        if (isTaken(cabin, row, L)) {
          const p = seatedPassenger(cx + xs[L], z, business, seed++ * 7 + row);
          if (business) { // sit them in the pod's seat, turned with the pod
            world.remove(p); seat.add(p); p.position.set((L === 'A' || L === 'D' ? 0.16 : 0.08) * (L === 'A' || L === 'B' ? -1 : 1), -0.02, 0.1); p.rotation.y = Math.PI;
          }
        }
        if (`${row}${L}` === ANSWER) { scene.userData.mySeat = seat; seat.userData.kind = 'seat'; seat.userData.label = `Take your seat, ${ANSWER}`; }
        // Each pod blocks on its own
        if (business) { block(cx + xs[L] - 0.55, cx + xs[L] + 0.55, z - 0.3, z + 0.56, ...MAIN); block(cx + xs[L] - 0.55, cx + xs[L] + 0.55, z - 0.5, z - 0.3, ...MAIN); }
      }
      sections.forEach((sec, si) => {
        const label = signTexture(`${row}  ${sec.split('').join(' ')}`, { size: 96 });
        if (business) {
          const [lo, hi] = binEdge[sec];
          // Row 5 D's placard is part of the locked bin door (see makeBinLock)
          if (row === 5 && sec === 'D') { scene.userData.row5Placard = label; return; }
          // Over the centre pair, each aisle's placard names only the seat on that side: B from the left aisle, C from the right
          const side = L => sec.length > 1 ? signTexture(`${row}  ${L}`, { size: 96 }) : label;
          if (lo !== null) wallSign('Row placard', [cx + lo - 0.005, BIN.y1 - 0.12, z], [0.34, 0.13], side(sec[0]), -Math.PI / 2);
          if (hi !== null) wallSign('Row placard', [cx + hi + 0.005, BIN.y1 - 0.12, z], [0.34, 0.13], side(sec[sec.length - 1]), Math.PI / 2);
          return;
        }
        const sx = sec.split('').map(L => xs[L]), lo = Math.min(...sx) - half, hi = Math.max(...sx) + half;
        // Placards sit flat on the bin doors (the bins are narrower than the seat blocks), below the latches
        const faces = [[null, -ECO_EDGE], [-ECO_MID, ECO_MID], [ECO_EDGE, null]][si];
        faces.forEach((x, i) => { if (x !== null) wallSign('Row placard', [cx + x + (i ? 0.012 : -0.012), BIN.y0 + 0.2, z], [0.34, 0.13], label, i ? Math.PI / 2 : -Math.PI / 2); });
        block(cx + lo - (si === 0 ? 1 : 0.02), cx + hi + (si === sections.length - 1 ? 1 : 0.02), z - 0.25, z + 0.28, ...MAIN);
      });
    }
  }

  // ROOM 02: the bin above 5D is locked with four numbered picture dials (see binLock.js).
  makeBinLock(cx + ECO_EDGE, CABIN.rowZ(5), scene.userData.row5Placard);

  // Full-size bathrooms aligned cleanly between windows (mid: -5.3..-2.9, aft: 3.5..5.9).
  bathroom(1, FWD_LAV.z0, FWD_LAV.z1, 0, { lock: 'lavFwdStarboard', inner: FWD_LAV.inner });
  bathroom(-1, -5.3, -2.9, 0, { lock: 'lavMidPort', inner: 2.5 }); bathroom(1, -5.3, -2.9, 0, { lock: 'lavMidStarboard', inner: 2.5 });
  bathroom(-1, 3.5, 5.9, 0, { lock: 'lavAftPort' }); bathroom(1, 3.5, 5.9, 0, { lock: 'lavAftStarboard' });
  // Rear washrooms against the cabin sides, like the middle pair, so both aisles run straight past them to the aft galley
  bathroom(-1, 14.0, 16.3, 0, { lock: 'lavRearPort', inner: 2.5 });
  bathroom(1, 14.0, 16.3, 0, { lock: 'lavRearStarboard', inner: 2.5 });
  // Paired-bathroom split-aisle hallways: two walls with two open frames splitting the port and starboard aisles
  // with a small enclosed hallway in between (mid lavatories and aft lavatories; rear pair stays open to the galley).
  const splitAisleFrames = (z0, z1, lavInner, centerHalf, openMin, openMax, opts = {}) => {
    const h = MAIN_CEIL, doorH = 2.12, zm = (z0 + z1) / 2, len = z1 - z0;
    const frameTrim = cabinMat.barWood;
    if (opts.centerSpine) {
      rbox('Lavatory hall center spine', [centerHalf * 2, h, len], [cx, h / 2, zm], cabinMat.wall, 0.02);
      for (const s of [-1, 1]) for (const ez of [z0, z1]) {
        box('Lavatory hall corner trim', [0.05, h, 0.10], [cx + s * (centerHalf - 0.02), h / 2, ez + (ez === z0 ? 0.04 : -0.04)], frameTrim, { cast: false });
      }
      block(cx - centerHalf, cx + centerHalf, z0, z1, ...MAIN);
      for (const s of [-1, 1]) {
        box('Hallway ceiling light', [0.22, 0.018, len - 0.2], [cx + s * ((centerHalf + lavInner) / 2), h - 0.018, zm], cabinMat.warmLight, { cast: false });
      }
      if (opts.fwdSign) wallSign('Lavatory hall sign', [cx, 2.26, z0 - 0.045], [0.92, 0.19], signTexture(opts.fwdSign, { size: 54 }), Math.PI);
      if (opts.aftSign) wallSign('Lavatory hall sign', [cx, 2.26, z1 + 0.045], [0.92, 0.19], signTexture(opts.aftSign, { size: 54 }), 0);
    }
    for (const [ez, sideLabel] of [[z0, 'fwd'], [z1, 'aft']]) {
      for (const s of [-1, 1]) {
        const innerLim = cx + s * centerHalf, outerLim = cx + s * lavInner;
        const pLo = cx + s * openMin, pHi = cx + s * openMax;
        const aLo = Math.min(innerLim, pLo), aHi = Math.max(innerLim, pLo);
        const bLo = Math.min(pHi, outerLim), bHi = Math.max(pHi, outerLim);
        if (aHi - aLo > 0.02) {
          box(`Hallway frame wall ${sideLabel}`, [aHi - aLo, h, 0.08], [(aLo + aHi) / 2, h / 2, ez], cabinMat.wall);
          block(aLo, aHi, ez - 0.04, ez + 0.04, ...MAIN);
        }
        if (bHi - bLo > 0.02) {
          box(`Hallway frame wall ${sideLabel}`, [bHi - bLo, h, 0.08], [(bLo + bHi) / 2, h / 2, ez], cabinMat.wall);
          block(bLo, bHi, ez - 0.04, ez + 0.04, ...MAIN);
        }
        const fLo = Math.min(pLo, pHi), fHi = Math.max(pLo, pHi), fMid = (fLo + fHi) / 2, fW = fHi - fLo;
        box('Hallway frame header', [fW, h - doorH, 0.08], [fMid, doorH + (h - doorH) / 2, ez], cabinMat.wall);
        box('Hallway frame lintel', [fW + 0.08, 0.055, 0.11], [fMid, doorH, ez], frameTrim, { cast: false });
        box('Hallway frame brass trim', [fW + 0.08, 0.02, 0.12], [fMid, doorH - 0.032, ez], M.brass, { cast: false });
        for (const jx of [fLo, fHi]) {
          rbox('Hallway frame jamb', [0.055, doorH, 0.11], [jx, doorH / 2, ez], frameTrim, 0.008);
        }
      }
    }
  };
  // Mid lavatory pair (z = -5.3 .. -2.9) flanking makeMidGalley: walls sit just clear of the Economy curtain at -2.86
  splitAisleFrames(-5.30, -2.94, 2.5, 0.85, 0.98, 2.36);
  // Rear lavatory pair (z = 14.0 .. 16.3): the same hallways, with the cross-aisle level with the washroom doors
  splitAisleFrames(14.0, 16.26, 2.5, 0.85, 0.98, 2.36);
  // Aft lavatory pair (z = 3.5 .. 5.9): open hallway between the port and starboard washrooms (no center wall)
  box('Hallway ceiling light', [0.36, 0.018, 2.0], [cx, MAIN_CEIL - 0.018, 4.70], cabinMat.warmLight, { cast: false });
  // Business / Economy divide: a lit bulkhead with an EXIT sign, and gold curtains drawn across both aisles.
  // Economy stays closed until the curtains open.
  const curtainZ = -2.86;
  const goldMat = material('#c9a23a', 0.75, 0.05), panelMat2 = material('#d9dcd8', 0.6, 0.05); panelMat2.side = THREE.DoubleSide;
  dress(goldMat, SURFACES.fabric('#b8922f'), { normalScale: 0.8 }); goldMat.userData.tile = 0.2;
  rbox('Divider bulkhead', [2 * ECO_EDGE + 0.1, 0.34, 0.16], [cx, MAIN_CEIL - 0.19, curtainZ], cabinMat.bin, 0.03);
  const exitTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#1a1a1a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ff3b2f'; g.font = '800 84px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('EXIT', w / 2, h / 2 + 4);
  }, 256, 112);
  for (const f of [-1, 1]) {
    const ex = plane('EXIT sign', [cx, MAIN_CEIL - 0.19, curtainZ + f * 0.085], [0.42, 0.18], exitTex, [0, f < 0 ? Math.PI : 0, 0]);
    ex.material.toneMapped = false;
  }
  // Navy fabric curtains drawn shut across both Economy aisles: one continuous pleated drape per aisle (soft folds,
  // gathered under the rail on gliders, a weighted hem and a gold band), with a small sign pinned on
  const curtains = new THREE.Group(); world.add(curtains);
  const curtainLine = [null, 'The curtain is pinned shut. Economy stays closed while Business boards.'];
  const pinTex = signTexture('ECONOMY CLOSED', { size: 70, color: '#f3b234' });
  const fabricTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#1e2c4f'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(255,255,255,${0.025 + 0.02 * ((y / 2) % 2)})`; g.fillRect(0, y, w, 1); } // weave
    for (let x = 0; x < w; x += 3) { g.fillStyle = 'rgba(0,0,0,.05)'; g.fillRect(x, 0, 1, h); }
    g.fillStyle = '#b8902f'; g.fillRect(0, h - 34, w, 8); g.fillStyle = '#16213d'; g.fillRect(0, h - 22, w, 22); // gold band, hem
  }, 256, 512);
  fabricTex.wrapS = THREE.RepeatWrapping; fabricTex.repeat.set(3, 1);
  const fabric = new THREE.MeshStandardMaterial({ map: fabricTex, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    const ac = cx + s * 1.5, e0 = ac - 0.95, e1 = ac + 0.95; // the Economy aisle, between the seat blocks
    const railY = MAIN_CEIL - 0.38, hgt = railY - 0.06, wid = e1 - e0;
    cylinder('Curtain rail', 0.015, 0.015, wid + 0.06, [ac, railY, curtainZ], M.chrome, 8).rotation.z = Math.PI / 2;
    const geo = new THREE.PlaneGeometry(wid, hgt, 96, 24), pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), v = (y + hgt / 2) / hgt; // v: 0 at the hem, 1 at the rail
      const fold = Math.sin((x + wid / 2) / wid * Math.PI * 2 * 11 + Math.sin(v * 3 + x * 2) * 0.6);
      const depth = 0.028 + 0.018 * (1 - v) + 0.01 * Math.sin(x * 7.3);           // folds open up towards the hem
      pos.setZ(i, fold * depth + (1 - v) * (1 - v) * 0.03 * Math.sin(x * 3.1));   // and the hem swings a little
    }
    geo.computeVertexNormals();
    const drape = new THREE.Mesh(geo, fabric); drape.name = 'Economy curtain'; drape.position.set(ac, 0.04 + hgt / 2, curtainZ); drape.receiveShadow = false; curtains.add(drape);
    remark(drape, 'Look at the curtain', curtainLine, 'cloth');
    for (let i = 0; i <= 22; i++) box('Curtain glider', [0.02, 0.03, 0.02], [e0 + wid * i / 22, railY - 0.03, curtainZ], M.darkSteel, { parent: curtains, cast: false });
    plane('Curtain sign', [ac, 1.55, curtainZ - 0.075], [0.5, 0.13], pinTex, [0, Math.PI, 0], curtains);
  }
  curtains.userData.noBatch = true;
  lockable('economy', cx - 4.2, cx + 4.2, curtainZ - 0.06, curtainZ + 0.06, MAIN, () => { curtains.visible = false; });
  // A solid divider between the two curtains, up to the bulkhead
  rbox('Curtain divider wall', [1.1, MAIN_CEIL - 0.36, 0.12], [cx, (MAIN_CEIL - 0.36) / 2, curtainZ], panelMat2, 0.02);
  block(cx - 0.55, cx + 0.55, curtainZ - 0.06, curtainZ + 0.06, ...MAIN);
  curvedCrossWall(back, cx - 4.15, cx + 4.15, 0, MAIN_CEIL, cabinMat.wall, MAIN, 'Main deck aft wall');

  // Entry: a deep cream door lining with blue latch fittings and an assist handle, like a real boarding door
  const liningMat = material('#ece6d6', 0.6, 0.05), latchMat = material('#2f6fd0', 0.4, 0.3);
  const jx = cx + skinX(1.2) - 0.16;
  box('Door lining top', [0.34, 0.16, 2 * dh + 0.24], [jx, 2.38, door], liningMat);
  for (const dz of [-dh - 0.06, dh + 0.06]) {
    box('Door lining side', [0.34, 2.38, 0.12], [jx, 1.19, door + dz], liningMat);
    for (const y of [0.55, 1.25, 1.95]) box('Door latch fitting', [0.12, 0.09, 0.05], [jx - 0.08, y, door + dz - Math.sign(dz) * 0.07], latchMat, { cast: false });
  }
  box('Door sill', [0.4, 0.04, 2 * dh + 0.2], [jx, 0.02, door], M.steel, { cast: false });
  for (const ez of [-0.42, 0, 0.42]) box('Door sill light', [0.024, 0.008, 0.12], [jx - 0.14, 0.042, door + ez], material('#f3b234', 0.4, 0, '#f3b234', 0.65), { cast: false });
  cylinder('Assist handle', 0.018, 0.018, 0.7, [jx - 0.22, 1.35, door + dh + 0.04], M.chrome, 10);
  for (const y of [1.0, 1.7]) box('Assist handle mount', [0.06, 0.03, 0.03], [jx - 0.19, y, door + dh + 0.04], M.chrome, { cast: false });
  // Ceiling light panels over the entry lobby (kept cleanly forward of the open stairwell void)
  for (let z = -24.9; z < CABIN.stair.z0 - 0.6; z += 1.3) lightPanel('Entry ceiling panel', [1.2, 0.02, 0.9], [cx, MAIN_CEIL - 0.02, z]);
  for (let z = CABIN.stair.z0; z < -18.0; z += 1.5) for (const s of [-1, 1]) {
    lightPanel('Lobby side ceiling panel', [0.85, 0.02, 0.95], [cx + s * 1.45, MAIN_CEIL - 0.02, z]);
  }
  { const l = new THREE.PointLight('#dfe9ff', 6, 8, 2); l.position.set(cx + 0.6, MAIN_CEIL - 0.25, -23.5); world.add(l); CABIN_LIGHTS.push(l); } // cool service light by the door and galley
  // Door vestibule: an enclosed bay at the door, with a forward partition (crew jumpseat and monitor) and the
  // Business bulkhead aft, so you step into a small lobby and not straight into the open cabin.
  const panelMat = material('#d9dcd8', 0.6, 0.05), leatherMat = material('#6e7378', 0.7, 0.05), bz = -17.3, fz = -21.3; panelMat.side = THREE.DoubleSide; PANELLED.add(panelMat);
  const wall2 = (z, x0, x1, name) => curvedCrossWall(z, x0, x1, 0, MAIN_CEIL, panelMat, MAIN, name);
  wall2(fz, cx + 2.05, cx + 4.3, 'Vestibule partition');
  box('Partition edge', [0.1, MAIN_CEIL, 0.12], [cx + 2.05, MAIN_CEIL / 2, fz], cabinMat.bin);
  // Business bulkhead across the full width (starboard side was accidentally commented out; now contoured flush to both hull walls)
  wall2(bz, cx - 4.3, cx - 1.85, 'Business bulkhead');
  wall2(bz, cx - 0.95, cx + CABIN.stair.x0 + 0.04, 'Business bulkhead');
  wall2(bz, cx + CABIN.stair.x1 - 0.04, cx + 1.3, 'Business bulkhead');
  wall2(bz, cx + 2.45, cx + 4.3, 'Business bulkhead');
  // Seal the small upper wall strip behind the staircase top riser flush with the underside of the upper deck slab
  box('Business bulkhead stair seal', [CABIN.stair.x1 - CABIN.stair.x0 + 0.24, MAIN_CEIL, 0.14], [cx, MAIN_CEIL / 2, bz + 0.03], panelMat);
  for (const [a, b] of [[-1.85, -0.95], [1.3, 2.45]]) {
    box('Bulkhead header', [b - a, MAIN_CEIL - 2.15, 0.1], [cx + (a + b) / 2, (MAIN_CEIL + 2.15) / 2, bz], panelMat);
    for (const x of [a, b]) box('Bulkhead doorway trim', [0.05, 2.15, 0.12], [cx + x, 1.075, bz], cabinMat.bin, { cast: false });
  }
  wallSign('Business sign', [cx + 3.35, 2.0, bz - 0.055], [0.75, 0.19], signTexture('BUSINESS  1 – 7', { size: 70 }), Math.PI);
  wallSign('Business sign', [cx + 3.35, 2.0, bz + 0.055], [0.75, 0.19], signTexture('EXIT  ·  CREW GALLEY', { size: 60 }), 0);
  // Double crew jumpseat (folded up) with harness straps, storage below and a crew monitor above
  for (const x of [cx + 2.35, cx + 2.95]) {
    rbox('Jumpseat back', [0.5, 0.6, 0.1], [x, 1.3, fz + 0.1], leatherMat, 0.04);
    rbox('Jumpseat headrest', [0.42, 0.2, 0.1], [x, 1.72, fz + 0.1], leatherMat, 0.04);
    rbox('Jumpseat pan (folded)', [0.5, 0.42, 0.12], [x, 0.78, fz + 0.18], leatherMat, 0.04);
    for (const dx of [-0.12, 0.12]) box('Jumpseat harness', [0.05, 0.62, 0.012], [x + dx, 1.25, fz + 0.16], M.darkSteel, { cast: false });
    rbox('Crew stowage', [0.5, 0.5, 0.3], [x, 0.27, fz + 0.2], panelMat, 0.03);
  }
  block(cx + 2.05, cx + 3.25, fz, fz + 0.38, ...MAIN);
  // For take-off the two attendants sit here: the pans fold down and a seated crew member fills each seat
  {
    const js = scene.userData.jumpseats = { folded: [], open: [], crew: [] };
    world.traverse(o => { if (o.name === 'Jumpseat pan (folded)') { o.userData.noBatch = true; js.folded.push(o); } });
    [[cx + 2.35, 'men_Suit', '#e3b896', '#2e1f14'], [cx + 2.95, 'women_Suit', '#8a5a3a', '#17110d']].forEach(([x, model, skin, hair]) => {
      const pan = rbox('Jumpseat pan', [0.5, 0.1, 0.44], [x, 0.5, fz + 0.38], leatherMat, 0.04); pan.visible = false; pan.userData.noBatch = true; js.open.push(pan);
      const c = person({ model, role: 'crew', skin, hair, seated: true }); c.position.set(x, 0, fz + 0.42); c.visible = false; world.add(c); js.crew.push(c);
    });
  }
  rbox('Crew monitor housing', [0.5, 0.36, 0.12], [cx + 2.65, 2.2, fz + 0.08], panelMat, 0.03);
  plane('Crew monitor', [cx + 2.65, 2.21, fz + 0.145], [0.36, 0.24], screenTexture('DOORS', [{ text: '2R  OPEN', color: '#f3b234', size: 50 }], { titleSize: 60 }));
  plane('Crew only label', [cx + 2.65, 0.6, fz + 0.355], [0.3, 0.07], signTexture('Crew only', { size: 80, bg: '#ffffff', color: '#1d2a44' }));
  // Door 2L, across the lobby from the boarding door: contoured pressurized aviation plug door molded to
  // the curved port fuselage wall (skinX(y)) with matching curved gasket, jamb frame, viewport, handle, slide bustle,
  // armed placard, assist handles, and tangent-aligned signage.
  {
    const doorH = 2.22, doorW = 1.32, framePad = 0.11, yBase = 0.04;
    const gasketMat = material('#1f2329', 0.85, 0.05);
    const kickMat = material('#6e7680', 0.38, 0.55);
    const hazardTex = canvasTexture((g, w, h) => {
      g.fillStyle = '#e5ae20'; g.fillRect(0, 0, w, h); g.fillStyle = '#1d2126';
      for (let x = -h; x < w + h; x += 28) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 14, h); g.lineTo(x + 14 + h, 0); g.lineTo(x + h, 0); g.closePath(); g.fill(); }
    }, 256, 64);
    const armTexFor = (name, armed) => canvasTexture((g, w, h) => {
      g.fillStyle = '#f2efe6'; g.fillRect(0, 0, w, h);
      g.fillStyle = armed ? '#b92424' : '#2f7d4f'; g.fillRect(0, 0, w, 46);
      g.fillStyle = '#ffffff'; g.font = '800 28px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(`DOOR ${name} · ${armed ? 'ARMED' : 'DISARMED'}`, w / 2, 24);
      g.fillStyle = '#1d232b'; g.font = '700 20px "Segoe UI", Arial, sans-serif';
      g.fillText(armed ? 'SLIDE / RAFT ATTACHED' : 'SLIDE / RAFT STOWED', w / 2, 74);
      g.font = '600 16px "Segoe UI", Arial, sans-serif'; g.fillStyle = '#4a525d';
      g.fillText(armed ? 'DISARM BEFORE OPENING' : 'ARM BEFORE DEPARTURE', w / 2, 102);
    }, 360, 128);
    const armTex = armTexFor('2L', true);

    // Exact inner-surface curve and tangent tilt along the port fuselage wall
    const wallX = y => cx - skinX(y) + 0.08;
    const hullTilt = y => {
      const eps = 0.01, dx = wallX(y + eps) - wallX(y - eps);
      return -Math.atan2(dx, 2 * eps); // rotation.z so local +Y follows wall tangent (dx, dy) and +X points inward
    };
    // Helper: build a rounded-rect panel curved smoothly along wallX(y) from y0..y0+h
    const curvedPanel = (name, w, h, r, thick, xOff, y0, mat, opts = {}) => {
      const segY = opts.segY ?? 26, segZ = opts.segZ ?? 14;
      const hw = w / 2, hh = h / 2, yc = y0 + hh;
      const clampZ = (z, y) => {
        const dy = Math.abs(y - yc) - (hh - r);
        if (dy <= 0) return z;
        const maxZ = (hw - r) + Math.sqrt(Math.max(0, r * r - dy * dy));
        return Math.max(-maxZ, Math.min(maxZ, z));
      };
      const pos = [], norm = [], idx = [];
      const rowPts = segZ + 1;
      // Front (+x inward) and back (-x hull) curved sheets
      for (let side = 0; side < 2; side++) {
        const off = side === 0 ? xOff + thick : xOff;
        const base = pos.length / 3;
        for (let iy = 0; iy <= segY; iy++) {
          const y = y0 + h * (iy / segY);
          const bx = wallX(y) + off;
          for (let iz = 0; iz <= segZ; iz++) {
            const zRaw = -hw + w * (iz / segZ);
            const z = clampZ(zRaw, y);
            pos.push(bx, y, door + z);
            norm.push(side === 0 ? 1 : -1, 0, 0);
          }
        }
        for (let iy = 0; iy < segY; iy++) {
          for (let iz = 0; iz < segZ; iz++) {
            const a = base + iy * rowPts + iz, b = a + 1, c = a + rowPts, d = c + 1;
            if (side === 0) idx.push(a, d, b, a, c, d);
            else idx.push(a, b, d, a, d, c);
          }
        }
      }
      // Perimeter rim stitching front to back (outward normals)
      const ring = [];
      for (let iz = 0; iz <= segZ; iz++) ring.push([0, iz]);
      for (let iy = 1; iy <= segY; iy++) ring.push([iy, segZ]);
      for (let iz = segZ - 1; iz >= 0; iz--) ring.push([segY, iz]);
      for (let iy = segY - 1; iy >= 0; iy--) ring.push([iy, 0]);
      const backBase = (segY + 1) * rowPts;
      for (let i = 0; i < ring.length - 1; i++) {
        const [ay, az] = ring[i], [by, bz] = ring[i + 1];
        const af = ay * rowPts + az, bf = by * rowPts + bz;
        const ab = backBase + af, bb = backBase + bf;
        idx.push(af, bf, bb, af, bb, ab);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = mesh(g, mat, [0, 0, 0], name, opts.parent);
      if (opts.cast === false) m.castShadow = false;
      return m;
    };
    // Helper: attach a flat fixture flush and tangent to the curved door at height y
    const placeOnDoor = (obj, y, dz, xExtra) => {
      obj.position.set(wallX(y) + xExtra, y, door + dz);
      obj.rotation.z = hullTilt(y);
      return obj;
    };

    // Contoured outer cabin surround frame, pressure gasket, and plug door slab — all molded to skinX(y)
    curvedPanel('Door 2L frame', doorW + 2 * framePad, doorH + framePad + 0.08, 0.2, 0.06, -0.055, 0.0, liningMat, { segY: 28, segZ: 16 });
    curvedPanel('Door 2L gasket', doorW + 0.06, doorH + 0.05, 0.16, 0.075, -0.035, 0.025, gasketMat, { segY: 28, segZ: 16, cast: false });
    // The leaf and everything mounted on it go in one group (world coordinates), so the boarding door opposite can be a mirrored copy
    const leafG = new THREE.Group(); leafG.name = 'Door 2L leaf'; world.add(leafG);
    const leaf2 = curvedPanel('Door 2L', doorW, doorH, 0.14, 0.08, 0.0, yBase, liningMat, { segY: 28, segZ: 16, parent: leafG });
    // Lower brushed stainless kick scuff plate molded to curve
    curvedPanel('Door 2L kick plate', doorW - 0.16, 0.34, 0.04, 0.014, 0.078, yBase + 0.06, kickMat, { segY: 8, segZ: 8, cast: false, parent: leafG });
    // Thick dark aluminum/rubber threshold sill plate with amber escape markers
    box('Door 2L sill', [0.22, 0.032, doorW + 0.22], [wallX(0.02) + 0.02, 0.016, door], M.steel, { cast: false });
    for (const ez of [-0.42, 0, 0.42]) box('Door 2L sill light', [0.024, 0.008, 0.12], [wallX(0.02) + 0.11, 0.034, door + ez], material('#f3b234', 0.4, 0, '#f3b234', 0.65), { cast: false });

    // Authentic recessed rounded viewport window, tangent-aligned to the curved upper door
    {
      const wy = 1.56, wt = hullTilt(wy), wx = wallX(wy);
      const wg = new THREE.Group(); wg.position.set(wx + 0.082, wy, door); wg.rotation.z = wt; leafG.add(wg);
      const winBezelGeo = new THREE.ExtrudeGeometry(roundedRectShape(0.28, 0.38, 0.09), { depth: 0.024, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 });
      winBezelGeo.rotateY(Math.PI / 2);
      mesh(winBezelGeo, cabinMat.bezel, [0, 0, 0], 'Door 2L window bezel', wg);
      const winGasketGeo = new THREE.ShapeGeometry(roundedRectShape(0.22, 0.32, 0.07), 6); winGasketGeo.rotateY(Math.PI / 2);
      mesh(winGasketGeo, gasketMat, [0.033, 0, 0], 'Door 2L window gasket', wg).castShadow = false;
      const winGlassGeo = new THREE.ShapeGeometry(roundedRectShape(0.18, 0.28, 0.06), 6); winGlassGeo.rotateY(Math.PI / 2);
      mesh(winGlassGeo, new THREE.MeshStandardMaterial({ color: '#1b3148', roughness: 0.1, metalness: 0.4, envMapIntensity: 1.3 }), [0.038, 0, 0], 'Door 2L window', wg).castShadow = false;
    }

    // Recessed central operating lever housing with hazard stripe & machined chrome pull bar
    {
      const ly = 1.12, lg = new THREE.Group(); lg.position.set(wallX(ly) + 0.082, ly, door); lg.rotation.z = hullTilt(ly); leafG.add(lg);
      rbox('Door 2L lever recess', [0.022, 0.2, 0.44], [0, 0, 0], gasketMat, 0.02, lg);
      const hs = plane('Door 2L hazard strip', [0.014, 0.082, 0], [0.36, 0.032], hazardTex, [0, Math.PI / 2, 0]); world.remove(hs); lg.add(hs);
      rbox('Door 2L handle', [0.032, 0.05, 0.36], [0.044, -0.01, 0], M.chrome, 0.015, lg);
      for (const dz of [-0.15, 0.15]) box('Door 2L handle arm', [0.04, 0.032, 0.035], [0.024, -0.01, dz], M.darkSteel, { parent: lg, cast: false });
    }

    // Escape slide bustle pack housing & ARMED mode selector box, tangent-aligned
    {
      const sy = 0.68, sg = new THREE.Group(); sg.position.set(wallX(sy) + 0.082, sy, door); sg.rotation.z = hullTilt(sy); leafG.add(sg);
      rbox('Door 2L slide bustle', [0.068, 0.42, doorW - 0.18], [0.028, 0, 0], liningMat, 0.03, sg);
      rbox('Door 2L arming bezel', [0.02, 0.2, 0.36], [0.062, 0, 0.14], gasketMat, 0.015, sg);
      const ap = plane('Door 2L armed placard', [0.074, 0.04, 0.14], [0.32, 0.11], armTex, [0, Math.PI / 2, 0]); world.remove(ap); sg.add(ap);
      box('Door 2L armed bar', [0.014, 0.028, 0.24], [0.074, -0.065, 0.14], material('#c8262a', 0.4, 0.1, '#a01818', 0.25), { parent: sg, cast: false });
      rbox('Door 2L mode lever', [0.024, 0.12, 0.035], [0.068, 0, -0.16], M.amber, 0.008, sg);
    }

    // Articulated forward hinge fairing arms & brushed chrome assist handles following the curve
    for (const hy of [0.58, 1.72]) placeOnDoor(rbox('Door 2L hinge arm', [0.055, 0.09, 0.2], [0, 0, 0], kickMat, 0.018, leafG), hy, -doorW / 2 + 0.08, 0.085);
    for (const sideZ of [-1, 1]) {
      const hz = sideZ * (doorW / 2 + 0.06), ay = 1.32;
      const ag = new THREE.Group(); ag.position.set(wallX(ay) + 0.06, ay, door + hz); ag.rotation.z = hullTilt(ay); world.add(ag);
      cylinder('Door 2L assist handle', 0.017, 0.017, 0.66, [0.075, 0, 0], M.chrome, 12, ag);
      for (const dy of [-0.31, 0.31]) box('Door 2L handle mount', [0.08, 0.03, 0.03], [0.035, dy, 0], M.chrome, { parent: ag, cast: false });
    }
    // Backlit EXIT sign & crisp 2L plate seated flush on the curved wall above the door
    {
      const ey = 2.46, eg = new THREE.Group(); eg.position.set(wallX(ey) + 0.035, ey, door); eg.rotation.z = hullTilt(ey); world.add(eg);
      const exSign = plane('Door EXIT sign', [0, 0, 0], [0.42, 0.15], exitTex2(), [0, Math.PI / 2, 0]); world.remove(exSign); eg.add(exSign);
      const numSign = plane('Door number', [0, 0, -0.52], [0.19, 0.13], signTexture('2L', { size: 90, bg: '#ece6d6', color: '#1d2a44' }), [0, Math.PI / 2, 0]); world.remove(numSign); eg.add(numSign);
    }
    // The boarding door (2R), straight across the lobby: mirrored plug door with solid fuselage-painted exterior skin
    // that translates outward and parks flush forward along the exterior fuselage (-Z), completely clear of the
    // jet bridge walkway and glass windows (z < -21.30), then glides smoothly back into the frame to seal tight.
    {
      // Oversized solid exterior skin & recessed edge seal so zero light/sky leaks past the plug door when closed
      const doorOutShell = curvedPanel('Door 2R exterior skin', doorW + 0.14, doorH + 0.22, 0.12, 0.06, -0.062, yBase - 0.04, M.fuselage, { segY: 24, segZ: 14 });
      doorOutShell.material = doorOutShell.material.clone(); doorOutShell.material.side = THREE.DoubleSide;
      world.remove(doorOutShell);
      const doorRimMat = material('#22272e', 0.78, 0.15); doorRimMat.side = THREE.DoubleSide;
      const OPEN_X = 0.38, OPEN_Z = -2.16;
      const pivot = new THREE.Group(); pivot.name = 'Boarding door'; world.add(pivot);
      const mirror = new THREE.Group(); mirror.scale.x = -1; mirror.position.x = 2 * cx; pivot.add(mirror);
      const leafR = leafG.clone(true); mirror.add(leafR);
      mirror.add(doorOutShell);
      // Thick dark pressurized door edge seal recessed cleanly between inner & outer skins
      const edgeSeal = curvedPanel('Door 2R edge seal', doorW + 0.10, doorH + 0.18, 0.13, 0.065, -0.025, yBase - 0.03, doorRimMat, { segY: 20, segZ: 12, cast: false });
      edgeSeal.material = edgeSeal.material.clone(); edgeSeal.material.side = THREE.DoubleSide;
      world.remove(edgeSeal); mirror.add(edgeSeal);
      let placard = null;
      leafR.traverse(o => {
        o.name = o.name.replace('Door 2L', 'Door 2R'); o.userData = { noBatch: true };
        // Mirrored scale.x = -1 flips face winding: force DoubleSide so every cloned panel, bezel & bustle renders solidly like Door 2L
        if (o.isMesh && o.material) { o.material = o.material.clone(); o.material.side = THREE.DoubleSide; }
        if (o.name === 'Door 2R armed placard') placard = o;
      });
      [pivot, mirror, doorOutShell, edgeSeal].forEach(o => { o.userData.noBatch = true; });
      // the mirror would read the placard backwards: flip it back, and show it disarmed while we are at the gate
      placard.scale.x = -1; placard.material = placard.material.clone(); placard.material.side = THREE.DoubleSide; placard.material.map = armTexFor('2R', false);

      // Stationary mirrored Door 2R surround frame & rubber pressure gasket matching Door 2L identically (revealed on close so open doorway stays unobstructed)
      const closedFrameR = new THREE.Group(); closedFrameR.name = 'Door 2R closed surround';
      closedFrameR.scale.x = -1; closedFrameR.position.x = 2 * cx; closedFrameR.visible = false; closedFrameR.userData.noBatch = true;
      world.add(closedFrameR);
      const frR = curvedPanel('Door 2R frame', doorW + 2 * framePad, doorH + framePad + 0.12, 0.18, 0.065, -0.055, 0.0, liningMat, { segY: 28, segZ: 16 });
      const gkR = curvedPanel('Door 2R gasket', doorW + 0.08, doorH + 0.10, 0.14, 0.08, -0.035, 0.015, gasketMat, { segY: 28, segZ: 16, cast: false });
      for (const m of [frR, gkR]) {
        m.material = m.material.clone(); m.material.side = THREE.DoubleSide; m.userData.noBatch = true;
        world.remove(m); closedFrameR.add(m);
      }
      // Always-present hollow cabin surround & matching EXIT / 2R signage over Door 2R (mirrors Door 2L)
      {
        const ey = 2.46, eg = new THREE.Group(); eg.position.set(2 * cx - wallX(ey) - 0.035, ey, door); eg.rotation.z = -hullTilt(ey); world.add(eg);
        const exSign = plane('Door 2R EXIT sign', [0, 0, 0], [0.42, 0.15], exitTex2(), [0, -Math.PI / 2, 0]); world.remove(exSign); eg.add(exSign);
        const numSign = plane('Door 2R number', [0, 0, -0.52], [0.19, 0.13], signTexture('2R', { size: 90, bg: '#ece6d6', color: '#1d2a44' }), [0, -Math.PI / 2, 0]); world.remove(numSign); eg.add(numSign);
      }

      // Sleek exterior guide rails flush on the outer hull forward of the jet bridge bellows (z = -22.88 .. -21.42)
      // plus sliding carriage arms bridging cleanly from the rails to the open door's inner seal.
      const skinOutY = y => AC.r * Math.sqrt(Math.max(0, 1 - ((AC.cy - y) / (AC.r * AC.sy)) ** 2));
      const railArms = [];
      for (const y of [0.62, 1.74]) {
        const outX = cx + skinOutY(y);
        const doorSealOpenX = cx + skinX(y) - 0.06 + OPEN_X;
        rbox('Door 2R guide rail', [0.04, 0.055, 1.48], [outX + 0.02, y, -22.15], kickMat, 0.012);
        const armLen = Math.max(0.08, doorSealOpenX - outX);
        const armLocalX = (outX + doorSealOpenX) / 2 - OPEN_X;
        const arm = rbox('Door 2R carriage arm', [armLen, 0.042, 0.08], [armLocalX, y, door], M.darkSteel, 0.01, pivot);
        arm.userData.noBatch = true;
        railArms.push(arm);
      }

      pivot.position.set(OPEN_X, 0, OPEN_Z);
      block(cx + skinX(1.2) + 0.04, cx + skinX(1.2) + 0.44, -22.90, -21.42, ...MAIN); // open door parked flush forward, completely clear of walkway and windows
      block(jx - 0.15, jx + 0.4, door - dh - 0.1, door + dh + 0.1, ...MAIN); const seal = colliders[colliders.length - 1]; seal.on = false;
      BOARDING_DOOR.close = () => {
        if (BOARDING_DOOR.closed) return; BOARDING_DOOR.closed = true; seal.on = true;
        const t0 = performance.now(), D = 3600, ease = k => k * k * (3 - 2 * k);
        const step = () => {
          const k = Math.min(1, (performance.now() - t0) / D);
          if (k < 0.72) {
            pivot.position.set(OPEN_X, 0, OPEN_Z * (1 - ease(k / 0.72)));
          } else {
            pivot.position.set(OPEN_X * (1 - ease((k - 0.72) / 0.28)), 0, 0);
          }
          if (k < 1) requestAnimationFrame(step);
          else { for (const a of railArms) a.visible = false; closedFrameR.visible = true; placard.material.map = armTexFor('2R', true); noiseBurst(0.25, 0.9, 180, 1.2); playTone([110], 0.2, 0.12); }
        };
        step();
      };
    }
    // Doors 4L and 4R in the aft door bay (z 13, where the outside shows door 4): copies of door 2L's frame, gasket and
    // leaf, closed and armed, with an EXIT sign over each and a double jumpseat on the aft wall beside it
    {
      const D4 = 13, frameParts = world.children.filter(o => o.name === 'Door 2L frame' || o.name === 'Door 2L gasket');
      for (const side of [-1, 1]) {
        const tag = side < 0 ? '4L' : '4R', g = new THREE.Group(); g.name = `Door ${tag}`; world.add(g);
        g.position.z = D4 - door;
        if (side > 0) { g.scale.x = -1; g.position.x = 2 * cx; }
        for (const p of [leafG, ...frameParts]) g.add(p.clone(true));
        g.traverse(o => {
          o.name = o.name.replace('Door 2L', `Door ${tag}`);
          if (side > 0) o.userData = { ...o.userData, noBatch: true }; // mirrored: keep it out of the static batch
          // Force DoubleSide on every cloned mesh so mirrored Door 4R is completely solid from inside (never backface-culled)
          if (o.isMesh && o.material) { o.material = o.material.clone(); o.material.side = THREE.DoubleSide; }
          if (o.name === `Door ${tag} armed placard`) { if (side > 0) o.scale.x = -1; o.material.map = armTexFor(tag, true); }
        });
        const holder = new THREE.Group(); world.add(holder); if (side > 0) { holder.scale.x = -1; holder.position.x = 2 * cx; holder.userData.noBatch = true; }
        const ey = 2.46, eg = new THREE.Group(); eg.position.set(wallX(ey) + 0.035, ey, D4); eg.rotation.z = hullTilt(ey); holder.add(eg);
        const exSign = plane('Door EXIT sign', [0, 0, 0], [0.46, 0.16], exitTex2(), [0, Math.PI / 2, 0]); exSign.material.toneMapped = false; exSign.material.side = THREE.DoubleSide; world.remove(exSign); eg.add(exSign);
        const numSign = plane('Door number', [0, 0, -0.52], [0.19, 0.13], signTexture(tag, { size: 90, bg: '#ece6d6', color: '#1d2a44' }), [0, Math.PI / 2, 0]); numSign.material.side = THREE.DoubleSide; world.remove(numSign); eg.add(numSign);
        if (side > 0) { for (const o of [eg, exSign, numSign]) o.userData.noBatch = true; exSign.scale.x = numSign.scale.x = -1; }
        const wx = side < 0 ? wallX(0) : 2 * cx - wallX(0);
        block(Math.min(wx - side * 0.25, wx + side * 0.16), Math.max(wx - side * 0.25, wx + side * 0.16), D4 - doorW / 2 - framePad, D4 + doorW / 2 + framePad, ...MAIN);
        // forward-facing double jumpseat mounted cleanly on the partition between the rear aisles (z = 14.04), facing the door 4 vestibule
        for (const x of [cx + side * 0.32]) {
          rbox('Jumpseat back', [0.5, 0.6, 0.1], [x, 1.3, 13.98], leatherMat, 0.04);
          rbox('Jumpseat headrest', [0.42, 0.2, 0.1], [x, 1.72, 13.98], leatherMat, 0.04);
          rbox('Jumpseat pan (folded up)', [0.5, 0.42, 0.12], [x, 0.78, 13.9], leatherMat, 0.04);
          for (const dx of [-0.12, 0.12]) box('Jumpseat harness', [0.05, 0.62, 0.012], [x + dx, 1.25, 13.92], M.darkSteel, { cast: false });
        }
        if (side > 0) block(cx - 0.6, cx + 0.6, 13.82, 14.04, ...MAIN);
      }
    }
    remark(leaf2, 'Look at door 2L', [null, 'Door 2L. Armed and locked for flight.'], 'rattle');
    block(wallX(0) - 0.25, wallX(0) + 0.16, door - doorW / 2 - framePad, door + doorW / 2 + framePad, ...MAIN);
    // Port vestibule partition, contoured flush into the curved hull wall, with a double jumpseat facing aft
    wall2(fz, cx - 4.3, cx - 2.05, 'Vestibule partition');
    box('Partition edge', [0.1, MAIN_CEIL, 0.12], [cx - 2.05, MAIN_CEIL / 2, fz], cabinMat.bin);
    for (const x of [cx - 2.35, cx - 2.95]) {
      rbox('Jumpseat back', [0.5, 0.6, 0.1], [x, 1.3, fz + 0.1], leatherMat, 0.04);
      rbox('Jumpseat headrest', [0.42, 0.2, 0.1], [x, 1.72, fz + 0.1], leatherMat, 0.04);
      rbox('Jumpseat pan (folded up)', [0.5, 0.42, 0.12], [x, 0.78, fz + 0.18], leatherMat, 0.04);
      for (const dx of [-0.12, 0.12]) box('Jumpseat harness', [0.05, 0.62, 0.012], [x + dx, 1.25, fz + 0.16], M.darkSteel, { cast: false });
      rbox('Crew stowage', [0.5, 0.5, 0.3], [x, 0.27, fz + 0.2], panelMat, 0.03);
    }
    block(cx - 3.25, cx - 2.05, fz, fz + 0.38, ...MAIN);
    plane('Crew only label', [cx - 2.65, 0.6, fz + 0.355], [0.3, 0.07], signTexture('Crew only', { size: 80, bg: '#ffffff', color: '#1d2a44' }));
    // emergency kit on the partition, between the jumpseat and the door: extinguisher, torch, PBE hood, first aid
    const red = material('#c8262a', 0.4, 0.2), kitZ = fz + 0.06;
    fireExtinguisher(world, [cx - 3.55, 1.0, kitZ + 0.07], 0, { h: 0.38 });
    rbox('Torch holder', [0.08, 0.2, 0.06], [cx - 3.85, 1.25, kitZ + 0.03], M.darkSteel, 0.01);
    box('Torch light', [0.05, 0.02, 0.05], [cx - 3.85, 1.355, kitZ + 0.03], material('#123', 0.3, 0, '#3cff8a', 1.5), { cast: false });
    rbox('PBE hood box', [0.24, 0.18, 0.12], [cx - 3.7, 1.62, kitZ + 0.06], material('#f3b234', 0.5, 0.05), 0.015);
    plane('PBE label', [cx - 3.7, 1.62, kitZ + 0.122], [0.18, 0.06], signTexture('SMOKE HOOD', { size: 60, bg: '#f3b234', color: '#13294f' }));
    rbox('First aid kit', [0.3, 0.2, 0.1], [cx - 3.7, 0.55, kitZ + 0.05], material('#f2f2ee', 0.5, 0), 0.015);
    box('First aid cross', [0.08, 0.025, 0.004], [cx - 3.7, 0.55, kitZ + 0.102], red, { cast: false });
    box('First aid cross', [0.025, 0.08, 0.004], [cx - 3.7, 0.55, kitZ + 0.102], red, { cast: false });
  }
  // Crew kit in the hallway to the flight deck, on the lavatory walls beside the cockpit door
  {
    const red = material('#c8262a', 0.4, 0.2), zk = (FWD_LAV.z0 + FWD_LAV.z0 + 0.62) / 2, wx = FWD_LAV.inner - 0.05;
    fireExtinguisher(world, [cx - wx + 0.07, 1.0, zk], Math.PI / 2, { h: 0.38 }); oxygenBottle(world, [cx - wx + 0.06, 1.56, zk], Math.PI / 2);
    rbox('Megaphone', [0.14, 0.14, 0.24], [cx + wx - 0.08, 1.62, zk], material('#f2f2ee', 0.5, 0), 0.05);
    rbox('Torch holder', [0.06, 0.2, 0.08], [cx + wx - 0.03, 1.15, zk], M.darkSteel, 0.01);
    box('Torch light', [0.05, 0.02, 0.05], [cx + wx - 0.03, 1.255, zk], material('#123', 0.3, 0, '#3cff8a', 1.5), { cast: false });
    plane('Crew placard', [cx + wx - 0.002, 0.75, zk], [0.14, 0.18], signTexture('CREW', { sub: 'Emergency equipment', size: 70, subSize: 34, w: 256, h: 320 }), [0, -Math.PI / 2, 0]);
  }
  // Storage compartments and a magazine pocket on the Business bulkhead, facing the door bay
  rbox('Bulkhead stowage', [0.9, 1.6, 0.3], [cx + 3.15, 0.8, bz - 0.19], panelMat, 0.03);
  for (const y of [0.45, 1.05]) box('Stowage latch', [0.12, 0.03, 0.02], [cx + 3.15, y, bz - 0.35], M.chrome, { cast: false });
  block(cx + 2.7, cx + 3.6, bz - 0.36, bz, ...MAIN);
  rbox('Magazine pocket', [0.34, 0.3, 0.05], [cx + 2.7, 1.25, bz - 0.06], panelMat, 0.02);
  // EXIT sign and door number over the door
  plane('Door EXIT sign', [jx - 0.18, 2.6, door], [0.42, 0.16], exitTex2(), [0, -Math.PI / 2, 0]);
  plane('Door number', [jx - 0.18, 2.6, door - 0.55], [0.18, 0.13], signTexture('2R', { size: 90, bg: '#ece6d6', color: '#1d2a44' }), [0, -Math.PI / 2, 0]);
  const GALLEY_DZ = 1.2, galleyStart = world.children.length; // built at its old place, then moved aft as a whole
  // Door-side crew stations either side of the lobby, after a widebody galley's metal and latches but kitted out for
  // running the aircraft rather than serving food (that stays in the forward crew galley): stowage lockers under a dark
  // worktop, grey standard units with red turn-latches above, the call monitor and flight attendant panel, interphone
  // handsets and the emergency equipment. The end stack facing aft carries the crew lockers and the equipment chart.
  {
    const grey = material('#b4bac0', 0.45, 0.35), greyLight = material('#bfc4c9', 0.55, 0.2), greyDark = material('#8e959c', 0.45, 0.4);
    const red = material('#c8262a', 0.45, 0.05), black = material('#1d2024', 0.5, 0.2), work = material('#3b3f45', 0.35, 0.3);
    const labelTex = canvasTexture((g, w, h) => { g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, w, h); g.fillStyle = '#2b2f36'; g.fillRect(8, 8, w - 16, 10); for (let i = 0; i < 3; i++) g.fillRect(8, 28 + i * 14, (w - 16) * (0.9 - i * 0.2), 6); }, 96, 72);
    const placardTex = canvasTexture((g, w, h) => { g.fillStyle = '#f2f2ee'; g.fillRect(0, 0, w, h); g.fillStyle = '#23262b'; g.font = '700 14px Arial'; g.fillText('CAUTION', 8, 20); for (let i = 0; i < 6; i++) g.fillRect(8, 32 + i * 12, (w - 16) * (i % 2 ? 0.7 : 0.95), 4); g.fillStyle = '#1d4fa8'; g.fillRect(w - 36, h - 34, 26, 26); }, 128, 120);
    const decal = (name, tex, size, pos, parent) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(...size), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 })); p.position.set(...pos); p.name = name; parent.add(p); return p; };
    // A face group: local x across, y up, +z out towards the crew. rotY turns it to face the aisle.
    const face = (x, z, rotY) => { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rotY; world.add(g); return g; };
    // a standard unit: a cabinet front with a steel pull, a small red latch and its stowage number engraved on a plate (crewWardrobe.js)
    const plate = (text, w = 256, h = 96) => new THREE.MeshStandardMaterial({ roughness: 0.5, map: canvasTexture((g, W, H) => { g.fillStyle = '#20252d'; g.fillRect(0, 0, W, H); g.fillStyle = '#f1ede2'; g.font = `600 ${H * 0.46}px "Segoe UI", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, W / 2, H * 0.53); }, w, h) });
    let unitNo = 200;
    const unit = (g, u, y, w, h) => cabinetFront(g, [u, y], [w, h], { tag: [0.052, 0.0195], tagTex: plate(String(++unitNo)) });
    // Operations kit for the two side stations (the food service stays in the forward crew galley): stowage lockers
    // with stencilled labels, a flight attendant panel, interphone/PA handsets and the emergency equipment.
    const LOCKER_TEX = {};
    // a stowage locker under the worktop, w wide: a tall cabinet front with its contents on an engraved plate, a vent and a kick strip
    const locker = (g, u, w, label) => {
      const tw = Math.min(0.24, w * 0.7), text = label.replace('\n', ' ');
      cabinetFront(g, [u, 0.5], [w, 0.86], { tag: [tw, 0.034], tagTex: LOCKER_TEX[text] ||= plate(text, 640, Math.round(640 * 0.034 / tw)), vent: true });
      box('Locker kick strip', [w - 0.004, 0.06, 0.03], [u, 0.03, -0.03], black, { parent: g, cast: false });
    };
    // the flight attendant panel: a touch screen with the cabin plan, doors, lights and temperatures (side: +1 faces -x)
    const fapTex = (door) => canvasTexture((g, w, h) => {
      g.fillStyle = '#0b1420'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#1f63d6'; g.fillRect(0, 0, w, 44); g.fillStyle = '#ffffff'; g.font = '700 24px "Segoe UI", Arial, sans-serif'; g.fillText(`CABIN MANAGEMENT · ${door}`, 16, 30);
      g.strokeStyle = '#6fa8ff'; g.lineWidth = 3; g.beginPath(); g.roundRect(30, 70, w - 260, h - 110, 60); g.stroke(); // fuselage plan
      g.fillStyle = '#26405f'; for (let r = 0; r < 9; r++) for (let c = 0; c < 4; c++) g.fillRect(70 + r * 34, 96 + c * 30 + (c > 1 ? 16 : 0), 24, 22);
      g.fillStyle = '#3cff8a'; for (const [x, y] of [[44, 74], [44, h - 50], [w - 250, 74], [w - 250, h - 50]]) g.fillRect(x, y, 14, 10); // doors
      g.font = '600 20px "Segoe UI", Arial, sans-serif'; g.fillStyle = '#9fb3c8';
      ['DOORS', 'LIGHTS', 'TEMP', 'WATER', 'PA'].forEach((t, i) => { g.strokeStyle = '#33506f'; g.strokeRect(w - 205, 64 + i * 40, 185, 32); g.fillText(t, w - 195, 87 + i * 40); });
      g.fillStyle = '#3cff8a'; g.fillText('22°C', w - 90, 167); g.fillText('83%', w - 90, 207);
    }, 640, 300);
    const fap = (x, z, side, door) => {
      rbox('Flight attendant panel', [0.04, 0.34, 0.5], [x, 1.33, z], black, 0.015);
      plane('Flight attendant panel screen', [x - side * 0.021, 1.335, z], [0.46, 0.22], fapTex(door), [0, -side * Math.PI / 2, 0]);
      for (let k = 0; k < 4; k++) box('Panel key', [0.012, 0.03, 0.05], [x - side * 0.02, 1.195, z - 0.15 + k * 0.1], greyDark, { cast: false });
    };
    // an interphone / PA handset in its cradle on the splash-back
    const handset = (x, z, side) => {
      interphone(world, [x + side * 0.02, 1.36, z], -side * Math.PI / 2);
    };
    // emergency equipment: extinguisher in its bracket, first aid kit, smoke hood box, portable oxygen, megaphone, torch
    const extinguisher = (x, z, side) => {
      fireExtinguisher(world, [x, 1.22, z], -side * Math.PI / 2, { h: 0.34 });
    };
    const oxygen = (x, z) => {
      oxygenBottle(world, [x, 1.23, z], x > cx ? -Math.PI / 2 : Math.PI / 2, { h: 0.38 });
    };
    const torch = (x, z, side) => wallTorch(world, [x + side * 0.02, 1.4, z], -side * Math.PI / 2);
    const megaphone = (x, z) => {
      const m = cylinder('Megaphone', 0.07, 0.035, 0.24, [x, 1.1, z], material('#e9e4d8', 0.5, 0), 14); m.rotation.z = Math.PI / 2;
      box('Megaphone grip', [0.03, 0.08, 0.03], [x + 0.02, 1.06, z], black, { cast: false });
    };
    const z0 = -26.1, z1 = -22.5, fx = cx + 2.65, gx = cx + 3.125;
    // body behind the faces (inset cleanly behind locker & unit backs to prevent z-fighting), worktop, splash-back, upper cabinet carcass
    box('Galley counter', [0.64, 0.978, 3.6], [cx + 3.03, 0.489, -24.3], WM.front);
    box('Galley worktop', [0.74, 0.045, 3.64], [cx + 2.99, 1.0, -24.3], work);
    box('Galley worktop edge', [0.016, 0.045, 3.64], [cx + 2.612, 1.0, -24.3], PM.satin, { cast: false });
    box('Galley splash-back', [0.03, 0.61, 3.6], [cx + 3.40, 1.328, -24.3], WM.glassBack, { cast: false });
    box('Galley cabinets', [0.45, 0.59, 3.6], [cx + 3.39, 1.955, -24.3], WM.front);
    box('Galley cabinet sill', [0.47, 0.02, 3.6], [cx + 3.38, 1.648, -24.3], PM.satin, { cast: false });
    box('Galley task light', [0.04, 0.012, 3.5], [gx + 0.05, 1.628, -24.3], serviceLightMat, { cast: false });
    // lower: stowage lockers either side of a drawer column (the crew document drawer sits cleanly under the worktop, see puzzle 4)
    const low = face(fx, 0, -Math.PI / 2); // local x runs along +z on the counter front
    locker(low, z0 + 0.3, 0.6, 'EMERGENCY\nEQUIPMENT'); locker(low, z0 + 0.9, 0.6, 'CREW\nBAGGAGE');
    locker(low, -24.05, 0.6, 'LIFE VESTS\nSPARE'); locker(low, -23.45, 0.6, 'DEMO\nKIT'); locker(low, -22.85, 0.6, 'MEDICAL\nKIT · AED');
    for (const [y, h] of [[0.12, 0.22], [0.36, 0.24], [0.62, 0.26]]) unit(low, -24.62, y, 0.5, h);
    // upper: two rows of standard units, around the call monitor
    const up = face(gx, 0, -Math.PI / 2);
    for (let i = 0; i < 9; i++) {
      const zc = z0 + 0.2 + i * 0.4; if (zc > -25.15 && zc < -24.1) continue; // the call monitor
      unit(up, zc, 2.1, 0.4, 0.28); unit(up, zc, 1.8, 0.4, 0.3);
    }
    // worktop level: the flight attendant panel, interphone/PA handsets under the call monitor, and the emergency kit
    fap(cx + 3.365, -25.47, 1, '2R');
    for (const z of [-24.82, -24.42]) handset(cx + 3.36, z, 1);
    extinguisher(cx + 3.2, -24.0, 1);
    const caseLabel = (bg, title, sub) => new THREE.MeshStandardMaterial({ roughness: 0.5, map: canvasTexture((g, w, h) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(6, 6, h - 12, h - 12, 14); g.fill(); g.fillStyle = bg; const c = h / 2;
      if (sub) { g.font = `800 ${h * 0.34}px "Segoe UI", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(sub, c, c + 2); } else { g.fillRect(c - h * 0.08, h * 0.2, h * 0.16, h * 0.6); g.fillRect(h * 0.2, c - h * 0.08, h * 0.6, h * 0.16); }
      g.fillStyle = '#ffffff'; g.font = `700 ${h * 0.34}px "Segoe UI", Arial, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(title, h + 14, c + 2);
    }, 512, 128) });
    kitCase(world, [cx + 3.14, 1.024, -23.52], -Math.PI / 2, [0.36, 0.2, 0.26], material('#25694a', 0.42, 0.02), caseLabel('#25694a', 'FIRST AID'), [0.24, 0.06]);
    kitCase(world, [cx + 3.14, 1.024, -23.08], -Math.PI / 2, [0.3, 0.2, 0.24], material('#c9611c', 0.42, 0.02), caseLabel('#c9611c', 'SMOKE HOOD', 'PBE'), [0.24, 0.06]);
    torch(cx + 3.36, -23.6, 1);
    // placards and stickers (flush in front of splash-back at cx + 3.385)
    for (const [z, y] of [[-26.0, 1.3], [-22.95, 1.3]]) plane('Galley placard', [cx + 3.375, y, z], [0.12, 0.11], placardTex, [0, -Math.PI / 2, 0]);
    // Emergency equipment location chart, drawn at a high resolution so its text stays sharp up close
    const chartTex = canvasTexture((g, w, h) => {
      g.fillStyle = '#f6f5f0'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#c8262a'; g.fillRect(0, 0, w, 120);
      g.fillStyle = '#ffffff'; g.font = '800 64px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('EMERGENCY EQUIPMENT', w / 2, 62);
      g.fillStyle = '#23262b'; g.font = '600 34px "Segoe UI", Arial, sans-serif'; g.fillText('MAIN DECK · DOORS 2L / 2R STATIONS', w / 2, 168);
      g.strokeStyle = '#c9c6bc'; g.lineWidth = 3; g.beginPath(); g.moveTo(40, 205); g.lineTo(w - 40, 205); g.stroke();
      const rows = [['#c8262a', 'FIRE EXTINGUISHER', 'stations 2L · 2R'], ['#2f7d4f', 'FIRST AID KIT', 'station 2R'], ['#e2701d', 'SMOKE HOOD (PBE)', 'station 2R'],
        ['#2f7d4f', 'PORTABLE OXYGEN', 'station 2L'], ['#f3b234', 'TORCH', 'stations 2L · 2R'], ['#e9e4d8', 'MEGAPHONE', 'station 2L']];
      g.textAlign = 'left';
      rows.forEach(([c, name, where], i) => {
        const col = i % 2, row = Math.floor(i / 2), x = 60 + col * (w / 2), y = 270 + row * 120;
        g.fillStyle = c; g.strokeStyle = '#23262b'; g.lineWidth = 3; g.beginPath(); g.roundRect(x, y - 36, 72, 72, 12); g.fill(); g.stroke();
        g.fillStyle = '#23262b'; g.font = '700 32px "Segoe UI", Arial, sans-serif'; g.fillText(name, x + 92, y - 12);
        g.fillStyle = '#5a606a'; g.font = '500 28px "Segoe UI", Arial, sans-serif'; g.fillText(where, x + 92, y + 24);
      });
    }, 1200, 640);
    chartTex.anisotropy = 8;
    // The crew wardrobe fills the forward lavatory's aft wall, from the corridor to the hull, and closes the corner behind the counter
    const wz = FWD_LAV.z1 + 0.042; buildWardrobe(world, [cx + 1.0, 0, wz - GALLEY_DZ], { w: 2.42, d: 0.42, top: MAIN_CEIL - 0.012, open: 1.6 }, { canvasTexture, chartTex, glow: WM.warm });
    block(cx + 1.0, cx + 2.62, FWD_LAV.z1, wz + 0.42, ...MAIN);
    // Port station (door 2L), mirrored and simpler: lockers and drawers under a worktop, standard units above, the panel and
    // emergency kit; no end stack, to keep the lobby open
    {
      const lz0 = z0, lz1 = z1, lm = (lz0 + lz1) / 2, L = lz1 - lz0; // mirrors the starboard station, aft of the crew ladder enclosure
      box('Galley counter', [0.64, 0.978, L], [cx - 3.03, 0.489, lm], WM.front);
      box('Galley worktop', [0.74, 0.045, L + 0.04], [cx - 2.99, 1.0, lm], work);
      box('Galley worktop edge', [0.016, 0.045, L + 0.04], [cx - 2.612, 1.0, lm], PM.satin, { cast: false });
      box('Galley splash-back', [0.03, 0.61, L], [cx - 3.40, 1.328, lm], WM.glassBack, { cast: false });
      box('Galley cabinets', [0.45, 0.59, L], [cx - 3.39, 1.955, lm], WM.front);
      box('Galley cabinet sill', [0.47, 0.02, L], [cx - 3.38, 1.648, lm], PM.satin, { cast: false });
      box('Galley task light', [0.04, 0.012, L - 0.1], [cx - 3.175, 1.628, lm], serviceLightMat, { cast: false });
      const lowL = face(cx - 2.65, 0, Math.PI / 2), upL = face(cx - 3.125, 0, Math.PI / 2); // local x runs along -z
      locker(lowL, -(lz0 + 0.3), 0.6, 'CREW\nBAGGAGE');
      [['EMERGENCY\nEQUIPMENT', 1.2], ['LIFE VESTS\nSPARE', 1.8], ['DEMO\nKIT', 2.4], ['CABIN\nSPARES', 3.0]].forEach(([t, d]) => locker(lowL, -(lz0 + d), 0.6, t));
      locker(lowL, -(lz0 + 3.45), 0.3, 'O2');
      for (const [y, h] of [[0.12, 0.22], [0.36, 0.24], [0.62, 0.26]]) unit(lowL, -(lz0 + 0.75), y, 0.3, h);
      for (let i = 0; i < 9; i++) { const zc = lz0 + 0.2 + i * 0.4; unit(upL, -zc, 2.1, 0.4, 0.28); unit(upL, -zc, 1.8, 0.4, 0.3); }
      // the door 2L station: flight attendant panel and handset, extinguisher, portable oxygen, a torch and the megaphone
      fap(cx - 3.365, lz0 + 0.55, -1, '2L');
      handset(cx - 3.36, lz0 + 0.98, -1);
      extinguisher(cx - 3.2, lz0 + 1.22, -1);
      for (const dz of [1.42, 1.56]) oxygen(cx - 3.2, lz0 + dz);
      torch(cx - 3.36, lz0 + 1.7, -1);
      megaphone(cx - 2.9, lz0 + 1.45);
      box('Galley floor', [1.1, 0.008, L + 0.2], [cx - 2.1, 0.004, lm], material('#8c9299', 0.7, 0.1), { cast: false });
      block(cx - 4.1, cx - 2.6, lz0 + GALLEY_DZ, lz1 + GALLEY_DZ, ...MAIN); // colliders are not moved with the meshes
    }
    // grey galley floor and flat LED panels overhead
    box('Galley floor', [1.1, 0.008, 5.2], [cx + 2.1, 0.004, -24.0], material('#8c9299', 0.7, 0.1), { cast: false });
    for (const z of [-25.4, -23.4]) lightPanel('Galley LED panel', [0.55, 0.02, 1.0], [cx + 2.35, MAIN_CEIL - 0.02, z]);
  }
  for (const o of world.children.slice(galleyStart)) o.position.z += GALLEY_DZ; // the galley sits aft of the forward lavatories
  { // close off the space outboard of the crew stair enclosure seamlessly to the curved hull wall
    const zc = FWD_LAV.z1, xo = cx + CABIN.crewStair.x0 - 0.06;
    curvedCrossWall(zc, cx - 4.2, xo, 0, MAIN_CEIL - 0.02, cabinMat.lavWall, MAIN, 'Crew stair enclosure end');
    block(cx - 4.2, xo, zc - 0.06, zc + 0.06, ...MAIN);
  }
  rbox('Interphone', [0.08, 0.26, 0.14], [cx + 3.08, 1.42, -21.5], liningMat, 0.02);
  rbox('Interphone handset', [0.05, 0.2, 0.06], [cx + 3.03, 1.43, -21.5], material('#d9d4c4', 0.5, 0), 0.02);
  const crew2 = person({ model: 'women_Suit', role: 'crew', skin: '#8a5a3a', hair: '#17110d' });
  crew2.position.set(cx + 1.15, 0, door - 0.95); crew2.rotation.y = Math.PI * 0.4; world.add(crew2); scene.userData.crew2 = crew2;
  remark(crew2, 'Talk to the flight attendant', () => LINES.crewTalk, 'voice');
  block(cx + 0.9, cx + 1.4, door - 1.2, door - 0.7, ...MAIN); (scene.userData.crewBlocks ||= []).push(colliders[colliders.length - 1]);
  // ROOM 02 clue: the crew's ramp service card, on the partition wall beside the galley. It lists shade-tab colours in order.
  const rampTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#f7f5ee'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#1d2a44'; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10);
    g.fillStyle = '#1d2a44'; g.fillRect(0, 0, w, 72);
    g.fillStyle = '#ffffff'; g.font = '700 36px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.fillText('RAMP SERVICE ORDER', w / 2, 49);
    g.textAlign = 'left';
    RAMP_ORDER.forEach((c, i) => {
      const y = 96 + i * 68;
      g.fillStyle = '#1d2a44'; g.font = '700 38px "Segoe UI", Arial, sans-serif'; g.fillText(`${i + 1}`, 38, y + 40);
      g.fillStyle = TAB_COLOURS[c]; g.beginPath(); g.roundRect(86, y + 8, 128, 42, 8); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 2; g.stroke();
      g.fillStyle = '#3b4652'; g.font = '600 28px "Segoe UI", Arial, sans-serif'; g.fillText('see window tab', 236, y + 39);
    });
    g.fillStyle = '#5a6572'; g.font = '600 21px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center';
    g.fillText('Service each in turn before doors close.', w / 2, h - 22);
  }, 512, 412);
  rampTex.userData.aspect = 512 / 412;
  const rampCard = wallSign('Ramp service card', [cx + 2.34, 1.55, -21.352], [0.36, 0.29], rampTex, Math.PI); // centered on solid galley partition clear of edge trim & crew notice
  clue(rampCard, rampTex, 'Read the crew card', { id: 'ramp', cat: 'Crew', title: 'Ramp service order', where: 'Forward galley' });
  block(cx + 2.6, cx + 4.1, -24.95, -21.3, ...MAIN);
  const fa = person({ model: 'men_Suit', role: 'crew', skin: '#e3b896', hair: '#2e1f14' });
  fa.position.set(cx + 1.15, 0, door + 1.0); fa.rotation.y = Math.PI * 0.55; world.add(fa); scene.userData.attendant = fa;
  remark(fa, 'Talk to the flight attendant', () => climbDone && !seatbeltOn ? LINES.faAfterSign : binOpen ? LINES.faSettled : ['Flight attendant', 'Good evening, M. Vale. Business is rows 1 to 7, straight down that aisle. Do stow your bag in the bin above your seat before we close up.'], 'voice');
  block(cx + 0.9, cx + 1.4, door + 0.75, door + 1.25, ...MAIN); scene.userData.crewBlocks.push(colliders[colliders.length - 1]);

  // The seat-back screen in front of 5D is 4D's own (one screen per seat)
  const ife = seatScreens['4D'];
  scene.userData.ife = ife;

  // Reading lights: a small lens under the bins above every seat (switched by the seat-back screen, see puzzle 4)
  {
    const lensGeo = new THREE.CircleGeometry(0.035, 20), rimGeo = new THREE.RingGeometry(0.035, 0.05, 20), rimMat = material('#cfd3d8', 0.35, 0.6), lensOff = material('#e9e4d6', 0.3, 0);
    for (const cabin of CABINS) for (const row of cabin.rows) for (const [L, x] of Object.entries(cabin.name === 'Business' ? CABIN.business : CABIN.economy)) {
      const z = CABIN.rowZ(row) - 0.12, y = BIN.y0 - 0.008;
      const dark = new THREE.Mesh(lensGeo, lensOff); dark.rotation.x = Math.PI / 2; dark.position.set(cx + x * 0.92, y, z); world.add(dark);
      const lens = new THREE.Mesh(lensGeo, material('#e9e4d6', 0.3, 0, '#ffe3a0', 0)); lens.rotation.x = Math.PI / 2; lens.position.set(cx + x * 0.92, y - 0.001, z); lens.name = `Reading light ${row}${L}`; lens.visible = false; world.add(lens); // the lit lens, shown over the dark one
      const rim = new THREE.Mesh(rimGeo, rimMat); rim.rotation.x = Math.PI / 2; rim.position.set(cx + x * 0.92, y + 0.001, z); world.add(rim);
      READING_LIGHTS[`${row}${L}`] = lens;
    }
  }
  // NO SMOKING / FASTEN SEAT BELT signs: under the bins above every row, and on the Business bulkhead
  for (const cabin of CABINS) for (const row of cabin.rows) for (const x of [-2.95, 0, 2.95]) cabinSign([cx + x, BIN.y0 - 0.006, CABIN.rowZ(row) - 0.35], [Math.PI / 2, 0, 0]);
  cabinSign([cx + 0.18, 2.42, -17.7 + 0.065], [0, 0, 0], [0.6, 0.19]);
  cabinSign([cx, 2.02, -2.86 - 0.066], [0, Math.PI, 0], [0.5, 0.156]);
  // Cabin lighting: main deck and upper deck
  // Five warm lights along the main deck (with the service light by the door: six, the same count as the terminal,
  // so swapping light sets between zones never recompiles a shader). The upper deck stays on its glowing strips while it is closed.
  for (const z of [-25, -16, -7, 2, 13.2]) { const l = new THREE.PointLight('#ffe8cc', 7, 12.5, 2); l.position.set(cx, 2.45, z); world.add(l); CABIN_LIGHTS.push(l); }
  AIRCRAFT_PARTS.push(...world.children.slice(cabinStart));
}

function makePodium() {
  // Modern white gate podium with steel top; agent behind it
  rbox('Gate podium', [2.4, 0.97, 0.85], [2.6, 0.565, -7.25], M.white, 0.05);
  for (let i = 0; i < 41; i++) { const x = 1.5 + i * 0.055; if (Math.abs(x - 2.6) > 0.56) rbox('Podium slat', [0.032, 0.84, 0.03], [x, 0.56, -6.815], M.wood, 0.006).castShadow = false; }
  rbox('Podium sign backing', [1.1, 0.84, 0.03], [2.6, 0.56, -6.822], M.navyDeep, 0.008);
  box('Podium inlay', [2.32, 0.012, 0.036], [2.6, 0.125, -6.815], podMat.trim, { cast: false });
  rbox('Gate podium top', [2.5, 0.06, 0.95], [2.6, 1.08, -7.25], M.steel, 0.02);
  box('Gate podium kick', [2.3, 0.1, 0.8], [2.6, 0.05, -7.25], M.darkSteel);
  plane('Podium gate sign', [2.6, 0.62, -6.804], [1.0, 0.36], canvasTexture((g, w, h) => {
    g.fillStyle = '#0c1d3d'; g.fillRect(0, 0, w, h); g.fillStyle = '#f3b234'; g.font = '700 150px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('GATE 03', w / 2, h / 2 + 8);
  }, 720, 260));
  block(1.35, 3.85, -7.75, -6.75, -1, 1.11);
  block(1.35, 3.85, -10, -7.75);

  // Agent dialogue monitor on an arm; the seat is typed on an on-screen panel (see seatPad)
  for (const x of [1.95]) cylinder('Monitor arm', 0.03, 0.03, 0.4, [x, 1.3, -7.1], M.chrome, 12);
  rbox('Agent monitor bezel', [0.95, 0.62, 0.05], [1.95, 1.62, -7.05], M.black, 0.02);
  const monitor = plane('Agent monitor', [1.95, 1.62, -7.02], [0.88, 0.54], screenTexture('Gate agent'));
  monitor.userData.kind = 'agent'; monitor.userData.label = 'Talk to the gate agent';
  scene.userData.monitor = monitor;

  // Agent figure
  const agent = person({ model: 'women_Suit', role: 'agent', skin: '#cf9c74', hair: '#2e1f14' });
  agent.position.set(2.6, 0, -8.0); world.add(agent);
  agent.userData.kind = 'agent'; agent.userData.label = 'Talk to the gate agent';
}

// An indoor potted tree (olive / ficus style): a ribbed fibreglass planter with soil and pebbles, a curving
// bark trunk that forks into branches, and a crown of individual leaves (alpha-cut, two-sided, varied in tint).
const LEAF_TEX = canvasTexture((g, w, h) => {
  g.clearRect(0, 0, w, h);
  const grad = g.createLinearGradient(0, 0, w, 0); grad.addColorStop(0, '#5f8f4a'); grad.addColorStop(0.5, '#86b062'); grad.addColorStop(1, '#4d7a3c');
  g.fillStyle = grad; g.beginPath(); g.moveTo(w * 0.5, h * 0.02);
  g.bezierCurveTo(w * 0.98, h * 0.3, w * 0.9, h * 0.75, w * 0.5, h * 0.98); g.bezierCurveTo(w * 0.1, h * 0.75, w * 0.02, h * 0.3, w * 0.5, h * 0.02); g.fill();
  g.strokeStyle = 'rgba(220,235,190,0.55)'; g.lineWidth = 3; g.beginPath(); g.moveTo(w * 0.5, h * 0.06); g.lineTo(w * 0.5, h * 0.95); g.stroke();
  g.lineWidth = 1.5; for (let i = 1; i < 6; i++) { const y = h * (0.15 + i * 0.13); g.beginPath(); g.moveTo(w * 0.5, y); g.lineTo(w * 0.22, y - h * 0.08); g.moveTo(w * 0.5, y); g.lineTo(w * 0.78, y - h * 0.08); g.stroke(); }
}, 128, 256);
const barkMat = material('#6b5a48', 0.9, 0), leafMat = new THREE.MeshStandardMaterial({ map: LEAF_TEX, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6 });
const leafGeo = new THREE.PlaneGeometry(0.05, 0.11).translate(0, 0.055, 0);
function pottedTree(x, z, seed) {
  let s = seed * 9301 + 49297; const rnd = (a = 0, b = 1) => { s = (s * 9301 + 49297) % 233280; return a + (s / 233280) * (b - a); };
  const g = new THREE.Group(); g.position.set(x, 0, z); g.name = 'Potted tree'; world.add(g);
  // Planter: a tapered, softly ribbed body, a rim, dark soil and a scatter of pebbles
  const prof = []; for (let i = 0; i <= 10; i++) { const t = i / 10; prof.push(new THREE.Vector2(0.3 + 0.08 * t + 0.012 * Math.sin(t * Math.PI), t * 0.78)); }
  prof.push(new THREE.Vector2(0.4, 0.8), new THREE.Vector2(0.36, 0.8), new THREE.Vector2(0.36, 0.72));
  const pot = mesh(new THREE.LatheGeometry(prof, 40), material('#e8e6e1', 0.35, 0.05), [0, 0, 0], 'Planter', g);
  pot.geometry.computeVertexNormals();
  cylinder('Planter soil', 0.36, 0.36, 0.02, [0, 0.73, 0], material('#3b2d22', 1, 0), 32, g);
  for (let i = 0; i < 26; i++) { const a = rnd(0, 6.28), r = rnd(0.05, 0.33); const p = mesh(new THREE.IcosahedronGeometry(rnd(0.015, 0.03), 0), material('#cfcac0', 0.6, 0), [Math.cos(a) * r, 0.745, Math.sin(a) * r], 'Pebble', g); p.castShadow = false; }
  // Trunk and branches: tubes along gently bent curves; leaf clusters gather at the branch tips
  const tips = [];
  const limb = (from, dir, len, r, depth) => {
    const bend = new THREE.Vector3(rnd(-0.25, 0.25), 0, rnd(-0.25, 0.25));
    const mid = from.clone().addScaledVector(dir, len * 0.5).add(bend.multiplyScalar(len * 0.4)), end = from.clone().addScaledVector(dir, len).add(bend);
    const curve = new THREE.QuadraticBezierCurve3(from, mid, end);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, r, 7), barkMat); tube.castShadow = true; g.add(tube);
    if (depth === 0) { tips.push(end); return; }
    const n = depth === 2 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const d = dir.clone().add(new THREE.Vector3(rnd(-0.9, 0.9), rnd(0.1, 0.6), rnd(-0.9, 0.9))).normalize();
      limb(end, d, len * rnd(0.55, 0.75), r * 0.62, depth - 1);
    }
    if (depth < 2) tips.push(end);
  };
  limb(new THREE.Vector3(0, 0.72, 0), new THREE.Vector3(rnd(-0.1, 0.1), 1, rnd(-0.1, 0.1)).normalize(), 1.0, 0.045, 2);
  // Leaves: scattered around each tip, pointing outward and a little down, with slight colour variation
  const per = 190, leaves = new THREE.InstancedMesh(leafGeo, leafMat, tips.length * per), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
  let k = 0;
  for (const t of tips) for (let i = 0; i < per; i++) {
    const u = rnd(0, 6.28), v = Math.acos(rnd(-0.6, 1)), r = 0.3 * Math.cbrt(rnd(0.15, 1));
    const p = new THREE.Vector3(Math.sin(v) * Math.cos(u) * r, Math.cos(v) * r * 0.75, Math.sin(v) * Math.sin(u) * r).add(t);
    e.set(rnd(-1.2, 0.6), u, rnd(-0.9, 0.9)); q.setFromEuler(e);
    m4.compose(p, q, new THREE.Vector3().setScalar(rnd(0.75, 1.25))); leaves.setMatrixAt(k, m4);
    leaves.setColorAt(k, col.setHSL(0.27 + rnd(-0.03, 0.03), rnd(0.35, 0.55), rnd(0.42, 0.62))); k++;
  }
  leaves.castShadow = true; leaves.receiveShadow = true; leaves.computeBoundingSphere(); leaves.name = 'Tree leaves'; g.add(leaves);
  return g;
}
function seatBank(x0, z, count, name) {
  // Linked gate seats facing the gate (-z): one-piece moulded shells, upholstered cushions, a brushed aluminium
  // beam on cast legs, and padded armrests between seats
  const g = new THREE.Group(); g.position.set(x0, 0, z); world.add(g);
  const shellProf = [[-0.27, 0.43], [0.16, 0.41], [0.25, 0.49], [0.35, 1.12], [0.3, 1.14], [0.2, 0.52], [0.14, 0.465], [-0.27, 0.48]];
  for (let i = 0; i < count; i++) {
    const x = i * 0.64, sg = new THREE.Group(); sg.position.x = x; g.add(sg);
    profileSolid(`${name} shell`, shellProf, 0.56, M.seatBlue, sg, 0.02);
    rbox(`${name} pad`, [0.5, 0.06, 0.42], [0, 0.5, -0.04], M.seatPad, 0.028, sg);
    const back = rbox(`${name} back pad`, [0.48, 0.42, 0.045], [0, 0.82, 0.245], M.seatPad, 0.02, sg); back.rotation.x = -0.17;
    if (i < count - 1) {
      rbox(`${name} armrest`, [0.06, 0.035, 0.4], [0.32, 0.67, -0.03], M.seatPad, 0.015, sg);
      box(`${name} armrest post`, [0.03, 0.24, 0.05], [0.32, 0.53, -0.15], M.steel, { parent: sg, cast: false });
    }
  }
  const span = (count - 1) * 0.64;
  rbox(`${name} beam`, [span + 0.44, 0.07, 0.1], [span / 2, 0.36, 0.05], M.steel, 0.02, g);
  for (const lx of [0.15, span - 0.15]) {
    rbox(`${name} leg`, [0.06, 0.33, 0.06], [lx, 0.18, 0.05], M.steel, 0.015, g);
    rbox(`${name} foot`, [0.1, 0.03, 0.62], [lx, 0.015, 0.04], M.steel, 0.012, g);
  }
  block(x0 - 0.35, x0 + span + 0.35, z - 0.3, z + 0.38, -1, 0.54);
  return g;
}

// Hard-shell spinner suitcase (luggage.js), handle pulled up as if its owner just let go. Front faces +z.
// Defaults are an IATA-size carry-on (55 x 40 x 23 cm overall).
function suitcase(name, pos, rotY, shellMat, w = 0.37, h = 0.47, d = 0.23) {
  const g = LUG.make('spinner', { name, color: '#' + shellMat.color.getHexString(), w, h, d, up: true });
  g.position.set(...pos); g.rotation.y = rotY; world.add(g);
  return g;
}
// Hard leather attaché case (luggage.js), standing on its long edge. Front faces +z.
function briefcase(name, pos, rotY, color = '#3a2418') {
  const g = LUG.make('briefcase', { name, color });
  g.position.set(...pos); g.rotation.y = rotY; world.add(g);
  return g;
}
// Leather luggage tag hanging from the top handle
// A modern airline bag tag (thermal paper, airline strip, destination code, barcode), shared by the 3D tags and close-ups
function drawBagTag(g, x, y, w, h, name, bagNo) {
  g.save(); g.translate(x, y);
  g.fillStyle = '#fbfbf8'; g.beginPath(); g.roundRect(0, 0, w, h, h * 0.06); g.fill();
  g.fillStyle = '#132c5a'; g.fillRect(0, 0, w * 0.2, h); // airline strip
  g.fillStyle = '#f3b234'; g.fillRect(w * 0.2, 0, w * 0.012, h);
  g.save(); g.translate(w * 0.1, h / 2); g.rotate(-Math.PI / 2); g.fillStyle = '#ffffff'; g.textAlign = 'center';
  g.font = `800 ${h * 0.2}px "Segoe UI", Arial, sans-serif`; g.fillText('V-AIR', 0, h * 0.07); g.restore();
  const tx = w * 0.25;
  g.fillStyle = '#0e1726'; g.font = `800 ${h * 0.34}px "Segoe UI", Arial, sans-serif`; g.fillText('HND', tx, h * 0.42);
  g.fillStyle = '#5b6570'; g.font = `600 ${h * 0.085}px "DM Mono", "Consolas", monospace`; g.fillText('TOKYO', tx + h * 0.02, h * 0.56);
  g.fillStyle = '#0e1726'; g.font = `700 ${h * 0.11}px "DM Mono", "Consolas", monospace`;
  g.textAlign = 'right'; g.fillText(name, w * 0.95, h * 0.2); g.fillText('V-312', w * 0.95, h * 0.35);
  g.fillStyle = '#5b6570'; g.font = `500 ${h * 0.08}px "DM Mono", "Consolas", monospace`; g.fillText('18 DEC · YYZ', w * 0.95, h * 0.48); g.textAlign = 'left';
  // barcode
  let bx = tx; const by = h * 0.66, bh = h * 0.2; g.fillStyle = '#0e1726';
  for (let i = 0; bx < w * 0.95; i++) { const bw = ((i * 7 + bagNo.charCodeAt(i % bagNo.length)) % 3 + 1) * h * 0.008; if (i % 2 === 0) g.fillRect(bx, by, bw, bh); bx += bw + h * 0.006; }
  g.font = `500 ${h * 0.075}px "DM Mono", "Consolas", monospace`; g.fillText(bagNo, tx, h * 0.95);
  g.restore();
}
function luggageTag(parent, text, bagNo = '0 V 312 447') {
  const tex = canvasTexture((g, w, h) => drawBagTag(g, 0, 0, w, h, text, bagNo), 420, 200);
  return LUG.tag(parent, tex);
}
// Close-up of a suitcase's front: the ribbed shell in soft light, its sticker and its bag tag (no captions)
function suitcaseCloseup(shell, sticker, stickerSize, name, bagNo, ribs = true) {
  return canvasTexture((g, w, h) => {
    const base = g.createLinearGradient(0, 0, w, h); base.addColorStop(0, shell[0]); base.addColorStop(1, shell[1]);
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let x = 90; ribs && x < w; x += 230) { // moulded ribs
      const rib = g.createLinearGradient(x - 26, 0, x + 26, 0); rib.addColorStop(0, 'rgba(0,0,0,0)'); rib.addColorStop(0.45, 'rgba(255,255,255,.10)'); rib.addColorStop(0.55, 'rgba(0,0,0,.18)'); rib.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rib; g.fillRect(x - 26, 0, 52, h);
    }
    const glow = g.createRadialGradient(w * 0.3, h * 0.25, 20, w * 0.3, h * 0.25, w * 0.7); glow.addColorStop(0, 'rgba(255,255,255,.16)'); glow.addColorStop(1, 'rgba(0,0,0,.25)');
    g.fillStyle = glow; g.fillRect(0, 0, w, h);
    g.save(); g.translate(330, 340); g.rotate(-0.06); g.drawImage(sticker, -stickerSize / 2, -stickerSize / 2, stickerSize, stickerSize); g.restore();
    // the tag hangs on a black strap from the top handle
    g.strokeStyle = '#151515'; g.lineWidth = 16; g.beginPath(); g.moveTo(690, -10); g.quadraticCurveTo(650, 120, 618, 222); g.stroke();
    g.save(); g.translate(600, 200); g.rotate(0.12); g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 24; g.shadowOffsetY = 10;
    g.fillStyle = '#fbfbf8'; g.fillRect(0, 0, 400, 190); g.shadowColor = 'transparent'; drawBagTag(g, 0, 0, 400, 190, name, bagNo);
    g.fillStyle = '#9aa2ab'; g.beginPath(); g.arc(20, 22, 9, 0, Math.PI * 2); g.fill(); g.restore();
  }, 1040, 680);
}

function makeSeating() {
  seatBank(-5.1, -3.2, 5, 'Gate seats A');
  seatBank(0.3, -3.2, 5, 'Gate seats B');
  seatBank(-5.1, 0.9, 5, 'Gate seats C');
  seatBank(0.3, 0.9, 5, 'Gate seats D');

  // WINDOW clue: M. Vale's leather briefcase standing beside bank B
  const vale = briefcase('M. Vale briefcase', [3.62, 0, -2.6], -0.35);
  plane('Window sticker', [0.09, 0.2, vale.userData.luggage.front + 0.002], [0.15, 0.15], windowStickerTexture, [0, 0, 0.05], vale).material.transparent = true;
  luggageTag(vale, 'VALE/M', '0 V 312 447');
  const valeCard = suitcaseCloseup(['#4a2e1e', '#24150d'], windowStickerTexture.image, 470, 'VALE/M', '0 V 312 447', false);
  clue(vale, valeCard, 'Look at the leather briefcase', { id: 'valecase', cat: 'Personal', title: 'Your briefcase and its tag', where: 'Gate 03 seating' });
  block(3.35, 3.9, -2.75, -2.45, -1, 0.36);

  // RED HERRING: someone else's red suitcase with a beach sticker (die-cut, flat colours)
  const okafor = suitcase('R. Okafor suitcase', [-1.55, 0, 1.2], 0.5, M.suitcaseRed, 0.44, 0.6, 0.27);
  const beach = canvasTexture((g, w, h) => {
    const c = w / 2;
    g.save(); g.shadowColor = 'rgba(0,0,0,.28)'; g.shadowBlur = 14; g.shadowOffsetY = 5; g.fillStyle = '#ffffff'; g.beginPath(); g.arc(c, c, c - 14, 0, Math.PI * 2); g.fill(); g.restore();
    g.save(); g.beginPath(); g.arc(c, c, c - 40, 0, Math.PI * 2); g.clip();
    const sky = g.createLinearGradient(0, 40, 0, h); sky.addColorStop(0, '#ffd9a0'); sky.addColorStop(1, '#ff9e7a'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(c, c + 20, 92, Math.PI, 0); g.fill(); // setting sun
    for (let i = 0; i < 3; i++) { g.fillStyle = ['#2bb3a8', '#1b8f9e', '#13627a'][i]; g.beginPath(); g.moveTo(0, c + 20 + i * 44);
      for (let x = 0; x <= w; x += 32) g.quadraticCurveTo(x + 16, c + 6 + i * 44, x + 32, c + 20 + i * 44); g.lineTo(w, h); g.lineTo(0, h); g.fill(); }
    g.restore();
    g.fillStyle = '#ffffff'; g.font = '800 46px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.fillText('sun club', c, h - 96);
    g.fillStyle = '#13627a'; g.font = '700 22px "Segoe UI", Arial, sans-serif'; g.fillText('A L G A R V E', c, 120);
  }, 512, 512);
  plane('Beach sticker', [0.06, 0.42, okafor.userData.luggage.front + 0.002], [0.2, 0.2], beach, [0, 0, -0.08], okafor).material.transparent = true;
  luggageTag(okafor, 'OKAFOR/R', '0 V 312 391');
  const okaforCard = suitcaseCloseup(['#a3302a', '#5e1714'], beach.image, 430, 'OKAFOR/R', '0 V 312 391');
  clue(okafor, okaforCard, 'Look at the red suitcase', { id: 'okafor', cat: 'Passengers', title: 'R. Okafor\'s suitcase', where: 'Gate 03 seating' });
  block(-1.85, -1.25, 0.95, 1.45, -1, 0.68);

  // LAVATORY clue: M. Vale's notebook on the end seat of bank C
  const notebookTex = paperTexture('Travel notes', [
    { text: 'Flight V-312, Gate 03', size: 36 },
    { text: '' },
    { text: 'Seat rule I learned the hard way:', size: 38 },
    { text: 'Third row from the loo.', size: 52, bold: true, color: '#7a2f22', step: 74 },
    { text: 'Close enough to dash,', size: 40 },
    { text: 'far enough not to smell it.', size: 40 },
    { text: '                         - M. Vale', size: 36 },
  ], { font: '"Segoe Print", "Bradley Hand", cursive', bg: '#fbf6e3', border: '#9fb3c8' });
  // A top-bound flip notebook left open on the seat: navy board, a stack of pages, a wire spiral along the far edge
  {
    const nx = -5.1, ny = 0.531, nz = 0.84, W = 0.29, D = 0.2; // on the seat pad (top 0.53)
    rbox('Notebook board', [W + 0.012, 0.006, D + 0.012], [nx, ny + 0.003, nz], M.navy, 0.004);
    rbox('Notebook pages', [W, 0.01, D], [nx, ny + 0.011, nz], material('#f3ecd6', 0.9, 0), 0.003);
    for (let i = 0; i < 17; i++) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.006, 0.0012, 5, 10), M.chrome); ring.position.set(nx - W / 2 + 0.012 + i * (W - 0.024) / 16, ny + 0.014, nz - D / 2); ring.rotation.y = Math.PI / 2; ring.name = 'Notebook spiral'; world.add(ring); }
    clue(printed('Notebook page', [nx, ny + 0.0165, nz + 0.004], [W - 0.006, D - 0.012], notebookTex, [-Math.PI / 2, 0, 0]), notebookTex, 'Read the open notebook', { id: 'travelnotes', cat: 'Personal', title: 'Travel notes, in your hand', where: 'Gate 03 seating' });
    cylinder('Pen', 0.004, 0.004, 0.14, [nx + W / 2 + 0.03, ny + 0.004, nz + 0.01], material('#1b2430', 0.4, 0.2), 8).rotation.set(Math.PI / 2, 0, 0.3);
  }

  // RED HERRING: in-flight magazine left on bank D
  const magTex = paperTexture('SKYWARD  ·  December', [
    { text: '5 reasons the exit row', size: 50, bold: true, color: '#c03a2b' },
    { text: 'is the best seat on the plane', size: 44, bold: true, color: '#c03a2b', step: 90 },
    { text: 'Plus: the quiet charm of the aisle seat,', size: 34 },
    { text: 'and why the back row boards first.', size: 34 },
  ], { bg: '#eaf2fb', border: '#1f63d6', accent: '#132c5a', font: '"Segoe UI", Arial, sans-serif' });
  { // a magazine dropped on the seat, a little askew: cover over a block of pages, all turned together
    const g = new THREE.Group(); g.position.set(1.58, 0.531, 0.85); g.rotation.y = -0.2; g.name = 'Magazine'; world.add(g);
    box('Magazine pages', [0.21, 0.006, 0.28], [0, 0.003, 0], M.paper, { parent: g });
    clue(printed('Magazine cover', [0, 0.0065, 0], [0.21, 0.28], magTex, [-Math.PI / 2, 0, 0], g), magTex, 'Read the magazine', { id: 'magazine', cat: 'Passengers', title: 'Skyward magazine', where: 'Gate 03 seating' });
  }

  // RED HERRING: someone else's boarding pass stub dropped in the aisle
  const stubTex = boardingPassTexture({ name: 'D. PARK', flight: 'V-312', date: '18 DEC', seat: '11B', from: ['YYZ', 'Toronto'], to: ['HND', 'Tokyo'], gate: '03', boarding: '20:10', cabin: 'ECONOMY' });
  clue(plane('Dropped boarding pass', [-0.9, 0.012, 3.4], [0.33, 0.15], stubTex, [-Math.PI / 2, 0, 0.6]), stubTex, 'Pick up the boarding pass', { id: 'park', cat: 'Passengers', title: 'D. Park\'s boarding pass', where: 'Gate 03 floor' });
  world.getObjectByName('Dropped boarding pass').material.alphaTest = 0.5; // rounded corners
}

function makeBar() {
  // High-top bar counter along the window, with stools
  rbox('Bar counter', [0.75, 1.05, 4.4], [-7.0, 0.525, 7.0], M.white, 0.04);
  rbox('Bar top', [0.9, 0.05, 4.6], [-7.0, 1.075, 7.0], M.wood, 0.02);
  block(-7.6, -6.55, 4.7, 9.3, -1, 1.1);
  for (const z of [5.3, 6.4, 7.5, 8.6]) {
    cylinder('Stool seat', 0.2, 0.2, 0.07, [-6.25, 0.78, z], M.stool, 24);
    cylinder('Stool post', 0.025, 0.025, 0.75, [-6.25, 0.39, z], M.chrome, 10);
    cylinder('Stool foot', 0.18, 0.18, 0.02, [-6.25, 0.01, z], M.chrome, 20);
  }
  cylinder('Coffee cup', 0.045, 0.035, 0.1, [-7.0, 1.15, 5.7], M.white, 16);

  // BUSINESS clue: M. Vale's amenity kit on the bar
  const kitTex = paperTexture('V-AIR  BUSINESS', [
    { text: 'Amenity kit', size: 44, color: '#d1a751' },
    { text: '' },
    { text: 'Prepared for:  M. VALE', size: 46, bold: true },
    { text: 'Flight V-312', size: 40 },
    { text: '' },
    { text: 'Sleep mask  ·  Socks  ·  Lip balm', size: 36, color: '#9fb0b3' },
  ], { bg: '#13294f', border: '#d1a751', accent: '#f3d58e', text: '#eef2ef', font: 'Georgia, serif' });
  { // a soft zipped pouch, its printed card label stitched flat on top
    const g = new THREE.Group(); g.position.set(-7.0, 1.1, 5.15); g.rotation.y = Math.PI / 2 + 0.15; g.name = 'Amenity kit'; world.add(g);
    rbox('Amenity kit pouch', [0.24, 0.07, 0.15], [0, 0.035, 0], M.navyDeep, 0.03, g);
    box('Amenity kit zip', [0.2, 0.004, 0.006], [0, 0.068, -0.05], M.black, { parent: g, cast: false });
    rbox('Amenity kit zip pull', [0.018, 0.004, 0.01], [0.105, 0.069, -0.05], M.brass, 0.002, g);
    clue(printed('Amenity kit label', [0, 0.0705, 0.012], [0.15, 0.1], kitTex, [-Math.PI / 2, 0, 0], g), kitTex, 'Read the amenity kit', { id: 'kit', cat: 'Personal', title: 'Your amenity kit', where: 'Gate 03 bar' });
  }

  // RED HERRING: another passenger's tablet with the opposite preferences
  const tabletTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#f4f6f8'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#132c5a'; g.font = '600 34px "Segoe UI", Arial, sans-serif'; g.fillText('Notes · T. Ruiz', 40, 64);
    g.fillStyle = '#1d2228'; g.font = '42px "Segoe UI", Arial, sans-serif';
    ['Seat request for V-312:', '- AISLE. Never the window.', '- Right next to the lavatory.', '- Sit with Sam if possible.'].forEach((t, i) => g.fillText(t, 40, 150 + i * 70));
  }, 900, 620);
  { // a tablet in a folio case, lying open on the bar
    const g = new THREE.Group(); g.position.set(-7.0, 1.1, 7.6); g.rotation.y = Math.PI / 2 - 0.1; g.name = 'Tablet'; world.add(g);
    rbox('Tablet case', [0.26, 0.012, 0.19], [0, 0.006, 0], material('#3b4652', 0.7, 0), 0.008, g);
    rbox('Tablet', [0.245, 0.008, 0.175], [0, 0.016, 0], M.black, 0.008, g);
    clue(printed('Tablet screen', [0, 0.0205, 0], [0.225, 0.155], tabletTex, [-Math.PI / 2, 0, 0], g), tabletTex, 'Read the tablet', { id: 'ruiz', cat: 'Passengers', title: 'T. Ruiz\'s tablet', where: 'Gate 03 bar' });
  }
}

function makeKiosk() {
  // RIGHT-SIDE clue: M. Vale's phone on a charging station
  rbox('Charging station', [0.6, 1.1, 0.4], [3.2, 0.55, 5.6], M.white, 0.05);
  rbox('Charging station top', [0.7, 0.04, 0.5], [3.2, 1.12, 5.6], M.steel, 0.015);
  {
    // Front: a dark glass panel in a slim steel frame, its symbol and lettering lit from behind; a light line under the
    // top and a recessed black plinth
    const x = 3.2, z = 5.8, y = 0.62, w = 0.4, h = 0.52;
    rbox('Charging station plinth', [0.54, 0.07, 0.42], [x, 0.035, 5.6], PM.black, 0.012);
    rbox('Charging sign frame', [w + 0.018, h + 0.018, 0.014], [x, y, z + 0.002], PM.steel, 0.006); rbox('Charging sign glass', [w, h, 0.014], [x, y, z + 0.0045], PM.black, 0.005);
    rbox('Charging station light', [0.5, 0.008, 0.008], [x, 1.092, z + 0.003], material('#ffffff', 0.4, 0, '#ffe2b0', 1.6), 0.003).castShadow = false;
    const art = glow => canvasTexture((g, W, H) => {
      if (glow) { g.fillStyle = '#000000'; g.fillRect(0, 0, W, H); }
      else { const bg = g.createLinearGradient(0, 0, W * 0.5, H); bg.addColorStop(0, '#16253f'); bg.addColorStop(0.55, '#0b1424'); bg.addColorStop(1, '#070d18'); g.fillStyle = bg; g.fillRect(0, 0, W, H); }
      const cx = W / 2, cy = H * 0.355, r = W * 0.215, gold = '#e7bd74', white = '#f6f3ea';
      if (glow) { const halo = g.createRadialGradient(cx, cy, r * 0.6, cx, cy, r * 1.75); halo.addColorStop(0, 'rgba(231,189,116,.2)'); halo.addColorStop(1, 'rgba(231,189,116,0)'); g.fillStyle = halo; g.fillRect(0, 0, W, H); }
      g.lineCap = 'round'; g.lineWidth = W * 0.013; g.strokeStyle = gold; // a ring, open at the top like a power symbol
      g.beginPath(); g.arc(cx, cy, r, -Math.PI / 2 + 0.34, Math.PI * 1.5 - 0.34); g.stroke();
      g.fillStyle = white; g.beginPath(); // the bolt
      [[0.12, -1.16], [-0.46, 0.14], [-0.04, 0.14], [-0.14, 0.72], [0.46, -0.22], [0.04, -0.22]].forEach(([a, b], i) => g[i ? 'lineTo' : 'moveTo'](cx + a * r, cy + b * r)); g.closePath(); g.fill();
      const spaced = (text, px, weight, gap, at, color) => {
        g.font = `${weight} ${px}px "Segoe UI", Arial, sans-serif`; g.fillStyle = color; g.textBaseline = 'middle'; g.textAlign = 'left';
        const widths = [...text].map(c => g.measureText(c).width); let px0 = cx - (widths.reduce((a, b) => a + b, 0) + gap * (text.length - 1)) / 2;
        [...text].forEach((c, i) => { g.fillText(c, px0, at); px0 += widths[i] + gap; });
      };
      spaced('CHARGE', H * 0.088, 600, W * 0.03, H * 0.7, white);
      g.fillStyle = gold; g.fillRect(cx - W * 0.06, H * 0.783, W * 0.12, H * 0.004);
      spaced('WIRELESS  ·  USB', H * 0.036, 600, W * 0.012, H * 0.85, '#b9c3d3');
    }, 800, 1040);
    const sign = plane('Charging station sign', [x, y, z + 0.0121], [w - 0.014, h - 0.014], art(false));
    sign.material = new THREE.MeshStandardMaterial({ map: sign.material.map, emissive: '#ffffff', emissiveMap: art(true), emissiveIntensity: 0.85, roughness: 0.16, metalness: 0.1 });
  }
  block(2.85, 3.55, 5.35, 5.85, -1, 1.14);
  const phoneTex = canvasTexture(drawPhone, 1080, Math.round(1080 / PHONE.aspect)); // (phone.js)
  { // your phone lying face up on the station's wireless charging pad; USB sockets on the front
    const px = 3.2, py = 1.14, pz = 5.55;
    const g = new THREE.Group(); g.position.set(px, py + 0.009, pz); g.rotation.y = 0.35; g.name = 'Phone'; world.add(g);
    rbox('Charging pad', [0.108, 0.01, 0.19], [0, -0.0045, 0], PM.dark, 0.0045, g); rbox('Charging pad edge', [0.112, 0.004, 0.194], [0, -0.0065, 0], PM.satin, 0.0018, g);
    rbox('Charging pad light', [0.026, 0.002, 0.004], [0, 0.0005, 0.0875], material('#2f6fd6', 0.4, 0, '#4f8fff', 1.4), 0.0008, g);
    const handset = new THREE.Group(); handset.name = 'Phone handset'; handset.userData.noBatch = true; handset.rotation.x = -Math.PI / 2; handset.position.y = 0.0004; g.add(handset); handset.add(phoneBody());
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(PHONE.w, PHONE.h), new THREE.MeshBasicMaterial({ map: phoneTex, toneMapped: false, alphaTest: 0.5 })); screen.name = 'Phone screen'; screen.position.z = 0.0085; screen.userData.noBatch = true; handset.add(screen);
    const held = createHeldPhone({ map: phoneTex, resting: handset }); // what you hold up: the same handset, as a model
    clue(screen, held.item, 'Pick up your phone', { id: 'phone', cat: 'Personal', title: 'Your phone: a message from Jo', where: 'Gate 03 charging station' });
    scene.userData.phone = held;
    rbox('Socket panel frame', [0.418, 0.088, 0.014], [px, 0.99, 5.802], PM.steel, 0.006); rbox('Socket panel', [0.4, 0.07, 0.014], [px, 0.99, 5.8045], PM.black, 0.005);
    const ready = material('#0c2a1b', 0.4, 0, '#59e6a0', 1.2);
    for (const dx of [-0.135, -0.045, 0.045, 0.135]) { // each socket: a steel collar, the slot, its tongue and a small ready light
      rbox('USB collar', [0.034, 0.019, 0.005], [px + dx, 0.995, 5.8125], PM.satin, 0.0024); rbox('USB socket', [0.026, 0.0115, 0.004], [px + dx, 0.995, 5.8142], M.black, 0.0018);
      rbox('USB tongue', [0.018, 0.0028, 0.002], [px + dx, 0.995, 5.8158], PM.key, 0.0009); rbox('USB ready light', [0.009, 0.0025, 0.002], [px + dx, 0.971, 5.8118], ready, 0.0009);
    }
  }
}

function makeTotems() {
  // SEAT MAP: digital totem at the gate, facing the seating area
  cylinder('Seat map pole', 0.06, 0.06, 1.2, [5.4, 0.6, -1.2], M.chrome, 16);
  cylinder('Seat map base', 0.35, 0.35, 0.03, [5.4, 0.015, -1.2], M.chrome, 24);
  rbox('Seat map housing', [1.2, 1.32, 0.1], [5.4, 1.9, -1.2], M.black, 0.03);
  const chart = seatChartTexture();
  clue(plane('V-312 seat map', [5.4, 1.9, -1.145], [1.1, 1.235], chart), chart, 'Read the V-312 seat map', { id: 'seatmap', cat: 'Aircraft documents', title: 'V-312 seat map', where: 'Gate 03' });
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
    g.font = '32px "Segoe UI", Arial, sans-serif'; g.fillText('V-Air · Over the top to Tokyo', 50, 870);
  }, 560, 1000));
  block(-2.9, -2.3, 4.75, 5.25);

  // Flight information display on a pole
  cylinder('FIDS pole', 0.06, 0.06, 2.4, [5.8, 1.2, 5.2], M.chrome, 16);
  rbox('FIDS housing', [1.7, 1.0, 0.1], [5.8, 2.9, 5.2], M.black, 0.03);
  plane('FIDS screen', [5.8, 2.9, 5.255], [1.6, 0.9], screenTexture('Departures', [
    { text: 'V-312  TOKYO       20:40  03  BOARDING', size: 34, mono: true, color: '#7fe3d8' },
    { text: 'V-318  REYKJAVIK   21:05  04  ON TIME', size: 34, mono: true },
    { text: 'V-204  LISBON      21:20  05  DELAYED', size: 34, mono: true, color: '#f3b234' },
    { text: 'V-090  BOSTON      21:45  02  ON TIME', size: 34, mono: true },
    { text: 'V-511  ST. JOHN\'S  22:10  06  ON TIME', size: 34, mono: true },
  ], { titleSize: 58, h: 576 }));
  block(5.5, 6.1, 4.9, 5.5);

  // Right wall: wood slat feature panel with a wall-mounted welcome screen
  for (let z = -8.6; z <= 2.6; z += 0.16) box('Wood slat', [0.04, 3.4, 0.08], [7.84, 1.9, z], M.wood, { cast: false });
  rbox('Welcome screen housing', [0.08, 1.2, 2.1], [7.8, 2.4, -6.0], M.black, 0.02);
  plane('Welcome screen', [7.755, 2.4, -6.0], [2.0, 1.1], canvasTexture((g, w, h) => {
    const grad = g.createLinearGradient(0, 0, w, h); grad.addColorStop(0, '#132c5a'); grad.addColorStop(1, '#1f63d6');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffffff'; g.font = '700 86px "Segoe UI", Arial, sans-serif'; g.fillText('Welcome to', 60, 200); g.fillText('Concourse C', 60, 300);
    g.fillStyle = '#f3b234'; g.font = '40px "Segoe UI", Arial, sans-serif'; g.fillText('Gates 01 – 08 · V-Air', 64, 380);
  }, 1024, 560), [0, -Math.PI / 2, 0]);

  // Planters: indoor olive-style trees in tall fibreglass planters. Each has a curving trunk that forks into
  // branches, and its crown is built from a few thousand individual leaves (one instanced draw call per tree).
  for (const [x, z, seed] of [[7.1, -9.1, 1], [7.2, 2.0, 2], [-6.9, -8.4, 3]]) {
    pottedTree(x, z, seed);
    block(x - 0.42, x + 0.42, z - 0.42, z + 0.42, -1, 0.8);
  }
}

function makeGateDressing() {
  const darkMetal = material('#252a30', 0.45, 0.65);
  const navyBelt = material('#132c5a', 0.85, 0.05);
  const canvasOlive = material('#4a5543', 0.92, 0.02);
  const cupMat = material('#efeae0', 0.72, 0);
  const lidMat = material('#2a2c30', 0.55, 0);
  const downlightMat = new THREE.MeshStandardMaterial({ color: '#fff3da', emissive: '#ffdfb0', emissiveIntensity: 0.9, roughness: 0.3 });

  // 1. Recessed ceiling downlight cans along gate soffit & concourse door wall
  for (const x of [-6.0, -3.6, -1.2, 1.2, 3.6, 6.0]) {
    cylinder('Downlight trim', 0.11, 0.11, 0.02, [x, H - 0.705, -8.8], M.darkSteel, 16);
    cylinder('Downlight bulb', 0.075, 0.075, 0.015, [x, H - 0.712, -8.8], downlightMat, 16);
    cylinder('Door wall downlight trim', 0.1, 0.1, 0.02, [x, H - 0.01, 9.25], M.darkSteel, 16);
    cylinder('Door wall downlight bulb', 0.07, 0.07, 0.015, [x, H - 0.016, 9.25], downlightMat, 16);
  }

  // 2. Boarding lane floor decals pointing into Gate 03
  const laneTex = canvasTexture((g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(243, 178, 52, 0.78)';
    g.beginPath();
    g.moveTo(w * 0.5, h * 0.12); g.lineTo(w * 0.86, h * 0.54); g.lineTo(w * 0.68, h * 0.54);
    g.lineTo(w * 0.68, h * 0.86); g.lineTo(w * 0.32, h * 0.86); g.lineTo(w * 0.32, h * 0.54);
    g.lineTo(w * 0.14, h * 0.54); g.closePath(); g.fill();
  }, 160, 160);
  for (const z of [-5.5, -6.9, -8.3]) {
    const arrow = plane('Boarding arrow', [-0.25, 0.012, z], [0.55, 0.55], laneTex, [-Math.PI / 2, 0, 0]);
    arrow.material.transparent = true; arrow.material.depthWrite = false;
  }
  const lineTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#0c1d3d'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f3b234'; g.fillRect(0, 0, w, 14); g.fillRect(0, h - 14, w, 14);
    g.fillStyle = '#ffffff'; g.font = '700 44px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('BOARDING LANE  ·  FLIGHT V-312', w / 2, h / 2);
  }, 768, 96);
  plane('Boarding floor strip', [-0.25, 0.011, -4.65], [2.4, 0.3], lineTex, [-Math.PI / 2, 0, 0]);

  // 3. Queue stanchions & retractable navy belts framing the boarding lane
  const postAt = (x, z) => {
    cylinder('Stanchion base', 0.17, 0.19, 0.04, [x, 0.02, z], darkMetal, 18);
    cylinder('Stanchion pole', 0.026, 0.026, 0.9, [x, 0.48, z], M.chrome, 12);
    cylinder('Stanchion head', 0.036, 0.036, 0.09, [x, 0.89, z], darkMetal, 12);
  };
  for (const z of [-5.1, -6.7, -8.3]) postAt(-1.55, z);
  for (const z of [-5.1, -6.7]) postAt(1.05, z);
  box('Stanchion belt L1', [0.02, 0.065, 1.56], [-1.55, 0.88, -5.9], navyBelt, { cast: false });
  box('Stanchion belt L2', [0.02, 0.065, 1.56], [-1.55, 0.88, -7.5], navyBelt, { cast: false });
  box('Stanchion belt R1', [0.02, 0.065, 1.56], [1.05, 0.88, -5.9], navyBelt, { cast: false });
  block(-1.68, -1.42, -8.45, -4.95, -1, 0.96);
  block(0.92, 1.18, -6.85, -4.95, -1, 0.96);
  // Stanchion topper sign on front-left post
  rbox('Boarding topper frame', [0.42, 0.56, 0.03], [-1.55, 1.24, -5.1], M.chrome, 0.01);
  plane('Boarding topper sign', [-1.55, 1.24, -5.08], [0.38, 0.52], canvasTexture((g, w, h) => {
    g.fillStyle = '#0c1d3d'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f3b234'; g.fillRect(0, 0, w, 72);
    g.fillStyle = '#0c1d3d'; g.font = '800 36px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('GROUP 1', w / 2, 38);
    g.fillStyle = '#ffffff'; g.font = '700 44px "Segoe UI", Arial, sans-serif'; g.fillText('BOARDING', w / 2, 140);
    g.fillStyle = '#8eb6e8'; g.font = '600 32px "Segoe UI", Arial, sans-serif'; g.fillText('V-312 · HND', w / 2, 200);
    g.fillStyle = '#dce7f5'; g.font = '500 24px "Segoe UI", Arial, sans-serif';
    g.fillText('Have boarding pass', w / 2, 285); g.fillText('& ID ready', w / 2, 318);
  }, 260, 360));

  // 4. Dual-stream waste & recycling station along right wall
  {
    const rx = 7.36, rz = 4.0;
    rbox('Bin body', [0.54, 0.84, 1.08], [rx, 0.42, rz], M.steel, 0.03);
    rbox('Bin plinth', [0.52, 0.08, 1.04], [rx, 0.04, rz], darkMetal, 0.01);
    rbox('Bin hood', [0.56, 0.14, 1.1], [rx, 0.88, rz], darkMetal, 0.025);
    box('Bin liner recycle', [0.34, 0.02, 0.34], [rx - 0.02, 0.952, rz - 0.26], M.black, { cast: false });
    box('Bin liner waste', [0.34, 0.02, 0.34], [rx - 0.02, 0.952, rz + 0.26], M.black, { cast: false });
    plane('Bin label', [rx - 0.275, 0.66, rz], [0.98, 0.24], canvasTexture((g, w, h) => {
      g.fillStyle = '#1f5fbf'; g.fillRect(0, 0, w / 2, h);
      g.fillStyle = '#2e343c'; g.fillRect(w / 2, 0, w / 2, h);
      g.fillStyle = '#ffffff'; g.font = '700 40px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('RECYCLE', w * 0.25, h / 2); g.fillText('WASTE', w * 0.75, h / 2);
    }, 512, 128), [0, -Math.PI / 2, 0]);
    block(rx - 0.3, rx + 0.3, rz - 0.56, rz + 0.56, -1, 0.95);
  }

  // 5. Airport smart-cart luggage trolley with duffel bag near the front-left window bay
  {
    const g = new THREE.Group(); g.name = 'Luggage trolley'; g.position.set(-4.4, 0, 6.2); g.rotation.y = 0.42; world.add(g);
    box('Trolley deck', [0.62, 0.04, 1.02], [0, 0.16, 0], M.steel, { parent: g });
    for (const [wx, wz] of [[-0.25, -0.4], [0.25, -0.4], [-0.25, 0.42], [0.25, 0.42]]) {
      const w = cylinder('Trolley wheel', 0.075, 0.075, 0.04, [wx, 0.075, wz], darkMetal, 14, g);
      w.rotation.z = Math.PI / 2;
    }
    for (const sx of [-0.28, 0.28]) {
      cylinder('Trolley upright', 0.018, 0.018, 0.88, [sx, 0.56, -0.45], M.chrome, 10, g);
      box('Trolley rail', [0.025, 0.025, 0.92], [sx, 0.2, 0], M.chrome, { parent: g, cast: false });
    }
    const bar = cylinder('Trolley push bar', 0.022, 0.022, 0.62, [0, 0.98, -0.45], darkMetal, 10, g);
    bar.rotation.z = Math.PI / 2;
    rbox('Trolley basket', [0.54, 0.2, 0.28], [0, 0.72, -0.32], darkMetal, 0.02, g);
    // Canvas duffel bag resting on the cart deck
    rbox('Duffel bag', [0.46, 0.32, 0.62], [0, 0.34, 0.1], canvasOlive, 0.09, g);
    box('Duffel strap', [0.49, 0.34, 0.055], [0, 0.34, -0.02], darkMetal, { parent: g, cast: false });
    box('Duffel strap 2', [0.49, 0.34, 0.055], [0, 0.34, 0.22], darkMetal, { parent: g, cast: false });
    block(-4.9, -3.9, 5.65, 6.75, -1, 0.98);
  }

  // 6. Oak-slat waiting bench against the back-right wall near the concourse door
  {
    const bx = 5.4, bz = 9.3;
    for (let i = 0; i < 4; i++) box('Bench slat', [2.2, 0.045, 0.11], [bx, 0.46, bz - 0.19 + i * 0.125], M.wood, { parent: world });
    for (const lx of [bx - 0.88, bx + 0.88]) {
      box('Bench leg', [0.06, 0.44, 0.44], [lx, 0.22, bz], darkMetal);
    }
    // Small backpack & takeaway coffee resting on the bench
    rbox('Bench backpack', [0.34, 0.38, 0.24], [bx + 0.7, 0.67, bz + 0.06], material('#333c47', 0.9, 0.02), 0.07);
    cylinder('Bench cup', 0.042, 0.032, 0.12, [bx - 0.65, 0.54, bz - 0.05], cupMat, 14);
    cylinder('Bench cup lid', 0.045, 0.045, 0.018, [bx - 0.65, 0.605, bz - 0.05], lidMat, 14);
    block(bx - 1.15, bx + 1.15, bz - 0.28, bz + 0.28, -1, 0.49);
  }

  // 7. Wall-mounted water bottle filling station on right wall
  {
    const fx = 7.72, fz = -2.4;
    rbox('Water station back', [0.24, 1.38, 0.58], [fx + 0.04, 0.96, fz], M.steel, 0.02);
    box('Water alcove', [0.16, 0.46, 0.34], [fx - 0.02, 1.24, fz], darkMetal, { cast: false });
    rbox('Water basin', [0.34, 0.12, 0.5], [fx - 0.08, 0.86, fz], M.steel, 0.02);
    box('Water filter LED', [0.012, 0.035, 0.035], [fx - 0.085, 1.54, fz], new THREE.MeshStandardMaterial({ color: '#47e088', emissive: '#28c76f', emissiveIntensity: 1.2 }), { cast: false });
    plane('Water sign', [fx - 0.085, 1.78, fz], [0.44, 0.14], canvasTexture((g, w, h) => {
      g.fillStyle = '#0f6a8c'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffffff'; g.font = '700 40px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('REFILL STATION', w / 2, h / 2);
    }, 320, 100), [0, -Math.PI / 2, 0]);
    block(fx - 0.28, fx + 0.14, fz - 0.3, fz + 0.3, -1, 0.95);
  }

  // 8. Round low side tables at outer ends of gate seating banks
  const tableGlass = new THREE.MeshStandardMaterial({ color: '#d0dde6', roughness: 0.12, metalness: 0.15, transparent: true, opacity: 0.65 });
  const sideTable = (x, z, prop) => {
    cylinder('Table base', 0.24, 0.26, 0.03, [x, 0.015, z], M.steel, 22);
    cylinder('Table stem', 0.032, 0.032, 0.51, [x, 0.28, z], M.chrome, 12);
    cylinder('Table top rim', 0.31, 0.31, 0.03, [x, 0.54, z], darkMetal, 26);
    cylinder('Table top', 0.285, 0.285, 0.02, [x, 0.548, z], tableGlass, 26);
    if (prop === 'coffee') {
      cylinder('Table cup', 0.04, 0.03, 0.11, [x - 0.08, 0.615, z + 0.05], cupMat, 14);
      cylinder('Table cup lid', 0.043, 0.043, 0.016, [x - 0.08, 0.675, z + 0.05], lidMat, 14);
      box('Table brochure', [0.16, 0.012, 0.22], [x + 0.09, 0.566, z - 0.04], M.paper, { cast: false }).rotation.y = 0.25;
    } else if (prop === 'bottle') {
      cylinder('Water bottle', 0.036, 0.036, 0.19, [x + 0.05, 0.655, z - 0.04], new THREE.MeshStandardMaterial({ color: '#a8d4f0', transparent: true, opacity: 0.72, roughness: 0.1 }), 14);
      cylinder('Bottle cap', 0.018, 0.018, 0.028, [x + 0.05, 0.76, z - 0.04], material('#1f5fbf', 0.4, 0), 10);
      rbox('Pastry bag', [0.15, 0.08, 0.11], [x - 0.09, 0.6, z + 0.07], material('#d9b68c', 0.95, 0), 0.015).rotation.y = -0.35;
    } else {
      cylinder('Table cup 2', 0.038, 0.029, 0.1, [x, 0.61, z], cupMat, 14);
      cylinder('Table cup lid 2', 0.041, 0.041, 0.016, [x, 0.665, z], lidMat, 14);
    }
    block(x - 0.34, x + 0.34, z - 0.34, z + 0.34, -1, 0.56);
  };
  sideTable(-5.95, -3.2, 'coffee');
  sideTable(-5.95, 0.9, 'bottle');
  sideTable(3.75, 0.9, 'cup');

  // 9. Hand sanitizer stand just left of the concourse glass door
  {
    const sx = -2.4, sz = 8.95;
    cylinder('Sanitizer base', 0.19, 0.21, 0.035, [sx, 0.0175, sz], darkMetal, 20);
    cylinder('Sanitizer post', 0.028, 0.028, 1.12, [sx, 0.58, sz], M.steel, 12);
    rbox('Sanitizer head', [0.16, 0.26, 0.12], [sx, 1.24, sz], M.white, 0.025);
    box('Sanitizer tray', [0.14, 0.02, 0.14], [sx, 1.05, sz - 0.09], M.steel, { cast: false });
    plane('Sanitizer label', [sx, 1.27, sz - 0.062], [0.13, 0.16], canvasTexture((g, w, h) => {
      g.fillStyle = '#f4f7f9'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#1f5fbf'; g.fillRect(0, 0, w, 34);
      g.fillStyle = '#ffffff'; g.font = '700 18px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.fillText('SANITIZE', w / 2, 24);
      g.fillStyle = '#2d4059'; g.beginPath(); g.arc(w / 2, 82, 22, 0, Math.PI * 2); g.fill();
    }, 120, 140), [0, Math.PI, 0]);
    block(sx - 0.22, sx + 0.22, sz - 0.22, sz + 0.22, -1, 1.38);
  }
}

makeShell();
makeOutside();
makeGate();
makeJetBridge();
makeCabin();
paintDialSnapshots();
makePodium();
makeSeating();
makeBar();
makeKiosk();
makeTotems();
makeGateDressing();

// Lighting: warm golden-dusk key sunlight paired with cool sky/apron hemisphere fill and warm interior ceiling glow
const roomFill = new THREE.HemisphereLight('#9dbde4', '#4d5560', 1.25); scene.add(roomFill); // follows the player: see updateRoomFill
const sun = new THREE.DirectionalLight('#ffdfb0', 2.8);
sun.position.copy(SUN_DIR).multiplyScalar(32); sun.target.position.set(-4, 0, 0); sun.castShadow = !IS_SOFTWARE_GL;
sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 4;
Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 2, far: 85 });
scene.add(sun, sun.target);
for (const [x, z] of [[-3, -6], [3, -6], [-3, 0], [3, 0], [-3, 6], [3, 6]]) {
  const l = new THREE.PointLight('#fff1d8', 15, 13, 2); l.position.set(x, H - 0.4, z); scene.add(l); TERMINAL_LIGHTS.push(l);
}

// ---------------------------------------------------------------------------
// Held items: documents, cards and the boarding pass, held up in front of you
// ---------------------------------------------------------------------------
let passTex = ticketTexture(''); // your boarding pass: no seat on it until you check in
// Everything held up sits in this frame, which is one unit tall and is scaled to fill the screen above the prompt and subtitles
const heldFrame = new THREE.Group(); heldFrame.visible = false; camera.add(heldFrame);
const HELD_DIST = 0.8, HELD_EDGE = 16; // metres from your eyes; pixels left clear around the item
const inspectFace = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ toneMapped: false, depthTest: false, transparent: true }));
inspectFace.renderOrder = 10; heldFrame.add(inspectFace);
// Hold up a texture (paper, a card, a screen), or a modelled object: { object, aspect, image }, where the object is one unit
// tall and centred, aspect is its width / height, and image is the canvas the journal shows for it.
function showInspect(item) {
  hideInspect();
  inspectFace.visible = !!item.isTexture;
  if (item.isTexture) { inspectFace.material.map = item; inspectFace.material.needsUpdate = true; inspectFace.scale.x = item.userData.aspect || 1; }
  else heldFrame.add(item.object);
  heldFrame.visible = true; inspecting = item;
  document.body.classList.add('holding'); clearHeldStrip();
}
function hideInspect() {
  if (inspecting && learn.items) learn.until ||= performance.now() + 15000; // now is the time to mention C
  if (inspecting?.object) heldFrame.remove(inspecting.object);
  heldFrame.visible = false; inspecting = null; document.body.classList.remove('holding');
  if (pendingReveal) { pendingReveal = false; setTimeout(() => { doorsOpening = true; }, 400); } // pass put away: the gate doors open
}
// The strip under a held item: the prompt, and below it room for two lines of subtitles, or more when a line is longer
let heldStrip = 0;
function clearHeldStrip() {
  if (!inspecting) return;
  const promptAt = Math.round(innerHeight * 0.03 + Math.max(54, caption.offsetHeight) + 10);
  document.body.style.setProperty('--held-prompt', `${promptAt}px`); heldStrip = promptAt + 42 + 12;
}
function fitHeld() { // each frame while something is held: the window and the zoom can both change
  const unit = 2 * HELD_DIST * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / innerHeight; // metres per pixel at that distance
  const aspect = inspecting.isTexture ? inspecting.userData.aspect || 1 : inspecting.aspect;
  const [share, least] = inspecting.held || [0.86, 0];
  const h = Math.min(innerHeight - heldStrip - HELD_EDGE, (innerWidth - HELD_EDGE * 2) / aspect, Math.max(innerHeight * share, least));
  heldFrame.scale.setScalar(h * unit); heldFrame.position.set(0, (heldStrip - HELD_EDGE) / 2 * unit, -HELD_DIST);
}
// Take an item out, from the journal or with C: exactly as if you had picked it up. Whatever opens an item notes itself in
// lastItem, so C brings it back. It starts with the boarding pass.
function takeOut(tex) { lastItem = () => takeOut(tex); showInspect(tex); resumeLook(); }
let lastItem = () => takeOut(passTex);
// What the player has yet to learn: the journal (a subtitle at the start; the button in the corner shows its key), and C (on
// the prompt line for a while after the first item is put down)
const learn = { journal: true, items: true, until: 0 };

// ---------------------------------------------------------------------------
// Agent, keypad and gate state
// ---------------------------------------------------------------------------
// On-screen seat entry panel, shown on the right while you talk to the agent (the agent's screen stays in view)
const seatPad = document.createElement('div'); seatPad.id = 'seatPad'; seatPad.hidden = true;
seatPad.innerHTML = `<div class="pad-title">Enter your seat</div><div class="pad-display" id="padDisplay">_</div>
  <div class="pad-keys">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'A', 'B', 'C', 'D', 'E', 'F', 'G'].map(k => `<button data-k="${k}">${k}</button>`).join('')}</div>
  <div class="pad-actions"><button data-k="CLEAR" class="pad-clear">Clear</button><button data-k="ENTER" class="pad-enter">Enter</button></div>
  <div class="pad-hint">E to step away</div>`;
document.body.appendChild(seatPad);
seatPad.addEventListener('mousedown', e => e.stopPropagation());
seatPad.addEventListener('click', e => { e.stopPropagation(); const k = e.target.closest('button')?.dataset.k; if (k) enterKey(k); });
function updateSeatPad() {
  seatPad.hidden = !(terminalActive && !checkedIn);
  const waiting = performance.now() < retryAt;
  seatPad.querySelector('#padDisplay').textContent = waiting ? `One moment... ${retrySecondsShown}` : (typedSeat || '') + (typedSeat.length < 3 ? '_' : '');
  seatPad.classList.toggle('waiting', waiting);
}
function renderMonitor() {
  updateSeatPad();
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
    // (the armoured van pulls up as you head down the jet bridge: see updateBridgePan)
    say(AGENT_LINES.correct);
    passTex.dispose(); passTex = ticketTexture(ANSWER);
    keep({ id: 'pass', cat: 'Personal', title: 'Your boarding pass', where: '' }, passTex);
    takeOut(passTex);
    const sign = scene.userData.gateSign;
    sign.material.map = screenTexture('V-312 · TOKYO', [{ text: 'M. Vale · Seat 5D', color: '#7fe3d8', size: 44 }, { text: 'Please board now', size: 34 }], { titleSize: 62 });
    sign.material.needsUpdate = true;
    pendingReveal = true; // the gate doors open where you stand once the pass is put away, see hideInspect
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
  if (introT >= 0 || bridgePan || nap) return setPrompt('<kbd>Space</kbd> skip');
  if (foldCard.isOpen) return setPrompt(''); // it has its own help line
  if (skyBar.isOpen) return setPrompt(skyBar.solved ? '<kbd>E</kbd> step back' : '<kbd>Click</kbd> a waypoint to fly there &nbsp; <kbd>Right-click</kbd> cross one out &nbsp; <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> lights &nbsp; <kbd>E</kbd> step back');
  if (doorReveal) return setPrompt('');
  if (ifeActive) return setPrompt('<kbd>0-9</kbd> channel &nbsp; <kbd>Enter</kbd> tune &nbsp; <kbd>Arrows</kbd> slide tiles &nbsp; <kbd>Click</kbd> the screen &nbsp; <kbd>E</kbd> look up');
  if (orderTerminal.isOpen) return setPrompt(''); // the panel has its own buttons
  if (terminalActive) return setPrompt('Type your seat or use the panel &nbsp; <kbd>Enter</kbd> submit &nbsp; <kbd>E</kbd> step away');
  if (inspecting) return setPrompt(pendingReveal ? '<kbd>E</kbd> put your boarding pass away and board' : inspecting === skyBar.menuItem && lightsKnown && inLounge() ? '<kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> lights &nbsp; <kbd>E</kbd> put it down' : '<kbd>E</kbd> put it down');
  if (!controls.isLocked) return setPrompt('<kbd>E</kbd> look around');
  if (seated && !target) return setPrompt(seatbeltOn ? 'Seat belt sign on &nbsp; <kbd>Mouse</kbd> look around, aim at the window to look out' : '<kbd>E</kbd> stand up');
  if (peering) return setPrompt('<kbd>Mouse</kbd> look around &nbsp; <kbd>E</kbd> step back &nbsp; <kbd>Q</kbd> lower the shade');
  if (target?.userData.kind === 'window' && target.userData.shade.open) return setPrompt('<kbd>E</kbd> Look outside &nbsp; <kbd>Q</kbd> lower the shade');
  if (target) return setPrompt(target.userData.idle ? target.userData.label : `<kbd>E</kbd> ${target.userData.label}`);
  if (learn.items && performance.now() < learn.until) return setPrompt('<kbd>C</kbd> look at that again');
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
// Things carried in front of the camera (your boarding pass, hands) ride inside the aircraft after take-off: never aim at them
// Headphones held up in your hand for a moment after the bag is stowed (drawn in the overlay pass, see renderOverlay)
const heldHeadphones = (() => {
  const g = new THREE.Group(); g.visible = false; camera.add(g); g.position.set(0.32, -0.26, -0.62);
  const shell = material('#1d2026', 0.35, 0.3), pad = material('#2b2f36', 0.85, 0), metal = material('#b9bec4', 0.3, 0.9);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.011, 10, 32, Math.PI), shell); band.rotation.z = 0; g.add(band);
  for (const s of [-1, 1]) {
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.035, 0.012), metal); yoke.position.set(s * 0.085, -0.012, 0); g.add(yoke);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.026, 24), shell); cup.rotation.z = Math.PI / 2; cup.position.set(s * 0.09, -0.045, 0); g.add(cup);
    const cushion = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.009, 8, 20), pad); cushion.rotation.y = Math.PI / 2; cushion.position.set(s * 0.078, -0.045, 0); g.add(cushion);
  }
  const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-0.1, -0.06, 0), new THREE.Vector3(-0.12, -0.14, 0.02), new THREE.Vector3(-0.05, -0.2, 0.03), new THREE.Vector3(-0.02, -0.26, 0)]), 20, 0.0025, 6), shell); g.add(cable);
  const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.03, 8), metal); plug.position.set(-0.02, -0.275, 0); g.add(plug);
  g.rotation.set(0.25, -0.5, 0.1);
  g.traverse(c => c.layers.set(1)); // overlay layer (see renderOverlay)
  return g;
})();
let headphonesUntil = 0;
function showHeldHeadphones() { heldHeadphones.visible = true; headphonesUntil = performance.now() + 4500; }
// Held and inspected things (the boarding pass, close-up cards and notes) live on layer 1 and are drawn in their
// own pass after the scene, on a cleared depth buffer, so nothing in the world (stickers, glass, decals) can ever
// show through them, and ambient occlusion never shades them.
const OVERLAY = 1;
function toOverlay(o) { o.traverse(c => c.layers.set(OVERLAY)); }
{
  const amb = new THREE.AmbientLight('#ffffff', 1.4), key = new THREE.DirectionalLight('#fff4e6', 1.6);
  key.position.set(0.5, 1, 0.6); amb.layers.set(OVERLAY); key.layers.set(OVERLAY); camera.add(amb, key, key.target);
}
function renderOverlay() {
  if (heldHeadphones.visible && performance.now() > headphonesUntil) heldHeadphones.visible = false;
  if (heldHeadphones.visible) { toOverlay(heldHeadphones); heldHeadphones.rotation.y = -0.5 + 0.15 * Math.sin(performance.now() / 600); }
  const carrying = galleyStations.held.visible && !inspecting; // one thing in your hands at a time
  document.body.classList.toggle('carrying', carrying); // the prompt sits above a carried tray
  galleyStations.held.traverse(c => c.layers.set(carrying ? OVERLAY : 5));
  if (inspecting) { fitHeld(); toOverlay(heldFrame); }
  if (!inspecting && !heldHeadphones.visible && !carrying) return;
  const bg = scene.background, fog = scene.fog, env = scene.environment;
  scene.background = null; scene.fog = null;
  camera.layers.set(OVERLAY); renderer.autoClear = false; renderer.clearDepth();
  renderer.render(scene, camera);
  camera.layers.set(0); renderer.autoClear = true; scene.background = bg; scene.fog = fog; scene.environment = env;
}
function underCamera(o) { while (o) { if (o === camera) return true; o = o.parent; } return false; }
const shown = o => { while (o) { if (!o.visible) return false; o = o.parent; } return true; }; // three.js aims at hidden things too
function rayTarget(usePointer) {
  raycaster.setFromCamera(usePointer ? pointer : new THREE.Vector2(0, 0), camera);
  raycaster.far = usePointer ? 3.6 : 3.25;
  if (usePointer) return raycaster.intersectObjects(physicalButtons, false).find(h => h.distance < 3.5)?.object || null;
  const hit = raycaster.intersectObjects(world.children, true).find(h => h.object.material !== M.glass && !underCamera(h.object) && shown(h.object));
  if (!hit || hit.distance > 3.2) return null;
  // The window bezels are one merged mesh: aiming at one picks the window it surrounds.
  const hp = toCabinSpace(hit.point.clone()); // shades live in cabin space, which moves once we take off
  const obj = hit.object.userData.nearestShade ? shades.find(s => s.group.position.distanceTo(hp) < 0.4)?.group || null : interactiveAncestor(hit.object);
  if (obj && (obj.userData.kind === 'key' || obj.userData.kind === 'enter')) { obj.userData.label = 'Talk to the gate agent'; }
  return obj;
}
function interact(obj) {
  if (!obj) return;
  const kind = obj.userData.kind;
  if (kind === 'clue') { if (obj.userData.closeup === safetyCardTex && !hasSafetyCard) { hasSafetyCard = true; showCaption(null, 'Someone has circled four rows on this card in pen. You keep it.', 5000); }
    const { closeup, note } = obj.userData; keep(note, closeup);
    if (note) takeOut(closeup); else showInspect(closeup); // a live screen on the wall is not something you can take out again
    return; }
  if (kind === 'remark') { const l = typeof obj.userData.line === 'function' ? obj.userData.line() : obj.userData.line; ({ rattle: playRattle, voice: playVoice, cloth: playCloth })[obj.userData.sound]?.(); showCaption(l[0], l[1], 4500); return; }
  if (kind === 'agent' || kind === 'key' || kind === 'enter') openTerminal();
  if (kind === 'dial') turnDial(obj);
  if (kind === 'binEnter') pressBinEnter();
  if (kind === 'window') { const s = obj.userData.shade; if (s.open) startPeer(s); else toggleShade(s); }
  if (kind === 'seat') { if (binOpen && !stowAnim) sitDown(); else if (!binOpen) { playVoice(); showCaption('Flight attendant', 'Bag in the bin first, please, M. Vale. The one right above you.', 4000); } }
  if (kind === 'ife') openIFE();
  if (kind === 'jack') useJack();
  if (kind === 'galleyDrawer') galleyDrawer.use();
  if (kind === 'callButton') pressCallButton();
  if (kind === 'orderTerminal') useOrderTerminal();
  if (kind === 'station') mealService.use(obj.userData.station);
  if (kind === 'mealSeat') useMealSeat(obj.userData.seat);
  if (kind === 'mask') pullMask(obj.userData.set);
  if (kind === 'inkedCard') takeCard();
  if (kind === 'moodLight') skyBar.toggle(obj.userData.light);
  if (kind === 'lightList') takeLightList();
  if (kind === 'skyChart') openSkyChart();
}

// Taking seat 5D ends Room 01 for now.
let seated = false;
function sitDown() {
  const seat = scene.userData.mySeat;
  seated = true; hideInspect(); target = null;
  camera.position.copy(toCabinSpace(seat.localToWorld(new THREE.Vector3(seat.userData.seatX, 1.34, 0.08))));
  camera.lookAt(seat.localToWorld(new THREE.Vector3(seat.userData.seatX, 1.1, -3)));
  if (!flight) { seatbeltOn = true; setTimeout(startTakeoff, 1200); }
  else if (braceStage === 'tired') startNap(); // puzzle 6
}
function standUp() {
  if (seatbeltOn) { showCaption('Cabin', 'Please stay seated while the seat belt sign is on.', 2500); return; }
  const seat = scene.userData.mySeat;
  seated = false;
  feetY = 0; camera.position.set(AC.x + 1.85, EYE, seat.position.z);
}

renderer.domElement.addEventListener('mousemove', e => { updatePointer(e); if (skyBar.isOpen) renderer.domElement.style.cursor = skyBar.hover(pointer); });
renderer.domElement.addEventListener('contextmenu', e => { if (!skyBar.isOpen) return; e.preventDefault(); updatePointer(e); skyBar.click(pointer, true); });
renderer.domElement.addEventListener('click', () => {
  if (ifeActive || orderTerminal.isOpen || foldCard.isOpen) return;
  if (skyBar.isOpen) { skyBar.click(pointer); return; } // puzzle 7
  if (terminalActive) {
    const hit = rayTarget(true);
    if (hit) enterKey(hit.userData.value);
    return;
  }
  if (!controls.isLocked) { controls.lock(); return; }
  if (target) interact(target);
});
// New Game: the menu sits over a view of V-312 at the gate; starting glides the camera across the apron,
// through the terminal glass and down to the player's spot in the gate lounge.
const INTRO = {
  duration: 10.5,
  // Wide sweeping Steadicam glide: hero view of V-312, smoothly around the starboard side, through the glass bay, settling straight into Gate 03.
  path: new THREE.CatmullRomCurve3([
    [-23, 5.1, -58],
    [-18.8, 4.95, -42],
    [-13.4, 4.15, -20],
    [-10.8, 2.7, 1.5],
    [-6.8, 2.0, 7.6],
    [-2.4, 1.72, 8.32],
    [0, 1.66, 8.4],
  ].map(p => new THREE.Vector3(...p)), false, 'centripetal'),
  // Dedicated smooth look-target curve so yaw/pitch glide continuously without snapping around path corners
  lookPath: new THREE.CatmullRomCurve3([
    [-23, 2.8, -24],
    [-21.5, 2.9, -16],
    [-18, 2.6, -4],
    [-10, 2.2, 2],
    [-3.5, 1.85, 2.5],
    [-0.8, 1.7, 1.0],
    [0, 1.66, 0],
  ].map(p => new THREE.Vector3(...p)), false, 'centripetal'),
};
let introT = -1, introStart = 0, gameStarted = false;
const fadeEl = document.querySelector('#fade'), introCard = document.querySelector('#introCard');
const controlsModal = document.querySelector('#controlsModal');
const controlsButton = document.querySelector('#controlsButton');
const controlsClose = document.querySelector('#controlsClose');
const introLook = new THREE.Vector3();
function setIntroCamera(t) {
  const s = Math.min(1, Math.max(0, t));
  // Smootherstep ease for silky acceleration and zero-jerk deceleration into the start position
  const e = s * s * s * (s * (s * 6 - 15) + 10);
  camera.position.copy(INTRO.path.getPointAt(e));
  INTRO.lookPath.getPointAt(e, introLook);
  camera.lookAt(introLook);
}
function startNewGame() {
  if (gameStarted) return;
  gameStarted = true; introT = 0; introStart = performance.now();
  if (controlsModal) controlsModal.hidden = true;
  keep({ id: 'pass', cat: 'Personal', title: 'Your boarding pass', where: '', silent: true }, passTex); keep({ id: 'booking', ...DOCS.booking, silent: true });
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
  // (the secured consignment arrives outside the gate windows once you board: see submitSeat)
  if (!checkedIn) setTimeout(() => { if (!checkedIn && learn.journal) showCaption(null, 'Your boarding pass is tucked in your journal. Everything you read goes in there too.', 7000); }, 1200);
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
if (controlsButton && controlsModal) {
  controlsButton.addEventListener('click', () => { controlsModal.hidden = false; });
  controlsClose?.addEventListener('click', () => { controlsModal.hidden = true; });
  controlsModal.addEventListener('click', e => { if (e.target === controlsModal) controlsModal.hidden = true; });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !controlsModal.hidden) controlsModal.hidden = true; });
}
// Esc always hands the mouse back to the player and leaves it there; E always goes back to looking around, at once
// (look.js), closing whatever screen or page is open. That E never also uses the thing you happen to be aiming at.
function resumeLook() { controls.lock(); }
controls.addEventListener('lock', () => { renderer.domElement.style.cursor = 'none'; if (terminalActive) closeTerminal(); if (ifeActive) closeIFE(); orderTerminal.close(); foldCard.close(); skyBar.close(); journal.close(); });
controls.addEventListener('unlock', () => { renderer.domElement.style.cursor = 'default'; });

addEventListener('keydown', e => {
  if (!gameStarted) return;
  const isE = e.key.toLowerCase() === 'e';
  if (e.repeat && /^[ecj]$/i.test(e.key)) return; // one press, one action: holding E must not close a screen and open it again
  if ((introT >= 0 || bridgePan || nap) && isE) { resumeLook(); return; }
  if (introT >= 0) { if (e.code === 'Space') finishIntro(); return; }
  if (bridgePan) { if (e.code === 'Space') cargo.skip(); return; }
  if (nap) { if (e.code === 'Space') { e.preventDefault(); skipNap(); } return; }
  if (/^[123]$/.test(e.key) && (skyBar.isOpen || (lightsKnown && inLounge())) && !journal.isOpen) { if (!e.repeat) skyBar.toggle(e.key - 1); return; } // the lounge lights, once you have found the switches
  if (skyBar.isOpen) { if (e.key === 'Escape') skyBar.close(); else if (isE) { skyBar.close(); resumeLook(); } else if (e.key === 'Backspace') { e.preventDefault(); skyBar.undo(); } return; }
  if (foldCard.isOpen) { foldCard.key(e); return; }
  if (journal.isOpen) { journal.key(e); return; }
  if (ifeActive) { ifeKey(e); return; }
  if (orderTerminal.isOpen) { orderTerminal.key(e); return; }
  if (terminalActive) {
    if (e.key === 'Escape') { closeTerminal(); return; }
    if (isE && !typedSeat) { closeTerminal(); resumeLook(); return; } // after a row number, E is a seat letter
    if (e.key === 'Enter') { submitSeat(); return; }
    if (e.key === 'Backspace' || e.key === 'Delete') { if (performance.now() >= retryAt) { typedSeat = typedSeat.slice(0, -1); renderMonitor(); } return; }
    if (/^[0-9a-f]$/i.test(e.key)) { enterKey(e.key); return; }
    return;
  }
  if (isE && !controls.isLocked) { hideInspect(); resumeLook(); return; }
  if (e.key === 'Escape' && controls.isLocked) { controls.unlock(); return; }
  const k = e.key.toLowerCase();
  if (k === 'c') { if (inspecting) hideInspect(); else { learn.items = false; lastItem(); } return; } // the last thing you looked at
  if (k === 'j') { journal.isOpen ? journal.close() : journal.open(); return; }
  if (e.key === 'Escape' || (isE && inspecting)) { hideInspect(); return; }
  if (peering) { if (k === 'q') { toggleShade(peering.shade); endPeer(); } else if (k === 'e' || e.key === 'Escape' || ['w', 'a', 's', 'd'].includes(k)) endPeer(); return; }
  if (k === 'q' && target?.userData.kind === 'window' && target.userData.shade.open) { toggleShade(target.userData.shade); return; }
  if (k === 'e') { if (seated && !target) standUp(); else if (target) interact(target); return; }
  if (e.code === 'Space') { e.preventDefault(); if (!seated && grounded && controls.isLocked) { vy = JUMP_VY; grounded = false; } return; }
  keys.add(e.code);
});
addEventListener('keyup', e => keys.delete(e.code));

// ---------------------------------------------------------------------------
// Movement and collisions
// ---------------------------------------------------------------------------
const RADIUS = 0.2, EYE = 1.66;
let feetY = 0; // height of the floor the player is standing on (0 main deck / terminal, AC.upperY upper deck)
// Walkable floor areas, already inset by the player's radius, each at a floor height. The bridge and cabin open once checked in.
const AREAS = [
  { minX: ROOM.minX, maxX: ROOM.maxX, minZ: ROOM.minZ, maxZ: ROOM.maxZ, y: 0 },
  { minX: -BRIDGE.half + RADIUS, maxX: BRIDGE.half - RADIUS, minZ: BRIDGE.zTurn - BRIDGE.half + RADIUS, maxZ: ROOM.minZ + 0.3, y: 0, boarding: true },
  { minX: BRIDGE.xEnd + 0.3, maxX: BRIDGE.half - RADIUS, minZ: BRIDGE.zTurn - BRIDGE.half + RADIUS, maxZ: BRIDGE.zTurn + BRIDGE.half - RADIUS, y: 0, boarding: true },
  { minX: AC.x + 3.0, maxX: BRIDGE.xEnd + 0.45, minZ: AC.doorZ - AC.doorHalf + RADIUS, maxZ: AC.doorZ + AC.doorHalf - RADIUS, y: 0, boarding: true },
  { minX: AC.x - 3.2, maxX: AC.x + 3.2, minZ: CABIN.front + RADIUS, maxZ: CABIN.mainBack - RADIUS, y: 0, boarding: true, main: true },
  { minX: AC.x - 3.35, maxX: AC.x + 3.35, minZ: CABIN.upperFront + RADIUS, maxZ: CABIN.back - RADIUS, y: AC.upperY, boarding: true },
];
const STAIR = CABIN.stair, CREW_STAIR = CABIN.crewStair;
const HEAD_CLEAR = 0.16; // clearance above eye level so your head never glitches through ceilings, lights, or bins
// Lowest physical overhead surface (ceiling panel, light fixture, soffit, exit sign, or overhead bin) directly above (x, z).
function ceilingHeightAt(x, z, from) {
  const lx = x - AC.x;
  // Terminal Gate 03
  if (x >= ROOM.minX - 0.2 && x <= ROOM.maxX + 0.2 && z >= ROOM.minZ - 0.2 && z <= ROOM.maxZ + 0.2) {
    return z <= -7.8 + RADIUS ? H - 0.74 : H - 0.03;
  }
  // Aircraft interior (main deck, stairwells, upper deck)
  if (x >= AC.x - 3.9 && x <= AC.x + 3.9 && z >= CABIN.front - 0.2 && z <= CABIN.mainBack + 0.2) {
    const inMainStair = lx >= STAIR.x0 - RADIUS && lx <= STAIR.x1 + RADIUS && z >= STAIR.z0 && z <= STAIR.z1;
    const inCrewStair = lx >= CREW_STAIR.x0 - RADIUS && lx <= CREW_STAIR.x1 + RADIUS && z >= CREW_STAIR.z0 && z <= CREW_STAIR.z1;
    const AS = CABIN.aftStair, inAftStair = Math.abs(lx) < AS.half && Math.abs(z - AS.z) < AS.half && (from >= 0.05 || Math.abs(Math.atan2(lx, AS.z - z)) > AS.gap);
    if ((from >= 1.5 && z <= CABIN.back + 0.2) || inMainStair || inCrewStair || inAftStair) {
      const rx = AC.r - 0.12;
      const hullY = AC.cy + rx * AC.sy * Math.sqrt(Math.max(0, 1 - (lx / rx) * (lx / rx)));
      return Math.min(UPPER_CEIL - 0.05, hullY - 0.04);
    }
    // Overhead bins on main deck
    const ecoBinZ = CABIN.ecoBins.some(([z0, z1]) => z >= z0 - RADIUS && z <= z1 + RADIUS);
    const inBinZ = (z >= -17.0 - RADIUS && z <= -5.6 + RADIUS) || ecoBinZ;
    const bizMidZ = z >= -17.0 - RADIUS && z <= -5.6 + RADIUS;
    const ecoMidZ = ecoBinZ;
    if (inBinZ && Math.abs(lx) >= 2.5 - RADIUS) return BIN.y0 - 0.05;
    if (bizMidZ && Math.abs(lx) <= 1.25 + RADIUS) return BIN.y0 - 0.05;
    if (ecoMidZ && Math.abs(lx) <= 0.5 + RADIUS) return BIN.y0 - 0.05;
    // Doorway / bulkhead headers
    if (Math.abs(z - (-17.3)) < 0.12 + RADIUS && ((lx > -1.85 && lx < -0.95) || (lx > 1.3 && lx < 2.45))) return 2.14;
    if (Math.abs(z - (-27.5)) < 0.12 + RADIUS && Math.abs(lx) < 0.78) return 2.11;
    if (Math.abs(z - (-2.86)) < 0.12 + RADIUS) return 2.33;
    return MAIN_CEIL - 0.04;
  }
  // Jet bridge / walkway (Section A & Section B): keep head cleanly below slats, strip lights, light panels, frames & exit sign
  if (Math.abs(x) < 0.35 + RADIUS && Math.abs(z - (-12.78)) < 0.08 + RADIUS) return 2.12;
  return 2.50;
}
// Inside the rear stair shaft: the spiral's height at this angle, the flat standing space by the door on each deck, or null where you
// can't stand. Undefined outside the shaft. The angle runs from the door (forward) towards starboard.
function aftStairFloor(lx, z, from) {
  const S = CABIN.aftStair, dz = z - S.z;
  if (Math.abs(lx) >= S.half - 0.04 || Math.abs(dz) >= S.half - 0.04) return undefined;
  const r = Math.hypot(lx, dz), a = Math.atan2(lx, -dz);
  if (r < S.r0 + RADIUS + 0.04) return null;
  if (Math.abs(a) < S.gap) {
    const y = from < AC.upperY / 2 ? 0 : AC.upperY;
    return Math.abs(y - from) < 0.5 && (r < S.r1 - 0.18 || Math.abs(a) < S.gap - 0.17) ? y : null;
  }
  const y = AC.upperY * ((a < 0 ? a + 2 * Math.PI : a) - S.gap) / (2 * Math.PI - 2 * S.gap);
  return r < S.r1 - 0.18 && Math.abs(y - from) < 0.5 ? y : null;
}
// Floor height for (x, z) reached from a floor at `from`, or null if the player can't stand there.
function floorAt(x, z, from) {
  if (!checkedIn && x < ROOM.minX - 1) return null;
  const lx = x - AC.x;
  // On the central staircase: a ramp from the main deck (foot at the forward end, z0) up to the upper deck (aft, z1).
  if (checkedIn && lx >= STAIR.x0 + RADIUS && lx <= STAIR.x1 - RADIUS && z >= STAIR.z0 && z <= STAIR.z1) {
    const y = AC.upperY * (z - STAIR.z0) / (STAIR.z1 - STAIR.z0);
    if (Math.abs(y - from) < 0.5) return y;
  }
  // On the port crew ladder: a steep ramp climbing sideways towards the port wall (-X) from the crew door (x1) to the upper hatch (x0).
  if (checkedIn && lx >= CREW_STAIR.x0 && lx <= CREW_STAIR.x1 && z >= CREW_STAIR.z0 + RADIUS * 0.5 && z <= CREW_STAIR.z1 - RADIUS * 0.5) {
    const y = AC.upperY * (CREW_STAIR.x1 - lx) / (CREW_STAIR.x1 - CREW_STAIR.x0);
    if (Math.abs(y - from) < 0.55) return y;
  }
  const aft = checkedIn ? aftStairFloor(lx, z, from) : undefined;
  if (aft !== undefined) return aft;
  for (const a of AREAS) {
    if ((a.boarding && !checkedIn) || Math.abs(a.y - from) >= 0.5) continue;
    if (x < a.minX || x > a.maxX || z < a.minZ || z > a.maxZ) continue;
    // On the main deck you can't walk sideways into the central stairs or under the rising crew ladder.
    if (a.main && lx > STAIR.x0 - RADIUS && lx < STAIR.x1 + RADIUS && z > STAIR.z0 + 0.3 && z < STAIR.z1 + RADIUS) continue;
    if (a.main && lx > CREW_STAIR.x0 - RADIUS && lx < CREW_STAIR.x1 - 0.18 && z > CREW_STAIR.z0 - RADIUS && z < CREW_STAIR.z1 + RADIUS) continue;
    // On the upper deck you can't fall into the open port crew ladder hatch (leaving the aft edge open to step off onto the Crew Rest landing).
    if (a.y === AC.upperY && lx > CREW_STAIR.x0 - 0.06 && lx < CREW_STAIR.x1 + 0.06 && z > CREW_STAIR.z0 - 0.06 && z < CREW_STAIR.z1 - 0.12) continue;
    return a.y;
  }
  return null;
}
function supportHeightAt(x, z, baseFloor, footY) {
  let top = 0;
  for (const c of colliders) {
    if (c.on === false || c.yMax <= baseFloor || c.yMax > baseFloor + 1.55) continue;
    if (x > c.minX - RADIUS && x < c.maxX + RADIUS && z > c.minZ - RADIUS && z < c.maxZ + RADIUS && c.yMax <= footY + 0.18) {
      top = Math.max(top, c.yMax - baseFloor);
    }
  }
  return top;
}
function blocked(x, z, from = feetY, footY = from + jumpH) {
  const y = floorAt(x, z, from);
  if (y === null) return true;
  const tol = (vy !== 0 || jumpH > 0) ? 0.14 : 0.02;
  return colliders.some(c => c.on !== false && footY >= c.yMin && footY < c.yMax - tol && x > c.minX - RADIUS && x < c.maxX + RADIUS && z > c.minZ - RADIUS && z < c.maxZ + RADIUS);
}
function placeAt(x, z) { feetY = floorAt(x, z, feetY) ?? feetY; camera.position.set(x, feetY + EYE + jumpH, z); }
// Jumping: Space gives an upward kick; you can clear low items and land on top of them, while respecting ceilings, lights, and overhead bins.
let vy = 0, jumpH = 0, grounded = true;
const GRAVITY = 13, JUMP_VY = 5.6;
function move(dt) {
  const prev = camera.position.clone();
  const lxNow = prev.x - AC.x;
  const onCrewLadder = checkedIn && lxNow >= CREW_STAIR.x0 + 0.02 && lxNow <= CREW_STAIR.x1 - 0.02 && prev.z >= CREW_STAIR.z0 && prev.z <= CREW_STAIR.z1 && feetY < AC.upperY - 0.03;
  const onMainStair = checkedIn && lxNow >= STAIR.x0 && lxNow <= STAIR.x1 && prev.z >= STAIR.z0 + 0.05 && prev.z <= STAIR.z1 - 0.05 && feetY > 0.05 && feetY < AC.upperY - 0.05;
  // Deliberate ladder climb speed (~3 s for 3 m vertical) vs normal walking speed
  const s = (onCrewLadder ? 0.42 : onMainStair ? 2.4 : 3.5) * dt;
  if (keys.has('KeyW') || keys.has('ArrowUp')) controls.moveForward(s);
  if (keys.has('KeyS') || keys.has('ArrowDown')) controls.moveForward(-s);
  if (keys.has('KeyA') || keys.has('ArrowLeft')) controls.moveRight(-s);
  if (keys.has('KeyD') || keys.has('ArrowRight')) controls.moveRight(s);
  const next = camera.position.clone();
  if (!blocked(next.x, next.z)) placeAt(next.x, next.z);
  else if (!blocked(next.x, prev.z)) placeAt(next.x, prev.z);
  else if (!blocked(prev.x, next.z)) placeAt(prev.x, next.z);
  else camera.position.copy(prev);
  const support = supportHeightAt(camera.position.x, camera.position.z, feetY, feetY + jumpH);
  const ceilY = ceilingHeightAt(camera.position.x, camera.position.z, feetY);
  const maxJumpH = Math.max(0, ceilY - HEAD_CLEAR - EYE - feetY);
  if (!grounded || vy !== 0 || jumpH > support) {
    vy -= GRAVITY * dt;
    jumpH += vy * dt;
    if (jumpH > maxJumpH) { jumpH = maxJumpH; if (vy > 0) vy = 0; }
    if (vy <= 0 && jumpH <= support) { jumpH = support; vy = 0; grounded = true; }
    else if (jumpH < 0) { jumpH = 0; vy = 0; grounded = true; }
    else grounded = false;
  } else if (support > jumpH) {
    jumpH = Math.min(support, maxJumpH);
  }
  camera.position.y = feetY + EYE + Math.min(jumpH, maxJumpH);
}

// Jet bridge: a few steps after the left turn towards the aircraft, the view swings left (aft) to the armoured van
// coming up the service road, then cuts to the apron for the loading (story/cargoScene.js), then back to where you
// stood. Space skips it. Returns true while it holds the camera.
let bridgePan = null, bridgePanDone = false;
const _panTarget = new THREE.Vector3(), _panM = new THREE.Matrix4();
// The jet bridge's truss posts sit right beside the glass: find the nearest spot (a step at most) whose view of the
// service road is clear of them, so the pan never ends on a post.
function clearBridgeSpot(p) {
  const rc = new THREE.Raycaster(), o = new THREE.Vector3(), d = new THREE.Vector3(); rc.far = 4;
  const aims = [52, 44, 36].flatMap(z => [-13.3, -9.8, -6.3].map(x => new THREE.Vector3(x, APRON_Y + 1.5, z))); // the van, with a margin either side
  let best = null, bestD = Infinity;
  for (let dx = -1.2; dx <= 1.2001; dx += 0.15) for (const z of [-20.2, -19.9, -19.6, -19.3]) {
    o.set(p.x + dx, p.y, z); const dist = Math.hypot(dx, z - p.z);
    if (dist >= bestD || o.x > -14 || o.x < BRIDGE.xEnd + 0.8) continue;
    const clear = aims.every(a => { rc.set(o, d.subVectors(a, o).normalize()); return !rc.intersectObjects(world.children, true).some(h => h.object.visible && !h.object.material?.transparent); });
    if (clear) { best = o.clone(); bestD = dist; }
  }
  return best || p.clone();
}
function updateBridgePan() {
  const now = performance.now(), p = camera.position;
  if (!bridgePan) {
    if (bridgePanDone || !checkedIn || flight || p.x > -14.5 || p.x < BRIDGE.xEnd + 1 || // past the catering truck, which hides the service road nearer the terminal
        Math.abs(p.z - BRIDGE.zTurn) > BRIDGE.half) return false;
    bridgePanDone = true;
    cargo.start(now);
    bridgePan = { t0: now, from: camera.quaternion.clone(), view: new THREE.Quaternion(), fov: camera.fov, fromPos: p.clone(), spot: clearBridgeSpot(p) };
  }
  const t = (now - bridgePan.t0) / 1000, sm = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  const T = cargo.state.t, over = cargo.state.done || T >= cargo.END;
  // A quick dip to black hides the cut out to the apron and the cut back
  document.body.classList.toggle('film', !over); filmDip.style.opacity = Math.max(0, 1 - Math.abs(T - cargo.CUT) / 0.3, 1 - Math.abs(T - cargo.END) / 0.35);
  if (over) {
    camera.position.copy(bridgePan.spot); camera.quaternion.copy(bridgePan.from);
    if (camera.fov !== bridgePan.fov) { camera.fov = bridgePan.fov; camera.updateProjectionMatrix(); }
    if (!cargo.state.done && T < cargo.END + 0.35) return true;
    filmDip.style.opacity = 0; bridgePan = null; return false;
  }
  quality.refreshShadows(); // the van and the crates carry their shadows with them
  if (cargo.shot(camera)) return true;
  cargo.van.getWorldPosition(_panTarget); _panTarget.y += 1.2;
  bridgePan.view.setFromRotationMatrix(_panM.lookAt(p, _panTarget, camera.up));
  const k = sm(t / 1.0);
  p.lerpVectors(bridgePan.fromPos, bridgePan.spot, k); // step to the clear spot as you turn, and stay there
  camera.quaternion.slerpQuaternions(bridgePan.from, bridgePan.view, k);
  camera.fov = bridgePan.fov + (30 - bridgePan.fov) * k; camera.updateProjectionMatrix(); // a slight zoom: the van is a long way off
  return true;
}
const filmBars = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'filmBars' }));
const filmDip = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'filmDip' }));
// Gate door reveal after check-in. Returns true while it holds the camera.
function updateDoorReveal() {
  if (!doorReveal) return false;
  const now = performance.now();
  if (now < doorReveal.start) return true;
  if (!doorsOpening) { doorsOpening = true; hideInspect(); doorReveal.from = camera.quaternion.clone(); doorReveal.fromPos = camera.position.clone(); }
  const t = Math.min(1, (now - doorReveal.start) / 1300), e = t * t * (3 - 2 * t);
  camera.quaternion.slerpQuaternions(doorReveal.from, doorReveal.to, e);
  camera.position.lerpVectors(doorReveal.fromPos, doorReveal.vantage, e);
  if (now >= doorReveal.end) doorReveal = null;
  return true;
}
// ---------------------------------------------------------------------------
// Take-off: once your bag is stowed and you sit in 5D, V-312 taxis, rolls down a runway and climbs out.
// The aircraft's parts move together in one group; the camera rides along inside it, so the cabin keeps working.
// ---------------------------------------------------------------------------
let flight = null, seatbeltOn = false;
const planeGroup = new THREE.Group(); planeGroup.name = 'V-312 (moving)'; planeGroup.userData.carrier = true;
function toCabinSpace(v) { return camera.parent === planeGroup ? planeGroup.worldToLocal(v) : v; }
function toWorldFromCabin(v) { return camera.parent === planeGroup ? planeGroup.localToWorld(v) : v; }
function seatTarget() { const t = rayTarget(false); return !nap && ['window', 'ife', 'clue', 'jack'].includes(t?.userData.kind) ? t : null; }
// Everything outside the aircraft that its swept path (fuselage, wings and tail, from here to the end of the runway) would pass through
function inTakeoffPath() {
  const pb = new THREE.Box3(); for (const o of AIRCRAFT_PARTS) pb.expandByObject(o);
  const sweep = new THREE.Box3(new THREE.Vector3(pb.min.x - 1, pb.min.y - 0.5, -1e5), new THREE.Vector3(pb.max.x + 1, pb.max.y + 1, pb.max.z + 1));
  const out = [], b = new THREE.Box3();
  for (const o of world.children) {
    if (o === planeGroup || AIRCRAFT_PARTS.includes(o) || o.isLight) continue;
    b.setFromObject(o); if (b.isEmpty() || !b.intersectsBox(sweep)) continue;
    const s = b.getSize(new THREE.Vector3());
    if (s.y < 0.06 && b.max.y < APRON_Y + 0.1) continue; // ground paint and the apron itself
    out.push(o);
  }
  return { out, pb };
}
// Crew to their jumpseats for take-off (and back on their feet when the service starts)
function crewSeated(on) {
  const js = scene.userData.jumpseats; if (!js) return;
  for (const p of [scene.userData.attendant, scene.userData.crew2]) if (p) p.visible = !on;
  for (const o of js.folded) o.visible = !on;
  for (const o of [...js.open, ...js.crew]) o.visible = on;
}
function startTakeoff() {
  if (flight) return;
  BOARDING_DOOR.close(); // the crew close and arm the boarding door as the jet bridge pulls away
  crewSeated(true);
  cargo.finish();
  world.add(planeGroup);
  for (const o of AIRCRAFT_PARTS) planeGroup.add(o);
  planeGroup.add(camera);
  // The jet bridge pulls away and the ramp clears: nothing may be left in the aircraft's path (the terminal itself is clear of the wingtip).
  // The old backdrop ring of mountains is replaced by the country built below.
  for (const o of inTakeoffPath().out) if (o.name !== 'Terminal facade below gate level' && !o.userData.batched) { o.visible = false; o.userData.cleared = true; }
  for (const o of world.children) if (o.userData.takeoffHide) o.visible = false;
  for (const o of world.children) if (o.name === 'Mountain') o.visible = false;
  // The airfield and country ahead: runway with markings and lights, a parallel taxiway, hangars, fields, woods, a town and hills
  const G = APRON_Y, sc = new THREE.Object3D();
  const inst = (geo, mat, list) => { const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach(([x, y, z, sx = 1, sy = 1, sz = 1, ry = 0], i) => { sc.position.set(x, y, z); sc.scale.set(sx, sy, sz); sc.rotation.set(0, ry, 0); sc.updateMatrix(); m.setMatrixAt(i, sc.matrix); }); world.add(m); return m; };
  const rnd = (a, b) => a + Math.random() * (b - a);
  // Single procedural patchwork farmland texture eliminates 120 overlapping ground planes and depth flickering
  const landTex = canvasTexture((g, w, h) => {
    const fieldCols = ['#6f8f55', '#829c59', '#9c9258', '#607e48', '#8e7e56', '#74944e', '#a89b66', '#587442'];
    g.fillStyle = '#6f8f55'; g.fillRect(0, 0, w, h);
    let seed = 4219;
    const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const cols = 8, rows = 8, cw = w / cols, ch = h / rows;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      g.fillStyle = fieldCols[Math.floor(rng() * fieldCols.length)];
      g.fillRect(c * cw, r * ch, cw + 1, ch + 1);
      // Subtle crop-row stripes
      g.fillStyle = 'rgba(0,0,0,0.06)';
      if (rng() < 0.65) for (let y = r * ch + 4; y < (r + 1) * ch; y += 8) g.fillRect(c * cw, y, cw, 2);
      else for (let x = c * cw + 4; x < (c + 1) * cw; x += 8) g.fillRect(x, r * ch, 2, ch);
      // Hedgerow border
      g.strokeStyle = 'rgba(42,60,32,0.5)'; g.lineWidth = 3;
      g.strokeRect(c * cw, r * ch, cw, ch);
    }
  }, 1024, 1024);
  landTex.wrapS = landTex.wrapT = THREE.RepeatWrapping;
  landTex.repeat.set(9, 9);
  const landMat = new THREE.MeshStandardMaterial({ map: landTex, roughness: 0.98, metalness: 0 });
  const land = new THREE.Mesh(new THREE.PlaneGeometry(14000, 14000), landMat); land.rotation.x = -Math.PI / 2; land.position.set(AC.x, G - 0.22, -3000); land.userData.noSettle = true; world.add(land);
  const run = new THREE.Mesh(new THREE.PlaneGeometry(46, 4200), material('#4a4f55', 0.95, 0)); run.rotation.x = -Math.PI / 2; run.position.set(AC.x, G + 0.16, -2150); run.userData.noSettle = true; world.add(run);
  for (let z = -160; z > -4200; z -= 30) box('Runway centreline', [0.9, 0.02, 14], [AC.x, G + 0.24, z], M.white, { cast: false }).userData.noSettle = true;
  for (const s of [-1, 1]) box('Runway edge', [0.6, 0.02, 4100], [AC.x + s * 21, G + 0.24, -2150], M.white, { cast: false }).userData.noSettle = true;
  for (let i = 0; i < 8; i++) for (const s of [-1, 1]) box('Threshold bar', [1.8, 0.02, 30], [AC.x + s * (3.5 + i * 2.3), G + 0.24, -95], M.white, { cast: false }).userData.noSettle = true;
  for (const z of [-420, -720]) for (const s of [-1, 1]) for (let k = 0; k < 3; k++) box('Touchdown mark', [1.5, 0.02, 22], [AC.x + s * (7 + k * 2.2), G + 0.24, z], M.white, { cast: false }).userData.noSettle = true;
  plane('Runway number', [AC.x, G + 0.28, -140], [14, 22], canvasTexture((g, w, h) => { g.fillStyle = '#fff'; g.font = '700 300px Arial'; g.textAlign = 'center'; g.fillText('36', w / 2, h * 0.8); }, 400, 400), [-Math.PI / 2, 0, Math.PI]).userData.noSettle = true;
  const lights = [], blue = [];
  for (let z = -80; z > -4200; z -= 50) for (const s of [-1, 1]) lights.push([AC.x + s * 23, G + 0.35, z]);
  inst(new THREE.BoxGeometry(0.4, 0.5, 0.4), material('#fff8d8', 0.4, 0, '#fff4c0', 2), lights);
  const taxiX = AC.x + 90;
  const taxi = new THREE.Mesh(new THREE.PlaneGeometry(24, 4200), material('#565b61', 0.95, 0)); taxi.rotation.x = -Math.PI / 2; taxi.position.set(taxiX, G + 0.12, -2150); taxi.userData.noSettle = true; world.add(taxi);
  for (let z = -40; z > -4200; z -= 45) for (const s of [-1, 1]) blue.push([taxiX + s * 13, G + 0.3, z]);
  inst(new THREE.BoxGeometry(0.35, 0.4, 0.35), material('#3d6cff', 0.4, 0, '#2f5cff', 2), blue);
  inst(new THREE.BoxGeometry(1, 0.02, 1), M.amber, Array.from({ length: 90 }, (_, i) => [taxiX, G + 0.20, -40 - i * 46, 0.3, 1, 14]));
  // taxiway signs (black and yellow boards on legs)
  const signTex = canvasTexture((g, w, h) => { g.fillStyle = '#111'; g.fillRect(0, 0, w / 2, h); g.fillStyle = '#f3c614'; g.fillRect(w / 2, 0, w / 2, h); g.font = '700 110px Arial'; g.textAlign = 'center'; g.fillStyle = '#f3c614'; g.fillText('B', w / 4, h * 0.78); g.fillStyle = '#111'; g.fillText('36↑', w * 0.75, h * 0.78); }, 512, 160);
  for (let z = -200; z > -3000; z -= 400) { const s = plane('Taxiway sign', [AC.x + 34, G + 1.2, z], [4, 1.25], signTex, [0, -Math.PI / 2, 0]); s.material.side = THREE.DoubleSide; }
  // hangars and cargo sheds beside the field
  const hangarMat = material('#c9ced3', 0.7, 0.2), roofMat = material('#8e98a3', 0.6, 0.3), doorMat = material('#5b6b7c', 0.7, 0.2);
  for (let i = 0; i < 7; i++) {
    const z = -260 - i * 190, x = AC.x + 170 + (i % 2) * 30, w = rnd(50, 70), d = rnd(60, 80), h = rnd(18, 26);
    box('Hangar', [d, h, w], [x + d / 2, G + h / 2, z], hangarMat, { cast: false });
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, d, 20, 1, false, Math.PI, Math.PI), roofMat); roof.scale.set(0.35, 1, 1); roof.rotation.z = -Math.PI / 2; roof.position.set(x + d / 2, G + h, z); world.add(roof);
    box('Hangar door', [0.3, h * 0.8, w * 0.8], [x - 0.1, G + h * 0.4, z], doorMat, { cast: false });
  }
  for (let i = 0; i < 10; i++) box('Cargo shed', [rnd(40, 70), rnd(8, 14), rnd(30, 50)], [AC.x - rnd(140, 220), G + 5, -300 - i * 260], i % 2 ? hangarMat : material('#b9a789', 0.8, 0), { cast: false });
  // Woods, town and distant hills sitting cleanly on the patchwork terrain
  const trees = [];
  for (let i = 0; i < 1400; i++) { const s = Math.random() < 0.5 ? -1 : 1, x = AC.x + s * rnd(70, 2400), z = rnd(-6000, 300); if (Math.abs(x - taxiX) < 30) continue; const k = rnd(0.8, 1.6); trees.push([x, G + 5 * k, z, k, k, k]); }
  inst(new THREE.ConeGeometry(3, 10, 7), material('#2f5a34', 0.95, 0), trees);
  const houses = [];
  for (let i = 0; i < 500; i++) houses.push([AC.x - rnd(700, 1700), G + 3, rnd(-3600, -1200), rnd(8, 16), rnd(5, 9), rnd(8, 14), rnd(0, Math.PI)]);
  for (let i = 0; i < 40; i++) houses.push([AC.x - rnd(1000, 1400), G + 15, rnd(-2800, -2000), rnd(14, 24), rnd(25, 60), rnd(14, 24), 0]);
  inst(new THREE.BoxGeometry(1, 1, 1), material('#cfc7b8', 0.85, 0), houses);
  for (let i = 0; i < 9; i++) { const hill = new THREE.Mesh(new THREE.SphereGeometry(rnd(500, 900), 20, 10), material('#5d7a52', 1, 0)); hill.scale.y = 0.22; hill.position.set(AC.x + rnd(-3500, 3500), G - 20, -6500 - rnd(0, 1500)); world.add(hill); }
  // Clouds: warm dusk-tinted cumulus layer the climb passes through, recycled past the windows in cruise
  const cloudMat = new THREE.MeshStandardMaterial({ color: '#f2dfd0', roughness: 0.96, metalness: 0, transparent: true, opacity: 0.92, emissive: '#586985', emissiveIntensity: 0.25 });
  const cloudGeo = new THREE.IcosahedronGeometry(1, 2);
  const clouds = [];
  for (let i = 0; i < 90; i++) {
    const c = new THREE.Group(), n = 4 + (i % 4);
    for (let k = 0; k < n; k++) { const p = new THREE.Mesh(cloudGeo, cloudMat); const r = rnd(14, 28); p.scale.set(r * 1.25, r * 0.48, r * 1.05); p.position.set((k - n / 2) * 14 + rnd(-4, 4), rnd(0, 8), rnd(-10, 10)); c.add(p); }
    const side = i % 2 ? 1 : -1;
    // Keep every cumulus cluster well outside the wingspan & fuselage (>= 145 m lateral offset) so clouds never intersect the cabin
    c.position.set(AC.x + side * rnd(145, 950), i < 60 ? rnd(180, 420) : rnd(140, 200), rnd(-600, -3200));
    world.add(c); clouds.push(c);
  }
  // Keep camera.near well below player RADIUS (0.2) so interior walls never near-clip during/after flight
  camera.near = 0.08; camera.far = 8000; camera.updateProjectionMatrix();
  skyDome.setScale(6800);
  scene.fog.near = 400; scene.fog.far = 6200;
  settleGround(); // the runway, taxiway and their markings get the same layered depth offsets
  flight = { t0: performance.now() + 2500, v: 0, last: performance.now(), done: false, clouds, land };
  seatbeltOn = true; setSeatbeltSign(true); ding();
  for (const s of shades) if (!s.open) { s.open = true; updateShade(s); } // window shades up for take-off, as the crew always ask
  showCaption('Captain', 'Good evening from the flight deck. Window shades up, please. Cabin crew, take your seats for departure.', 6000);
}
function updateTakeoff(now) {
  if (!flight) return;
  const dt = Math.min(0.05, (now - flight.last) / 1000); flight.last = now;
  const t = (now - flight.t0) / 1000;
  if (t < 0) return;
  const sm = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  // speed: a short taxi, a pause on the runway, the take-off roll, then a steady cruise
  const target = t < 4 ? 5 : t < 5.5 ? 0 : 92;
  const accel = t < 5.5 ? 2.5 : 8.5;
  flight.v += Math.sign(target - flight.v) * Math.min(Math.abs(target - flight.v), accel * dt);
  const pitch = 0.24 * sm((t - 14) / 2.2) - 0.24 * sm((t - 26) / 4);
  planeGroup.rotation.x = pitch;
  planeGroup.position.z -= flight.v * Math.cos(pitch) * dt;
  planeGroup.position.y += flight.v * Math.sin(pitch) * dt;
  // a little rumble on the ground, a gentle sway in the air
  const onGround = t < 15;
  planeGroup.position.x = onGround ? (Math.random() - 0.5) * 0.004 * Math.min(1, flight.v / 30) : 0;
  planeGroup.rotation.z = onGround ? 0 : 0.012 * Math.sin(t * 0.5) * sm((t - 16) / 3);
  planeGroup.updateMatrixWorld(true);
  AIRCRAFT_INV_MAT.copy(planeGroup.matrixWorld).invert();
  skyDome.setAltitude(THREE.MathUtils.clamp(planeGroup.position.y / 380, 0, 1));
  if (t > 15.3 && !flight.gearUp) { flight.gearUp = true; playTone([90, 70], 0.4, 0.12); }
  // In the air, clouds that fall behind are sent round to the front again, so the view keeps streaming past
  if (t > 16) {
    const pz = planeGroup.position.z, py = planeGroup.position.y;
    for (const c of flight.clouds) if (c.position.z > pz + 350) {
      const side = Math.random() < 0.5 ? -1 : 1;
      c.position.set(AC.x + side * (145 + Math.random() * 750), t > 26 ? py + (Math.random() < 0.55 ? -(50 + Math.random() * 90) : -20 + Math.random() * 90) : c.position.y, pz - 1800 - Math.random() * 1400);
    }
    flight.land.position.z = Math.min(-3000, pz - 2000);
  }
  if (t > 30 && !flight.done) {
    flight.done = true;
    scene.fog.near = 250; scene.fog.far = 3200;
    climbDone = true; if (!screenPuzzleSolved) setTimeout(() => { playVoice(); showCaption(...LINES.cruisePA, 6500); }, 2500);
    maybeSeatbeltOff();
  }
}
// The seat belt sign stays on after the climb until the seat-back screen puzzle (Room 03) is solved: reaching the
// crew training reel on CH 113. Then, a few seconds later, it dings off.
let climbDone = false, screenPuzzleSolved = false, seatbeltOffQueued = false;
function maybeSeatbeltOff() {
  if (!climbDone || !screenPuzzleSolved || seatbeltOffQueued) return;
  seatbeltOffQueued = true;
  setTimeout(() => { seatbeltOn = false; setSeatbeltSign(false); ding(); showCaption('Cabin', 'The seat belt sign is off. You are free to move about the cabin.', 5000); afterSeatbelt(); }, 4000);
}
// After the seat belt sign goes off: the lavatories show OCCUPIED (still shut) and the crew start the trolley service
function afterSeatbelt() {
  // The lavatories now show OCCUPIED and stay shut until a later puzzle calls openLavatories()
  setLavSigns('OCCUPIED');
  startCabinService();
}
function openLavatories() {
  setLavSigns('VACANT');
  for (const l of LAVS) { l.open = true; LOCKS[l.lock].open(); l.door.userData.kind = null; l.ind.visible = false; }
}
// Two attendants push trolleys up and down the Business aisles, stopping at each row and keeping out of your way
let crewResting = false; // puzzle 5 done: each attendant and trolley goes off on break once out of your sight
const SERVICE = [];
function trolley(parent) {
  const t = new THREE.Group(), steel = material('#c3c8ce', 0.35, 0.6), blue = material('#13294f', 0.6, 0.1);
  rbox('Trolley body', [0.3, 0.95, 0.75], [0, 0.55, 0], steel, 0.02, t);
  for (const dz of [-0.375, 0.375]) box('Trolley end', [0.31, 0.9, 0.01], [0, 0.55, dz], blue, { parent: t, cast: false });
  box('Trolley top', [0.32, 0.03, 0.77], [0, 1.04, 0], material('#2d3440', 0.5, 0.2), { parent: t, cast: false });
  for (const dx of [-0.1, 0.1]) for (const dz of [-0.3, 0.3]) cylinder('Trolley wheel', 0.035, 0.035, 0.03, [dx, 0.04, dz], M.black, 10, t).rotation.z = Math.PI / 2;
  for (let i = 0; i < 3; i++) cylinder('Cup', 0.03, 0.025, 0.08, [-0.06 + i * 0.06, 1.1, -0.2], M.white, 10, t);
  rbox('Coffee pot', [0.1, 0.16, 0.1], [0.05, 1.13, 0.15], M.chrome, 0.03, t);
  parent.add(t); return t;
}
function startCabinService() {
  crewSeated(false);
  const fa = scene.userData.attendant, crew2 = scene.userData.crew2, parent = fa.parent;
  for (const c of scene.userData.crewBlocks) c.on = false;
  [[fa, -1, -15.6, 1], [crew2, 1, -6.6, -1]].forEach(([p, side, z, dir]) => {
    const x = AC.x + side * 1.85, cart = trolley(parent), col = { minX: 0, maxX: 0, minZ: 0, maxZ: 0, yMin: MAIN[0], yMax: MAIN[1], on: true };
    colliders.push(col);
    p.userData.pointing = 0; p.userData.holding = true;
    SERVICE.push({ p, cart, col, x, z, dir, face: dir, pause: 2, last: performance.now() });
  });
}
const _sv = new THREE.Vector3(), _sd = new THREE.Vector3();
function outOfSight(o, far = 5) { o.getWorldPosition(_sv).sub(camera.getWorldPosition(_sd)); const d = _sv.length(); return d > far && _sv.normalize().dot(camera.getWorldDirection(_sd)) < 0.2; }
function updateService(now) {
  for (const s of SERVICE) {
    if (s.gone) continue;
    if (crewResting && (outOfSight(s.p) || s.z < -15.65 && outOfSight(s.p, 2.5))) { // off up the crew ladder (the door stays locked to you)
      s.gone = true; s.p.visible = s.cart.visible = false; s.col.on = false;
      if (SERVICE.every(o => o.gone)) { playRattle(); setTimeout(() => noiseBurst(0.25, 0.08, 300), 500); }
      continue;
    }
    if (crewResting) { s.dir = s.face = -1; s.pause = Math.min(s.pause, 0.4); } // packing up: straight back to the front of the cabin
    const dt = Math.min(0.05, (now - s.last) / 1000); s.last = now;
    const cartZ = s.z + s.face * 0.62; // the cart is on the side the attendant faces
    // keep clear of the player: wait while you're close in the same aisle
    const near = Math.abs(camera.position.x - s.x) < 0.9 && Math.abs(camera.position.z - (s.z + cartZ) / 2) < 1.9;
    if (s.pause > 0) s.pause -= dt;
    else if (!near) {
      const before = Math.floor((s.z + 16) / 1.6);
      s.z += s.dir * 0.4 * dt;
      if (!crewResting && Math.floor((s.z + 16) / 1.6) !== before) s.pause = 2.5 + Math.random() * 2; // serve each row
      if (crewResting) s.z = Math.max(s.z, -15.7); // wait at the front until you look away
      else if (s.z > -6.4 && s.dir > 0 || s.z < -15.7 && s.dir < 0) { s.dir *= -1; s.pause = 3; }
    }
    const walking = s.pause <= 0 && !near;
    s.p.position.set(s.x, 0, s.z);
    s.p.rotation.set(0, s.face > 0 ? 0 : Math.PI, 0);
    s.cart.position.set(s.x, 0, s.z + s.face * 0.62);
    const z0 = Math.min(s.z - 0.2 * s.face, s.z + s.face * 1.0), z1 = Math.max(s.z - 0.2 * s.face, s.z + s.face * 1.0);
    Object.assign(s.col, { minX: s.x - 0.25, maxX: s.x + 0.25, minZ: z0, maxZ: z1 });
    s.p.userData.walking = walking; // hands stay on the trolley handle (people.js)
  }
}
// ---------------------------------------------------------------------------
// Room 03: the seat-back screen at 5D (see ife.js). E on the screen brings it up close in an on-screen panel;
// the same picture is shown on the 3D screen.
// ---------------------------------------------------------------------------
let ifeActive = false;
const skyscreen = createIFE({
  onTrainingStart: () => { showCaption('Seat-back screen', 'Static, then a crew-only logo. A training reel starts playing.', 4500); screenPuzzleSolved = true; unlockGalley(); maybeSeatbeltOff(); },
  onLight: () => {
    setReadingLight('5D', true); playTone([660], 0.12, 0.1);
    // A few rows ahead, another reading light answers: 2A, three short blinks, then dark again
    [0, 500, 900, 1400, 1800, 2300].forEach((ms, i) => setTimeout(() => { const l = READING_LIGHTS['2A']; if (l) { l.material.emissiveIntensity = i % 2 === 0 ? 4 : 0; l.visible = i % 2 === 0; } if (i % 2 === 0) playTone([1320], 0.05, 0.03); }, 1600 + ms));
    showCaption(null, 'Click. Your reading light comes on. A moment later, a few rows ahead, another light blinks back at you three times, then goes dark.', 6500);
  },
  onRecording: line => { if (line === 0) keep('recording'); if (line > 0 && line < 6) { playVoice(); setTimeout(playVoice, 1100); } },
});
const skyTex = new THREE.CanvasTexture(skyscreen.canvas); skyTex.colorSpace = THREE.SRGBColorSpace;
{
  const scr = seatScreens['4D']; scr.material.map = skyTex; scr.material.needsUpdate = true;
  scr.userData.kind = 'ife'; scr.userData.label = 'Use the seat-back screen';
  skyscreen.frame(performance.now()); skyTex.needsUpdate = true;
}
const ifePanel = document.createElement('div'); ifePanel.id = 'ifePanel'; ifePanel.hidden = true;
ifePanel.innerHTML = `<div class="ife-top"><span>V-AIR · SKYSCREEN · SEAT 5D</span><span class="ife-esc">E to look up</span></div>
  <div class="ife-screen"></div>
  <div class="ife-keys">${['UP', 'DOWN', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'CLR', 'GO'].map(k => `<button data-k="${k}" class="${k.length > 1 ? 'wide' : ''}">${{ UP: 'CH +', DOWN: 'CH −', CLR: 'Clear', GO: 'Go' }[k] || k}</button>`).join('')}</div>`;
document.body.appendChild(ifePanel);
ifePanel.querySelector('.ife-screen').appendChild(skyscreen.canvas);
ifePanel.addEventListener('mousedown', e => e.stopPropagation());
ifePanel.addEventListener('click', e => {
  e.stopPropagation();
  const k = e.target.closest('button')?.dataset.k; if (k) { skyscreen.press(k); return; }
  if (e.target === skyscreen.canvas) { const r = skyscreen.canvas.getBoundingClientRect(); if (skyscreen.clickAt((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)) playTone([900], 0.05, 0.05); }
});
const safetyCardTex = canvasTexture((g, w, h) => {
  g.fillStyle = '#f4efe2'; g.fillRect(0, 0, w, h); g.strokeStyle = '#1d2a44'; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10);
  g.fillStyle = '#13294f'; g.font = '700 46px "Segoe UI", Arial, sans-serif'; g.fillText('V-AIR · Safety on board', 40, 74);
  g.font = '24px "Segoe UI", Arial, sans-serif'; g.fillStyle = '#4a5568'; g.fillText('Double-deck · Main deck seating · Rows 1 – 19', 40, 112);
  // a simple seat plan: rows 1-7 Business, 10-19 Economy
  const rows = [1, 2, 3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19], marked = [2, 3, 6, 7];
  rows.forEach((r, i) => {
    const x = 48 + i * 55, y = 190;
    g.fillStyle = r < 10 ? '#1f63d6' : '#7a8aa3'; for (let s = 0; s < (r < 10 ? 4 : 6); s++) g.fillRect(x + 4, y + s * 34, 34, 26);
    g.fillStyle = '#1d2a44'; g.font = '700 22px "DM Mono", monospace'; g.fillText(String(r).padStart(2, '0'), x + 6, y - 16);
    if (marked.includes(r)) { g.strokeStyle = '#1f3fb0'; g.lineWidth = 5; g.beginPath(); g.ellipse(x + 21, y - 24, 26, 20, -0.1, 0, Math.PI * 2); g.stroke(); }
  });
  g.fillStyle = '#4a5568'; g.font = '22px "Segoe UI", Arial, sans-serif'; g.fillText('Exits · brace position · oxygen masks · life vest under your seat', 40, 440);
  g.fillStyle = '#1f3fb0'; g.font = 'italic 30px "Segoe Print", "Comic Sans MS", cursive'; g.fillText('lights on ✓', 620, 500);
}, 1024, 540);
// The marked safety card waits in the seat pocket in front of 5D (on the back of pod 4D): take it out to read it, and it stays in your journal (J)
world.traverse(o => { if (o.name === 'Seat 4D pocket card') { clue(o, safetyCardTex, 'Take the safety card with the circled rows', 'safetyCard'); o.userData.noBatch = true; o.scale.set(1.4, 2.2, 1); } });
// The headphone jack in the 5D armrest: the screen only works once your headphones are plugged in here.
// A small raised housing on the armrest (no coplanar layers, so nothing flickers); once plugged in, a cord runs
// from the plug up to your head while you sit.
let headphonesPlugged = false;
const jack = (() => {
  let arm = null; world.traverse(o => { if (!arm && o.name === 'Seat 5D armrest') arm = o; });
  const g = new THREE.Group(); g.name = 'Seat 5D headphone jack'; g.position.copy(arm.position).add(new THREE.Vector3(0, 0.035, 0.15)); g.rotation.y = Math.PI; arm.parent.add(g);
  const housing = rbox('Headphone jack housing', [0.06, 0.018, 0.08], [0, 0.009, 0], M.darkSteel, 0.006, g);
  const socket = cylinder('Headphone jack socket', 0.0075, 0.0075, 0.012, [0, 0.0145, 0.01], material('#030303', 0.5), 14, g);
  const ring = cylinder('Headphone jack ring', 0.0125, 0.0125, 0.004, [0, 0.019, 0.01], PM.brass, 28, g);
  rbox('Headphone jack bezel', [0.066, 0.009, 0.086], [0, 0.0035, 0], PM.satin, 0.004, g);
  const mark = plane('Headphone jack symbol', [0, 0.0184, -0.021], [0.022, 0.022], canvasTexture((c, w, h) => { // a pair of headphones
    c.clearRect(0, 0, w, h); c.strokeStyle = '#f1f0eb'; c.fillStyle = '#f1f0eb'; c.lineWidth = 11; c.beginPath(); c.arc(w / 2, h * 0.58, w * 0.32, Math.PI, 0); c.stroke();
    for (const s of [-1, 1]) { c.beginPath(); c.roundRect(w / 2 + s * w * 0.32 - 13, h * 0.55, 26, h * 0.3, 9); c.fill(); }
  }, 128, 128), [-Math.PI / 2, 0, Math.PI], g); mark.material.transparent = true;
  socket.position.y = 0.0185; // socket face sits 1.5 mm proud of the ring, never in the same plane
  socket.scale.set(1, 0.5, 1);
  // the plug, shown once plugged in
  const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0065, 0.032, 12), material('#1b1b1b', 0.45)); plug.position.set(0, 0.036, 0.01); plug.visible = false; g.add(plug);
  g.traverse(o => { o.userData.noBatch = true; o.userData.kind = 'jack'; o.userData.label = 'Headphone jack'; });
  // the cord: rebuilt when your head moves, from the top of the plug to just below your ear
  const cordMat = material('#141414', 0.6);
  const cord = new THREE.Mesh(new THREE.BufferGeometry(), cordMat); cord.visible = false; cord.frustumCulled = false; g.add(cord);
  const top = new THREE.Vector3(0, 0.052, 0.01), ear = new THREE.Vector3(), last = new THREE.Vector3(1e9, 0, 0);
  function update() {
    cord.visible = headphonesPlugged && seated;
    if (!cord.visible) return;
    camera.updateMatrixWorld(); ear.set(0.11, -0.2, 0.02); camera.localToWorld(ear); g.worldToLocal(ear);
    if (ear.distanceToSquared(last) < 1e-6) return;
    last.copy(ear);
    const sag = top.clone().lerp(ear, 0.5); sag.y = Math.min(top.y, ear.y) - 0.06;
    const curve = new THREE.CatmullRomCurve3([top, top.clone().add(new THREE.Vector3(0, 0.03, 0)), sag, ear.clone().add(new THREE.Vector3(0, -0.05, 0)), ear]);
    cord.geometry.dispose(); cord.geometry = new THREE.TubeGeometry(curve, 28, 0.0022, 6);
  }
  return { housing, plug, update };
})();
function useJack() {
  if (headphonesPlugged) { showCaption(null, 'Your headphones are plugged in.', 2500); return; }
  if (!hasHeadphones) { showCaption(null, 'A headphone jack. You have nothing to plug into it yet.', 3500); return; }
  headphonesPlugged = true; jack.plug.visible = true; skyscreen.turnOn(); jack.update(); playTone([440, 660], 0.08, 0.05);
  showCaption(null, 'Click. Your headphones are connected. Interact with the screen to play the safety demonstration.', 4500);
}
function openIFE() {
  if (!headphonesPlugged) { showCaption(null, 'The screen won\'t respond.', 3000); return; }
  if (skyscreen.startDemoIfPending()) { skyscreen.frame(performance.now()); skyTex.needsUpdate = true; }
  ifeActive = true; hideInspect(); ifePanel.hidden = false; controls.unlock(); renderer.domElement.style.cursor = 'default';
}
function closeIFE() { ifeActive = false; ifePanel.hidden = true; }
function ifeKey(e) {
  if (e.key === 'Escape') { closeIFE(); return; }
  if (e.key.toLowerCase() === 'e') { closeIFE(); resumeLook(); return; }
  if (e.key.toLowerCase() === 'l') skyscreen.press('LIGHT');
  else if (/^[0-9]$/.test(e.key)) skyscreen.press(e.key);
  else if (e.key === 'Enter') skyscreen.press('GO');
  else if (e.key === 'Backspace' || e.key === 'Delete') skyscreen.press('BACK');
  else if (e.key.startsWith('Arrow')) {
    const dir = e.key.slice(5).toLowerCase();
    if (skyscreen.arrow(dir)) playTone([900], 0.05, 0.05);
    else if (dir === 'up' || dir === 'right') skyscreen.press('UP'); else skyscreen.press('DOWN');
  }
  e.preventDefault();
}
let ifeLastDraw = 0;
function updateIFE(now) {
  if (!skyscreen.state.on || now - ifeLastDraw < 33) return; // about 30 frames a second is plenty for a seat-back screen
  ifeLastDraw = now; skyscreen.frame(now); skyTex.needsUpdate = true;
}
// People idle motion, the attendant's point, and the boarding greeting
const caption = document.createElement('div'); caption.id = 'caption'; caption.hidden = true; document.body.appendChild(caption);
let captionUntil = 0, greeted = false, greetedAt = 0;
const storyBeats = {}, _crewPos = new THREE.Vector3(), _camPos = new THREE.Vector3();
function showCaption(who, text, ms = 6500) { caption.className = who ? 'spoken' : 'thought'; caption.innerHTML = who ? `<b>${who}</b> ${text}` : text; caption.hidden = false; captionUntil = performance.now() + ms; clearHeldStrip(); }
// Who can't be seen from where you stand, so they are neither drawn nor posed. Upstairs, the main deck only shows through the
// stairwell, from its front half; on the main deck, the Economy curtains hide each cabin from the other until they open.
// On the stairs, or outside the aircraft, everyone counts as visible.
const _pvCam = new THREE.Vector3(), _pvAt = new THREE.Vector3(); let pvDeck = null;
function personHidden(at) {
  if (pvDeck === null) return false;
  toCabinSpace(_pvAt.copy(at)); if (_pvAt.y > AC.upperY - 0.5) return false;
  return pvDeck === 1 ? _pvCam.z > -11 : LOCKS.economy.collider.on && (_pvAt.z > -2.86) !== (_pvCam.z > -2.86);
}
let peopleLast = performance.now();
function animatePeople(now) {
  camera.getWorldPosition(_pvCam); toCabinSpace(_pvCam);
  pvDeck = Math.abs(_pvCam.x - AC.x) > 4 ? null : _pvCam.y > AC.upperY + 1.2 ? 1 : _pvCam.y < 2.2 && _pvCam.y > 0 ? 0 : null;
  updatePeople(Math.min(0.05, (now - peopleLast) / 1000), now, camera, personHidden); peopleLast = now;
  if (captionUntil && now > captionUntil) { caption.hidden = true; captionUntil = 0; }
  // The attendant greets you as you step aboard
  const fa = scene.userData.attendant;
  if (!greeted && fa && checkedIn && camera.position.x > AC.x + 1.2 && camera.position.x < AC.x + 4 && Math.abs(camera.position.z - AC.doorZ) < 1.2) {
    greeted = true; greetedAt = now; fa.userData.pointing = now;
    playVoice(); showCaption('Flight attendant', 'Wow, back so soon, are you? Welcome aboard, M. Vale. Stow your briefcase in the bin above your seat before we close up. Though I suppose you know the way by now.');
  }
  // Story beats as you pass the crew: once each (lines in story/content.js)
  const crew2 = scene.userData.crew2, cam = camera.getWorldPosition(_camPos), near = (p, d) => p && p.visible && cam.distanceTo(p.getWorldPosition(_crewPos)) < d;
  if (greeted && !storyBeats.crewWelcome && now - greetedAt > 7000 && near(crew2, 2.2)) { storyBeats.crewWelcome = true; playVoice(); showCaption(...LINES.crewWelcome, 4500); }
  if (greeted && !storyBeats.cargoPA && !seated && now - greetedAt > 16000) { storyBeats.cargoPA = true; ding(); setTimeout(() => { playVoice(); showCaption(...LINES.cargoPA, 8000); }, 900); }
  if (climbDone && !seatbeltOn && !seated && !storyBeats.afterSign && SERVICE.some(s => near(s.p, 1.8))) { storyBeats.afterSign = true; playVoice(); showCaption(...LINES.faAfterSign, 5000); }
}
// Fixed-size 6-light dynamic pool: replaces 30+ simultaneous PointLights with the 6 closest virtual lights
// for the player's current zone and deck. Total scene PointLight count never changes, eliminating shader
// recompiles and cutting PBR fragment lighting cost by ~4x across the entire plane.
const RIG_SIZE = 6;
const LIGHT_RIG = [];
const VIRTUAL_LIGHTS = [];
const _lCam = new THREE.Vector3(), _lPos = new THREE.Vector3(), _lLastCam = new THREE.Vector3(1e9, 1e9, 1e9);
let lightZone = null, lightDeck = -1, lightPoolReady = false, lastRayMs = 0;
function initLightPool() {
  if (lightPoolReady) return;
  lightPoolReady = true;
  const addDesc = (l, zone) => {
    l.updateWorldMatrix(true, false);
    const wp = new THREE.Vector3();
    l.getWorldPosition(wp);
    VIRTUAL_LIGHTS.push({
      pos: wp,
      color: l.color.clone(),
      intensity: l.intensity,
      distance: l.distance,
      decay: l.decay,
      zone,
      deck: zone === 'aircraft' ? (wp.y > AC.upperY - 0.5 ? 1 : 0) : -1,
    });
    l.removeFromParent();
  };
  for (const l of CABIN_LIGHTS) addDesc(l, 'aircraft');
  for (const l of TERMINAL_LIGHTS) addDesc(l, 'terminal');
  // The pool stands in for these now. Forget them, or take-off would put all 22 back in the scene with the rest of the
  // aircraft: that recompiled every shader (a freeze of ten seconds or more) and lit the whole flight with 28 lights.
  for (let i = AIRCRAFT_PARTS.length - 1; i >= 0; i--) if (AIRCRAFT_PARTS[i].isPointLight) AIRCRAFT_PARTS.splice(i, 1);
  CABIN_LIGHTS.length = 0;
  TERMINAL_LIGHTS.length = 0;
  for (let i = 0; i < RIG_SIZE; i++) {
    const p = new THREE.PointLight('#ffffff', 0, 10, 2);
    scene.add(p);
    LIGHT_RIG.push(p);
  }
}
const _lRanked = [];
function updateLightZone(force = false) {
  if (!lightPoolReady) initLightPool();
  camera.getWorldPosition(_lCam);
  const localCam = toCabinSpace(_lPos.copy(_lCam));
  const zone = flight || localCam.x < AC.x + 5.2 ? 'aircraft' : 'terminal';
  const deck = zone === 'aircraft' ? (localCam.y > AC.upperY - 0.4 ? 1 : 0) : -1;
  if (!force && !flight && zone === lightZone && deck === lightDeck && _lCam.distanceToSquared(_lLastCam) < 0.16) return;
  lightZone = zone; lightDeck = deck; _lLastCam.copy(_lCam);
  updateAftRooms(zone, deck, localCam.z);
  _lRanked.length = 0;
  for (let i = 0; i < VIRTUAL_LIGHTS.length; i++) {
    const vl = VIRTUAL_LIGHTS[i];
    if (vl.zone !== zone) continue;
    const dx = vl.pos.x - localCam.x, dy = vl.pos.y - localCam.y, dz = vl.pos.z - localCam.z;
    const deckPenalty = zone === 'aircraft' && vl.deck !== deck ? 90 : 0;
    _lRanked.push({ vl, score: dx * dx + dy * dy + dz * dz + deckPenalty });
  }
  _lRanked.sort((a, b) => a.score - b.score);
  for (let i = 0; i < RIG_SIZE; i++) {
    const rig = LIGHT_RIG[i];
    const item = _lRanked[i];
    if (!item) { rig.intensity = 0; continue; }
    const vl = item.vl;
    if (zone === 'aircraft' && flight) {
      _lPos.copy(vl.pos);
      toWorldFromCabin(_lPos);
      rig.position.copy(_lPos);
    } else {
      rig.position.copy(vl.pos);
    }
    rig.color.copy(vl.color);
    rig.intensity = vl.intensity;
    rig.distance = vl.distance;
    rig.decay = vl.decay;
  }
}
// The bounced light of the room you are in: daylight at the gate, warm in the passenger cabins, cool and clean where
// the crew work, low and amber upstairs. It only changes a colour, so it costs nothing.
const ROOMS = Object.fromEntries(Object.entries({
  terminal: ['#c3d2e6', '#a59c90', 1.45], cabin: ['#ffecd6', '#ddcdba', 1.6], service: ['#e2ebf7', '#b3bac4', 1.5], lounge: ['#ffdfba', '#a88768', 1.15], skyBar: ['#ffdfba', '#a88768', 1.15], flightDeck: ['#9db6d6', '#5c6470', 0.95],
}).map(([k, [a, b, i]]) => [k, { sky: new THREE.Color(a), ground: new THREE.Color(b), i }]));
function updateRoomFill(dt) {
  const p = _lPos, up = p.y > AC.upperY - 0.4, r = lightZone === 'terminal' ? ROOMS.terminal : up ? (p.z < CABIN.front + 5 ? ROOMS.flightDeck : p.z < -22.6 ? ROOMS.service : inLounge(p) ? ROOMS.skyBar : ROOMS.lounge) : p.z < -18.2 || p.z > 16.3 ? ROOMS.service : ROOMS.cabin;
  const k = dt < 0 ? 1 : 1 - Math.exp(-dt * 2.5);
  roomFill.color.lerp(r.sky, k); roomFill.groundColor.lerp(r.ground, k); roomFill.intensity += (r.i * cabinDim - roomFill.intensity) * k;
}
function tick() {
  requestAnimationFrame(tick);
  clock.update();
  const dt = Math.min(clock.getDelta(), 0.04);
  const nowMs = performance.now();
  if (retryAt > 0) {
    const remaining = Math.ceil((retryAt - nowMs) / 1000);
    if (remaining <= 0) { retryAt = 0; retrySecondsShown = 0; renderMonitor(); }
    else if (remaining !== retrySecondsShown) { retrySecondsShown = remaining; renderMonitor(); }
  }
  if (checkedIn && !flight) cargo.prep();
  cargo.update(nowMs); // before the camera, which may be following it
  if (!gameStarted || updateIntro(dt) || updateDoorReveal() || updateBridgePan()) target = null;
  else if (controls.isLocked && !terminalActive) {
    if (!seated && !peering) move(dt);
    if (inspecting || peering || nap) target = null;
    else if (nowMs - lastRayMs >= 66) { lastRayMs = nowMs; target = seated ? seatTarget() : rayTarget(false); }
  }
  else if (!terminalActive) target = null;
  reticle.classList.toggle('active', !!target);
  reticle.hidden = terminalActive || ifeActive || orderTerminal.isOpen || foldCard.isOpen || skyBar.isOpen || !!nap || !!doorReveal || !!bridgePan || introT >= 0;
  if (journalHud) journalHud.hidden = !gameStarted || introT >= 0 || !!doorReveal || !!bridgePan || terminalActive || ifeActive || orderTerminal.isOpen || foldCard.isOpen || skyBar.isOpen || !!nap || journal.isOpen;
  waitingVan.visible = !flight && cargo.state.started && cargo.state.vanGone; // after loading it waits out on the open apron
  jack.update(); scene.userData.phone.update(inspecting === scene.userData.phone.item, nowMs);
  updateGalleyMonitor(nowMs);
  updateMealService(dt);
  animatePeople(nowMs); updateStow(nowMs); updateTakeoff(nowMs); updateBrace(dt, nowMs); updateSkyBar(dt); updateService(nowMs); updateIFE(nowMs);
  updatePrompt();
  animateShades(dt);
  for (let i = 0; i < SUITE_SLIDES.length; i++) {
    const sd = SUITE_SLIDES[i];
    if (Math.abs(sd.z - sd.target) > 0.001) {
      sd.z = THREE.MathUtils.damp(sd.z, sd.target, 4.2, dt);
      sd.group.position.z = sd.z;
    }
  }
  if (doorsOpening) {
    const [l, r] = scene.userData.doors;
    l.position.x = THREE.MathUtils.damp(l.position.x, -1.75, 2.4, dt);
    r.position.x = THREE.MathUtils.damp(r.position.x, 1.75, 2.4, dt);
  }
  updateLightZone(); toCabinSpace(_lPos.copy(_lCam)); updateRoomFill(dt);
  // Ambient realism animation: drifting dusk sky clouds, idle/spooling turbofans, red beacons & wingtip strobes
  const tSec = nowMs * 0.001;
  skyDome.setTime(tSec);
  skyDome.mesh.position.copy(_lCam);
  const fanSpeed = flight ? 4.5 + Math.min(28, flight.v * 0.35) : 1.35;
  for (const r of FAN_ROTORS) r.rotation.z += fanSpeed * dt;
  // Calm, smooth anti-collision beacon & strobe breathing (no harsh flashing)
  for (const b of BEACON_LIGHTS) {
    const phase = (tSec * 0.36 + b.offset) % 1;
    const pulse = Math.pow(Math.max(0, Math.sin(phase * Math.PI * 2)), 6);
    b.glow.material.opacity = 0.08 + pulse * 0.30;
    b.bulb.visible = true;
  }
  for (const s of STROBE_LIGHTS) {
    const phase = (tSec * 0.28 + s.offset) % 1;
    const pulse = Math.pow(Math.max(0, Math.sin(phase * Math.PI * 2)), 10);
    s.glow.material.opacity = pulse * 0.26;
    s.bulb.visible = true;
  }
  quality.tick(dt, controls.isLocked);
  view.render();
  renderOverlay();
}
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  view.resize(); clearHeldStrip();
});

renderMonitor();
// Self-check: the puzzle must have exactly one answer.
const solutions = allSolutions();
if (solutions.length !== 1 || solutions[0] !== ANSWER) console.error('Seat puzzle has', solutions, 'solutions; expected only', ANSWER);
// Debug hooks for playtesting from the console.
window.__gate = {
  skipIntro() { startNewGame(); finishIntro(); },
  checkSeat, allSolutions, camera, BIN_ANSWER, get binOpen() { return binOpen; }, dials: () => dialValues.map(v => PICTURES[v]), dialTextures,
  LOCKS, shades, peer(s) { startPeer(s); }, endPeer, jump() { vy = JUMP_VY; grounded = false; }, get jumpH() { return jumpH; }, step(dt) { move(dt); }, AC, CABIN,
  get checkedIn() { return checkedIn; }, set checkedIn(v) { checkedIn = v; }, // (debug)
  floorTest(x, z, from, open) { const c = checkedIn; checkedIn = true; if (open) LOCKS.upperDeck?.open(); const y = floorAt(x, z, from), b = blocked(x, z, from); checkedIn = c; return [y, b]; },
  look(x, z, tx, ty, tz, feet = 0) { feetY = feet; camera.position.set(x, feet + EYE, z); camera.lookAt(tx, ty, tz); camera.updateMatrixWorld(); },
  aimed() { const t = rayTarget(false); return t ? `${t.name || t.userData.kind} -> ${t.userData.label}` : null; },
  use() { interact(rayTarget(false)); },
  walkable(x, z, feet = 0) { return !blocked(x, z, feet); }, floorAt, get feetY() { return feetY; },
  get sky() { return skyscreen; },
  get fx() { return { view, renderer, scene, camera, quality, BATCH }; },
  boardingDoor: BOARDING_DOOR,
  cargo: () => cargo, holdDoor: () => holdDoor, journal: () => journal,
  get seatbelt() { return { seatbeltOn, climbDone, screenPuzzleSolved }; },
  hits() { raycaster.setFromCamera(new THREE.Vector2(0, 0), camera); return raycaster.intersectObjects(world.children, true).slice(0, 4).map(h => `${h.object.name} ${h.distance.toFixed(2)}`); },
  promptFor() { target = rayTarget(false); updatePrompt(); return promptEl.textContent; },
  meal: () => ({ orders: orderPuzzle, service: mealService, terminal: orderTerminal, stations: galleyStations, dev: devMeals }),
  brace: () => ({ puzzle: bracePuzzle, scene: braceScene, card: foldCard, dev: devBrace, update: updateBrace, tired() { braceStage = 'tired'; }, get stage() { return braceStage; }, get nap() { return nap; } }),
  sky: () => ({ bar: skyBar, update: updateSkyBar, open: openSkyChart, take: takeLightList }),
  galley: () => ({ puzzle: galleyPuzzle, lit: Object.keys(CALL_LIT), select: s => galleyPuzzle.select(s), unlock: unlockGalley, drawer: galleyDrawer, aimedSeat: callButtonAimed, press: pressCallButton }),
};
// ---------------------------------------------------------------------------
// Look: real material detail on the main surfaces, then ambient occlusion and soft shadows in a post pass
// ---------------------------------------------------------------------------
// Aircraft walls are made of panels, not one sheet: give every long partition its joints and a satin skirting
function panelWalls() {
  const walls = [], q = new THREE.Quaternion(), p = new THREE.Vector3();
  world.updateMatrixWorld(true);
  world.traverse(o => { if (o.isMesh && o.visible && PANELLED.has(o.material) && o.geometry.type === 'BoxGeometry') walls.push(o); });
  for (const o of walls) {
    const { width: w, height: h, depth: d } = o.geometry.parameters, along = w > d ? 'x' : 'z', len = Math.max(w, d), t = Math.min(w, d);
    if (h < 1.8 || len < 0.9 || t > 0.3 || Object.keys(o.userData).length) continue;
    o.getWorldPosition(p); o.getWorldQuaternion(q);
    const n = Math.max(1, Math.round(len / 0.8));
    const add = (name, size, a, y, mat) => { const m = box(name, along === 'x' ? size : [size[2], size[1], size[0]], [0, 0, 0], mat, { cast: false }); m.position.set(along === 'x' ? a : 0, y, along === 'x' ? 0 : a).applyQuaternion(q).add(p); m.quaternion.copy(q); m.raycast = () => {}; const top = topOf(o); if (AIRCRAFT_PARTS.includes(top)) AIRCRAFT_PARTS.push(m); };
    for (let i = 1; i < n; i++) add('Wall panel joint', [0.005, h - 0.02, t + 0.003], -len / 2 + len * i / n, 0, jointMat);
    add('Wall skirting', [len - 0.004, 0.09, t + 0.014], 0, -h / 2 + 0.05, podMat.console);
  }
}
const topOf = o => { while (o.parent && o.parent !== world) o = o.parent; return o; };
function dressSurfaces() {
  const set = (mat, s, tile, opts) => { dress(mat, s, opts); mat.userData.tile = tile; };
  set(cabinMat.carpet, SURFACES.carpet('#141d33', '#33456b'), 0.55, { envIntensity: 0.25 });
  set(cabinMat.upperCarpet, SURFACES.carpet('#1f1826', '#4a3d52'), 0.55, { envIntensity: 0.25 });
  set(cabinMat.runner, SURFACES.carpet('#10172a', '#28375a'), 0.4, { envIntensity: 0.25 });
  for (const k of ['shell', 'wall', 'bin', 'reveal', 'lavWall']) set(cabinMat[k], SURFACES.composite('#' + cabinMat[k].color.getHexString()), 0.4, { normalScale: 0.12 });
  for (const m of PANELLED) if (!m.map) set(m, SURFACES.composite('#' + m.color.getHexString()), 0.4, { normalScale: 0.12 });
  set(podMat.shell, SURFACES.composite('#d3cec4'), 0.4, { normalScale: 0.12 });
  set(podMat.shellDark, SURFACES.composite('#a09a90'), 0.4, { normalScale: 0.12 });
  set(podMat.cushion, SURFACES.leather('#1b2744'), 0.16, { normalScale: 0.55 });
  set(podMat.head, SURFACES.leather('#a89a86'), 0.16, { normalScale: 0.55 });
  set(cabinMat.bizSeat, SURFACES.leather('#1b2744'), 0.16, { normalScale: 0.55 });
  set(cabinMat.pilotSeat, SURFACES.leather('#4a3424'), 0.16, { normalScale: 0.55 });
  set(cabinMat.leather, SURFACES.leather('#7a4b2e'), 0.16, { normalScale: 0.55 });
  set(cabinMat.ecoSeat, SURFACES.fabric('#2f466c'), 0.12, { normalScale: 0.5 });
  set(cabinMat.curtain, SURFACES.fabric('#22304f'), 0.12, { normalScale: 0.5 });
  set(cabinMat.barWood, SURFACES.wood('#4f3221', '#6e4a31'), 0.9);
  set(cabinMat.lavDoor, SURFACES.wood('#a98b63', '#c2a47a'), 0.9);
  set(M.wood, SURFACES.wood('#8d6a48', '#a9835c'), 0.9);
  set(cabinMat.marble, SURFACES.marble('#a59c8e', '#d6cfc2'), 1.0);
  set(cabinMat.tile, SURFACES.tile('#3f454d'), 0.6);
  set(M.terrazzo, SURFACES.terrazzo('#d4d5d0'), 2.4);
  set(M.seatPad, SURFACES.leather('#262c34'), 0.16, { normalScale: 0.55 });
  set(M.seatBlue, SURFACES.leather('#1f3f7d'), 0.16, { normalScale: 0.55 });
  set(M.steel, SURFACES.brushed('#c9ced2'), 0.6); M.steel.metalness = 0.85;
  set(podMat.console, SURFACES.brushed('#6a7179'), 0.5); podMat.console.metalness = 0.5;
  set(podMat.veneer, SURFACES.wood('#5a3a26', '#7a5236'), 0.6);
  set(kitMat.tray, SURFACES.composite('#80878f'), 0.4, { normalScale: 0.12 });
  // Exterior airport concrete apron (with damp specular puddle patches) & natural airfield turf
  set(M.apron, SURFACES.apron('#8e959a', '#5d6368'), 12.0, { normalScale: 0.75, envIntensity: 1.15 });
  set(M.grass, SURFACES.grass('#587040', '#384b2a'), 14.0, { normalScale: 0.8 });
  set(M.offwhite, SURFACES.composite('#e4e6e3'), 0.5, { normalScale: 0.12 });
  set(M.white, SURFACES.composite('#f2f3f1'), 0.5, { normalScale: 0.12 });
  panelWalls();
  scene.traverse(o => { if (o.isMesh && o.material?.userData?.tiled) boxUV(o, o.material.userData.tile || 1); });
  tuneSurfaceAnisotropy(renderer.capabilities.getMaxAnisotropy());
}
dressSurfaces();

const view = createView({ renderer, scene, camera });
// Aft cargo hold door (right side, below the main deck, aft of the wing): hinged at the top, it swings up and out
// while the secured consignment is loaded (story/cargoScene.js). Its paint is baked from the closed position so the
// livery stays put when it opens.
const HOLD = { z: 19.5, y: -0.72, w: 2.6, h: 1.65 };
const holdDoor = (() => {
  const side = 1, R = AC.r, g = new THREE.Group(); g.name = 'Aft hold door'; g.userData.noBatch = true; world.add(g); AIRCRAFT_PARTS.push(g);
  // Finely divided, so the panel follows the hull's curve instead of cutting straight across inside it
  const shape = new THREE.PlaneGeometry(HOLD.w, HOLD.h, 12, 40);
  for (let i = 0, p = shape.attributes.position; i < p.count; i++) { const d = Math.max(0, Math.abs(p.getY(i)) - (HOLD.h / 2 - 0.2)); p.setX(i, p.getX(i) * (1 - (0.2 - Math.sqrt(Math.max(0, 0.04 - d * d))) / (HOLD.w / 2))); } // round corners
  const faceOut = g => { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]; return g; }; // bending onto this side of the hull turns a sheet inside out
  faceOut(shape);
  const opening = new THREE.Mesh(hullConforming(shape, R + 0.02, side, HOLD.y, HOLD.z), new THREE.MeshStandardMaterial({ color: '#0b0d10', roughness: 0.95 }));
  opening.name = 'Aft hold opening'; g.add(opening);
  const ringGeo = new THREE.PlaneGeometry(1, 1, 160, 1), inner = roundedRectShape(HOLD.w - 0.02, HOLD.h - 0.02, 0.19).getSpacedPoints(160), outer = roundedRectShape(HOLD.w + 0.1, HOLD.h + 0.1, 0.24).getSpacedPoints(160);
  for (let i = 0; i <= 160; i++) { ringGeo.attributes.position.setXY(i, outer[i].x, outer[i].y); ringGeo.attributes.position.setXY(161 + i, inner[i].x, inner[i].y); }
  const ring = new THREE.Mesh(hullConforming(faceOut(ringGeo), R + 0.03, side, HOLD.y, HOLD.z), new THREE.MeshStandardMaterial({ color: '#8b9399', roughness: 0.4, metalness: 0.4 })); ring.name = 'Aft hold door outline'; g.add(ring);
  const leafGeo = hullConforming(shape, R + 0.05, side, HOLD.y, HOLD.z);
  leafGeo.computeBoundingBox();
  const topY = leafGeo.boundingBox.max.y, topX = AC.x + (R + 0.05) * Math.sqrt(Math.max(0, 1 - ((topY - AC.cy) / ((R + 0.05) * AC.sy)) ** 2));
  const pos = leafGeo.attributes.position, col = new Float32Array(pos.count * 3);
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < pos.count; i++) { // the same belly and cheatline as liveryMaterial()
    const y = pos.getY(i), belly = 1 - ss(-0.86, -0.8, y), cheat = ss(-0.72, -0.68, y) * (1 - ss(-0.46, -0.42, y));
    let c = [0.96, 0.97, 0.975]; c = c.map((v, k) => v + ([0.035, 0.08, 0.2][k] - v) * belly); c = c.map((v, k) => v + ([0.03, 0.2, 0.62][k] - v) * cheat);
    const pin = 0.92 * ss(-0.79, -0.765, y) * (1 - ss(-0.725, -0.7, y)) + 0.55 * ss(-0.42, -0.4, y) * (1 - ss(-0.36, -0.34, y)); c = c.map((v, k) => v + ([0.92, 0.66, 0.16][k] - v) * pin);
    col.set(c, i * 3);
  }
  leafGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  leafGeo.translate(-topX, -topY, -HOLD.z);
  const pivot = new THREE.Group(); pivot.position.set(topX, topY, HOLD.z); g.add(pivot);
  const leaf = new THREE.Mesh(leafGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.15, side: THREE.DoubleSide }));
  leaf.name = 'Aft hold door leaf'; leaf.castShadow = true; pivot.add(leaf);
  return { group: g, sill: leafGeo.boundingBox.min.y + topY, setOpen(k) { pivot.rotation.z = side * 1.95 * k; } };
})();
// The secured consignment, loaded under the gate windows before boarding (story/cargoScene.js)
const cargo = createCargoScene({
  world, person, apronY: APRON_Y, door: holdDoor, doorZ: HOLD.z, dockX: -16.5,
  beep(at) { // a reversing alarm, quiet unless you are near the windows
    const d = camera.position.distanceTo(at), gain = 0.05 * Math.max(0, 1 - d / 40); // (you hear it in the film, where the camera stands by the van)
    if (gain > 0.004) playTone([1040], 0.18, gain);
  },
});
// Once the hold is loaded the armoured van does not leave: it waits out on the open apron off the forward left side
// until the doors close, in plain view from the window beside 2A (the escort's seat).
const waitingVan = cargo.van.clone(); waitingVan.name = 'Armoured van (waiting)';
waitingVan.position.set(AC.x - 21, APRON_Y, CABIN.rowZ(2) - 0.5); waitingVan.rotation.y = Math.PI / 2; // side-on, nose forward
waitingVan.visible = false; waitingVan.userData.noBatch = true; waitingVan.userData.takeoffHide = true; world.add(waitingVan);
// Optional story documents around the gate and the aircraft (texts in story/content.js). None is needed for a puzzle.
{
  const cx = AC.x;
  // Gate 03: the ground handling copy of the special load notice, left on the podium
  docSheet('handlingNotice', [3.55, 1.113, -7.05], [0.21, 0.208], [-Math.PI / 2, 0, 0.18], 'Read the paper on the podium');
  // Gate bar: a till receipt dropped under the stools
  docSheet('receipt', [-5.75, 0.004, 6.95], [0.075, 0.096], [-Math.PI / 2, 0, 2.4], 'Pick up the receipt');
  // Forward galley: the purser's crew notice beside the ramp card, and the tech log on the worktop
  docSheet('crewNotice', [cx + 2.74, 1.55, -21.352], [0.2, 0.16], [0, Math.PI, 0], 'Read the crew notice');
  docSheet('techLog', [cx + 2.86, 1.026, -21.62], [0.21, 0.187], [-Math.PI / 2, 0, -Math.PI / 2 + 0.12], 'Read the tech log');
  // Business cabin: a passenger's bag moved out of bin 6 and left against the forward bulkhead, with a crew sticker
  const bag = suitcase('Relocated bag', [cx - 2.25, 0, -17.48], 0, material('#4d5a66', 0.4, 0.1), 0.36, 0.5, 0.22);
  bag.userData.noBatch = true;
  plane('Crew sticker', [0, 0.32, bag.userData.luggage.front + 0.003], [0.15, 0.08], docTex('relocated'), [0, 0, 0.06], bag);
  clue(bag, docTex('relocated'), 'Look at the bag by the bulkhead', 'relocated');
  block(cx - 2.45, cx - 2.05, -17.62, -17.34, ...MAIN);
  AIRCRAFT_PARTS.push(bag);
}
// Puzzle 4: the forward galley call monitor, the crew service report in a drawer beneath it, and a blue call button
// over every seat. Both the monitor and the drawer come alive once puzzle 3 is solved (the crew training reel found).
// The player walks to each serviced seat and presses its lit blue call button to clear it, in the order the report
// lists the deliveries. One state object (story/galleyPuzzle.js) drives the monitor, the report and the buttons.
// When the four delivered calls are cleared, PUZZLE4_NEXT runs: it opens puzzle 5 (its event is set further down).
const PUZZLE4_NEXT = {
  unlock: null, // a key of LOCKS to open, once the next area is chosen (or call openLavatories() from event)
  event: () => {},
};
const galleyPuzzle = createGalleyPuzzle({
  onChange: () => updateCallButtons(),
  onStep: () => playTone([880], 0.07, 0.04),
  onInterrupt: () => playTone([330, 247], 0.12, 0.05),
  onComplete: () => {
    playTone([660, 880, 1320], 0.14, 0.05);
    if (PUZZLE4_NEXT.unlock && LOCKS[PUZZLE4_NEXT.unlock]) LOCKS[PUZZLE4_NEXT.unlock].open?.();
    PUZZLE4_NEXT.event?.();
  },
});
const galleyScreen = createGalleyMonitor(galleyPuzzle);
const galleyTex = new THREE.CanvasTexture(galleyScreen.canvas); galleyTex.colorSpace = THREE.SRGBColorSpace; galleyTex.userData.aspect = galleyScreen.W / galleyScreen.H;
let galleyUnlocked = false, galleyDrawnAt = 0;
const galleyMonitor = (() => {
  const cx = AC.x, x = cx + 3.12, y = 1.95, z = -24.62 + 1.2, w = 0.88, h = w * galleyScreen.H / galleyScreen.W;
  const bezel = rbox('Galley call monitor', [0.04, h + 0.06, w + 0.06], [x, y, z], M.darkSteel, 0.012);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: galleyTex, toneMapped: false }));
  scr.position.set(x - 0.022, y, z); scr.rotation.y = -Math.PI / 2; scr.name = 'Galley call monitor screen'; world.add(scr);
  for (const m of [bezel, scr]) m.userData.noBatch = true;
  AIRCRAFT_PARTS.push(bezel, scr);
  return scr;
})();
// Slim crew document drawer in the counter front, under the monitor (service report removed since the monitor flashes 1–4 directly)
const galleyDrawer = (() => {
  const cx = AC.x, fx = cx + 2.635, z = -24.62 + 1.2, y = 0.942;
  const g = new THREE.Group(); g.name = 'Crew document drawer'; g.userData.noBatch = true; g.position.set(fx, y, z); world.add(g);
  const front = rbox('Drawer front', [0.02, 0.064, 0.5], [0, 0, 0], M.steel, 0.006, g);
  rbox('Drawer handle', [0.02, 0.016, 0.22], [-0.016, 0.004, 0], M.darkSteel, 0.006, g);
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.006, 0.46), M.darkSteel); tray.position.set(0.19, -0.028, 0); g.add(tray);
  const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.006, 10), material('#300', 0.3, 0, '#ff3b2a', 2)); lamp.position.set(-0.011, 0.02, 0.2); lamp.rotation.y = -Math.PI / 2; lamp.userData.noBatch = true; g.add(lamp);
  for (const m of [front, g]) { m.userData.kind = 'galleyDrawer'; m.userData.label = 'Open the drawer'; }
  AIRCRAFT_PARTS.push(g);
  let open = false;
  return {
    unlock() { lamp.material = material('#030', 0.3, 0, '#3cff8a', 2); },
    use() {
      if (!galleyUnlocked) { playTone([220], 0.08, 0.04); showCaption(null, 'Locked. A small red light by the handle.', 2800); return; }
      if (open) return;
      open = true; playTone([520, 390], 0.08, 0.03);
      for (const m of [front, g]) { m.userData.kind = null; }
      const t0 = performance.now(), step = () => { const k = Math.min(1, (performance.now() - t0) / 450); g.position.x = fx - 0.3 * (1 - (1 - k) ** 3); if (k < 1) requestAnimationFrame(step); };
      step();
    },
  };
})();
// The blue call buttons: one on the overhead panel beside every reading light (one instanced mesh), and a lit cap
// that shows while a seat's call is active
const callIconTex = (lit) => canvasTexture((g, w, h) => {
  g.fillStyle = lit ? '#5aa8ff' : '#1d4fa8'; g.beginPath(); g.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 6; g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 5, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(w / 2, h * 0.33, w * 0.1, 0, Math.PI * 2); g.fill(); // head
  g.beginPath(); g.roundRect(w * 0.33, h * 0.46, w * 0.34, h * 0.3, [w * 0.1, w * 0.1, 4, 4]); g.fill(); // body
}, 128, 128);
const CALL_SEATS = [], CALL_LIT = {};
const callButtons = (() => {
  for (const seat of Object.keys(READING_LIGHTS)) CALL_SEATS.push(seat);
  const geo = new THREE.CylinderGeometry(0.032, 0.034, 0.012, 28);
  const side = material('#d8dce0', 0.4, 0.2), off = new THREE.MeshStandardMaterial({ map: callIconTex(false), roughness: 0.35 });
  const mesh = new THREE.InstancedMesh(geo, [side, side, off], CALL_SEATS.length); mesh.name = 'Call buttons'; mesh.userData.noBatch = true;
  const litGeo = new THREE.CircleGeometry(0.034, 28), litMat = new THREE.MeshBasicMaterial({ map: callIconTex(true), toneMapped: false });
  const m4 = new THREE.Matrix4(), off3 = new THREE.Vector3(0.1, -0.004, 0);
  CALL_SEATS.forEach((seat, i) => {
    const lens = READING_LIGHTS[seat], p = lens.position.clone().add(off3);
    m4.makeTranslation(p.x, p.y, p.z); mesh.setMatrixAt(i, m4);
    if (SERVICE_LOG.some(r => r[1] === seat)) {
      const lit = new THREE.Mesh(litGeo, litMat); lit.rotation.x = Math.PI / 2; lit.position.copy(p).y -= 0.0065; lit.name = `Call button ${seat} (lit)`;
      lit.userData.noBatch = true; lit.userData.seat = seat; lens.parent.add(lit); CALL_LIT[seat] = lit;
      // a blue call lamp beside the button, lit until the call is cleared (no real light: changing the light count recompiles every shader)
      const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.016, 16), new THREE.MeshBasicMaterial({ color: '#7cc0ff', toneMapped: false })); lamp.rotation.x = Math.PI / 2; lamp.position.copy(p).add(new THREE.Vector3(0.075, -0.002, 0)); lamp.name = `Call lamp ${seat}`; lamp.userData.noBatch = true; lens.parent.add(lamp); lit.userData.lamp = lamp;
    }
  });
  mesh.instanceMatrix.needsUpdate = true; READING_LIGHTS[CALL_SEATS[0]].parent.add(mesh);
  AIRCRAFT_PARTS.push(mesh, ...Object.values(CALL_LIT));
  return mesh;
})();
function updateCallButtons() { for (const [seat, m] of Object.entries(CALL_LIT)) m.visible = m.userData.lamp.visible = galleyPuzzle.isActive(seat); }
updateCallButtons();
const _ray0 = new THREE.Vector2(0, 0);
function callButtonAimed() {
  raycaster.setFromCamera(_ray0, camera);
  const hit = raycaster.intersectObjects([callButtons, ...Object.values(CALL_LIT)], false)[0];
  if (!hit || hit.distance > 3.2) return null;
  return hit.object.userData.seat || CALL_SEATS[hit.instanceId] || null;
}
function pressCallButton() {
  const seat = callButtonAimed(); if (!seat) return;
  const was = galleyPuzzle.isActive(seat);
  playTone([1180], 0.04, 0.03);
  const r = galleyPuzzle.select(seat);
  if (r === 'reset') showCaption(null, 'Bing. Every cleared light comes back on. Clear sequence interrupted.', 3500);
  else if (r === 'complete') showCaption(null, 'The last light goes out. Completed requests cleared.', 3500);
  else if (r === 'none' && !was) showCaption(null, 'Nobody here asked for anything.', 2200);
}
// Puzzle 3 solved: the monitor wakes up, the drawer's light turns green and the call buttons can be pressed
function unlockGalley() {
  if (galleyUnlocked) return; galleyUnlocked = true;
  clue(galleyMonitor, galleyTex, 'Look at the call monitor');
  galleyDrawer.unlock();
  callButtons.userData.kind = 'callButton'; callButtons.userData.label = 'Press the call button';
  for (const m of Object.values(CALL_LIT)) { m.userData.kind = 'callButton'; m.userData.label = 'Press the call button'; }
}
const _camPos2 = new THREE.Vector3(), _monPos = new THREE.Vector3();
function updateGalleyMonitor(now) {
  if (target && target.userData.kind === 'callButton') { const s = callButtonAimed(); target.userData.label = s ? `Press the call button · ${s}` : 'Press the call button'; }
  if (camera.getWorldPosition(_camPos2).distanceTo(galleyMonitor.getWorldPosition(_monPos)) > 9 || now - galleyDrawnAt < 60) return;
  galleyDrawnAt = now; galleyScreen.draw(now, null, !galleyUnlocked); galleyTex.needsUpdate = true;
}
// Puzzle 5: the last three calls (1C, 6B, 4B) want their meals. In the crew galley in the nose: work out all three orders
// from the clean paperwork on the noticeboard (story/mealOrders.js), enter them at the terminal, then build the trays
// against the clock (story/galleyService.js) — slipping two drops from the amber bottle into 4B's cup per
// M. Vale's note — and carry each tray to its seat. Serving all three empties the call board and releases crew rest.
const PUZZLE5_NEXT = {
  unlock: null, // a key of LOCKS to open (LOCKS.upperDeck is the main staircase)
  event: () => {},
};
PUZZLE4_NEXT.event = () => {
  setTimeout(() => { playVoice(); showCaption(...LINES.boardNearlyQuiet, 6000); }, 2600);
  setTimeout(() => { playVoice(); showCaption(...LINES.trayRequest, 7500); }, 9200);
  openOrders();
};
const mealSounds = {
  take: () => playTone([620], 0.05, 0.03), place: () => playTone([300], 0.06, 0.05), oven: () => playRattle(), pour: () => noiseBurst(0.9, 0.03, 1400), bin: () => noiseBurst(0.2, 0.06, 500),
  drop: () => playTone([920, 680], 0.06, 0.03),
  trayReady: () => playTone([660, 990], 0.12, 0.05), ovenReady: () => playTone([1320, 1320, 1320], 0.1, 0.06), cupFull: () => playTone([1040, 1040], 0.07, 0.04),
};
let jolt = 0;
const mealService = createGalleyService({ onEvent(type, d) {
  mealSounds[type]?.();
  if (type === 'refuse') { playTone([260, 220], 0.09, 0.05); showCaption(null, d.text, 2600); }
  if (type === 'burnt') { playTone([330, 247], 0.14, 0.06); showCaption(null, `Something is burning in oven ${d.oven + 1}.`, 2800); }
  if (type === 'overflow') { noiseBurst(0.5, 0.05, 900); showCaption(null, 'A cup has run over at the brewer.', 2600); }
  if (type === 'bumpWarn') { ding(); showCaption('Cabin', 'Seat belt chime. Stand still.', 2400); }
  if (type === 'bump') { jolt = performance.now(); noiseBurst(1.3, 0.09, 120); playRattle(); }
  if (type === 'spill') { noiseBurst(0.3, 0.06, 1100); showCaption(null, d.on === 'tray' ? 'The drink goes over the tray. Back for another.' : 'The cup goes over. Empty again.', 3200); }
  if (type === 'timeout') { playVoice(); showCaption(...LINES.serviceRetry, 6500); }
  if (type === 'served') mealServed(d.seat, d.tray, d.done);
} });
const orderPuzzle = createOrderPuzzle({ onComplete: () => mealService.unlock() });
const mealSeats = {
  '1C': world.getObjectByName('Seat 1C'),
  '6B': world.getObjectByName('Seat 6B'),
  '4B': world.getObjectByName('Seat 4B'),
};
const galleyStations = createGalleyStations({
  kit: { rbox, box, cylinder, material, canvasTexture, plane, M, world, add: o => { world.add(o); AIRCRAFT_PARTS.push(o); } },
  service: mealService, camera, cx: AC.x, F: CABIN.front, W: CABIN.cockpitWall, seats: mealSeats,
});
const orderTerminal = createOrderTerminal({
  puzzle: orderPuzzle, service: mealService, onStart: () => mealService.start(), onClose: ({ free }) => { if (!free) resumeLook(); },
  beep: k => playTone(k === 'ok' ? [660, 880, 1320] : k === 'bad' ? [330, 247] : [900], k === 'key' ? 0.03 : 0.12, k === 'key' ? 0.02 : 0.05),
});
const updateTickets = createTicketHud(mealService);
const corkTexture = () => canvasTexture((g, w, h) => {
  g.fillStyle = '#a67c4c'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 5200; i++) { g.fillStyle = ['#8a6238', '#bb9160', '#6f4c2a', '#c9a273'][i % 4]; g.globalAlpha = 0.5; g.beginPath(); g.ellipse((Math.sin(i * 12.9898) * 43758.5453 % 1 + 1) % 1 * w, (Math.sin(i * 78.233) * 12543.123 % 1 + 1) % 1 * h, 1 + (i % 5) * 0.7, 1 + (i % 3) * 0.6, i, 0, 7); g.fill(); }
}, 550, 360);
// The noticeboard (aft wall), side-wall documents (port and starboard upper cabinets), and the terminal
(() => {
  const cx = AC.x, z = CABIN.cockpitWall - 0.045, parts = [];
  parts.push(rbox('Crew galley noticeboard', [1.10, 0.72, 0.02], [cx - 1.52, 1.5, z - 0.005], new THREE.MeshStandardMaterial({ roughness: 0.95, map: corkTexture() }), 0.01));
  const pin = (id, x, y, w, h, tilt, label) => {
    const m = docSheet(id, [cx + x, y, z - 0.019], [w, h], [0, Math.PI, tilt], label); parts.push(m);
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.007, 10, 8), M.amber); p.position.set(cx + x, y + h / 2 - 0.014, z - 0.022); world.add(p); parts.push(p);
  };
  pin('orderSheet', -1.26, 1.50, 0.44, 0.368, 0.018, 'Read the meal dockets');
  pin('specialMeals', -1.78, 1.50, 0.44, 0.304, -0.016, 'Read the special meals list');
  // Side galley walls (taped in front of upper cabinet latches so players scan around the galley):
  // Port upper cabinet (above chilled food): YESTERDAY'S V-311 return sheet
  const portSheet = docSheet('returnSheet', [cx - 2.792, 1.95, -29.0], [0.46, 0.36], [0, Math.PI / 2, -0.02], 'Read yesterday\'s V-311 return sheet');
  const portPin = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), material('#a6261d', 0.5, 0.1));
  portPin.position.set(cx - 2.789, 2.12, -29.0); world.add(portPin);
  // Starboard upper cabinet (above meal trays): tonight's menu card (what each dish and drink is)
  const stbdSheet = docSheet('menuCard', [cx + 2.792, 1.95, -29.1], [0.46, 0.376], [0, -Math.PI / 2, 0.018], 'Read tonight\'s menu card');
  const stbdPin = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), M.amber);
  stbdPin.position.set(cx + 2.789, 2.12, -29.1); world.add(stbdPin);
  // Single copy of the handwritten note, sitting ONLY beside the small amber bottle on the forward counter
  parts.push(portSheet, portPin, stbdSheet, stbdPin);
  parts.push(docSheet('valeNote', [cx - 0.16, 1.026, CABIN.front + 0.38], [0.16, 0.135], [-Math.PI / 2, 0, 0.12], 'Read the note by the amber bottle'));
  AIRCRAFT_PARTS.push(...parts);
})();
const orderScreen = (() => {
  const cx = AC.x, z = CABIN.cockpitWall - 0.05, w = 0.56, h = 0.35, c = document.createElement('canvas'); c.width = 640; c.height = 400;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const bezel = rbox('Order terminal', [w + 0.05, h + 0.05, 0.03], [cx + 1.36, 1.46, z], M.darkSteel, 0.012);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); scr.position.set(cx + 1.36, 1.46, z - 0.017); scr.rotation.y = Math.PI; scr.name = 'Order terminal screen'; world.add(scr);
  for (const m of [bezel, scr]) { m.userData.noBatch = true; m.userData.kind = 'orderTerminal'; m.userData.label = 'Use the order terminal'; }
  AIRCRAFT_PARTS.push(bezel, scr);
  let last = '';
  return () => {
    const s = mealService.state, on = orderPuzzle.state.open, left = MEAL_SEATS.filter(x => !s.served[x]).length;
    const [head, sub, col] = !on ? ['STANDBY', '', '#2b3a50'] : s.phase === 'locked' ? [`${left} TRAYS OUTSTANDING`, 'Match the dockets', '#ffb020'] : s.phase === 'ready' ? ['ORDERS ON FILE', 'Start service', '#36d07a'] : s.phase === 'running' ? ['SERVICE RUNNING', `${left} to serve`, '#ffb020'] : ['SERVICE COMPLETE', 'Nothing outstanding', '#36d07a'];
    if (head + sub === last) return; last = head + sub;
    const g = c.getContext('2d'); g.fillStyle = '#0a0f16'; g.fillRect(0, 0, 640, 400); g.fillStyle = '#132c5a'; g.fillRect(0, 0, 640, 64);
    g.fillStyle = '#f3b234'; g.font = '700 25px "DM Mono", Consolas, monospace'; g.fillText('GALLEY ORDER TERMINAL', 26, 42);
    g.textAlign = 'center'; g.fillStyle = col; g.font = '700 44px "DM Mono", Consolas, monospace'; g.fillText(head, 320, 220); g.fillStyle = '#9fb1c8'; g.font = '500 28px "DM Mono", Consolas, monospace'; g.fillText(sub, 320, 272); g.textAlign = 'left'; tex.needsUpdate = true;
  };
})();
function openOrders() { orderPuzzle.state.open = true; }
function useOrderTerminal() {
  if (!orderPuzzle.state.open) { showCaption(null, 'On standby. Nothing outstanding for the crew to enter yet.', 2800); return; }
  hideInspect(); orderTerminal.show(); controls.unlock(); renderer.domElement.style.cursor = 'default';
}
function useMealSeat(seat) {
  if (mealService.state.hand?.type === 'tray') { mealService.deliver(seat); return; }
  if (braceAwake() && seat === '4B') { showCaption(null, 'Still asleep. Through all of that.', 4000); return; }
  playVoice();
  if (braceAwake()) { showCaption(...LINES[seat === '1C' ? 'brace1C' : 'brace6B'], 5500); return; }
  showCaption(...LINES[`guest${seat}`], 7000);
  keep(`guest${seat}`); // jotted down, so it can be read beside the cards
}
function mealServed(seat, tray, done) {
  galleyStations.served(seat, tray); galleyPuzzle.serve(seat); playTone([880, 1175], 0.12, 0.05);
  playVoice();
  if (seat === '1C') showCaption(...LINES.served1C, 5000);
  else if (seat === '6B') showCaption(...LINES.served6B, 5000);
  else { showCaption(...LINES.served4B, 6000); setTimeout(() => world.getObjectByName('Seat 4B')?.traverse(o => { if (o.userData?.opts?.role === 'passenger') o.userData.asleep = true; }), 25000); } // the drops take a little while
  if (!done) return;
  crewResting = true; closeCrewBunks();
  setTimeout(() => {
    playVoice(); showCaption(...LINES.boardClear, 7000);
    if (PUZZLE5_NEXT.unlock) LOCKS[PUZZLE5_NEXT.unlock]?.open?.();
    PUZZLE5_NEXT.event?.();
  }, 6000);
}
const _mealPrev = new THREE.Vector3(); let mealMoving = 0;
function updateMealService(dt) {
  // moving: walked in the last tenth of a second (a small grace, so letting go of the key counts at once)
  const step = Math.hypot(camera.position.x - _mealPrev.x, camera.position.z - _mealPrev.z); _mealPrev.copy(camera.position);
  mealMoving = step > 0.004 && step < 1 ? 0.1 : Math.max(0, mealMoving - dt);
  // the clock only runs while you are in control (not behind a menu)
  if (gameStarted && controls.isLocked && !journal.isOpen && !nap) mealService.update(dt, mealMoving > 0);
  galleyStations.update({ talk: orderPuzzle.state.open });
  updateTickets(gameStarted && !orderTerminal.isOpen && !journal.isOpen && !ifeActive);
  orderScreen();
  // the jolt: the picture shakes for a moment, the player does not move
  const k = jolt ? 1 - (performance.now() - jolt) / 1500 : 0, el = renderer.domElement;
  if (k > 0) { const t = performance.now(); el.style.transform = `translate(${(Math.sin(t / 31) * 7 * k).toFixed(1)}px, ${(Math.sin(t / 23) * 9 * k).toFixed(1)}px) scale(1.02)`; }
  else if (jolt) { jolt = 0; el.style.transform = ''; }
}
// TESTING: finish a stage of puzzle 5 at once (dev panel)
function devMeals(stage) {
  openOrders();
  if (!orderPuzzle.state.done) for (const s of MEAL_SEATS) { orderPuzzle.state.entry[s] = { ...ORDERS[s] }; orderPuzzle.submit(s); }
  if (stage === 'orders') return;
  if (mealService.state.phase === 'ready') mealService.start();
  const S = mealService.state, hot = id => ({ type: 'food', id, heat: (HEAT[id] ?? 0) + 1 });
  for (const t of Object.values(S.tickets)) {
    const o = ORDERS[t.seat];
    const drink = o.drink === 'sparkling' ? hot(o.drink) : { type: 'cup', liquid: o.drink === 'coffee' ? 'coffee' : 'water', tea: o.drink === 'coffee' ? null : o.drink, fill: 1, over: 0, dosed: t.seat === '4B' };
    Object.assign(t.tray, { main: hot(o.main), side: hot(o.side), drink });
  }
  S.version++;
  if (stage === 'served') for (const s of MEAL_SEATS) if (S.tickets[s]) { S.tickets[s].out = true; S.hand = { type: 'tray', seat: s }; mealService.deliver(s); }
}
// ---------------------------------------------------------------------------
// Puzzle 6, "Brace Position". With the crew asleep upstairs you nod off in 5D, and wake to severe turbulence: a dark cabin,
// oxygen masks down and screaming in Economy. The folded safety card in your seat pocket is covered in ink (it has been there
// all flight, but the masks and marks it speaks of only appear now). Fold it (story/braceCard.js has
// the rules), match its marks to the mask doors in Economy, and pull four sets of masks in the order of the airline's brace
// drill. The floor lights, which run aft to the exits, turn round and lead to the main stairs, and the rope drops.
// ---------------------------------------------------------------------------
const PUZZLE6_NEXT = { event: () => {} }; // the Sky Bar puzzle starts here
let braceStage = 'before'; // before -> tired -> asleep -> awake -> done
let nap = null, napAt = 0, hasInkedCard = false, cabinDim = 1, dimTo = 1, exposure = 0.94, exposureTo = 0.94, turbulence = 0, nextBump = 0, inkNoticed = false, cardNudgeAt = 0;
const braceAwake = () => braceStage === 'awake' || braceStage === 'done';
const braceScene = createBraceScene({ kit: { material, canvasTexture, cylinder, box, add: o => { world.add(o); AIRCRAFT_PARTS.push(o); } }, rowZ: CABIN.rowZ, cx: AC.x, binY: BIN.y0,
  rows: CABINS[1].rows,
  // Where the floor lights run on the starboard side, from the back of the cabin to the stairs, as [x, z] from the centreline
  // (port is a mirror image, except the Business doorway). They cut in between both pairs of aft washrooms, which close the aisles.
  // If an exit or a wall moves at the back, change the first points here.
  floorPath: side => [[1.85, 17.05], [1.85, 6.42], [0.42, 6.2], [0.42, 3.35], [1.85, 3.1], [1.85, -16.7], [side < 0 ? 1.4 : 1.87, -17.6], [side < 0 ? 1.4 : 1.87, -21.45], [0.16, CABIN.stair.z0 - 0.6]] });
{ const ok = checkCard(); if (ok.length !== 1) console.error('The folding card has', ok.length, 'good folds; expected 1'); }
const foldCard = createFoldingCard({
  onFold: () => noiseBurst(0.22, 0.16, 3200, 0.7),
  onClose: ({ free }) => {
    if (!free) resumeLook();
    if (inkNoticed) return;
    inkNoticed = true;
    showCaption(null, braceAwake() ? 'Wake 5D. That is your seat. Somebody expected you to be asleep.' : 'A card from Economy, in a Business seat, with your seat number on it. The ink is only halves of things. You keep it.', 6500);
  },
});
function openFoldCard() { lastItem = openFoldCard; hideInspect(); keys.clear(); foldCard.show(); controls.unlock(); renderer.domElement.style.cursor = 'default'; }
const inkedTex = new THREE.CanvasTexture(drawCard(1)); inkedTex.colorSpace = THREE.SRGBColorSpace; inkedTex.userData.aspect = 1280 / 660; inkedTex.anisotropy = 8;
const cleanTex = new THREE.CanvasTexture(drawCleanCard()); cleanTex.colorSpace = THREE.SRGBColorSpace; cleanTex.userData.aspect = 1400 / 720; cleanTex.anisotropy = 8;
// The inked card, folded shut in the seat pocket in front of 5D from the start, beside the flat card with the circled rows.
// It is narrower and taller than that one, with "5D" in pen on its cover.
const coverTex = new THREE.CanvasTexture(drawCover()); coverTex.colorSpace = THREE.SRGBColorSpace; coverTex.anisotropy = 8;
const inkedCard = new THREE.Group(); inkedCard.name = 'Folded safety card';
{
  const flat = world.getObjectByName('Seat 4D pocket card');
  inkedCard.position.copy(flat.position).add(new THREE.Vector3(-0.097, 0.03, -0.004)); inkedCard.rotation.z = 0.05; flat.parent.add(inkedCard);
  const paper = box('Folded safety card paper', [0.072, 0.2, 0.007], [0, 0, 0], material('#e9e2cf', 0.85, 0), { parent: inkedCard, cast: false }); paper.userData.noBatch = true;
  const cover = printed('Folded safety card cover', [0, 0, 0.0045], [0.07, 0.198], coverTex, [0, 0, 0], inkedCard);
  cover.material.emissive.set('#ffffff'); cover.material.emissiveMap = coverTex; cover.material.emissiveIntensity = 0.25;
  const hit = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.22, 0.03), new THREE.MeshBasicMaterial({ visible: false })); hit.userData.noBatch = true; inkedCard.add(hit);
  Object.assign(inkedCard.userData, { noBatch: true, kind: 'inkedCard', label: 'Take the folded safety card' });
}
// Clean cards: standing in the pockets of aisle seats all through Economy
for (const [seat, L] of [[10, 'C'], [11, 'B'], [12, 'E'], [13, 'F'], [14, 'C'], [15, 'E'], [16, 'B'], [17, 'E'], [17, 'F']]) {
  const m = printed('Economy safety card', [AC.x + CABIN.economy[L], 0.66, CABIN.rowZ(seat) + 0.365], [0.2, 0.103], cleanTex, [-0.08, 0, 0], braceScene.root);
  clue(m, cleanTex, 'Read the safety card', { id: 'cleanCard', cat: 'Aircraft documents', title: 'Safety card, Economy', where: 'Seat pockets in Economy' });
}
// Three passengers who saw something
for (const [row, L, line] of [[12, 'C', 'brace12C'], [13, 'F', 'brace13F'], [17, 'C', 'brace17C']]) {
  const hit = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.95, 0.56), new THREE.MeshBasicMaterial({ visible: false })); hit.position.set(AC.x + CABIN.economy[L], 0.98, CABIN.rowZ(row)); hit.userData.noBatch = true; braceScene.root.add(hit);
  remark(hit, `Talk to the passenger in ${row}${L}`, () => LINES[line], 'voice');
}
const economyPeople = PEOPLE_ANIM.filter(p => p.userData.opts.role === 'passenger' && !p.userData.opts.feetUp);

const bracePuzzle = createBracePuzzle({
  onPull(mark, n) {
    braceScene.pulled(mark, true); noiseBurst(0.5, 0.12, 5200, 0.8); playTone([420 + n * 60], 0.06, 0.04);
    // the floor lights hold their breath: dark until all four are down
    braceScene.lights(-1, 1, 1 - n * 0.24);
    if (n === 1) showCaption(null, 'The masks click down a notch and hiss. The floor lights dim.', 3500);
  },
  onTry(right, stray) {
    braceScene.lights(1, 0, 1); lampRun = { t: performance.now() + 900, to: right === 4 ? 1.05 : right / 4 * 0.9 + 0.04, right, stray };
  },
});
let lampRun = null;
function pullMask(set) {
  if (!set.mark) { showCaption(null, 'Ordinary masks. Nothing is written on this door.', 2400); return; }
  if (!hasInkedCard) { showCaption(null, 'Somebody has inked a symbol inside the door. The folded card in your seat pocket has ink on it too.', 5000); return; }
  if (bracePuzzle.state.done) { showCaption(null, 'It has done its job.', 2200); return; }
  if (!bracePuzzle.pull(set.mark)) showCaption(null, bracePuzzle.state.waiting ? 'The floor lights are changing. Watch them.' : 'Already pulled.', 2200);
}
function takeCard() {
  hasInkedCard = true; inkedCard.visible = false; target = null; playCloth();
  journal.add('inkedCard', { cat: 'Unexplained', title: 'Safety card, folded', where: 'Seat pocket in front of 5D', canvas: inkedTex.image, silent: true, open: openFoldCard });
  openFoldCard();
}
// Nodding off and waking up. Times in seconds from closing your eyes.
const NAP = [
  [0, () => { fadeEl.hidden = false; void fadeEl.offsetWidth; fadeEl.classList.remove('clear'); showCaption(null, 'Just a few minutes.', 2600); }],
  [3.2, () => wakeCabin()],
  [4.4, () => { noiseBurst(2.6, 0.12, 90, 0.8); }],
  [5.6, () => { turbulence = 1; playRattle(); noiseBurst(3, 0.35, 120, 0.7); playScreams(5); }],
  [6.4, () => { fadeEl.style.transitionDuration = '.35s'; fadeEl.classList.add('clear'); ding(); }],
  [7.4, () => { showCaption('Automatic announcement', 'Brace. Brace. Heads down, stay down.', 3600); playVoice(); }],
  [9.2, () => { playRattle(); noiseBurst(2.5, 0.3, 140, 0.7); playScreams(4); }],
  [11.6, () => { playRattle(); turbulence = Math.max(turbulence, 0.8); }],
  [15.5, () => { showCaption(null, 'The shaking stops. The screaming doesn\'t. It is coming from Economy.', 5500); playScreams(2); fadeEl.hidden = true; fadeEl.style.transitionDuration = ''; }],
  [16.2, () => endNap()],
];
function startNap() { braceStage = 'asleep'; nap = { t: 0, last: performance.now() }; napAt = 0; hideInspect(); keys.clear(); }
function runNap(now) { nap.t += Math.min(0.5, (now - nap.last) / 1000); nap.last = now; while (nap && napAt < NAP.length && NAP[napAt][0] <= nap.t) NAP[napAt++][1](); }
function endNap() { nap = null; seatbeltOn = false; braceStage = 'awake'; nextBump = performance.now() + 45000; cardNudgeAt = performance.now() + 5000; }
function skipNap() { if (!braceScene.root.visible) wakeCabin(); turbulence = Math.min(turbulence, 0.15); fadeEl.classList.add('clear'); fadeEl.style.transitionDuration = ''; setTimeout(() => { fadeEl.hidden = true; }, 1500); endNap(); showCaption(null, 'Somebody is screaming in Economy.', 4500); }
function wakeCabin() { // what changed while your eyes were shut
  braceScene.root.visible = true; braceScene.lights(-1, 1, 1); braceScene.shake(0.5);
  for (const s of SERVICE) { s.gone = true; s.p.visible = s.cart.visible = false; s.col.on = false; }
  LOCKS.economy.open(); setSeatbeltSign(true); dimTo = 0.24; exposureTo = 0.4;
  for (const p of economyPeople) p.userData.brace = 1;
  inkedCard.position.y += 0.035; inkedCard.rotation.z = 0.2; // the shaking has worked it half out of the pocket
}
function braceSolved() {
  braceStage = 'done'; LOCKS.upperDeck.openStairs(); playRattle(); playTone([523, 659, 784], 0.5, 0.06);
  dimTo = 0.5; exposureTo = 0.6;
  showCaption(null, 'The lights have turned round. They run forward, away from every exit, and stop at the stairs. Something up there unclips.', 8500);
  PUZZLE6_NEXT.event?.();
}
const BRACE_HINTS = [
  'Back to the exits. The lights only came forward as far as you had it right.',
  'Back to the exits again. Folded properly, the sentence along the bottom of the card should make sense, and every ink line above it should meet another.',
  'Back to the exits. The little figures are bracing, and there is a proper order for that. The cards in the seat pockets number it.',
];
function updateBrace(dt, now) {
  if (nap) runNap(now);
  if (braceStage === 'tired' && !storyBeats.tired && !captionUntil) { storyBeats.tired = true; showCaption(null, 'Nothing left to do down here. Your seat in row 5 is still made up. You could shut your eyes for a minute.', 6500); }
  if (!braceScene.root.visible) return;
  if (cardNudgeAt && now > cardNudgeAt && !captionUntil && !foldCard.isOpen) { // back to the card, once
    cardNudgeAt = 0;
    if (braceStage === 'awake') showCaption(null, hasInkedCard ? '"Wake 5D." It was written on that folded safety card. Time for a proper look at it.' : 'The folded safety card has slid half out of the seat pocket in front of you. Somebody has written 5D on it.', 7000);
  }
  // the lamps run forward after four pulls, then either reach the stairs or turn back
  if (lampRun && now > lampRun.t) {
    const k = (now - lampRun.t) / 2600, u = braceScene.lamps; u.reach.value = Math.min(lampRun.to, k);
    if (k >= Math.max(lampRun.to, 0.15) + 0.25) {
      const run = lampRun; lampRun = null;
      if (run.right === 4) braceSolved();
      else {
        braceScene.lights(-1, 1, 1); braceScene.pulled(null, false); playTone([330, 247], 0.16, 0.06); bracePuzzle.reset();
        const n = bracePuzzle.state.tries;
        showCaption(null, run.stray && n > 1 ? 'Back to the exits. At least one of those marks is not in the message on the card.' : BRACE_HINTS[(n - 1) % BRACE_HINTS.length], 7500);
      }
    }
  }
  if (braceAwake() && now > nextBump) { nextBump = now + 38000 + Math.random() * 30000; turbulence = Math.max(turbulence, 0.28); noiseBurst(1.6, 0.12, 120, 0.8); if (braceStage === 'awake') playScreams(1, 0.4); }
  turbulence *= Math.exp(-dt * (nap ? 0.22 : 0.9));
  if (turbulence > 0.02) braceScene.shake(0.42 * turbulence);
  if (!nap && braceStage !== 'asleep') for (const p of economyPeople) if (p.userData.brace > 0 && p.userData.opts.seed % 3) p.userData.brace = Math.max(0, p.userData.brace - dt * 0.12); // two in three sit up again
  const p = camera.position; braceScene.update(dt, now, p.y < AC.upperY && p.z > -7);
  // the light: low, and stuttering while the aircraft is being thrown about
  const flick = turbulence > 0.35 ? 0.72 + 0.28 * Math.sign(Math.sin(now * 0.021) + Math.sin(now * 0.0347)) : 1, ease = 1 - Math.exp(-dt * 1.6);
  cabinDim += (dimTo - cabinDim) * ease; exposure += (exposureTo - exposure) * ease; renderer.toneMappingExposure = exposure * flick; scene.environmentIntensity = 0.85 * cabinDim ** 0.6;
  const el = renderer.domElement;
  if (turbulence > 0.03) { const a = turbulence, t = now; el.style.transform = `translate(${((Math.sin(t / 37) * 9 + Math.sin(t / 113) * 13) * a).toFixed(1)}px, ${((Math.sin(t / 29) * 11 + Math.sin(t / 157) * 20) * a).toFixed(1)}px) rotate(${(Math.sin(t / 211) * 1.3 * a).toFixed(3)}deg) scale(${(1 + 0.07 * Math.min(1, a * 3)).toFixed(3)})`; shaking = true; }
  else if (shaking) { shaking = false; el.style.transform = ''; }
}
let shaking = false;
PUZZLE5_NEXT.event = () => { setTimeout(() => { if (braceStage === 'before') braceStage = 'tired'; }, 7500); };
// TESTING: start or finish puzzle 6 at once (dev panel)
function devBrace(stage) {
  crewResting = true;
  if (!braceAwake()) { if (!braceScene.root.visible) wakeCabin(); endNap(); }
  if (stage === 'awake') return;
  if (!hasInkedCard) { hasInkedCard = inkNoticed = true; inkedCard.visible = false; }
  if (stage === 'solved' && !bracePuzzle.state.done) { bracePuzzle.reset(); braceScene.pulled(null, false); for (const m of PULL_ORDER) bracePuzzle.pull(m); }
}
// ---------------------------------------------------------------------------
// Puzzle 7, "The Light List". The Sky Bar, on emergency power. The mood lighting is three circuits, of which two can be lit at
// once, and the drinks list and the route chart are printed in three inks that each show by one of them (story/skyChart.js has
// the rules, story/skyBarScene.js the room). Fly the brass aircraft to Tokyo along airways, round the storms and never against
// the wind, and a drawer under the chart opens on two pages of somebody's notebook.
// ---------------------------------------------------------------------------
const PUZZLE7_NEXT = { event: () => {} }; // the next puzzle starts here (the notebook page points at the shower room)
{ const wrong = checkChart(); if (wrong) console.error('The Sky Chart is broken:', wrong); }
let lightsKnown = false; // the 1 2 3 keys work once you have pressed a switch
const inLounge = (p = camera.position) => p.y > AC.upperY && p.z > -15.7 && p.z < -10.1; // cabin coordinates
const skyBar = createSkyBar({
  kit: { material, canvasTexture, rbox, box, cylinder, mesh, brass: M.brass, add: o => { world.add(o); AIRCRAFT_PARTS.push(o); } },
  camera, cx: AC.x, U: AC.upperY, barZ: -12.95, wallZ: -10.142,
  onEvent(type, d) {
    if (type === 'light') {
      playTone(d.on ? [330 + d.i * 110] : [220], 0.07, 0.04); if (d.dropped !== null) { noiseBurst(0.12, 0.12, 700); once('barLimit'); }
      if (!lightsKnown) { lightsKnown = true; once('barFirstLight'); }
    }
    if (type === 'moved' || type === 'back') playTone([type === 'moved' ? 980 : 700], 0.03, 0.03);
    if (type === 'cross') noiseBurst(0.12, 0.08, 3000);
    if (type === 'far') showCaption(null, `${d.to} is too far in one leg.`, 1800);
    if (type === 'arrived') playTone([980, 1180], 0.05, 0.04);
    if (type === 'wrong') { playTone([330, 247], 0.14, 0.05); noiseBurst(0.5, 0.06, 1800); showCaption(null, hintFor(d.bad, d.tries), 6500); }
    if (type === 'solved') { playTone([523, 659, 784, 1047], 0.16, 0.05); setTimeout(playRattle, 500); once('barSolved'); PUZZLE7_NEXT.event?.(); }
  },
});
function once(id, ms = 6500) { if (storyBeats[id]) return; storyBeats[id] = true; showCaption(...LINES[id], ms); }
function placeChartText() { // the help line and subtitles go beside the switch panel, whatever the window's shape
  const css = document.body.style, left = `${Math.round(Math.min(0.6, Math.max(0, skyBar.panelEdge())) * innerWidth + 14)}px`, up = `${promptEl.offsetHeight + 18}px`;
  if (css.getPropertyValue('--chart-left') !== left) css.setProperty('--chart-left', left);
  if (css.getPropertyValue('--chart-caption') !== up) css.setProperty('--chart-caption', up);
}
function openSkyChart() { hideInspect(); keys.clear(); target = null; skyBar.open(); document.body.classList.add('charting'); controls.unlock(); once('barChart'); }
function takeLightList() {
  const item = skyBar.menuItem, hold = () => { lastItem = hold; showInspect(item); resumeLook(); };
  journal.add('lightList', { cat: 'Aircraft documents', title: 'The Light List', where: 'Sky Bar', canvas: skyBar.menuImage(), open: hold }); hold();
}
{ // the two pages in the drawer, and a coaster somebody has written on
  const pages = [['barPage1', -0.15, -0.035, 0.1], ['barPage2', 0.14, -0.04, -0.07]];
  for (const [id, x, y, tilt] of pages) { const m = docSheet(id, [x, y, 0], [0.2, 0.2 / docTex(id).userData.aspect], [-Math.PI / 2, 0, tilt], 'Read the notebook page'); m.scale.setScalar(0.92); skyBar.drawer.add(m); }
  const c = drawCoaster(hand), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.userData.aspect = 1; t.held = [0.5, 330];
  const m = printed('Coaster with writing on it', [0.52, 0.9, 0.17], [0.1, 0.1], t, [-Math.PI / 2, 0, 0.25], skyBar.wall);
  clue(m, t, 'Read the back of the coaster', { id: 'barCoaster', cat: 'Unexplained', title: 'Back of a coaster', where: 'Under the Sky Chart' });
}
block(AC.x + 1.99, AC.x + 3.46, -10.43, -10.1, ...UPPER);
const loungeLights = () => (loungeLights.list ||= VIRTUAL_LIGHTS.filter(l => l.deck === 1 && l.pos.z < -10.5 && l.pos.z > -13.5).map(l => ({ l, colour: l.color.clone(), i: l.intensity }))); // found before take-off, so in cabin coordinates
const _lamp = new THREE.Color(), SKY_FILL = { sky: ROOMS.lounge.sky, ground: ROOMS.lounge.ground, i: ROOMS.lounge.i }; let skyTint = -1;
function updateSkyBar(dt) {
  const here = inLounge() || skyBar.isOpen; skyBar.update(dt, here);
  if (skyBar.isOpen) placeChartText(); else document.body.classList.remove('charting');
  if (here && gameStarted && (flight || crewResting)) once('barEmpty');
  if (here && skyBar.solved && !storyBeats.barPages && !inspecting && journal.has('barPage1') && journal.has('barPage2')) once('barPages', 8000);
  const { colour, amount } = skyBar.tint, sig = colour.r + colour.g * 3 + colour.b * 7;
  if (sig !== skyTint && lightPoolReady) { // only while a light is changing
    skyTint = sig;
    for (const { l, colour: c, i } of loungeLights()) { l.color.copy(c).lerp(colour, amount); l.intensity = i * (1 + 1.6 * amount); }
    for (const g of LOUNGE_GLOW) { g.m.emissive.copy(g.colour).lerp(colour, amount); g.m.emissiveIntensity = g.i * (1 + 0.5 * amount); g.m.color.set('#ffffff').lerp(_lamp.set('#222222'), amount); }
    ROOMS.skyBar.sky.copy(SKY_FILL.sky).lerp(colour, amount); ROOMS.skyBar.ground.copy(SKY_FILL.ground).lerp(_lamp.copy(colour).multiplyScalar(0.6), amount); ROOMS.skyBar.i = SKY_FILL.i * (1 + 0.5 * amount);
    updateLightZone(true);
  }
  // white reflections would wash the colour out
  scene.environmentIntensity = 0.85 * cabinDim ** 0.6 * (here ? 1 - 0.8 * amount : 1);
}
// Ground layers (apron, grass, taxiway and runway paint, lines and markings) sit only a centimetre or two apart,
// which flickers at a distance. Each thin horizontal piece near ground level gets a depth offset by its height
// above the apron: higher layers always win, at any range. Anything sunk below the apron is pushed back.
function settleGround(root = world) {
  const b = new THREE.Box3(), done = new Map();
  root.traverse(o => {
    if (!o.isMesh || Array.isArray(o.material) || o.material.transparent || o.userData.noSettle) return;
    b.setFromObject(o); if (b.isEmpty()) return;
    const h = b.max.y - b.min.y, d = b.max.y - APRON_Y;
    if (h > 0.06 || d > 0.08 || d < -0.2 || (b.max.x - b.min.x) * (b.max.z - b.min.z) < 0.01) return;
    const rank = d <= 0.001 ? (d < -0.001 ? 3 : 0) : -Math.max(1, Math.round(d * 200));
    if (rank === 0) return;
    const key = o.material.uuid + rank;
    if (!done.has(key)) { const m = o.material.clone(); m.polygonOffset = true; m.polygonOffsetFactor = rank; m.polygonOffsetUnits = rank * 2; done.set(key, m); }
    o.material = done.get(key);
  });
}
settleGround();
// Disable shadow casting on small enclosed interior cabin pieces to slash shadow-map cost with zero visible loss
{
  const sb = new THREE.Box3(), sz = new THREE.Vector3(), ct = new THREE.Vector3();
  world.traverse(o => {
    if (!o.isMesh || !o.castShadow) return;
    o.updateWorldMatrix(true, false);
    sb.setFromObject(o);
    if (sb.isEmpty()) return;
    sb.getCenter(ct);
    if (Math.abs(ct.x - AC.x) > 4.4 || ct.z < CABIN.front || ct.z > CABIN.mainBack || ct.y < 0.02 || ct.y > UPPER_CEIL) return;
    sb.getSize(sz);
    if (Math.max(sz.x, sz.y, sz.z) < 0.65) o.castShadow = false;
  });
}
drawWindows();
initLightPool();
// Static batching: every fixed, non-interactive piece is folded into one mesh per material (thousands of draw
// calls become a few hundred). Things that move, hide or respond to you are left alone. Pieces cleared from the
// runway at take-off, and the old mountain ring, get their own batches so they can still be hidden together.
const BATCH = (() => {
  const path = new Set(inTakeoffPath().out.filter(o => o.name !== 'Terminal facade below gate level'));
  const aftOf = top => Object.keys(AFT_ROOMS).find(k => AFT_ROOMS[k].includes(top));
  const aircraft = new Set(AIRCRAFT_PARTS), movers = new Set(PEOPLE_ANIM);
  for (const [seat, scr] of Object.entries(seatScreens)) if (seat !== '4D') delete scr.userData.seat; // only 4D's screen is ever used
  // Cut into patches, so what is behind you (or on the other deck) is skipped: 10 m lengths of cabin, 30 m squares outside
  const cell = (c, size, bucket) => Math.max(size.x, size.z) > 40 ? 'big' : bucket.startsWith('aft') ? '0' : bucket === 'aircraft' ? `${c.y > AC.upperY - 0.1 ? 'U' : c.y > -0.1 ? 'M' : 'L'}${Math.floor(c.z / 10)}` : `${Math.floor(c.x / 60)},${Math.floor(c.z / 60)}`;
  const result = staticBatch(world, {
    skip: o => o === planeGroup || o.isLight || movers.has(o) || o.userData.noBatch,
    bucketOf: top => aftOf(top) || (aircraft.has(top) ? 'aircraft' : path.has(top) ? 'path' : top.name === 'Mountain' ? 'mountain' : 'world'),
    cell, atlas: true,
  });
  for (const { mesh, bucket } of result.merged) {
    mesh.userData.batched = true;
    if (bucket === 'aircraft' || AFT_ROOMS[bucket]) AIRCRAFT_PARTS.push(mesh);
    AFT_ROOMS[bucket]?.push(mesh);
    if (bucket === 'path' || bucket === 'mountain') mesh.userData.takeoffHide = true;
  }
  const gone = new Set(result.removed);
  for (let i = AIRCRAFT_PARTS.length - 1; i >= 0; i--) if (gone.has(AIRCRAFT_PARTS[i])) AIRCRAFT_PARTS.splice(i, 1);
  for (const k in AFT_ROOMS) AFT_ROOMS[k] = AFT_ROOMS[k].filter(o => !gone.has(o));
  // Things that move or hide as one piece (ground vehicles, doors): merge the parts inside each
  const rigid = [];
  (function find(o) { for (const c of o.children) { if (movers.has(c) || c === planeGroup) continue; if (c.userData.noBatch && !c.isMesh) rigid.push(c); find(c); } })(world);
  for (const g of rigid) compactGroup(g, c => c.userData.noBatch || movers.has(c));
  fastAim(world);
  return { ...result, audit: auditBatches };
})();

// Quality: a preset for this machine (ultra, high, medium, low) that steps down by itself if the frame rate sags.
// G cycles the presets by hand (and remembers your choice).
const quality = createQuality({ renderer, view, sun, isSoftwareGl: IS_SOFTWARE_GL });
addEventListener('keydown', e => { if (e.key.toLowerCase() === 'g' && gameStarted && !ifeActive && !terminalActive && !orderTerminal.isOpen && !foldCard.isOpen && !skyBar.isOpen) { quality.cycle(); showCaption('Graphics', `${quality.name} quality`, 1500); } });
// Loading screen (index.html). Everything the game will ever draw is prepared here, behind the loading screen, so nothing
// has to be compiled or uploaded in the middle of play: models, then every shader (the browser builds them side by side),
// then every texture, a few at a time.
(async () => {
  const frame = () => new Promise(r => requestAnimationFrame(r));
  window.__loading?.stage('Boarding passengers', 0.6);
  await loadPeople().catch(() => {});
  updateLightZone(true); toOverlay(heldFrame); // the lights and layers as they will be in play
  window.__loading?.stage('Preparing the cabin', 0.75); await frame();
  renderer.setRenderTarget(view.on ? view.target : null); // shaders differ by where they draw
  const compiled = renderer.compileAsync(scene, camera); renderer.setRenderTarget(null); await compiled.catch(() => {});
  window.__loading?.stage('Polishing the windows', 0.9); await frame();
  const textures = new Set();
  scene.traverse(o => { for (const m of [].concat(o.material || [])) for (const v of Object.values(m)) if (v?.isTexture && v.image && !v.isRenderTargetTexture) textures.add(v); });
  let t0 = performance.now();
  for (const t of textures) { renderer.initTexture(t); if (performance.now() - t0 > 40) { await frame(); t0 = performance.now(); } }
  tick();
  for (let i = 0; i < 4; i++) await frame();
  window.__loading?.finish();
})();

// TESTING ONLY (remove before launch): the dev settings panel (devPanel.js). F8 or the DEV button opens it.
{
  const go = (x, z, tx, ty, tz, feet = 0) => {
    checkedIn = true; seated = false; terminalActive = false; ifeActive = false;
    feetY = feet; camera.position.set(x, feet + EYE, z); // aircraft coordinates: the camera rides inside the aircraft once it moves
    camera.lookAt(toWorldFromCabin(new THREE.Vector3(tx, ty, tz))); camera.updateMatrixWorld();
  };
  const cx = AC.x, U = AC.upperY;
  createDevPanel([
    { title: 'Puzzles', items: [
      { label: '1 · Check in as 5D (gate doors open)', run: () => { if (checkedIn) return; terminalActive = true; typedSeat = ANSWER; submitSeat(); controls.unlock(); setTimeout(() => hideInspect(), 50); } },
      { label: '2 · Open bin 5D and stow the briefcase', run: () => { if (!binOpen) openBin(); } },
      { label: 'Take your seat (starts the take-off)', run: () => { checkedIn = true; sitDown(); } },
      { label: '3 · Seat-back screen solved (call board live)', run: () => { screenPuzzleSolved = true; unlockGalley(); maybeSeatbeltOff(); } },
      { label: '4 · Clear the call board', run: () => { unlockGalley(); for (const s of CLEAR_SEQUENCE) galleyPuzzle.select(s); } },
      { label: '5 · Orders entered (service ready to start)', run: () => { unlockGalley(); devMeals('orders'); } },
      { label: '5 · All three trays made', run: () => { unlockGalley(); devMeals('trays'); } },
      { label: '5 · All three trays served', run: () => { unlockGalley(); for (const s of CLEAR_SEQUENCE) galleyPuzzle.select(s); devMeals('served'); } },
      { label: '6 · Tired (sit in 5D to fall asleep)', run: () => { crewResting = true; braceStage = 'tired'; } },
      { label: '6 · Awake in the dark cabin (card on the floor)', run: () => devBrace('awake') },
      { label: '6 · Masks pulled in the right order', run: () => devBrace('solved') },
      { label: '7 · Sky Bar (go there, stairs open)', run: () => { crewResting = true; LOCKS.upperDeck.open(); go(cx, -15.2, cx, U + 1.2, -12.9, U); } },
      { label: '7 · Sky Chart solved (drawer open)', run: () => { skyBar.solve(); } },
    ] },
    { title: 'Rooms', items: [
      { label: 'Unlock upper deck and crew rest', run: () => LOCKS.upperDeck.open() },
      { label: 'Unlock upstairs suites', run: () => { for (const k of Object.keys(LOCKS)) if (k.startsWith('suite')) LOCKS[k].open(); } },
      { label: 'Unlock Economy', run: () => LOCKS.economy.open() },
      { label: 'Unlock rear crew stairs', run: () => LOCKS.aftStair.open() },
      { label: 'Unlock flight deck', run: () => LOCKS.flightDeck.open() },
      { label: 'Unlock the lavatories', run: () => openLavatories() },
    ] },
    { title: 'Go to', items: [
      { label: 'Gate 03', run: () => { feetY = 0; seated = false; camera.position.copy(toCabinSpace(new THREE.Vector3(0, EYE, 2))); camera.lookAt(toCabinSpace(new THREE.Vector3(0, 1.3, -9))); } },
      { label: 'Boarding door', run: () => go(cx + 1.4, AC.doorZ, cx - 1, 1.5, AC.doorZ) },
      { label: 'Forward lobby (crew stations)', run: () => go(cx, -20.6, cx, 1.4, -24) },
      { label: 'Crew galley (nose)', run: () => go(cx, -28.2, cx, 1.2, -31) },
      { label: 'Seat 5D aisle', run: () => go(cx + 1.85, CABIN.rowZ(5), cx + 1.85, 1.4, CABIN.rowZ(5) - 4) },
      { label: 'Economy (front, port aisle)', run: () => go(cx - 1.85, -2.2, cx - 1.85, 1.4, 4) },
      { label: 'Upper deck (top of the main stairs)', run: () => go(cx, -16.6, cx, U + 1.4, -8, U) },
      { label: 'Sky Chart', run: () => go(cx + 2.3, -11.2, cx + 2.72, U + 1.4, -10.1, U) },
      { label: 'Crew rest', run: () => go(cx - 1.45, -23.7, cx - 2.3, U + 1.3, -25.9, U) },
    ] },
  ], { onOpen: () => controls.unlock() });
}
