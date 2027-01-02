// GroundsJS, https://github.com/maxliebscher/GroundsJS
// SPDX-FileCopyrightText: 2026 Max Liebscher
// SPDX-License-Identifier: Apache-2.0
// Modified for partmoor (2027): rewritten in TSL from `ballast` and `pebbles` of src/surfaces/country.js (`crown`, `riverBed`, the small ones in the gaps of the large, the washed crowns and
// dark sockets of the finish) and from src/surfaces/gravel.js (loose and worn places, fines between the stones, the coarse grain), commit 8313d356eb0eb00d8fe7a4a8529641349895d24f.
// Changed: nothing is baked, no picture and no models of stones; a stone is worked out at the pixel, out of the four nearest places for one, as a flattened dome or as a block cut by planes;
// they lie over each other at different heights; where there are few they sink into the earth one by one; that earth is the one of soil.js; colours are to multiply with; a cheap one for phones.
import { closeUp } from './closeup.js';
import { pairOf } from './seams.js';
import { standing } from './water.js';
import { soilNodes } from './soil.js';

/** GRAVEL: somewhere to start from, see gravelNodes. Metres. A strength of plain 0 (small, grain, earth) is not in the shader, nor is the earth when share is plain 1 */
export const GRAVEL = {
  quality: 'high',                                          // 'low' (phones): no search along the line of sight, no shade, the slopes come out of the same sums, the small stones out of the picture
  turn: 0, fade: [.002, .019], grainSize: .5,              // as in CONCRETE.close
  broken: false,                                            // false: worn round. true: broken stone with edges, as on a railway. Not a uniform
  size: .036, depth: .018,                                  // from one large stone to the next; from the highest top down to the bed
  small: 1,                                                 // smaller stones in the gaps of the large ones
  share: 1, patch: .9,                                     // how much of the ground lies under stones, 0..1; the rest is earth, in patches so wide
  tones: [.97, 1.77], warm: [1.05, 1, .92], cold: [.98, 1, 1.01],   // the darkest stone and the palest; each leans to one of these two colours
  gap: [.34, .32, .3],                                      // down between the stones
  grain: 1,                                                 // specks and roughness of the stone itself
  earth: 1, soil: {},                                       // how strong soilClose is in the bare places, and what differs from SOIL there
  soften: .3,                                               // metres of the picture beneath that one pixel shows close by: only its colour is left, not the stones painted on it
  calm: .7,                                                 // how much of the relief grass takes away where it is thick
  drain: 16, shade: .8,                                     // as in CONCRETE.close
  puddle: 1, puddleEdge: .1, puddleColor: [.72, .68, .62], waterRoughness: .07,
};
/** What is different for the broken stones under rails: gravelClose(place, { ...BALLAST, quality }) */
export const BALLAST = { broken: true, size: .062, depth: .034, fade: [.0035, .03], drain: 9, tones: [.91, 1.73], warm: [1.06, 1, .92], cold: [.98, 1, 1.01], gap: [.26, .25, .24] };

