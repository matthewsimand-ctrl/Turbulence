// Room 03: the seat-back screen at 5D (in-flight entertainment).
// Plug your headphones into the armrest jack: a safety demonstration plays first, and it carries the hints. Its
// screen slide says to follow the flight on CH 02, and shows a map reading 50° N / 30° W beside a crew handset on
// CH 80 (latitude + longitude = the crew channel). CH 02, the live flight map, arrives scrambled: a small sliding-tile
// minigame restores it, and the map shows 48° N, 42° W, so the crew training channel is CH 90, which plays the Module 4
// reel: the reading lights and call buttons are wired to the
// forward galley, and it ends "Report to the forward galley". Its button turns on your reading light (puzzle 4).
// Story (not needed for the puzzle): CH 08 plays a recording saved on your headphones; the map shows the aircraft a
// little north of its planned track; the reel cuts, for a moment, to a camera in the aft hold, and names "Vale".
import { RECORDING, RECORDING_LENGTH } from './story/content.js';

export const FLIGHT = {
  lat: { deg: 48, min: 12, dir: 'N' }, lon: { deg: 42, min: 37, dir: 'W' },
  altitude: 37000, heading: 262, speed: 491, temp: -56, local: '21:58', toGo: '1h 51m',
};
export const TRAINING_CHANNEL = String(FLIGHT.lat.deg + FLIGHT.lon.deg); // '90'
export const RECORDING_CHANNEL = 8;

const W = 640, H = 360;
const LIGHT_BTN = { x: 22, y: 298, w: 250, h: 32 };
const GUIDE = [[1, 'Channel guide', ''], [2, 'Live flight map', ''], [3, 'Movies', 'not available on this flight'], [8, 'Headphone memory', '1 saved recording'], [9, 'Safety demonstration', 'replay']];

