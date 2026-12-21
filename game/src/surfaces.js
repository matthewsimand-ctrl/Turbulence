// Procedural PBR surfaces: colour, roughness and normal maps painted on canvases at start-up, so the cabin
// gets real material detail (carpet pile, leather grain, composite panels, brushed metal, wood veneer)
// without shipping image files. Every map tiles seamlessly; `boxUV` gives meshes world-scale UVs to use them.
import * as THREE from 'three';

// --- seamless value noise -------------------------------------------------------------------------
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function noiseGrid(n, seed) { const r = rng(seed), a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) a[i] = r(); return a; }
// Tileable fractal noise in 0..1 sampled at (x, y) in 0..1
function fbm(size, { octaves = 5, base = 4, seed = 1, gain = 0.5, stretchX = 1, stretchY = 1 } = {}) {
  const out = new Float32Array(size * size); let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const nx = Math.max(1, Math.round(base * stretchX * 2 ** o)), ny = Math.max(1, Math.round(base * stretchY * 2 ** o));
    const grid = noiseGrid(Math.max(nx, ny), seed + o * 17), gn = Math.max(nx, ny);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const fx = x / size * nx, fy = y / size * ny, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const g = (i, j) => grid[((j % ny) * gn + (i % nx))];
      const v = (g(x0, y0) * (1 - sx) + g(x0 + 1, y0) * sx) * (1 - sy) + (g(x0, y0 + 1) * (1 - sx) + g(x0 + 1, y0 + 1) * sx) * sy;
      out[y * size + x] += v * amp;
    }
    total += amp; amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}
// Cellular grain (leather): distance to the nearest of a set of tileable points
function cells(size, count, seed) {
  // points sorted into a coarse grid, so each pixel only looks at its neighbours
  const r = rng(seed), n = Math.max(3, Math.floor(Math.sqrt(count / 2))), cw = size / n, grid = Array.from({ length: n * n }, () => []);
  for (let i = 0; i < count; i++) { const x = r() * size, y = r() * size; grid[Math.min(n - 1, (y / cw) | 0) * n + Math.min(n - 1, (x / cw) | 0)].push(x, y); }
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let d1 = 1e9, d2 = 1e9; const gx = (x / cw) | 0, gy = (y / cw) | 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const c = grid[((gy + j + n) % n) * n + ((gx + i + n) % n)];
      for (let k = 0; k < c.length; k += 2) {
        let dx = Math.abs(c[k] - x), dy = Math.abs(c[k + 1] - y); dx = Math.min(dx, size - dx); dy = Math.min(dy, size - dy);
        const d = dx * dx + dy * dy; if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
      }
    }
    out[y * size + x] = Math.sqrt(d2) - Math.sqrt(d1);
  }
  let max = 0; for (const v of out) max = Math.max(max, v); for (let i = 0; i < out.length; i++) out[i] = Math.min(1, out[i] / (max * 0.5));
  return out;
}

// --- maps from a height field ----------------------------------------------------------------------
function toCanvas(size, fn) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), img = g.createImageData(size, size);
  for (let i = 0; i < size * size; i++) { const [r, gg, b] = fn(i); img.data[i * 4] = r; img.data[i * 4 + 1] = gg; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0); return c;
}
function normalFrom(h, size, strength) {
  return toCanvas(size, i => {
    const x = i % size, y = (i / size) | 0, at = (xx, yy) => h[((yy + size) % size) * size + ((xx + size) % size)];
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1);
    return [(-dx / l * 0.5 + 0.5) * 255, (-dy / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255];
  });
}
function tex(canvas, srgb, anisotropy = 8) {
  const t = new THREE.CanvasTexture(canvas); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = anisotropy;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.generateMipmaps = true; return t;
}
const hex = c => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// A surface set: colour varies between two tones by `h2` (or the height), roughness follows the height.
function surface({ size = 256, height, tone, colorA, colorB, roughA, roughB, normal = 2 }) {
  const A = hex(colorA), B = hex(colorB || colorA), t = tone || height;
  return {
    map: tex(toCanvas(size, i => mix(A, B, t[i])), true),
    roughnessMap: tex(toCanvas(size, i => { const v = (roughA + (roughB - roughA) * height[i]) * 255; return [v, v, v]; }), false),
    normalMap: tex(normalFrom(height, size, normal), false),
  };
}

