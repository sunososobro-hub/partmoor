/* partmoor 0.58.0 forest | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* A wood on a hillside: give it a rectangle, the height of the ground and a seed, and it plants the trees and what grows under them.
 * Trees stand close together with thickets and small clearings, no rows; the same place grows the same tree on every device, so neighbouring
 * rectangles fit together. Near trees have real branches, further ones fewer, distant ones are pictures of the same tree; they dissolve
 * into one another. Leaves let the sun through. Beyond the last tree the ground itself is drawn as crowns, see `createForestGround`.
 * For three.js r180 or newer with WebGPURenderer (it falls back to WebGL 2 by itself). The game hands over `THREE` (three/webgpu) and `TSL`
 * (three/tsl); neither is imported here. Plants: meshmoor, styles/modern/realistic/nature/forest. *
 * This file only passes the public names on; the code is in forest/ (kinds.js has the defaults). */

const { smoothBetween: smooth, smoothBetween } = (() => {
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
return { smoothBetween, smoothBetween };
})();

// forest: the defaults and everything that can grow.

const FOREST_DEFAULTS = {
  seed: 1,
  spacing: 4.5,                 // metres between big trees where the wood is thickest
  young: 3.2,                   // the same for the young trees between them
  under: 1.05,                  // the same for ferns and shrubs
  levels: [30, 85, 340],        // metres: branches -> fewer branches -> pictures -> gone (the ground is drawn as crowns from there)
  underLevels: [11, 26, 58],
  blend: .07,                   // how much of a distance is used to change over
  chunk: 24, underChunk: 8,     // metres; what is behind the camera is skipped in squares this big
  buildMs: 2,                   // time per frame for newly reached undergrowth
  wind: [.8, .6], sway: 1,      // direction, strength
  sink: 11,                     // metres a tree goes down into the drawn crowns at the last distance, instead of fading; 0 = fade
  farShadow: true,              // the pictures throw shadows too
};
/** Everything that can grow, and where it likes to be. big / young / under = which layer; a game may leave kinds out. */
const FOREST_KINDS = {
  tree_slim_a: 'big', tree_slim_b: 'big', tree_round_a: 'big', tree_round_b: 'big', cryptomeria_a: 'big', cryptomeria_b: 'big', bamboo_clump: 'big',
  sapling_a: 'young', sapling_b: 'young', shrub_wild: 'under', weed_flower: 'under', fern_clump: 'under', giant_taro: 'under', silvergrass: 'under',
};

// forest: repeatable chance by place, shared by the rules, the drawing and the bank.

const hash = (x, z, salt) => { let n = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) + Math.imul(salt | 0, 1442695041) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); n = Math.imul(n ^ n >>> 15, 1911520717); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
const noise = (x, z, salt) => { const i = Math.floor(x), j = Math.floor(z), u = smooth(0, 1, x - i), v = smooth(0, 1, z - j), a = hash(i, j, salt), b = hash(i + 1, j, salt), c = hash(i, j + 1, salt), d = hash(i + 1, j + 1, salt); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
const pickOf = (list, r) => { let sum = 0; for (const [, w] of list) sum += w; r *= sum; for (const [k, w] of list) if ((r -= w) < 0) return k; return list[list.length - 1][0]; };

// forest: what grows where, without any drawing.

/**
 * The rules, without any drawing. Same options as createForest.
 * @returns {{thick(x, z), big(x0, z0, x1, z1), young(...), under(...)}}  thick = 0 clearing .. 1 thicket; the others list plants in a rectangle:
 *   {kind, x, y, z, scale, yaw, stretch, hue, bright}
 */
function forestRules(opts = {}) {
  const o = { ...FOREST_DEFAULTS, ...opts }, S = (o.seed | 0) * 97, height = o.height || (() => 0), trees = o.trees || (() => 1), plants = o.plants || trees, edge = o.edge || (() => 0);
  const has = k => !o.kinds || o.kinds.includes(k), only = l => l.filter(([k, w]) => w > 0 && has(k));
  const cedar = o.cedar || ((x, z, h) => smooth(500, 1200, h)), bamboo = o.bamboo || ((x, z, h) => .8 * (1 - smooth(700, 1100, h)));
  // two sizes of unevenness: whole thickets and clearings, and gaps of a few trees
  const thick = (x, z) => Math.max(0, Math.min(1, .74 + 1.15 * (noise(x / 74, z / 74, S + 1) - .5) + .75 * (noise(x / 19, z / 19, S + 2) - .5)));
  const mod3 = v => (v % 3 + 3) % 3, look = (i, j, s) => ({ yaw: ([0, 5, 1, 6, 2, 7, 3, 8, 4][mod3(i) * 3 + mod3(j)] + hash(i, j, s) * .7) * .69813,   // two of a kind side by side always face different ways
     stretch: .88 + .26 * hash(i, j, s + 1), hue: hash(i, j, s + 2) * 2 - 1, bright: .82 + .36 * hash(i, j, s + 3) });
  const memo = new Map(), cell = (i, j, make) => { const k = (i + 8388608) * 16777216 + j + 8388608; let v = memo.get(k); if (v === undefined) { if (memo.size > 60000) memo.clear(); memo.set(k, v = make()); } return v; };
  function bigAt(i, j) { return cell(i, j, () => {
    const x = (i + hash(i, j, S + 10)) * o.spacing, z = (j + hash(i, j, S + 11)) * o.spacing, t = thick(x, z);
    if (hash(i, j, S + 12) >= trees(x, z) * smooth(.08, .28, t)) return null;
    return { x, z, t, rank: hash(i, j, S + 13), scale: (.76 + .70 * hash(i, j, S + 14) ** 2.6) * (.86 + .22 * t) };   // most are middling, a few are giants
  }); }
  const stands = (i, j) => { const a = bigAt(i, j); if (!a) return null; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const b = (u || v) && bigAt(i + u, j + v); if (b && b.rank > a.rank && Math.hypot(a.x - b.x, a.z - b.z) < o.spacing * .32 * (a.scale + b.scale)) return null; } return a; };
  function bigKind(a, i, j) {
    const h = height(a.x, a.z), c = cedar(a.x, a.z, h) * smooth(.34, .52, noise(a.x / 60, a.z / 60, S + 20) * .7 + .3 * hash(i, j, S + 21) + cedar(a.x, a.z, h) * .15), b = bamboo(a.x, a.z, h) * smooth(.63, .71, noise(a.x / 31, a.z / 31, S + 22)), r = hash(i, j, S + 23);
    if (r < b && has('bamboo_clump')) return 'bamboo_clump';
    const l = only([['cryptomeria_a', c * 1.2], ['cryptomeria_b', c * .8], ['tree_round_a', (1 - c) * (.5 + a.t)], ['tree_round_b', (1 - c) * 1.1], ['tree_slim_a', (1 - c) * .7], ['tree_slim_b', (1 - c) * .6]]);
    return l.length ? pickOf(l, hash(i, j, S + 24)) : null;
  }
  const over = (size, x0, z0, x1, z1, one) => { const out = []; for (let j = Math.floor(z0 / size); j <= Math.floor(z1 / size); j++) for (let i = Math.floor(x0 / size); i <= Math.floor(x1 / size); i++) { const p = one(i, j); if (p && p.x >= x0 && p.x < x1 && p.z >= z0 && p.z < z1) out.push(p); } return out; };
  // which of the big trees stay with fewer and fewer: first every third one in each direction, so that few are still spread evenly
  const rankOf = (i, j) => mod3(i) || mod3(j) ? (1 + hash(i, j, S + 80) * 8) / 9 : hash(i, j, S + 80) / 9;
  const nearTrunk = (x, z, d) => { const i = Math.floor(x / o.spacing), j = Math.floor(z / o.spacing); for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const b = stands(i + u, j + v); if (b && Math.hypot(b.x - x, b.z - z) < d) return true; } return false; };
  return {
    thick,
    /** trees() has a new answer in this rectangle */
    forget(x0, z0, x1, z1) { const s = o.spacing; for (let j = Math.floor(z0 / s) - 2; j <= Math.floor(z1 / s) + 2; j++) for (let i = Math.floor(x0 / s) - 2; i <= Math.floor(x1 / s) + 2; i++) memo.delete((i + 8388608) * 16777216 + j + 8388608); },
    big: (...r) => over(o.spacing, ...r, (i, j) => { const a = stands(i, j), kind = a && bigKind(a, i, j); return kind ? { kind, x: a.x, y: height(a.x, a.z) - .08, z: a.z, scale: a.scale, ...look(i, j, S + 30) } : null; }),
    /** Of the big trees only those of rank < share, without looking at the others: {..., rank, chance}. wanted(p) has x, z and rank and may say no */
    sparse(x0, z0, x1, z1, share, wanted = () => true) {
      const s = o.spacing, step = share <= 1 / 9 ? 3 : 1, out = [], first = v => Math.ceil(Math.floor(v / s) / step) * step;
      for (let j = first(z0); j <= Math.floor(z1 / s); j += step) for (let i = first(x0); i <= Math.floor(x1 / s); i += step) {
        const rank = rankOf(i, j); if (rank >= share) continue; const x = (i + hash(i, j, S + 10)) * s, z = (j + hash(i, j, S + 11)) * s; if (!(x >= x0 && x < x1 && z >= z0 && z < z1)) continue;
        const p = { x, z, rank }; if (!wanted(p)) continue; const a = stands(i, j), kind = a && bigKind(a, i, j); if (kind) out.push({ ...p, kind, y: height(x, z) - .08, scale: a.scale, chance: hash(Math.round(x * 100), Math.round(z * 100), 7), ...look(i, j, S + 30) });
      }
      return out;
    },
    young: (...r) => over(o.young, ...r, (i, j) => {
      const x = (i + hash(i, j, S + 40)) * o.young, z = (j + hash(i, j, S + 41)) * o.young, e = edge(x, z), t = thick(x, z);
      if (hash(i, j, S + 42) >= trees(x, z) * Math.max(.34, .85 * (1 - smooth(.2, .6, t)), .8 * e) || nearTrunk(x, z, 1.3)) return null;
      const l = only([['sapling_a', 1], ['sapling_b', .8]]); return l.length ? { kind: pickOf(l, hash(i, j, S + 43)), x, y: height(x, z) - .05, z, scale: .62 + .95 * hash(i, j, S + 44) ** 1.7, ...look(i, j, S + 50) } : null;
    }),
    under: (...r) => over(o.under, ...r, (i, j) => {
      const x = (i + hash(i, j, S + 60)) * o.under, z = (j + hash(i, j, S + 61)) * o.under, e = edge(x, z), t = thick(x, z), sun = Math.max(e, 1 - smooth(.12, .5, t)), clump = noise(x / 4.5, z / 4.5, S + 62);
      if (hash(i, j, S + 63) >= plants(x, z) * (.60 + .40 * Math.max(sun, smooth(.35, .6, clump))) || nearTrunk(x, z, .45)) return null;
      const g = noise(x / 7, z / 7, S + 64), l = only([['silvergrass', sun * (g > .5 ? 1.1 : .12)], ['weed_flower', sun * (g < .55 ? 1 : .2)], ['shrub_wild', .18 + .5 * sun], ['fern_clump', (1 - sun) * (g > .45 ? 1.1 : .5) + .06], ['giant_taro', (1 - sun) * (g < .42 ? .6 : .07)]]);
      if (!l.length) return null; const kind = pickOf(l, hash(i, j, S + 65));
      return { kind, x, y: height(x, z) - .03, z, scale: (kind === 'silvergrass' ? .55 : .6) + .75 * hash(i, j, S + 66) ** 1.4, ...look(i, j, S + 70) };
    }),
  };
}

