// GroundsJS, https://github.com/maxliebscher/GroundsJS
// SPDX-FileCopyrightText: 2026 Max Liebscher
// SPDX-License-Identifier: Apache-2.0
// Modified for partmoor (2027): rewritten in TSL from `forestRoots` and the bark of `outcropField` of src/outcrops.js, and the humus and the leaf fragments of `forestFloor` of
// src/surfaces/country.js, commit 8313d356eb0eb00d8fe7a4a8529641349895d24f. Changed: nothing is baked and the mesh stays level, roots run along the lines where a soft noise has one
// value, without end, and are worked out once at the pixel; whole leaves instead of fragments; colours are to multiply with, slopes say how it rises; a cheap one for phones.
import { closeUp } from './closeup.js';
import { pairOf } from './seams.js';
import { shareOf } from './share.js';
import { poolsOf } from './water.js';

/** WOODLAND: somewhere to start from, see woodlandNodes. Metres. A share or strength of plain 0 (roots, twigs, leaves, litter, moss) is not in the shader */
export const WOODLAND = {
  quality: 'high',                                          // 'low' (phones): no search along the line of sight, no shade
  turn: 0, fade: [.006, .034], grainSize: .5,               // as in CONCRETE.close
  roots: .6, rootWidth: .14, rootHeight: .05, rootEvery: 2.3,   // what share of their length roots lie open, the rest is under earth and leaves; how wide and how high the thickest are; about so far from one to the next
  thin: .35,                                                 // thinner roots that run across the thick ones: how much of them lies open
  rootColor: [2.3, 1.75, 2.4], barkDark: .5, moss: .3, mossColor: [1.15, 1.4, .9],   // bark; how much darker its furrows are; what share of the bark is mossy
  litter: .03, litterSize: .2,                             // how high the litter has drifted, and how wide such a heap is
  leaves: .75, leafSize: .085,                              // what share of the ground has single leaves on it, and how long a large one is
  leafColor: [2.4, 1.73, 1.54], leafDark: [.7, .55, .7],   // from the driest leaf to the most rotten
  calm: .8,                                                 // how much of the relief grass takes away where it is thick
  drain: 24, shade: .75,                                    // as in CONCRETE.close
  puddle: 1, puddleEdge: .1, puddleColor: [.6, .52, .45], waterRoughness: .07,
};

const riseKits = new WeakMap();
// functions with a name may be in a shader only once
function risingOf(TSL, groundHash) {
  if (riseKits.has(groundHash)) return riseKits.get(groundHash);
  const { Fn, vec2, vec3, float, floor, fract } = TSL;
  /** A soft noise 0..1, one bump per unit, and how it rises along x and y */
  const woodlandRise = Fn(([p]) => {
    const i = floor(p).toVar(), f = fract(p).toVar(), g = f.mul(f).toVar(), u = g.mul(f).mul(f.mul(f.mul(6).sub(15)).add(10)).toVar(), du = g.mul(30).mul(f.mul(f.sub(2)).add(1)).toVar();
    const a = groundHash(i).toVar(), b = groundHash(i.add(vec2(1, 0))).sub(a).toVar(), c = groundHash(i.add(vec2(0, 1))).sub(a).toVar(), d = groundHash(i.add(vec2(1, 1))).sub(a).sub(b).sub(c).toVar();
    return vec3(a.add(b.mul(u.x)).add(c.mul(u.y)).add(d.mul(u.x).mul(u.y)), du.x.mul(b.add(d.mul(u.y))), du.y.mul(c.add(d.mul(u.x))));
  }).setLayout({ name: 'woodlandRise', type: 'vec3', inputs: [{ name: 'p', type: 'vec2' }] });
  riseKits.set(groundHash, woodlandRise); return woodlandRise;
}

/**
 * The ground of a wood near the camera: roots that stand out of it, litter in drifts, single leaves. Call the result inside Fn(), outside any If().
 * @param {object} TSL      three/tsl
 * @param {object} noises   groundNodes(TSL), or the { groundHash } the shader already has
 * @returns {object}
 *   woodlandClose(place, look)   ask it first, then draw the ground there is now at the `at` it gives, and multiply with its colour
 *     place   as in soilClose: at, dx, dy, pixel, grit, view, sun, cover, grass, pressed, wetness, low
 *     look    what differs from WOODLAND. Numbers, uniforms or nodes, except `quality`
 *     gives   what soilClose gives, and bare: 0..1, bark and whole leaves, which the picture beneath must not show through: take its average colour there before multiplying
 */
