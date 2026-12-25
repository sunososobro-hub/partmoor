/* partmoor 0.4.0 rain | Apache-2.0 | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Rain around the camera in one draw call. The drops never have to be moved by the processor: the graphics card wraps them around the player.
 * Needs three.js from the game; nothing is imported here. */

const RAIN_DEFAULTS = {
  drops: 1400,
  box: [30, 16, 30],    // metres around the camera that hold the drops
  speed: 11,            // metres per second
  length: .42,          // metres of one streak
  hole: [1.2, 2.6],     // no drops closer than this to the eye, all of them from there on: a streak on the lens looks like a scratch
  color: '#d1dee0', alpha: .34,
};

/**
 * @returns {{object, update(dt, camera, {amount, wind, inside}), destroy()}}
 *   amount 0..1 = none to all drops, wind = [x, z] metres per second, inside(true) hides it (a cabin draws its own weather)
 */
function createRain(THREE, opts = {}) {
  const o = { ...RAIN_DEFAULTS, ...opts }, n = o.drops, p = new Float32Array(n * 6), e = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { const a = [Math.random(), Math.random(), Math.random()], order = i / n; p.set(a, i * 6); p.set(a, i * 6 + 3); e.set([0, order, 1, order], i * 4); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('streak', new THREE.BufferAttribute(e, 2));
  const u = { uFall: { value: new THREE.Vector3() }, uEye: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(...o.box) }, uLean: { value: new THREE.Vector3(0, 1, 0) }, uAmount: { value: 1 }, uColor: { value: new THREE.Color(o.color) }, uAlpha: { value: o.alpha } };
  const half = Math.min(o.box[0], o.box[2]) / 2, encode = THREE.ShaderChunk.colorspace_fragment ? 'colorspace_fragment' : 'encodings_fragment', num = v => Number(v).toFixed(3);
  const object = new THREE.LineSegments(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false,
    vertexShader: `attribute vec2 streak; uniform vec3 uFall,uEye,uBox,uLean; uniform float uAmount; varying float vA;
      void main(){ vec3 q=position*uBox+uFall*(1.+.25*fract(position.x*91.7)), o=uEye-uBox*.5; q=o+mod(q-o,uBox); float d=distance(q,uEye);
        vA=smoothstep(${num(o.hole[0])},${num(o.hole[1])},d)*(1.-smoothstep(${num(half * .6)},${num(half)},length(q.xz-uEye.xz)))*(1.-streak.x*.7)*step(streak.y,uAmount);
        q+=uLean*streak.x*${num(o.length)}; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`,
    fragmentShader: `uniform vec3 uColor; uniform float uAlpha; varying float vA; void main(){ if(vA<=0.) discard; gl_FragColor=vec4(uColor,vA*uAlpha);
      #include <${encode}>
    }` }));
  object.frustumCulled = false; object.renderOrder = 4; object.matrixAutoUpdate = false;
  // keep the numbers small enough for a phone's graphics card; every ten minutes or so the drops change places for one frame, which nobody sees in rain
  const fold = (v, size) => v % (size * 500);
  return {
    object,
    update(dt, camera, { amount = 1, wind = [0, 0], inside = false } = {}) {
      object.visible = amount > 0 && !inside; const f = u.uFall.value;
      f.set(fold(f.x + wind[0] * dt, o.box[0]), fold(f.y - o.speed * dt, o.box[1]), fold(f.z + wind[1] * dt, o.box[2]));
      u.uLean.value.set(-wind[0], o.speed, -wind[1]).normalize(); u.uAmount.value = amount; u.uEye.value.setFromMatrixPosition(camera.matrixWorld);
    },
    destroy() { object.parent?.remove(object); g.dispose(); object.material.dispose(); },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { RAIN_DEFAULTS, createRain });
P.parts.rain = '0.4.0';
})();
