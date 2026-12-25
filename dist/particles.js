/* partmoor 0.4.0 particles | Apache-2.0 | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Dust, smoke, spray and sparks: thousands of soft puffs in one draw call. Every puff moves on the processor, so it can start anywhere;
 * drawn as flat squares facing the camera, not as points, because points vanish as soon as their middle leaves the picture.
 * Needs three.js from the game; nothing is imported here. */

/** Ready-made looks. Copy one and change numbers for your own. Pairs are [least, most], picked per puff; metres, seconds. */
const PUFFS = {
  dust: { color: '#a08a68', alpha: .30, size: [.5, 1.1], grow: 1.6, life: [1.2, 2.6], rise: .25, spread: .7, gravity: 0, drag: 1.6, wind: .8 },
  smoke: { color: '#77736d', alpha: .34, size: [.8, 1.6], grow: 1.3, life: [2.5, 5], rise: 1.1, spread: .5, gravity: -.25, drag: .8, wind: 1 },
  spray: { color: '#dbe6e6', alpha: .5, size: [.08, .22], grow: .5, life: [.4, .9], rise: 2.6, spread: 1.4, gravity: 8.5, drag: .3, wind: .2 },
  sparks: { color: '#ffb04a', alpha: 1, size: [.03, .07], grow: -.03, life: [.3, .9], rise: 2.4, spread: 2, gravity: 6, drag: .4, wind: .1, glow: true },
};

/**
 * @param {object} THREE  the game's own three.js
 * @param {object} o
 *   max    most puffs alive at once; when it is full the oldest one makes room
 *   wind   [x, z] metres per second
 *   floor  height where falling puffs disappear, or a function (x, z) -> height
 * @returns {{object, burst(look, {x, y, z, count, push, radius, scale}), update(dt, camera), clear(), alive, wind}}
 *   look = a name from PUFFS or an object like those; push = [x, y, z] extra speed
 */
