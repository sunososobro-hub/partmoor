// forest: the slope beside a road, rules only.
import { smoothBetween as smooth } from '../../../base/math.js';
import { hash, noise, pickOf } from './noise.js';

/** What stands on a bank, see bankRules. meshmoor, nature/bank; the others in nature/forest and nature */
export const BANK_PLANTS = ['bank_grass_a', 'bank_grass_b', 'bank_grass_c', 'bank_sweep', 'shrub_wild', 'fern_clump', 'weed_flower', 'silvergrass'];
export const BANK_STONES = ['bank_boulder', 'bank_slab', 'bank_shard'];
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
export function bankRules(opts = {}) {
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