const cache = {};
// Surfaces that come in many colours share one set of maps: the maps hold the light and dark, `tint` the colour.
// Fewer textures to paint and upload, and parts in different colours can be drawn together (see perf.js).
const grey = v => '#' + Math.round(v).toString(16).padStart(2, '0').repeat(3);
const lift = (color, by) => '#' + hex(color).map(v => Math.min(255, v + by).toString(16).padStart(2, '0')).join('');
export const SURFACES = {
  // Cut-pile wool carpet: short tufts, a heathered mix of light and dark yarn, and a quiet woven lattice
  carpet(colorA = '#26345a', colorB = '#34477a') {
    const k = 'carpet' + colorA; if (cache[k]) return cache[k];
    const S = 512, tuft = cells(S, 9000, 3), yarn = fbm(S, { octaves: 2, base: 128, seed: 7 }), soft = fbm(S, { octaves: 3, base: 4, seed: 9 });
    const h = new Float32Array(S * S), tone = new Float32Array(S * S);
    for (let i = 0; i < h.length; i++) {
      const x = i % S, y = (i / S) | 0, a = Math.abs(((x + y) % 128) - 64), b = Math.abs(((x - y + S) % 128) - 64);
      const line = Math.min(a, b) < 2.5 ? 1 : 0, dot = a + b < 13 ? 1 : 0;
      h[i] = tuft[i] * 0.7 + yarn[i] * 0.3; tone[i] = Math.min(1, Math.max(0, tuft[i] * 0.3 + yarn[i] * 0.45 + (soft[i] - 0.5) * 0.2 - 0.12 + line * 0.16 + dot * 0.3));
    }
    return (cache[k] = surface({ size: S, height: h, tone, colorA, colorB, roughA: 1, roughB: 1, normal: 1.1 }));
  },
  // Premium composite / moulded plastic wall panels: a satin finish with a grain you only catch in a glancing light
  composite(color = '#eceee9') {
    const k = 'comp'; if (cache[k]) return { ...cache[k], tint: color };
    const S = 256, h = fbm(S, { octaves: 2, base: 64, seed: 5, gain: 0.5 });
    cache[k] = surface({ size: S, height: h, colorA: '#ffffff', colorB: grey(250), roughA: 0.5, roughB: 0.58, normal: 0.35 });
    return { ...cache[k], tint: color };
  },
  // Soft full-grain leather: fine pebble a millimetre or two across, a few faint creases, almost no colour change
  leather(colorA = '#22346f') {
    const k = 'leather', tint = lift(colorA, 8); if (cache[k]) return { ...cache[k], tint };
    const S = 512, g = cells(S, 5200, 11), w = fbm(S, { octaves: 4, base: 4, seed: 4 }), h = new Float32Array(S * S);
    const tone = new Float32Array(S * S); for (let i = 0; i < tone.length; i++) { h[i] = Math.min(1, g[i] * 1.6) * (0.6 + w[i] * 0.4); tone[i] = Math.min(1, 0.35 + h[i] * 0.4 + w[i] * 0.25); }
    cache[k] = surface({ size: S, height: h, tone, colorA: grey(212), colorB: '#ffffff', roughA: 0.66, roughB: 0.48, normal: 0.8 });
    return { ...cache[k], tint };
  },
  // Woven upholstery (economy seats, curtains)
  fabric(colorA = '#3a5d8f') {
    const k = 'fabric', tint = lift(colorA, 18); if (cache[k]) return { ...cache[k], tint };
    const S = 256, n = fbm(S, { octaves: 3, base: 16, seed: 21 }), h = new Float32Array(S * S);
    for (let i = 0; i < h.length; i++) { const x = i % S, y = (i / S) | 0; h[i] = 0.5 + 0.25 * Math.sin(x * Math.PI / 2) * Math.sin(y * Math.PI / 2) + 0.25 * (n[i] - 0.5); }
    cache[k] = surface({ size: S, height: h, tone: n, colorA: grey(205), colorB: '#ffffff', roughA: 0.95, roughB: 0.85, normal: 3 });
    return { ...cache[k], tint };
  },
  // Brushed aluminium: long streaks in one direction
  brushed(color = '#c9ced2') {
    const k = 'brushed'; if (cache[k]) return { ...cache[k], tint: color };
    const S = 256, h = fbm(S, { octaves: 4, base: 64, seed: 8, stretchY: 1 / 32 });
    cache[k] = surface({ size: S, height: h, colorA: grey(240), colorB: '#ffffff', roughA: 0.4, roughB: 0.3, normal: 0.5 });
    return { ...cache[k], tint: color };
  },
  // Wood veneer: stretched grain with growth rings
  wood(colorA = '#5b3a26', colorB = '#7a5236') {
    const k = 'wood' + colorA; if (cache[k]) return cache[k];
    // Straight-grained veneer: long fine fibres, darker growth lines that drift slowly, and an even satin lacquer
    const S = 512, fibre = fbm(S, { octaves: 4, base: 32, seed: 13, stretchY: 1 / 16 }), drift = fbm(S, { octaves: 3, base: 3, seed: 17, stretchY: 1 / 3 }), h = new Float32Array(S * S);
    for (let i = 0; i < h.length; i++) { const x = i % S, ring = 0.5 + 0.5 * Math.sin((x / S) * Math.PI * 2 * 14 + drift[i] * 16); h[i] = Math.min(1, 0.55 * fibre[i] + 0.3 * Math.pow(ring, 3) + 0.25 * drift[i]); }
    return (cache[k] = surface({ size: S, height: h, colorA, colorB, roughA: 0.46, roughB: 0.4, normal: 0.35 }));
  },
  // Square floor tiles with darker grout (lavatory floors)
  tile(colorA = '#3f454d') {
    const k = 'tile' + colorA; if (cache[k]) return cache[k];
    const S = 256, n = fbm(S, { octaves: 4, base: 8, seed: 41 }), h = new Float32Array(S * S), tone = new Float32Array(S * S);
    for (let i = 0; i < h.length; i++) {
      const x = i % S, y = (i / S) | 0, gx = Math.min(x % 128, 128 - (x % 128)), gy = Math.min(y % 128, 128 - (y % 128)), e = Math.min(gx, gy);
      h[i] = e < 3 ? 0 : Math.min(1, e / 6); tone[i] = e < 3 ? 1 : n[i] * 0.5;
    }
    const c = hex(colorA), lighter = '#' + c.map(v => Math.min(255, v + 34).toString(16).padStart(2, '0')).join('');
    return (cache[k] = surface({ size: S, height: h, tone, colorA, colorB: lighter, roughA: 0.9, roughB: 0.3, normal: 2 }));
  },
  // Terrazzo: polished cement with scattered stone chips
  terrazzo(colorA = '#d4d5d0') {
    const k = 'terrazzo' + colorA; if (cache[k]) return cache[k];
    const S = 512, r = rng(77), base = fbm(S, { octaves: 4, base: 6, seed: 51 });
    const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
    const img = g.createImageData(S, S), A = hex(colorA);
    for (let i = 0; i < S * S; i++) { const v = (base[i] - 0.5) * 14; img.data[i * 4] = A[0] + v; img.data[i * 4 + 1] = A[1] + v; img.data[i * 4 + 2] = A[2] + v; img.data[i * 4 + 3] = 255; }
    g.putImageData(img, 0, 0);
    const chips = ['#a3a6a6', '#c4bfb4', '#8d9193', '#ece9e2', '#b7ada0', '#7f8486'];
    for (let n = 0; n < 3400; n++) {
      const x = r() * S, y = r() * S, s = 0.8 + r() * r() * 5; g.fillStyle = chips[(r() * chips.length) | 0];
      const pts = Array.from({ length: 6 }, (_, k2) => { const a = k2 / 6 * Math.PI * 2 + r() * 0.8, rr = s * (0.6 + r() * 0.5); return [Math.cos(a) * rr, Math.sin(a) * rr]; });
      // a chip on the edge is drawn again on the far side, so the tile repeats without a seam
      for (const ox of x < 8 ? [0, S] : x > S - 8 ? [0, -S] : [0]) for (const oy of y < 8 ? [0, S] : y > S - 8 ? [0, -S] : [0]) {
        g.beginPath(); pts.forEach(([px, py], k2) => g[k2 ? 'lineTo' : 'moveTo'](x + ox + px, y + oy + py)); g.fill();
      }
    }
    const h = new Float32Array(S * S).fill(0.5), rough = fbm(S, { octaves: 3, base: 4, seed: 53 });
    return (cache[k] = {
      map: tex(c, true),
      roughnessMap: tex(toCanvas(S, i => { const v = (0.14 + rough[i] * 0.16) * 255; return [v, v, v]; }), false),
      normalMap: tex(normalFrom(h, S, 0), false),
    });
  },
  // Stone / marble for vanities and the bar top
  marble(colorA = '#a59c8e', colorB = '#d8d2c6') {
    const k = 'marble' + colorA; if (cache[k]) return cache[k];
    const S = 256, n = fbm(S, { octaves: 6, base: 3, seed: 31 }), h = new Float32Array(S * S);
    for (let i = 0; i < h.length; i++) { const x = i % S, y = (i / S) | 0; h[i] = Math.pow(Math.abs(Math.sin((x + y) / S * 6 + n[i] * 9)), 0.25); }
    return (cache[k] = surface({ size: S, height: h, colorA, colorB, roughA: 0.18, roughB: 0.26, normal: 0.3 }));
  },
  // Riveted aerospace fuselage skin: crisp panel seams, countersunk rivet lines, subtle weathering & gloss breakup
  aircraftSkin(color = '#f5f7fa') {
    const k = 'acskin' + color; if (cache[k]) return cache[k];
    const S = 512;
    const micro = fbm(S, { octaves: 3, base: 32, seed: 61, stretchX: 1, stretchY: 1 });
    const streak = fbm(S, { octaves: 4, base: 8, seed: 67, stretchX: 1, stretchY: 0.25 });
    const h = new Float32Array(S * S);
    const rough = new Float32Array(S * S);
    const tone = new Float32Array(S * S);
    const px = 128, py = 64; // panel grid in pixels
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const lx = x % px, ly = y % py;
      const seamX = lx <= 1 || lx === px - 1;
      const seamY = ly <= 1 || ly === py - 1;
      const isSeam = seamX || seamY;
      // subtle panel-to-panel shade variation
      const pid = (((y / py) | 0) * 13 + ((x / px) | 0) * 7) % 11;
      const panelShift = (pid / 10 - 0.5) * 0.08;
      // countersunk rivet dots flanking panel seams
      let rivet = 0;
      if ((lx === 5 || lx === px - 6) && (y % 8 === 4)) rivet = 1;
      if ((ly === 5 || ly === py - 6) && (x % 8 === 4)) rivet = 1;
      // soft grime streak hanging just below horizontal seams
      const seamGrime = ly < 14 ? (1 - ly / 14) * streak[i] * 0.48 : 0;
      const hh = isSeam ? 0.12 : rivet ? 0.28 : (0.58 + (micro[i] - 0.5) * 0.12 + panelShift * 0.25);
      h[i] = hh;
      tone[i] = Math.min(1, Math.max(0, 0.2 + panelShift + seamGrime * 0.75 + (isSeam ? 0.55 : rivet ? 0.25 : 0) + (micro[i] - 0.5) * 0.08));
      rough[i] = Math.min(1, Math.max(0.14, 0.24 + (isSeam ? 0.34 : 0) + seamGrime * 0.28 + (micro[i] - 0.5) * 0.08 + panelShift * 0.22));
    }
    const base = hex(color), weathered = base.map(v => Math.max(0, v - 36));
    const mapCanvas = toCanvas(S, i => mix(base, weathered, tone[i]));
    const roughCanvas = toCanvas(S, i => { const v = rough[i] * 255; return [v, v, v]; });
    return (cache[k] = {
      map: tex(mapCanvas, true),
      roughnessMap: tex(roughCanvas, false),
      normalMap: tex(normalFrom(h, S, 2.2), false),
    });
  },
  // Wing & stabiliser aluminum skin: wider panels, access hatches, directional hydraulic/airflow streaks
  wingSkin(color = '#cfd5db') {
    const k = 'wingskin' + color; if (cache[k]) return cache[k];
    const S = 512;
    const micro = fbm(S, { octaves: 4, base: 16, seed: 73 });
    const streak = fbm(S, { octaves: 4, base: 12, seed: 79, stretchX: 0.2, stretchY: 1 });
    const h = new Float32Array(S * S), rough = new Float32Array(S * S), tone = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const lx = x % 128, ly = y % 128;
      const seam = lx === 0 || ly === 0 || lx === 1 || ly === 1;
      const hatch = lx > 42 && lx < 86 && ly > 48 && ly < 80 && (lx === 43 || lx === 85 || ly === 49 || ly === 79);
      const pid = (((y / 128) | 0) * 5 + ((x / 128) | 0) * 11) % 7;
      const shift = (pid / 6 - 0.5) * 0.14;
      const grime = Math.max(0, streak[i] - 0.42) * 0.7;
      h[i] = seam || hatch ? 0.15 : 0.62 + (micro[i] - 0.5) * 0.12;
      tone[i] = Math.min(1, Math.max(0, 0.2 + shift + grime + (seam ? 0.5 : hatch ? 0.3 : 0)));
      rough[i] = Math.min(1, Math.max(0.2, 0.32 + grime * 0.35 + (seam ? 0.3 : 0) + (micro[i] - 0.5) * 0.1 + shift * 0.25));
    }
    const base = hex(color), dark = base.map(v => Math.max(0, v - 42));
    return (cache[k] = {
      map: tex(toCanvas(S, i => mix(base, dark, tone[i])), true),
      roughnessMap: tex(toCanvas(S, i => { const v = rough[i] * 255; return [v, v, v]; }), false),
      normalMap: tex(normalFrom(h, S, 2.5), false),
    });
  },
  // Weathered airport concrete apron: poured slabs, expansion joints, oil stains, tyre scuffs & damp puddle reflections
  apron(colorA = '#8e959a', colorB = '#5d6368') {
    const k = 'apron' + colorA; if (cache[k]) return cache[k];
    const S = 512;
    const agg = fbm(S, { octaves: 4, base: 32, seed: 83 });
    const stain = fbm(S, { octaves: 5, base: 4, seed: 89 });
    const puddle = fbm(S, { octaves: 4, base: 3, seed: 97 });
    const h = new Float32Array(S * S), rough = new Float32Array(S * S), tone = new Float32Array(S * S);
    const slab = 128;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const lx = x % slab, ly = y % slab;
      const joint = lx <= 1 || lx === slab - 1 || ly <= 1 || ly === slab - 1;
      const slabId = (((y / slab) | 0) * 17 + ((x / slab) | 0) * 23) % 13;
      const slabTone = (slabId / 12 - 0.5) * 0.18;
      // damp reflective patches where roughness drops sharply to catch dusk sky & floodlights
      const wet = Math.max(0, Math.min(1, (puddle[i] - 0.57) / 0.16));
      const oil = Math.max(0, Math.min(1, (stain[i] - 0.62) / 0.25)) * 0.45;
      h[i] = joint ? 0.05 : 0.55 + (agg[i] - 0.5) * 0.36;
      tone[i] = Math.min(1, Math.max(0, 0.28 + slabTone + agg[i] * 0.24 + oil + wet * 0.26 + (joint ? 0.62 : 0)));
      rough[i] = joint ? 0.96 : (0.88 - wet * 0.68 - oil * 0.15 + (agg[i] - 0.5) * 0.12);
    }
    const A = hex(colorA), B = hex(colorB);
    return (cache[k] = {
      map: tex(toCanvas(S, i => mix(A, B, tone[i])), true),
      roughnessMap: tex(toCanvas(S, i => { const v = Math.min(1, Math.max(0.1, rough[i])) * 255; return [v, v, v]; }), false),
      normalMap: tex(normalFrom(h, S, 3.2), false),
    });
  },
  // Grooved dark runway & taxiway asphalt with subtle aggregate and rubber touchdown polish
  asphalt(colorA = '#3f444a', colorB = '#23262a') {
    const k = 'asphalt' + colorA; if (cache[k]) return cache[k];
    const S = 512;
    const agg = fbm(S, { octaves: 4, base: 48, seed: 101 });
    const damp = fbm(S, { octaves: 4, base: 4, seed: 107, stretchX: 0.4, stretchY: 1 });
    const h = new Float32Array(S * S), rough = new Float32Array(S * S), tone = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const groove = (y % 8 < 2) ? -0.18 : 0;
      const skid = Math.max(0, (damp[i] - 0.52) / 0.3);
      h[i] = Math.max(0, 0.52 + (agg[i] - 0.5) * 0.45 + groove);
      tone[i] = Math.min(1, Math.max(0, agg[i] * 0.4 + skid * 0.55));
      rough[i] = Math.min(1, Math.max(0.24, 0.86 - skid * 0.42 + (agg[i] - 0.5) * 0.14));
    }
    const A = hex(colorA), B = hex(colorB);
    return (cache[k] = {
      map: tex(toCanvas(S, i => mix(A, B, tone[i])), true),
      roughnessMap: tex(toCanvas(S, i => { const v = rough[i] * 255; return [v, v, v]; }), false),
      normalMap: tex(normalFrom(h, S, 3.6), false),
    });
  },
  // Natural mottled airfield turf
  grass(colorA = '#5a7342', colorB = '#384c2a') {
    const k = 'grass' + colorA; if (cache[k]) return cache[k];
    const S = 256;
    const fine = fbm(S, { octaves: 4, base: 32, seed: 113 });
    const patch = fbm(S, { octaves: 4, base: 5, seed: 127 });
    const h = new Float32Array(S * S), tone = new Float32Array(S * S);
    for (let i = 0; i < S * S; i++) { h[i] = fine[i] * 0.75 + patch[i] * 0.25; tone[i] = Math.min(1, patch[i] * 0.7 + fine[i] * 0.3); }
    return (cache[k] = surface({ size: S, height: h, tone, colorA, colorB, roughA: 0.9, roughB: 1, normal: 4.5 }));
  },
  // Architectural corrugated metal cladding (jet bridges, concourse mechanical units, hangars)
  corrugated(color = '#cfd4da') {
    const k = 'corr' + color; if (cache[k]) return cache[k];
    const S = 256;
    const micro = fbm(S, { octaves: 3, base: 16, seed: 131 });
    const h = new Float32Array(S * S), tone = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const rib = 0.5 + 0.5 * Math.sin(x / S * Math.PI * 32);
      h[i] = rib * 0.85 + micro[i] * 0.15;
      tone[i] = 0.15 + (1 - rib) * 0.45 + micro[i] * 0.2;
    }
    const base = hex(color), dark = base.map(v => Math.max(0, v - 30));
    return (cache[k] = surface({ size: S, height: h, tone, colorA: color, colorB: '#' + dark.map(v => v.toString(16).padStart(2, '0')).join(''), roughA: 0.36, roughB: 0.56, normal: 3.4 }));
  },
  // Aircraft tyre tread (radial grooves)
  tyreTread() {
    const k = 'tyretread'; if (cache[k]) return cache[k];
    const S = 256, h = new Float32Array(S * S), micro = fbm(S, { octaves: 3, base: 32, seed: 139 });
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const groove = (x % 32 < 6) ? 0.12 : 0.72;
      h[i] = groove + (micro[i] - 0.5) * 0.15;
    }
    return (cache[k] = surface({ size: S, height: h, colorA: '#1d1f22', colorB: '#121315', roughA: 0.88, roughB: 0.98, normal: 4.0 }));
  },
};

