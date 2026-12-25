/* partmoor 0.2.0 grass | Apache-2.0 | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Grass that follows the camera: only the ground around the player has any, the same tuft always grows in the same place, and it thins out
 * and sinks into the ground with distance instead of popping. One draw call per kind. Sways in the wind on the graphics card.
 * Needs three.js from the game; nothing is imported here. */

const GRASS_DEFAULTS = {
  radius: 40,          // metres
  perM2: 5,            // tufts per square metre where density is 1
  max: 24000,          // tufts at most
  size: [.7, 1.25],    // each tuft is scaled somewhere in between
  chunk: 5,            // metres; grass is worked out in squares this big
  buildMs: 1.5,        // time per frame for newly reached squares
  wind: [.9, .4], sway: .22, gust: 1,   // direction, metres at the tip, how uneven
  root: '#2f4a1e', tip: '#8fae4e', dry: '#b7a25e', dryShare: .25,   // for the built-in tuft
};

/** The same number from 0 to 1 for the same place, every time. */
function placeRandom(x, z, salt = 0) { let n = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) + Math.imul(salt | 0, 1442695041) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; }

/** All tufts of one square: flat list of x, z, turn, scale, order. `order` 0..1 decides which go first when the grass thins out. */
function sowChunk(cx, cz, { chunk, perM2, size, density }) {
  const side = Math.max(1, Math.round(chunk * Math.sqrt(perM2))), step = chunk / side, out = [];
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const gx = cx * side + i, gz = cz * side + j, x = (gx + placeRandom(gx, gz, 1)) * step, z = (gz + placeRandom(gx, gz, 2)) * step;
    if (placeRandom(gx, gz, 3) >= (density ? density(x, z) : 1)) continue;
    out.push(x, z, placeRandom(gx, gz, 4) * 6.2832, size[0] + (size[1] - size[0]) * placeRandom(gx, gz, 5), placeRandom(gx, gz, 6));
  }
  return out;
}

