// Your phone: what is on its screen, the handset itself, and holding it up. It lies on the charging pad until you pick it
// up; then the same handset comes up in front of you as a held item (showInspect in main.js).
import * as THREE from 'three';

const W = 0.0789, H = 0.1619, SW = 0.0721, SH = 0.1551; // body and screen, in metres
export const SCREEN = { w: SW, h: SH, aspect: SW / SH };
const slab = (w, h, r, depth, bevel) => { // a rounded slab, back at z = 0, front at z = depth
  const s = new THREE.Shape(), a = w / 2 - bevel, b = h / 2 - bevel, q = r - bevel;
  s.moveTo(-a + q, -b); s.lineTo(a - q, -b); s.absarc(a - q, -b + q, q, -Math.PI / 2, 0); s.lineTo(a, b - q); s.absarc(a - q, b - q, q, 0, Math.PI / 2);
  s.lineTo(-a + q, b); s.absarc(-a + q, b - q, q, Math.PI / 2, Math.PI); s.lineTo(-a, -b + q); s.absarc(-a + q, -b + q, q, Math.PI, Math.PI * 1.5);
  const g = new THREE.ExtrudeGeometry(s, { depth: depth - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 10 }); g.translate(0, 0, bevel); return g;
};
let geo = null;
const geos = () => geo ||= { frame: slab(W, H, 0.0134, 0.0078, 0.0016), glass: slab(W - 0.0032, H - 0.0032, 0.0118, 0.0012, 0.0005), button: slab(1, 1, 0.3, 1, 0.1) };
// The handset, lying in the x/y plane with its screen towards +z. `held`: drawn over the scene, like everything you hold up
export function phoneBody({ held = false } = {}) {
  const g = new THREE.Group(), G = geos(); g.name = 'Phone body'; g.userData.noBatch = true;
  const titanium = new THREE.MeshStandardMaterial({ color: '#8d8a86', roughness: 0.32, metalness: 0.9 }), glass = new THREE.MeshBasicMaterial({ color: '#000000', toneMapped: false });
  if (held) for (const m of [titanium, glass]) { m.depthTest = false; m.transparent = true; } // drawn after the scene, back to front
  const add = (geometry, mat, pos, order, scale) => { const m = new THREE.Mesh(geometry, mat); m.position.set(...pos); if (scale) m.scale.set(...scale); m.name = 'Phone part'; m.userData.noBatch = true; m.castShadow = !held; m.receiveShadow = !held; if (held) m.renderOrder = order; g.add(m); return m; };
  for (const [x, y, len] of [[W / 2, 0.03, 0.024], [-W / 2, 0.041, 0.008], [-W / 2, 0.026, 0.013], [-W / 2, 0.01, 0.013]]) add(G.button, titanium, [x, y, 0.0026], 10, [0.0016, len, 0.0026]);
  add(G.frame, titanium, [0, 0, 0], 10.1); add(G.glass, glass, [0, 0, 0.0071], 10.2);
  return g;
}

