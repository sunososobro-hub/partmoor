/* partmoor 0.32.0 water | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* A river, a pond or the sea: moving waves, sky in the surface, clear at the edge and dark where it is deep, foam at the bank and around things.
 * No pictures to download and no second drawing of the scene. Needs three.js from the game; it is not imported here. */
const { smoothCurve: ease } = (() => {
// Small sums that several parts need. Not a part: no state, no three.js, no DOM, no imports. build.mjs copies what a part asks
// for into its dist/ file, where nothing else can see it. Two sums belong together here only if they give the very same bits.
// Not named like TSL nodes (smoothstep…): a part's `const { smoothstep } = TSL` would hide ours without a word.

/** x held between a and b; a NaN stays a NaN. */
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
/** x held between 0 and 1; a NaN stays a NaN. */
const clamp01 = x => Math.max(0, Math.min(1, x));
/** The smooth S between 0 and 1, for a t already known to lie there: nothing is held. */
const smoothCurve = t => t * t * (3 - 2 * t);
/** smoothCurve of x, held between 0 and 1 first. */
const smooth01 = x => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
/** 0 at a, 1 at b, smooth between and held outside; b below a runs the other way. */
const smoothBetween = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
return { smoothCurve };
})();

const WATER_DEFAULTS = {
  size: [100, 100],                 // metres, x and z
  flow: [0, .4],                    // metres per second; [0, 0] = a pond
  waves: 1,                         // 0 = a mirror
  shallow: '#5d6f58', deep: '#0b3a35', sky: '#b9ccd6', hill: '#39483c', foam: '#dfe8e6',
  bank: .14,                        // how high the dark far bank stands in the reflection: 0 = open sea, .5 = a gorge
  clear: .9,                        // metres of water after which the bottom is gone
  cells: 128,                       // the depth map is this fine along each side
  rings: 6,                         // things in the water that make foam, at most
};

/** Noise that repeats without a seam: red and green = slope, blue = height. size x size x 4 bytes. */
function waveNoise(size = 128, seed = 1) {
  const h = new Float32Array(size * size), rnd = (x, y, p, s) => { let n = Math.imul(((x % p + p) % p) + 1, 374761393) ^ Math.imul(((y % p + p) % p) + 1, 668265263) ^ Math.imul(s, 2147483647 / 7 | 0); n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
  for (let o = 0, p = 4, a = .5; o < 5; o++, p *= 2, a *= .55) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size * p, v = y / size * p, i = Math.floor(u), j = Math.floor(v), s = ease(u - i), t = ease(v - j), q = seed * 31 + o;
    h[y * size + x] += a * ((rnd(i, j, p, q) * (1 - s) + rnd(i + 1, j, p, q) * s) * (1 - t) + (rnd(i, j + 1, p, q) * (1 - s) + rnd(i + 1, j + 1, p, q) * s) * t);
  }
  let lo = Infinity, hi = -Infinity; for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const out = new Uint8Array(size * size * 4), at = (x, y) => (h[(y + size) % size * size + (x + size) % size] - lo) / (hi - lo), byte = v => Math.max(0, Math.min(255, Math.round(v)));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) out.set([byte(127.5 + (at(x + 1, y) - at(x - 1, y)) * size * 3.5), byte(127.5 + (at(x, y + 1) - at(x, y - 1)) * size * 3.5), byte(at(x, y) * 255), 255], (y * size + x) * 4);
  return out;
}

/**
 * @param {object} o  WATER_DEFAULTS plus
 *   depth(x, z) -> metres of water at that place (world position), below 0 = dry land. Leave it out for deep water everywhere
 *   at = [x, y, z] middle of the surface
 *   sunGlint = { direction: [x,y,z], color, strength, gloss } enables an analytic sun reflection; omitted = old shader
 * @returns {{object, uniforms, update(dt), ring(i, x, z, radius, strength), remap(), colors({...})}}
 *   ring: foam around a rock, a boat or a wading player; i = 0 .. rings-1, strength 0 takes it away
 *   colors: for example colors({ sky: day.horizon }) after the light part has set the time of day
 */