export function createIFE({ onTrainingStart, onLight, onRecording } = {}) {
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const state = {
    on: false, channel: 1, typed: '', mapFixed: false, tiles: null, blank: 8, trainingSeen: false,
    t0: performance.now(), chT0: performance.now(), flash: '', lightOn: false, recLine: -1,
  };

  // --- the flight map, drawn once to its own canvas so it can be cut into tiles ---
  const map = document.createElement('canvas'); map.width = W; map.height = H;
  drawMap(map.getContext('2d'));

  function scramble() {
    // 3 x 3 tiles, the last one blank; shuffled by legal moves so it is always solvable
    const tiles = [0, 1, 2, 3, 4, 5, 6, 7, 8]; let blank = 8, prev = -1;
    for (let i = 0; i < 8; i++) { // a moderate shuffle: about eight moves to undo
      const opts = neighbours(blank).filter(n => n !== prev);
      const n = opts[Math.floor(Math.random() * opts.length)];
      [tiles[blank], tiles[n]] = [tiles[n], tiles[blank]]; prev = blank; blank = n;
    }
    if (tiles.every((t, i) => t === i)) return scramble();
    state.tiles = tiles; state.blank = blank;
  }
  function neighbours(i) { const r = Math.floor(i / 3), c = i % 3, out = []; if (r > 0) out.push(i - 3); if (r < 2) out.push(i + 3); if (c > 0) out.push(i - 1); if (c < 2) out.push(i + 1); return out; }
  function slide(i) {
    if (state.mapFixed || i === state.blank) return false;
    const br = Math.floor(state.blank / 3), bc = state.blank % 3, r = Math.floor(i / 3), c = i % 3;
    if (r !== br && c !== bc) return false;
    // a tile in the same row or column as the gap slides, pushing any tiles between it and the gap along with it
    while (state.blank !== i) {
      const n = r === br ? state.blank + Math.sign(c - (state.blank % 3)) : state.blank + 3 * Math.sign(r - Math.floor(state.blank / 3));
      [state.tiles[state.blank], state.tiles[n]] = [state.tiles[n], state.tiles[state.blank]]; state.blank = n;
    }
    if (state.tiles.every((t, k) => t === k)) { state.mapFixed = true; state.flash = 'FEED RESTORED'; state.chT0 = performance.now(); }
    return true;
  }
  scramble();

  function tune(ch) {
    state.channel = ch; state.chT0 = performance.now(); state.typed = ''; state.recLine = -1;
    if (String(ch) === TRAINING_CHANNEL && !state.trainingSeen) { state.trainingSeen = true; onTrainingStart?.(); }
    if (ch === 9) { state.demo = true; state.demoT0 = performance.now(); }
  }

  // --- drawing ---
  function frame(now) {
    const t = (now - state.chT0) / 1000;
    g.save();
    if (!state.on) { offScreen(); g.restore(); return; }
    if (state.demo) {
      const dt = (now - state.demoT0) / 1000;
      if (dt < DEMO_LENGTH) { demo(dt); g.restore(); return; }
      state.demo = false; tune(1);
    }
    const ch = state.channel;
    if (ch === 1) guide();
    else if (ch === 2) state.mapFixed ? liveMap(t) : puzzle();
    else if (ch === 3) { header('Movies', 'Not available on this flight. We\'re sorry.'); }
    else if (ch === RECORDING_CHANNEL) recording(t);
    else if (String(ch) === TRAINING_CHANNEL) training(t, now);
    else staticNoise();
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
    const rows = [...GUIDE.map(([n, name, note]) => [String(n).padStart(2, '0'), name, n === 2 ? (state.mapFixed ? 'live' : 'feed scrambled · tap tiles to fix') : note]),
      ['', 'Other channels: no signal. Crew channels are not listed.', '']];
    rows.forEach(([n, name, note], i) => {
      const y = 140 + i * 40;
      g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(24, y - 26, W - 48, 34);
      if (n === '02' && !state.mapFixed) { g.strokeStyle = `rgba(243,178,52,${0.5 + 0.5 * Math.sin(performance.now() / 300)})`; g.lineWidth = 2; g.strokeRect(25, y - 25, W - 50, 32); }
      g.fillStyle = '#7fe3d8'; g.font = '700 18px "DM Mono", monospace'; g.fillText(n, 40, y - 3);
      g.fillStyle = n ? '#ffffff' : '#9fb1c8'; g.font = `${n ? 600 : 400} ${n ? 18 : 15}px "Segoe UI", Arial, sans-serif`; g.fillText(name, n ? 150 : 40, y - 3);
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
      g.fillStyle = 'rgba(5,12,24,.7)'; g.fillRect(x + 8, y + th - 34, 26, 24); g.fillStyle = '#f3b234'; g.font = '700 16px "DM Mono", monospace'; g.fillText(String(tile + 1), x + 15, y + th - 16); // tile order, 1 to 8
    });
    g.fillStyle = 'rgba(5,12,24,.8)'; g.fillRect(10, 10, 440, 30);
    g.fillStyle = '#f3b234'; g.font = '700 15px "DM Mono", monospace'; g.fillText('MAP FEED SCRAMBLED · SLIDE TILES 1-8 INTO ORDER', 20, 31);
  }
  function liveMap(t) {
    g.drawImage(map, 0, 0); drawPanel(g);
    // the aircraft creeps along its actual track, a little north of the planned route
    const k = ACTUAL_K + Math.min(0.015, t * 0.0003), [x, y] = actualPoint(k), [x2, y2] = actualPoint(k + 0.01);
    g.save(); g.translate(x, y); g.rotate(Math.atan2(y2 - y, x2 - x)); g.fillStyle = '#ffffff';
    g.beginPath(); g.moveTo(12, 0); g.lineTo(-8, -9); g.lineTo(-4, 0); g.lineTo(-8, 9); g.closePath(); g.fill(); g.restore();
    if (state.flash && t < 2.5) { g.fillStyle = 'rgba(15,90,44,.9)'; g.fillRect(W / 2 - 120, 16, 240, 34); g.fillStyle = '#c8ffd8'; g.font = '700 18px "DM Mono", monospace'; g.textAlign = 'center'; g.fillText(state.flash, W / 2, 40); g.textAlign = 'left'; }
  }
  // The safety demonstration: plays once when the headphones are first plugged in, then the channel guide opens.
  // Two quiet hints sit inside it: the screen slide mentions the live map on CH 02, and its picture shows a crew
  // member's screen reading 50° N / 30° W beside a remote set to CH 80 (latitude + longitude = the crew channel).
  const DEMO = [ // [tag, line, sub-line, picture, seconds]
    ['Safety demonstration', 'Welcome aboard EV-312. Fasten your belt low and tight.', 'Keep it fastened whenever the sign is lit.', 1, 4],
    ['Exits and oxygen', 'Your nearest exit may be behind you.', 'If masks drop, fit your own first. Your life vest is under your seat.', 2, 4],
    ['Your screen', 'Follow our journey live on channel 02, the flight map.', 'Crew training channels follow our position: latitude + longitude.', 6, 7.5],
    ['Thank you', 'Please read the safety card in your seat pocket.', 'Thank you for flying EV Air.', 7, 3],
  ];
  const DEMO_LENGTH = DEMO.reduce((s, d) => s + d[4], 0);
  function demo(t) {
    let i = 0, t0 = 0; while (i < DEMO.length - 1 && t >= t0 + DEMO[i][4]) { t0 += DEMO[i][4]; i++; }
    const [tag, a, b, art, len] = DEMO[i], k = Math.min(1, (t - t0) / len);
    const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, '#0c1d3d'); grad.addColorStop(1, '#122a55');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.globalAlpha = Math.min(1, k * 7, (1 - k) * 7);
    g.fillStyle = '#f3b234'; g.font = '700 14px "DM Mono", monospace'; g.fillText(`EV AIR · ${tag.toUpperCase()}`, 22, 32);
    g.save(); g.translate(320, 150); demoArt(art, k); g.restore();
    g.fillStyle = '#ffffff'; g.font = '600 21px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.fillText(a, W / 2, 292);
    g.fillStyle = '#b9c7dc'; g.font = '17px "Segoe UI", Arial, sans-serif'; g.fillText(b, W / 2, 320); g.textAlign = 'left';
    g.globalAlpha = 1;
    g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(0, H - 4, W, 4); g.fillStyle = '#f3b234'; g.fillRect(0, H - 4, W * Math.min(1, t / DEMO_LENGTH), 4);
  }
  function demoArt(i, k) {
    const ink = '#e9eef6', soft = '#6f87ad', gold = '#f3b234';
    const person = (x, y, s = 1) => { g.fillStyle = ink; g.beginPath(); g.arc(x, y - 52 * s, 13 * s, 0, Math.PI * 2); g.fill(); g.beginPath(); g.roundRect(x - 17 * s, y - 36 * s, 34 * s, 46 * s, 10 * s); g.fill(); };
    const seat = (x, y) => { g.fillStyle = soft; g.beginPath(); g.roundRect(x - 26, y - 70, 52, 80, 10); g.fill(); g.fillRect(x - 30, y + 6, 60, 16); };
    if (i === 0) { g.fillStyle = gold; g.font = '800 64px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.fillText('EV', 0, 20); g.fillStyle = ink; g.font = '16px "DM Mono", monospace'; g.fillText('SAFETY ON BOARD', 0, 54); g.textAlign = 'left'; }
    if (i === 1) { seat(0, 50); person(0, 40); g.strokeStyle = gold; g.lineWidth = 7; g.beginPath(); g.moveTo(-30, 46); g.lineTo(30, 46); g.stroke(); g.fillStyle = '#c9d1dc'; g.fillRect(-12 + 4 * Math.sin(k * 12), 39, 24, 14); }
    if (i === 2) {
      g.strokeStyle = soft; g.lineWidth = 3; g.strokeRect(-200, -60, 400, 120);
      g.fillStyle = '#3cff8a'; g.fillRect(150, -50, 40, 22); g.fillStyle = '#0c1d3d'; g.font = '700 12px "DM Mono", monospace'; g.fillText('EXIT', 155, -34);
      for (let x = -190; x < 150; x += 26) { g.fillStyle = ((x + 190) / 26 + Math.floor(k * 14)) % 4 < 1 ? gold : '#5a4a20'; g.fillRect(x, 48, 14, 6); }
      g.strokeStyle = gold; g.lineWidth = 5; g.beginPath(); g.moveTo(-60, 0); g.lineTo(110, 0); g.moveTo(90, -16); g.lineTo(112, 0); g.lineTo(90, 16); g.stroke();
    }
    if (i === 3) { person(0, 60); const drop = Math.min(1, k * 2.5) * 60; g.strokeStyle = ink; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -90); g.lineTo(0, -90 + drop); g.stroke(); g.fillStyle = gold; g.beginPath(); g.ellipse(0, -84 + drop, 14, 10, 0, 0, Math.PI * 2); g.fill(); }
    if (i === 4) { seat(0, 40); g.fillStyle = gold; g.beginPath(); g.roundRect(-34, 66 - Math.min(1, k * 2) * 30, 68, 26, 8); g.fill(); g.fillStyle = '#0c1d3d'; g.font = '700 11px "DM Mono", monospace'; g.fillText('LIFE VEST', -28, 83 - Math.min(1, k * 2) * 30); }
    if (i === 5) { seat(60, 50); g.save(); g.translate(-10, 40); g.rotate(0.7); person(0, 0); g.restore(); }
    if (i === 6) {
      // a seat-back screen on the live map, and a crew member's handset tuned to a crew channel
      g.fillStyle = '#05080d'; g.beginPath(); g.roundRect(-190, -92, 230, 140, 8); g.fill();
      g.fillStyle = '#14427a'; g.fillRect(-182, -84, 214, 124); g.save(); g.beginPath(); g.rect(-182, -84, 214, 124); g.clip();
      g.fillStyle = '#3d6b4a'; g.beginPath(); g.ellipse(-170, -20, 40, 60, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(243,178,52,.9)'; g.setLineDash([6, 5]); g.lineWidth = 2; g.beginPath(); g.moveTo(20, 30); g.quadraticCurveTo(-60, -40, -150, -20); g.stroke(); g.setLineDash([]);
      g.restore(); g.fillStyle = 'rgba(5,12,24,.85)'; g.fillRect(-182, 4, 96, 36);
      g.fillStyle = ink; g.font = '700 12px "DM Mono", monospace'; g.fillText('50° N', -174, 19); g.fillText('30° W', -174, 34);
      g.fillStyle = '#7fe3d8'; g.fillText('CH 02', -24, -68);
      // the handset
      g.fillStyle = '#1d2533'; g.beginPath(); g.roundRect(90, -70, 74, 150, 14); g.fill();
      g.fillStyle = '#0b1a2e'; g.fillRect(100, -58, 54, 28); g.fillStyle = '#7fe3d8'; g.font = '700 14px "DM Mono", monospace'; g.fillText('CH 80', 104, -38);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { g.fillStyle = '#3a4558'; g.beginPath(); g.arc(106 + c * 21, -10 + r * 22, 7, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = soft; g.font = '11px "DM Mono", monospace'; g.fillText('CREW', 110, 70);
    }
    if (i === 7) { g.fillStyle = '#e9edf2'; g.beginPath(); g.roundRect(-60, -80, 120, 150, 6); g.fill(); g.fillStyle = '#1f63d6'; g.fillRect(-60, -80, 120, 26); g.fillStyle = '#ffffff'; g.font = '700 12px "DM Mono", monospace'; g.fillText('SAFETY', -24, -62); for (let r = 0; r < 4; r++) { g.fillStyle = '#9aa7b8'; g.fillRect(-44, -40 + r * 26, 88, 14); } }
  }
  function staticNoise() {
    const img = g.createImageData(W / 4, H / 4);
    for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 200; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
    const tmp = staticNoise.c || (staticNoise.c = Object.assign(document.createElement('canvas'), { width: W / 4, height: H / 4 }));
    tmp.getContext('2d').putImageData(img, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(tmp, 0, 0, W, H); g.imageSmoothingEnabled = true;
    g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(W / 2 - 80, H / 2 - 22, 160, 40);
      g.fillStyle = '#ffffff'; g.font = '700 20px "DM Mono", monospace'; g.textAlign = 'center'; g.fillText('NO SIGNAL', W / 2, H / 2 + 6); g.textAlign = 'left';
  }
  // CH 08: the recording saved on your headphones, with subtitles. Nobody on board seems to know about it.
  function recording(t) {
    g.fillStyle = '#070b12'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#f3b234'; g.font = '700 15px "DM Mono", monospace'; g.fillText('HEADPHONE MEMORY · SAVED RECORDING 01', 24, 34);
    g.fillStyle = '#7c8796'; g.font = '14px "DM Mono", monospace'; g.fillText('17 DEC · 23:14 · 0:41 · SOURCE: THIS HEADSET', 24, 56);
    const tt = t % (RECORDING_LENGTH + 3);
    // waveform: louder while someone is speaking
    let line = -1; for (let i = 0; i < RECORDING.length; i++) if (tt >= RECORDING[i][0]) line = i;
    const speaking = line > 0 && line < RECORDING.length - 1 && tt - RECORDING[line][0] < 3.6;
    g.fillStyle = '#3b6fb0';
    for (let x = 24; x < W - 24; x += 4) {
      const a = (speaking ? 0.35 + 0.65 * Math.abs(Math.sin(x * 0.11 + tt * 9) * Math.sin(x * 0.031 + tt * 3)) : 0.06 + Math.random() * 0.06) * 46;
      g.fillRect(x, 150 - a, 2, a * 2);
    }
    g.fillStyle = '#1c2533'; g.fillRect(24, 214, W - 48, 4); g.fillStyle = '#f3b234'; g.fillRect(24, 214, (W - 48) * Math.min(1, tt / RECORDING_LENGTH), 4);
    if (line >= 0 && tt < RECORDING_LENGTH) {
      g.fillStyle = '#ffffff'; g.font = '600 20px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center';
      wrapText(RECORDING[line][1], W / 2, 270, W - 80, 28); g.textAlign = 'left';
    }
    if (line !== state.recLine) { state.recLine = line; if (line >= 0 && tt < RECORDING_LENGTH) onRecording?.(line); }
  }
  function wrapText(text, x, y, maxW, lh) {
    let lineTxt = '';
    for (const w of text.split(' ')) { const tryTxt = lineTxt ? lineTxt + ' ' + w : w; if (g.measureText(tryTxt).width > maxW && lineTxt) { g.fillText(lineTxt, x, y); y += lh; lineTxt = w; } else lineTxt = tryTxt; }
    g.fillText(lineTxt, x, y);
  }
  function training(t, now) {
    // A short looping slideshow, about 35 seconds, with a cut to a hold camera between slides 4 and 5.
    // It only explains how call buttons, the galley monitor and the service report work. The reading-light button
    // under it is its own feature (puzzle 5).
    const slides = [ // [tag, line, sub-line, picture]
      ['MODULE 4', 'Passenger call buttons', 'EV Air cabin crew training · confidential', 0],
      ['CALLS', 'A passenger presses the blue call button above their seat.', 'The button stays lit overhead until the call is cleared.', 1],
      ['GALLEY', 'The seat lights amber on the forward galley monitor.', 'The monitor and the service report are kept in the galley.', 5],
      ['SERVICE', 'Log each request on the service report as you respond.', 'Once delivered, press the seat\'s blue button to clear it.', 6],
      ['CLEARING', 'Clear delivered calls in the order you responded.', 'A delivered call nobody clears stays lit. Pending calls stay on.', 2],
      ['REPORT', 'Report to the forward galley.', 'End of module 4.', 4],
    ];
    const L = 5.8, cut = 0.9, loop = slides.length * L + cut;
    let tt = t % loop;
    const inCut = tt >= 4 * L && tt < 4 * L + cut;
    if (tt >= 4 * L + cut) tt -= cut;
    if (inCut) { holdCamera(now, tt - 4 * L); drawButtons(); return; }
    const i = Math.floor(tt / L) % slides.length, k = (tt % L) / L;
    const [tag, a, b, art] = slides[i];
    g.fillStyle = '#0a0f17'; g.fillRect(0, 0, W, H);
    g.globalAlpha = Math.min(1, k * 6, (1 - k) * 6);
    g.fillStyle = '#132c5a'; g.fillRect(0, 0, W, 54);
    g.fillStyle = '#f3b234'; g.font = '700 16px "DM Mono", monospace'; g.fillText(`▶ CREW TRAINING · ${tag}`, 22, 34);
    drawSlideArt(g, art, k);
    g.fillStyle = '#ffffff'; g.font = '700 20px "Segoe UI", Arial, sans-serif'; g.fillText(a, 22, 256);
    g.fillStyle = '#c9d4e3'; g.font = '17px "Segoe UI", Arial, sans-serif'; g.fillText(b, 22, 282);
    g.globalAlpha = 1;
    g.fillStyle = '#f3b234'; g.fillRect(0, H - 4, W * (tt / (slides.length * L)), 4);
    drawButtons();
  }
  // Under a second of grainy hold camera: cases strapped down in a dark hold, and someone standing beside them
  function holdCamera(now, k) {
    g.fillStyle = '#0b0d0c'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#1a1e1c'; g.beginPath(); g.moveTo(0, H); g.lineTo(150, 120); g.lineTo(490, 120); g.lineTo(W, H); g.fill(); // floor
    g.fillStyle = '#232826'; for (const [x, y, w, h] of [[220, 196, 90, 56], [318, 200, 84, 52], [262, 160, 80, 44]]) g.fillRect(x, y, w, h); // cases
    g.fillStyle = '#9a9f9c'; g.fillRect(352, 214, 40, 26); // the aluminium one
    g.fillStyle = '#050605'; g.beginPath(); g.ellipse(452, 132, 13, 15, 0, 0, Math.PI * 2); g.fill(); g.fillRect(436, 146, 32, 96); // a figure
    const img = g.getImageData(0, 0, W, H), d = img.data; // grain
    for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 60; d[i] += n; d[i + 1] += n * 1.05; d[i + 2] += n; }
    g.putImageData(img, 0, 0);
    g.fillStyle = 'rgba(180,230,190,.08)'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#d9f2dc'; g.font = '700 16px "DM Mono", monospace'; g.fillText('HOLD 4 · CAM 02', 20, 32); g.fillText(`18 DEC  20:3${Math.floor(now / 1000) % 10}`, W - 210, H - 20);
    if (Math.random() < 0.5) { g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, Math.random() * H, W, 10); }
  }
  function drawButtons() {
    // your reading light: its own feature, separate from the call buttons the reel is about
    const b = LIGHT_BTN, on = state.lightOn;
    g.fillStyle = on ? '#ffcf4d' : 'rgba(19,44,90,.95)'; g.fillRect(b.x, b.y, b.w, b.h);
    g.strokeStyle = '#ffcf4d'; g.lineWidth = 2; g.strokeRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2);
    g.fillStyle = on ? '#13294f' : '#ffcf4d'; g.font = '700 14px "DM Mono", monospace'; g.fillText(on ? 'READING LIGHT ON' : 'READING LIGHT (L)', b.x + 12, b.y + 21);
  }

  // --- controls (from the HTML panel or keys) ---
  function press(k) {
    if (state.demo) return;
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
    if (state.demo) return false;
    if (state.on && state.channel === 2 && !state.mapFixed) { const i = Math.min(2, Math.floor(v * 3)) * 3 + Math.min(2, Math.floor(u * 3)); return slide(i); }
    const x = u * W, y = v * H;
    if (state.on && state.channel === 1) { const i = Math.floor((y - 114) / 40); if (i >= 0 && i < GUIDE.length && (y - 114) % 40 < 34) { tune(GUIDE[i][0]); return true; } }
    if (state.on && String(state.channel) === TRAINING_CHANNEL && x > LIGHT_BTN.x && x < LIGHT_BTN.x + LIGHT_BTN.w && y > LIGHT_BTN.y && y < LIGHT_BTN.y + LIGHT_BTN.h) { press('LIGHT'); return true; }
    return false;
  }
  function arrow(dir) { // slide the tile next to the blank into it
    if (state.demo) return false;
    if (!(state.on && state.channel === 2 && !state.mapFixed)) return false;
    const b = state.blank, r = Math.floor(b / 3), c = b % 3;
    const from = { up: r < 2 ? b + 3 : -1, down: r > 0 ? b - 3 : -1, left: c < 2 ? b + 1 : -1, right: c > 0 ? b - 1 : -1 }[dir];
    return from >= 0 && slide(from);
  }
  return { canvas, state, frame, press, clickAt, arrow, tune, turnOn() { state.on = true; tune(1); state.demo = true; state.demoT0 = performance.now(); }, get demoPlaying() { return state.demo; } };
}

