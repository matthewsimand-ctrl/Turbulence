// The picture: the scene is drawn once into an anti-aliased HDR image, soft contact shadows (ambient occlusion) are
// worked out from its depth at half resolution, and one last pass puts them together. The scene is
// never drawn a second time for the effects, so they cost the same however busy the room is.
import * as THREE from 'three';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export function createView({ renderer, scene, camera }) {
  const size = new THREE.Vector2(), rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  // Same colours as drawing straight to the screen: each material tone maps itself, so edges are smoothed on the finished
  // colours (no jagged lamps) and signs that opt out of tone mapping stay as painted.
  rt.isXRRenderTarget = true; rt.texture.colorSpace = THREE.SRGBColorSpace;
  rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  const gtao = new GTAOPass(scene, camera, 4, 4, { depthTexture: rt.depthTexture });
  gtao.output = GTAOPass.OUTPUT.Off; // it only works out the shadows; the final pass applies them
  gtao.updateGtaoMaterial({ radius: 0.36, distanceExponent: 1.5, thickness: 0.7, distanceFallOff: 1, scale: 1.15, samples: 9 });
  gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 8 });
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.1, 0.35, 0.97); // only strong lights carry a halo, never white cabin panels
  const finalMat = new THREE.ShaderMaterial({
    name: 'Final picture', depthTest: false, depthWrite: false, defines: { AO: 1 },
    uniforms: { tScene: { value: rt.texture }, tAO: { value: gtao.gtaoMap }, tDepth: { value: rt.depthTexture }, aoStrength: { value: 0.75 }, nearFar: { value: new THREE.Vector2() } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      varying vec2 vUv; uniform sampler2D tScene, tAO; uniform highp sampler2D tDepth; uniform float aoStrength; uniform vec2 nearFar;
      float hash(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
      float dist(float d) { return nearFar.x * nearFar.y / (nearFar.y - d * (nearFar.y - nearFar.x)); }
      void main() {
        vec3 c = texture2D(tScene, vUv).rgb;
        #ifdef AO
          // the shadows are half the size of the picture: take the neighbours at this pixel's own depth, so none leaks past an edge
          vec2 px = 1.0 / vec2(textureSize(tAO, 0)); float z = dist(texture2D(tDepth, vUv).r), sum = 0.0, w = 0.0;
          for (int i = 0; i < 4; i++) {
            vec2 uv = vUv + (vec2(float(i & 1), float(i >> 1)) - 0.5) * px;
            float k = 1.0 / (0.004 + abs(dist(texture2D(tDepth, uv).r) - z) / z); sum += texture2D(tAO, uv).r * k; w += k;
          }
          float ao = mix(1.0, sum / w, aoStrength);
          // bright things (lamps, screens, sky) light their own corners, and shade in warm rooms is warm rather than grey
          ao = mix(ao, 1.0, smoothstep(0.9, 1.0, max(c.r, max(c.g, c.b))));
          c *= pow(vec3(ao), vec3(0.94, 1.0, 1.06) / 2.2); // the picture is already in screen (gamma) space
        #endif
        vec2 q = vUv - 0.5; c *= 1.0 - 0.1 * smoothstep(0.18, 0.62, dot(q, q) * 1.35);
        gl_FragColor = vec4(c, 1.0);
        gl_FragColor.rgb += (hash(gl_FragCoord.xy) - 0.5) / 255.0; // hides banding on the large pale panels
      }`,
  });
  const quad = new FullScreenQuad(finalMat);
  const view = {
    target: rt, gtao, bloom, on: true,
    set({ on, ao, glow, samples = 4 }) {
      view.on = on; gtao.enabled = ao; bloom.enabled = glow;
      if (rt.samples !== samples) { rt.samples = samples; rt.dispose(); }
      if (!!finalMat.defines.AO !== ao) { if (ao) finalMat.defines.AO = 1; else delete finalMat.defines.AO; finalMat.needsUpdate = true; }
      view.resize();
    },
    resize() {
      if (!view.on) return;
      renderer.getDrawingBufferSize(size); const hw = Math.ceil(size.x / 2), hh = Math.ceil(size.y / 2);
      rt.setSize(size.x, size.y); if (gtao.enabled) gtao.setSize(hw, hh); if (bloom.enabled) bloom.setSize(hw, hh);
    },
    render() {
      if (!view.on) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
      renderer.setRenderTarget(rt); renderer.render(scene, camera);
      if (gtao.enabled) gtao.render(renderer, null, rt);
      if (bloom.enabled) bloom.render(renderer, null, rt, 0, false);
      finalMat.uniforms.nearFar.value.set(camera.near, camera.far);
      renderer.setRenderTarget(null); quad.render(renderer);
    },
  };
  return view;
}