/**
 * Which copies of a plant to draw at a distance: [[level, from, to], ...]. A pixel with a number between from and to belongs to that copy,
 * so while one dissolves into the next every pixel is drawn exactly once and nothing jumps.
 */
function forestLevels(d, levels, blend = .07) {
  const t = levels.map(b => smooth(b * (1 - blend), b * (1 + blend), d)), out = [];
  for (let k = 0; k < levels.length; k++) { const from = t[k], to = k ? t[k - 1] : 1; if (to > from + 1e-4) out.push([k, from, to]); }
  return out;
}

// forest: loading the plants, and the one material of leaves and bark.

/** Loads the plants. `load(name)` resolves to a glTF as GLTFLoader gives it, name = 'tree_slim_a', 'tree_slim_a_mid' ...; a plant that fails is left out. */
async function loadForestPlants(THREE, load, kinds = Object.keys(FOREST_KINDS)) {
  const plants = {}, maps = {}; let first;
  await Promise.all(kinds.map(async kind => {
    try {
      plants[kind] = await Promise.all(['', '_mid', '_far'].map(async (s, level) => {
        let mesh; (await load(kind + s)).scene.traverse(q => { if (q.isMesh) mesh ??= q; }); const g = mesh.geometry, m = mesh.material;
        if (m.map) { const k = level === 2 ? 'far' : 'near'; if (!maps[k]) { maps[k] = m.map; if (m.normalMap) maps.normal = m.normalMap; } }
        else if (g.attributes.uv && g.attributes.uv1) { const w = g.attributes.uv1.clone(); for (let i = 0; i < w.count; i++) w.setX(i, Math.max(.06, g.attributes.uv.getY(i))); g.setAttribute('uv1', w); g.userData.plain = true; }   // blades without a picture
        return g;
      }));
    } catch (e) { first ??= e; delete plants[kind]; }
  }));
  if (!Object.keys(plants).length) throw first || new Error('partmoor forest: no plants');
  for (const t of Object.values(maps)) { t.anisotropy = 8; t.needsUpdate = true; }
  return { plants, maps };
}

/** The leaves and bark: one material for all near plants, one for the far pictures. `from` = where the shader finds a corner of a plant, see forestSheet; without it in the geometry. */
function forestMaterial(THREE, TSL, u, { map, normalMap, far, from, coverage = true }) {
  const { Fn, attribute, uv, texture, varying, vec2, vec3, vec4, float, positionWorld, cameraViewMatrix, normalView, positionViewDirection, diffuseColor, interleavedGradientNoise, screenCoordinate, mix, smoothstep, sin, cos } = TSL;
  const { position: positionGeometry, normal: normalGeometry, place, at, look, show: shown, move, colour: painted, lean } = from || { position: TSL.positionGeometry, normal: TSL.normalGeometry, place: uv(), at: attribute('plantAt', 'vec4'), look: attribute('plantLook', 'vec4'), show: attribute('plantShow', 'vec2'), move: attribute('uv1', 'vec2'), colour: attribute('color', 'vec4') };
  const show = varying(shown), shade = varying(painted).rgb, spot = from ? varying(place) : place, pictured = from ? spot.x.greaterThan(-4) : null;   // in a sheet, plants without a picture stand beside those with one
  const turn = v => { const c = cos(look.x), s = sin(look.x); return vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))); };
  const leaf = varying(smoothstep(.02, .05, move.x)), branch = varying(move.y), tint = varying(look.zw), nWorld = varying(lean ? turn(normalGeometry).sub(vec3(lean.x, 0, lean.y).mul(.8)).normalize() : turn(normalGeometry)), up = varying(positionGeometry.y);
  const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide, alphaTest: .5 }); m.shadowSide = THREE.DoubleSide; m.alphaToCoverage = coverage;
  m.positionNode = Fn(() => {
    const p = turn(positionGeometry.mul(vec3(1, look.y, 1))).mul(at.w).toVar(), h = p.y.max(0), slow = sin(u.time.mul(.8).sub(at.x.mul(u.wind.x).add(at.z.mul(u.wind.y)).mul(.055))), own = sin(u.time.mul(1.7).add(at.x.mul(1.3)).add(at.z.mul(2.1)));
    p.xz.addAssign(u.wind.mul(slow.mul(.6).add(own.mul(.3)).add(.55)).mul(h.div(12).pow(1.6)).mul(.22).mul(u.sway));
    p.addAssign(vec3(sin(u.time.mul(3.1).add(move.y.mul(43))), sin(u.time.mul(4.3).add(move.y.mul(71))).mul(.7), cos(u.time.mul(3.7).add(move.y.mul(29)))).mul(move.x).mul(at.w).mul(u.sway).mul(slow.mul(.5).add(1)).mul(.026));
    if (lean) p.y.addAssign(turn(positionGeometry).mul(at.w).xz.dot(lean));      // stands on a slope: its foot follows the ground
    return p.add(at.xyz);
  })();
  const colour = Fn((_, { material }) => {
    const st = spot, seen = map ? texture(map, st) : vec4(1), t = pictured ? pictured.select(seen, vec4(1)) : seen, a = float(t.a).toVar(), n = interleavedGradientNoise(screenCoordinate.xy.floor());
    if (map) { const px = st.mul(map.image.width), size = px.dFdx().length().max(px.dFdy().length()).max(1); a.mulAssign(size.log2().mul(far ? .16 : .24).add(1)); }   // small copies of a cut-out picture lose their leaves: give them back
    if (map && !material.isShadowPassMaterial) {     // a card seen from its edge is only a streak: take it away. Of the crossed far pictures keep the one that faces us
      const g = positionWorld.dFdx().cross(positionWorld.dFdy()).normalize(), f = g.dot(u.eye.sub(positionWorld).normalize()).abs(); a.mulAssign(mix(1, far ? smoothstep(.22, .58, f) : smoothstep(.04, .30, f), pictured ? pictured.select(leaf, 0) : leaf));
    }
    a.mulAssign(n.greaterThanEqual(show.x).and(n.lessThan(show.y)).select(1, 0));
    if (u.clear && !material.isShadowPassMaterial) a.mulAssign(n.lessThan(smoothstep(u.clear.mul(.72), u.clear, u.eye.distance(positionWorld))).or(u.clear.lessThanEqual(0)).select(1, 0));   // nothing between the camera and the person it follows
    const c = t.rgb.mul(shade).toVar(); if (far) c.mulAssign(smoothstep(.022, .125, t.g).mul(.70).add(.50));   // a picture has no clumps that turn away from the sun: give it back their light and dark
    const hue = mix(vec3(1.13, 1.04, .74), vec3(.80, .97, .98), tint.x.mul(.5).add(.5));
    c.mulAssign(mix(vec3(tint.y), hue.mul(tint.y).mul(branch.mul(.26).add(.87)), leaf)); return vec4(c, a);
  });
  m.colorNode = colour();
  m.normalNode = Fn(() => {
    const n = nWorld.normalize().toVar();
    if (far) { const v = u.eye.sub(positionWorld).normalize(); n.assign(n.add(v.mul(vec3(1, .35, 1)).mul(.75)).normalize()); }   // a flat picture stands for a round crown: its middle bulges towards us
    const w = cameraViewMatrix.mul(vec4(n, 0)).xyz.toVar();
    if (normalMap) { const bump = texture(normalMap, spot).xyz.mul(2).sub(1).mul(vec3(1, 1, 0)).mul(.42); w.addAssign(pictured ? pictured.select(bump, vec3(0)) : bump); }   // each leaf a little its own way; close enough to do it on the screen
    return w.normalize();
  })();
  m.receivedShadowPositionNode = positionWorld.add(u.sun.mul(leaf.mul(far ? 1.5 : 1.1)));   // light gets through the outer metre of leaves
  class LeafLight extends THREE.PhongLightingModel {
    constructor() { super(false); }
    direct({ lightDirection, lightColor, reflectedLight }) {
      const nl = normalView.dot(lightDirection), day = mix(nl.clamp(), nl.add(.35).div(1.35).clamp(), leaf);
      const thin = smoothstep(.30, .85, shade.g), rim = float(1).sub(normalView.dot(positionViewDirection).abs()), into = positionViewDirection.negate().dot(lightDirection).clamp().pow(3);
      const through = leaf.mul(thin).mul(into.mul(rim.mul(.75).add(.25)).mul(1.5).add(nl.negate().clamp().mul(.30)).add(.05));
      reflectedLight.directDiffuse.addAssign(lightColor.mul(diffuseColor.rgb).mul(vec3(day).add(vec3(1.35, 1.45, .42).mul(through).mul(u.glow))).div(Math.PI));
    }
  }
  m.setupLightingModel = () => new LeafLight(); return m;
}