// --- art ---
// Westbound across the North Atlantic: Lisbon on the right, Halifax on the left. The planned route is a gentle
// great-circle arc; the actual track bends north of it after mid-ocean (the discrepancy is only visual).
const ACTUAL_K = 0.58;
function routePoint(k) { // planned: Lisbon (lower right) to Halifax (left)
  const p0 = [575, 262], p1 = [330, 150], p2 = [82, 170];
  return [(1 - k) ** 2 * p0[0] + 2 * (1 - k) * k * p1[0] + k * k * p2[0], (1 - k) ** 2 * p0[1] + 2 * (1 - k) * k * p1[1] + k * k * p2[1]];
}
function actualPoint(k) { // drifts north (up) of the planned route after k = 0.3
  const [x, y] = routePoint(k), d = Math.max(0, k - 0.3);
  return [x, y - 120 * d * d - 28 * d];
}
function drawMap(g) {
  const W = 640, H = 360;
  const sea = g.createLinearGradient(0, 0, 0, H); sea.addColorStop(0, '#0f3360'); sea.addColorStop(1, '#14427a');
  g.fillStyle = sea; g.fillRect(0, 0, W, H);
  // land: Newfoundland and Nova Scotia (left), Iberia (right), Greenland's tip (top left)
  g.fillStyle = '#3d6b4a';
  g.beginPath(); g.moveTo(0, 60); g.bezierCurveTo(60, 70, 90, 110, 70, 150); g.bezierCurveTo(100, 168, 96, 196, 60, 206); g.bezierCurveTo(40, 230, 20, 240, 0, 250); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(118, 118); g.bezierCurveTo(150, 106, 168, 130, 156, 150); g.bezierCurveTo(140, 166, 116, 150, 118, 118); g.fill(); // Newfoundland
  g.beginPath(); g.moveTo(560, 140); g.bezierCurveTo(600, 150, 610, 190, 590, 220); g.bezierCurveTo(600, 260, 590, 300, 640, 320); g.lineTo(640, 140); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(130, 0); g.bezierCurveTo(150, 30, 200, 40, 230, 0); g.fill();
  // graticule
  g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 1;
  for (let x = 0; x < W; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  for (let y = 0; y < H; y += 60) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  // planned route (dashed gold), and the track actually flown so far (solid white, bending north)
  g.lineWidth = 3; g.setLineDash([10, 8]); g.strokeStyle = 'rgba(243,178,52,.85)'; g.beginPath();
  for (let k = 0; k <= 1.0001; k += 0.01) { const [x, y] = routePoint(k); k ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); g.setLineDash([]);
  g.lineWidth = 3; g.strokeStyle = '#ffffff'; g.beginPath();
  for (let k = 0; k <= ACTUAL_K + 0.0001; k += 0.01) { const [x, y] = actualPoint(k); k ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
  for (const [k, name] of [[0, 'LISBON LIS'], [1, 'HALIFAX YHZ']]) {
    const [x, y] = routePoint(k); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill();
    g.font = '700 14px "DM Mono", monospace'; g.fillText(name, x + (k ? 10 : -100), y + (k ? 24 : 24));
  }
}
// The live data panel, drawn over the map only once the feed is restored (so the scrambled tiles give nothing away)
function drawPanel(g) {
  g.fillStyle = 'rgba(5,12,24,.82)'; g.fillRect(16, 196, 262, 154);
  g.fillStyle = '#f3b234'; g.font = '700 13px "DM Mono", monospace'; g.fillText('EV-312 · LIVE', 30, 216);
  const { lat, lon } = FLIGHT;
  [['LATITUDE', `${lat.deg}° ${lat.min}′ ${lat.dir}`], ['LONGITUDE', `${lon.deg}° ${lon.min}′ ${lon.dir}`], ['ALTITUDE', '37,000 ft'], ['GROUND SPEED', '491 kt'], ['OUTSIDE AIR', '−56 °C'], ['TO HALIFAX', FLIGHT.toGo]]
    .forEach(([k, v], i) => { const y = 238 + i * 19; g.fillStyle = '#9fb1c8'; g.font = '13px "DM Mono", monospace'; g.fillText(k, 30, y); g.fillStyle = '#ffffff'; g.font = '700 15px "DM Mono", monospace'; g.fillText(v, 158, y); });
}
function drawSlideArt(g, i, k) {
  g.save(); g.translate(320, 142);
  // a seat seen from the aisle, with its overhead panel: reading light and the round blue call button
  const callButton = (x, y, lit) => {
    if (lit) { g.fillStyle = 'rgba(90,160,255,.35)'; g.beginPath(); g.arc(x, y, 17, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = lit ? '#4d9dff' : '#1d4fa8'; g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x, y - 4, 2.6, 0, Math.PI * 2); g.fill(); g.fillRect(x - 4, y - 0.5, 8, 6);
  };
  const seat = (x, y, called) => {
    g.fillStyle = '#d9dde2'; g.fillRect(x - 40, y - 108, 80, 26); // overhead panel
    g.fillStyle = '#3a4250'; g.beginPath(); g.arc(x - 16, y - 95, 7, 0, Math.PI * 2); g.fill(); // reading light
    callButton(x + 14, y - 95, called);
    g.fillStyle = '#2b4a7a'; g.fillRect(x - 22, y - 10, 44, 46); g.fillStyle = '#1f63d6'; g.fillRect(x - 22, y - 40, 44, 32);
  };
  // a small galley monitor (rows 1-7, D at the top): one seat lights amber partway through
  const monitor = (litSeat, label) => {
    g.fillStyle = '#0a0f16'; g.fillRect(-200, -80, 400, 170); g.strokeStyle = '#3a4352'; g.lineWidth = 3; g.strokeRect(-200, -80, 400, 170);
    g.fillStyle = '#9fb1c8'; g.font = '700 12px "DM Mono", monospace'; g.fillText('FWD GALLEY · CABIN CALL MONITOR', -188, -60);
    for (let r = 1; r <= 7; r++) for (const [j, L] of ['D', 'C', 'B', 'A'].entries()) {
      const x = -180 + (r - 1) * 50, y = [-48, -16, 8, 40][j], lit = `${r}${L}` === litSeat;
      g.fillStyle = lit ? '#ffb020' : '#3a4352'; g.fillRect(x, y, 40, 22); g.fillStyle = lit ? '#10161f' : '#8a96a8'; g.font = '700 10px "DM Mono", monospace'; g.fillText(`${r}${L}`, x + 10, y + 15);
    }
    g.fillStyle = litSeat ? '#ffb020' : '#5f6f84'; g.font = '700 13px "DM Mono", monospace'; g.fillText(label, -188, 84);
  };
  if (i === 0) { g.fillStyle = '#f3b234'; g.font = '800 64px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.fillText('M4', 0, 10); g.font = '18px "DM Mono", monospace'; g.fillStyle = '#9fb1c8'; g.fillText('EV AIR · CABIN CREW', 0, 50); }
  if (i === 1) { // a hand reaches up and presses the second seat's call button
    for (let s = 0; s < 4; s++) seat(-150 + s * 100, 60, s === 1 && k > 0.4);
    const reach = Math.min(1, k / 0.4), hx = -36, hy = 60 - 60 * reach;
    g.fillStyle = '#e0b48f'; g.beginPath(); g.ellipse(hx, hy, 8, 12, 0, 0, Math.PI * 2); g.fill(); g.fillRect(hx - 2, hy - 22 + (1 - reach) * 10, 4, 14);
  }
  if (i === 5) { const on = k > 0.35; monitor(on ? '3B' : null, on ? '3B · REQUEST ACTIVE' : 'NO ACTIVE REQUESTS'); }
  if (i === 6) { // a service report: two delivered calls get cleared in turn, the pending one stays
    g.fillStyle = '#e9ecef'; g.fillRect(-200, -96, 400, 190);
    g.fillStyle = '#5b6570'; g.font = '700 12px "DM Mono", monospace'; g.fillText('CABIN SERVICE REPORT · SAMPLE', -186, -74);
    [['1', '3B', 'Water', 'DELIVERED'], ['2', '7C', 'Tea', 'DELIVERED'], ['3', '1A', 'Blanket', 'PENDING']].forEach(([n, s, rq, st], r) => {
      const y = -42 + r * 40, cleared = st === 'DELIVERED' && k > 0.35 + r * 0.25;
      g.fillStyle = '#23292f'; g.font = '15px "DM Mono", monospace'; g.fillText(`${n}   ${s.padEnd(4)} ${rq.padEnd(8)} ${st}`, -186, y);
      callButton(170, y - 5, !cleared);
      if (cleared) { g.strokeStyle = '#2a8a50'; g.lineWidth = 3; g.beginPath(); g.moveTo(140, y - 6); g.lineTo(146, y); g.lineTo(156, y - 12); g.stroke(); }
    });
  }
  if (i === 2) monitor('1C', k > 0.5 ? '1C · DELIVERED · STILL ACTIVE' : '1C · REQUEST ACTIVE');
  if (i === 4) {
    g.strokeStyle = '#f3b234'; g.lineWidth = 6; g.beginPath(); g.moveTo(-120, 30); g.lineTo(100, 30); g.stroke();
    g.beginPath(); g.moveTo(80, 10); g.lineTo(110, 30); g.lineTo(80, 50); g.stroke();
    g.fillStyle = '#ffffff'; g.font = '700 20px "DM Mono", monospace'; g.textAlign = 'center'; g.fillText('FORWARD GALLEY', 0, -20);
  }
  g.restore();
}
