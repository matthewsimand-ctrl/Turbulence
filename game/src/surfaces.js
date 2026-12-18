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
  const r = rng(seed), pts = []; for (let i = 0; i < count; i++) pts.push([r() * size, r() * size]);
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let d1 = 1e9, d2 = 1e9;
    for (const [px, py] of pts) {
      let dx = Math.abs(px - x), dy = Math.abs(py - y); dx = Math.min(dx, size - dx); dy = Math.min(dy, size - dy);
      const d = dx * dx + dy * dy; if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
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
export const SURFACES = {
  // Cut-pile carpet: tight fibre noise plus a faint woven diamond pattern in the airline's colours
  carpet(colorA = '#26345a', colorB = '#34477a') {
    const k = 'carpet' + colorA; if (cache[k]) return cache[k];
    const S = 256, fib = fbm(S, { octaves: 3, base: 64, seed: 3 }), soft = fbm(S, { octaves: 4, base: 4, seed: 9 });
    const h = new Float32Array(S * S), tone = new Float32Array(S * S);
    for (let i = 0; i < h.length; i++) {
      const x = i % S, y = (i / S) | 0, d = (Math.abs(((x + y) % 64) - 32) + Math.abs(((x - y + 512) % 64) - 32)) / 64;
      const motif = d < 0.12 ? 1 : 0;
      h[i] = fib[i] * 0.8 + soft[i] * 0.2; tone[i] = Math.min(1, fib[i] * 0.5 + soft[i] * 0.35 + motif * 0.45);
    }
    return (cache[k] = surface({ size: S, height: h, tone, colorA, colorB, roughA: 0.86, roughB: 1, normal: 6 }));
  },
  // Premium composite / moulded plastic wall panels: a fine orange-peel texture, almost no colour change
  composite(color = '#eceee9') {
    const k = 'comp' + color; if (cache[k]) return cache[k];
    const S = 256, h = fbm(S, { octaves: 3, base: 64, seed: 5, gain: 0.5 });
    const c = hex(color), darker = '#' + c.map(v => Math.max(0, v - 10).toString(16).padStart(2, '0')).join('');
    return (cache[k] = surface({ size: S, height: h, colorA: color, colorB: darker, roughA: 0.52, roughB: 0.62, normal: 0.35 }));
  },
  // Pebbled leather for the seats
  leather(colorA = '#22346f') {
    const k = 'leather' + colorA; if (cache[k]) return cache[k];
    const S = 256, g = cells(S, 900, 11), w = fbm(S, { octaves: 3, base: 3, seed: 4 });
    const c = hex(colorA), lighter = '#' + c.map(v => Math.min(255, v + 22).toString(16).padStart(2, '0')).join('');
    const tone = new Float32Array(S * S); for (let i = 0; i < tone.length; i++) tone[i] = g[i] * 0.45 + w[i] * 0.55;
    return (cache[k] = surface({ size: S, height: g, tone, colorA, colorB: lighter, roughA: 0.62, roughB: 0.5, normal: 0.45 }));
  },
  // Woven upholstery (economy seats, curtains)
  fabric(colorA = '#3a5d8f') {
    const k = 'fabric' + colorA; if (cache[k]) return cache[k];
    const S = 256, n = fbm(S, { octaves: 3, base: 16, seed: 21 }), h = new Float32Array(S * S);
    for (let i = 0; i < h.length; i++) { const x = i % S, y = (i / S) | 0; h[i] = 0.5 + 0.25 * Math.sin(x * Math.PI / 2) * Math.sin(y * Math.PI / 2) + 0.25 * (n[i] - 0.5); }
    const c = hex(colorA), lighter = '#' + c.map(v => Math.min(255, v + 18).toString(16).padStart(2, '0')).join('');
    return (cache[k] = surface({ size: S, height: h, tone: n, colorA, colorB: lighter, roughA: 0.95, roughB: 0.85, normal: 3 }));
  },
  // Brushed aluminium: long streaks in one direction
  brushed(color = '#c9ced2') {
    const k = 'brushed' + color; if (cache[k]) return cache[k];
    const S = 256, h = fbm(S, { octaves: 4, base: 64, seed: 8, stretchY: 1 / 32 });
    const c = hex(color), darker = '#' + c.map(v => Math.max(0, v - 12).toString(16).padStart(2, '0')).join('');
    return (cache[k] = surface({ size: S, height: h, colorA: darker, colorB: color, roughA: 0.4, roughB: 0.3, normal: 0.5 }));
  },
  // Wood veneer: stretched grain with growth rings
  wood(colorA = '#5b3a26', colorB = '#7a5236') {
    const k = 'wood' + colorA; if (cache[k]) return cache[k];
    const S = 256, n = fbm(S, { octaves: 5, base: 4, seed: 13, stretchY: 1 / 6 }), h = new Float32Array(S * S);
    for (let i = 0; i < h.length; i++) { const x = i % S; h[i] = 0.5 + 0.5 * Math.sin((x / S) * 40 + n[i] * 18); }
    return (cache[k] = surface({ size: S, height: h, colorA, colorB, roughA: 0.5, roughB: 0.38, normal: 0.9 }));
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
    const chips = ['#8f9396', '#b9b4aa', '#6d7377', '#e9e6df', '#a9a197', '#5b6166'];
    for (let n = 0; n < 2600; n++) {
      const x = r() * S, y = r() * S, s = 1 + r() * r() * 7; g.fillStyle = chips[(r() * chips.length) | 0];
      g.beginPath(); for (let k2 = 0; k2 < 5; k2++) { const a = k2 / 5 * Math.PI * 2 + r(); const rr = s * (0.6 + r() * 0.5); g[k2 ? 'lineTo' : 'moveTo']((x + Math.cos(a) * rr + S) % S, (y + Math.sin(a) * rr + S) % S); } g.fill();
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

// Apply a surface set to a material: keeps its colour as a tint (white = the map's own colour).
export function dress(mat, set, { tint = '#ffffff', normalScale = 1, envIntensity } = {}) {
  mat.map = set.map; mat.roughnessMap = set.roughnessMap; mat.normalMap = set.normalMap;
  mat.normalScale = new THREE.Vector2(normalScale, normalScale); mat.color.set(tint); mat.roughness = 1;
  if (envIntensity !== undefined) mat.envMapIntensity = envIntensity;
  mat.userData.tiled = true; mat.needsUpdate = true;
}