// Give a mesh UVs measured in metres (box projection in the mesh's own space, honouring its scale), so a
// tiled texture keeps the same density on every object. `metersPerTile` sets the texture's real-world size.
export function boxUV(mesh, metersPerTile = 1) {
  const g = mesh.geometry; if (!g?.attributes?.position || !g.attributes.normal || g.userData.boxUV) return;
  const p = g.attributes.position, n = g.attributes.normal, s = mesh.scale, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * s.x, y = p.getY(i) * s.y, z = p.getZ(i) * s.z, ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v; if (ax >= ay && ax >= az) { u = z; v = y; } else if (ay >= az) { u = x; v = z; } else { u = x; v = y; }
    uv[i * 2] = u / metersPerTile; uv[i * 2 + 1] = v / metersPerTile;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.userData.boxUV = true;
}

const _tint = new THREE.Color();
// Apply a surface set to a material: keeps its colour as a tint (white = the map's own colour).
export function dress(mat, set, { tint = '#ffffff', normalScale = 1, envIntensity } = {}) {
  mat.map = set.map; mat.roughnessMap = set.roughnessMap; mat.normalMap = set.normalMap;
  mat.normalScale = new THREE.Vector2(normalScale, normalScale); mat.color.set(set.tint || '#ffffff').multiply(_tint.set(tint)); mat.roughness = 1;
  if (envIntensity !== undefined) mat.envMapIntensity = envIntensity;
  mat.userData.tiled = true; mat.needsUpdate = true;
}

// Apply the renderer's maximum anisotropic filtering to all cached surface textures for crisp grazing views.
export function tuneSurfaceAnisotropy(maxAniso) {
  const a = Math.max(1, Math.min(16, maxAniso || 8));
  for (const s of Object.values(cache)) {
    for (const k of ['map', 'roughnessMap', 'normalMap']) {
      if (s[k]) { s[k].anisotropy = a; s[k].needsUpdate = true; }
    }
  }
}