const gravelKits = new WeakMap();
// functions with a name may be in a shader only once
function stonesOf(TSL, groundHash) {
  if (gravelKits.has(groundHash)) return gravelKits.get(groundHash);
  const { Fn, If, vec2, vec4, floor, fract } = TSL;
  // The highest of the four nearest stones, one per unit: how high, 0..about .5, how that rises along x and y, and its number 0..1. much: how many of them are there, the others have sunk
  const heap = (name, shape) => Fn(([p, much]) => {
    const c = floor(p.sub(.5)).toVar(), top = vec4(-1, 0, 0, 0).toVar();
    for (const k of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const i = c.add(vec2(...k)).toVar(), h = groundHash(i).toVar(), a = fract(h.mul(157.31)).toVar(), b = fract(h.mul(523.3)).toVar(), d = p.sub(i).sub(vec2(h, a).mul(.64).add(.18)).toVar();
      const way = vec2(a.sub(.497), b.sub(.503)).normalize().toVar(), u = vec2(d.dot(way), d.y.mul(way.x).sub(d.x.mul(way.y))).toVar(), one = shape(u, h, a, b);
      const up = one.up.sub(fract(h.mul(311.7)).sub(much).max(0).mul(1.5)).toVar();
      If(up.greaterThan(top.x), () => { const r = one.rise(); top.assign(vec4(up, r.x.mul(way.x).sub(r.y.mul(way.y)), r.x.mul(way.y).add(r.y.mul(way.x)), fract(h.mul(877.1)))); });
    }
    return top;
  }).setLayout({ name, type: 'vec4', inputs: [{ name: 'p', type: 'vec2' }, { name: 'much', type: 'float' }] });
  const kit = {
    // a dome with a flat crown and steep sides, longer than wide
    round: heap('gravelRound', (u, h, a, b) => {
      const r = b.mul(.24).add(.46).toVar(), thin = vec2(1, a.mul(.45).add(1)).div(r).toVar(), q = u.mul(thin).toVar(), e = q.dot(q).toVar(), tall = r.mul(h.mul(.24).add(.48)).toVar();
      return { up: tall.mul(e.mul(e.mul(.7).add(.3)).oneMinus()), rise: () => q.mul(thin).mul(tall).mul(e.mul(1.4).add(.3)).mul(-2) };
    }),
    // a block: a leaning top, a second cut, and three pairs of sides that do not face each other evenly
    broken: heap('gravelBroken', (u, h, a, b) => {
      const r = b.mul(.22).add(.48).toVar(), lean = vec2(a.sub(.5), h.sub(.5)).mul(.6).toVar();
      const v = vec2(u.x.add(a.mul(.2).sub(.1)), u.y.add(h.mul(.2).sub(.1))).toVar(), w = u.x.mul(.62).add(u.y.mul(.78)).add(b.mul(.16).sub(.08)).toVar();
      const sx = r.sub(v.x.abs()).mul(1.9).toVar(), sy = r.mul(a.mul(.3).add(.62)).sub(v.y.abs()).mul(1.7).toVar(), sw = r.mul(.92).sub(w.abs()).mul(1.5).toVar(), flat = r.mul(.56).add(u.dot(lean)).toVar(), cut = r.mul(.66).sub(u.dot(vec2(b.sub(.35), a.sub(.6)))).toVar();
      const side = sx.min(sy).min(sw).toVar(), crown = flat.min(cut).toVar(), { select } = TSL;
      return { up: side.min(crown), rise: () => select(crown.lessThan(side), select(flat.lessThan(cut), lean, vec2(b.sub(.35), a.sub(.6)).negate()),
        select(sx.lessThanEqual(sy).and(sx.lessThanEqual(sw)), vec2(v.x.sign().mul(-1.9), 0), select(sy.lessThan(sw), vec2(0, v.y.sign().mul(-1.7)), vec2(.62, .78).mul(w.sign()).mul(-1.5)))) };
    }),
  };
  gravelKits.set(groundHash, kit); return kit;
}

/**
 * Loose stones near the camera. Call the result inside Fn(), outside any If().
 * @param {object} TSL      three/tsl
 * @param {object} noises   groundNodes(TSL), or the { groundHash } the shader already has
 * @returns {object}
 *   gravelClose(place, look)   ask it first, then draw the ground there is now (a picture of gravel) at the `at`, `dx`, `dy` it gives, and multiply with its colour
 *     place   as for soilClose: at, dx, dy, pixel, grit, view, sun, and optional cover, grass, pressed, wetness, low
 *     look    what differs from GRAVEL or BALLAST. Numbers, uniforms or nodes, except `quality` and `broken`
 *     gives   what soilClose gives ({ at, dx, dy, pixel, near, lit, sink, color, roughness, slope, water, … }), and bare: 0..1, where earth shows and no stone lies: draw a picture of earth there.
 *             With a share below 1 it goes on in the distance, as patches, or the ground would change its colour where the stones begin; with a share of 1 it is 0.
 *             dx and dy are wide close by, so that a picture read with them gives its plain colour: the stones painted on it would lie across these
 */
