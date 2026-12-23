// Puzzle 6, "Brace Position": the rules and the artwork of the folding safety card. No three.js in here.
//
// The card has eight printed panels with a crease between each. Somebody has drawn a pen line across it, cut up so that
// its pieces sit on panels far apart, with half-symbols where it passes from one panel to the next. Tucking a crease behind
// hides the two panels either side of it and brings the next two edges together. Two tucks put the drawing right:
//   - the line starts at "5D", your seat, and runs without a break to the stairs drawn on the last panel
//   - on the way it goes through four marks. The same marks are inked inside some of the oxygen mask doors in Economy, and
//     the order in which the line reaches them is the order in which to pull the masks. The card says it all by itself.
//   - along the bottom, the printed advice closes up into a new sentence
// Any other fold leaves the line cut somewhere. checkCard() proves that only one fold holds up, and the pull order is read
// off the drawing itself by following the line, so the artwork and the answer cannot drift apart.

export const PANELS = 8, ROWS = 4;
export const WORDS = ['FOLLOW', 'CREW ORDERS.', 'IN SMOKE,', 'THE LIGHTS', 'SHOW EXITS,', 'SO LOOK', 'UP', 'FRONT.'];
export const SOLUTION = [1, 4]; // creases to tuck: crease k lies between panels k and k + 1

// A mark: the left and right halves are drawn separately, so any left half can meet any right half
export const MARKS = {
  ringBox: ['arc', 'box', 'dot'], diamond: ['chev', 'chev', 'bar'], boxRing: ['box', 'arc', ''], ringPoint: ['arc', 'chev', 'two'],
  boxRingDot: ['box', 'arc', 'dot'], pointBox: ['chev', 'box', ''], ring: ['arc', 'arc', 'bar'], boxPoint: ['box', 'chev', 'two'],
  pointRing: ['chev', 'arc', 'dot'],
};
// The mask doors that carry a mark: row and seat block (AB, CDE, FG). Three of them are not wanted.
export const DOORS = { ringBox: [16, 'CDE'], diamond: [13, 'FG'], boxRing: [10, 'AB'], ringPoint: [18, 'AB'], boxRingDot: [11, 'CDE'], ring: [15, 'FG'], pointRing: [14, 'AB'] };

// The pen line, panel by panel. Each piece runs between two ends, in the direction of travel: L or R and a row (0 at the top)
// is a point on the panel's left or right edge; 'seat' is the start, 'stairs' the finish, 'stub' a piece that just stops.
// Where a piece meets an edge there may be half a mark; the line then goes through the mark.
const INK = [
  { wires: [['seat', 'R3'], ['R2', 'R1']], right: { 3: 'diamond', 2: 'ringPoint', 1: 'ringBox' } },
  { wires: [['stub', 'R3'], ['R2', 'R1']], right: { 3: 'pointRing', 2: 'ring', 1: 'boxRingDot' } },
  { wires: [['stub', 'R0'], ['stub', 'R3']] },
  { wires: [['L3', 'L2'], ['L1', 'R0']], left: { 3: 'diamond', 2: 'ringPoint', 1: 'ringBox' }, right: { 0: 'boxRing' } },
  { wires: [['L3', 'L2'], ['L1', 'R0']], left: { 3: 'pointRing', 2: 'ring', 1: 'boxRingDot' } },
  { wires: [['L0', 'R2'], ['L3', 'stub']] },
  { wires: [['L0', 'R0']], left: { 0: 'boxRing' } },
  { wires: [['L0', 'stairs']] },
];
// What is on one edge, row by row: the name of a mark, 'line', or nothing
const edge = (i, side) => [...Array(ROWS).keys()].map(r => INK[i][side === 'L' ? 'left' : 'right']?.[r] || (INK[i].wires.flat().includes(side + r) ? 'line' : ''));

