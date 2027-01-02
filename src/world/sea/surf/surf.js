/* createSurf: waves that break on a beach, run up it and back, round the player, out of the sea of `seawaves`. */
import { LONGEST, SURF, SURF_TIERS, TICK, hitList } from './numbers.js';
import { canRunSurf, surfField } from './field.js';
import { surfPictures } from './pictures.js';
import { surfWater } from './water.js';
import { surfDrops } from './drops.js';

/**
 * @param {object} THREE three/webgpu, r183 or newer for the surf itself; with an older one, or without WebGPU, the sea goes on as it is without it (.tier 'light')
 * @param {object} TSL   three/tsl
 * @param {object} options  any of SURF, and
 *   renderer   the renderer, initialised
 *   sea        what createSeaWaves() (seawaves) gave: wind, swell and directions are all told there
 *   ground     (x, z) => metres of the ground over the still water, for any place of the game; not a number = deep sea
 *   tier       'auto': 'full' where it can run, else 'light'. 'phone': the same surf in cells twice as large. 'light'. A phone should be given 'phone'. What it became is in .tier
 */
export function createSurf(THREE, TSL, { renderer = null, sea, ground, tier = 'auto', ...options } = {}) {
  const o = { ...SURF, ...options }, can = canRunSurf(THREE, TSL, renderer) && !!sea?.offsetAt, wanted = tier === 'auto' ? 'full' : tier, is = can && SURF_TIERS[wanted] ? wanted : 'light';
  if (tier !== 'auto' && tier !== is) console.warn(`partmoor surf: no '${tier}' here (WebGPU, three.js r183 or newer and the sea of createSeaWaves are needed), the sea goes on without breakers`);
  const { uniform, vec3, vec2, float } = TSL, group = new THREE.Group(); group.name = 'surf';
  if (is === 'light') return {
    tier: is, object: group, seconds: 0, ready: 0, settings: o, set() { return this; }, setOrigin() {}, update() {}, groundChanged() {}, takeHits: () => [], dispose() {},
    waves(place) { const w = sea.waves(place), deep = place.waterDepth === undefined || place.waterDepth === Infinity ? float(30) : float(place.waterDepth).toVarying(); return { ...w, lather: vec2(0, 1), glow: float(0), depth: deep, share: float(0), edge: TSL.smoothstep(0, .05, deep), through: deep.max(0).mul(-o.clearness).exp() }; },
    ground: () => ({ wet: float(0), film: float(0), bubbles: float(0), depth: float(0), lace: float(0) }),
  };
  const field = surfField(THREE, TSL, { renderer, sea, ground, tier: is, options: o }), pictures = surfPictures(THREE, is === 'phone' ? 1 : 4), hits = hitList();
  const sun = uniform(new THREE.Vector3(...o.sun).normalize()), sunColor = uniform(new THREE.Vector3(...o.sunColor)), skyColor = uniform(new THREE.Vector3(...o.skyColor)), foamAmount = uniform(o.foam), drops = uniform(o.drops), share = uniform(0), middle = uniform(new THREE.Vector2());
  const water = surfWater(THREE, TSL, { field, sea, pictures, share, middle, sun, foamAmount, fade: o.fade, clearness: o.clearness }), flying = surfDrops(THREE, TSL, { renderer, field, pictures, tier: is, sun, sunColor, skyColor, amount: drops }); group.add(flying.group);
  let left = 0, seconds = 0, ready = 0, ox = 0, oz = 0;
  const surf = {
    tier: is,
    /** Put it into the scene: rolling heads and spray */
    object: group,
    get seconds() { return seconds; },
    /** 0..1: how much of the surf is there. It rises over a second after the start and after a jump to somewhere else */
    get ready() { return ready; },
    /** Any of foam, drops, soak, sun, sunColor, skyColor, drySeconds, hitForce */
    set(next) {
      for (const k of ['foam', 'drops', 'soak', 'drySeconds', 'hitForce']) if (Number.isFinite(next[k])) o[k] = next[k];
      for (const [k, v] of [['sun', sun], ['sunColor', sunColor], ['skyColor', skyColor]]) if (next[k]) { o[k] = [...next[k]]; v.value.set(...next[k]); if (k === 'sun') v.value.normalize(); }
      foamAmount.value = o.foam; drops.value = o.drops; flying.group.visible = o.drops > 0; field.soak.value = o.soak; return surf;
    },
    get settings() { return { ...o }; },
    /** For a map whose [0, 0] moves: the same as for the sea, and right after it */
    setOrigin(x, z) { if (x === ox && z === oz) return; hits.shift(ox - x, oz - z); ox = x; oz = z; field.setOrigin(x, z); },
    /** Once per frame, after sea.update() and before drawing. x, z: the middle of the surf; the player, or better a place some metres in front of the camera. `whole`: read all the ground at once (behind a loading screen) */
    update(dt, x = 0, z = 0, whole = false) {
      if (field.follow(x, z, whole)) ready = 0;
      field.way.value.set(...sea.way); middle.value.set(x, z); dt = Math.min(LONGEST, Math.max(0, dt)); left += dt; seconds += dt; let ran = 0;
      while (left + 1e-9 >= TICK) { field.step(flying.step); left -= TICK; ran += TICK; }
      if (field.known < 1) ready = 0; else ready = Math.min(1, ready + dt);
      share.value = ready * ready * (3 - 2 * ready);
      if (ran > 0 || field.changed) field.publish(ran);
      if (ran > 0) field.askHits(ran, list => hits.report(list.filter(h => h.force >= o.hitForce), seconds));
    },
    /** The ground is not what it was (a tile of the map has come): it is read again over the next frames, and the water stays */
    groundChanged() { field.reread(); },
    /** Where waves have hit the shore since the last call, a few frames late: [{ x, z, force: kN on a metre of shore, loud: 0..1 }]. A wave is told once where it comes ashore */
    takeHits() { return hits.take(); },
    waves: water.waves, ground: water.ground,
    /** For a part that reads this water in shaders of its own (`seaspray`). read(at, turn): the cell at a place of the game, in a compute shader or a vertex: water = depth, depth x speed along x and z,
     *  ground over the still water; air.w = tumbling right now. `turn`, 0 or 1, says which of the two sets is the last one: make a shader for each. The ground is the same in both.
     *  way: where the waves go, a node; middle: where the square lies round, x and z; radius: metres that count; cell: metres */
    probe: { get turn() { return field.turn; }, cell: field.dx, radius: field.half - 1.2, get middle() { return [middle.value.x, middle.value.y]; }, read: field.read, whiten: field.whiten, way: field.way },
    dispose() { flying.dispose(); field.dispose(); pictures.dispose(); group.removeFromParent(); },
  };
  return surf.set({});
}

