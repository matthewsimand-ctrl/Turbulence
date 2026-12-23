// Readable documents: one renderer for every note, notice, memo, receipt and tag in the game, so they all share
// the same paper, airline typography and handwriting. Each returns a canvas; main.js wraps it in a texture for the
// close-up view and the journal shows the same canvas.
//
// Styles:
//   notice   printed airline notice on letterhead (title, body paragraphs, optional fields and a footer)
//   memo     internal form (tech log, handling instruction): a grid of labelled fields and free-text boxes
//   roll     thermal order roll with a coffee stain over the seat column (rows, amend)
//   receipt  narrow thermal till receipt (items, total, card line, signature)
//   note     handwritten note on a torn notebook page
//   tag      baggage tag strip (barcode, flight, route, date)
//   transcript  plain typed transcript of an audio clip
//   sticker  small coloured crew sticker
// Any style takes `hand`: handwritten annotations [{ text, x, y, size, rot, color }] in M. Vale's hand.

export const FONT = {
  airline: '"Segoe UI", "Helvetica Neue", Arial, sans-serif',
  mono: 'Consolas, "DejaVu Sans Mono", monospace',
  serif: 'Georgia, "Times New Roman", serif',
  hand: '"Segoe Print", "Ink Free", "Bradley Hand", "Comic Sans MS", cursive', // M. Vale's handwriting, everywhere
};
const INK = { navy: '#13294f', gold: '#c99a3b', text: '#23292f', grey: '#69727c', pen: '#1f3a8f', red: '#a3261f' };

