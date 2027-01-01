/* partmoor 0.62.0 rain | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Rain around the camera in one draw call. The drops never have to be moved by the processor: the graphics card wraps them around the player.
 * Needs three.js from the game; nothing is imported here. With `TSL` (three/tsl, three.js r180 or newer) it runs on WebGPURenderer, without it on WebGLRenderer. */

const RAIN_DEFAULTS = {
  drops: 1400,
  box: [30, 16, 30],    // metres around the camera that hold the drops
  speed: 11,            // metres per second
  length: .42,          // metres of one streak
  hole: [1.2, 2.6],     // no drops closer than this to the eye, all of them from there on: a streak on the lens looks like a scratch
  color: '#d1dee0', alpha: .34,
};

/** The same drops for WebGPURenderer (WebGPU and its WebGL 2 fallback). All sums are from the eye, so they stay exact far from the middle of a large map. */
function rainNodes(THREE, TSL, o) {
  const { renderGroup, attribute, positionGeometry, positionLocal, cameraProjectionMatrix, cameraViewMatrix, varying, vec3, vec4, float, fract, floor, length, smoothstep, step } = TSL, half = Math.min(o.box[0], o.box[2]) / 2;
  const uniform = v => TSL.uniform(v).setGroup(renderGroup), u = { uFall: uniform(new THREE.Vector3()), uEye: uniform(new THREE.Vector3()), uLean: uniform(new THREE.Vector3(0, 1, 0)), uAmount: uniform(1), uColor: uniform(new THREE.Color(o.color)), uAlpha: uniform(o.alpha) };
  const streak = attribute('streak', 'vec2'), box = vec3(...o.box), way = positionGeometry.mul(box).add(u.uFall.mul(fract(positionGeometry.x.mul(91.7)).mul(.25).add(1))).sub(u.uEye).add(box.mul(.5));
  const top = way.sub(box.mul(floor(way.div(box)))).sub(box.mul(.5)).toVar(), on = step(streak.y, u.uAmount);
  const seen = varying(smoothstep(o.hole[0], o.hole[1], length(top)).mul(float(1).sub(smoothstep(half * .6, half, length(top.xz)))).mul(float(1).sub(streak.x.mul(.7))));
  const m = new THREE.LineBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  m.positionNode = top.add(u.uLean.mul(streak.x.mul(o.length)));
  // the turn of the camera only, never its place; a drop that is not wanted has both ends outside the picture
  m.vertexNode = on.greaterThan(.5).select(cameraProjectionMatrix.mul(vec4(cameraViewMatrix.mul(vec4(positionLocal, 0)).xyz, 1)), vec4(2, 2, 2, 1));
  m.colorNode = u.uColor; m.opacityNode = seen.mul(u.uAlpha);
  return { u, material: m };
}

/**
 * @param {object} opts  RAIN_DEFAULTS, and
 *   TSL   three/tsl, for WebGPURenderer (then THREE is three/webgpu). Everything else stays the same; what comes back also has `uniforms`: uColor and uAlpha may be
 *         changed while it rains (there the colour is light like any other, so at night it wants a darker one)
 * @returns {{object, update(dt, camera, {amount, wind, inside}), destroy()}}
 *   amount 0..1 = none to all drops, wind = [x, z] metres per second, inside(true) hides it (a cabin draws its own weather)
 */
function createRain(THREE, opts = {}) {
  const o = { ...RAIN_DEFAULTS, ...opts }, n = o.drops, p = new Float32Array(n * 6), e = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { const a = [Math.random(), Math.random(), Math.random()], order = i / n; p.set(a, i * 6); p.set(a, i * 6 + 3); e.set([0, order, 1, order], i * 4); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('streak', new THREE.BufferAttribute(e, 2));
  const nodes = o.TSL ? rainNodes(THREE, o.TSL, o) : null;
  const u = nodes ? nodes.u : { uFall: { value: new THREE.Vector3() }, uEye: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(...o.box) }, uLean: { value: new THREE.Vector3(0, 1, 0) }, uAmount: { value: 1 }, uColor: { value: new THREE.Color(o.color) }, uAlpha: { value: o.alpha } };
  const half = Math.min(o.box[0], o.box[2]) / 2, encode = THREE.ShaderChunk?.colorspace_fragment ? 'colorspace_fragment' : 'encodings_fragment', num = v => Number(v).toFixed(3);
  const object = new THREE.LineSegments(g, nodes ? nodes.material : new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false,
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
    object, ...(nodes && { uniforms: u }),
    update(dt, camera, { amount = 1, wind = [0, 0], inside = false } = {}) {
      object.visible = amount > 0 && !inside; const f = u.uFall.value;
      f.set(fold(f.x + wind[0] * dt, o.box[0]), fold(f.y - o.speed * dt, o.box[1]), fold(f.z + wind[1] * dt, o.box[2]));
      u.uLean.value.set(-wind[0], o.speed, -wind[1]).normalize(); u.uAmount.value = amount; u.uEye.value.setFromMatrixPosition(camera.matrixWorld);
      if (nodes) { object.matrix.copyPosition(camera.matrixWorld); object.matrixWorld.copy(object.matrix); const e = u.uEye.value; e.set(e.x % o.box[0], e.y % o.box[1], e.z % o.box[2]); }   // the same drops, small numbers
    },
    destroy() { object.parent?.remove(object); g.dispose(); object.material.dispose(); },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { RAIN_DEFAULTS, createRain });
P.parts.rain = '0.62.0';
})();
