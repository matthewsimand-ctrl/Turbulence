// Puzzle 6 in the cabin: the dropped oxygen masks (27 sets, instanced), the marks inked inside seven of their doors, the
// floor lights that run aft to the exits until the puzzle turns them round, and the card on the floor by 5D.
// Everything is built at load and hidden, so nothing is compiled during play. Rules: story/braceCard.js.
import * as THREE from 'three';
import { DOORS, drawMark } from './braceCard.js';

const BLOCKS = { AB: [-3.02, 2], CDE: [0, 3], FG: [3.02, 2] }; // seat block: centre x, masks

export function createBraceScene({ kit, rowZ, rows, floorPath, cx, binY }) {
  const { material, canvasTexture, cylinder, box, add } = kit;
  const root = new THREE.Group(); root.name = 'Puzzle 6'; root.userData.noBatch = true; root.visible = false; add(root);
  const own = o => { o.userData.noBatch = true; return o; };

  // --- masks ---
  const sets = [], masks = [];
  for (const row of rows) for (const [block, [x, n]] of Object.entries(BLOCKS)) {
    const mark = Object.keys(DOORS).find(m => DOORS[m][0] === row && DOORS[m][1] === block) || null;
    const z = rowZ(row) - 0.36, s = { row, block, x: cx + x, z, mark, pull: 0, pullTo: 0, phase: row * 1.7 + x };
    sets.push(s); for (let i = 0; i < n; i++) masks.push({ s, dx: (i - (n - 1) / 2) * 0.3, len: 0.44 + 0.05 * ((row * 3 + i * 5) % 4), ph: row * 2.1 + i * 1.3 + x });
  }
  const cupGeo = new THREE.CylinderGeometry(0.036, 0.05, 0.075, 16, 1, true), bagGeo = new THREE.CapsuleGeometry(0.03, 0.07, 4, 10), tubeGeo = new THREE.CylinderGeometry(0.0035, 0.0035, 1, 6).translate(0, -0.5, 0);
  const cupMat = material('#f2c21f', 0.5, 0, '#6a4c00', 0.35); cupMat.side = THREE.DoubleSide;
  const bagMat = new THREE.MeshStandardMaterial({ color: '#e8eef0', roughness: 0.25, transparent: true, opacity: 0.55 });
  const inst = (geo, mat, n, name) => { const m = own(new THREE.InstancedMesh(geo, mat, n)); m.name = name; m.frustumCulled = false; m.raycast = () => {}; root.add(m); return m; };
  const cups = inst(cupGeo, cupMat, masks.length, 'Oxygen masks'), bags = inst(bagGeo, bagMat, masks.length, 'Oxygen bags'), tubes = inst(tubeGeo, material('#dfe5e4', 0.4, 0), masks.length, 'Oxygen tubes');
  // the open doors: a dark recess in the unit, and a flap hanging on the aisle side
  const doors = [];
  for (const s of sets) for (const side of s.block === 'CDE' ? [-1, 1] : [s.block === 'AB' ? 1 : -1]) doors.push({ s, x: s.x + side * (s.block === 'CDE' ? 0.44 : 0.4), side });
  const flapGeo = new THREE.BoxGeometry(0.008, 0.19, 0.27).translate(0, -0.095, 0), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const flaps = inst(flapGeo, material('#e9e7e0', 0.6, 0), doors.length, 'Mask doors'), wells = inst(new THREE.BoxGeometry(1, 0.012, 0.25), material('#15181c', 0.9, 0), sets.length, 'Mask compartments');
  doors.forEach((d, i) => { m4.compose(v.set(d.x, binY - 0.012, d.s.z), q.setFromEuler(e.set(0, 0, d.side * 0.16)), one); flaps.setMatrixAt(i, m4); });
  sets.forEach((s, i) => { m4.makeScale(s.block === 'CDE' ? 0.82 : 0.6, 1, 1).setPosition(s.x, binY - 0.004, s.z); wells.setMatrixAt(i, m4); });
  // the marks, in blue ink, on the aisle face of their doors
  for (const d of doors) if (d.s.mark) {
    const tex = canvasTexture((g, w, h) => { g.fillStyle = '#eceae3'; g.fillRect(0, 0, w, h); g.strokeStyle = g.fillStyle = '#1f3a8f'; g.lineWidth = 4.6; g.lineJoin = 'round'; g.translate(w / 2, h / 2); g.rotate(0.03); g.scale(2, 2); drawMark(g, d.s.mark); }, 256, 180);
    const p = own(new THREE.Mesh(new THREE.PlaneGeometry(0.262, 0.184), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.28 })));
    p.name = `Mask door mark ${d.s.mark}`; p.position.set(d.x + d.side * 0.0205, binY - 0.107, d.s.z); p.rotation.set(0, d.side * Math.PI / 2, 0); p.rotation.order = 'ZYX'; p.rotation.z = d.side * 0.16; p.raycast = () => {}; root.add(p);
  }
  // one simple box to aim at per set
  for (const s of sets) {
    const b = own(new THREE.Mesh(new THREE.BoxGeometry(s.block === 'CDE' ? 1.0 : 0.86, 0.74, 0.3), new THREE.MeshBasicMaterial({ visible: false })));
    b.name = `Masks ${s.row}${s.block}`; b.position.set(s.x, binY - 0.36, s.z); b.userData.kind = 'mask'; b.userData.set = s; b.userData.label = s.mark ? 'Pull the masks under the marked door' : 'Look at the masks'; root.add(b); s.hit = b;
  }
  const dn = new THREE.Vector3();
  function hang(t, sway) {
    masks.forEach((m, i) => {
      const s = m.s, a = sway * Math.sin(t * 2.7 + m.ph) + 0.012 * Math.sin(t * 1.3 + m.ph), b = sway * 0.7 * Math.sin(t * 2.2 + m.ph * 2);
      const len = m.len + s.pull * 0.13, top = binY - 0.02;
      q.setFromEuler(e.set(b, 0, a)); v.set(s.x + m.dx, top, s.z);
      tubes.setMatrixAt(i, m4.compose(v, q, one.set(1, len, 1)));
      dn.set(0, -len, 0).applyQuaternion(q); one.set(1, 1, 1);
      cups.setMatrixAt(i, m4.compose(v.set(s.x + m.dx + dn.x, top + dn.y, s.z + dn.z), q, one));
      dn.multiplyScalar((len + 0.1) / len); bags.setMatrixAt(i, m4.compose(v.set(s.x + m.dx + dn.x, top + dn.y, s.z + dn.z), q, one));
    });
    for (const x of [cups, bags, tubes]) x.instanceMatrix.needsUpdate = true;
  }
  hang(0, 0);

  // --- floor lights: small lamps along both aisles, forward through the Business doorways and in to the foot of the stairs ---
  const lampMat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, dir: { value: -1 }, reach: { value: 1 }, level: { value: 0 } }, toneMapped: false,
    vertexShader: 'attribute float along; varying float vS; void main() { vS = along; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    // vS runs from 0 at the back of the cabin to 1 at the stairs; the bright beads travel towards dir and stop at reach
    fragmentShader: `varying float vS; uniform float time, dir, reach, level;
      void main() { float p = fract(vS * 9.0 - dir * time * 0.8); p = dir > 0.0 ? p : 1.0 - p; float bead = pow(p, 5.0);
        float lit = level * (1.0 - smoothstep(reach - 0.02, reach + 0.005, vS)); gl_FragColor = vec4(mix(vec3(0.05, 0.09, 0.07), vec3(0.62, 1.0, 0.72), lit * (0.12 + 1.1 * bead)), 1.0); }`,
  });
  const spots = [];
  for (const side of [-1, 1]) for (const off of [-0.52, 0.52]) { // two lines of lamps, one along each edge of the aisle
    const mid = floorPath(side).map(([x, z]) => new THREE.Vector2(side * x, z)), n = mid.length;
    // each line keeps its distance from the middle of the path: closer in where the way is narrow, and square to the turns
    const path = mid.map((p, i) => {
      const a = mid[Math.max(0, i - 1)], b = mid[Math.min(n - 1, i + 1)], t = b.clone().sub(a).normalize(), w = Math.abs(p.x) > 1.6 ? off : off * 0.55;
      return new THREE.Vector2(p.x - t.y * w, p.y + t.x * w);
    });
    const legs = path.slice(1).map((p, i) => p.distanceTo(path[i])), len = legs.reduce((a, b) => a + b);
    for (let d = 0.2; d < len; d += 0.42) { let r = d, i = 0; while (r > legs[i]) r -= legs[i++]; const p = path[i].clone().lerp(path[i + 1], r / legs[i]), t = path[i + 1].clone().sub(path[i]); spots.push([cx + p.x, p.y, d / len, Math.atan2(t.x, t.y)]); }
  }
  const lampGeo = new THREE.BoxGeometry(0.04, 0.012, 0.16); lampGeo.setAttribute('along', new THREE.InstancedBufferAttribute(new Float32Array(spots.map(s => s[2])), 1));
  const lamps = inst(lampGeo, lampMat, spots.length, 'Emergency floor lights');
  spots.forEach(([x, z, , ry], i) => { m4.compose(v.set(x, 0.022, z), q.setFromEuler(e.set(0, ry, 0)), one); lamps.setMatrixAt(i, m4); });

  // things thrown about by the turbulence: paper cups, no colliders
  const cupG = new THREE.CylinderGeometry(0.036, 0.027, 0.09, 12, 1, true), white = material('#f0eee8', 0.8, 0); white.side = THREE.DoubleSide;
  const litter = inst(cupG, white, 12, 'Spilled cups');
  for (let i = 0; i < 12; i++) { const side = i % 2 ? 1 : -1; m4.compose(v.set(cx + side * (1.55 + (i * 37 % 10) * 0.06), 0.045, -1.4 + i * 1.12 + (i > 3 ? 1 : 0)), q.setFromEuler(e.set(Math.PI / 2, 0, i * 1.9)), one); litter.setMatrixAt(i, m4); }

  let sway = 0;
  return {
    root, sets, lamps: lampMat.uniforms,
    shake(a) { sway = Math.max(sway, a); },
    lights(dir, reach = 1, level = 1) { lampMat.uniforms.dir.value = dir; lampMat.uniforms.reach.value = reach; lampMat.uniforms.level.value = level; },
    pulled(mark, on) { for (const s of sets) if (!mark || s.mark === mark) s.pullTo = on ? 1 : 0; },
    update(dt, now, near) {
      if (!root.visible) return;
      lampMat.uniforms.time.value = (now / 1000) % 1000;
      sway *= Math.exp(-dt * 0.45); let moving = false;
      for (const s of sets) if (Math.abs(s.pullTo - s.pull) > 0.002) { s.pull += (s.pullTo - s.pull) * (1 - Math.exp(-dt * 9)); moving = true; }
      if (near || moving) hang(now / 1000, sway);
    },
  };
}