// --- folding -----------------------------------------------------------------------------------------------------
export const hiddenBy = tucks => new Set(tucks.flatMap(k => [k, k + 1]));
export const visible = tucks => { const h = hiddenBy(tucks); return [...Array(PANELS).keys()].filter(i => !h.has(i)); };
// A crease can be tucked if both its panels are showing and there is card left on either side
export const canTuck = (tucks, k) => { const h = hiddenBy(tucks); return k >= 1 && k <= PANELS - 3 && !h.has(k) && !h.has(k + 1); };
export const sentence = tucks => visible(tucks).map(i => WORDS[i]).join(' ');
// Follow the line from the seat. Gives the marks it goes through, in order, and whether it gets to the stairs unbroken.
export function trace(tucks) {
  const v = visible(tucks), marks = []; let at = 0, from = 'seat';
  for (;;) {
    const wire = INK[v[at]].wires.find(w => w.includes(from)), to = wire && wire[wire[0] === from ? 1 : 0];
    if (to === 'stairs') return { marks, whole: true };
    if (!to || !/^[LR]\d$/.test(to)) return { marks, whole: false };
    const side = to[0], row = +to[1], next = at + (side === 'R' ? 1 : -1), back = side === 'R' ? 'L' : 'R';
    if (!(next in v)) return { marks, whole: false };
    const here = edge(v[at], side)[row];
    if (here !== edge(v[next], back)[row]) return { marks, whole: false };
    if (here !== 'line') marks.push(here);
    at = next; from = back + row;
  }
}
// Every bit of ink along every join meets its other half
export const clean = tucks => visible(tucks).every((p, i, v) => !i || edge(v[i - 1], 'R').join() === edge(p, 'L').join());
export const solved = tucks => trace(tucks).whole && clean(tucks);
export const PULL_ORDER = trace(SOLUTION).marks;
export function allFolds() {
  const out = [];
  (function go(tucks, from) { out.push(tucks); for (let k = from; k <= PANELS - 3; k++) if (canTuck(tucks, k)) go([...tucks, k], k + 1); })([], 1);
  return out;
}
// Self-check: the folds that give a whole line. There must be exactly one, through four different marks that are all in the cabin
export const checkCard = () => allFolds().filter(t => { const m = trace(t).marks; return solved(t) && m.length === ROWS && new Set(m).size === ROWS && m.every(x => DOORS[x]); });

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
function drawHalf(g, name, side) { // half of a mark, cut clean at the panel edge (x = 0)
  g.save(); g.beginPath(); g.rect(side < 0 ? -60 : 0, -60, 60, 120); g.clip(); g.lineCap = 'butt'; drawMark(g, name, side); g.restore();
}
// One piece of the pen line on panel i, in the panel's own coordinates, with an arrow on it for the direction of travel
function drawWire(g, i, [a, b]) {
  const end = p => {
    if (!/^[LR]\d$/.test(p)) return null;
    const left = p[0] === 'L', mark = INK[i][left ? 'left' : 'right']?.[p[1]], off = mark ? { arc: 36, box: 32, chev: 37 }[MARKS[mark][left ? 1 : 0]] : 0; // the line stops at a mark's outline
    return { x: left ? off : CARD.w - off, y: rowY(+p[1]), left };
  };
  let A = end(a), B = end(b), pts;
  if (a === 'seat') A = { x: 34, y: B.y }; if (a === 'stub') A = { x: 84, y: B.y };
  if (b === 'stub') B = { x: 76, y: A.y }; if (b === 'stairs') B = { x: 46, y: A.y };
  if (A.y === B.y) pts = [A, B];
  else { const x = A.left === B.left ? (A.left ? 104 : 56) : 84; pts = [A, { x, y: A.y }, { x, y: B.y }, B]; }
  g.beginPath(); g.moveTo(A.x, A.y); for (let k = 1; k < pts.length - 1; k++) g.arcTo(pts[k].x, pts[k].y, pts[k + 1].x, pts[k + 1].y, 24); g.lineTo(B.x, B.y); g.stroke();
  const [p, q] = pts.length > 2 ? [pts[1], pts[2]] : [A, B], ang = Math.atan2(q.y - p.y, q.x - p.x);
  g.save(); g.translate((p.x + q.x) / 2, (p.y + q.y) / 2); g.rotate(ang); g.beginPath(); g.moveTo(-6, -11); g.lineTo(7, 0); g.lineTo(-6, 11); g.stroke(); g.restore();
  if (a === 'seat') { g.beginPath(); g.arc(A.x, A.y, 9, 0, Math.PI * 2); g.fill(); g.save(); g.translate(A.x + 6, A.y - 36); g.rotate(-0.06); g.font = `italic 700 34px ${HAND}`; g.fillText('5D', 0, 0); g.restore(); }
  if (a === 'stub' || b === 'stub') { const s = a === 'stub' ? A : B; g.beginPath(); g.moveTo(s.x, s.y - 13); g.lineTo(s.x, s.y + 13); g.stroke(); }
  if (b === 'stairs') { // four steps up and an arrow
    g.beginPath(); g.moveTo(B.x, B.y); for (let n = 0; n < 4; n++) { g.lineTo(B.x + n * 20, B.y - (n + 1) * 19); g.lineTo(B.x + (n + 1) * 20, B.y - (n + 1) * 19); } g.stroke();
    g.beginPath(); g.moveTo(B.x + 36, B.y); g.lineTo(B.x + 82, B.y - 44); g.moveTo(B.x + 62, B.y - 42); g.lineTo(B.x + 82, B.y - 44); g.lineTo(B.x + 81, B.y - 23); g.stroke();
  }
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
    const used = new Set(INK[i].wires.flatMap(w => { const rows = w.filter(p => /\d/.test(p)).map(p => +p[1]), a = Math.min(...rows); return [...Array(Math.max(...rows) - a + 1).keys()].map(n => n + a); })); // keep the print clear of the pen
    for (let r = 0; r < ROWS; r++) if (!used.has(r)) { g.save(); g.translate(x + CARD.w / 2, rowY(r)); g.scale(1.1, 1.1); ICONS[(i * 3 + r * 5) % 8](g); g.restore(); }
    // the printed advice along the foot, one piece to a panel
    g.fillStyle = '#e4ddc8'; g.fillRect(x, H - 74, CARD.w, 74); g.fillStyle = NAVY; g.font = `800 19px ${SANS}`; g.fillText(WORDS[i], x + CARD.w / 2, H - 37);
    g.save(); g.translate(x, 0); g.beginPath(); g.rect(0, 0, CARD.w, H); g.clip(); // nothing spills onto the next panel
    g.strokeStyle = g.fillStyle = PEN; g.lineWidth = 5; g.lineCap = 'butt'; g.lineJoin = 'round';
    for (const w of INK[i].wires) drawWire(g, i, w);
    for (let r = 0; r < ROWS; r++) for (const [set, at, side] of [[INK[i].right, CARD.w, -1], [INK[i].left, 0, 1]]) if (set?.[r]) { g.save(); g.translate(at, rowY(r)); drawHalf(g, set[r], side); g.restore(); }
    g.restore();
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
