// forest: what grows where, without any drawing.
import { smoothBetween as smooth } from '../../../base/math.js';
import { FOREST_DEFAULTS } from './kinds.js';
import { hash, noise, pickOf } from './noise.js';

/**
 * The rules, without any drawing. Same options as createForest.
 *   mix(x, z, h)   which big trees grow there: {kinds: {name: weight, ...}, scale} (scale = 1 when left out), or null for what grows there otherwise (cedar, bamboo)
 *   mixEdge        metres by which the edge between two mixes wanders, so that it is no straight line; 12 when left out
 * @returns {{thick(x, z), big(x0, z0, x1, z1), young(...), under(...)}}  thick = 0 clearing .. 1 thicket; the others list plants in a rectangle:
 *   {kind, x, y, z, scale, yaw, stretch, hue, bright}
 */
export function forestRules(opts = {}) {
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
  const edgeOf = o.mixEdge ?? 12, wander = (x, z, salt) => edgeOf * (2 * noise(x / 21, z / 21, S + salt) - 1 + .7 * (2 * hash(Math.round(x * 100), Math.round(z * 100), S + salt) - 1));   // whole tongues, and a few trees among the others
  /** [kind, how large these grow], or null */
  function bigKind(a, i, j) {
    const h = height(a.x, a.z), mix = o.mix?.(a.x + wander(a.x, a.z, 90), a.z + wander(a.x, a.z, 91), h);
    if (mix) { const l = only(Object.entries(mix.kinds)); return l.length ? [pickOf(l, hash(i, j, S + 24)), mix.scale ?? 1] : null; }
    const c = cedar(a.x, a.z, h) * smooth(.34, .52, noise(a.x / 60, a.z / 60, S + 20) * .7 + .3 * hash(i, j, S + 21) + cedar(a.x, a.z, h) * .15), b = bamboo(a.x, a.z, h) * smooth(.63, .71, noise(a.x / 31, a.z / 31, S + 22)), r = hash(i, j, S + 23);
    if (r < b && has('bamboo_clump')) return ['bamboo_clump', 1];
    const l = only([['cryptomeria_a', c * 1.2], ['cryptomeria_b', c * .8], ['tree_round_a', (1 - c) * (.5 + a.t)], ['tree_round_b', (1 - c) * 1.1], ['tree_slim_a', (1 - c) * .7], ['tree_slim_b', (1 - c) * .6]]);
    return l.length ? [pickOf(l, hash(i, j, S + 24)), 1] : null;
  }
  const over = (size, x0, z0, x1, z1, one) => { const out = []; for (let j = Math.floor(z0 / size); j <= Math.floor(z1 / size); j++) for (let i = Math.floor(x0 / size); i <= Math.floor(x1 / size); i++) { const p = one(i, j); if (p && p.x >= x0 && p.x < x1 && p.z >= z0 && p.z < z1) out.push(p); } return out; };
  // which of the big trees stay with fewer and fewer: first every third one in each direction, so that few are still spread evenly
  const rankOf = (i, j) => mod3(i) || mod3(j) ? (1 + hash(i, j, S + 80) * 8) / 9 : hash(i, j, S + 80) / 9;
  const nearTrunk = (x, z, d) => { const i = Math.floor(x / o.spacing), j = Math.floor(z / o.spacing); for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const b = stands(i + u, j + v); if (b && Math.hypot(b.x - x, b.z - z) < d) return true; } return false; };
  return {
    thick,
    /** trees() has a new answer in this rectangle */
    forget(x0, z0, x1, z1) { const s = o.spacing; for (let j = Math.floor(z0 / s) - 2; j <= Math.floor(z1 / s) + 2; j++) for (let i = Math.floor(x0 / s) - 2; i <= Math.floor(x1 / s) + 2; i++) memo.delete((i + 8388608) * 16777216 + j + 8388608); },
    big: (...r) => over(o.spacing, ...r, (i, j) => { const a = stands(i, j), grown = a && bigKind(a, i, j); return grown ? { kind: grown[0], x: a.x, y: height(a.x, a.z) - .08, z: a.z, scale: a.scale * grown[1], ...look(i, j, S + 30) } : null; }),
    /** Of the big trees only those of rank < share, without looking at the others: {..., rank, chance}. wanted(p) has x, z and rank and may say no */
    sparse(x0, z0, x1, z1, share, wanted = () => true) {
      const s = o.spacing, step = share <= 1 / 9 ? 3 : 1, out = [], first = v => Math.ceil(Math.floor(v / s) / step) * step;
      for (let j = first(z0); j <= Math.floor(z1 / s); j += step) for (let i = first(x0); i <= Math.floor(x1 / s); i += step) {
        const rank = rankOf(i, j); if (rank >= share) continue; const x = (i + hash(i, j, S + 10)) * s, z = (j + hash(i, j, S + 11)) * s; if (!(x >= x0 && x < x1 && z >= z0 && z < z1)) continue;
        const p = { x, z, rank }; if (!wanted(p)) continue; const a = stands(i, j), grown = a && bigKind(a, i, j); if (grown) out.push({ ...p, kind: grown[0], y: height(x, z) - .08, scale: a.scale * grown[1], chance: hash(Math.round(x * 100), Math.round(z * 100), 7), ...look(i, j, S + 30) });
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
export function forestLevels(d, levels, blend = .07) {
  const t = levels.map(b => smooth(b * (1 - blend), b * (1 + blend), d)), out = [];
  for (let k = 0; k < levels.length; k++) { const from = t[k], to = k ? t[k - 1] : 1; if (to > from + 1e-4) out.push([k, from, to]); }
  return out;
}
