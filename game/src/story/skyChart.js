// Puzzle 7, "The Light List": the rules and the artwork of the Sky Bar's route chart and drinks list. No three.js in here.
//
// The bar's mood lighting is three circuits: Sunset (red), Aurora (green) and Midnight (blue). The chart and the drinks list
// are printed in three pale inks on top of each other. Each ink soaks up one colour of light: under that light alone it
// turns black, and under the other two it is invisible.
//   Sunset   -> cyan ink     storm cells, sitting on waypoints       "go round them"
//   Aurora   -> magenta ink  the airways between waypoints           "keep to them"
//   Midnight -> yellow ink   the winds along some of the legs        "never push against them"
// The aircraft is on emergency power, so only two circuits can be lit at a time: you can compare two layers, never all three.
// The player flies a brass aircraft from Toronto to Tokyo, one waypoint at a time. checkChart() proves that only one line
// keeps all three rules, and that dropping any one rule lets others through. The first letters of its eight waypoints read
// HOLD FOUR, which is where the escorted container went (the handling notice at Gate 03). Nothing in the game says so out loud.
import { drawLand } from '../routeMap.js';

export const CHART = { w: 1600, h: 1000 };
export const LIGHTS = [
  { id: 'sunset', name: 'SUNSET', colour: '#ff4a35', drink: 'Red Eye' },
  { id: 'aurora', name: 'AURORA', colour: '#35e07a', drink: 'Northern Line' },
  { id: 'midnight', name: 'MIDNIGHT', colour: '#4d86ff', drink: 'Jet Stream' },
];
export const MAX_LIT = 2;
export const START = 'YYZ', END = 'HND';
export const POINTS = {
  YYZ: [1461, 624], HND: [196, 738], ANADA: [320, 169], KORYK: [329, 381], RIKKA: [306, 557], KURIL: [340, 733],
  SEDNA: [509, 220], UMIAK: [530, 421], ATTUK: [505, 615], PELAG: [566, 831], BERIN: [719, 160], OZERO: [748, 369],
  ALEUT: [716, 580], MIDWA: [743, 769], NOMAK: [948, 251], FROST: [956, 433], DENSU: [909, 648], KODIK: [953, 796],
  BOREA: [1088, 197], YUKON: [1143, 386], LUMEN: [1136, 568], ORKIT: [1132, 778], ARCTA: [1329, 229], NAHAN: [1338, 413],
  WINNI: [1313, 633], HUSKY: [1316, 829],
};
const pairs = s => s.split(', ').map(p => p.split(' '));
// Every leg the aircraft can physically be pushed along (neighbours, none crossing another), flyable or not
const LEGS = pairs('HND KURIL, YYZ WINNI, NOMAK BOREA, DENSU KODIK, KORYK RIKKA, RIKKA KURIL, KODIK ORKIT, YUKON LUMEN, NOMAK FROST, ARCTA NAHAN, PELAG MIDWA, LUMEN WINNI, ALEUT MIDWA, ORKIT HUSKY, FROST YUKON, UMIAK ATTUK, ANADA SEDNA, WINNI HUSKY, BOREA YUKON, YUKON NAHAN, SEDNA UMIAK, KURIL ATTUK, ALEUT DENSU, KORYK UMIAK, MIDWA DENSU, RIKKA ATTUK, LUMEN ORKIT, BERIN OZERO, MIDWA KODIK, HND RIKKA, ANADA KORYK, OZERO ALEUT, ATTUK ALEUT, OZERO FROST, SEDNA BERIN, FROST DENSU, NAHAN WINNI, UMIAK OZERO, ATTUK PELAG, FROST LUMEN, ORKIT WINNI, OZERO NOMAK, NOMAK YUKON, DENSU LUMEN, KORYK SEDNA, BOREA ARCTA, YUKON ARCTA, YYZ NAHAN, UMIAK ALEUT, KURIL PELAG, BERIN NOMAK, YYZ HUSKY, LUMEN NAHAN, DENSU ORKIT, RIKKA UMIAK, ALEUT FROST, SEDNA OZERO, ATTUK MIDWA');
// Magenta: the legs that are airways
const AIRWAYS = pairs('HND KURIL, DENSU KODIK, KORYK RIKKA, YUKON LUMEN, ALEUT MIDWA, ORKIT HUSKY, FROST YUKON, YUKON NAHAN, SEDNA UMIAK, LUMEN ORKIT, BERIN OZERO, MIDWA KODIK, HND RIKKA, OZERO ALEUT, OZERO FROST, SEDNA BERIN, FROST DENSU, NAHAN WINNI, UMIAK OZERO, ATTUK PELAG, ORKIT WINNI, OZERO NOMAK, NOMAK YUKON, DENSU LUMEN, BOREA ARCTA, YUKON ARCTA, YYZ NAHAN, UMIAK ALEUT, KURIL PELAG, BERIN NOMAK, YYZ HUSKY, LUMEN NAHAN, RIKKA UMIAK, ALEUT FROST, SEDNA OZERO');
// Cyan: waypoints with a storm on them
export const STORMS = ['BERIN', 'KORYK', 'ATTUK', 'NAHAN', 'SEDNA'];
// Yellow: the wind blows from the first to the second
const WINDS = pairs('ATTUK RIKKA, LUMEN WINNI, OZERO ALEUT, KODIK ORKIT, NOMAK FROST, FROST YUKON, UMIAK ATTUK, LUMEN YUKON, UMIAK ALEUT, NOMAK YUKON, MIDWA KODIK, FROST ALEUT, YYZ HUSKY, DENSU FROST, UMIAK RIKKA, RIKKA KURIL, FROST LUMEN, DENSU ORKIT');

