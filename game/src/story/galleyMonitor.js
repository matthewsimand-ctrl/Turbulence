// The forward galley cabin call monitor: a top-down seat map (nose to the left) drawn from seatPuzzle.js's cabins.
// Seats show the galley puzzle's state: grey clear, amber active request, green for a moment once cleared.
// While Puzzle 4 is active, the 4 delivered calls flash sequentially (1 → 2 → 3 → 4) in bright cyan-white with a small
// step badge so players can read the clear order straight off the monitor. Pending meal calls (1C, 6B, 4B) stay steady coral-amber.
import { CABINS } from '../seatPuzzle.js';
import { CLEAR_SEQUENCE, PENDING } from './galleyPuzzle.js';

const W = 1024, H = 576;
export function createGalleyMonitor(puzzle) {
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  // seat cells: { seat, x, y, w, h }
  const cells = [], CW = 46, CH = 34, top = 120;
  const ecoY = { G: 0, F: 0.9, E: 2.3, D: 3.2, C: 4.1, B: 5.5, A: 6.4 }, busY = { D: 0.4, C: 2.75, B: 3.65, A: 6.0 };
  let x = 112;
  for (const cabin of CABINS) {
    for (const row of cabin.rows) {
      for (const L of cabin.letters) cells.push({ seat: `${row}${L}`, row, x, y: top + (cabin.name === 'Business' ? busY : ecoY)[L] * 44, w: cabin.name === 'Business' ? 44 : 40, h: CH });
      x += CW + (cabin.name === 'Business' ? 4 : 0);
    }
    x += 52; // mid lavatories
  }
  function seatAt(u, v) { const px = u * W, py = v * H; return cells.find(c => px >= c.x && px <= c.x + c.w && py >= c.y && py <= c.y + c.h)?.seat || null; }
  function draw(now, hover, locked) {
    if (locked) { // before puzzle 3: crew standby screen
      g.fillStyle = '#05080c'; g.fillRect(0, 0, W, H); g.fillStyle = '#2b3a50'; g.font = '700 28px "DM Mono", monospace'; g.textAlign = 'center';
      g.fillText('EV AIR · CABIN SYSTEMS', W / 2, H / 2 - 10); g.font = '600 18px "DM Mono", monospace'; g.fillText('STANDBY', W / 2, H / 2 + 26); g.textAlign = 'left'; return;
    }
    const st = puzzle.state;
    // Sequential chase pulse for Puzzle 4: 4 steps @ 800 ms each + 750 ms pause = 3950 ms cycle
    const STEP_MS = 800, CYCLE_MS = CLEAR_SEQUENCE.length * STEP_MS + 750;
    const phase = now % CYCLE_MS;
    const activeIdx = phase < CLEAR_SEQUENCE.length * STEP_MS ? Math.floor(phase / STEP_MS) : -1;
    const stepFrac = activeIdx >= 0 ? (phase % STEP_MS) / STEP_MS : 0;
    const flashSeat = !st.done && activeIdx >= 0 ? CLEAR_SEQUENCE[activeIdx] : null;
    const flashPulse = flashSeat ? Math.sin(stepFrac * Math.PI) : 0;

    g.fillStyle = '#0a0f16'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#132c5a'; g.fillRect(0, 0, W, 62);
    g.fillStyle = '#f3b234'; g.font = '700 22px "DM Mono", monospace'; g.fillText('FWD GALLEY · CABIN CALL MONITOR', 24, 40);
    { const open = Object.values(st.requests).filter(r => r === 'active').length; // crew rest waits for an empty board
      g.font = '700 18px "DM Mono", monospace'; g.textAlign = 'right'; g.fillStyle = open ? '#ffb020' : '#36d07a'; g.fillText(open ? 'CREW REST · ON HOLD' : 'CREW REST · RELEASED', W - 24, 40); g.textAlign = 'left'; }
    // fuselage outline, nose to the left
    g.strokeStyle = '#2b3a50'; g.lineWidth = 3; g.beginPath(); g.roundRect(70, top - 30, W - 110, 7.4 * 44 + 60, [140, 30, 30, 140]); g.stroke();
    g.fillStyle = '#5f6f84'; g.font = '600 16px "DM Mono", monospace';
    for (const [L, i] of Object.entries(ecoY)) g.fillText(L, W - 30, top + i * 44 + 23);
    const rowsSeen = new Set();
    for (const c of cells) {
      if (!rowsSeen.has(c.row)) { rowsSeen.add(c.row); g.fillStyle = '#5f6f84'; g.font = '600 15px "DM Mono", monospace'; g.textAlign = 'center'; g.fillText(String(c.row), c.x + c.w / 2, top - 8); g.textAlign = 'left'; }
      const look = puzzle.look(c.seat, now);
      const isPendingMeal = PENDING.includes(c.seat) && look === 'active';
      const seqNum = CLEAR_SEQUENCE.indexOf(c.seat); // 0..3 or -1
      const isFlashing = c.seat === flashSeat && look === 'active';

      if (isFlashing) {
        g.fillStyle = `rgba(110,235,255,${0.32 + 0.55 * flashPulse})`;
        g.beginPath(); g.roundRect(c.x - 6, c.y - 6, c.w + 12, c.h + 12, 10); g.fill();
        g.fillStyle = '#7ce8ff';
        g.beginPath(); g.roundRect(c.x, c.y, c.w, c.h, 6); g.fill();
        g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.stroke();
      } else if (isPendingMeal) {
        g.fillStyle = `rgba(255,112,67,${0.18 + 0.1 * Math.sin(now / 420)})`;
        g.beginPath(); g.roundRect(c.x - 3, c.y - 3, c.w + 6, c.h + 6, 8); g.fill();
        g.fillStyle = '#e87838';
        g.beginPath(); g.roundRect(c.x, c.y, c.w, c.h, 6); g.fill();
      } else if (look === 'active') {
        g.fillStyle = '#c48a18';
        g.beginPath(); g.roundRect(c.x, c.y, c.w, c.h, 6); g.fill();
      } else {
        g.fillStyle = look === 'confirm' ? '#36d07a' : '#3a4352';
        g.beginPath(); g.roundRect(c.x, c.y, c.w, c.h, 6); g.fill();
      }
      g.fillStyle = look === 'clear' ? '#8a96a8' : '#0b1017'; g.font = '700 13px "DM Mono", monospace'; g.textAlign = 'center';
      g.fillText(c.seat, c.x + c.w / 2, c.y + 22);
      // Tiny step badge (1-4) on uncleared delivered seats while flashing so the sequence is impossible to miss
      if (!st.done && seqNum >= 0 && look === 'active') {
        const bx = c.x + c.w - 3, by = c.y - 2;
        g.fillStyle = isFlashing ? '#ffffff' : '#1b2636';
        g.beginPath(); g.arc(bx, by, 10, 0, Math.PI * 2); g.fill();
        g.fillStyle = isFlashing ? '#0b1017' : '#f3b234';
        g.font = '700 12px "DM Mono", monospace';
        g.fillText(String(seqNum + 1), bx, by + 4);
      }
      g.textAlign = 'left';
      if (c.seat === hover) { g.strokeStyle = '#ffffff'; g.lineWidth = 4; g.beginPath(); g.roundRect(c.x - 3, c.y - 3, c.w + 6, c.h + 6, 8); g.stroke(); }
    }
    // legend and status line
    const ly = H - 70;
    for (const [i, [col, txt]] of [['#7ce8ff', 'FLASHING (1–4)'], ['#e87838', 'MEAL PENDING'], ['#36d07a', 'CLEARED']].entries()) {
      g.fillStyle = col; g.fillRect(24 + i * 245, ly, 22, 22); g.fillStyle = '#9fb1c8'; g.font = '600 15px "DM Mono", monospace'; g.fillText(txt, 54 + i * 245, ly + 17);
    }
    const active = Object.keys(st.requests).filter(s => st.requests[s] === 'active');
    g.fillStyle = '#9fb1c8'; g.textAlign = 'right'; g.fillText(`ACTIVE ${active.length}`, W - 24, ly + 17); g.textAlign = 'left';
    const msgAge = now - st.messageAt;
    g.font = '700 20px "DM Mono", monospace';
    if (st.message && (st.done || msgAge < 3500)) { g.fillStyle = st.done ? '#36d07a' : '#ff8a5c'; g.fillText(st.message.toUpperCase(), 24, H - 18); }
    else { g.fillStyle = '#5f6f84'; g.fillText(hover ? `${hover}` : st.done ? 'SERVE PENDING MEALS IN FWD GALLEY' : 'PRESS LIT BLUE CALL BUTTONS IN ORDER', 24, H - 18); }
  }
  return { canvas, draw, seatAt, W, H };
}
