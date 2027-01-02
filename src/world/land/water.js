/* A river, a pond or the sea: moving waves, sky in the surface, clear at the edge and dark where it is deep, foam at the bank and around things.
 * No pictures to download and no second drawing of the scene. Needs three.js from the game; it is not imported here. */
import { smoothCurve as ease } from '../../base/math.js';

export const WATER_DEFAULTS = {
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
export function waveNoise(size = 128, seed = 1) {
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
export function createWater(THREE, opts = {}) {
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
export const FLOW_WATER = {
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
export function flowWaterNodes(TSL, { groundNoise }) {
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

/* Clear water for WebGPURenderer (TSL): dark and blue where it is deep, green and light along the bank, the sky in it, crests that catch the sun
 * and torn strands of foam, all carried by the current. For the many separate pieces of water of a map: no mirror camera, no second drawing.
 * Given what was drawn before it (`depth`, `behind`), it also foams round stones and pillars and mirrors the trees and houses on the bank.
 *
 * Ported from Cozywater 0.4.4 (https://github.com/LeanEntropy/cozywater): the ripple picture, the ripple layers that form anew, the wind patches,
 * depth colours, reflection, foam lace and the foam where the depth behind the water comes close (opaqueGap, contact). MIT License, Copyright (c) 2026 Ohad Barzilay (Civax) (full text in NOTICE).
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"),
 * to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense,
 * and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above
 * copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS",
 * WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
 * CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 *
 * The walk of a mirrored line of sight through the depths of the screen follows three.js r188, examples/jsm/tsl/display/SSRNode.js and
 * utils/traceLinear.js: MIT License, Copyright © 2010-2026 three.js authors (full text in NOTICE; the permission and the disclaimer above hold for it too). */

/** What is used when nothing is said. Colours are handed back in the space they come in */
export const CLEAR_WATER = {
  speed: .8, slopeSpeed: 4.6,           // metres per second on level water, and how much more per unit of `slope`
  drift: [.22, .12],                    // metres per second that ripples travel by themselves, with the wind
  sizes: [13, 4.1, 1.3],                // metres one ripple picture covers: long waves, wavelets, fine ones
  heights: [.10, .15, .10],             // how steep each of them is
  periods: [4.6, 2.8, 1.6],             // seconds after which each forms anew
  shallow: '#6b9c8c', middle: '#1f4f5e', deep: '#12313f', foam: '#e6efee',
  shelf: 2.6, depthAt: 13,              // metres from the bank where the green ends, and where the water is as dark as it gets
  reflection: 1, hill: '#2c3a34', bank: .1,   // share of the mirrored sky; colour and height (0..1) of the far bank in it. bank 0 = open sea
  calm: .45,                            // share of the water that lies smooth between the patches of wind
  strands: 1, strandSize: 17,           // white lines on the water, and metres one picture of them covers
  // only where `slope` is above 0: water that comes down a hill. 0 = as ever: white water spread evenly over what is steep
  rapids: 0,                            // 0..1: white water as threads that run with the current: tongues in the middle where it is fast, torn froth along the banks, clear water between them
  rapidSlopes: [.2, .75],               // `slope` at which the first threads show, and at which there is as much white water as there gets
rapidWidth: .4, rapidLength: 8,       // metres a thread is wide, and metres one picture of what sways and tears them covers
  rapidBank: .9,                        // metres from the bank that the froth along it reaches
  roughness: .1, foamRoughness: .8,
  glow: .9,                             // only with waves.glow: how bright a crest is with the daylight behind it
  // only with waves.crest (seawaves made with `streaks`)
  offshore: 0,                          // 0..1: the look of the open sea: dark troughs, light through the crests, a mirror as rough as the sea, foam in lines along the wind. 0 = as ever
  sea: '#28575d', lit: '#4e9a86',       // the water of it, and the light that comes through a crest and through water full of air
  shade: .45, crestLight: 1,             // how dark the troughs get, and how bright the crests are
  // only with input.depth
  contact: 1, contactSize: .45,         // foam round what stands in the water, and how many metres wide; contact 0 = none, nothing is read for it
  contactReads: 4,                      // extra reads of the depth for the sides and the back of a thing; 0 = foam only in front of it, cheaper
  // only with input.depth and input.behind
  steps: 16, reach: 60, thick: 1.2,     // reads of the depth per pixel for the mirrored bank (0 = none); how many metres it looks; how thick things are taken to be
  shatter: .5,                          // how far ripples throw the mirrored bank about, 1 = as far as the sky
};

/** The picture clearWaterNodes reads, repeats without a seam. Red and green = slope of crested waves, .5 = level; blue and alpha = two smooth noises. size x size x 4 bytes */
export function rippleNoise(size = 256) {
  const N = size, fract = v => v - Math.floor(v);
  const field = (px, py, salt) => {
    const g = Array.from({ length: px * py }, (_, i) => { const x = i + 1, y = salt * 131 + 7; return [fract(Math.sin(x * 127.1 + y * 311.7 + salt * 17.3) * 43758.5453) * 2 - 1, fract(Math.sin(x * 269.5 + y * 183.3 + salt * 91.7) * 43758.5453) * 2 - 1]; });
    const at = (x, y) => g[(y % py) * px + x % px], bend = t => t * t * t * (t * (t * 6 - 15) + 10);
    return (u, v) => {
      const x = u * px, y = v * py, i = Math.floor(x), j = Math.floor(y), s = x - i, t = y - j, a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
      const A = a[0] * s + a[1] * t, B = b[0] * (s - 1) + b[1] * t, C = c[0] * s + c[1] * (t - 1), D = d[0] * (s - 1) + d[1] * (t - 1), p = bend(s), q = bend(t);
      return A + p * (B - A) + q * (C - A) + p * q * (A - B - C + D);
    };
  };
  // longer across the wind than along it, the middle one folded into ridges: pointed crests catch the sun
  const low = field(5, 8, 1), mid = field(9, 15, 2), high = field(19, 28, 3), H = new Float32Array(N * N), one = field(4, 4, 4), two = field(6, 6, 5), one2 = field(9, 9, 6), two2 = field(13, 13, 7);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = (x + .5) / N, v = (y + .5) / N; H[y * N + x] = low(u, v) + .55 * (.5 - Math.abs(mid(u, v)) * 1.6) + .3 * high(u, v); }
  const at = (x, y) => H[(y + N) % N * N + (x + N) % N], byte = v => Math.round(Math.max(0, Math.min(1, v)) * 255), out = new Uint8Array(N * N * 4); let sum = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) sum += (at(x + 1, y) - at(x - 1, y)) ** 2 + (at(x, y + 1) - at(x, y - 1)) ** 2;
  const scale = 1 / (6 * Math.sqrt(sum / (2 * N * N)));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = (x + .5) / N, v = (y + .5) / N;
    out.set([byte((at(x + 1, y) - at(x - 1, y)) * scale + .5), byte((at(x, y + 1) - at(x, y - 1)) * scale + .5), byte(one(u, v) * .9 + one2(u, v) * .14 + .5), byte(two(u, v) * .8 + two2(u, v) * .3 + .5)], (y * N + x) * 4); }
  return out;
}

/**
 * Call the results inside Fn(). Colours and single numbers of `look` may also be TSL nodes (uniforms).
 * @param {object} TSL   three/tsl (r180 or newer)
 * @returns {object}
 *   surface(input, look)   { color, light, roughness, normal, foam, opacity }
 *     color                what the light falls on; hand it to a lit material
 *     light                the mirrored sky, linear: add it to what the material gives off (emissive)
 *     input.picture        repeating texture of rippleNoise, with mipmaps
 *          .at .time       metres (world x and z, shifted as the game likes) and seconds
 *          .toEye          vec3 from the water to the camera, metres
 *          .sky            { horizon, zenith }: linear colours. Leave it out and light is 0
 *          .flow .slope    which way the water runs, 0 still to .5 and more fully running; how steeply it runs down
 *          .shore          metres to the bank; below 0 is land and is discarded unless clip is false. Leave it out far from banks (1000)
 *          .strength       how high the waves stand (1)
 *          .depth          the depth of what was drawn before the water, a texture node from drawnBefore. Foam round stones and pillars
 *          .waves          { slope, foam, roughness } of a sea that rises, from createSeaWaves().waves() (seawaves): mirror and light follow the waves, and
 *                          crests turn white. The vertices must be moved by its offset. Without it the water is level
 *                          Three more, all optional, from createSurf().waves() (surf): lather, a vec2: foam as it is to be drawn (cover 0..1) and its brightness
 *                          (about 1); glow, 0..1: light through a crest, in the colour `shallow`, as strong as `glow` of the look;
 *                          through, 0..1: how much of the bed is seen, then `opacity` comes out below 1 and the material must be transparent
 *                          crest, film and blow of a sea made with `streaks`: needed for the look `offshore`
 *          .toSun          only for the look `offshore`: unit vector to the sun, so that crests glow most against it. Leave it out and they glow the same all round
          .behind         the colours of the same: with depth, the water mirrors what is on the screen. What is not (behind the camera, hidden, outside
 *                          the picture) fades to the sky. The water must be drawn after the rest (material.transparent = true), toEye must be true
 *                          metres, the camera a perspective one, the depth not logarithmic
 *   drawnBefore(THREE, renderer, { float, stencil })   { depth, behind } for the above. Once per game, all waters share them: every new pair copies the
 *                          picture again. The options say what the depth is like when the game draws into a target of its own that differs from the renderer
 */
export function clearWaterNodes(TSL) {
  const { float, vec2, vec3, mix, smoothstep, texture, floor, fract, exp, reflect, fwidth, Discard } = TSL;
  const { vec4, int, bool, max, cross, dFdx, dFdy, If, Loop, Break, screenUV, screenSize, cameraNear, cameraFar, cameraViewMatrix, cameraProjectionMatrix, perspectiveDepthToViewZ } = TSL;
  const tint = c => Array.isArray(c) ? vec3(...c) : typeof c === 'string' ? vec3(...[1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255)) : vec3(c), pair = v => Array.isArray(v) ? vec2(...v) : vec2(v);

  // One layer of ripples: runs at a speed of its own, is carried by the current, and forms anew from two halves that take turns, or the bends of a river would pull it apart
  const layer = (picture, at, time, stream, own, size, period, salt) => {
    const clock = time.div(period).add(salt).toVar(), base = at.sub(own.mul(time)).toVar();
    const half = by => { const c = clock.add(by).toVar(); return texture(picture, base.sub(stream.mul(fract(c).sub(.5).mul(period))).div(size).add(floor(c).mul(vec2(.618, .414)).add(salt + by).fract())); };
    const turn = fract(clock).mul(2).sub(1).abs().toVar();
    // two on top of each other are paler than one
    return { a: half(0).toVar(), b: half(.5).toVar(), turn, even: turn.mul(turn).add(turn.oneMinus().mul(turn.oneMinus())).sqrt() };
  };
  const slopes = l => mix(l.a.xy, l.b.xy, l.turn).mul(2).sub(1).div(l.even);

  // What was drawn before the water: metres in front of the camera at a place of the screen. Directions and places in the camera's space, and on the screen
  const metresAt = (depth, uv) => perspectiveDepthToViewZ(depth.sample(uv).r, cameraNear, cameraFar).negate();
  const turned = v => cameraViewMatrix.mul(vec4(v, 0)).xyz, onScreen = v => { const c = cameraProjectionMatrix.mul(vec4(v, 1)).toVar(); return c.xy.div(c.w.max(1e-4)).mul(vec2(.5, -.5)).add(.5); };

  // 0..1: how close something stands that comes up through the water. The bed of a shallow, level bank comes close too, but lies flat: that is left out
  const standing = (depth, way, away, bank, torn, o) => {
    const water = turned(way.negate()).toVar(), z = water.z.negate().toVar(), there = metresAt(depth, screenUV).toVar(), size = float(o.contactSize);
    // both derivatives outside the branch
    const bed = way.negate().mul(there.div(z)).toVar(), face = cross(dFdx(bed), dFdy(bed)).toVar(), steep = smoothstep(.72, .9, face.y.abs().div(face.length().max(1e-9))).oneMinus();
    const gap = there.sub(z).mul(away).div(z).toVar();
    const near = smoothstep(size.mul(.05), size, gap).oneMinus().mul(gap.greaterThan(-.02).select(1, 0)).mul(steep).toVar();
    if (o.contactReads > 0) If(away.lessThan(55).and(near.lessThan(1)), () => {
      // Points to the left and the right, a little towards the eye: is one covered by something that stands right there? How far out they lie is as ragged as the foam.
      // They lie a little above the water, and a pixel more: a beach that rises slowly does not reach them, a stone does
      const toward = way.xz.div(way.xz.length().max(.01)).toVar(), wide = size.mul(torn.mul(.7).add(.5)).toVar();
      const lift = size.mul(.2).add(away.mul(2).div(cameraProjectionMatrix.element(1).y.mul(screenSize.y))).toVar();
      for (let i = 0; i < o.contactReads; i++) {
        const side = i % 2 ? -.8 : .8, out = (Math.floor(i / 2) + 1) / Math.ceil(o.contactReads / 2), to = vec2(toward.y, toward.x.negate()).mul(side).add(toward.mul(.6)).mul(wide).mul(out);
        const spot = water.add(turned(vec3(to.x, lift, to.y))).toVar(), cover = spot.z.negate().sub(metresAt(depth, onScreen(spot))).toVar();
        near.assign(near.max(cover.greaterThan(.01).and(cover.lessThan(size.mul(4))).select(1.1 - out * .5, 0)));
      }
    });
    return near.mul(smoothstep(.3, .9, bank)).mul(smoothstep(35, 55, away).oneMinus());
  };

  // Follows the mirrored line of sight over the screen until something stands in front of it. Colour, and how sure it is (0..1)
  const mirrored = (depth, behind, way, R, worth, o) => {
    const found = vec4(0).toVar();
    If(worth, () => {
      const from = turned(way.negate()).toVar(), along = turned(R).toVar(), z = from.z.negate().toVar();
      // not past the camera
      const far = along.z.greaterThan(1e-4).select(z.sub(cameraNear.mul(2)).div(along.z.max(1e-4)).min(float(o.reach)), float(o.reach)).toVar(), last = from.add(along.mul(far)).toVar();
      // on the screen a line stays a line, and one over the distance changes evenly along it. Cut off at the edge of the picture, so no step is lost
      const start = vec3(screenUV, z.reciprocal()).toVar(), whole = vec3(onScreen(last), last.z.negate().max(1e-3).reciprocal()).sub(start).toVar();
      const room = (p, d) => d.greaterThan(0).select(p.oneMinus(), p).div(d.abs().max(1e-6)), way1 = whole.mul(room(start.x, whole.x).min(room(start.y, whole.y)).min(1)).toVar();
      const count = int(o.steps), low = float(0).toVar(), high = float(0).toVar(), hit = bool(false).toVar(), before = z.toVar();
      const ray = s => start.add(way1.mul(s)), dots = way1.xy.mul(screenSize).abs().toVar(), texel = dots.x.max(dots.y).max(1).reciprocal().toVar();
      Loop({ start: int(0), end: count, type: 'int', condition: '<' }, ({ i }) => {
        // short steps first: what stands at the water matters most. But a pixel each at least, or far off the ray would meet the bed under its own pixel
        const s = float(i).add(1).div(float(count)).pow(1.5).max(float(i).add(1.5).mul(texel)).toVar(), p = ray(s).toVar(), deep = p.z.reciprocal().toVar(), over = deep.sub(metresAt(depth, p.xy)).toVar();
        If(s.greaterThan(1), () => { Break(); });
        // behind it, but not further than it is thick or than this step went
        If(over.greaterThan(0).and(over.lessThan(max(float(o.thick), deep.sub(before).abs().mul(1.5)))), () => { hit.assign(true); high.assign(s); Break(); });
        low.assign(s); before.assign(deep);
      });
      If(hit, () => {
        Loop({ start: int(0), end: int(5), type: 'int', condition: '<' }, () => {
          const s = low.add(high).mul(.5).toVar(), p = ray(s).toVar();
          If(p.z.reciprocal().greaterThan(metresAt(depth, p.xy)), () => { high.assign(s); }).Else(() => { low.assign(s); });
        });
        const p = ray(high).toVar(), over = p.z.reciprocal().sub(metresAt(depth, p.xy)).abs(), rim = p.xy.min(p.xy.oneMinus()).toVar();
        const sure = smoothstep(float(o.thick), float(o.thick).mul(2), over).oneMinus().mul(smoothstep(0, .12, rim.x.min(rim.y)))
          .mul(smoothstep(.7, 1, p.xy.sub(start.xy).length().div(whole.xy.length().max(1e-6))).oneMinus()).mul(smoothstep(0, .5, along.z).oneMinus());
        found.assign(vec4(behind.sample(p.xy).level(0).rgb, sure));
      });
    });
    return found;
  };

  // Foam of the open sea: thick where a crest has just broken, and behind it a film that the wind has combed into lines. Cover and brightness.
  // Ported and changed from three-waterworks (https://github.com/voyager-so/three-waterworks, commit 30473b0, src/spindrift.ts: sprayLace, demo/beacon-weather.ts: galeWater), out of reads
  // of the picture instead of noise worked out for every pixel: MIT License, Copyright (c) 2026 three-waterworks contributors (full text in NOTICE; the permission above holds for it too)
  const combed = (picture, p, t, pixel, foam, film, blow, tilt) => {
    const wind = blow.xy, slip = p.sub(wind.mul(t.mul(.35))).toVar(), q = vec2(slip.dot(vec2(wind.y.negate(), wind.x)), slip.dot(wind)).toVar();
    const broad = texture(picture, q.div(vec2(37, 83))).toVar(), // each lies a little askew to the last and is pushed about by it, or the same patches would stand in rows
      lines = texture(picture, vec2(q.x.add(q.y.mul(.09)), q.y).add(broad.zw.sub(.5).mul(vec2(14, 25))).div(vec2(15.7, 61))).toVar(), fine = texture(picture, vec2(q.x.sub(q.y.mul(.13)), q.y.add(q.x.mul(.21))).add(lines.zw.sub(.5).mul(vec2(3.1, 5))).div(vec2(3.7, 9.3))).toVar();
    const close = texture(picture, p.sub(wind.mul(t.mul(.35))).add(fine.zw.mul(.45)).div(vec2(1.31, 1.13))).toVar(), near = smoothstep(.01, .12, pixel).oneMinus().toVar();
    const patchy = broad.z.add(broad.w).sub(1).toVar(), thread = lines.z.sub(.5).add(lines.w.sub(.5).mul(.6)).toVar(), grain = fine.z.sub(.5).add(fine.w.sub(.5).mul(.7)).toVar(), curd = fine.x.add(fine.y).sub(1).toVar();
    // walls of bubbles round holes: along one height of a noise the foam stays longest
    const wall = smoothstep(.015, .15, close.z.sub(.5).add(close.x.sub(.5).mul(.1)).abs()).oneMinus().max(smoothstep(.02, .13, fine.w.sub(.5).add(close.w.sub(.5).mul(.3)).abs()).oneMinus().mul(.8)).mul(near).toVar();
    const bubbles = close.x.add(close.y).sub(1).mul(near).toVar(), soft = smoothstep(.02, .9, pixel).mul(.42).add(.06).toVar();
    // the broken crest: thick in the middle, torn open towards the rim
    const load = foam.mul(.95).add(grain.mul(1.3)).add(curd.mul(.5)).add(bubbles.mul(.5)).add(patchy.mul(.5)).add(wall.mul(.34)).toVar(), cap = smoothstep(.42, soft.mul(2).add(.72), load).mul(smoothstep(.02, .25, foam)).toVar();
    // what is left of it: long thin lines with gaps, thinner than the cap and seen through
    const left = film.mul(2).add(thread.mul(2.8)).add(grain.mul(1.3)).add(curd.mul(.5)).add(patchy.mul(.9)).add(wall.mul(.8)).add(bubbles.mul(1.1)).add(tilt.mul(.15)).toVar(), web = smoothstep(float(.5).sub(soft.mul(.7)), soft.mul(1.5).add(1), left).mul(smoothstep(0, .12, film)).mul(.8);
    return { cover: cap.mul(.95).max(web).toVar(), tone: grain.mul(.5).add(curd.mul(.3)).add(bubbles.mul(.3)).add(cap.mul(.2)).add(.8).clamp(.45, 1.2).toVar() };
  };

  const surface = ({ picture, at, time, toEye, sky, strength = 1, flow = [0, 0], slope = 0, shore = 1000, clip = true, depth: drawn, behind, waves, toSun }, look = {}) => {
    const o = { ...CLEAR_WATER, ...look }, open = !!(waves?.crest && o.offshore !== 0), much = float(o.offshore), gale = open ? vec3(waves.blow).z.clamp(0, 1).mul(.55).add(.45).mul(much).toVar() : null, p = vec2(at).toVar(), t = float(time), bank = float(shore).toVar(), steep = float(slope).max(0).toVar(), run = pair(flow).toVar();
    if (clip) Discard(bank.lessThan(0));
    const pixel = fwidth(p).length().toVar(), way = vec3(toEye), away = way.length().toVar(), V = way.div(away.max(.01)).toVar();
    const strongest = run.length().toVar(), current = smoothstep(.03, .5, strongest).toVar();
    // slower along the bank
    const stream = run.div(strongest.max(.001)).mul(current).mul(steep.mul(o.slopeSpeed).add(o.speed)).mul(mix(.35, 1, smoothstep(-.5, 5, bank))).toVar();
    const own = pair(o.drift).toVar(), rotate = v => vec2(v.dot(vec2(.8, -.6)), v.dot(vec2(.6, .8))), back = v => vec2(v.dot(vec2(.8, .6)), v.dot(vec2(-.6, .8)));
    // at sea nothing pulls the ripples apart, so one read of each does: that pays for the foam
    const ripple = open ? (at, run, size) => texture(picture, at.sub(run.mul(t)).div(size)).xy.mul(2).sub(1).mul(1.15).toVar() : null;
    const long = open ? ripple(p, own, float(o.sizes[0])) : slopes(layer(picture, p, t, stream, own, float(o.sizes[0]), o.periods[0], .11));
    const small = back(open ? ripple(rotate(p), rotate(own).mul(-1.6), float(o.sizes[1])) : slopes(layer(picture, rotate(p), t, rotate(stream), rotate(own).mul(-1.6), float(o.sizes[1]), o.periods[1], .37)));
    const fine = open ? ripple(p, vec2(own.y, own.x.negate()).mul(1.3), float(o.sizes[2])) : slopes(layer(picture, p, t, stream, vec2(own.y, own.x.negate()).mul(1.3), float(o.sizes[2]), o.periods[2], .73));
    // patches of wind: between them the water lies smooth. Lots of white water leaves none
    const patch = texture(picture, p.sub(own.add(stream.mul(.4)).mul(t)).div(vec2(97, 61))).toVar();
    const windy = smoothstep(float(o.calm).sub(.14), float(o.calm).add(.2), patch.z.mul(.62).add(patch.w.mul(.38))).max(smoothstep(.05, .3, steep)).toVar();
    const lee = smoothstep(-.3, 3.5, bank).mul(.65).add(.35);
    const [h0, h1, h2] = o.heights;
    const ripples = long.mul(h0).add(small.mul(mix(float(h1).mul(.4), h1, windy))).add(fine.mul(mix(float(h2).mul(.15), h2, windy))).mul(lee).mul(steep.mul(1.6).add(1).min(2)).mul(strength);
    const tilt = (waves ? ripples.add(waves.slope) : ripples).toVar();
    const normal = vec3(tilt.x.negate(), 1, tilt.y.negate()).normalize().toVar();

    // green over the shelf, blue where it drops away, darker again further out. The edge between them wanders
    const wander = patch.w.sub(.5).mul(6).toVar(), out = bank.add(wander.mul(smoothstep(0, 4, bank))).toVar();
    const shelf = exp(out.max(0).div(o.shelf).negate()), depth = smoothstep(float(o.shelf), float(o.depthAt), out);
    const side = normal.xz.dot(V.xz.div(V.xz.length().max(.01)));
    // seen from straight above every way is towards the eye: rings round the point below it. The sheets before this one keep them
    const facing = waves?.through ? side.mul(smoothstep(.05, .7, V.xz.length())) : side;
    const water = mix(mix(tint(o.middle), open ? mix(tint(o.deep), tint(o.sea), gale) : tint(o.deep), depth), tint(o.shallow), shelf)
      // light comes through the side of a wave that leans to the eye
      .mul(facing.mul(2.2).clamp(-.45, .6).add(1)).toVar();
    const high = open ? float(waves.crest).toVar() : null, low = open ? smoothstep(-1.1, .25, high).oneMinus().mul(o.shade).mul(much.add(gale).mul(.5)).toVar() : null;
    if (open) water.mulAssign(low.oneMinus());

    // White lines along one height of a slow noise: long arcs, open, torn into pieces. They are carried along, and form anew
    const drawn2 = !(open && o.strands === 0), lines = drawn2 ? layer(picture, p, t, stream, own.mul(.3), float(o.strandSize), 7, .53) : null;
    const width = smoothstep(.02, .5, pixel).mul(.05).add(.012);
    const arc = s => smoothstep(0, width, s.z.sub(.5).add(small.x.mul(.012)).abs()).oneMinus();
    const torn = smoothstep(.25, .85, fine.x.add(small.y).mul(.55).add(.5)).toVar(), piece = s => smoothstep(.56, .68, s.w);
    const arcs = !drawn2 ? float(0) : mix(arc(lines.a).mul(piece(lines.a)), arc(lines.b).mul(piece(lines.b)), lines.turn).mul(torn).mul(smoothstep(15, 110, away).oneMinus()).mul(.7).mul(o.strands).mul(mix(.35, 1, current));
    // a ragged line that comes and goes along the bank, and white water where it is steep
    const lap = patch.z.mul(1.6).add(t.mul(.5)).add(small.x.mul(.4)).sin().mul(.14).add(.26);
    const edge = smoothstep(lap.mul(.5), lap, bank.sub(small.y.mul(.25))).oneMinus().mul(torn.mul(.75).add(.12)).mul(.65);
    const rapid = smoothstep(.12, .8, steep).mul(current).toVar(), wild = smoothstep(mix(1.02, .3, rapid), mix(1.3, .75, rapid), small.length().mul(.6).add(long.length().mul(.5))).mul(rapid.min(.25).mul(4)).mul(.85);
    let white = arcs.max(edge).max(wild);
    if (o.rapids !== 0) {
      // Threads that follow the banks: a noise looked up by how far it is to the bank, so it is long where the river is long and bends with it.
      // A larger one that the current carries sways them, tears them and lets them go under. Three reads
      const carried = layer(picture, rotate(p), t, rotate(stream), vec2(0), float(o.rapidLength), 2.3, .29), lump = mix(carried.a, carried.b, carried.turn).sub(.5).div(carried.even).toVar();
      const line = texture(picture, vec2(bank.div(o.rapidWidth).mul(.2).add(lump.w.mul(.5)).add(patch.w), lump.z.mul(.35).add(patch.z.mul(2)))).toVar();
      const thread = line.z.sub(.5).add(line.w.sub(.5).mul(.7)).add(line.x.sub(.5).mul(.25)).add(lump.x.add(lump.y).mul(.35)).toVar();
      // the middle runs fastest, at the very edge the water breaks on the stones. Here more, there less: it gathers behind a step and clears in the pool after it
      const fast = smoothstep(o.rapidSlopes[0], o.rapidSlopes[1], steep).mul(current).toVar(), middle = smoothstep(0, float(o.rapidBank).mul(1.6), bank).toVar(), rim = smoothstep(0, o.rapidBank, bank).oneMinus().mul(smoothstep(-.25, .25, lump.z)).toVar();
      const need = mix(.36, .0, fast).sub(middle.mul(.05)).sub(rim.mul(fast).mul(.25)).sub(lump.z.mul(.3)).sub(patch.z.sub(.5).mul(.25)).toVar(), blur = smoothstep(.02, .6, pixel).mul(.2).add(.12);
      const tongues = smoothstep(need, need.add(blur), thread).mul(torn.mul(.4).add(.6)).mul(smoothstep(0, .12, fast)).mul(.9);
      white = mix(white, arcs.mul(fast.oneMinus()).max(edge).max(tongues), o.rapids);
    }
    if (drawn && o.contact !== 0) {
      const near = standing(drawn, way, away, bank, torn, o).toVar();
      // it breathes, and is torn like the rest: pieces of a ring, not a painted circle
      const beat = p.dot(vec2(1.72, 1.16)).add(t.mul(.9)).sin().mul(.17).add(.85);
      white = white.max(smoothstep(.3, .62, near.mul(beat).mul(torn.mul(.8).add(.4))).mul(.85).mul(o.contact));
    }
    let sown = null;
    if (open) {
      sown = combed(picture, p, t, pixel, float(waves.foam).clamp(0, 1).toVar(), float(waves.film).mul(much).toVar(), vec3(waves.blow), fine.x.add(small.y));
      white = white.max(sown.cover);
    } else if (waves) {
      // thick where a crest has just broken, torn into lace as it fades
      const cover = float(waves.foam).clamp(0, 1).toVar(), lace = texture(picture, p.add(small).div(vec2(7.3, 5.1))).w.mul(.55).add(texture(picture, p.add(fine.mul(.2)).div(1.9)).z.mul(.45)), soft = pixel.mul(.3).add(.14).min(.35);
      white = white.max(smoothstep(soft.negate(), soft.mul(1.8), cover.sub(lace.sub(.5).mul(2.2).add(.5).clamp(.02, .98))).mul(smoothstep(0, .25, cover)).mul(.92));
    }
    // foam that is a picture already (the surf): its cover as it is, and how bright each part of it is
    let tone = sown ? sown.tone : null; if (waves?.lather) { const own = vec2(waves.lather).toVar(); tone = mix(tone ?? 1, own.y, smoothstep(0, .2, own.x)); white = white.max(own.x); }
    const foam = white.clamp(0, 1).toVar();

    // Schlick, with the ripples too small to be seen taken in: far away they turn the mirror towards the eye
    const unseen = smoothstep(.05, 1.2, pixel).mul(.11).add(.02);
    let share = normal.dot(V).max(0).add(unseen).min(1).oneMinus().pow(5).mul(.98).add(.02), lean = null;
    if (open) {
      // A rough sea is no mirror at a slant: each facet that is seen leans to the eye (the mean Fresnel of Bruneton, Neyret and Holzschuch 2010), and shows the sky higher up.
      // A face that looks away is turned back little by little, or a whole lee side would be one glaring sheet
      const sigma = float(waves.roughness).mul(waves.roughness).add(unseen.mul(.5)).min(.6).toVar(), nv = normal.dot(V).toVar(), seen = nv.mul(nv).add(.006).sqrt();
      const rough = seen.min(1).oneMinus().pow(sigma.mul(-2.69).exp().mul(5)).div(sigma.pow(1.5).mul(13).add(1)).mul(.98).add(.02);
      share = mix(share, rough, much.mul(.7)).mul(side.negate().mul(1.6).clamp(-.5, .7).mul(much).add(1)); lean = sigma;
    }
    const mirror = share.mul(o.reflection).clamp(0, 1).mul(foam.oneMinus()).toVar();
    let light = vec3(0);
    if (sky) {
      const R = reflect(V.negate(), normal), flat = R.y.abs(), up = (open ? flat.mul(flat).add(lean.mul(lean).mul(.35).mul(much)).sqrt().min(1) : flat).toVar(), air = mix(vec3(sky.horizon), vec3(sky.zenith), up.pow(.55));
      // a dark far bank below the sky, or a river far off is one pale sheet
      const hill = smoothstep(0, float(o.bank).add(.02), up.add(tilt.x.mul(.3))).oneMinus().mul(smoothstep(0, .02, float(o.bank)));
      light = mix(air, tint(o.hill).mul(vec3(sky.horizon)), hill.mul(.8)).mul(mirror);
      if (open) {
        // the lower down, the less of the sky is seen past the other waves
        light = light.mul(low.mul(.8).oneMinus()).mul(gale.mul(-.25).add(1));
        // daylight through the thin top of a wave, most of it against the sun; and water full of air glows with it
        const top = smoothstep(.05, 1.1, high.add(side.mul(.5))).toVar(), against = toSun ? V.dot(vec3(toSun)).negate().max(0).pow(2).mul(1.6).add(.5) : float(.8);
        const body = top.mul(smoothstep(.04, .5, tilt.length())).mul(against).mul(.26).mul(o.crestLight).add(float(waves.film).mul(.16)).add(float(waves.foam).clamp(0, 1).mul(.16));
        light = light.add(tint(o.lit).pow(2.2).mul(vec3(sky.horizon)).mul(body).mul(mirror.oneMinus()).mul(foam.oneMinus()).mul(much));
      }
    }
    if (drawn && behind && o.steps !== 0) {
      const flat = reflect(V.negate(), vec3(normal.x.mul(o.shatter), normal.y, normal.z.mul(o.shatter)).normalize()).toVar();
      const bankside = mirrored(drawn, behind, way, vec3(flat.x, flat.y.abs(), flat.z), mirror.greaterThan(.025), o);
      light = mix(light, bankside.rgb.mul(mirror), bankside.a);
    }
    // daylight that comes through a thin crest from behind
    if (waves?.glow) light = vec3(light).add(tint(o.shallow).pow(2.2).mul(float(waves.glow)).mul(foam.oneMinus()).mul(o.glow));
    // water that is seen through: as much of it as is not clear, all of the foam and all of the mirror, each in its own colour whatever lies behind
    let foamy = foam, opacity = float(1); if (waves?.through) { opacity = float(waves.through).mul(foam.oneMinus()).mul(mirror.oneMinus()).oneMinus().clamp(.02, 1).toVar(); foamy = foam.div(opacity).min(1); light = vec3(light).div(opacity); }
    // waves only add to it: where they die out the water goes on into water without them, and no edge may be seen there
    const plain = float(o.roughness).add(smoothstep(.03, .8, pixel).mul(.2));
    return {
      color: mix(water.mul(mirror.oneMinus()), tone ? tint(o.foam).mul(tone) : tint(o.foam), foamy), light, normal, foam, opacity,
      // ripples that a pixel swallows would leave a glaring sheet under the sun
      roughness: mix(waves ? plain.max(waves.roughness) : plain, o.foamRoughness, foam),
    };
  };
  // The kind of depth must be the very one that is drawn into, or the graphics card refuses to copy it and nothing is seen: three.js r188 always makes the plain one
  const drawnBefore = (THREE, renderer, { float: exact = renderer.reversedDepthBuffer === true, stencil = renderer.stencil === true } = {}) => {
    if (!exact && !stencil) return { depth: TSL.viewportDepthTexture(), behind: TSL.viewportTexture() };   // all that r180 knows
    const kind = new THREE.DepthTexture(1, 1, exact ? THREE.FloatType : THREE.UnsignedInt248Type); if (stencil) kind.format = THREE.DepthStencilFormat;
    return { depth: TSL.viewportDepthTexture(screenUV, null, kind), behind: TSL.viewportTexture() };
  };
  return { surface, drawnBefore };
}
