// Puzzle 6, "Brace Position": the rules and the artwork of the folding safety card. No three.js in here.
//
// The card has eight printed panels with a crease between each. Somebody has inked half-symbols along the edges of the
// panels. Tucking a crease behind hides the two panels either side of it and brings the next two edges together, so
// halves that were printed far apart meet and make a whole symbol. Two tucks give the message:
//   - down the first join, four marks: the same marks are inked inside some of the oxygen mask doors in Economy
//   - down the second join, four little figures bracing: the clean card in the Economy seat pockets numbers the brace
//     steps, and that number is the order in which to pull the masks
//   - along the bottom, the printed advice closes up into a new sentence, so you know when the fold is right
// Other tucks also make neat symbols, but they are false: two of their marks are on no door, and two of their figures
// are not in the airline's brace drill. checkCard() proves that only one fold holds up.

export const PANELS = 8, ROWS = 4;
export const WORDS = ['FOLLOW', 'CREW ORDERS.', 'IN SMOKE,', 'THE LIGHTS', 'SHOW EXITS,', 'SO LOOK', 'UP', 'FRONT.'];
export const SOLUTION = [1, 4]; // creases to tuck: crease k lies between panels k and k + 1

// A mark: the left and right halves are drawn separately, so any left half can meet any right half
export const MARKS = {
  ringBox: ['arc', 'box', 'dot'], diamond: ['chev', 'chev', 'bar'], boxRing: ['box', 'arc', ''], ringPoint: ['arc', 'chev', 'two'],
  boxRingDot: ['box', 'arc', 'dot'], pointBox: ['chev', 'box', ''], ring: ['arc', 'arc', 'bar'], boxPoint: ['box', 'chev', 'two'],
  pointRing: ['chev', 'arc', 'dot'],
};
// Row by row, what each join says. 'true' is panels 0|3 and 3|6, 'false' is panels 1|4 and 4|7.
const TRUE_MARKS = ['ringBox', 'diamond', 'boxRing', 'ringPoint'], FALSE_MARKS = ['boxRingDot', 'pointBox', 'ring', 'boxPoint'];
const TRUE_POSES = ['fold', 'reach', 'cover', 'belt'], FALSE_POSES = ['belt', 'armsUp', 'reach', 'recline'];
// The airline's own brace drill, as printed and numbered on the clean card
export const DRILL = [
  ['reach', 'Hands on the seat in front. Measure the gap.'], ['belt', 'Belt low and tight across the hips.'],
  ['fold', 'Chest to knees. Hold your ankles.'], ['cover', 'Both hands over your head. Stay down.'],
];
export const PULL_ORDER = DRILL.map(([pose]) => TRUE_MARKS[TRUE_POSES.indexOf(pose)]);
// The mask doors that carry a mark: row and seat block (AB, CDE, FG). Three of them are not wanted.
export const DOORS = { ringBox: [16, 'CDE'], diamond: [13, 'FG'], boxRing: [10, 'AB'], ringPoint: [18, 'AB'], boxRingDot: [11, 'CDE'], ring: [15, 'FG'], pointRing: [14, 'AB'] };

// What is inked on each edge of each panel
const EDGE = {
  right: { 0: ['mark', TRUE_MARKS], 1: ['mark', FALSE_MARKS], 3: ['pose', TRUE_POSES], 4: ['pose', FALSE_POSES] },
  left: { 3: ['mark', TRUE_MARKS], 4: ['mark', FALSE_MARKS], 6: ['pose', TRUE_POSES], 7: ['pose', FALSE_POSES] },
};

// --- folding -----------------------------------------------------------------------------------------------------
export const hiddenBy = tucks => new Set(tucks.flatMap(k => [k, k + 1]));
export const visible = tucks => { const h = hiddenBy(tucks); return [...Array(PANELS).keys()].filter(i => !h.has(i)); };
// A crease can be tucked if both its panels are showing and there is card left on either side
export const canTuck = (tucks, k) => { const h = hiddenBy(tucks); return k >= 1 && k <= PANELS - 3 && !h.has(k) && !h.has(k + 1); };
export const sentence = tucks => visible(tucks).map(i => WORDS[i]).join(' ');
// The whole symbols made where two edges have been brought together
export function joins(tucks) {
  const v = visible(tucks), out = [];
  for (let i = 1; i < v.length; i++) {
    const a = EDGE.right[v[i - 1]], b = EDGE.left[v[i]];
    if (v[i] !== v[i - 1] + 1 && a && b && a[1] === b[1]) out.push({ kind: a[0], rows: a[1] });
  }
  return out;
}
export function allFolds() {
  const out = [];
  (function go(tucks, from) { out.push(tucks); for (let k = from; k <= PANELS - 3; k++) if (canTuck(tucks, k)) go([...tucks, k], k + 1); })([], 1);
  return out;
}
// Self-check: exactly one fold gives four marks that are all in the cabin and four figures that are all in the drill
export function checkCard() {
  const drill = DRILL.map(d => d[0]);
  return allFolds().filter(t => {
    const j = joins(t), m = j.find(x => x.kind === 'mark'), p = j.find(x => x.kind === 'pose');
    return m && p && m.rows.every(x => DOORS[x]) && p.rows.every(x => drill.includes(x)) && new Set(p.rows).size === ROWS;
  });
}

