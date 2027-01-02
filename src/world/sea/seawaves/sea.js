/* createSeaWaves: one sea out of weather numbers, whole or light, and the water's height for who swims or sails in it. */
import { LOOP, PATCHES, SEA_WAVES, addUp, calmShare, energyFrom, fewWaves, patchWaves, seaState, streaked, travelWay } from './spectrum.js';
import { canRunFull, fullWaves } from './full.js';
import { lightWaves } from './light.js';

const LIVE = ['windSpeed', 'windFrom', 'fetch', 'swellHeight', 'swellPeriod', 'swellFrom', 'choppiness', 'foam', 'streaks', 'most'];

/**
 * Waves that really rise, for WebGPURenderer (TSL). Only their shape: colour, mirrored sky and foam at the shore stay with `clearWaterNodes` (water), which takes
 * what comes out of here as `waves`.
 * @param {object} THREE three/webgpu, r180 or newer; r183 or newer for the whole sea
 * @param {object} TSL   three/tsl
 * @param {object} options  any of SEA_WAVES, and
 *   renderer   the renderer, initialised; needed for the whole sea
 *   tier       'auto': whole where it can run, else light. 'full', 'light'. A phone should be given 'light'. What it became is in .tier
 */
export function createSeaWaves(THREE, TSL, { renderer = null, tier = 'auto', ...options } = {}) {
  const o = { ...SEA_WAVES, ...options }, can = canRunFull(THREE, TSL, renderer), full = tier !== 'light' && can;
  if (tier === 'full' && !can) console.warn('partmoor seawaves: no compute shaders here (WebGPU and three.js r183 or newer are needed), the light sea is used');
  const { Fn, float, vec2, vec3, varyingProperty, uniform, uniformArray, fwidth, smoothstep, mix, int } = TSL;
  const rich = o.streaks > 0, blow = rich ? uniform(new THREE.Vector3(1, 0, 0)) : null, whole = rich ? uniform(new THREE.Vector2(1, 1)) : null;   // which way the wind goes and how streaked the sea is; mean square slope of all waves, and of those of a metre and more
  const engine = full ? fullWaves(THREE, TSL, o, rich) : lightWaves(THREE, TSL, o), height = uniform(1), steepList = Array(14).fill(0), steep = uniformArray(steepList, 'float');
  let state, rows, seconds = 0, left = 0, ox = 0, oz = 0, px = 0, pz = 0, changed = 0, waiting = false;
  const change = () => {
    changed = seconds; waiting = false;
    state = seaState(o); height.value = Math.max(.05, state.height); state.steep.forEach((v, i) => { steepList[i] = v; });
    if (rich) { const [x, z] = travelWay(o.windFrom, o.north); blow.value.set(x, z, streaked(o)); const all = state.steep.at(-1); whole.value.set(all, Math.max(1e-6, all - state.steep[3])); }
    if (full) { const waves = patchWaves(state, o.seed); rows = waves.found; engine.change(waves, o); left = Math.sqrt(energyFrom(rows, o.heightWaves)); }
    else { engine.change(fewWaves(state, o.waves, o.seed), o, px + ox, pz + oz); rows = engine.rows; engine.update(seconds, ox, oz); }
  };
  change();
  // the same rule as calmShare()
  const calm = (depth, shore) => {
    let share = float(1); if (depth !== undefined && depth !== Infinity) share = float(1).sub(float(2).div(float(depth).max(0).mul(o.shallowShare * 2).div(height).min(40).exp().add(1)));   // tanh, which r170 has not
    return shore === undefined ? share : share.mul(smoothstep(0, o.shoreWidth, float(shore)));
  };
  const sea = {
    tier: full ? 'full' : 'light',
    /** Change the weather while it goes on: any of LIVE. May be called every frame (weather turns slowly): the waves are worked out anew at most twice a second.
     *  What is not a number is left out, so a report with holes does no harm */
    set(next) { let is = false; for (const k of LIVE) if (Number.isFinite(next[k]) && o[k] !== next[k]) { o[k] = next[k]; is = true; } if (is) { if (Math.abs(seconds - changed) >= .5) change(); else waiting = true; } return sea; },
    get settings() { return { ...o }; },
    /** Significant height of the whole sea, metres: about the mean of the highest third of the waves, from trough to crest */
    get height() { return state.height; },
    /** How far surfaceAt() is off the picture, metres (root mean square), for the waves it leaves out */
    get heightError() { return left; },
    /** The way the sea as a whole travels, a unit vector [x, z] of the game: wind waves and swell, each by how much of it there is */
    get way() { const swell = Math.min(o.swellHeight, state.height) ** 2, wind = Math.max(0, state.height ** 2 - swell), a = travelWay(o.swellFrom, o.north), b = travelWay(o.windFrom, o.north), x = a[0] * swell + b[0] * wind, z = a[1] * swell + b[1] * wind, l = Math.hypot(x, z); return l > 1e-9 ? [x / l, z / l] : a; },
    get seconds() { return seconds; }, set seconds(v) { seconds = v; if (!full) engine.update(seconds, ox, oz); },
    /** Once per frame, before drawing. x, z: where the player is */
    update(dt, x = 0, z = 0) { seconds += dt; px = x; pz = z; if (waiting && Math.abs(seconds - changed) >= .5) change(); if (full) engine.update(renderer, seconds, dt, x, z, ox, oz); else engine.update(seconds, ox, oz); },
    /** For a map whose [0, 0] moves: where it lies in a place that never moves */
    setOrigin(x, z) { ox = x; oz = z; if (!full) engine.update(seconds, ox, oz); },
    /** For a material. Metres, nodes or numbers:
     *   at          vec2, x and z of the vertex where the water lies at rest: from the geometry, not positionWorld (that has moved already)
     *   waterDepth  how deep the still water is there; leave it out at sea. 0 and less: the water does not move
     *   shore       metres to the nearest bank or wall; leave it out if there is none
     *   spacing     metres between neighbouring vertices there
     * Gives offset (vec3, add it to the vertex: it must be used, the rest hangs on it) and for the pixels slope (vec2), normal (vec3, y up), foam (0..1 and a little more), roughness.
     * Made with `streaks`, three more, for the look `offshore` of clearWaterNodes: film (0..1, old foam), crest (height over half the significant height, about -1..1.5, less in a sea under 2.5 m), blow (vec3:
     * the way the wind goes, x and z, and how streaked the sea is) */
    waves({ at, waterDepth, shore, spacing = .5 }) {
      const rest = varyingProperty('vec2', 'seaRest'), share = varyingProperty('float', 'seaShare'), slopes = varyingProperty('vec2', 'seaSlopes'), pulls = varyingProperty('vec3', 'seaPulls'), crests = rich ? varyingProperty('float', 'seaCrest') : null;
      const offset = Fn(() => {
        const p = vec2(at).toVar(), some = calm(waterDepth, shore).toVar(); rest.assign(p); share.assign(some); let moved;
        if (full) moved = engine.offset(p, spacing); else { const got = engine.offset(p, spacing); slopes.assign(got.slope); pulls.assign(got.pull); moved = got.moved; }
        const out = moved.mul(some).toVar();
        if (waterDepth !== undefined && waterDepth !== Infinity) { const most = float(waterDepth).max(0).mul(.9); out.y.assign(out.y.clamp(most.negate(), most)); }
        if (rich) crests.assign(out.y.div(height.mul(.5)).mul(height.div(2.5).min(1)));   // a low sea has no dark troughs
        return out;
      })();
      const pixel = Fn(() => {
        const got = rich ? null : full ? engine.surface(rest, share) : engine.surface(slopes, pulls, share);
        // what a pixel far away swallows makes the water rougher instead (after the far water of web-ocean's ocean.js)
        const place = fwidth(rest).length().mul(3).max(.001).log2().add(3).clamp(0, 12.99).toVar(), low = int(place.floor()), lost = mix(steep.element(low), steep.element(low.add(1)), place.fract());
        const rough = lost.mul(share.mul(share).add(.05)).sqrt().sqrt(); if (!rich) return TSL.vec4(got.slope, got.foam, rough);
        const more = full ? engine.surface(rest, share, whole.x.sub(lost).div(whole.y).clamp(0, 1).sqrt()) : engine.surface(slopes, pulls, share, crests, blow.xy);
        return TSL.mat3(vec3(more.slope, more.foam), vec3(rough, more.film.mul(blow.z), 0), vec3(0));
      })().toVar();
      if (rich) { const a = pixel.element(0), b = pixel.element(1); return { offset, slope: a.xy, normal: vec3(a.x.negate(), 1, a.y.negate()).normalize(), foam: a.z, roughness: b.x, film: b.y, crest: crests, blow }; }
      return { offset, slope: pixel.xy, normal: vec3(pixel.x.negate(), 1, pixel.y.negate()).normalize(), foam: pixel.z, roughness: pixel.w };
    },
    /** Only the offset (vec3) of waves(), the same numbers, as a node that may stand anywhere: in a compute shader, or twice in one material. `surf` drives its water with it */
    offsetAt({ at, waterDepth, shore, spacing = .5 }) {
      const moved = (full ? engine.offset(vec2(at), spacing) : engine.offset(vec2(at), spacing).moved).mul(calm(waterDepth, shore)).toVar();
      if (waterDepth !== undefined && waterDepth !== Infinity) { const most = float(waterDepth).max(0).mul(.9); moved.y.assign(moved.y.clamp(most.negate(), most)); }
      return moved;
    },
    /** The water at a place of the game: { height (metres above the still water), normal [x, y, z] }. `place`: { waterDepth, shore } as in waves(), numbers */
    surfaceAt(x, z, { waterDepth, shore } = {}) {
      const share = calmShare(waterDepth, shore, state.height, o); if (!(share > 0)) return { height: 0, normal: [0, 1, 0] };
      const got = full ? addUp(rows, x + ox, z + oz, seconds % LOOP, o.choppiness, share, o.heightWaves) : addUp(rows, x + ox, z + oz, 0, o.choppiness, share), most = .9 * (waterDepth ?? Infinity), [sx, sz] = got.slope, l = Math.hypot(sx, 1, sz);
      return { height: Math.max(-most, Math.min(most, got.height)), normal: [-sx / l, 1 / l, -sz / l] };
    },
    dispose() { engine.dispose(); },
  };
  return sea;
}