export function woodlandNodes(TSL, { groundHash }) {
  const { If, vec2, vec3, float, mix, smoothstep, floor, fract, select } = TSL, pair = pairOf(TSL, groundHash), rising = risingOf(TSL, groundHash), ground = closeUp(TSL), share = shareOf(TSL), poolOver = poolsOf(TSL);
  const three = v => Array.isArray(v) ? vec3(...v) : vec3(v), on = v => v !== 0 && v !== undefined, one = vec3(1);

  /** The root next to `p`: metres to its middle (either side), which way that grows, how thick it is here. `every` metres from one to the next, `open`: what share of it shows */
  const rootBy = (p, every, half, open, salt, some) => {
    // drawn out along x: a line of one value is a ring often enough
    const long = vec2(.68, 1.2), off = float(99).toVar(), way = vec2(1, 0).toVar(), m = (some ?? pair(p.div(float(every).mul(.8)).add(salt * 3 + 7))).toVar();
    // thick here, thin there. It does not end: it goes under, little by little, and comes up again; so too where the noise is all but level, or it would spread out flat there
    const out = smoothstep(-.3, .3, m.x.add(float(open).sub(.5).mul(.9))).toVar(), find = () => {
      const n = rising(p.div(every).mul(long).add(salt)).toVar(), grow = n.yz.mul(long).toVar(), steep = grow.length().max(.25).toVar();
      off.assign(n.x.sub(.5).div(steep).mul(every)); way.assign(grow.div(steep)); out.mulAssign(smoothstep(.6, 1.2, steep));
    };
    // (for phones, which do not see what is covered: only where it comes up at all)
    if (some) If(out.greaterThan(.22), find); else find();
    return { off, way, half: m.y.mul(.7).add(.8).mul(half).toVar(), under: out.oneMinus().toVar() };
  };
  /** One of the leaves lying near `p` (one per unit): the topmost. hit: 0..1, on a leaf; its number; how it is tilted; shade: 0..1, in the shade of one. few: for phones, leaves that keep to their own square */
  const leavesBy = (p, many, toSun, soft, salt, few) => {
    const c = (few ? floor(p) : floor(p.sub(.5))).toVar(), hit = float(0).toVar(), number = float(0).toVar(), tilt = vec2(0).toVar(), vein = float(0).toVar(), shade = float(0).toVar();
    for (const k of few ? [[0, 0]] : [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const i = c.add(vec2(...k)).toVar(), h = groundHash(i.add(salt)).toVar(), h2 = fract(h.mul(157.31)).toVar(), h3 = fract(h.mul(311.7)).toVar(), h4 = fract(h.mul(523.3)).toVar();
      const x = vec2(h3.sub(.5), fract(h3.mul(89.3)).sub(.5)).add(1e-4).normalize().toVar(), d = p.sub(i).sub(vec2(h, h2).mul(few ? .24 : .5).add(few ? .38 : .25)).toVar(), long = h4.mul(few ? .12 : .24).add(few ? .38 : .34).toVar(), broad = long.mul(h2.mul(.22).add(.3)).toVar();
      const shape = d => { const u = d.dot(x).toVar(), side = d.y.mul(x.x).sub(d.x.mul(x.y)), v = (few ? side : side.add(u.mul(u).mul(h.sub(.5)).mul(1.6))).toVar(), t = u.div(long).toVar(), r = t.mul(t).oneMinus().max(0).mul(t.mul(.28).add(1)).toVar(); return { u, v, t, in: broad.mul(r).sub(v.abs()).toVar() }; };
      If(fract(h.mul(811.9)).lessThan(many), () => {
        const s = shape(d), full = smoothstep(soft.negate(), soft, s.in).toVar();
        if (toSun) shade.assign(shade.mul(full.oneMinus()).max(smoothstep(-.05, .06, shape(d.add(toSun)).in).mul(full.oneMinus())));
        hit.assign(mix(hit, 1, full)); number.assign(mix(number, h2, full));
        // the rims have curled up, and every leaf lies a little aslant
        const across = vec2(x.y.negate(), x.x); tilt.assign(mix(tilt, across.mul(s.v.div(broad).mul(.6).add(h4.sub(.5).mul(.7))).add(x.mul(h.sub(.5).mul(.5))), full));
        if (!few) vein.assign(mix(vein, smoothstep(.006, .022, s.v.abs()).oneMinus().mul(.8), full));
      });
    }
    return { hit, number, tilt, vein, shade };
  };

  const woodlandClose = (place, look = {}) => {
    const o = { ...WOODLAND, ...look }, { grass, pressed, sun } = place, rooted = on(o.roots), thin = rooted && on(o.thin) && o.quality !== 'low', drifted = on(o.litter), leafy = on(o.leaves), bare = float(0).toVar();
    const close = ground(place, o, ({ at, run, pixel, back, along, turn, size, read: sharp, quickRead, high }) => {
      const quick = quickRead(), read = high ? sharp : quick, uv = at.div(size).toVar(), broad = read(1, uv, .29, .8, .6).toVar();
      let hold = float(1); if (on(grass)) hold = hold.mul(float(grass).clamp(0, 1).mul(o.calm).oneMinus()); const firm = on(pressed) ? float(pressed).clamp(0, 1).mul(.9).oneMinus() : float(1); hold = hold.toVar();
      const bent = run.add(broad.xy.sub(.5).mul(.1)).toVar(), blur = pixel.mul(.5).toVar(), height = float(o.rootHeight).mul(hold).toVar(), drift = float(o.litter).mul(hold).mul(firm).toVar();
      const lines = [], t = run.mul(2.9).div(o.rootEvery), far = high ? undefined : vec2(t.x.add(t.y.mul(.44)), t.y.sub(t.x.mul(.37)).mul(1.7)).sin().mul(.4); if (rooted) lines.push(rootBy(bent, o.rootEvery, float(o.rootWidth).mul(.5), o.roots, 31, far)); if (thin) lines.push(rootBy(bent.yx, float(o.rootEvery).mul(.62), float(o.rootWidth).mul(.26), o.thin, 77));
      if (thin) { lines[1].way = lines[1].way.yx; }
      const rise = height.div(float(o.rootWidth).mul(.5)).toVar();   // metres high for a metre of half width
      /** how high the roots stand at `q` (far below where there is none), the one that is highest, and how far in it that is (-1..1) */
      const rootAt = q => {
        const top = float(-1).toVar(), across = float(0).toVar(), skirt = float(0).toVar(), lean = vec2(0).toVar();
        for (const l of lines) {
          const s = l.off.add(l.way.dot(q)).toVar(), d = s.div(l.half).toVar(), look = () => {
            const body = d.mul(d).oneMinus().max(0).sqrt().toVar(), h = l.half.mul(rise).mul(body.sub(l.under.mul(1.3))).toVar();
            If(h.greaterThan(top), () => { top.assign(h); across.assign(s); if (!high) lean.assign(l.way.mul(d.negate().div(body.max(.6))).mul(rise)); });
          };
          if (high) look(); else If(d.abs().lessThan(1), look);
          if (high) skirt.assign(skirt.max(l.half.mul(rise).mul(smoothstep(.9, 3.4, d.abs()).oneMinus()).mul(l.under.mul(.5).oneMinus())));
        }
        return { top, across, skirt, lean };
      };
      const shape = coarse => q => {
        const there = uv.add(back(q).div(size)).toVar(), n = (coarse ? quick : read)(1, there, float(.5 / 8).div(o.litterSize)).toVar(), r = rooted ? rootAt(q) : { top: float(-1), across: float(0), skirt: float(0) };
        const small = coarse ? float(.5) : read(1, there, 1.3, .6, .8).x, heap = n.x.mul(.75).add(small.mul(.25)).clamp(0, 1).toVar();
        // what has drifted against a root lies higher there
        const floor_ = (drifted ? heap.sub(.5).mul(drift) : float(0)).add(r.skirt.mul(.38)).toVar(), proud = r.top.sub(floor_).toVar(), h = floor_.max(r.top).toVar();
        return { down: top.sub(h), heap, n, root: smoothstep(0, .005, proud).mul(smoothstep(0, .003, r.top)), across: r.across, high: proud.max(0) };
      };
      // as high as it gets within reach of a slanting look: where no root is near, the search has less to go through and takes finer steps
      const top = drift.mul(.5).toVar(); if (high) for (const l of lines) top.assign(top.max(select(l.off.abs().lessThan(l.half.add(.3)), l.half.mul(1.25).mul(rise).mul(l.under.mul(1.2).oneMinus().max(0)).add(.004), 0))); const deepest = top.add(drift.mul(.5)).toVar();
      const plain = () => {
        const heap = broad.x.toVar(), r = rooted ? rootAt(vec2(0)) : { top: float(-1), across: float(0), skirt: float(0), lean: vec2(0) };
        const floor_ = (drifted ? heap.sub(.54).mul(drift) : float(0)).add(r.skirt.mul(.38)).toVar(), proud = r.top.sub(floor_).toVar(), root = smoothstep(0, .005, proud).mul(smoothstep(0, .003, r.top)).toVar();
        return { down: top.sub(floor_.max(r.top)), heap, n: broad, root, across: r.across, high: proud.max(0), rise: r.lean.mul(root).toVar() };
      };
      return {
        below: high ? shape(false) : plain, ...(high ? { rough: shape(true), steps: 8 } : {}), lift: top, deepest, shadeDepth: deepest.max(.001).toVar(),
        paint({ q, moved, here, color, slope, roughness }) {
          const { heap, root, across } = here, spot = uv.add(moved.div(size)).toVar(), p = run.add(q).toVar(), litter = root.oneMinus().toVar(), loose = smoothstep(.004, .016, here.high).oneMinus().toVar();   // leaves lie over the low edges of a root, not on top of it
          if (drifted) color.mulAssign(mix(1, heap.sub(.535).mul(1.1).add(1), litter));
          if (rooted) {
            If(root.greaterThan(0), () => {
              const grain = read(0, spot, 1.3, .8, .6).toVar(), lines = across.mul(330).add(broad.x.mul(high ? 9 : 4)).add(here.n.y.mul(high ? 8 : 3)).toVar(), seen = smoothstep(.009, .002, pixel);
              const crack = smoothstep(.1, .95, lines.sin().add(lines.mul(2.51).sin().mul(.4))).mul(seen).mul(smoothstep(.002, .012, here.high)).toVar();
              const green = on(o.moss) ? share(o.moss, here.n.z.add(broad.w.mul(.4)).sub(.75)) : float(0);
              const bark = mix(three(o.rootColor), three(o.mossColor), green).mul(crack.mul(o.barkDark).oneMinus()).mul(grain.x.sub(.385).mul(.8).add(1)).mul(smoothstep(0, .022, here.high).mul(.35).add(.72));
              color.assign(mix(color, bark, root)); slope.assign(mix(slope, grain.yz.sub(.5).mul(.6), root)); bare.assign(mix(bare, 1, root));
            });
          }
          if (leafy) {
            const many = share(o.leaves, broad.z.sub(.54)).mul(high ? .85 : 1).toVar(), cell = float(o.leafSize).div(1.16), l = high && sun !== undefined ? vec3(sun).toVar() : null, to = l ? along(l.xz).div(l.y.max(.35)).mul(.004).div(cell).toVar() : null;
            for (const [salt, a, b] of high ? [[17, 1, 0], [217, .8, .6]] : [[17, .8, .6]]) {
              const spin = (v, back) => a === 1 ? v : turn(v, a, back ? -b : b), leaf = leavesBy(spin(p).div(cell), many, to && spin(to), pixel.div(cell).mul(.6).add(.012).toVar(), salt, !high), shown = leaf.hit.mul(loose).toVar();
              if (to) color.mulAssign(leaf.shade.mul(loose).mul(-.45).add(1));
              const tone = mix(three(o.leafDark), three(o.leafColor), leaf.number.mul(leaf.number)).mul(high ? 1 : .9).mul(leaf.vein.mul(.25).add(1));
              color.assign(mix(color, tone, shown.mul(.92))); slope.assign(mix(slope, back(spin(leaf.tilt, true)).mul(.55), shown)); bare.assign(mix(bare, .8, shown)); roughness.subAssign(shown.mul(.12));
            }
          }
          return { open: float(0), low: here.down.sub(top).add(drift.mul(.5)).max(0) };
        },
      };
    });
    bare.mulAssign(close.near);
    return { ...poolOver(close, place, o), bare };
  };
  return { woodlandClose };
}
