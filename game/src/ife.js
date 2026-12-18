// Room 03: the seat-back screen at 5D (in-flight entertainment).
// Plug in the headphones from the bin. Most channels are static. CH 02, the live flight map, arrives scrambled:
// a small sliding-tile minigame restores it. A crew note flickers through the static on CH 07:
// "training reel = HDG + ALT (thousands of ft)". The map shows heading 078 and altitude 35,000 ft, so CH 113
// plays the crew training reel, which points the player to the forward galley.

export const FLIGHT = { altitude: 35000, heading: 78, speed: 488, temp: -54, local: '21:58', toGo: '1h 46m' };
export const TRAINING_CHANNEL = String(FLIGHT.heading + FLIGHT.altitude / 1000); // '113'

const W = 640, H = 360;
const LIGHT_BTN = { x: 298, y: 10, w: 222, h: 34 };

export function createIFE({ onTrainingStart, onLight } = {}) {
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const state = {
    on: false, channel: 1, typed: '', mapFixed: false, tiles: null, blank: 8, trainingSeen: false,
    t0: performance.now(), chT0: performance.now(), flash: '', lightOn: false,
  };

  // --- the flight map, drawn once to its own canvas so it can be cut into tiles ---
  const map = document.createElement('canvas'); map.width = W; map.height = H;
  drawMap(map.getContext('2d'));

  function scramble() {
    // 3 x 3 tiles, the last one blank; shuffled by legal moves so it is always solvable
    const tiles = [0, 1, 2, 3, 4, 5, 6, 7, 8]; let blank = 8, prev = -1;
    for (let i = 0; i < 26; i++) {
      const opts = neighbours(blank).filter(n => n !== prev);
      const n = opts[Math.floor(Math.random() * opts.length)];
      [tiles[blank], tiles[n]] = [tiles[n], tiles[blank]]; prev = blank; blank = n;
    }
    if (tiles.every((t, i) => t === i)) return scramble();
    state.tiles = tiles; state.blank = blank;
  }
  function neighbours(i) { const r = Math.floor(i / 3), c = i % 3, out = []; if (r > 0) out.push(i - 3); if (r < 2) out.push(i + 3); if (c > 0) out.push(i - 1); if (c < 2) out.push(i + 1); return out; }
  function slide(i) {
    if (state.mapFixed || !neighbours(state.blank).includes(i)) return false;
    [state.tiles[state.blank], state.tiles[i]] = [state.tiles[i], state.tiles[state.blank]]; state.blank = i;
    if (state.tiles.every((t, k) => t === k)) { state.mapFixed = true; state.flash = 'FEED RESTORED'; state.chT0 = performance.now(); }
    return true;
  }
  scramble();

  function tune(ch) {
    state.channel = ch; state.chT0 = performance.now(); state.typed = '';
    if (String(ch) === TRAINING_CHANNEL && !state.trainingSeen) { state.trainingSeen = true; onTrainingStart?.(); }
  }

  // --- drawing ---
  function frame(now) {
    const t = (now - state.chT0) / 1000;
    g.save();
    if (!state.on) { offScreen(); g.restore(); return; }
    const ch = state.channel;
    if (ch === 1) guide();
    else if (ch === 2) state.mapFixed ? liveMap(t) : puzzle();
    else if (ch === 3) { header('Movies', 'Not available on this flight. We\'re sorry.'); }
    else if (String(ch) === TRAINING_CHANNEL) training(t);
    else staticNoise(now, ch === 7);
    // channel badge
    g.fillStyle = 'rgba(5,12,24,.75)'; g.fillRect(W - 110, 10, 100, 30);
    g.fillStyle = '#7fe3d8'; g.font = '700 18px "DM Mono", monospace'; g.textAlign = 'right';
    g.fillText(`CH ${String(ch).padStart(2, '0')}`, W - 20, 31);
    if (state.typed) { g.fillStyle = 'rgba(5,12,24,.85)'; g.fillRect(W - 170, 46, 160, 40); g.fillStyle = '#f3b234'; g.font = '700 26px "DM Mono", monospace'; g.fillText(`→ ${state.typed.padEnd(3, '_')}`, W - 20, 76); }
    g.textAlign = 'left';
    g.restore();
  }
  function offScreen() {
    g.fillStyle = '#05080d'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#5b6b7c'; g.font = '600 22px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center';
    g.fillText('EV AIR · Plug in headphones to begin', W / 2, H / 2 - 6);
    g.font = '16px "Segoe UI", Arial, sans-serif'; g.fillText('Audio jack on the armrest', W / 2, H / 2 + 24); g.textAlign = 'left';
  }
  function header(title, sub) {
    const grad = g.createLinearGradient(0, 0, W, H); grad.addColorStop(0, '#0c1d3d'); grad.addColorStop(1, '#1b4a9a');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.fillStyle = '#f3b234'; g.font = '700 15px "DM Mono", monospace'; g.fillText('EV AIR · SKYSCREEN', 24, 32);
    g.fillStyle = '#ffffff'; g.font = '700 30px "Segoe UI", Arial, sans-serif'; g.fillText(title, 24, 70);
    if (sub) { g.fillStyle = '#b9c7dc'; g.font = '16px "Segoe UI", Arial, sans-serif'; g.fillText(sub, 24, 94); }
  }
  function guide() {
    header('Channel guide', 'Tap a channel, type its number, or use CH − / CH +');
    const rows = [['01', 'Channel guide', ''], ['02', 'Live flight map', state.mapFixed ? 'live' : 'feed scrambled · tap tiles to fix'], ['03', 'Movies', 'not available on this flight'],
      ['04 – 09', 'No signal', ''], ['', 'Crew channels are not listed.', '']];
    rows.forEach(([n, name, note], i) => {
      const y = 140 + i * 40;
      g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(24, y - 26, W - 48, 34);
      g.fillStyle = '#7fe3d8'; g.font = '700 18px "DM Mono", monospace'; g.fillText(n, 40, y - 3);
      g.fillStyle = '#ffffff'; g.font = '600 18px "Segoe UI", Arial, sans-serif'; g.fillText(name, 150, y - 3);
      g.fillStyle = note === 'live' ? '#7fe3a0' : '#9fb1c8'; g.font = '15px "Segoe UI", Arial, sans-serif'; g.fillText(note, 360, y - 3);
    });
  }
  function puzzle() {
    g.fillStyle = '#05080d'; g.fillRect(0, 0, W, H);
    const tw = W / 3, th = H / 3;
    state.tiles.forEach((tile, i) => {
      const x = (i % 3) * tw, y = Math.floor(i / 3) * th;
      if (i === state.blank) { g.fillStyle = '#0b1424'; g.fillRect(x + 2, y + 2, tw - 4, th - 4); return; }
      g.drawImage(map, (tile % 3) * tw, Math.floor(tile / 3) * th, tw, th, x + 2, y + 2, tw - 4, th - 4);
    });
    g.fillStyle = 'rgba(5,12,24,.8)'; g.fillRect(10, 10, 330, 30);
    g.fillStyle = '#f3b234'; g.font = '700 15px "DM Mono", monospace'; g.fillText('MAP FEED SCRAMBLED · SLIDE TO FIX', 20, 31);
  }
  function liveMap(t) {
    g.drawImage(map, 0, 0); drawPanel(g);
    // the aircraft creeps along the route
    const k = 0.55 + Math.min(0.02, t * 0.0004);
    const [x, y] = routePoint(k);
    g.save(); g.translate(x, y); g.rotate(-0.42); g.fillStyle = '#ffffff';
    g.beginPath(); g.moveTo(12, 0); g.lineTo(-8, -9); g.lineTo(-4, 0); g.lineTo(-8, 9); g.closePath(); g.fill(); g.restore();
    if (state.flash && t < 2.5) { g.fillStyle = 'rgba(15,90,44,.9)'; g.fillRect(W / 2 - 120, 16, 240, 34); g.fillStyle = '#c8ffd8'; g.font = '700 18px "DM Mono", monospace'; g.textAlign = 'center'; g.fillText(state.flash, W / 2, 40); g.textAlign = 'left'; }
  }
  function staticNoise(now, crewNote) {
    const img = g.createImageData(W / 4, H / 4);
    for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 200; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
    const tmp = staticNoise.c || (staticNoise.c = Object.assign(document.createElement('canvas'), { width: W / 4, height: H / 4 }));
    tmp.getContext('2d').putImageData(img, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(tmp, 0, 0, W, H); g.imageSmoothingEnabled = true;
    // CH 07: a crew notice keeps breaking through the static, readable for about six seconds in every nine
    const cyc = (now / 1000) % 9, vis = crewNote ? Math.max(0, Math.min(1, (cyc - 2.4) / 0.5, (9 - cyc) / 0.4)) : 0;
    if (vis > 0) {
      g.globalAlpha = vis * (0.88 + Math.random() * 0.12);
      g.fillStyle = 'rgba(12,29,61,.96)'; g.fillRect(36, 60, W - 72, 250);
      g.fillStyle = '#f3b234'; g.font = '700 16px "DM Mono", monospace'; g.fillText('EV AIR · CABIN CREW NOTICE', 60, 92);
      g.fillStyle = '#ffffff'; g.font = '600 21px "Segoe UI", Arial, sans-serif';
      g.fillText('Tonight\'s Module 4 training reel is on a crew channel.', 60, 128);
      g.fillText('To find it, take our heading and add our cruising', 60, 162);
      g.fillText('altitude in thousands of feet.', 60, 190);
      g.fillStyle = '#9fb1c8'; g.font = 'italic 18px "Segoe UI", Arial, sans-serif';
      g.fillText('Example: heading 120°, cruising at 30,000 ft → channel 150.', 60, 232);
      g.fillText('Both numbers are on the live flight map.', 60, 260);
      g.globalAlpha = 1;
      if (Math.random() < 0.12) { g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(0, Math.random() * H, W, 6 + Math.random() * 14); } // a rolling glitch line
    } else {
      g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(W / 2 - 80, H / 2 - 22, 160, 40);
      g.fillStyle = '#ffffff'; g.font = '700 20px "DM Mono", monospace'; g.textAlign = 'center'; g.fillText('NO SIGNAL', W / 2, H / 2 + 6); g.textAlign = 'left';
    }
  }
  function training(t) {
    // A short looping slideshow, about 24 seconds
    const slides = [
      ['MODULE 4', 'Passenger call lights', 'EV Air cabin crew training · confidential'],
      ['CALLS', 'Every reading light and call button', 'is wired to the FORWARD GALLEY panel.'],
      ['THE PANEL', 'Rows that light up together', 'are a signal, not a coincidence.'],
      ['SIGNAL', 'The right rows lit at once', 'release the galley crew door.'],
      ['REPORT', 'Report to the forward galley.', 'End of module 4.'],
    ];
    const i = Math.floor(t / 4.8) % slides.length, k = (t % 4.8) / 4.8;
    const [tag, a, b] = slides[i];
    g.fillStyle = '#0a0f17'; g.fillRect(0, 0, W, H);
    g.globalAlpha = Math.min(1, k * 6, (1 - k) * 6);
    g.fillStyle = '#132c5a'; g.fillRect(0, 0, W, 54);
    g.fillStyle = '#f3b234'; g.font = '700 16px "DM Mono", monospace'; g.fillText(`▶ CREW TRAINING · ${tag}`, 22, 34);
    drawSlideArt(g, i, k);
    g.fillStyle = '#ffffff'; g.font = '700 24px "Segoe UI", Arial, sans-serif'; g.fillText(a, 22, 300);
    g.fillStyle = '#c9d4e3'; g.font = '19px "Segoe UI", Arial, sans-serif'; g.fillText(b, 22, 330);
    g.globalAlpha = 1;
    g.fillStyle = '#f3b234'; g.fillRect(0, H - 4, W * ((t % 24) / 24), 4);
    // the reel's call-light demo: try it on your own reading light
    const on = state.lightOn;
    g.fillStyle = on ? 'rgba(255,207,77,.95)' : 'rgba(19,44,90,.95)'; g.fillRect(LIGHT_BTN.x, LIGHT_BTN.y, LIGHT_BTN.w, LIGHT_BTN.h);
    g.strokeStyle = '#ffcf4d'; g.lineWidth = 2; g.strokeRect(LIGHT_BTN.x + 1, LIGHT_BTN.y + 1, LIGHT_BTN.w - 2, LIGHT_BTN.h - 2);
    g.fillStyle = on ? '#13294f' : '#ffcf4d'; g.font = '700 14px "DM Mono", monospace';
    g.fillText(on ? 'LIGHT ON · ROW 05' : 'TURN ON YOUR LIGHT (L)', LIGHT_BTN.x + 12, LIGHT_BTN.y + 23);
  }

  // --- controls (from the HTML panel or keys) ---
  function press(k) {
    if (!state.on) return;
    if (/^[0-9]$/.test(k)) { if (state.typed.length < 3) state.typed += k; return; }
    if (k === 'CLR') { state.typed = ''; return; }
    if (k === 'GO') { if (state.typed) tune(parseInt(state.typed, 10) || 0); return; }
    if (k === 'UP') return tune(state.channel >= 9 ? 1 : state.channel + 1);
    if (k === 'DOWN') return tune(state.channel <= 1 ? 9 : state.channel - 1);
    if (k === 'BACK') { state.typed = state.typed.slice(0, -1); }
    if (k === 'LIGHT' && String(state.channel) === TRAINING_CHANNEL && !state.lightOn) { state.lightOn = true; onLight?.(); }
  }
  function clickAt(u, v) { // u, v in 0..1 over the picture
    if (state.on && state.channel === 2 && !state.mapFixed) { const i = Math.min(2, Math.floor(v * 3)) * 3 + Math.min(2, Math.floor(u * 3)); return slide(i); }
    const x = u * W, y = v * H;
    if (state.on && state.channel === 1) { const i = Math.floor((y - 114) / 40); if (i >= 0 && i < 4 && (y - 114) % 40 < 34) { tune([1, 2, 3, 4][i]); return true; } }
    if (state.on && String(state.channel) === TRAINING_CHANNEL && x > LIGHT_BTN.x && x < LIGHT_BTN.x + LIGHT_BTN.w && y > LIGHT_BTN.y && y < LIGHT_BTN.y + LIGHT_BTN.h) { press('LIGHT'); return true; }
    return false;
  }
  function arrow(dir) { // slide the tile next to the blank into it
    if (!(state.on && state.channel === 2 && !state.mapFixed)) return false;
    const b = state.blank, r = Math.floor(b / 3), c = b % 3;
    const from = { up: r < 2 ? b + 3 : -1, down: r > 0 ? b - 3 : -1, left: c < 2 ? b + 1 : -1, right: c > 0 ? b - 1 : -1 }[dir];
    return from >= 0 && slide(from);
  }
  return { canvas, state, frame, press, clickAt, arrow, tune, turnOn() { state.on = true; tune(1); } };
}

// --- art ---
function routePoint(k) { // quadratic curve from the origin (lower left) to Halifax (upper right)
  const p0 = [70, 290], p1 = [300, 90], p2 = [560, 120];
  const x = (1 - k) ** 2 * p0[0] + 2 * (1 - k) * k * p1[0] + k * k * p2[0], y = (1 - k) ** 2 * p0[1] + 2 * (1 - k) * k * p1[1] + k * k * p2[1];
  return [x, y];
}
function drawMap(g) {
  const W = 640, H = 360;
  g.fillStyle = '#123a6b'; g.fillRect(0, 0, W, H);
  // land masses
  g.fillStyle = '#3d6b4a';
  g.beginPath(); g.moveTo(0, 0); g.lineTo(380, 0); g.bezierCurveTo(360, 60, 420, 80, 470, 70); g.bezierCurveTo(520, 60, 540, 100, 600, 90); g.lineTo(640, 80); g.lineTo(640, 0); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(0, 120); g.bezierCurveTo(80, 140, 120, 220, 200, 230); g.bezierCurveTo(260, 238, 300, 300, 330, 360); g.lineTo(0, 360); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(520, 140); g.bezierCurveTo(560, 120, 600, 150, 590, 180); g.bezierCurveTo(570, 200, 530, 190, 520, 140); g.fill(); // Nova Scotia-ish
  // grid
  g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 1;
  for (let x = 0; x < W; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  for (let y = 0; y < H; y += 60) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  // route: flown part solid, rest dashed
  g.lineWidth = 4; g.strokeStyle = '#f3b234'; g.beginPath();
  for (let k = 0; k <= 0.55; k += 0.01) { const [x, y] = routePoint(k); k ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
  g.setLineDash([10, 8]); g.strokeStyle = 'rgba(243,178,52,.7)'; g.beginPath();
  for (let k = 0.55; k <= 1.0001; k += 0.01) { const [x, y] = routePoint(k); k === 0.55 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke(); g.setLineDash([]);
  for (const [k, name] of [[0, 'ORIGIN'], [1, 'HALIFAX YHZ']]) {
    const [x, y] = routePoint(k); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill();
    g.font = '700 14px "DM Mono", monospace'; g.fillText(name, x + (k ? -100 : 10), y + (k ? -12 : 20));
  }
}
// The live data panel, drawn over the map only once the feed is restored (so the scrambled tiles give nothing away)
function drawPanel(g) {
  g.fillStyle = 'rgba(5,12,24,.82)'; g.fillRect(16, 16, 250, 176);
  g.fillStyle = '#f3b234'; g.font = '700 13px "DM Mono", monospace'; g.fillText('EV-312 · LIVE', 30, 38);
  const F = { altitude: '35,000 ft', heading: '078°', speed: '488 kt', temp: '−54 °C', local: '21:58', toGo: '1h 46m' };
  [['ALTITUDE', F.altitude], ['HEADING', F.heading], ['GROUND SPEED', F.speed], ['OUTSIDE AIR', F.temp], ['LOCAL TIME', F.local], ['TO HALIFAX', F.toGo]]
    .forEach(([k, v], i) => { const y = 64 + i * 22; g.fillStyle = '#9fb1c8'; g.font = '13px "DM Mono", monospace'; g.fillText(k, 30, y); g.fillStyle = '#ffffff'; g.font = '700 15px "DM Mono", monospace'; g.fillText(v, 160, y); });
}
function drawSlideArt(g, i, k) {
  g.save(); g.translate(320, 160);
  const seat = (x, y, lit) => {
    g.fillStyle = '#2b4a7a'; g.fillRect(x - 22, y - 10, 44, 46); g.fillStyle = '#1f63d6'; g.fillRect(x - 22, y - 40, 44, 32);
    g.fillStyle = lit ? '#ffe9a8' : '#3a4250'; g.beginPath(); g.arc(x, y - 70, 9, 0, Math.PI * 2); g.fill();
    if (lit) { g.fillStyle = 'rgba(255,233,168,.18)'; g.beginPath(); g.moveTo(x - 6, y - 64); g.lineTo(x - 30, y + 30); g.lineTo(x + 30, y + 30); g.lineTo(x + 6, y - 64); g.fill(); }
  };
  if (i === 0) { g.fillStyle = '#f3b234'; g.font = '800 64px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.fillText('M4', 0, 10); g.font = '18px "DM Mono", monospace'; g.fillStyle = '#9fb1c8'; g.fillText('EV AIR · CABIN CREW', 0, 50); }
  if (i === 1) { for (let s = 0; s < 4; s++) seat(-150 + s * 100, 40, s === 1 && k > 0.3); }
  if (i === 2 || i === 3) {
    g.fillStyle = '#1b222d'; g.fillRect(-170, -90, 340, 170); g.fillStyle = '#9fb1c8'; g.font = '700 13px "DM Mono", monospace'; g.fillText('FWD GALLEY · CALL PANEL', -158, -68);
    for (let r = 0; r < 14; r++) {
      const x = -150 + (r % 7) * 46, y = -40 + Math.floor(r / 7) * 60, lit = i === 3 ? [2, 8].includes(r) : (r === 3 && k > 0.4);
      g.fillStyle = lit ? '#ffcf4d' : '#323b48'; g.fillRect(x, y, 34, 34); g.fillStyle = lit ? '#1b222d' : '#7c8796'; g.fillText(String(r + 1).padStart(2, '0'), x + 7, y + 22);
    }
  }
  if (i === 4) {
    g.strokeStyle = '#f3b234'; g.lineWidth = 6; g.beginPath(); g.moveTo(-120, 30); g.lineTo(100, 30); g.stroke();
    g.beginPath(); g.moveTo(80, 10); g.lineTo(110, 30); g.lineTo(80, 50); g.stroke();
    g.fillStyle = '#ffffff'; g.font = '700 20px "DM Mono", monospace'; g.textAlign = 'center'; g.fillText('FORWARD GALLEY', 0, -20);
  }
  g.restore();
}
