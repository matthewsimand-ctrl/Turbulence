// Hyper-realism visual systems: procedural golden-dusk sky dome with drifting clouds,
// physically grounded airport PMREM environment map, sculpted alpine mountain ridges,
// glowing apron floodlight masts, aviation beacons/nav halation sprites, and software-WebGL detection.
import * as THREE from 'three';

export function detectSoftwareGl() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

// Shared soft radial glow texture (cached per colour) for beacons, strobes, nav lights, taxi lights & floodlights
const _glowTexCache = new Map();
function getGlowTexture() {
  if (_glowTexCache.has('base')) return _glowTexCache.get('base');
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.18, 'rgba(255,255,255,0.72)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.18)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  _glowTexCache.set('base', t);
  return t;
}

export function createGlowSprite(color, size = 1.6, opacity = 0.85) {
  const mat = new THREE.SpriteMaterial({
    map: getGlowTexture(),
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const s = new THREE.Sprite(mat);
  s.scale.set(size, size, 1);
  s.raycast = () => {};
  return s;
}

// Soft contact-shadow disc painted on a canvas to ground aircraft wheels and apron props flush on the tarmac
let _contactTex = null;
export function createContactShadow(radiusX, radiusZ, opacity = 0.55) {
  if (!_contactTex) {
    const S = 128;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(S / 2, S / 2, S * 0.06, S / 2, S / 2, S * 0.49);
    grad.addColorStop(0, 'rgba(5,8,12,0.92)');
    grad.addColorStop(0.48, 'rgba(8,12,18,0.52)');
    grad.addColorStop(1, 'rgba(8,12,18,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);
    _contactTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(radiusX * 2, radiusZ * 2),
    new THREE.MeshBasicMaterial({
      map: _contactTex,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );
  m.rotation.x = -Math.PI / 2;
  m.raycast = () => {};
  return m;
}

// Golden-dusk / coastal blue-hour atmospheric sky dome with procedural Mie solar glow,
// layered cirrus clouds drifting over time, and subtle upper-sky stars.
// Keeps bright, legible ambient illumination so every apron vehicle color stays unmistakable.
export function createSkyDome(sunDir) {
  const uniforms = {
    uSunDir: { value: sunDir.clone().normalize() },
    uTime: { value: 0 },
    uAltitude: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    name: 'AtmosphericSkyDome',
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uAltitude;
      varying vec3 vDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        float s = 0.0, a = 0.5;
        mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
        for (int i = 0; i < 4; i++) {
          s += a * vnoise(p);
          p = m * p;
          a *= 0.5;
        }
        return s;
      }

      void main() {
        vec3 dir = normalize(vDir);
        float elev = dir.y;
        float h = clamp(elev, 0.0, 1.0);
        float alt = clamp(uAltitude, 0.0, 1.0);

        // Crisp coastal golden-dusk gradient: deep sapphire zenith -> steel azure -> warm peach-amber horizon
        vec3 zenithCol = mix(vec3(0.09, 0.19, 0.39), vec3(0.04, 0.09, 0.24), alt);
        vec3 midSkyCol = mix(vec3(0.30, 0.48, 0.72), vec3(0.14, 0.28, 0.54), alt);
        vec3 horizonCol = mix(vec3(0.84, 0.74, 0.66), vec3(0.68, 0.60, 0.58), alt);
        vec3 groundCol = vec3(0.18, 0.21, 0.26);

        vec3 col = mix(horizonCol, midSkyCol, smoothstep(0.0, 0.28, h));
        col = mix(col, zenithCol, smoothstep(0.22, 0.85, h));

        // Warm Mie forward scatter around the low dusk sun
        float mu = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunHorizon = pow(mu, 4.0) * (1.0 - smoothstep(0.0, 0.55, h));
        float sunGlow = pow(mu, 24.0);
        float sunDisc = smoothstep(0.9986, 0.9994, mu);
        col += vec3(0.98, 0.58, 0.32) * sunHorizon * 0.55;
        col += vec3(1.0, 0.80, 0.56) * sunGlow * 0.52;
        col += vec3(1.0, 0.95, 0.86) * sunDisc * 2.4;

        // Opposite-side cool lavender-indigo belt of Venus band
        float anti = max(dot(dir, -normalize(uSunDir)), 0.0);
        col = mix(col, vec3(0.34, 0.39, 0.56), pow(anti, 2.0) * (1.0 - smoothstep(0.02, 0.22, h)) * 0.45);

        // Layered high-altitude cirrus/altostratus clouds lit warm underneath by the low sun
        if (elev > 0.015) {
          vec2 cuv = dir.xz / (elev + 0.16) * 1.15;
          vec2 drift = vec2(uTime * 0.008, uTime * 0.003);
          float c1 = fbm(cuv * 1.3 + drift);
          float c2 = fbm(cuv * 2.9 - drift * 0.6 + vec2(3.1, 1.7));
          float cloudMask = smoothstep(0.47, 0.82, c1 * 0.72 + c2 * 0.28);
          float fade = smoothstep(0.015, 0.18, elev) * (1.0 - smoothstep(0.75, 0.98, elev) * 0.35);
          vec3 cShadow = mix(vec3(0.32, 0.39, 0.54), vec3(0.55, 0.58, 0.68), smoothstep(0.0, 0.5, h));
          vec3 cLit = mix(vec3(1.0, 0.78, 0.58), vec3(0.96, 0.92, 0.88), smoothstep(0.15, 0.65, h));
          vec3 cloudCol = mix(cShadow, cLit, smoothstep(0.12, 0.85, pow(mu, 1.3) * 0.8 + (1.0 - c2) * 0.55));
          col = mix(col, cloudCol, cloudMask * fade * 0.62);
        }

        // Subtle crisp high-altitude stars emerging near zenith
        if (elev > 0.18) {
          vec2 suv = floor(dir.xz / max(elev, 0.2) * 160.0);
          float sr = hash21(suv);
          if (sr > 0.9965) {
            float twinkle = 0.7 + 0.3 * sin(uTime * 2.4 + sr * 120.0);
            col += vec3(0.92, 0.95, 1.0) * smoothstep(0.18, 0.65, elev) * twinkle * (0.45 + 0.55 * alt);
          }
        }

        // Below horizon blends smoothly to dark apron slate
        col = mix(groundCol, col, smoothstep(-0.08, 0.015, elev));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(230, 40, 24), mat);
  mesh.name = 'Sky dome';
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  mesh.userData.noBatch = true;
  return {
    mesh,
    setTime(t) { uniforms.uTime.value = t; },
    setAltitude(alt) { uniforms.uAltitude.value = alt; },
    setScale(r) { mesh.scale.setScalar(r / 230); },
  };
}

// Custom procedural environment map captured via PMREMGenerator from a miniature sky/apron/softbox dome,
// so aircraft paint, chrome oleo struts, cockpit glazing, inlet lips, and wet tarmac reflect dusk light & terminal glow.
export function createAirportPMREM(renderer, sunDir) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envScene = new THREE.Scene();

  // Mirror of sky dome colors so reflections match the exact sky outside
  const sky = createSkyDome(sunDir);
  sky.mesh.scale.setScalar(0.12);
  envScene.add(sky.mesh);

  // Dark slate apron floor disc below
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(24, 32),
    new THREE.MeshBasicMaterial({ color: '#2b323d' }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -2.2;
  envScene.add(floor);

  // Bright warm solar softbox disc + terminal/apron floodlight strips for elongated specular reflections on fuselage & chrome
  const sunBox = new THREE.Mesh(
    new THREE.SphereGeometry(2.6, 16, 12),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(3.6, 2.5, 1.6) }),
  );
  sunBox.position.copy(sunDir).normalize().multiplyScalar(18);
  envScene.add(sunBox);

  const stripConfigs = [
    { pos: [14, 4.5, 0], size: [0.4, 2.5, 18], color: new THREE.Color(1.4, 1.5, 1.7) }, // terminal curtain wall reflection
    { pos: [-10, 9.5, -6], size: [2.2, 0.4, 10], color: new THREE.Color(1.8, 1.6, 1.25) }, // apron high-mast bank 1
    { pos: [-10, 9.5, 8], size: [2.2, 0.4, 10], color: new THREE.Color(1.5, 1.65, 1.95) }, // apron high-mast bank 2
    { pos: [0, 12, 0], size: [12, 0.3, 12], color: new THREE.Color(0.65, 0.8, 1.05) }, // cool sky bounce panel
  ];
  for (const cfg of stripConfigs) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(...cfg.size), new THREE.MeshBasicMaterial({ color: cfg.color }));
    p.position.set(...cfg.pos);
    envScene.add(p);
  }

  const rt = pmrem.fromScene(envScene, 0.03);
  pmrem.dispose();
  sky.mesh.geometry.dispose();
  sky.mesh.material.dispose();
  return rt.texture;
}

// Sculpted alpine mountain ring replacing low-poly 5-sided cones: two layered ridges with vertex-shaded
// granite rock, shadowed indigo valleys, and warm dusk-lit snow caps blending into the horizon.
export function createMountainRange(apronY) {
  const group = new THREE.Group();
  group.name = 'Mountain';
  group.userData.takeoffHide = true;
  group.userData.noBatch = true;

  const ridge = (innerR, outerR, baseH, peakH, segs, rings, seed, colors) => {
    const geo = new THREE.BufferGeometry();
    const pos = [];
    const col = [];
    const idx = [];
    const cLow = new THREE.Color(colors.low);
    const cMid = new THREE.Color(colors.mid);
    const cHigh = new THREE.Color(colors.high);
    const tmp = new THREE.Color();

    const hash = n => { const s = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453123; return s - Math.floor(s); };
    const profile = a => {
      const n1 = Math.abs(Math.sin(a * 5.0 + seed));
      const n2 = Math.abs(Math.sin(a * 11.0 + seed * 1.7 + 1.2)) * 0.55;
      const n3 = Math.abs(Math.sin(a * 23.0 + seed * 2.9 + 2.1)) * 0.25;
      const sharp = Math.pow((n1 * 0.58 + n2 * 0.28 + n3 * 0.14), 1.35);
      return baseH + sharp * peakH;
    };

    for (let r = 0; r <= rings; r++) {
      const v = r / rings;
      const rad = THREE.MathUtils.lerp(innerR, outerR, v);
      const ridgeEnv = Math.sin(v * Math.PI);
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const a = u * Math.PI * 2;
        const pH = profile(a);
        const micro = (hash(i * 19 + r * 73) - 0.5) * 4.5 * ridgeEnv;
        const y = r === 0 || r === rings ? apronY - 1.5 : apronY - 1 + pH * Math.pow(ridgeEnv, 0.72) + micro;
        pos.push(Math.cos(a) * rad, y, Math.sin(a) * rad);
        const t = THREE.MathUtils.clamp((y - apronY) / (baseH + peakH * 0.9), 0, 1);
        // Subtle warm golden light bias on the western (-X) sun-facing slopes
        const sunFace = Math.max(0, -Math.cos(a) * 0.72 - Math.sin(a) * 0.22);
        if (t < 0.62) tmp.copy(cLow).lerp(cMid, t / 0.62);
        else tmp.copy(cMid).lerp(cHigh, (t - 0.62) / 0.38);
        if (t > 0.45 && sunFace > 0.05) tmp.lerp(new THREE.Color('#f4c89b'), sunFace * 0.28 * t);
        col.push(tmp.r, tmp.g, tmp.b);
      }
    }
    const stride = segs + 1;
    for (let r = 0; r < rings; r++) {
      for (let i = 0; i < segs; i++) {
        const a = r * stride + i, b = a + 1, c = a + stride, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    const m = new THREE.Mesh(geo, mat);
    m.name = 'Mountain';
    m.raycast = () => {};
    return m;
  };

  group.add(ridge(165, 194, 5, 32, 140, 4, 2.3, { low: '#43536b', mid: '#5a6b84', high: '#8e9eb4' }));
  group.add(ridge(200, 232, 10, 46, 160, 4, 7.1, { low: '#53627a', mid: '#7888a0', high: '#e8ddd2' }));
  return group;
}

// Apron lighting infrastructure: galvanized high-mast floodlight towers with LED heads + soft glow sprites,
// glowing blue taxiway edge lights along the far apron, and glowing amber stand edge markers.
export function createApronLightingRig(world, apronY, acX) {
  const poleMat = new THREE.MeshStandardMaterial({ color: '#6b737c', roughness: 0.42, metalness: 0.72 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#2b3036', roughness: 0.5, metalness: 0.6 });
  const baseMat = new THREE.MeshStandardMaterial({ color: '#9c927d', roughness: 0.85, metalness: 0.05 });
  const ledWarm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.32, 1.08), toneMapped: false });
  const ledCool = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.25, 1.38, 1.62), toneMapped: false });

  const makeMast = (x, z, rotY, isWarm = true) => {
    const g = new THREE.Group();
    g.name = 'Apron floodlight mast';
    g.position.set(x, apronY, z);
    g.rotation.y = rotY;
    // concrete plinth with yellow/black base bumper
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.9, 12), baseMat);
    plinth.position.y = 0.45;
    plinth.castShadow = true;
    g.add(plinth);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.22, 12), new THREE.MeshStandardMaterial({ color: '#e2b22a', roughness: 0.5 }));
    band.position.y = 0.72;
    g.add(band);
    // tapered galvanized mast
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.24, 13.5, 12), poleMat);
    pole.position.y = 7.65;
    pole.castShadow = true;
    g.add(pole);
    // crossarm & luminaire heads
    const bar = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.16, 0.24), darkMat);
    bar.position.set(0, 14.3, 0);
    g.add(bar);
    for (const dx of [-1.2, -0.4, 0.4, 1.2]) {
      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.26, 0.46), darkMat);
      hood.position.set(dx, 14.42, 0.22);
      hood.rotation.x = 0.52;
      g.add(hood);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.22), isWarm ? ledWarm : ledCool);
      face.position.set(dx, 14.34, 0.45);
      face.rotation.x = 0.52;
      g.add(face);
    }
    const halo = createGlowSprite(isWarm ? '#ffe2b0' : '#d8e8ff', 5.2, 0.28);
    halo.position.set(0, 14.2, 0.9);
    g.add(halo);
    // Subtle ground light pool directly on the apron under the mast
    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(22, 22),
      new THREE.MeshBasicMaterial({
        map: getGlowTexture(),
        color: isWarm ? '#ffdca4' : '#cfe2ff',
        transparent: true,
        opacity: 0.08,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0, 0.015, 6.5);
    pool.raycast = () => {};
    pool.userData.noSettle = true;
    g.add(pool);
    world.add(g);
    return g;
  };

  // Floodlight masts flanking Gate 03 and along the concourse apron
  makeMast(acX - 18, -32, Math.PI * 0.18, true);
  makeMast(acX - 18, 28, Math.PI * 0.82, false);
  makeMast(-22, -74, Math.PI * 0.5, true);
  makeMast(-22, 72, Math.PI * 0.5, true);

  // Taxiway blue edge lights visible from Gate 03 & aircraft windows
  const bluePositions = [];
  for (let z = -120; z <= 120; z += 12) {
    bluePositions.push([-39, apronY + 0.18, z], [-21, apronY + 0.18, z]);
  }
  const blueBulbGeo = new THREE.CylinderGeometry(0.08, 0.1, 0.24, 8);
  const blueBulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.28, 0.62, 1.55), toneMapped: false });
  const blueInst = new THREE.InstancedMesh(blueBulbGeo, blueBulbMat, bluePositions.length);
  blueInst.name = 'Taxiway edge lights';
  const dummy = new THREE.Object3D();
  bluePositions.forEach(([x, y, z], i) => { dummy.position.set(x, y, z); dummy.updateMatrix(); blueInst.setMatrixAt(i, dummy.matrix); });
  blueInst.instanceMatrix.needsUpdate = true;
  blueInst.computeBoundingSphere();
  blueInst.raycast = () => {};
  world.add(blueInst);

  // Runway glowing white edge lights visible across the airfield from the windows
  const rwPositions = [];
  for (let z = -180; z <= 180; z += 18) {
    rwPositions.push([-127, apronY + 0.24, z], [-173, apronY + 0.24, z]);
  }
  const rwMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.4, 1.18), toneMapped: false });
  const rwInst = new THREE.InstancedMesh(blueBulbGeo, rwMat, rwPositions.length);
  rwInst.name = 'Runway edge lights';
  rwPositions.forEach(([x, y, z], i) => { dummy.position.set(x, y, z); dummy.updateMatrix(); rwInst.setMatrixAt(i, dummy.matrix); });
  rwInst.instanceMatrix.needsUpdate = true;
  rwInst.computeBoundingSphere();
  rwInst.raycast = () => {};
  world.add(rwInst);
}