// forest: a wood in a given rectangle.

/**
 * @param {object} THREE  three/webgpu     @param {object} TSL  three/tsl
 * @param {object} o  FOREST_DEFAULTS plus
 *   area           [x0, z0, x1, z1] in metres
 *   assets         from loadForestPlants
 *   height(x, z)   height of the ground
 *   trees(x, z)    0..1, how much of the wood may stand here: 0 on a road, in a river, in a house
 *   plants(x, z)   the same for the undergrowth (default: like trees)
 *   edge(x, z)     0..1, open places in the sun such as a roadside: silvergrass, shrubs and flowers there, ferns and taro in the shade
 *   cedar(x, z, h), bamboo(x, z, h)   0..1; by default cedars come in from 500 m up and bamboo stays below 1,100 m
 *   sun            a DirectionalLight, followed every frame
 * @returns {{object, update(dt, camera), setAmount(0..1), uniforms, rules, coverMap(size), stats(), dispose()}}
 */
function createForest(THREE, TSL, opts) {
  const o = { ...FOREST_DEFAULTS, ...opts }, [x0, z0, x1, z1] = o.area, { plants, maps } = o.assets, rules = forestRules({ ...o, kinds: Object.keys(plants) }), object = new THREE.Group(), W = Math.hypot(...o.wind) || 1;
  const uniforms = { time: TSL.uniform(0), eye: TSL.uniform(new THREE.Vector3()), sun: TSL.uniform(new THREE.Vector3(.4, .8, .4)), wind: TSL.uniform(new THREE.Vector2(o.wind[0] / W, o.wind[1] / W)), sway: TSL.uniform(o.sway), glow: TSL.uniform(1) };
  const mats = { near: forestMaterial(THREE, TSL, uniforms, { map: maps.near, normalMap: maps.normal }), far: forestMaterial(THREE, TSL, uniforms, { map: maps.far, far: true }), plain: forestMaterial(THREE, TSL, uniforms, {}) };
  // plants are kept as plain numbers, square by square: x, y, z, scale, yaw, stretch, hue, bright, kind, order
  const kinds = Object.keys(plants), F = 10, order = new Map(kinds.map((k, i) => [k, i]));
  const flat = list => { const a = new Float32Array(list.length * F); list.forEach((p, i) => a.set([p.x, p.y, p.z, p.scale, p.yaw, p.stretch, p.hue, p.bright, order.get(p.kind), hash(Math.round(p.x * 100), Math.round(p.z * 100), 7)], i * F)); return a; };
  const chunks = [], count = new Array(kinds.length).fill(0); let total = 0;
  for (let z = z0; z < z1; z += o.chunk) for (let x = x0; x < x1; x += o.chunk) {
    const r = [x, z, Math.min(x1, x + o.chunk), Math.min(z1, z + o.chunk)], list = [...rules.big(...r), ...rules.young(...r)]; if (!list.length) continue;
    let lo = Infinity, hi = -Infinity; for (const p of list) { lo = Math.min(lo, p.y); hi = Math.max(hi, p.y + 27 * p.scale); count[order.get(p.kind)]++; } total += list.length;
    chunks.push({ data: flat(list), box: new THREE.Box3(new THREE.Vector3(r[0] - 6, lo - 1, r[1] - 6), new THREE.Vector3(r[2] + 6, hi, r[3] + 6)) });
  }
  const underMax = Math.ceil(Math.PI * (o.underLevels[2] * (1 + o.blend) + o.underChunk) ** 2 / o.under ** 2), around = 30;   // metres round the camera where trees are drawn even behind it: their shadows may fall into the picture
  const sets = kinds.map((kind, k) => plants[kind].map((g, level) => {
    const small = FOREST_KINDS[kind] === 'under', max = Math.max(1, small ? Math.ceil(underMax * .6) : count[k]), b = new THREE.InstancedBufferGeometry(); for (const n of ['position', 'normal', 'uv', 'uv1', 'color']) if (g.attributes[n]) b.setAttribute(n, g.attributes[n]); b.setIndex(g.index); b.instanceCount = 0;
    const put = (n, size) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size); a.setUsage(THREE.DynamicDrawUsage); b.setAttribute(n, a); return a; }, at = put('plantAt', 4), look = put('plantLook', 4), show = put('plantShow', 2);
    const mesh = new THREE.Mesh(b, g.userData.plain ? mats.plain : level === 2 ? mats.far : mats.near); mesh.name = kind + ['', '_mid', '_far'][level]; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.castShadow = small ? level === 0 : level < 2 || o.farShadow; mesh.receiveShadow = true; mesh.visible = false; object.add(mesh);
    return { mesh, b, at, look, show, max, n: 0, tris: g.index.count / 3 };
  }));
  const under = new Map(), frustum = new THREE.Frustum(), M = new THREE.Matrix4(), last = new THREE.Matrix4(), eye = uniforms.eye.value, box = new THREE.Box3(), dir = new THREE.Vector3(); let todo = [], cx = Infinity, cz = Infinity, near = [], amount = 1, dirty = true;
  function place(a, levels) {
    for (let p = 0; p < a.length; p += F) {
      if (a[p + 9] >= amount) continue; const d = Math.hypot(a[p] - eye.x, a[p + 1] - eye.y, a[p + 2] - eye.z) * (levels === o.levels ? 1 / Math.max(.6, Math.min(1.25, a[p + 3])) : 1), end = levels[2] * (1 + o.blend); if (d > end) continue;
      const gone = o.sink && levels === o.levels ? smooth(end * .82, end, d) : 0;
      for (const [level, from, to] of forestLevels(d, o.sink && levels === o.levels ? [levels[0], levels[1], end * 2] : levels, o.blend)) {
        const s = sets[a[p + 8]][level]; if (s.n >= s.max) continue; const i = s.n++; s.at.array.set(a.subarray(p, p + 4), i * 4); s.at.array[i * 4 + 1] -= gone * o.sink; s.look.array.set(a.subarray(p + 4, p + 8), i * 4); s.show.array[i * 2] = from; s.show.array[i * 2 + 1] = to >= 1 ? 2 : to;
      }
    }
  }
  return {
    object, uniforms, rules, count: total, get busy() { return todo.length > 0; },
    update(dt, camera) {
      uniforms.time.value = (uniforms.time.value + dt) % 3600; camera.updateMatrixWorld(); eye.setFromMatrixPosition(camera.matrixWorld);
      if (o.sun) { uniforms.sun.value.copy(dir.subVectors(o.sun.position, o.sun.target.position).normalize()); }
      const c = o.underChunk, X = Math.floor(eye.x / c), Z = Math.floor(eye.z / c);
      if (X !== cx || Z !== cz) {
        cx = X; cz = Z; near = []; const R = Math.ceil(o.underLevels[2] * (1 + o.blend) / c); for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const ax = (X + i) * c, az = (Z + j) * c; if (ax < x1 && ax + c > x0 && az < z1 && az + c > z0 && Math.hypot(i, j) <= R + .7) near.push([Math.hypot(i, j), `${X + i},${Z + j}`]); }
        near.sort((a, b) => a[0] - b[0]); near = near.map(n => n[1]); const keep = new Set(near); for (const k of under.keys()) if (!keep.has(k)) under.delete(k); todo = near.filter(k => !under.has(k)); dirty = true;
      }
      const t0 = performance.now(); while (todo.length) { const k = todo.shift(), [i, j] = k.split(',').map(Number), l = rules.under(Math.max(x0, i * c), Math.max(z0, j * c), Math.min(x1, i * c + c), Math.min(z1, j * c + c)); let lo = Infinity, hi = -Infinity; for (const p of l) { lo = Math.min(lo, p.y); hi = Math.max(hi, p.y + 3); } under.set(k, l.length ? { data: flat(l), box: new THREE.Box3(new THREE.Vector3(i * c - 2, lo - 1, j * c - 2), new THREE.Vector3(i * c + c + 2, hi, j * c + c + 2)) } : { data: new Float32Array(0), box: new THREE.Box3() }); dirty = true; if (performance.now() - t0 > o.buildMs) break; }
      M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); if (!dirty && M.equals(last)) return; last.copy(M); dirty = false;
      frustum.setFromProjectionMatrix(M, camera.coordinateSystem, camera.reversedDepth); for (const s of sets) for (const l of s) l.n = 0;
      // trees just outside the picture still throw their shadow into it
      const seen = q => frustum.intersectsBox(q.box) || (box.copy(q.box).distanceToPoint(eye) < around);
      for (const q of chunks) if (seen(q)) place(q.data, o.levels);
      for (const k of near) { const q = under.get(k); if (q && q.data.length && frustum.intersectsBox(q.box)) place(q.data, o.underLevels); }
      for (const s of sets) for (const l of s) { l.b.instanceCount = l.n; l.mesh.visible = l.n > 0; if (l.n) for (const a of [l.at, l.look, l.show]) { a.clearUpdateRanges(); a.addUpdateRange(0, l.n * a.itemSize); a.needsUpdate = true; } }
    },
    /** for weak machines, see `quality`: a share of the plants is left out, always the same ones first */
    setAmount(k) { amount = Math.max(0, Math.min(1, k)); dirty = true; },
    /** the wood from above, for the ground under it: red = how much is covered by crowns. size x size, over the whole area */
    coverMap(size = 256) {
      const a = new Float32Array(size * size), w = x1 - x0, d = z1 - z0; for (const q of chunks) for (let p = 0; p < q.data.length; p += F) { const small = FOREST_KINDS[kinds[q.data[p + 8]]] !== 'big', r = (small ? 1.4 : 4.6) * q.data[p + 3], cx = (q.data[p] - x0) / w * size, cy = (q.data[p + 2] - z0) / d * size, R = r / w * size * 1.25; for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(size - 1, cy + R); y++) for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(size - 1, cx + R); x++) a[y * size + x] += .85 * (1 - smooth(.35, 1, Math.hypot(x + .5 - cx, y + .5 - cy) / R)); }
      const b = new Uint8Array(size * size * 4); for (let i = 0; i < a.length; i++) { b[i * 4] = 255 * (1 - Math.exp(-1.6 * a[i])); b[i * 4 + 3] = 255; } const t = new THREE.DataTexture(b, size, size); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
    },
    /** what the last update put on the screen (without shadows) */
    stats() { let triangles = 0, calls = 0, shown = 0; const by = {}; for (const s of sets) for (const l of s) if (l.n) { triangles += l.n * l.tris; calls++; shown += l.n; by[l.mesh.name] = l.n; } return { triangles, calls, shown, trees: total, by }; },
    dispose() { for (const s of sets) for (const l of s) l.b.dispose(); for (const m of Object.values(mats)) m.dispose(); object.removeFromParent(); },
  };
}