// --- shared drawing primitives ---
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function seedOf(str) { let h = 2166136261; for (const c of String(str)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }

// Paper: base tone, fibre speckle, faint fold crease and a soft vignette from handling
function paper(g, w, h, tone = '#f4f0e6', { fold = true, seed = 1, grain = 1 } = {}) {
  const r = rng(seed);
  g.fillStyle = tone; g.fillRect(0, 0, w, h);
  for (let i = 0; i < w * h / 260 * grain; i++) {
    const v = r() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v},${0.018 + r() * 0.03})`;
    g.fillRect(r() * w, r() * h, 1 + r() * 2, 1);
  }
  for (let i = 0; i < 14; i++) { g.strokeStyle = `rgba(120,100,70,${0.025 + r() * 0.03})`; g.lineWidth = 0.6; const x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 40, y + (r() - 0.5) * 12); g.stroke(); }
  if (fold) {
    const y = h * (0.48 + r() * 0.06), gr = g.createLinearGradient(0, y - 10, 0, y + 10);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.48, 'rgba(90,70,40,.09)'); gr.addColorStop(0.52, 'rgba(255,255,255,.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, y - 10, w, 20);
  }
  const v = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(80,60,30,.14)'); g.fillStyle = v; g.fillRect(0, 0, w, h);
}
// Wrapped text. Returns the y below the last line.
function wrap(g, text, x, y, maxW, lh) {
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const t = line ? line + ' ' + word : word;
      if (g.measureText(t).width > maxW && line) { g.fillText(line, x, y); y += lh; line = word; } else line = t;
    }
    g.fillText(line, x, y); y += lh;
  }
  return y;
}
// Handwriting: each line slightly tilted and wandering, ink a little uneven
export function hand(g, text, x, y, { size = 40, color = INK.pen, rot = -0.015, lh = 1.35, maxW = 0, seed = 7 } = {}) {
  const r = rng(seed + seedOf(text));
  g.save(); g.font = `${size}px ${FONT.hand}`; g.fillStyle = color;
  let yy = y;
  const lines = [];
  for (const para of String(text).split('\n')) {
    if (!maxW) { lines.push(para); continue; }
    let line = '';
    for (const word of para.split(' ')) { const t = line ? line + ' ' + word : word; if (g.measureText(t).width > maxW && line) { lines.push(line); line = word; } else line = t; }
    lines.push(line);
  }
  for (const l of lines) {
    g.save(); g.translate(x + (r() - 0.5) * 6, yy); g.rotate(rot + (r() - 0.5) * 0.02);
    g.globalAlpha = 0.86 + r() * 0.14; g.fillText(l, 0, 0); g.restore();
    yy += size * lh;
  }
  g.restore();
  return yy;
}
// Hand-drawn ring around something
export function penCircle(g, cx, cy, rx, ry, color = INK.pen, seed = 3) {
  const r = rng(seed); g.save(); g.strokeStyle = color; g.lineWidth = 4; g.lineCap = 'round'; g.globalAlpha = 0.85;
  g.beginPath();
  for (let i = 0; i <= 44; i++) { const a = -0.4 + i / 40 * Math.PI * 2, k = 1 + (r() - 0.5) * 0.06; const px = cx + Math.cos(a) * rx * k, py = cy + Math.sin(a) * ry * k; i ? g.lineTo(px, py) : g.moveTo(px, py); }
  g.stroke(); g.restore();
}
// EV Air letterhead: navy band, the EV mark, and a gold rule
function letterhead(g, w, title, sub) {
  g.fillStyle = INK.navy; g.fillRect(0, 0, w, 120);
  g.fillStyle = '#ffffff'; g.font = `italic 800 54px ${FONT.airline}`; g.fillText('EV', 48, 80);
  g.fillStyle = INK.gold; g.fillRect(48, 90, 62, 7);
  g.fillStyle = '#ffffff'; g.font = `600 30px ${FONT.airline}`; g.fillText('EV AIR', 132, 62);
  g.fillStyle = '#b9c7dc'; g.font = `22px ${FONT.airline}`; g.fillText(sub || 'Operations', 132, 92);
  g.fillStyle = INK.text; g.font = `700 44px ${FONT.airline}`; g.fillText(title, 48, 196);
  g.fillStyle = INK.gold; g.fillRect(48, 214, w - 96, 3);
}
function stamp(g, text, x, y, color = INK.red, rot = -0.12) {
  g.save(); g.translate(x, y); g.rotate(rot); g.globalAlpha = 0.72; g.strokeStyle = color; g.fillStyle = color; g.lineWidth = 5;
  g.font = `800 34px ${FONT.airline}`; const tw = g.measureText(text).width;
  g.strokeRect(-14, -42, tw + 28, 56); g.fillText(text, 0, 0); g.restore();
}
function barcode(g, x, y, w, h, seed) {
  const r = rng(seed); g.fillStyle = '#111'; let px = x;
  while (px < x + w) { const bw = 2 + Math.floor(r() * 4); if (r() > 0.42) g.fillRect(px, y, bw, h); px += bw + 1 + Math.floor(r() * 2); }
}

// --- styles ---
const STYLES = {
  notice(g, w, h, d) {
    paper(g, w, h, '#f6f3ea', { seed: seedOf(d.title) });
    letterhead(g, w, d.title, d.sub);
    let y = 272;
    if (d.fields) {
      g.font = `600 24px ${FONT.mono}`;
      for (const [k, v] of d.fields) { g.fillStyle = INK.grey; g.fillText(k.toUpperCase(), 48, y); g.fillStyle = INK.text; g.font = `600 26px ${FONT.mono}`; g.fillText(v, 330, y); g.font = `600 24px ${FONT.mono}`; y += 40; }
      y += 16;
    }
    g.fillStyle = INK.text; g.font = `28px ${FONT.airline}`;
    for (const p of d.body || []) { y = wrap(g, p, 48, y, w - 96, 40) + 16; }
    if (d.footer) { g.fillStyle = INK.grey; g.font = `20px ${FONT.airline}`; wrap(g, d.footer, 48, h - 60, w - 96, 28); }
    if (d.stamp) stamp(g, d.stamp, w - 330, 300);
  },
  memo(g, w, h, d) {
    paper(g, w, h, d.paperColor || '#eef0ea', { seed: seedOf(d.title) });
    g.strokeStyle = '#5b6b74'; g.lineWidth = 3; g.strokeRect(30, 30, w - 60, h - 60);
    g.fillStyle = d.headerColor || INK.navy; g.fillRect(30, 30, w - 60, 80);
    g.fillStyle = '#ffffff'; g.font = `700 34px ${FONT.airline}`; g.fillText(d.title, 54, 82);
    g.textAlign = 'right'; g.font = `22px ${FONT.mono}`; g.fillText(d.ref || '', w - 54, 82); g.textAlign = 'left';
    let y = 150; const colW = (w - 60) / 2;
    (d.fields || []).forEach(([k, v], i) => {
      const x = 30 + (i % 2) * colW; if (i % 2 === 0 && i) y += 74;
      g.strokeStyle = '#9aa6ac'; g.lineWidth = 1.5; g.strokeRect(x, y - 30, colW, 74);
      g.fillStyle = INK.grey; g.font = `600 17px ${FONT.airline}`; g.fillText(k.toUpperCase(), x + 14, y - 8);
      g.fillStyle = INK.text; g.font = `600 26px ${FONT.mono}`; g.fillText(v, x + 14, y + 30);
    });
    y += d.fields ? 74 : -20;
    if (d.table) { // a ruled table: header row, then one row per entry
      const cols = d.table.widths, x0 = 30, rh = 54, top = y - 2; let x; // a cell may hold several lines
      g.fillStyle = "#dfe4e2"; g.fillRect(x0, y - 2, w - 60, rh);
      x = x0; d.table.head.forEach((t, i) => { g.fillStyle = INK.grey; g.font = `700 18px ${FONT.airline}`; g.fillText(t.toUpperCase(), x + 14, y + 33); x += cols[i] * (w - 60); });
      y += rh;
      for (const row of d.table.rows) {
        const cells = row.map(t => t.split('\n')), h1 = rh + (Math.max(...cells.map(c => c.length)) - 1) * 32;
        x = x0; cells.forEach((lines, i) => { g.fillStyle = INK.text; g.font = `${i === row.length - 1 ? 700 : 500} 25px ${FONT.mono}`; lines.forEach((t, j) => g.fillText(t, x + 14, y + 35 + j * 32)); x += cols[i] * (w - 60); });
        g.strokeStyle = "#b5bec2"; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, y + h1); g.lineTo(w - 30, y + h1); g.stroke(); y += h1;
      }
      g.strokeStyle = "#9aa6ac"; g.lineWidth = 1.5; g.strokeRect(x0, top, w - 60, y - top); y += 26;
    }
    for (const [k, v] of d.boxes || []) {
      g.strokeStyle = '#9aa6ac'; g.lineWidth = 1.5;
      g.fillStyle = INK.grey; g.font = `600 17px ${FONT.airline}`; g.fillText(k.toUpperCase(), 44, y + 22);
      g.fillStyle = INK.text; g.font = `25px ${FONT.mono}`; const y1 = wrap(g, v, 44, y + 60, w - 120, 34);
      g.strokeRect(30, y - 2, w - 60, y1 - y + 6); y = y1 + 8;
    }
    if (d.stamp) stamp(g, d.stamp, w - (d.stampX || 300), d.stampY || (h - 90), d.stampColor || '#2a5d3a', d.stampAngle ?? -0.08);
  },
  roll(g, w, h, d) {
    // A thermal order roll: one docket per order. A coffee cup has been stood on the seat column.
    paper(g, w, h, '#fbfaf6', { seed: seedOf(d.title), fold: false, grain: 0.6 });
    g.fillStyle = '#2b2b2b'; g.textAlign = 'center'; g.font = `700 38px ${FONT.mono}`; g.fillText(d.title, w / 2, 70);
    g.font = `24px ${FONT.mono}`; g.fillText(d.sub, w / 2, 106); g.textAlign = 'left';
    let y = 160; const seatX = 470;
    for (const [docket, time, seat, ...items] of d.rows) {
      g.fillStyle = '#8a8a86'; g.fillRect(36, y - 30, w - 72, 1.5);
      g.fillStyle = '#2b2b2b'; g.font = `700 28px ${FONT.mono}`; g.fillText(`#${docket}  ${time}`, 40, y + 8); g.fillText('SEAT', seatX - 90, y + 8);
      g.save(); g.filter = 'blur(9px)'; g.globalAlpha = 0.55; g.font = `700 34px ${FONT.mono}`; g.fillText(seat, seatX, y + 8); g.restore(); // run ink
      g.font = `26px ${FONT.mono}`; items.forEach((t, i) => g.fillText(t, 64, y + 44 + i * 32)); y += 158;
    }
    const a = d.amend;
    g.fillStyle = '#2b2b2b'; g.fillRect(36, y - 32, w - 72, 3); g.font = `700 28px ${FONT.mono}`; g.fillText(`${a.time}  AMENDED  #${a.docket}`, 40, y + 8);
    g.font = `26px ${FONT.mono}`; a.text.forEach((t, i) => g.fillText(t, 64, y + 46 + i * 32));
    g.font = `20px ${FONT.mono}`; g.fillStyle = '#6a6a66'; g.fillText(a.from, 64, y + 116);
    // the coffee: one spill that has run down over the seat numbers, dried darker at its edge
    const end = 120 + d.rows.length * 158, L = [], R = [];
    for (let i = 0; i <= 26; i++) { const t = i / 26, yy = 118 + t * (end - 150); L.push([seatX - 26 + Math.sin(i * 1.7) * 9 + Math.sin(i * 0.6) * 12, yy]); R.unshift([seatX + 84 + Math.sin(i * 1.3 + 2) * 10 + Math.sin(i * 0.5) * 9, yy]); }
    const pts = [...L, ...R];
    g.beginPath(); pts.forEach(([a, b], i) => { const [c, e] = pts[(i + 1) % pts.length], mx = (a + c) / 2, my = (b + e) / 2; i ? g.quadraticCurveTo(a, b, mx, my) : g.moveTo(mx, my); }); g.closePath();
    const wash = g.createLinearGradient(0, 118, 0, end); wash.addColorStop(0, 'rgba(120,72,30,.42)'); wash.addColorStop(0.5, 'rgba(120,72,30,.6)'); wash.addColorStop(1, 'rgba(104,60,24,.72)');
    g.fillStyle = wash; g.fill(); g.lineJoin = 'round';
    for (const [lw, al] of [[9, 0.12], [5, 0.2], [2, 0.4]]) { g.lineWidth = lw; g.strokeStyle = `rgba(78,42,14,${al})`; g.stroke(); }
    g.strokeStyle = 'rgba(96,54,20,.45)';
    for (const [cx, cy, r] of [[seatX - 6, 330, 118], [seatX + 20, 520, 104]]) for (let i = 0; i < 5; i++) { g.lineWidth = 2 + i; g.globalAlpha = 0.5; g.beginPath(); g.arc(cx + i, cy - i, r - i, 0.3 * i, Math.PI * 1.75 + 0.1 * i); g.stroke(); }
    g.globalAlpha = 1;
  },
  receipt(g, w, h, d) {
    paper(g, w, h, '#fbfaf6', { seed: seedOf(d.title), fold: true, grain: 0.6 });
    // torn top and bottom edges
    g.fillStyle = 'rgba(0,0,0,0)'; g.globalCompositeOperation = 'destination-out';
    const r = rng(9); g.beginPath(); g.moveTo(0, 0); for (let x = 0; x <= w; x += 12) g.lineTo(x, 6 + r() * 10); g.lineTo(w, 0); g.fill();
    g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 12) g.lineTo(x, h - 6 - r() * 10); g.lineTo(w, h); g.fill();
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#2b2b2b'; g.textAlign = 'center'; g.font = `700 34px ${FONT.mono}`; g.fillText(d.title, w / 2, 80);
    g.font = `22px ${FONT.mono}`; let y = 116; for (const l of d.head || []) { g.fillText(l, w / 2, y); y += 30; }
    g.textAlign = 'left'; y += 20; g.fillText('-'.repeat(32), 30, y); y += 40;
    g.font = `24px ${FONT.mono}`;
    for (const [item, price] of d.items || []) { g.fillText(item, 30, y); g.textAlign = 'right'; g.fillText(price, w - 30, y); g.textAlign = 'left'; y += 36; }
    g.fillText('-'.repeat(32), 30, y); y += 40;
    g.font = `700 28px ${FONT.mono}`; g.fillText('TOTAL', 30, y); g.textAlign = 'right'; g.fillText(d.total, w - 30, y); g.textAlign = 'left'; y += 48;
    g.font = `22px ${FONT.mono}`; for (const l of d.foot || []) { g.fillText(l, 30, y); y += 30; }
    // thermal fade at one corner
    const f = g.createLinearGradient(w, 0, w * 0.4, h * 0.4); f.addColorStop(0, 'rgba(251,250,246,.55)'); f.addColorStop(1, 'rgba(251,250,246,0)'); g.fillStyle = f; g.fillRect(0, 0, w, h);
  },
  note(g, w, h, d) {
    // torn notebook page: ruled lines, a margin, and a ragged left edge from the spiral
    paper(g, w, h, '#fbf7e8', { seed: seedOf(d.text || 'n'), fold: d.fold !== false });
    g.strokeStyle = 'rgba(80,120,190,.28)'; g.lineWidth = 2; for (let y = 120; y < h - 20; y += 58) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.strokeStyle = 'rgba(200,70,70,.35)'; g.beginPath(); g.moveTo(96, 0); g.lineTo(96, h); g.stroke();
    g.globalCompositeOperation = 'destination-out'; const r = rng(4);
    for (let y = 0; y < h; y += 34) { g.beginPath(); g.arc(-4 + r() * 6, y + 17, 12 + r() * 6, 0, Math.PI * 2); g.fill(); }
    g.globalCompositeOperation = 'source-over';
    hand(g, d.text, 120, 104, { size: d.size || 42, maxW: w - 170, lh: 58 / (d.size || 42), color: d.ink || INK.pen, rot: d.rot ?? -0.02 });
  },
  tag(g, w, h, d) {
    paper(g, w, h, '#f7f4ec', { seed: seedOf(d.flight || 'tag'), fold: false });
    g.fillStyle = INK.navy; g.fillRect(0, 0, 150, h); g.fillStyle = '#ffffff'; g.font = `italic 800 46px ${FONT.airline}`; g.fillText('EV', 30, 70);
    g.fillStyle = INK.gold; g.fillRect(30, 82, 56, 6);
    g.save(); g.translate(110, h - 30); g.rotate(-Math.PI / 2); g.fillStyle = '#b9c7dc'; g.font = `600 24px ${FONT.airline}`; g.fillText(d.label || 'BAGGAGE', 0, 0); g.restore();
    g.fillStyle = INK.text; g.font = `800 96px ${FONT.airline}`; g.fillText(d.dest || 'YHZ', 190, 112);
    g.font = `600 30px ${FONT.mono}`; let y = 170; for (const l of d.lines || []) { g.fillText(l, 194, y); y += 42; }
    barcode(g, 190, h - 150, w - 260, 100, seedOf(d.flight || 'x'));
    g.font = `22px ${FONT.mono}`; g.fillText(d.number || '0 EV 318 442', 194, h - 22);
    if (d.torn) { // the name panel torn away
      g.globalCompositeOperation = 'destination-out'; const r = rng(21); g.beginPath(); g.moveTo(w, 0); g.lineTo(w - 230, 0);
      for (let y = 0; y <= h; y += 20) g.lineTo(w - 230 + (r() - 0.5) * 40, y); g.lineTo(w, h); g.fill(); g.globalCompositeOperation = 'source-over';
    }
  },
  transcript(g, w, h, d) {
    paper(g, w, h, '#f1f3f4', { seed: seedOf(d.title), fold: false, grain: 0.4 });
    g.fillStyle = INK.text; g.font = `700 34px ${FONT.airline}`; g.fillText(d.title, 48, 72);
    g.fillStyle = INK.grey; g.font = `22px ${FONT.mono}`; g.fillText(d.sub || '', 48, 106);
    // a waveform strip
    const r = rng(seedOf(d.title)); g.fillStyle = '#9aa6ac';
    for (let x = 48; x < w - 48; x += 5) { const a = (0.2 + r() * 0.8) * (Math.sin(x * 0.02) * 0.4 + 0.6) * 28; g.fillRect(x, 150 - a, 3, a * 2); }
    g.fillStyle = INK.text; g.font = `27px ${FONT.mono}`; let y = 230;
    for (const l of d.lines || []) { y = wrap(g, l, 48, y, w - 96, 38) + 10; }
  },
  sticker(g, w, h, d) {
    g.fillStyle = d.color || '#f2c018'; g.beginPath(); g.roundRect(8, 8, w - 16, h - 16, 26); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 4; g.stroke();
    g.fillStyle = '#121212'; g.font = `800 52px ${FONT.airline}`; g.fillText(d.title, 40, 86);
    g.font = `30px ${FONT.airline}`; let y = 140; for (const l of d.lines || []) { y = wrap(g, l, 40, y, w - 80, 40); }
  },
};

// Render a document spec to a canvas. Size defaults to A-series proportions per style.
const SIZE = { notice: [1000, 1300], memo: [1100, 1250], receipt: [560, 1100], roll: [600, 1130], note: [900, 760], tag: [1100, 420], transcript: [1100, 760], sticker: [700, 380] };
export function renderDocument(d) {
  const [w, h] = d.size || SIZE[d.style] || [1000, 1000];
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.textBaseline = 'alphabetic';
  (STYLES[d.style] || STYLES.notice)(g, w, h, d);
  for (const a of d.hand || []) hand(g, a.text, a.x, a.y, { size: a.size || 40, rot: a.rot ?? -0.03, color: a.color || INK.pen, maxW: a.maxW || 0 });
  for (const c2 of d.circles || []) penCircle(g, ...c2);
  return c;
}