/** A square sheet of water with a point on every cell of the surf, and larger and larger cells from there to the horizon: one mesh for surf and sea. Arrays for a BufferGeometry, `spacing` for
 *  waves(). It must lie with its middle on a cell: give surfSheetAt() as its place. rim: cells from the surf to the horizon, far: metres to it. 'light' gets the one of 'phone' */
export function surfSheet({ tier = 'full', rim = 48, far = 4000 } = {}) {
  const { cell, cells } = SURF_TIERS[tier] ?? SURF_TIERS.phone, half = (cells - 1) / 2, n = cells + 2 * rim, line = Float32Array.from({ length: n }, (_, i) => { const d = i - (n - 1) / 2, over = Math.max(0, Math.abs(d) - half); return Math.sign(d) * (Math.min(Math.abs(d), half) * cell + over * cell + (far - half * cell - rim * cell) * (over / rim) ** 4); });
  const position = new Float32Array(n * n * 3), spacing = new Float32Array(n * n), index = new Uint32Array((n - 1) * (n - 1) * 6), wide = i => Math.max(line[Math.min(n - 1, i + 1)] - line[i], line[i] - line[Math.max(0, i - 1)]);
  let k = 0;
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const i = z * n + x; position[i * 3] = line[x]; position[i * 3 + 2] = line[z]; spacing[i] = Math.max(wide(x), wide(z));
    if (x < n - 1 && z < n - 1) { index.set([i, i + n, i + 1, i + 1, i + n, i + n + 1], k); k += 6; }
  }
  return { position, spacing, index };
}
/** Where to lay the sheet: the cell nearest to the place given to update(). origin: as in setOrigin() */
export function surfSheetAt(x, z, { tier = 'full', origin = [0, 0] } = {}) { const { cell } = SURF_TIERS[tier] ?? SURF_TIERS.phone; return [Math.round((x + origin[0]) / cell) * cell - origin[0], Math.round((z + origin[1]) / cell) * cell - origin[1]]; }