// forest: the trees beyond the last pictures, one flat picture each that is turned to the camera, fewer the farther away; more of them on ridges.

/** Of `createForestAround`'s option `distant`. The trees are the same ones as near by, so none jumps: one after the other goes down into the drawn crowns */
const FOREST_DISTANT = {
  to: 1600,            // metres: the farthest tree
  most: 16000,         // how many fit at once
  share: .75,          // how many of the big trees are left where the pictures end
  fewer: 2,            // how fast they get fewer: share * (from / distance) ** fewer
  ridge: .5,           // on a ridge so many more: + ridge * from / distance. They break the smooth line against the sky
  ridgeReach: 45,      // metres to both sides that are looked at to find one
  ridgeRise: [2, 7],   // so much higher than what lies around: from here on, full from there on
  chunk: 54,           // metres; what is behind the camera is skipped in squares this big
  buildMs: 1.5,        // time per frame for planting
  light: 1.5,          // times that of the nearer pictures: as bright as the drawn crowns they stand between
  again: 2,            // seconds after which ready() is asked again
};

/** Share of the trees at `d` metres; `ridge` 0..1 */
const distantShare = (o, from, d, ridge = 0) => Math.min(1, o.share * (from / Math.max(from, d)) ** o.fewer + ridge * o.ridge * from / Math.max(from, d));
/** How far away a tree is seen that `rank` (0..1) others stand before */
function distantEnd(o, from, rank, ridge) {
  if (distantShare(o, from, from, ridge) <= rank) return 0; if (distantShare(o, from, o.to, ridge) > rank) return o.to;
  let a = from, b = o.to; for (let i = 0; i < 9; i++) { const m = (a + b) / 2; if (distantShare(o, from, m, ridge) > rank) a = m; else b = m; } return a;
}
/** 0..1: does the land fall away to both sides of this place? */
function ridgeAt(o, height, x, z) {
  const r = o.ridgeReach, h = height(x, z), side = (a, b) => h - Math.max(height(x + a, z + b), height(x - a, z - b)), q = r * .7071;
  return smoothBetween(o.ridgeRise[0], o.ridgeRise[1], Math.max(side(r, 0), side(0, r), side(q, q), side(q, -q)));
}

/** Leaves let light through by how light they are painted. A whole crown does not: against the sun a ridge would glow yellow. So they are painted dark, and `light` of each tree makes up for it */
const Dim = .3;
/** The picture of a tree from one side as four triangles, out of the crossed pictures of its last level. Its face looks along +z */
function flatPlant(THREE, g) {
  const { position: P, uv: U, uv1: M, color: C } = g.attributes, I = g.index.array, own = new Set([I[0], I[1], I[2]]);
  for (let grown = true; grown;) { grown = false; for (let i = 0; i < I.length; i += 3) { const t = [I[i], I[i + 1], I[i + 2]]; if (t.some(c => own.has(c)) && !t.every(c => own.has(c))) { t.forEach(c => own.add(c)); grown = true; } } }   // the first picture of them
  const list = [...own], pick = (f, s) => list.reduce((a, b) => f(b) * s > f(a) * s ? b : a), X = i => P.getX(i), Y = i => P.getY(i), l = pick(X, -1), r = pick(X, 1), b = pick(Y, -1), t = pick(Y, 1), out = new THREE.BufferGeometry(), p = [], n = [], u = [], m = [], c = [];
  for (const [k, ny, nz] of [[0, .1, .7], [.5, .35, .7], [1, .8, .45]]) for (const [side, nx] of [[l, -.6], [r, .6]]) {
    p.push(X(side), Y(b) + (Y(t) - Y(b)) * k, 0); const w = 1 / Math.hypot(nx, ny, nz); n.push(nx * w, ny * w, nz * w);
    u.push(U.getX(side), U.getY(b) + (U.getY(t) - U.getY(b)) * k); m.push(M.getX(t), M.getY(t)); c.push(C.getX(t) * Dim, C.getY(t) * Dim, C.getZ(t) * Dim);
  }
  out.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4]); for (const [name, a, size] of [['position', p, 3], ['normal', n, 3], ['uv', u, 2], ['uv1', m, 2], ['color', c, 3]]) out.setAttribute(name, new THREE.BufferAttribute(new Float32Array(a), size)); return out;
}

/**
 * One more draw call with the material of the far pictures, so no shader of its own.
 * @param {object} far  {material, sheet pieces as [kind] -> first corner, stride, from = metres where the pictures end, blend}
 */
function createDistant(THREE, { o, far, kinds, rules, height, ready, uniforms, origin, geometry }) {
  const S = far.stride, F = 11, size = o.chunk, order = new Map(kinds.map((k, i) => [k, i])), squares = new Map(), spots = [], from = far.from, eye = uniforms.eye.value, R = Math.ceil(o.to / size) + 1;
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const d = Math.max(0, Math.hypot(Math.max(0, Math.abs(i) - 1), Math.max(0, Math.abs(j) - 1)) * size), away = Math.hypot(Math.abs(i) + 1, Math.abs(j) + 1) * size; if (d < o.to && away > from * .6) spots.push([i, j, d]); } spots.sort((a, b) => a[2] - b[2]);
  const { g, all } = geometry(o.most), mesh = new THREE.Mesh(g, far.material); mesh.name = 'forestDistant'; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.castShadow = false; mesh.receiveShadow = true; mesh.visible = false;
  const keyOf = (i, j) => (i + 8388608) * 16777216 + j + 8388608, steps = [1, .6, .36, .22, 1 / 9, 0], look = new THREE.Vector3(), was = { x: Infinity, y: 0, z: 0, look: new THREE.Vector3(), lens: 0 };
  let next = 0, X = NaN, Z = NaN, asked = -1e9, dirty = true, n = 0;
  /** Of the trees of a square those that are seen from `d` metres or farther */
  function plant(i, j, d, state) {
    const x = i * size, z = j * size, top = distantShare(o, from, d, 1), out = [];
    for (const p of rules.sparse(x, z, x + size, z + size, top, q => { q.end = distantEnd(o, from, q.rank, 0) || 0; if (q.end < o.to && distantShare(o, from, from, 1) > q.rank) { const ridge = ridgeAt(o, height, q.x, q.z); if (ridge > 0) q.end = distantEnd(o, from, q.rank, ridge); } return q.end > d; })) if (order.has(p.kind) && far.first[order.get(p.kind)] != null) out.push(p.x - x, p.y, p.z - z, p.scale, 0, p.stretch, p.hue, p.bright, order.get(p.kind), p.end, p.chance);
    squares.set(keyOf(i, j), { i, j, x, z, d, state, data: Float32Array.from(out) }); if (out.length) dirty = true;
  }
  function work(now, stop) {
    const x = Math.floor((eye.x + origin.x) / size), z = Math.floor((eye.z + origin.y) / size);
    if (x !== X || z !== Z) { X = x; Z = z; next = 0; for (const [k, q] of squares) if (Math.hypot(q.i - x, q.j - z) > R + 2) squares.delete(k); dirty = true; }
    if (next >= spots.length) { if (now - asked < o.again) return; next = 0; }
    if (next === 0) asked = now;
    for (; next < spots.length; next++) {
      const [a, b, near] = spots[next], i = X + a, j = Z + b, px = i * size, pz = j * size, q = squares.get(keyOf(i, j)), least = Math.max(from * .8, near), step = steps.findIndex(s => s < distantShare(o, from, least, 1)), state = ready(px, pz, px + size, pz + size);
      if (state === false || state == null || (q && q.state === state && q.step <= step)) continue;
      // a little more than is needed now: coming nearer does not plant it again at once
      plant(i, j, Math.max(from * .8, near * .75), state); squares.get(keyOf(i, j)).step = step; if (performance.now() > stop) { next++; return; }
    }
  }
  function choose(camera, amount) {
    const A = all.array, e = camera.projectionMatrix.elements, wide = Math.atan(Math.hypot(1 / e[0], 1 / e[5])) + .3, cos = wide > 3 ? -1 : Math.cos(Math.min(Math.PI, wide)); n = 0;
    for (const [i, j] of spots) {
      const q = squares.get(keyOf(X + i, Z + j)); if (!q || !q.data.length) continue; const a = q.data, x0 = q.x - origin.x, z0 = q.z - origin.y, cx = x0 + size / 2 - eye.x, cz = z0 + size / 2 - eye.z, cy = a[1] - eye.y, l = Math.hypot(cx, cy, cz);
      if (l > size * 4 && (cx * look.x + cy * look.y + cz * look.z) / l < cos) continue;
      for (let p = 0; p < a.length; p += F) {
        if (a[p + 10] >= amount) continue; const x = a[p] + x0, y = a[p + 1], z = a[p + 2] + z0, dx = eye.x - x, dz = eye.z - z, dy = eye.y - y, d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d > a[p + 9] + 8) continue; const k = Math.max(.6, Math.min(1.25, a[p + 3])), start = from * k * .9;
        if (d < start * (1 - far.blend) - 8) continue; if (n >= o.most) return; let w = n++ * S;
        A[w++] = x; A[w++] = y; A[w++] = z; A[w++] = a[p + 3]; A[w++] = Math.atan2(dx, dz); A[w++] = a[p + 5]; A[w++] = a[p + 6]; A[w++] = a[p + 7] * o.light / Dim; A[w++] = start; A[w++] = 1e6; A[w++] = far.first[a[p + 8]]; A[w] = a[p + 9];
      }
    }
  }
  return {
    mesh, get count() { return n; }, get busy() { return next < spots.length; }, get trees() { let s = 0; for (const q of squares.values()) s += q.data.length / F; return s; }, touch() { dirty = true; was.x = Infinity; },
    update(clock, camera, ms, amount) {
      work(clock, performance.now() + Math.max(ms, o.buildMs)); camera.getWorldDirection(look);
      const lens = camera.projectionMatrix.elements[0] + camera.projectionMatrix.elements[5] * 7, moved = Math.hypot(eye.x - was.x, eye.y - was.y, eye.z - was.z);
      if (lens === was.lens && moved < 8 && look.distanceTo(was.look) < .2 && !(dirty && (clock - was.clock > .5 || next >= spots.length))) return;
      dirty = false; was.lens = lens; was.clock = clock; was.x = eye.x; was.y = eye.y; was.z = eye.z; was.look.copy(look); choose(camera, amount);
      g.instanceCount = n; mesh.visible = n > 0; if (n) { all.clearUpdateRanges(); all.addUpdateRange(0, n * S); all.needsUpdate = true; }
    },
    dispose() { g.dispose(); },
  };
}
/** Which kinds have a flat picture */
const hasFlat = kind => FOREST_KINDS[kind] === 'big';