/** Seven bent blades, 21 triangles, about 0.4 m high. `uv.y` = height along the blade. */
function tuftGeometry(THREE, { blades = 7, height = .4, width = .028, reach = .16 } = {}) {
  const pos = [], nor = [], uv = [], idx = [];
  for (let b = 0; b < blades; b++) {
    const a = b / blades * 6.2832 + placeRandom(b, 0, 7), h = height * (.65 + .5 * placeRandom(b, 1, 7)), r = reach * (.4 + placeRandom(b, 2, 7)), cx = Math.cos(a), cz = Math.sin(a), ox = cx * .05, oz = cz * .05, first = pos.length / 3;
    for (const [t, w] of [[0, 1], [.55, .75], [1, 0]]) for (const s of w ? [-1, 1] : [0]) { const out = r * t * t; pos.push(ox + cx * out - cz * s * w * width / 2, h * t * (1 - .12 * t), oz + cz * out + cx * s * w * width / 2); nor.push(cx * .35, .94, cz * .35); uv.push(s * .5 + .5, t); }
    idx.push(first, first + 1, first + 2, first + 2, first + 1, first + 3, first + 2, first + 3, first + 4);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}

/**
 * @param {object} o  GRASS_DEFAULTS plus
 *   height(x, z)   height of the ground
 *   density(x, z)  0..1, leave it out for grass everywhere. Return 0 on paths, floors and in water
 *   geometry       another plant (base at y = 0). `tall` = its height in metres, for the wind
 *   material       its material; leave both out for the built-in tuft. The material is changed in place: hand over a copy
 * @returns {{object, update(dt, camera), setAmount(0..1), clear(), count, busy}}
 *   setAmount: for weak phones, see `quality`. clear(): height or density changed, sow again
 */
function createGrass(THREE, opts = {}) {
  const o = { ...GRASS_DEFAULTS, ...opts }, own = !o.geometry, base = o.geometry || tuftGeometry(THREE), tall = o.tall || (own ? .4 : 1), height = o.height || (() => 0), chunks = new Map(), eye = new THREE.Vector3();
  const g = new THREE.InstancedBufferGeometry(); for (const k in base.attributes) g.setAttribute(k, base.attributes[k]); g.setIndex(base.index); g.instanceCount = 0;
  const attr = (name, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(o.max * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
  const aPos = attr('tuft', 4), aLook = attr('tuftLook', 2), uniforms = { uGrassT: { value: 0 }, uGrassEye: { value: eye }, uGrassR: { value: o.radius }, uGrassAmount: { value: 1 }, uGrassWind: { value: new THREE.Vector3(o.wind[0], o.wind[1], o.sway) }, uRoot: { value: new THREE.Color(o.root) }, uTip: { value: new THREE.Color(o.tip) }, uDry: { value: new THREE.Color(o.dry) } };
  const material = o.material || new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), before = material.onBeforeCompile;
  material.onBeforeCompile = function (s, r) {
    before?.call(this, s, r); Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 tuft; attribute vec2 tuftLook; uniform float uGrassT,uGrassR,uGrassAmount; uniform vec3 uGrassEye,uGrassWind; varying vec2 vGrass;
      mat2 grassTurn(){ float c=cos(tuftLook.x),s=sin(tuftLook.x); return mat2(c,-s,s,c); }`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n objectNormal.xz=grassTurn()*objectNormal.xz;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      { float far=distance(tuft.xz,uGrassEye.xz)/uGrassR, order=fract(tuftLook.y), keep=uGrassAmount*mix(1.,.3,smoothstep(.35,.95,far));
        float k=tuft.w*smoothstep(0.,.12,keep-order)*(1.-smoothstep(.8,1.,far)), up=clamp(position.y/${Number(tall).toFixed(3)},0.,1.);
        transformed*=k; transformed.xz=grassTurn()*transformed.xz; vGrass=vec2(up,fract(tuftLook.y*7.31));
        float w=sin(dot(tuft.xz,normalize(uGrassWind.xy+1e-4))*.35-uGrassT*1.7), q=sin(uGrassT*5.+tuft.x*3.1+tuft.z*2.3);
        transformed.xz+=uGrassWind.xy*uGrassWind.z*(.35+${Number(o.gust).toFixed(2)}*.5*(w+1.)+.12*q)*up*up*k; transformed+=tuft.xyz; }`);
    if (own) s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uRoot,uTip,uDry; varying vec2 vGrass;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb*=mix(uRoot,mix(uTip,uDry,step(1.-${Number(o.dryShare).toFixed(3)},vGrass.y)),vGrass.x)*(.85+.3*vGrass.y);`)
      // both faces of a blade are lit like the ground it stands on, or half of every tuft is black
      .replace('( gl_FrontFacing ) ? vLightFront : vLightBack', 'vLightFront').replace('( gl_FrontFacing ) ? vIndirectFront : vIndirectBack', 'vIndirectFront');
  };
  const key = `partmoor-grass-${own}-${tall}-${o.gust}-${o.dryShare}`; material.customProgramCacheKey = () => key;
  const object = new THREE.Mesh(g, material); object.frustumCulled = false; object.receiveShadow = true; object.matrixAutoUpdate = false;
  let cx = Infinity, cz = Infinity, todo = [], count = 0;
  function sow(k) { const [x, z] = k.split(',').map(Number), l = sowChunk(x, z, o), n = l.length / 5, a = new Float32Array(n * 6); for (let i = 0; i < n; i++) { const p = i * 5, wx = l[p], wz = l[p + 1]; a.set([wx, height(wx, wz), wz, l[p + 3], l[p + 2], l[p + 4] * .999], i * 6); } chunks.set(k, a); }
  function pack(want) { count = 0; for (const k of want) { const a = chunks.get(k); if (!a) continue; for (let p = 0; p < a.length && count < o.max; p += 6, count++) { aPos.array.set(a.subarray(p, p + 4), count * 4); aLook.array.set(a.subarray(p + 4, p + 6), count * 2); } } g.instanceCount = count; aPos.needsUpdate = aLook.needsUpdate = true; }
  let near = [];
  return {
    object, uniforms,
    get count() { return count; }, get busy() { return todo.length > 0; },
    update(dt, camera) {
      uniforms.uGrassT.value = (uniforms.uGrassT.value + dt) % 3600; eye.setFromMatrixPosition(camera.matrixWorld);
      const x = Math.floor(eye.x / o.chunk), z = Math.floor(eye.z / o.chunk); let dirty = false;
      if (x !== cx || z !== cz) {
        cx = x; cz = z; near = []; const R = Math.ceil(o.radius / o.chunk);
        for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const d = Math.hypot(Math.max(0, Math.abs(i) - 1), Math.max(0, Math.abs(j) - 1)) * o.chunk; if (d < o.radius) near.push([d + Math.hypot(i, j) * .01, `${x + i},${z + j}`]); }
        near.sort((a, b) => a[0] - b[0]); near = near.map(n => n[1]); const keep = new Set(near); for (const k of chunks.keys()) if (!keep.has(k)) chunks.delete(k);
        todo = near.filter(k => !chunks.has(k)); dirty = true;
      }
      const t0 = performance.now(); while (todo.length) { sow(todo.shift()); dirty = true; if (performance.now() - t0 > o.buildMs) break; }
      if (dirty) pack(near);
    },
    setAmount(k) { uniforms.uGrassAmount.value = Math.max(0, Math.min(1, k)); object.visible = k > 0; },
    clear() { chunks.clear(); cx = Infinity; },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { GRASS_DEFAULTS, placeRandom, sowChunk, tuftGeometry, createGrass });
P.parts.grass = '0.2.0';
})();