function createParticles(THREE, { max = 600, wind = [0, 0], floor = -Infinity, random = Math.random } = {}) {
  const P = new Float32Array(max * 3), V = new Float32Array(max * 3), life = new Float32Array(max), span = new Float32Array(max), size = new Float32Array(max), kind = new Array(max).fill(null), looks = new Map(), order = [], far = new Float32Array(max);
  const quad = new THREE.InstancedBufferGeometry(); quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); quad.setIndex([0, 1, 2, 0, 2, 3]); quad.instanceCount = 0;
  const attr = (name, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n); a.setUsage(THREE.DynamicDrawUsage); quad.setAttribute(name, a); return a; };
  const aPos = attr('puff', 4), aCol = attr('puffColor', 4), aTurn = attr('puffTurn', 3), C = THREE.ShaderChunk, encode = C.colorspace_fragment ? 'colorspace_fragment' : 'encodings_fragment';
  const material = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: true, uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    // glowing puffs add light and smoke covers it, both in the same draw: alpha is premultiplied, and glow leaves the alpha at 0
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
    vertexShader: `attribute vec4 puff, puffColor; attribute vec3 puffTurn; varying vec4 vC; varying vec2 vP; varying float vGlow,vSeed;
      #include <fog_pars_vertex>
      void main(){ vC=puffColor; vP=position.xy; vGlow=puffTurn.y; vSeed=puffTurn.z; float c=cos(puffTurn.x), s=sin(puffTurn.x); vec4 mvPosition=viewMatrix*vec4(puff.xyz,1.); mvPosition.xy+=mat2(c,s,-s,c)*position.xy*puff.w; gl_Position=projectionMatrix*mvPosition;
        vC.a*=smoothstep(.15,1.2,-mvPosition.z);   // do not slap the player in the face
      #include <fog_vertex>
      }`,
    fragmentShader: `varying vec4 vC; varying vec2 vP; varying float vGlow,vSeed;
      #include <common>
      float spot(vec2 p){ return fract(sin(dot(p,vec2(12.99,78.23)))*4375.85); }
      float soft(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(spot(i),spot(i+vec2(1.,0.)),f.x),mix(spot(i+vec2(0.,1.)),spot(i+1.),f.x),f.y); }
      #include <fog_pars_fragment>
      void main(){ float r=length(vP); if(r>1.) discard; float lump=soft(vP*2.2+vSeed)*.65+soft(vP*5.3-vSeed)*.35; float a=vC.a*clamp(smoothstep(1.,.1,r)*mix(1.,lump*1.9,.75*(1.-vGlow)),0.,1.);
        gl_FragColor=vec4(vC.rgb*(.86+.14*vP.y),1.);
        #include <tonemapping_fragment>
        #include <${encode}>
        #include <fog_fragment>
        gl_FragColor=vec4(gl_FragColor.rgb*a,a*(1.-vGlow)); }` });
  const object = new THREE.Mesh(quad, material); object.frustumCulled = false; object.renderOrder = 3; object.matrixAutoUpdate = false;
  let next = 0, alive = 0; const pick = ([a, b]) => a + (b - a) * random(), under = typeof floor === 'function' ? floor : () => floor;
  const lookOf = l => { const k = typeof l === 'string' ? PUFFS[l] : l; if (!k) throw new Error('particles: no look called ' + l); if (!looks.has(k)) looks.set(k, { ...PUFFS.dust, glow: false, ...k, rgb: new THREE.Color(k.color || PUFFS.dust.color) }); return looks.get(k); };
  const api = {
    object, wind,
    get alive() { return alive; },
    burst(look, { x, y, z, count = 8, push = [0, 0, 0], radius = .2, scale = 1 }) {
      const k = lookOf(look);
      for (let n = 0; n < count; n++) {
        const i = next, j = i * 3, a = random() * 6.2832, r = Math.sqrt(random()) * radius, s = k.spread * random(); next = (next + 1) % max;
        P[j] = x + Math.cos(a) * r; P[j + 1] = y; P[j + 2] = z + Math.sin(a) * r; V[j] = Math.cos(a) * s + push[0]; V[j + 1] = k.rise * (.5 + random() * .8) + push[1]; V[j + 2] = Math.sin(a) * s + push[2];
        life[i] = span[i] = pick(k.life); size[i] = pick(k.size) * scale; kind[i] = k;
      }
    },
    update(dt, camera) {
      order.length = 0; const e = camera?.matrixWorld.elements;
      for (let i = 0; i < max; i++) {
        if (life[i] <= 0) continue; const k = kind[i], j = i * 3, d = Math.exp(-k.drag * dt), wx = api.wind[0] * k.wind, wz = api.wind[1] * k.wind;
        life[i] -= dt; V[j] = wx + (V[j] - wx) * d; V[j + 1] = V[j + 1] * d - k.gravity * dt; V[j + 2] = wz + (V[j + 2] - wz) * d;
        P[j] += V[j] * dt; P[j + 1] += V[j + 1] * dt; P[j + 2] += V[j + 2] * dt; size[i] = Math.max(.005, size[i] + k.grow * dt);
        if (k.gravity > 0 && P[j + 1] < under(P[j], P[j + 2])) life[i] = 0;
        if (life[i] > 0) { if (e) far[i] = (P[j] - e[12]) * -e[8] + (P[j + 1] - e[13]) * -e[9] + (P[j + 2] - e[14]) * -e[10]; order.push(i); }
      }
      if (e) order.sort((a, b) => far[b] - far[a]);   // far ones first, or thin smoke cuts holes into thick smoke
      order.forEach((i, n) => { const k = kind[i], t = 1 - life[i] / span[i], j = i * 3; aPos.array.set([P[j], P[j + 1], P[j + 2], size[i]], n * 4);
        aCol.array.set([k.rgb.r, k.rgb.g, k.rgb.b, k.alpha * Math.min(1, t * 8) * (1 - t) ** 1.2], n * 4); aTurn.array[n * 3] = i * 2.4 + t * (i % 2 ? .6 : -.6); aTurn.array[n * 3 + 1] = k.glow ? 1 : 0; aTurn.array[n * 3 + 2] = i * 1.7 % 40; });
      alive = quad.instanceCount = order.length; object.visible = alive > 0; for (const a of [aPos, aCol, aTurn]) a.needsUpdate = true;
    },
    clear() { life.fill(0); alive = quad.instanceCount = 0; object.visible = false; },
  };
  return api;
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { PUFFS, createParticles });
P.parts.particles = '0.4.0';
})();