// forest: the same wood without an end, around the camera in two draw calls.

/** Triangles two by two: leaves and bark are made of four-cornered faces, so 4 corners do for what are 6 otherwise. A lonely triangle gets a second one without a surface */
function forestQuads(I) {
  const out = []; for (let i = 0; i < I.length; i += 3) {
    const a = [I[i], I[i + 1], I[i + 2]], b = i + 3 < I.length ? [I[i + 3], I[i + 4], I[i + 5]] : []; let quad;
    for (let u = 0; u < 3 && !quad; u++) for (let v = 0; v < b.length && !quad; v++) if (a[u] === b[v] && a[(u + 2) % 3] === b[(v + 1) % 3]) quad = [a[u], a[(u + 1) % 3], a[(u + 2) % 3], b[(v + 2) % 3]];
    if (quad) i += 3; out.push(...(quad || [a[0], a[1], a[2], a[2]]));
  } return out;
}
/** Copies of several plants laid out in one picture of numbers, so that one draw call grows them all: every copy is cut into pieces of `size` faces and
 *  each piece is one instance. pieces[kind][level] = [first corner of a piece, ...] */
function forestSheet(THREE, TSL, plants, kinds, levels, size, eye, blend, sink, lean) {
  const W = 3 * 512, pieces = kinds.map(() => []), corners = []; let n = 0;
  kinds.forEach((kind, k) => { for (const level of levels) {
    const g = plants[kind][level]; if (!g) continue; const I = forestQuads(g.index.array), list = pieces[k][level] = []; for (let i = 0; i < I.length; i += size * 4) { list.push(n); corners.push([g, I, i]); n += size * 4; }
  } });
  const H = Math.ceil(n * 3 / W), data = new Float32Array(W * H * 4), v = new THREE.Vector4();
  corners.forEach(([g, I, from], c) => { const { position: P, normal: N, uv: U, uv1: M, color: C } = g.attributes; for (let i = 0; i < size * 4 && from + i < I.length; i++) {   // what is left over stays 0: a triangle without a surface
    const q = I[from + i], o = (c * size * 4 + i) * 12; v.fromBufferAttribute(C, q); const paint = Math.round(Math.min(1, v.x) * 255) + Math.round(Math.min(1, v.y) * 255) * 256 + Math.round(Math.min(1, v.z) * 255) * 65536;
    data.set([P.getX(q), P.getY(q), P.getZ(q), M.getX(q), N.getX(q), N.getY(q), N.getZ(q), M.getY(q), g.userData.plain ? -9 : U.getX(q), g.userData.plain ? 0 : U.getY(q), paint, 0], o);
  } });
  const sheet = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType); sheet.needsUpdate = true;
  const { attribute, textureLoad, ivec2, int, vec2, vec4, float, smoothstep, floor } = TSL, at = attribute('plantAt', 'vec4'), look = attribute('plantLook', 'vec4'), piece = attribute('plantPiece', 'vec4');   // piece: seen from, seen to, first corner, gone at (metres)
  const texel = int(piece.z).add(int(attribute('position', 'vec3').x)).mul(3).toVar(), read = i => textureLoad(sheet, ivec2(texel.add(i).mod(W), texel.add(i).div(W))).toVar(), a = read(0), b = read(1), c = read(2);
  const d = eye.distance(at.xyz).toVar(), t = m => smoothstep(m.mul(1 - blend), m.mul(1 + blend), d), down = piece.w.greaterThan(0).select(smoothstep(piece.w.mul(.82), piece.w, d).mul(sink), 0);
  const from = { position: a.xyz, normal: b.xyz, place: c.xy, move: vec2(a.w, b.w), colour: vec4(c.z.mod(256), floor(c.z.div(256)).mod(256), floor(c.z.div(65536)), 255).div(255), look, at: at.sub(vec4(0, down, 0, 0)), lean: lean ? attribute('plantLean', 'vec4').xy : null, show: vec2(t(piece.y), piece.x.greaterThan(0).select(t(piece.x), float(2))) };
  return { from, pieces, sheet };
}

/**
 * The same wood without an end: it grows around the camera wherever it goes, in two draw calls (near plants, far pictures), however many kinds there are.
 * For open worlds. The same place grows the same plants as in `createForest`.
 * @param {object} o  as for createForest, without `area`, and
 *   ready(x0, z0, x1, z1)   whether the land of this square is known: false = not yet, anything else = plant it. When the answer changes later the square is planted again
 *   origin                  [x, z] of the scene's 0, 0 in the coordinates of height(), trees() ...: keeps numbers small far from there. Move it with setOrigin
 *   around                  metres in every direction that are drawn though they are not in view, for their shadows
 *   most                    [near, far]: pieces of plants that fit at once
 *   rules                   your own {big, young, under}(x0, z0, x1, z1) instead of forestRules, for example `bankRules().plants`; young and under may be left out
 *   lean                    true: a plant of the rules may say sx, sz = how much the ground rises per metre towards x and z, and its foot follows the slope
 *   solid                   true: things with one picture for near and far, such as stones: one draw call. `most` = [pieces]
 *   coverage                false: leaves are cut out with a hard edge. Needed where the alpha of the picture means something else, as with `outdoor`'s airNode: there plants would be seen through
 *   distant                 true or any of FOREST_DISTANT: beyond the last pictures the same trees go on as one flat picture each (4 triangles), fewer the farther away and more on ridges:
 *                           one more draw call, no more shaders. height(x, z), trees(x, z) -> 0..1 and ready(...) in it stand in for those of the near wood, for land that is drawn more coarsely far away
 *   again                   seconds after which ready() is asked again;  buildMs = time per frame for planting, more when four in a row take very long anyway (drawing without a graphics card)
 * @returns {{object, near, far, distant (a mesh or null), uniforms, rules, update(dt, camera), setOrigin(x, z), setAmount(0..1), within(metres), busy, stats(), dispose()}}
 *   uniforms.clear.value = metres: nearer to the camera than that no plant is drawn (its shadow is). For a camera behind a person: a little less than the way to them; 0 = off
 *   within(m) = {near, far}: how many instances of the two meshes throw a shadow and stand nearer than that. They are the first ones in the buffers, so a shadow map needs only those
 */