export function gravelNodes(TSL, { groundHash }) {
  const { vec2, vec3, float, mix, smoothstep } = TSL, pair = pairOf(TSL, groundHash), stones = stonesOf(TSL, groundHash), ground = closeUp(TSL), pond = standing(TSL), { soilClose } = soilNodes(TSL, { groundHash });
  const three = v => Array.isArray(v) ? vec3(...v) : vec3(v), on = v => v !== 0 && v !== undefined, one = vec3(1);

  const gravelClose = (place, look = {}) => {
    const o = { ...GRAVEL, ...look }, { grass, pressed, wetness, low } = place, sparse = o.share !== 1, little = on(o.small), heap = o.broken ? stones.broken : stones.round, tall = o.broken ? .47 : .5;
    // how many stones lie here, at any distance; the noise is bent so that a share asked for is about that share of the ground
    const there = float(1).toVar(), bare = float(0).toVar(); let patches = null;
    if (sparse) {
      const p = vec2(place.at), wide = float(place.pixel).toVar(), calm = smoothstep(float(o.patch).mul(.3), float(o.patch).mul(1.2), wide).oneMinus(), t = float(o.share).sub(.5).toVar();
      const n = o.quality === 'low' ? pair(p.div(o.patch).add(311)).x.mul(1.15) : pair(p.div(o.patch).add(311)).x.add(pair(p.div(float(o.patch).mul(.27)).add(323)).x.mul(.5));
      there.assign(smoothstep(-.36, .36, n.mul(calm).add(t.mul(t.mul(t).mul(2.9).add(.6))))); patches = smoothstep(.86, .26, there).toVar();
    }
    const close = ground(place, o, ({ at, run, pixel, back, turn, size, read: sharp, quickRead, high }) => {
      const quick = quickRead(), read = high ? sharp : quick, cell = float(o.size).toVar(), depth = float(o.depth), up = depth.div(tall).toVar(), steep = up.div(cell).toVar();
      let hold = float(1); if (on(grass)) hold = hold.mul(float(grass).clamp(0, 1).mul(o.calm).oneMinus()); if (on(pressed)) hold = hold.mul(float(pressed).clamp(0, 1).mul(.6).oneMinus());
      hold = hold.toVar();
      const uv = at.div(size).toVar(), broad = read(1, uv, .31, .8, .6).toVar();
      const much = there, stay = sparse ? much.mul(1.45).sub(.4).toVar() : float(1), bed = sparse ? much.oneMinus().mul(.26).add(.06).toVar() : float(.04);
      // small ones smaller than the pixel: only how high and how pale they are on average
      const fine = little ? smoothstep(cell.mul(.12), cell.mul(.36), pixel).oneMinus().toVar() : null;
      const sway = vec2(broad.y.sub(.47), broad.z.sub(.54)).toVar(), bent = run.div(cell).add(sway).toVar();
      const usual = (sparse ? stay.oneMinus().mul(-.8).add(.3) : float(.3)).toVar();
      const plain = () => {
        const s = heap(bent, stay).toVar(), k = float(o.broken ? .044 : .031).div(cell), n = read(0, uv, k).toVar(), h = s.x.mul(up).toVar(), chips = bed.add(n.w.mul(.9).mul(much)).mul(depth).toVar(), over = smoothstep(-.0012, .0012, h.sub(chips)).toVar();
        const rise = mix(n.yz.sub(.5).mul(much.mul(2.4)), s.yz.mul(steep), over).mul(hold).toVar(); rise.mulAssign(float(1.1).div(rise.length().max(1e-4)).min(1));
        return { down: depth.sub(h.max(chips)).clamp(0, depth).mul(hold), rise, tone: mix(smoothstep(.2, .75, n.x), s.w, over), over: sparse ? over.max(smoothstep(.05, .25, n.w).mul(smoothstep(.3, .7, much))) : over, grain: n };
      };
      const shape = coarse => q => {
        const p = bent.add(q.div(cell)).toVar(), s = heap(p, stay).toVar(), h = s.x.mul(up).toVar(), tone = s.w.toVar(), floorAt = bed.mul(depth).toVar();
        if (coarse) return { down: depth.sub(h.max(little ? floorAt.max(usual.mul(up).mul(.5).add(depth.mul(.2)).mul(o.small)) : floorAt)).clamp(0, depth).mul(hold) };
        const over = float(1).toVar();
        if (little) {
          const t = heap(vec2(p.y, p.x.negate()).mul(2.3).add(57), stay).toVar(), k = mix(usual, t.x, fine).mul(up).mul(.5).add(depth.mul(.2)).mul(o.small).toVar();
          TSL.If(k.greaterThan(h), () => { h.assign(k); tone.assign(mix(.5, t.w, fine)); });
        }
        const n = read(0, uv.add(back(q).div(size)), 2.1, .6, .8).toVar(), sand = floorAt.add(n.w.mul(.1).mul(depth));
        over.assign(smoothstep(-.0006, .0006, h.sub(sand))); h.assign(h.max(sand));
        return { down: depth.sub(h).clamp(0, depth).mul(hold), tone, over, grain: n };
      }, below = high ? shape(false) : plain;
      return {
        below, ...(high ? { rough: shape(true), steps: 8 } : {}), deepest: depth.mul(hold), shadeDepth: depth.mul(hold).max(.002).toVar(),
        paint({ moved, here, deep, color, slope, roughness }) {
          const { tone, over, grain } = here, p = uv.add(moved.div(size)).toVar(), strong = hold.mul(.6).add(.4), lie = smoothstep(.2, .95, deep.div(depth.mul(hold).max(1e-4))).toVar();
          const pale = mix(float(o.tones[0]), float(o.tones[1]), tone).toVar(), hue = mix(three(o.warm), three(o.cold), smoothstep(.25, .75, tone.mul(7.13).fract()));
          const stone = hue.mul(pale.mul(high ? 1 : sparse ? much.mul(.2).add(.84) : 1.04)).mul(broad.x.sub(.54).mul(.35).add(1)).toVar();
          if (on(o.grain)) {
            const speck = high ? read(0, p, 3.7, .38, .925).toVar() : grain;
            stone.mulAssign(speck.x.sub(.385).mul(high ? .8 : .5).mul(o.grain).add(1));
            if (high) slope.addAssign(turn(speck.yz.sub(.5), .38, -.925).mul(.35).mul(o.grain)); 
          }
          stone.mulAssign(mix(one, three(o.gap), lie)); roughness.addAssign(over.mul(-.08));
          if (sparse) { bare.assign(over.oneMinus().mul(smoothstep(0, .24, much.oneMinus()))); stone.assign(mix(stone, one, bare)); }
          color.mulAssign(mix(one, stone, strong));
          return { open: lie, low: deep };
        },
      };
    });
    const bareClose = bare.mul(close.near).toVar(); if (sparse) bare.assign(mix(patches, bare, close.near));
    // the picture beneath: read over so wide a piece that the stones on it are gone
    const wide = float(o.soften).mul(close.near.pow(4)).toVar(), dx = vec2(close.dx.x.add(wide), close.dx.y).toVar(), dy = vec2(close.dy.x, close.dy.y.add(wide)).toVar(), lowest = float(close.low).toVar();
    if (sparse && on(o.earth)) {
      // the earth of soil.js where no stone lies; where one does it is covered, and not worked out
      const earth = soilClose({ at: close.at, dx: close.dx, dy: close.dy, pixel: close.pixel, grit: place.grit, cover: bareClose.oneMinus(), ...(on(grass) ? { grass } : {}), ...(on(pressed) ? { pressed } : {}) }, { quality: o.quality, turn: o.turn, fade: o.fade, grainSize: o.grainSize, craze: 0, ...o.soil });
      const much = float(o.earth); close.color.mulAssign(mix(one, earth.color, much)); close.slope.addAssign(earth.slope.mul(much)); close.roughness.addAssign(earth.roughness.mul(much)); lowest.addAssign(earth.low.mul(much));
    }
    // water in the lowest places: only close by, further off they are smaller than a pixel
    const under = float(0).toVar();
    if (on(wetness) && on(o.puddle)) {
      const deepest = (low === undefined ? lowest : float(low).clamp(0, 1).mul(close.near).add(lowest)).min(1).toVar();
      const { water, hem } = pond({ full: float(wetness).clamp(0, 1).toVar(), lowest: deepest, edge: float(o.puddleEdge), much: o.puddle });
      under.assign(water);
      close.color.mulAssign(mix(one, three(o.puddleColor), under.mul(.55).add(hem.mul(.45)))); close.slope.mulAssign(under.oneMinus());
    }
    return { ...close, dx, dy, low: lowest, water: under, bare };
  };
  return { gravelClose };
}