const key = (a, b) => (a < b ? `${a} ${b}` : `${b} ${a}`);
const LEG = new Set(LEGS.map(p => key(...p))), AIR = new Set(AIRWAYS.map(p => key(...p))), WIND = new Map(WINDS.map(([a, b]) => [key(a, b), b]));
export const isLeg = (a, b) => LEG.has(key(a, b));
// What is wrong with flying from a to b, or null
export function fault(a, b) {
  if (!AIR.has(key(a, b))) return 'airway';
  if (STORMS.includes(b)) return 'storm';
  return WIND.has(key(a, b)) && WIND.get(key(a, b)) !== b ? 'wind' : null;
}
// Every line from Toronto to Tokyo that never visits a waypoint twice and breaks no rule, except any named in `ignore`
export function routes(ignore = [], cap = 1000) {
  const out = [], line = [START], next = Object.fromEntries(Object.keys(POINTS).map(p => [p, LEGS.filter(l => l.includes(p)).map(l => l[l[0] === p ? 1 : 0])]));
  const bad = (a, b) => (!ignore.includes('airway') && !AIR.has(key(a, b))) || (!ignore.includes('storm') && STORMS.includes(b)) || (!ignore.includes('wind') && WIND.has(key(a, b)) && WIND.get(key(a, b)) !== b);
  (function go() {
    const at = line[line.length - 1];
    if (at === END) { out.push([...line]); return; }
    for (const n of next[at]) if (out.length < cap && !line.includes(n) && !bad(at, n)) { line.push(n); go(); line.pop(); }
  })();
  return out;
}
// Self-check: one answer, and every rule is needed to reach it
export function checkChart() {
  const all = routes();
  if (all.length !== 1) return `${all.length} routes, expected 1`;
  const word = all[0].slice(1, -1).map(p => p[0]).join('');
  if (word !== 'HOLDFOUR') return `the route spells ${word}`;
  for (const r of ['airway', 'storm', 'wind']) if (routes([r], 2).length < 2) return `the ${r} rule is not needed`;
  return null;
}

// --- flying the brass aircraft -----------------------------------------------------------------------------------------
export function createSkyPuzzle({ onChange, onArrive } = {}) {
  const state = { line: [START], crossed: new Set(), tries: 0, waiting: false, done: false };
  const puzzle = {
    state,
    // Push the aircraft to a waypoint. A waypoint already on the line takes you back to it.
    move(to) {
      if (state.done || state.waiting) return 'busy';
      const at = state.line[state.line.length - 1], i = state.line.indexOf(to);
      if (to === at) return 'here';
      if (i >= 0) { state.line.length = i + 1; onChange?.(); return 'back'; }
      if (!isLeg(at, to)) return 'far';
      state.line.push(to); state.waiting = to === END; onChange?.();
      if (to === END) onArrive?.(puzzle.judge());
      return to === END ? 'arrived' : 'moved';
    },
    undo() { const l = state.line; return l.length > 1 ? puzzle.move(l[l.length - 2]) : 'here'; },
    cross(p) { if (state.done || p === START || p === END) return; state.crossed.has(p) ? state.crossed.delete(p) : state.crossed.add(p); onChange?.(); },
    // The first thing wrong with a finished line: { kind, from, to }, or null if it is right
    judge() { for (let i = 1; i < state.line.length; i++) { const kind = fault(state.line[i - 1], state.line[i]); if (kind) return { kind, from: state.line[i - 1], to: state.line[i] }; } return null; },
    finish(bad) { state.waiting = false; if (bad) { state.tries++; state.line.pop(); } else state.done = true; onChange?.(); },
  };
  return puzzle;
}
// What the chart says after a wrong line: the kind of mistake, and from the third try where it is
export function hintFor(bad, tries) {
  const what = { airway: 'part of that line follows no airway', storm: 'that line goes straight through a storm', wind: 'somewhere on that line you were pushing against the wind' }[bad.kind];
  const where = bad.kind === 'storm' ? `Look at ${bad.to} again.` : `Look again between ${bad.from} and ${bad.to}.`;
  return `The aircraft slides back off Tokyo: ${what}.${tries >= 3 ? ` ${where}` : ''}`;
}