function createForestAround(THREE, TSL, opts) {
  const o = { ...FOREST_DEFAULTS, around: 40, most: [26000, 26000], coverage: true, again: 1, buildMs: 3, ...opts }, { plants, maps } = o.assets, kinds = Object.keys(plants), rules = o.rules || forestRules({ ...o, kinds }), object = new THREE.Group(), W = Math.hypot(...o.wind) || 1, B = o.blend, height = o.height || (() => 0), ready = o.ready || (() => true);
  const uniforms = { time: TSL.uniform(0), eye: TSL.uniform(new THREE.Vector3()), sun: TSL.uniform(new THREE.Vector3(.4, .8, .4)), wind: TSL.uniform(new THREE.Vector2(o.wind[0] / W, o.wind[1] / W)), sway: TSL.uniform(o.sway), glow: TSL.uniform(1), clear: TSL.uniform(0) };
  const end = o.levels[2] * (1 + B), small = kinds.map(k => FOREST_KINDS[k] === 'under'), F = 12, order = new Map(kinds.map((k, i) => [k, i])), S = o.lean ? 16 : 12, none = () => [], farSet = o.solid ? 0 : 1;
  const beyond = o.distant && !o.solid && !o.rules ? { ...FOREST_DISTANT, ...o.distant } : null, grown = beyond ? Object.fromEntries(kinds.map(k => [k, hasFlat(k) ? [...plants[k], flatPlant(THREE, plants[k][2])] : plants[k]])) : plants;
  const frame = (most, quads) => {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: quads * 12 }, (_, i) => i % 3 ? 0 : i / 3), 3)); g.setIndex(Array.from({ length: quads * 6 }, (_, i) => (i / 6 | 0) * 4 + [0, 1, 2, 0, 2, 3][i % 6]));
    const all = new THREE.InstancedInterleavedBuffer(new Float32Array(most * S), S); all.setUsage(THREE.DynamicDrawUsage); ['plantAt', 'plantLook', 'plantPiece', ...(o.lean ? ['plantLean'] : [])].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(all, 4, i * 4))); g.instanceCount = 0; return { g, all };
  };
  const sets = (o.solid ? [[[0, 1, 2], 32, maps.near || maps.far, null]] : [[[0, 1], 32, maps.near, maps.normal], [beyond ? [2, 3] : [2], 26, maps.far, null]]).map(([levels, size, map, normalMap], far) => {
    const { from, pieces, sheet } = forestSheet(THREE, TSL, grown, kinds, levels, size, uniforms.eye, B, o.sink, o.lean), material = forestMaterial(THREE, TSL, uniforms, { map, normalMap, far: !!far, from, coverage: o.coverage }), { g, all } = frame(o.most[far], size);
    const mesh = new THREE.Mesh(g, material); mesh.name = far ? 'forestFar' : 'forestNear'; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.castShadow = !far || o.farShadow; mesh.receiveShadow = true; mesh.visible = false; object.add(mesh); return { mesh, g, all, pieces, sheet, size, max: o.most[far], n: 0 };
  });
  /** One kind of squares: the trees, or what grows under them */
  function layer(size, reach, tall, grow, levels) {
    const R = Math.ceil(reach / size) + 1, spots = []; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const d = Math.hypot(i, j) * size; if (d < reach + size) spots.push([i, j, d]); } spots.sort((a, b) => a[2] - b[2]);
    return { size, reach, tall, grow, levels, spots, squares: new Map(), next: 0, X: NaN, Z: NaN, asked: 0 };
  }
  const layers = [layer(o.chunk, end * 1.25, 27, (...r) => [...(rules.big || none)(...r), ...(rules.young || none)(...r)], o.levels), layer(o.underChunk, o.underLevels[2] * (1 + B), 3, rules.under || none, o.underLevels)], keyOf = (i, j) => (i + 8388608) * 16777216 + j + 8388608;
  const origin = new THREE.Vector2(...(o.origin || [0, 0])), eye = uniforms.eye.value, frustum = new THREE.Frustum(), M = new THREE.Matrix4(), box = new THREE.Box3(), dir = new THREE.Vector3(), ahead = new THREE.Vector3(), was = { eye: new THREE.Vector3(Infinity, 0, 0), ahead: new THREE.Vector3(), lens: '' }; let amount = 1, dirty = true, clock = 0, began = performance.now(), marks = [];
  const frames = [];   // how long the last four took: one long one alone must not make the next one long too
  const Step = 1.5, Turn = .03, Slack = 14;   // chosen again after so many metres or radians; until then this much more than the view is drawn
  const distant = beyond && createDistant(THREE, {
    o: beyond, kinds, uniforms, origin, height: beyond.height || height, ready: beyond.ready || ready, geometry: most => frame(most, 2),
    rules: beyond.height || beyond.trees ? forestRules({ ...o, kinds, height: beyond.height || height, trees: beyond.trees || o.trees }) : rules,
    far: { material: sets[1].mesh.material, stride: S, from: end, blend: B, first: kinds.map((_, k) => sets[1].pieces[k][3]?.[0]) },
  });
  if (distant) object.add(distant.mesh);
  function plant(l, i, j, x, z, state) {
    const s = l.size; if (l === layers[0]) rules.forget?.(x, z, x + s, z + s); const list = l.grow(x, z, x + s, z + s).filter(p => order.has(p.kind)), data = new Float32Array(list.length * F); let lo = Infinity, hi = -Infinity; list.forEach((p, n) => { lo = Math.min(lo, p.y); hi = Math.max(hi, p.y + l.tall * p.scale); data.set([p.x - x, p.y, p.z - z, p.scale, p.yaw, p.stretch, p.hue, p.bright, order.get(p.kind), hash(Math.round(p.x * 100), Math.round(p.z * 100), 7), p.sx || 0, p.sz || 0], n * F); });
    l.squares.set(keyOf(i, j), { i, j, x, z, data, lo: list.length ? lo - 1 : 0, hi: list.length ? hi : 0, state }); if (list.length) dirty = true;
  }
  function work(l, now, stop) {
    const x = eye.x + origin.x, z = eye.z + origin.y, X = Math.floor(x / l.size), Z = Math.floor(z / l.size);
    if (X !== l.X || Z !== l.Z) { l.X = X; l.Z = Z; l.next = 0; const far = l.reach + l.size * 4; for (const [k, q] of l.squares) if (Math.hypot(q.x - x, q.z - z) > far) l.squares.delete(k); dirty = true; }
    if (l.next >= l.spots.length && now - l.asked > o.again) { l.next = 0; }
    if (l.next === 0) l.asked = now;
    for (; l.next < l.spots.length; l.next++) {
      const [a, b, d] = l.spots[l.next], i = X + a, j = Z + b, q = l.squares.get(keyOf(i, j)), px = i * l.size, pz = j * l.size, state = ready(px, pz, px + l.size, pz + l.size); if (state === false || state == null || (q && q.state === state)) continue;
      if (!q && Math.hypot(d, Math.max(0, Math.abs(eye.y - height(px + l.size / 2, pz + l.size / 2)) - l.tall)) > l.reach + l.size) continue;   // high up in the air there is nothing to plant
      plant(l, i, j, px, pz, state); if (performance.now() > stop) { l.next++; return; }
    }
  }
  function put(set, kind, level, a, p, x, y, z, from, to, gone) {
    const A = set.all.array; for (const first of set.pieces[kind][level]) { if (set.n >= set.max) return; let w = set.n++ * S; A[w++] = x; A[w++] = y; A[w++] = z; for (let i = 3; i < 8; i++) A[w++] = a[p + i]; A[w++] = from; A[w++] = to; A[w++] = first; A[w++] = gone; if (o.lean) { A[w++] = a[p + 10]; A[w] = a[p + 11]; } }
  }
  /** @param only the levels to choose now: what stands first in the buffers is what throws shadows */
  function choose(l, only) {
    const trees = l === layers[0], L = l.levels, sx = Math.max(-60, Math.min(60, -uniforms.sun.value.x / Math.max(.05, uniforms.sun.value.y) * l.tall)), sz = Math.max(-60, Math.min(60, -uniforms.sun.value.z / Math.max(.05, uniforms.sun.value.y) * l.tall));
    for (const [i, j, far] of l.spots) {
      const q = l.squares.get(keyOf(l.X + i, l.Z + j)); if (!q || !q.data.length) continue; const x0 = q.x - origin.x, z0 = q.z - origin.y, a = q.data, m = trees ? 6 : 2;
      if (trees) { box.min.set(x0 - m + Math.min(0, sx), q.lo - 20, z0 - m + Math.min(0, sz)); box.max.set(x0 + l.size + m + Math.max(0, sx), q.hi, z0 + l.size + m + Math.max(0, sz)); } else { box.min.set(x0 - m, q.lo, z0 - m); box.max.set(x0 + l.size + m, q.hi, z0 + l.size + m); }
      if (!frustum.intersectsBox(box) && (!trees || box.distanceToPoint(eye) > o.around)) continue;
      for (let p = 0; p < a.length; p += F) {
        if (a[p + 9] >= amount) continue; const x = a[p] + x0, y = a[p + 1], z = a[p + 2] + z0, k = trees ? Math.max(.6, Math.min(1.25, a[p + 3])) : 1, d = Math.hypot(x - eye.x, y - eye.y, z - eye.z), last = L[2] * (1 + B) * k; if (d - Step > last) continue;
        for (const level of only) { const from = level ? L[level - 1] * k : 0, to = level < 2 ? L[level] * k : trees && o.sink ? 1e6 : L[2] * k; if (d + Step < from * (1 - B) || d - Step > to * (1 + B)) continue; put(sets[level < 2 ? 0 : farSet], a[p + 8], level, a, p, x, y, z, from, to, level === 2 && trees && o.sink ? last : 0); }
      }
      if (trees) marks.push(far - l.size, sets[0].n, sets[farSet].n);
    }
  }
  return {
    object, uniforms, rules, near: sets[0].mesh, far: sets[farSet].mesh, distant: distant ? distant.mesh : null, get busy() { return layers.some(l => l.next < l.spots.length) || !!distant?.busy; },
    update(dt, camera) {
      uniforms.time.value = (uniforms.time.value + dt) % 3600; clock += dt; camera.updateMatrixWorld(); eye.setFromMatrixPosition(camera.matrixWorld);
      if (o.sun) uniforms.sun.value.copy(dir.subVectors(o.sun.position, o.sun.target.position).normalize());
      const now = performance.now(); frames.push(now - began); if (frames.length > 4) frames.shift(); began = now;
      const took = frames.length < 4 ? 0 : Math.min(...frames), stop = now + (took > 250 ? took / 4 : o.buildMs); for (const l of layers) work(l, clock, stop); distant?.update(clock, camera, took > 250 ? took / 8 : 0, amount);
      const lens = camera.projectionMatrix.elements.slice(0, 6).join(); camera.getWorldDirection(ahead); if (!dirty && lens === was.lens && eye.distanceTo(was.eye) < Step && ahead.distanceTo(was.ahead) < Turn) return; dirty = false; was.lens = lens; was.eye.copy(eye); was.ahead.copy(ahead);
      M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(M, camera.coordinateSystem, camera.reversedDepth); for (const p of frustum.planes) p.constant += Slack;
      for (const s of sets) s.n = 0; marks = []; choose(layers[1], [0]); choose(layers[0], [0, 1, 2]); marks.push(1e9, sets[0].n, sets[farSet].n); choose(layers[1], [1, 2]);
      for (const s of sets) { s.g.instanceCount = s.n; s.mesh.visible = s.n > 0; if (s.n) { s.all.clearUpdateRanges(); s.all.addUpdateRange(0, s.n * S); s.all.needsUpdate = true; } }
    },
    /** The scene's 0, 0 is now here. Nothing is planted again */
    setOrigin(x, z) { if (x === origin.x && z === origin.y) return; origin.set(x, z); dirty = true; was.eye.x = Infinity; distant?.touch(); },
    /** for weak machines, see `quality`: a share of the plants is left out, always the same ones first */
    setAmount(k) { amount = Math.max(0, Math.min(1, k)); dirty = true; distant?.touch(); },
    within(m) { let i = 0; while (i < marks.length - 3 && marks[i + 3] <= m) i += 3; return { near: marks[i + 1] || 0, far: marks[i + 2] || 0 }; },
    /** what the last update put on the screen (without shadows) */
    stats() { let triangles = 0, calls = 0, trees = 0; for (const s of sets) if (s.n) { calls++; triangles += s.n * s.size * 2; } for (const q of layers[0].squares.values()) trees += q.data.length / F; const beyond = distant ? distant.count : 0; if (beyond) { calls++; triangles += beyond * 4; } return { triangles, calls, pieces: sets.map(s => s.n), trees, distant: beyond }; },
    dispose() { distant?.dispose(); for (const s of sets) { s.g.dispose(); s.sheet.dispose(); s.mesh.material.dispose(); } object.removeFromParent(); },
  };
}