/** A round sheet of water to lie under the camera: small cells near by, large ones far off, no seams. Arrays for a BufferGeometry; `spacing` is the size of a cell at
 *  each vertex, for waves(). near: metres of the smallest cell, far: metres to the rim, around: cells in one turn (160 computer, 96 phone) */
export function seaSheet({ near = .4, far = 4000, around = 160 } = {}) {
  const radii = []; for (let r = 0; r < far;) { r += Math.max(near, r * Math.PI * 2 / around); radii.push(Math.min(r, far)); }
  const position = new Float32Array((1 + radii.length * around) * 3), spacing = new Float32Array(1 + radii.length * around), index = []; spacing[0] = near;
  radii.forEach((r, i) => { const wide = Math.max(near, r * Math.PI * 2 / around); for (let j = 0; j < around; j++) { const at = 1 + i * around + j, a = (j + (i % 2) / 2) / around * Math.PI * 2; position[at * 3] = Math.cos(a) * r; position[at * 3 + 2] = Math.sin(a) * r; spacing[at] = wide; } });
  for (let j = 0; j < around; j++) index.push(0, 1 + (j + 1) % around, 1 + j);
  for (let i = 1; i < radii.length; i++) for (let j = 0; j < around; j++) {
    const a = 1 + (i - 1) * around + j, b = 1 + (i - 1) * around + (j + 1) % around, c = a + around, d = b + around;
    if (i % 2) index.push(a, b, c, b, d, c); else index.push(a, d, c, a, b, d);
  }
  return { position, spacing, index: new Uint32Array(index) };
}
