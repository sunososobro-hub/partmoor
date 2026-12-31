/* partmoor 0.30.0 water | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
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

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { WATER_DEFAULTS, waveNoise, createWater });
P.parts.water = '0.30.0';
})();