// forest: the slope beside a road, rules only.

/** What stands on a bank, see bankRules. meshmoor, nature/bank; the others in nature/forest and nature */
const BANK_PLANTS = ['bank_grass_a', 'bank_grass_b', 'bank_grass_c', 'bank_sweep', 'shrub_wild', 'fern_clump', 'weed_flower', 'silvergrass'];
const BANK_STONES = ['bank_boulder', 'bank_slab', 'bank_shard'];
/**
 * The slope beside a road: long grass in tufts that lies over the kerb, shrubs in groups between it, stones half in the earth, most of them small and
 * together at the foot of the slope and in hollows. Hand `plants` and `stones` as `rules` to a createForestAround each (with `lean`, sink: 0; the stones `solid`).
 * @param {object} o
 *   height(x, z)   of the ground
 *   cover(x, z)    0..1, how much may grow: 0 on roads, in houses, on concrete
 *   edge(x, z)     metres to the edge of the nearest road
 *   dry(x, z, h)   0 green .. 1 straw; stony(x, z) 0..1.. how many stones, 1 = usual; kinds = names that are there; seed
 *   light          how light the plants are, 1 = as they come
 *   tuft, sweep, bush, stone, pebble   metres from one to the next
 * @returns {{plants: {big, young, under}, stones: {big, under}}}
 */
function bankRules(opts = {}) {
  const o = { seed: 1, tuft: .56, sweep: 1.75, bush: 2.3, stone: 3.1, pebble: .72, light: 1, ...opts }, S = (o.seed | 0) * 89 + 4000, height = o.height || (() => 0), cover = o.cover || (() => 1), edge = o.edge || (() => 99), dry = o.dry || (() => 0), stony = o.stony || (() => 1), has = k => !o.kinds || o.kinds.includes(k), pick = (l, r) => { l = l.filter(([k, w]) => w > 0 && has(k)); return l.length ? pickOf(l, r) : null; };
  const rise = (x, z) => { const e = .8; return [(height(x + e, z) - height(x - e, z)) / (2 * e), (height(x, z + e) - height(x, z - e)) / (2 * e)].map(v => Math.max(-1.6, Math.min(1.6, v))); };
  /** 0 on an even slope .. 1 where it is flatter below than above: that is where stones come to rest */
  const foot = (x, z, [sx, sz]) => { const s = Math.hypot(sx, sz); if (s < .12) return 0; const d = 2.4, u = sx / s * d, v = sz / s * d, h = height(x, z); return smooth(.03, .5, (height(x + u, z + v) - h) / d - (h - height(x - u, z - v)) / d); };
  const over = (size, x0, z0, x1, z1, salt, one) => { const out = []; for (let j = Math.floor(z0 / size); j <= Math.floor(z1 / size); j++) for (let i = Math.floor(x0 / size); i <= Math.floor(x1 / size); i++) { const x = (i + hash(i, j, salt)) * size, z = (j + hash(i, j, salt + 1)) * size; if (x < x0 || x >= x1 || z < z0 || z >= z1) continue; const p = one(x, z, n => hash(i, j, salt + n)); if (p) out.push(p); } return out; };
  const tall = (x, z) => .66 + .62 * smooth(.28, .74, noise(x / 9, z / 9, S + 1) * .65 + noise(x / 2.7, z / 2.7, S + 2) * .35);     // high and low, in patches of a few metres
  const bare = (x, z) => smooth(.23, .33, noise(x / 3.4, z / 3.4, S + 3) * .7 + noise(x / 1.1, z / 1.1, S + 4) * .3);               // a few open spots with earth and stones
  const bushy = (x, z) => smooth(.50, .72, noise(x / 17, z / 17, S + 5) * .6 + noise(x / 6, z / 6, S + 6) * .4);
  const grown = (kind, x, z, r, scale) => { const [sx, sz] = rise(x, z), h = height(x, z), d = dry(x, z, h), tone = noise(x / 13, z / 13, S + 7); return { kind, x, y: h - .03, z, scale, yaw: r(20) * 6.2832, stretch: .85 + .3 * r(21), hue: (r(22) - .5) * 1.1 + (tone - .5) * 1.3 - d * (/grass|sweep/.test(kind) ? 1.9 : .5), bright: (.80 + .36 * r(23)) * (.90 + .2 * tone) * o.light, sx, sz }; };
  const lying = (kind, x, z, r, scale, deep) => { const [sx, sz] = rise(x, z); return { kind, x, y: height(x, z) - deep * scale, z, scale, yaw: r(20) * 6.2832, stretch: .8 + .35 * r(21), hue: 0, bright: .60 + .42 * r(22), sx: sx * .8, sz: sz * .8 }; };
  return {
    plants: {
      under: (...a) => over(o.tuft, ...a, S + 100, (x, z, r) => {
        const c = cover(x, z); if (c <= 0) return null; const e = edge(x, z), kerb = 1 - smooth(.5, 1.7, e), b = bare(x, z); if (r(3) >= c * Math.max(.06 + .94 * b, kerb * .92)) return null;
        const t = tall(x, z), w = bushy(x, z), kind = pick([['bank_grass_a', 1.0 - .55 * kerb], ['bank_grass_b', .34 + .9 * kerb + .3 * (1 - b)], ['bank_grass_c', .34 * t * (1 - kerb)], ['fern_clump', .03 + .10 * w], ['weed_flower', .03 + .05 * (1 - w)]], r(4)); if (!kind) return null;
        return grown(kind, x, z, r, (/grass/.test(kind) ? .80 + .45 * r(5) : .38 + .3 * r(5)) * t * (1 - .16 * kerb));
      }),
      big: (...a) => over(o.sweep, ...a, S + 200, (x, z, r) => {
        const c = cover(x, z), e = edge(x, z); if (e < .55 || r(3) >= c * (.25 + .75 * bare(x, z)) || !has('bank_sweep')) return null; return grown('bank_sweep', x, z, r, (.82 + .4 * r(5)) * (.35 + .65 * tall(x, z)) * (.6 + .4 * smooth(.5, 2, e)));
      }),
      young: (...a) => over(o.bush, ...a, S + 300, (x, z, r) => {
        const c = cover(x, z), e = edge(x, z), w = bushy(x, z); if (e < 1.3 || r(3) >= c * (.05 + .72 * w) * smooth(1.2, 4, e)) return null;
        const kind = pick([['shrub_wild', 1], ['silvergrass', .16 + .28 * (1 - w)], ['fern_clump', .16]], r(4)); return kind && grown(kind, x, z, r, (kind === 'shrub_wild' ? .5 + .75 * r(5) ** 1.5 : kind === 'silvergrass' ? .5 + .35 * r(5) : .8 + .5 * r(5)) * (.8 + .3 * w) * smooth(.2, 4, e));
      }),
    },
    stones: {
      under: (...a) => over(o.pebble, ...a, S + 400, (x, z, r) => {
        const e = edge(x, z), c = cover(x, z); if (c <= 0 || e < .12) return null; const g = noise(x / 2.2, z / 2.2, S + 8), side = 1 - smooth(.7, 2.6, e), f = foot(x, z, rise(x, z)), open = 1 - bare(x, z); if (r(3) >= c * stony(x, z) * (.03 + .55 * side * smooth(.35, .7, g) + .5 * open + .5 * f * smooth(.3, .6, g))) return null;
        const s = r(5) ** 2.4; return lying(r(4) < .84 ? 'bank_shard' : 'bank_slab', x, z, r, r(4) < .84 ? .22 + .95 * s : .16 + .22 * s, .035);
      }),
      big: (...a) => over(o.stone, ...a, S + 500, (x, z, r) => {
        const e = edge(x, z), c = cover(x, z); if (c <= 0 || e < 1.4) return null; const f = foot(x, z, rise(x, z)), g = smooth(.55, .78, noise(x / 11, z / 11, S + 9)); if (r(3) >= c * stony(x, z) * (.02 + .30 * g + .45 * f)) return null;
        const s = r(5) ** 2; return lying(r(4) < .55 ? 'bank_boulder' : 'bank_slab', x, z, r, (.38 + 1.0 * s) * smooth(.4, 2.6, e), .2);
      }),
    },
  };
}

// forest: the crowns seen from far away, and the ground drawn with them.

/**
 * The crowns of a wood as they look from far away, for a ground material of your own; `createForestGround` is made with it.
 * @param {object} o  sun = a vec3 node that points to the sun;  size  6.2, metres from crown to crown
 *   soft  [.35, 1.1], pixels of how many crowns' width: from the first on single crowns are lost in the mean, from the second on there are none. Smaller = calmer far away
 *   hold  0..1, 0 = as it always was: a slope that lies with its back to the sun holds the light off its crowns too. Without it a whole hillside in its own shade sparkles where no shadow map reaches
 *   patchy  0..1: groups of trees of 20 and 60 metres, lighter and darker, stay where the single crowns are lost
 * @returns {{crowns(xz, normal, pixel), wave(p)}}  crowns: xz = vec2, metres; normal = of the land, in the world; pixel = metres one pixel covers, needed inside a branch
 *   -> {colour (linear), normal (world), lit 0..1 = how much sun gets there}. wave = smooth noise 0..1, one bump per unit
 */
