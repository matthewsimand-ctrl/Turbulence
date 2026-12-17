// Room 02: the locked overhead bin above 5D.
// Four picture dials, each framed in a colour. Four Business window shades on the D side have a pull tab
// in one of those colours; raise the shade and what is parked outside that window is the dial's answer.

export const PICTURES = ['fuel truck', 'baggage cart', 'traffic cone', 'stair truck', 'control tower', 'aircraft'];

// Dials left to right as you face the bin from the aisle.
export const DIALS = [
  { colour: 'red', hex: '#d23a32' },
  { colour: 'blue', hex: '#2f6fd6' },
  { colour: 'green', hex: '#2f9a55' },
  { colour: 'yellow', hex: '#e8b21c' },
];

// Key windows. `tab` is the colour of the pull tab on the shade (null = plain tab, a red herring); `side` is
// -1 for the port (A) side and +1 for the starboard (D) side. Each starboard key window has its vehicle parked
// straight out from it on the apron, so you have to raise the shade and look down to read it.
export const WINDOWS = [
  { seat: '5D', side: 1, tab: 'red', view: 'baggage cart' },
  { seat: '1D', side: 1, tab: 'blue', view: 'fuel truck' },
  { seat: '7D', side: 1, tab: 'green', view: 'stair truck' },
  { seat: '3D', side: 1, tab: 'yellow', view: 'traffic cone' },
  { seat: '3A', side: -1, tab: null, view: 'control tower' },
];

export const BIN_ANSWER = DIALS.map(d => WINDOWS.find(w => w.tab === d.colour).view);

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
  } else if (name === 'control tower') {
    g.fillRect(-8, -14, 16, 56);
    g.beginPath(); g.moveTo(-26, -20); g.lineTo(26, -20); g.lineTo(18, -40); g.lineTo(-18, -40); g.closePath(); g.fill();
    g.fillStyle = accent; g.fillRect(-16, -36, 32, 10);
    g.fillStyle = ink; g.fillRect(-20, 40, 40, 6);
  } else if (name === 'aircraft') {
    g.beginPath(); g.ellipse(0, 0, 48, 9, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(-6, -4); g.lineTo(-22, -40); g.lineTo(-10, -40); g.lineTo(14, -4); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(-6, 4); g.lineTo(-22, 40); g.lineTo(-10, 40); g.lineTo(14, 4); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(-40, -2); g.lineTo(-50, -24); g.lineTo(-42, -24); g.lineTo(-30, -2); g.closePath(); g.fill();
  }
  g.restore();
}