// --- pulling the masks ---------------------------------------------------------------------------------------------
// Four pulls make a try. A wrong try says how far it was right: the floor lights run that far forward, then turn back.
export function createBracePuzzle({ onPull, onTry } = {}) {
  const state = { pulled: [], tries: 0, done: false, waiting: false };
  return {
    state,
    pull(mark) {
      if (state.done || state.waiting || state.pulled.includes(mark)) return false;
      state.pulled.push(mark); onPull?.(mark, state.pulled.length);
      if (state.pulled.length === ROWS) {
        let right = 0; while (right < ROWS && state.pulled[right] === PULL_ORDER[right]) right++;
        state.waiting = true; state.done = right === ROWS; if (!state.done) state.tries++;
        onTry?.(right, state.pulled.some(m => !PULL_ORDER.includes(m)));
      }
      return true;
    },
    reset() { if (state.done) return; state.pulled = []; state.waiting = false; },
  };
}

// --- artwork ---------------------------------------------------------------------------------------------------------
const PEN = '#1f3a8f', NAVY = '#13294f', SANS = '"Segoe UI", "Helvetica Neue", Arial, sans-serif', HAND = '"Segoe Print", "Ink Free", "Bradley Hand", "Comic Sans MS", cursive';
export const CARD = { w: 160, h: 660, top: 196, step: 104 }; // one panel, and where the four rows sit (canvas units)
const rowY = r => CARD.top + r * CARD.step;

// A mark centred on (0, 0), about 72 across. side: -1 left half only, 1 right half only, 0 both
export function drawMark(g, name, side = 0, r = 36) {
  const [l, rt, core] = MARKS[name];
  g.beginPath();
  for (const [s, shape] of [[-1, l], [1, rt]]) {
    if (side && side !== s) continue;
    g.moveTo(0, -r);
    if (shape === 'arc') g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, s < 0);
    if (shape === 'box') { g.lineTo(s * r * 0.9, -r); g.lineTo(s * r * 0.9, r); g.lineTo(0, r); }
    if (shape === 'chev') { g.lineTo(s * r * 1.05, 0); g.lineTo(0, r); }
    if (core === 'bar') { g.moveTo(0, 0); g.lineTo(s * r * 0.5, 0); }
    if (core === 'two') for (const y of [-0.28, 0.28]) { g.moveTo(0, y * r); g.lineTo(s * r * 0.45, y * r); }
  }
  g.stroke();
  if (core === 'dot') { g.beginPath(); if (side) g.arc(0, 0, r * 0.24, -Math.PI / 2, Math.PI / 2, side < 0); else g.arc(0, 0, r * 0.24, 0, Math.PI * 2); g.fill(); }
}
// A small figure in a seat, side on, facing right, about 92 across
const POSES = {
  belt: { sh: [-24, -14], head: [-24, -30], arm: [[-8, 0], [-14, 12]] }, reach: { sh: [-22, -12], head: [-21, -29], arm: [[8, -11], [37, -12]] },
  fold: { sh: [9, 1], head: [23, 5], arm: [[20, 22], [17, 38]] }, cover: { sh: [9, 0], head: [23, 3], arm: [[14, -20], [30, -9]] },
  armsUp: { sh: [-23, -8], head: [-23, -22], arm: [[-8, -20], [4, -42]] }, recline: { sh: [-37, -8], head: [-42, -23], arm: [[-22, -16], [-34, -32]], legs: [[12, 8], [38, 2]] },
};
export function drawPose(g, name) {
  const p = POSES[name], line = pts => { g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); };
  const w = g.lineWidth;
  g.lineWidth = w * 0.6; line([[name === 'recline' ? -46 : -36, -26], [-34, 22], [4, 22]]); line([[42, -32], [40, 30]]); g.lineWidth = w; // the seat, and the one in front
  line([[-24, 14], p.sh]); line([[-24, 14], ...(p.legs || [[15, 14], [15, 42], [24, 42]])]); line([p.sh, ...p.arm]);
  g.beginPath(); g.arc(p.head[0], p.head[1], 9, 0, Math.PI * 2); g.stroke();
}
function drawEdge(g, kind, name, side) { // half of a symbol, cut clean at the panel edge (x = 0)
  g.save(); g.beginPath(); g.rect(side < 0 ? -60 : 0, -60, 60, 120); g.clip();
  g.strokeStyle = g.fillStyle = PEN; g.lineWidth = 5; g.lineCap = 'butt'; g.lineJoin = 'round';
  if (kind === 'mark') drawMark(g, name, side); else drawPose(g, name);
  g.restore();
}