export function drawPhone(g, w, h) {
  const k = w / 390, font = (px, weight = 400) => { g.font = `${weight} ${px}px "Segoe UI", "Helvetica Neue", Arial, sans-serif`; };
  g.save(); g.clearRect(0, 0, w, h); g.scale(k, k); const VH = h / k;
  g.beginPath(); g.roundRect(0, 0, 390, VH, 52); g.clip(); // the glass has round corners; outside them the picture is clear
  g.fillStyle = '#0b0d11'; g.fillRect(0, 0, 390, VH);
  const text = (t, x, y, px, color, { weight = 400, align = 'left' } = {}) => { font(px, weight); g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillText(t, x, y); };
  // status bar: the time, camera, signal, wi-fi and a battery on charge
  text('20:15', 62, 35, 17, '#fff', { weight: 600, align: 'center' });
  g.fillStyle = '#000'; g.beginPath(); g.roundRect(137, 12, 116, 34, 17); g.fill(); g.fillStyle = '#10182a'; g.beginPath(); g.arc(234, 29, 6, 0, 7); g.fill(); g.fillStyle = '#27406e'; g.beginPath(); g.arc(235, 28, 2.2, 0, 7); g.fill();
  g.fillStyle = '#fff'; for (let i = 0; i < 4; i++) { g.beginPath(); g.roundRect(292 + i * 5, 34 - (4 + i * 2.6), 3.4, 4 + i * 2.6, 1); g.fill(); }
  g.strokeStyle = '#fff'; g.lineWidth = 2.1; g.lineCap = 'round'; for (const r of [4.5, 8.5, 12.5]) { g.beginPath(); g.arc(325, 35, r, -Math.PI * 0.75, -Math.PI * 0.25); g.stroke(); } g.beginPath(); g.arc(325, 34, 1.6, 0, 7); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 1.2; g.beginPath(); g.roundRect(342, 22, 26, 13, 4); g.stroke(); g.fillStyle = '#35d063'; g.beginPath(); g.roundRect(344, 24, 17, 9, 2.4); g.fill(); g.fillStyle = 'rgba(255,255,255,.45)'; g.beginPath(); g.roundRect(369.5, 26.5, 1.8, 4, 1); g.fill();
  // header: back, Jo, and whose phone this is
  g.fillStyle = '#15181e'; g.fillRect(0, 54, 390, 104); g.fillStyle = 'rgba(255,255,255,.09)'; g.fillRect(0, 157.4, 390, 0.6);
  g.strokeStyle = '#4b9bff'; g.lineWidth = 2.6; g.lineJoin = 'round'; g.beginPath(); g.moveTo(27, 88); g.lineTo(18, 98); g.lineTo(27, 108); g.stroke();
  const av = g.createLinearGradient(0, 64, 0, 112); av.addColorStop(0, '#f0a35e'); av.addColorStop(1, '#c4556b'); g.fillStyle = av; g.beginPath(); g.arc(195, 89, 24, 0, 7); g.fill();
  text('J', 195, 97.5, 24, '#fff', { weight: 600, align: 'center' }); text('Jo', 195, 133, 15, '#fff', { weight: 600, align: 'center' }); text('M. Vale · Messages', 195, 149, 11, '#9aa1ac', { align: 'center' });
  g.strokeStyle = '#4b9bff'; g.lineWidth = 2.2; g.beginPath(); g.roundRect(340, 90, 20, 15, 4); g.stroke(); g.beginPath(); g.moveTo(361, 95.5); g.lineTo(368, 91.5); g.lineTo(368, 103.5); g.lineTo(361, 99.5); g.stroke();
  // the conversation
  const bubble = (x, y, bw, bh, fill, mine) => {
    g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, bw, bh, 21); g.fill();
    const ex = mine ? x + bw : x, d = mine ? 1 : -1, by = y + bh; g.beginPath(); g.moveTo(ex - d * 20, by); g.quadraticCurveTo(ex - d * 2, by, ex + d * 6, by + 1); g.quadraticCurveTo(ex - d * 1, by - 5, ex, by - 20); g.closePath(); g.fill();
  };
  text('Today 18:42', 195, 188, 12.5, '#8b929d', { weight: 600, align: 'center' });
  bubble(17, 202, 292, 134, '#272b33'); ['Have a good flight!!', 'Sit on the RIGHT side so', 'you see the city lights', 'coming into Tokyo xx'].forEach((t, i) => text(t, 34, 232 + i * 28.5, 21.5, '#f4f6f8'));
  const blue = g.createLinearGradient(0, 352, 0, 404); blue.addColorStop(0, '#3d94ff'); blue.addColorStop(1, '#1f74ea'); bubble(172, 352, 201, 50, blue, true); text('Ha. Already on it.', 190, 384, 21.5, '#fff');
  text('Read 18:43', 371, 422, 11.5, '#8b929d', { weight: 600, align: 'right' });
  // the message box and home bar
  const y = VH - 84; g.fillStyle = '#23272f'; g.beginPath(); g.arc(31, y + 19, 17, 0, 7); g.fill(); g.strokeStyle = '#a9b0bb'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(24, y + 19); g.lineTo(38, y + 19); g.moveTo(31, y + 12); g.lineTo(31, y + 26); g.stroke();
  g.strokeStyle = '#363c46'; g.lineWidth = 1.3; g.beginPath(); g.roundRect(59, y, 314, 38, 19); g.stroke(); text('Message', 76, y + 25, 17, '#717884');
  g.strokeStyle = '#8b929d'; g.lineWidth = 2; g.beginPath(); g.roundRect(347, y + 9, 7, 13, 3.5); g.stroke(); g.beginPath(); g.arc(350.5, y + 18, 7, 0.1, Math.PI - 0.1); g.moveTo(350.5, y + 25); g.lineTo(350.5, y + 29); g.stroke();
  g.fillStyle = '#e8eaee'; g.beginPath(); g.roundRect(127, VH - 14, 136, 5, 2.5); g.fill();
  g.restore();
}

// Holding it up. `item` is what showInspect() / takeOut() in main.js take: an object one unit tall and centred, its aspect,
// and the picture the journal shows. While it is up, the handset is gone from its pad (`resting`).
export function createHeldPhone({ map, resting }) {
  const object = new THREE.Group(), hand = new THREE.Group(), body = phoneBody({ held: true }); object.name = 'Held phone'; object.userData.noBatch = true; object.add(hand); hand.add(body);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), new THREE.MeshBasicMaterial({ map, toneMapped: false, depthTest: false, transparent: true })); screen.position.z = 0.0084; screen.renderOrder = 10.3; screen.userData.noBatch = true; body.add(screen);
  body.scale.setScalar(0.94 / H); // a little under one unit, so it stays inside its space as it tilts
  const PIVOT = new THREE.Vector3(0, -0.35, 0), _v = new THREE.Vector3();
  let up = false, at = 0;
  return {
    item: { object, aspect: W / H, image: map.image },
    update(holding, now) {
      if (holding !== up) { up = holding; resting.visible = !holding; at = now; }
      if (!holding) return;
      // up from the table into your hand, then never perfectly still
      const k = 1 - (1 - Math.min(1, (now - at) / 420)) ** 3, t = now / 1000;
      hand.rotation.set(-1.05 * (1 - k) + 0.012 * Math.sin(t * 0.9), 0.35 * (1 - k) + 0.05 + 0.014 * Math.sin(t * 0.7 + 1), -0.12 * (1 - k) - 0.022 + 0.004 * Math.sin(t * 0.8));
      hand.position.copy(PIVOT).sub(_v.copy(PIVOT).applyEuler(hand.rotation)); hand.position.y += -0.45 * (1 - k) + 0.003 * Math.sin(t * 1.1);
    },
  };
}