function forestCanopy(THREE, TSL, { sun, size = 6.2, soft: [clear, lost] = [.35, 1.1], hold = 0, patchy = 0 }) {
  const { Fn, vec2, vec3, vec4, float, mix, smoothstep } = TSL, k = 1 / size;
  const chance = Fn(([c]) => { const a = vec3(c.x, c.y, c.x).mul(vec3(.1031, .1030, .0973)).fract().toVar(); a.addAssign(a.dot(a.yzx.add(33.33))); return a.xxy.add(a.yzz).mul(a.zyx).fract(); });
  /** the highest crown over a point: x = height 0..1, yz = which way its surface leans, w = a number of its own */
  const crowns = Fn(([p]) => {
    const c = p.floor().toVar(), f = p.fract().toVar(), best = vec4(0, 0, 0, .5).toVar();
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const r = chance(c.add(vec2(i, j))).toVar(), d = vec2(i, j).add(r.xy.mul(.86).add(.07)).sub(f).toVar(), wide = r.z.mul(r.z).mul(.42).add(.62), h = r.z.mul(.42).add(.58).sub(d.dot(d).div(wide.mul(wide)).mul(.62)).toVar(); best.assign(h.greaterThan(best.x).select(vec4(h, d.negate().div(wide), r.x), best)); }
    return best;
  });
  const wave = Fn(([p]) => { const i = p.floor(), f = p.fract(), t = f.mul(f).mul(float(3).sub(f.mul(2))); return mix(mix(chance(i).x, chance(i.add(vec2(1, 0))).x, t.x), mix(chance(i.add(vec2(0, 1))).x, chance(i.add(vec2(1, 1))).x, t.x), t.y); });
  return { wave, crowns(xz, normal, pixel) {
    const q = xz.mul(k).toVar(), p = q.add(vec2(wave(q.mul(3.1)), wave(q.mul(3.1).add(37))).sub(.5).mul(.42)).toVar(), px = pixel ? pixel.mul(k) : q.dFdx().length().max(q.dFdy().length()), soft = smoothstep(clear, lost, px).toVar();
    const a = crowns(p).toVar(), b = crowns(p.mul(3.7).add(a.w.mul(17))).toVar(), h = a.x.add(b.x.sub(.55).mul(.30)).toVar(), flat = sun.xz.normalize(), rise = sun.y.div(sun.xz.length().max(.05));
    // is there a higher crown between here and the sun?
    let lit = float(1); for (const s of [.45, 1.0]) lit = lit.mul(float(1).sub(smoothstep(-.02, .22, crowns(p.add(flat.mul(s))).x.sub(h).sub(rise.mul(s * .62))).mul(.8)));
    const deep = smoothstep(.12, .80, h), patch = wave(xz.div(58)), warm = mix(vec3(1.12, 1.04, .76), vec3(.80, .97, .98), a.w.mul(.6).add(patch.mul(.4)));
    const c = vec3(.060, .087, .0245).mul(warm).mul(a.w.mul(7.7).fract().mul(.42).add(.80)).mul(deep.mul(.92).add(.22)).mul(b.x.mul(.95).add(.42));
    const groups = patchy ? mix(1, wave(xz.div(21).add(5)).mul(.6).add(wave(xz.div(63).add(41)).mul(.55)).add(.42), float(patchy)) : 1;
    const mean = vec3(.049, .071, .0205).mul(mix(vec3(1.10, 1.02, .85), vec3(.90, .98, 1.0), patch)), n = normal.mul(.9).add(vec3(a.y.add(b.y.mul(.7)), .25, a.z.add(b.z.mul(.7)))).normalize(), round = mix(n, normal, soft.mul(.8)).normalize().toVar();
    // no crown gets much more sun than its hillside does
    if (hold) { const hill = normal.dot(sun).max(0), over = round.dot(sun).sub(hill.mul(1.2).add(smoothstep(0, .25, hill).mul(.2))).max(0); round.assign(round.sub(sun.mul(over.mul(hold))).normalize()); }
    return { colour: mix(c, mean, soft).mul(groups).toVar(), normal: round, lit: mix(lit, .72, soft).toVar() };
  } };
}

/**
 * The ground of the wood, and the wood itself where it is too far away for trees: from there on the ground rises to the height of the crowns
 * and is drawn as crowns, one beside the other, each with its own light side, colour and shadow. No trees, no extra triangles.
 * Give the material to the terrain mesh (world coordinates, y up).
 * @param {object} o
 *   uniforms   of the forest (`forest.uniforms`), or your own {eye, sun}
 *   maps       {humus: {c, n}, moss: {c, n}}  repeating textures: earth with leaves, and moss
 *   cover      `forest.coverMap()`, with `area` = the forest's rectangle; outside it counts as wood everywhere
 *   wood       Fn(vec2 world xz) -> 0..1, instead: where there is wood (for hills with fields and villages)
 *   from       [280, 340] metres: where the crowns take over from the trees; end at levels[2] of the forest
 *   tall       9, metres the ground is raised there;  size  6.2, metres from crown to crown
 *   paint      Fn({colour, normal, xz}) -> {colour, normal}: roads, paths, fields on top of the ground near by
 */
function createForestGround(THREE, TSL, opts) {
  const { Fn, texture, vec2, vec3, vec4, float, positionLocal, positionWorld, normalWorldGeometry, cameraViewMatrix, normalView, diffuseColor, mix, smoothstep, property } = TSL;
  const o = { from: [280, 340], tall: 9, size: 6.2, ...opts }, u = o.uniforms, m = new THREE.MeshLambertNodeMaterial(), sun = u.sun;
  const inside = Fn(([p]) => { const [x0, z0, x1, z1] = o.area || [0, 0, 0, 0], e = float(8); return smoothstep(float(x0), e.add(x0), p.x).mul(smoothstep(float(z0), e.add(z0), p.y)).mul(float(1).sub(smoothstep(float(x1).sub(e), float(x1), p.x))).mul(float(1).sub(smoothstep(float(z1).sub(e), float(z1), p.y))); });
  const cover = Fn(([p]) => { const [x0, z0, x1, z1] = o.area || [0, 0, 1, 1], here = o.cover ? texture(o.cover, p.sub(vec2(x0, z0)).div(vec2(x1 - x0, z1 - z0))).level(0).r : float(0), wood = o.wood ? o.wood(p) : float(1); return mix(wood, here, o.cover ? inside(p) : 0); });
  const far = Fn(([p, y]) => { const d = u.eye.distance(vec3(p.x, y, p.y)), t = smoothstep(float(o.from[0]), float(o.from[1]), d); return o.area ? mix(1, t, inside(p)) : t; });
  const raise = Fn(() => { const w = positionLocal; return far(w.xz, w.y).mul(smoothstep(.25, .7, cover(w.xz))).mul(o.tall); });
  m.positionNode = Fn(() => positionLocal.add(vec3(0, raise(), 0)))();

  const { wave, crowns: draw } = forestCanopy(THREE, TSL, { sun, size: o.size });
  const NORMAL = property('vec3', 'forestNormal'), SUNNY = property('float', 'forestSunny');

  const ground = xz => {                                  // humus with moss on it, both twice at different sizes so that nothing repeats
    const two = (t, s) => mix(texture(t, xz.mul(s)), texture(t, vec2(xz.y, xz.x.negate()).mul(s * .37).add(.31)), .42), a = wave(xz.mul(.11)).mul(.6).add(wave(xz.mul(.47)).mul(.4)), mossy = smoothstep(.40, .66, a), hc = two(o.maps.humus.c, .34), mc = two(o.maps.moss.c, .29), under = cover(xz);
    const c = mix(hc.rgb.mul(vec3(.62, .56, .46)), mc.rgb.mul(vec3(.52, .62, .50)), mossy), damp = mix(1, .62, under), n = mix(two(o.maps.humus.n, .34).xy, two(o.maps.moss.n, .29).xy, mossy).mul(2).sub(1);
    // too far off for ferns and shrubs: the ground takes their colour
    const away = smoothstep(26, 62, u.eye.distance(positionWorld)), green = vec3(.052, .078, .022).mul(wave(xz.mul(.9)).mul(.7).add(wave(xz.mul(.23)).mul(.6)).add(.25)).mul(mix(1, .55, under));
    return { colour: mix(c.mul(damp).mul(wave(xz.mul(.031)).mul(.35).add(.82)), green, away.mul(.88)), normal: normalWorldGeometry.add(vec3(n.x, 0, n.y.negate()).mul(.9)).normalize() };
  };
  m.colorNode = Fn(() => {
    const xz = positionWorld.xz, near = ground(xz), painted = o.paint ? o.paint({ ...near, xz }) : near, lift = far(xz, positionWorld.y).mul(smoothstep(.2, .6, cover(xz))).toVar(), top = draw(xz, normalWorldGeometry);
    SUNNY.assign(mix(1, top.lit, lift)); NORMAL.assign(mix(painted.normal, top.normal, lift).normalize()); return vec4(mix(painted.colour, top.colour, lift), 1);
  })();
  m.normalNode = Fn(() => cameraViewMatrix.mul(vec4(NORMAL, 0)).xyz.normalize())();
  class GroundLight extends THREE.PhongLightingModel { constructor() { super(false); } direct({ lightDirection, lightColor, reflectedLight }) { reflectedLight.directDiffuse.addAssign(lightColor.mul(normalView.dot(lightDirection).clamp()).mul(SUNNY).mul(diffuseColor.rgb).div(Math.PI)); } }
  m.setupLightingModel = () => new GroundLight(); return m;
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { FOREST_DEFAULTS, FOREST_KINDS, forestRules, forestLevels, loadForestPlants, createForest, createForestAround, FOREST_DISTANT, BANK_PLANTS, BANK_STONES, bankRules, forestCanopy, createForestGround });
P.parts.forest = '0.58.0';
})();
