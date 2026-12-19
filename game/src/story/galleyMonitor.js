// The forward galley cabin call monitor: a top-down seat map (nose to the left) drawn from seatPuzzle.js's cabins.
// Seats show the galley puzzle's state: grey clear, amber active request, green for a moment once cleared, and a
// (outline unused now that calls are cleared at the seats). Blank standby screen until puzzle 3 is solved.
import { CABINS } from '../seatPuzzle.js';

const W = 1024, H = 576;
export function createGalleyMonitor(puzzle) {
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  // seat cells: { seat, x, y, w, h }
  const cells = [], CW = 56, CH = 40, top = 120;
  const ecoY = { F: 0, E: 1, D: 2.7, C: 3.7, B: 5.4, A: 6.4 }, busY = { D: 0, C: 2.7, B: 3.7, A: 6.4 };
  let x = 120;
  for (const cabin of CABINS) {
    for (const row of cabin.rows) {
      for (const L of cabin.letters) cells.push({ seat: `${row}${L}`, row, x, y: top + (cabin.name === 'Business' ? busY : ecoY)[L] * 44, w: cabin.name === 'Business' ? 50 : 44, h: CH });
      x += CW + (cabin.name === 'Business' ? 6 : 0);
    }
    x += 70; // mid lavatories
  }
  function seatAt(u, v) { const px = u * W, py = v * H; return cells.find(c => px >= c.x && px <= c.x + c.w && py >= c.y && py <= c.y + c.h)?.seat || null; }
  function draw(now, hover, locked) {
    if (locked) { // before puzzle 3: crew standby screen
      g.fillStyle = '#05080c'; g.fillRect(0, 0, W, H); g.fillStyle = '#2b3a50'; g.font = '700 28px "DM Mono", monospace'; g.textAlign = 'center';
      g.fillText('EV AIR · CABIN SYSTEMS', W / 2, H / 2 - 10); g.font = '600 18px "DM Mono", monospace'; g.fillText('STANDBY', W / 2, H / 2 + 26); g.textAlign = 'left'; return;
    }
    g.fillStyle = '#0a0f16'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#132c5a'; g.fillRect(0, 0, W, 62);
    g.fillStyle = '#f3b234'; g.font = '700 22px "DM Mono", monospace'; g.fillText('FWD GALLEY · CABIN CALL MONITOR', 24, 40);
    { const open = Object.values(puzzle.state.requests).filter(r => r === 'active').length; // crew rest waits for an empty board
      g.font = '700 18px "DM Mono", monospace'; g.textAlign = 'right'; g.fillStyle = open ? '#ffb020' : '#36d07a'; g.fillText(open ? 'CREW REST · ON HOLD' : 'CREW REST · RELEASED', W - 24, 40); g.textAlign = 'left'; }
    // fuselage outline, nose to the left
    g.strokeStyle = '#2b3a50'; g.lineWidth = 3; g.beginPath(); g.roundRect(70, top - 30, W - 110, 7.4 * 44 + 60, [140, 30, 30, 140]); g.stroke();
    g.fillStyle = '#5f6f84'; g.font = '600 16px "DM Mono", monospace';
    for (const [L, i] of Object.entries({ F: 0, E: 1, D: 2.7, C: 3.7, B: 5.4, A: 6.4 })) g.fillText(L, W - 30, top + i * 44 + 27);
    const rowsSeen = new Set();
    for (const c of cells) {
      if (!rowsSeen.has(c.row)) { rowsSeen.add(c.row); g.fillStyle = '#5f6f84'; g.font = '600 16px "DM Mono", monospace'; g.textAlign = 'center'; g.fillText(String(c.row), c.x + c.w / 2, top - 8); g.textAlign = 'left'; }
      const look = puzzle.look(c.seat, now);
      g.fillStyle = look === 'active' ? '#ffb020' : look === 'confirm' ? '#36d07a' : '#3a4352';
      g.beginPath(); g.roundRect(c.x, c.y, c.w, c.h, 6); g.fill();
      if (look === 'active') { g.fillStyle = `rgba(255,176,32,${0.25 + 0.2 * Math.sin(now / 250)})`; g.beginPath(); g.roundRect(c.x - 4, c.y - 4, c.w + 8, c.h + 8, 9); g.fill(); g.fillStyle = '#ffb020'; g.beginPath(); g.roundRect(c.x, c.y, c.w, c.h, 6); g.fill(); }
      g.fillStyle = look === 'clear' ? '#8a96a8' : '#10161f'; g.font = '700 15px "DM Mono", monospace'; g.textAlign = 'center'; g.fillText(c.seat, c.x + c.w / 2, c.y + 26); g.textAlign = 'left';
      if (c.seat === hover) { g.strokeStyle = '#ffffff'; g.lineWidth = 4; g.beginPath(); g.roundRect(c.x - 3, c.y - 3, c.w + 6, c.h + 6, 8); g.stroke(); }
    }
    // legend and status line
    const ly = H - 70;
    for (const [i, [col, txt]] of [['#3a4352', 'CLEAR'], ['#ffb020', 'REQUEST ACTIVE'], ['#36d07a', 'CLEARED']].entries()) {
      g.fillStyle = col; g.fillRect(24 + i * 220, ly, 22, 22); g.fillStyle = '#9fb1c8'; g.font = '600 16px "DM Mono", monospace'; g.fillText(txt, 54 + i * 220, ly + 17);
    }
    const st = puzzle.state, active = Object.keys(st.requests).filter(s => st.requests[s] === 'active');
    g.fillStyle = '#9fb1c8'; g.textAlign = 'right'; g.fillText(`ACTIVE ${active.length}`, W - 24, ly + 17); g.textAlign = 'left';
    const msgAge = now - st.messageAt;
    g.font = '700 20px "DM Mono", monospace';
    if (st.message && (st.done || msgAge < 3500)) { g.fillStyle = st.done ? '#36d07a' : '#ff8a5c'; g.fillText(st.message.toUpperCase(), 24, H - 18); }
    else { g.fillStyle = '#5f6f84'; g.fillText(hover ? `${hover}` : 'CABIN CALLS · LIVE', 24, H - 18); }
  }
  return { canvas, draw, seatAt, W, H };
}