// Printed pictures, pale and small, one down the middle of each panel, so the card reads as an ordinary safety card
const ICONS = [
  g => { g.strokeRect(-14, -18, 28, 36); g.beginPath(); g.moveTo(-6, 0); g.lineTo(8, 0); g.moveTo(3, -5); g.lineTo(8, 0); g.lineTo(3, 5); g.stroke(); }, // exit
  g => { g.beginPath(); g.moveTo(0, -20); g.lineTo(0, -4); g.stroke(); g.beginPath(); g.arc(0, 4, 9, Math.PI, 0); g.lineTo(6, 14); g.lineTo(-6, 14); g.closePath(); g.stroke(); }, // mask
  g => { g.beginPath(); g.moveTo(-12, -16); g.lineTo(-4, -16); g.lineTo(-4, 0); g.lineTo(4, 0); g.lineTo(4, -16); g.lineTo(12, -16); g.lineTo(12, 16); g.lineTo(-12, 16); g.closePath(); g.stroke(); }, // vest
  g => { g.beginPath(); g.moveTo(-18, 0); g.lineTo(-6, 0); g.moveTo(6, 0); g.lineTo(18, 0); g.stroke(); g.strokeRect(-6, -8, 12, 16); }, // belt
  g => { g.beginPath(); g.moveTo(-16, -14); g.lineTo(-6, -14); g.lineTo(16, 14); g.lineTo(-16, 14); g.closePath(); g.stroke(); }, // slide
  g => { g.beginPath(); g.arc(0, 0, 15, 0, Math.PI * 2); g.moveTo(-10, -10); g.lineTo(10, 10); g.stroke(); g.fillRect(-9, -2, 15, 4); }, // no smoking
  g => { for (let i = 0; i < 4; i++) g.fillRect(-16 + i * 9, 10 - i * 7, 6, 4); }, // floor lights
  g => { g.beginPath(); g.moveTo(-16, 6); g.quadraticCurveTo(0, 20, 16, 6); g.moveTo(-13, 0); g.lineTo(13, 0); g.stroke(); }, // raft
];
// The whole card, unfolded, as one canvas (PANELS * CARD.w wide). The folding view shows a slice of it on each panel.
export function drawCard(scale = 2) {
  const c = document.createElement('canvas'), W = PANELS * CARD.w, H = CARD.h; c.width = W * scale; c.height = H * scale;
  const g = c.getContext('2d'); g.scale(scale, scale); g.textBaseline = 'middle';
  g.fillStyle = '#f3eee0'; g.fillRect(0, 0, W, H);
  g.fillStyle = NAVY; g.fillRect(0, 0, W, 74);
  g.fillStyle = '#c99a3b'; g.fillRect(0, 74, W, 4);
  g.fillStyle = '#fff'; g.font = `800 34px ${SANS}`; g.fillText('V-AIR', 22, 38); g.font = `600 24px ${SANS}`; g.fillText('Safety on board', 178, 39);
  g.textAlign = 'right'; g.font = `500 20px ${SANS}`; g.fillText('Economy cabin', W - 22, 39); g.textAlign = 'center';
  for (let i = 0; i < PANELS; i++) {
    const x = i * CARD.w;
    g.strokeStyle = g.fillStyle = '#b3b6b6'; g.lineWidth = 2;
    for (let r = 0; r < ROWS; r++) { g.save(); g.translate(x + CARD.w / 2, rowY(r)); g.scale(1.1, 1.1); ICONS[(i * 3 + r * 5) % 8](g); g.restore(); }
    // the printed advice along the foot, one piece to a panel
    g.fillStyle = '#e4ddc8'; g.fillRect(x, H - 74, CARD.w, 74); g.fillStyle = NAVY; g.font = `800 19px ${SANS}`; g.fillText(WORDS[i], x + CARD.w / 2, H - 37);
    for (const [side, set] of [[-1, EDGE.right[i]], [1, EDGE.left[i]]]) if (set) for (let r = 0; r < ROWS; r++) {
      g.save(); g.translate(side < 0 ? x + CARD.w : x, rowY(r)); drawEdge(g, set[0], set[1][r], side); g.restore();
    }
  }
  // the one thing written out in words, on the panel that stays in view
  g.save(); g.translate(3.5 * CARD.w, 112); g.rotate(-0.05); g.fillStyle = PEN; g.font = `italic 700 31px ${HAND}`; g.fillText('WAKE 5D', 0, 0); g.restore();
  for (let i = 1; i < PANELS; i++) { // worn creases
    const x = i * CARD.w, s = g.createLinearGradient(x - 7, 0, x + 7, 0); s.addColorStop(0, 'rgba(90,70,40,0)'); s.addColorStop(0.5, 'rgba(90,70,40,.2)'); s.addColorStop(1, 'rgba(90,70,40,0)');
    g.fillStyle = s; g.fillRect(x - 7, 0, 14, H);
  }
  return c;
}
// The outside of the card, folded shut in the seat pocket: one panel wide, with the seat number in pen near the top
export function drawCover() {
  const c = document.createElement('canvas'), W = 212, H = 600; c.width = W; c.height = H;
  const g = c.getContext('2d'); g.textBaseline = 'middle'; g.textAlign = 'center';
  g.fillStyle = '#f3eee0'; g.fillRect(0, 0, W, H); g.fillStyle = NAVY; g.fillRect(0, 0, W, 92); g.fillStyle = '#c99a3b'; g.fillRect(0, 92, W, 6);
  g.fillStyle = '#fff'; g.font = `800 50px ${SANS}`; g.fillText('V-AIR', W / 2, 48);
  g.save(); g.translate(W / 2, 170); g.rotate(-0.08); g.fillStyle = PEN; g.font = `italic 700 100px ${HAND}`; g.fillText('5D', 0, 0); g.restore();
  g.fillStyle = NAVY; g.font = `700 30px ${SANS}`; g.fillText('Safety', W / 2, 262); g.fillText('on board', W / 2, 298); g.font = `500 24px ${SANS}`; g.fillText('Economy', W / 2, 342);
  return c;
}
// The clean card from the Economy seat pockets: the brace drill, numbered
export function drawCleanCard() {
  const c = document.createElement('canvas'); c.width = 1400; c.height = 720;
  const g = c.getContext('2d'); g.textBaseline = 'middle';
  g.fillStyle = '#f6f2e6'; g.fillRect(0, 0, 1400, 720); g.fillStyle = NAVY; g.fillRect(0, 0, 1400, 96); g.fillStyle = '#c99a3b'; g.fillRect(0, 96, 1400, 5);
  g.fillStyle = '#fff'; g.font = `800 42px ${SANS}`; g.fillText('V-AIR', 40, 50); g.font = `600 32px ${SANS}`; g.fillText('Brace position', 220, 52);
  g.textAlign = 'right'; g.font = `500 26px ${SANS}`; g.fillText('Economy cabin', 1360, 52);
  g.textAlign = 'center';
  DRILL.forEach(([pose, text], i) => {
    const x = 40 + i * 335, cx = x + 157;
    g.fillStyle = '#fffdf6'; g.strokeStyle = '#c9c2ae'; g.lineWidth = 2; g.beginPath(); g.roundRect(x, 136, 315, 420, 12); g.fill(); g.stroke();
    g.fillStyle = NAVY; g.beginPath(); g.arc(x + 40, 176, 24, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fff'; g.font = `800 28px ${SANS}`; g.fillText(i + 1, x + 40, 177);
    g.save(); g.translate(cx, 310); g.scale(2.5, 2.5); g.strokeStyle = NAVY; g.lineWidth = 4; g.lineJoin = g.lineCap = 'round'; drawPose(g, pose); g.restore();
    g.fillStyle = '#23292f'; g.font = `600 22px ${SANS}`;
    const words = text.split(' '), lines = ['']; for (const w of words) { if (g.measureText(`${lines.at(-1)} ${w}`).width > 275) lines.push(w); else lines[lines.length - 1] = `${lines.at(-1)} ${w}`.trim(); }
    lines.forEach((l, k) => g.fillText(l, cx, 472 + k * 30));
  });
  g.fillStyle = '#4a5568'; g.font = `500 25px ${SANS}`;
  g.fillText('Oxygen: pull the mask down firmly to start the flow.   In the dark, follow the floor lights to an exit.', 700, 604);
  g.fillText('Learn these four steps in order. Do not remove this card from the aircraft.', 700, 652);
  return c;
}