// --- artwork -----------------------------------------------------------------------------------------------------------
// Both prints are drawn in full-strength inks: red, green and blue hold how much of each light the paper sends back. The
// shader in skyBarScene.js turns that into what you see. Anything in black or grey shows under every light.
const CYAN = '#00ffff', MAGENTA = '#ff00ff', YELLOW = '#ffff00', KEY = '#1b1b1b', GREY = '#8c8c8c';
const SANS = '"Segoe UI", "Helvetica Neue", Arial, sans-serif', SERIF = 'Georgia, "Times New Roman", serif';
const spaced = (g, px) => { if ('letterSpacing' in g) g.letterSpacing = `${px}px`; };
function sheet(w, h, scale) {
  const c = document.createElement('canvas'); c.width = w * scale; c.height = h * scale;
  const g = c.getContext('2d'); g.scale(scale, scale); g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
  return [c, g];
}
function storm(g, x, y, r) { // a storm cell the way a chart draws one: two arms round an eye, and rain falling out of it
  g.save(); g.translate(x, y); g.lineCap = 'round';
  g.globalAlpha = 0.34; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.globalAlpha = 1;
  g.lineWidth = 8;
  for (const a0 of [0, Math.PI]) { g.beginPath(); for (let i = 0; i <= 40; i++) { const t = i / 40, a = a0 + t * 3.9, q = r * (0.36 + 0.72 * t); g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } g.stroke(); }
  g.lineWidth = 5; for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(i * r * 0.36 + 10, r * 1.18); g.lineTo(i * r * 0.36 - 8, r * 1.55); g.stroke(); }
  g.restore();
}
function between(a, b, gap) { // a leg, stopping short of the waypoints at each end
  const [x0, y0] = POINTS[a], [x1, y1] = POINTS[b], d = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / d, uy = (y1 - y0) / d;
  return { x0: x0 + ux * gap, y0: y0 + uy * gap, ux, uy, len: d - gap * 2 };
}
export function drawChart(scale = 1.25) {
  const { w, h } = CHART, [c, g] = sheet(w, h, scale);
  // the black plate: graticule, land, the published route, title and waypoints
  g.strokeStyle = '#d9d9d9'; g.lineWidth = 1.5;
  for (let i = 0; i <= 12; i++) { const x = 60 + i * (w - 120) / 12; g.beginPath(); g.moveTo(x, 118); g.lineTo(x, h - 72); g.stroke(); }
  for (let i = 0; i <= 6; i++) { const y = 118 + i * (h - 190) / 6; g.beginPath(); g.moveTo(60, y); g.lineTo(w - 60, y); g.stroke(); }
  g.save(); g.beginPath(); g.rect(60, 118, w - 120, h - 190); g.clip(); g.translate(1, 60); g.scale(2.5, 2.5); g.fillStyle = '#ececec'; g.strokeStyle = '#a9a9a9'; g.lineWidth = 0.8; g.lineJoin = 'round'; drawLand(g); g.restore();
  g.strokeStyle = GREY; g.lineWidth = 3; g.setLineDash([16, 12]); g.beginPath(); g.moveTo(...POINTS.YYZ); g.bezierCurveTo(1180, 250, 560, 260, ...POINTS.HND); g.stroke(); g.setLineDash([]);
  g.strokeStyle = KEY; g.lineWidth = 5; g.strokeRect(26, 26, w - 52, h - 52); g.lineWidth = 2; g.strokeRect(38, 38, w - 76, h - 76); g.strokeRect(60, 118, w - 120, h - 190);
  g.fillStyle = KEY; g.textBaseline = 'middle'; g.font = `700 44px ${SERIF}`; spaced(g, 12); g.fillText('THE SKY CHART', 64, 80); spaced(g, 0);
  g.textAlign = 'right'; g.font = `italic 27px ${SERIF}`; g.fillText('Fly the brass aircraft to Tokyo. The house is watching.', w - 64, 82);
  g.textAlign = 'center'; g.font = `600 19px ${SANS}`; spaced(g, 4); g.fillText('V-AIR  ·  TORONTO  –  TOKYO  ·  PUBLISHED ROUTE SHOWN DASHED  ·  NOT FOR NAVIGATION', w / 2, h - 55); spaced(g, 0);
  // the three inks, one over the other
  g.globalCompositeOperation = 'multiply'; g.lineCap = 'round';
  g.fillStyle = g.strokeStyle = CYAN; for (const p of STORMS) storm(g, ...POINTS[p], 56);
  g.strokeStyle = MAGENTA; g.lineWidth = 8;
  for (const l of AIRWAYS) { const { x0, y0, ux, uy, len } = between(...l, 26); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + ux * len, y0 + uy * len); g.stroke(); }
  g.strokeStyle = YELLOW; g.lineWidth = 9; g.lineJoin = 'miter'; g.lineCap = 'butt';
  for (const l of WINDS) { // a run of chevrons pointing down the wind
    const { x0, y0, ux, uy, len } = between(...l, 34), n = Math.max(3, Math.floor(len / 26));
    for (let i = 0; i < n; i++) { const d = (i + 0.7) * len / n, x = x0 + ux * d, y = y0 + uy * d; g.beginPath(); g.moveTo(x - ux * 13 - uy * 15, y - uy * 13 + ux * 15); g.lineTo(x, y); g.lineTo(x - ux * 13 + uy * 15, y - uy * 13 - ux * 15); g.stroke(); }
  }
  // waypoints last, so nothing covers them
  g.globalCompositeOperation = 'source-over'; g.textAlign = 'center'; g.lineJoin = 'round';
  for (const [n, [x, y]] of Object.entries(POINTS)) {
    const end = n === START || n === END; g.strokeStyle = g.fillStyle = KEY;
    if (end) { g.beginPath(); g.arc(x, y, 21, 0, 7); g.fillStyle = '#ffffff'; g.fill(); g.lineWidth = 6; g.stroke(); g.fillStyle = KEY; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); }
    else { g.beginPath(); g.moveTo(x, y - 15); g.lineTo(x + 14, y + 10); g.lineTo(x - 14, y + 10); g.closePath(); g.fillStyle = '#ffffff'; g.fill(); g.lineWidth = 4.5; g.stroke(); g.fillStyle = KEY; }
    g.font = `700 ${end ? 30 : 25}px ${SANS}`; const label = n === START ? 'TORONTO' : n === END ? 'TOKYO' : n, ty = y + (end ? 44 : 32), half = g.measureText(label).width / 2 + 5;
    g.globalAlpha = 0.86; g.fillStyle = '#ffffff'; g.fillRect(x - half, ty - 14, half * 2, 27); g.globalAlpha = 1; g.fillStyle = KEY; g.fillText(label, x, ty);
  }
  return c;
}
// The Light List: three drinks printed over each other. Each one is only legible by its own light, and tells you what that
// light is for on the chart.
export const MENU = { w: 900, h: 1160 };
const DRINKS = [
  [CYAN, 'Red Eye', 'Vodka, blood orange, black pepper.', ['For heavy weather. By this light', 'you can see the storms. Go round', 'them. Nobody goes through.']],
  [MAGENTA, 'Northern Line', 'Gin, green chartreuse, cucumber.', ['For the well travelled. By this', 'light you can see the airways.', 'Keep to them. There is no other', 'way across.']],
  [YELLOW, 'Jet Stream', 'White rum, blue curaçao, cold air.', ['For anyone in a hurry. By this', 'light you can see the wind. Fly', 'with it, or where there is none.', 'Never against.']],
];
export function drawMenu(scale = 1.2) {
  const { w, h } = MENU, [c, g] = sheet(w, h, scale);
  g.strokeStyle = g.fillStyle = KEY; g.lineWidth = 5; g.strokeRect(26, 26, w - 52, h - 52); g.lineWidth = 2; g.strokeRect(38, 38, w - 76, h - 76);
  g.textAlign = 'center'; g.font = `600 24px ${SANS}`; spaced(g, 10); g.fillText('V-AIR SKY BAR', w / 2, 106);
  g.font = `700 74px ${SERIF}`; spaced(g, 2); g.fillText('The Light List', w / 2, 190); spaced(g, 0);
  g.font = `italic 33px ${SERIF}`; g.fillText('Every drink has its own light.', w / 2, 246); g.fillRect(w / 2 - 60, 276, 120, 3);
  g.globalCompositeOperation = 'multiply';
  DRINKS.forEach(([ink, name, what, lines], i) => { // each a little lower than the last, so by white light no line can be read
    let y = 392 + i * 22; g.fillStyle = ink; g.font = `700 82px ${SERIF}`; g.fillText(name, w / 2, y);
    y += 74; g.font = `600 36px ${SANS}`; g.fillText(what, w / 2, y); y += 92; g.font = `600 45px ${SERIF}`;
    for (const l of lines) { g.fillText(l, w / 2, y); y += 64; }
  });
  g.globalCompositeOperation = 'source-over'; g.fillStyle = KEY; g.fillRect(w / 2 - 60, 900, 120, 3);
  g.font = `italic 32px ${SERIF}`; g.fillText('Bored? Push the brass aircraft to Tokyo', w / 2, 962); g.fillText('on the Sky Chart, behind the bar.', w / 2, 1004);
  g.font = `600 23px ${SANS}`; g.fillText('Pour two lights at once and you will see two drinks at once.', w / 2, 1070);
  return c;
}
// How much each ink shows by plain white light (cyan, magenta, yellow). Magenta is the easiest to read, so it is the palest
export const PALE = [0.15, 0.065, 0.2];
// The print as it looks by plain white light, for the journal: the inks are too pale to read
export function byWhiteLight(canvas) {
  const c = document.createElement('canvas'); c.width = canvas.width / 2; c.height = canvas.height / 2;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(canvas, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height), p = d.data, paper = [246, 239, 224];
  for (let i = 0; i < p.length; i += 4) { const k = Math.max(p[i], p[i + 1], p[i + 2]) || 1; for (let j = 0; j < 3; j++) p[i + j] = paper[j] * (k / 255) * (1 - PALE[j] * (1 - p[i + j] / k)); }
  g.putImageData(d, 0, 0); return c;
}
// Somebody's advice on the back of a coaster
export function drawCoaster(hand) {
  const c = document.createElement('canvas'); c.width = c.height = 700; const g = c.getContext('2d');
  g.fillStyle = '#e9dfc8'; g.fillRect(0, 0, 700, 700); g.strokeStyle = 'rgba(120,80,30,.16)'; g.lineWidth = 16; g.beginPath(); g.arc(372, 338, 232, 0.4, 5.9); g.stroke();
  g.strokeStyle = '#b08a4a'; g.lineWidth = 5; g.strokeRect(24, 24, 652, 652);
  hand(g, 'Two lights at a time.\nKeep the third in your\nhead.\n\nCross off the storms first.\nThen start from Tokyo and\nwork home.', 66, 140, { size: 45, lh: 1.55 });
  return c;
}
// Your line and your crosses, drawn over the chart
export function drawLine(g, state, scale) {
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, g.canvas.width, g.canvas.height); g.scale(scale, scale); g.lineCap = g.lineJoin = 'round';
  for (const [w, col] of [[17, 'rgba(20,14,6,.75)'], [9, state.done ? '#ffe9b0' : '#f0c060']]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); state.line.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...POINTS[p])); g.stroke(); }
  g.font = `700 25px ${SANS}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 9; g.strokeStyle = '#f0c060'; g.fillStyle = KEY; // names the line has run over
  for (const p of state.line) if (p !== START && p !== END) { const [x, y] = POINTS[p]; g.strokeText(p, x, y + 32); g.fillText(p, x, y + 32); }
  for (const p of state.crossed) { const [x, y] = POINTS[p]; for (const [w, col] of [[13, 'rgba(255,255,255,.8)'], [7, '#141414']]) { g.strokeStyle = col; g.lineWidth = w; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x - 19, y - 3 - 19 * s); g.lineTo(x + 19, y - 3 + 19 * s); g.stroke(); } } }
}