function createWater(THREE, opts = {}) {
  const o = { ...WATER_DEFAULTS, at: [0, 0, 0], ...opts }, [W, D] = o.size, N = o.cells, NOISE = 128, DEEP = 4;
  const map = (data, w, h, repeat) => { const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat); t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = repeat ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.generateMipmaps = repeat; if (repeat) t.anisotropy = 4; t.needsUpdate = true; return t; };
  const bed = new Uint8Array(N * N * 4), tBed = map(bed, N, N, false), tNoise = map(waveNoise(NOISE), NOISE, NOISE, true);
  // 1 byte: half a metre of land to DEEP metres of water, finest near the bank
  const pack = d => 255 * Math.sqrt(Math.max(0, Math.min(1, (d + .5) / (DEEP + .5))));
  function remap() { for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const d = o.depth ? o.depth(o.at[0] + ((i + .5) / N - .5) * W, o.at[2] + ((j + .5) / N - .5) * D) : DEEP; bed[(j * N + i) * 4] = Math.round(pack(d)); } tBed.needsUpdate = true; }
  remap();
  const encode = THREE.ShaderChunk.colorspace_fragment ? 'colorspace_fragment' : 'encodings_fragment', color = n => ({ value: new THREE.Color(o[n]) });
  const uniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uDrift: { value: new THREE.Vector2() }, uTime: { value: 0 }, uWaves: { value: o.waves }, uClear: { value: o.clear }, uBank: { value: o.bank }, uArea: { value: new THREE.Vector4(o.at[0], o.at[2], W, D) },
    uShallow: color('shallow'), uDeep: color('deep'), uSky: color('sky'), uHill: color('hill'), uFoam: color('foam'), uRing: { value: Array.from({ length: o.rings }, () => new THREE.Vector4(0, 0, 1, 0)) }, tBed: { value: tBed }, tNoise: { value: tNoise } };
  // Optional: reuse the reflected view vector and the existing wave normal.
  // No extra texture, geometry, scene render or work at all in the legacy shader.
  const glint = o.sunGlint != null && o.sunGlint !== false;
  if (glint) {
    const s = o.sunGlint;
    Object.assign(uniforms, {
      uSunDir: { value: new THREE.Vector3(...(s.direction ?? [0, .25, -1])).normalize() },
      uSunColor: { value: new THREE.Color(s.color ?? '#fff2cf') },
      uSunStrength: { value: Math.max(0, s.strength ?? 1) },
      uSunGloss: { value: Math.max(1, s.gloss ?? 180) },
    });
  }
  const material = new THREE.ShaderMaterial({ uniforms, fog: true, transparent: true, side: THREE.DoubleSide,
    vertexShader: `varying vec3 vW;
      #include <fog_pars_vertex>
      void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `varying vec3 vW; uniform sampler2D tBed,tNoise; uniform vec2 uDrift; uniform float uTime,uWaves,uClear,uBank; uniform vec4 uArea,uRing[${o.rings}]; uniform vec3 uShallow,uDeep,uSky,uHill,uFoam;
      ${glint ? 'uniform vec3 uSunDir,uSunColor; uniform float uSunStrength,uSunGloss;' : ''}
      #include <common>
      #include <fog_pars_fragment>
      vec3 wave(vec2 p){ return texture2D(tNoise,p).rgb; }
      void main(){
        float b=texture2D(tBed,(vW.xz-uArea.xy)/uArea.zw+.5).r, depth=b*b*${(DEEP + .5).toFixed(2)}-.5; if(depth<-.03) discard;
        vec2 p=vW.xz-uDrift; float t=uTime;
        // three sizes of wave, each also crawling its own way, so nothing slides like a printed cloth
        vec3 a=wave(p*.043+vec2(t*.006,-t*.004)), c=wave(p*.13+vec2(-t*.012,t*.015)), f=wave(p*.47+vec2(t*.05,t*.034));
        float ring=0.; for(int i=0;i<${o.rings};i++){ vec4 r=uRing[i]; float d=distance(vW.xz,r.xy)-r.z; ring=max(ring,r.w*smoothstep(-.35,.0,d)*(1.-smoothstep(.0,.9,d))); }
        vec3 V=cameraPosition-vW; float dist=length(V); V/=dist;
        vec2 n=((a.rg-.5)*.16+(c.rg-.5)*.20+(f.rg-.5)*(.12+.3*ring))*uWaves/(1.+dist*.025); vec3 N=normalize(vec3(-n.x,1.,-n.y));
        float under=step(vW.y,cameraPosition.y), fr=.03+.97*pow(1.-max(dot(N,V),0.),5.); fr=min(fr,.88)*under;
        vec3 R=reflect(-V,N), env=mix(uHill,uSky,smoothstep(0.,uBank+.02,R.y+n.y*.5)), body=mix(uShallow,uDeep,smoothstep(0.,uClear*1.6,depth));
        float alpha=mix(.25,.97,smoothstep(0.,uClear,depth)), lace=f.b*.6+c.b*.4, foam=(1.-smoothstep(.02,.16+.14*c.b,depth))*smoothstep(.38,.62,lace)*.8;
        foam=max(foam,ring*smoothstep(.30,.58,lace)); foam=clamp(foam,0.,.95);
        vec3 col=mix(mix(body*(.86+.28*a.b),env,fr),uFoam,foam); alpha=max(max(alpha,fr),foam)*smoothstep(-.03,.05,depth);
        ${glint ? `// The reflected light follows the moving normal and disappears below the horizon or water.
        float highlight=pow(max(dot(R,uSunDir),0.),uSunGloss)*uSunStrength*under*smoothstep(0.,.04,uSunDir.y)*(1.-foam);
        col+=uSunColor*highlight;` : ''}
        gl_FragColor=vec4(col,mix(.97,alpha,under));
        #include <tonemapping_fragment>
        #include <${encode}>
        #include <fog_fragment>
      }` });
  const g = new THREE.PlaneGeometry(W, D, Math.max(1, Math.ceil(W / 20)), Math.max(1, Math.ceil(D / 20))); g.rotateX(-Math.PI / 2);
  const object = new THREE.Mesh(g, material); object.position.set(...o.at); object.renderOrder = 1;
  const FOLD = 1000;   // all three wave sizes line up again after 1000 m, and after 1000 s
  return {
    object, uniforms, remap,
    update(dt) { const d = uniforms.uDrift.value; d.set((d.x + o.flow[0] * dt) % FOLD, (d.y + o.flow[1] * dt) % FOLD); uniforms.uTime.value = (uniforms.uTime.value + dt) % FOLD; },
    ring(i, x, z, radius = .5, strength = 1) { uniforms.uRing.value[i]?.set(x, z, radius, strength); },
    colors(c) { for (const [k, u] of [['shallow', 'uShallow'], ['deep', 'uDeep'], ['sky', 'uSky'], ['hill', 'uHill'], ['foam', 'uFoam']]) if (c[k] !== undefined) uniforms[u].value.set(c[k]); },
  };
}

/* Running water for WebGPURenderer (TSL): ripples, streaks and foam drawn out along the river and carried by the current, one direction and speed
 * per place. It only says how the surface looks; where water is, how high, which way and how fast it runs are the game's business.
 * Nothing is imported here: TSL and the noise (groundNodes of `ground`) are handed in.
 *
 * The still waves and the colours come from water.glsl of Streets GL, MIT License, Copyright (c) 2020-2023 StrandedKitty (full text in NOTICE).
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"),
 * to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense,
 * and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above
 * copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS",
 * WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
 * CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE. */

/** What is used when nothing is said */
const FLOW_WATER = {
  speed: .55, slopeSpeed: 4.6,          // metres per second on level water, and how much more per unit of `slope`
  period: 4,                            // seconds after which a patch of the pattern starts anew
  swell: [26, 7], ripple: [7.5, 2.3],   // metres along and across the river, how large the wave picture is laid
  contrast: 2.2,                        // how far light and dark streaks are drawn apart
  shore: [.37, .36, .26], deep: [.21, .262, .205], deepSilt: [.268, .302, .225], foam: [.66, .7, .68],   // colours, linear
  depthAt: 9,                           // metres from the bank where the water has its full depth colour
  roughness: .12, foamRoughness: .7,
  stillWaves: 1,
};

/**
 * Call the results inside Fn(). Colours and the single numbers of `look` may also be TSL nodes (uniforms); `swell` and `ripple` may be vec2 nodes.
 * @param {object} TSL              three/tsl (r180 or newer)
 * @param {object} o
 *   groundNoise(p)                 smooth noise 0..1, one bump per unit: hand over groundNodes(TSL)
 * @returns {object}
 *   surface(input, look)           { color, roughness, normal, foam } of water with banks
 *   openSea(input, look)           { color, roughness, normal } far from any shore, where nothing flows: goes on without a seam where surface ends
 *   input.picture                  texture that repeats; red and green = slope of the waves, .5 = level (waveNoise above makes one)
 *        .at                       vec2, place in metres (world x and z, shifted as the game likes)
 *        .time                     seconds
 *        .strength                 how high the waves stand in the normal (1)
 *        .flow                     vec2, which way the water runs here; its length is how much of a river it is: 0 still, .5 and more fully running
 *        .slope                    how steeply it runs down here, 0 = level (0)
 *        .shore                    metres to the bank; below 0 is land and is discarded. Leave it out far from banks (1000)
 *        .clip                     false: do not discard below 0 (true)
 *   normal is in world space, y up; hand it on the way the material wants it.
 */
function flowWaterNodes(TSL, { groundNoise }) {
  const { float, vec2, vec3, mix, smoothstep, texture, floor, fract, cos, sin, atan, dFdx, dFdy, fwidth, If, Discard } = TSL;
  const DIRECTIONS = 16;   // the pattern is laid along one of so many directions, and blended over to the next one where the river turns
  const tint = c => Array.isArray(c) ? vec3(...c) : vec3(c), size2 = v => Array.isArray(v) ? vec2(...v) : vec2(v);

  const running = (picture, at, flow, slope, shore, pixel, time, o) => {
    const current = smoothstep(.03, .5, flow.length()).toVar();
    const ripples = vec2(0).toVar(), streaks = float(0).toVar(), foam = float(0).toVar(), rough = float(0).toVar();
    // taken out here: inside a branch they are not allowed, and at the seams of the pattern they would be wrong
    const dx = dFdx(at).toVar(), dy = dFdy(at).toVar();
    If(current.greaterThan(0), () => {
      const steepness = slope.max(0).toVar();
      // slower along the bank
      const middle = smoothstep(-.5, 4, shore).toVar();
      const speed = steepness.mul(o.slopeSpeed).add(o.speed).mul(mix(.4, 1, middle)).toVar();
      const turn = atan(flow.y, flow.x).div(Math.PI * 2).mul(DIRECTIONS).toVar();
      const sector = floor(turn).toVar();
      const toNext = smoothstep(.15, .85, turn.sub(sector)).toVar();
      // not everywhere at once, or the whole river would pulse
      const clock = time.div(o.period).add(groundNoise(at.div(23).add(7)).mul(2)).toVar();
      const lights = float(0).toVar(), power = float(0).toVar();
      for (const side of [0, 1]) {
        const angle = sector.add(side).mul(Math.PI * 2 / DIRECTIONS).toVar();
        const along = vec2(cos(angle), sin(angle)).toVar(), across = vec2(along.y.negate(), along.x).toVar();
        const turned = v => vec2(v.dot(along), v.dot(across));
        const place = turned(at).toVar(), stepX = turned(dx).toVar(), stepY = turned(dy).toVar();
        for (const half of [0, .5]) {
          const phase = fract(clock.add(half)).toVar(), round = floor(clock.add(half)).toVar();
          const weight = phase.mul(2).sub(1).abs().oneMinus().mul(side === 0 ? toNext.oneMinus() : toNext).toVar();
          // every round another part of the picture, or the same ripples would come back
          const carried = place.sub(vec2(speed.mul(phase.sub(.5)).mul(o.period), 0)).toVar();
          const read = (size, drift) => texture(picture, carried.div(size).add(round.mul(drift)))
            .grad(stepX.div(size), stepY.div(size)).xy.mul(2).sub(1).toVar();
          const swell = read(size2(o.swell), vec2(.37, .71)), ripple = read(size2(o.ripple), vec2(.59, .23));
          // the picture is drawn out along the river, so its slopes are flatter that way
          const tilt = vec2(swell.x.mul(.35).add(ripple.x.mul(.45)), swell.y.mul(.8).add(ripple.y.mul(.9)));
          ripples.addAssign(along.mul(tilt.x).add(across.mul(tilt.y)).mul(weight));
          // across only: with both, the streaks would lie askew to the river
          lights.addAssign(swell.y.mul(.9).add(ripple.y.mul(.75)).mul(weight));
          power.addAssign(weight.mul(weight));
        }
      }
      // two patterns on top of each other are paler than one
      const even = power.max(.01).sqrt().toVar();
      rough.assign(smoothstep(.05, .22, steepness));
      ripples.divAssign(even);
      streaks.assign(lights.div(even).mul(o.contrast).clamp(-1, 1));
      // white where it is steep, a few flecks where it is not, and a line where it rubs along the bank
      const white = smoothstep(.1, .8, steepness).add(smoothstep(1.4, .1, shore).mul(.12)).clamp(0, 1);
      const threshold = mix(.92, .2, white).toVar();
      foam.assign(smoothstep(threshold, threshold.add(.4), streaks).mul(.8));
      ripples.mulAssign(mix(.35, .6, rough).mul(mix(1, .4, smoothstep(.1, 1.2, pixel))));
    });
    return { current, ripples, streaks, foam, rough };
  };
  // two pictures of waves that drift across each other: how steep the still water is
  const stillWaves = (picture, at, pixel, time, o) => {
    const waves = (size, x, z) => texture(picture, at.add(vec2(x, z).mul(time)).div(size)).xy.mul(2).sub(1);
    return waves(17, .5, .3).add(waves(6.3, .35, -.45)).mul(mix(.5, .15, smoothstep(.05, .6, pixel))).mul(o.stillWaves).toVar();
  };
  const siltAt = (at, time) => groundNoise(at.div(29).add(time.mul(.01))).mul(.6).add(groundNoise(at.div(9).add(30)).mul(.4)).toVar();
  const deepColor = (silt, o) => mix(tint(o.deep), tint(o.deepSilt), smoothstep(.25, .75, silt));

  const openSea = ({ picture, at, time, strength = 1 }, look = {}) => {
    const o = { ...FLOW_WATER, ...look }, p = vec2(at).toVar(), t = float(time);
    const tilt = stillWaves(picture, p, fwidth(p).length().toVar(), t, o).mul(strength);
    return { color: deepColor(siltAt(p, t), o), roughness: float(o.roughness), normal: vec3(tilt.x, 1.6, tilt.y).normalize() };
  };
  const surface = ({ picture, at, time, strength = 1, flow = [0, 0], slope = 0, shore = 1000, clip = true }, look = {}) => {
    const o = { ...FLOW_WATER, ...look }, p = vec2(at).toVar(), t = float(time), bank = float(shore);
    const pixel = fwidth(p).length().toVar();
    const still = stillWaves(picture, p, pixel, t, o);
    const run = running(picture, p, size2(flow).toVar(), float(slope), bank, pixel, t, o);
    if (clip) Discard(bank.lessThan(0));
    const silt = siltAt(p, t);
    const depth = smoothstep(0, o.depthAt, bank.add(silt.sub(.5).mul(3)));
    const color = mix(tint(o.shore), deepColor(silt, o), depth.sqrt()).mul(run.streaks.mul(run.current).mul(mix(.12, .2, run.rough)).add(1));
    const tilt = mix(still, run.ripples, run.current).mul(strength);
    const foam = run.foam.mul(run.current).toVar();
    // not rougher where it is steep: the sun would spread over a whole bend, which then looks like paper
    return { color: mix(color, tint(o.foam), foam), roughness: mix(o.roughness, o.foamRoughness, foam), normal: vec3(tilt.x, 1.6, tilt.y).normalize(), foam };
  };
  return { surface, openSea };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { WATER_DEFAULTS, waveNoise, createWater, FLOW_WATER, flowWaterNodes });
P.parts.water = '0.32.0';
})();
