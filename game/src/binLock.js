// Room 02: the locked overhead bin above 5D.
// Four picture dials, numbered 1 to 4. Six Business window shades, three on each side, have a coloured pull bar;
// raise one and look straight out to see what is parked there. The crew's ramp card in the galley gives
// four of those colours in order: dial 1 is the first colour's vehicle, and so on. The other two colours are decoys.

export const PICTURES = ['fuel truck', 'baggage cart', 'traffic cone', 'stair truck', 'catering truck', 'belt loader'];

// Dials left to right as you face the bin from the aisle.
export const DIALS = [{ label: '1' }, { label: '2' }, { label: '3' }, { label: '4' }];

export const TAB_COLOURS = { red: '#d23a32', blue: '#2f6fd6', green: '#2f9a55', yellow: '#e8b21c', purple: '#8a4fd1', orange: '#ef7a1f' };

// Key windows: the window just ahead of each listed seat's row. `side` is -1 for the port (A) side, +1 for starboard (D).
// Everything is placed so it sits close to eye level when you look straight out: tall vehicles (raised catering box,
// stair truck platform) right beside the aircraft, low vehicles further out on the open port-side apron.
export const WINDOWS = [
  { seat: '1D', side: 1, tab: 'blue', view: 'catering truck' },
  { seat: '4D', side: 1, tab: 'red', view: 'stair truck' },
  { seat: '7D', side: 1, tab: 'purple', view: 'traffic cone' },
  { seat: '1A', side: -1, tab: 'green', view: 'fuel truck' },
  { seat: '4A', side: -1, tab: 'yellow', view: 'belt loader' },
  { seat: '7A', side: -1, tab: 'orange', view: 'baggage cart' },
];

// The ramp card: the order the crew services the aircraft, as colours.
export const RAMP_ORDER = ['yellow', 'blue', 'orange', 'green'];

export const BIN_ANSWER = RAMP_ORDER.map(c => WINDOWS.find(w => w.tab === c).view);

export function checkDials(values) { return values.every((v, i) => PICTURES[v] === BIN_ANSWER[i]); }

// Simple bold pictograms, drawn centred at (x, y) inside a box of size s.
export function drawPicture(g, name, x, y, s, ink = '#13294f', accent = '#f3b234') {
  g.save(); g.translate(x, y); g.scale(s / 100, s / 100);
  g.fillStyle = ink; g.strokeStyle = ink; g.lineWidth = 6; g.lineJoin = 'round'; g.lineCap = 'round';
  const wheel = (cx, cy, r = 9) => { g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); };
  if (name === 'fuel truck') {
    g.beginPath(); g.roundRect(-46, -18, 62, 30, 14); g.fill();
    g.beginPath(); g.roundRect(20, -22, 26, 34, 5); g.fill();
    g.fillStyle = accent; g.fillRect(26, -16, 14, 10);
    g.fillStyle = ink; wheel(-30, 20); wheel(-8, 20); wheel(32, 20);
  } else if (name === 'baggage cart') {
    g.fillRect(-46, 6, 92, 7); wheel(-32, 22, 8); wheel(32, 22, 8);
    g.beginPath(); g.moveTo(46, 10); g.lineTo(54, 2); g.stroke();
    g.beginPath(); g.roundRect(-40, -26, 24, 30, 4); g.fill();
    g.beginPath(); g.roundRect(-12, -36, 26, 40, 4); g.fill();
    g.beginPath(); g.roundRect(18, -20, 22, 24, 4); g.fill();
  } else if (name === 'traffic cone') {
    g.beginPath(); g.moveTo(-8, -42); g.lineTo(8, -42); g.lineTo(28, 30); g.lineTo(-28, 30); g.closePath(); g.fill();
    g.fillRect(-40, 30, 80, 9);
    g.fillStyle = accent; g.beginPath(); g.moveTo(-14, -12); g.lineTo(14, -12); g.lineTo(18, 4); g.lineTo(-18, 4); g.closePath(); g.fill();
  } else if (name === 'stair truck') {
    g.beginPath(); g.roundRect(-46, 0, 92, 14, 4); g.fill();
    g.beginPath(); g.roundRect(24, -18, 22, 20, 4); g.fill();
    g.lineWidth = 7; g.beginPath(); g.moveTo(-40, 0); g.lineTo(10, -44); g.lineTo(18, -44); g.stroke();
    g.lineWidth = 4; for (let i = 1; i < 6; i++) { const t = i / 6; g.beginPath(); g.moveTo(-40 + 50 * t, -44 * t); g.lineTo(-30 + 50 * t, -44 * t); g.stroke(); }
    wheel(-28, 20); wheel(30, 20);
  } else if (name === 'catering truck') {
    g.beginPath(); g.roundRect(-46, 8, 92, 10, 3); g.fill();
    g.beginPath(); g.roundRect(26, -10, 20, 20, 4); g.fill();
    g.beginPath(); g.roundRect(-44, -46, 62, 30, 4); g.fill();
    g.fillStyle = accent; g.fillRect(-38, -36, 50, 8); g.fillStyle = ink;
    g.lineWidth = 4; g.beginPath(); g.moveTo(-36, 8); g.lineTo(8, -16); g.moveTo(8, 8); g.lineTo(-36, -16); g.stroke();
    wheel(-30, 22); wheel(32, 22);
  } else if (name === 'belt loader') {
    // Side view: a low vehicle with a long conveyor belt angled up to the right
    g.beginPath(); g.roundRect(-46, 6, 76, 12, 4); g.fill();
    g.beginPath(); g.roundRect(-46, -10, 22, 18, 4); g.fill();
    g.save(); g.translate(-30, 2); g.rotate(-0.42); g.beginPath(); g.roundRect(0, -7, 94, 12, 5); g.fill();
    g.fillStyle = accent; for (let i = 0; i < 8; i++) g.fillRect(6 + i * 11, -5, 5, 8); g.restore();
    g.fillStyle = ink; g.lineWidth = 5; g.beginPath(); g.moveTo(10, 8); g.lineTo(28, -20); g.stroke();
    wheel(-32, 24); wheel(18, 24);
  } else if (name === 'aircraft') {
    // Side view of a small jet, nose to the right
    g.beginPath(); g.roundRect(-40, -8, 80, 18, 9); g.fill();
    g.beginPath(); g.moveTo(40, -8); g.quadraticCurveTo(56, -4, 52, 6); g.lineTo(40, 10); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(-40, -6); g.lineTo(-50, -38); g.lineTo(-38, -38); g.lineTo(-22, -6); g.closePath(); g.fill();
    g.beginPath(); g.ellipse(-26, -14, 12, 6, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(-6, 6); g.lineTo(14, 6); g.lineTo(4, 22); g.lineTo(-14, 22); g.closePath(); g.fill();
    g.fillStyle = accent; for (let i = 0; i < 5; i++) g.fillRect(-12 + i * 10, -4, 6, 5);
    g.fillStyle = ink; g.lineWidth = 4; g.beginPath(); g.moveTo(30, 10); g.lineTo(30, 26); g.moveTo(-14, 10); g.lineTo(-14, 26); g.stroke();
    wheel(30, 28, 5); wheel(-14, 28, 5);
  }
  g.restore();
}
