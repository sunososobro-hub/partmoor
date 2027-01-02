// GroundsJS, https://github.com/maxliebscher/GroundsJS
// SPDX-FileCopyrightText: 2026 Max Liebscher
// SPDX-License-Identifier: Apache-2.0
// Modified for partmoor (2027): rewritten in TSL from `ballast` and `pebbles` of src/surfaces/country.js (`crown`, `riverBed`, the small ones in the gaps of the large, the washed crowns and
// dark sockets of the finish) and from src/surfaces/gravel.js (loose and worn places, fines between the stones, the coarse grain), commit 8313d356eb0eb00d8fe7a4a8529641349895d24f.
// Changed: nothing is baked, no picture and no models of stones; a stone is worked out at the pixel, out of the four nearest places for one, as a flattened dome or as a block cut by planes;
// they lie over each other at different heights; where there are few they sink into the earth one by one; that earth is the one of soil.js; colours are to multiply with; a cheap one for phones.
import { closeUp } from './closeup.js';
import { pairOf } from './seams.js';
import { poolsOf } from './water.js';
import { soilNodes } from './soil.js';

/** GRAVEL: somewhere to start from, see gravelNodes. Metres. A strength of plain 0 (small, grain, earth) is not in the shader, nor is the earth when share is plain 1 */
export const GRAVEL = {
  quality: 'high',                                          // 'low' (phones): no search along the line of sight, no shade, the slopes come out of the same sums, the small stones out of the picture
  turn: 0, fade: [.002, .019], grainSize: .5,              // as in CONCRETE.close
  broken: false,                                            // false: worn round. true: broken stone with edges, as on a railway. Not a uniform
  size: .036, depth: .018,                                  // from one large stone to the next; from the highest top down to the bed
  small: 1,                                                 // smaller stones in the gaps of the large ones
  share: 1, patch: .9,                                     // how much of the ground lies under stones, 0..1; the rest is earth, in patches so wide
  tones: [1, 1.8], warm: [1.05, 1, .92], cold: [.98, 1, 1.01],   // the darkest stone and the palest; each leans to one of these two colours
  gap: [.34, .32, .3],                                      // down between the stones
  grain: 1,                                                 // specks and roughness of the stone itself
  earth: 1, soil: {},                                       // how strong soilClose is in the bare places, and what differs from SOIL there
  soften: .3,                                               // metres of the picture beneath that one pixel shows close by: only its colour is left, not the stones painted on it
  calm: .7,                                                 // how much of the relief grass takes away where it is thick
  drain: 42, shade: .8,                                     // as in CONCRETE.close
  soak: .6,                                                 // how much of `wetness` stands between the stones: the rest runs off below, so that their tops stay out
  puddle: 1, puddleEdge: .1, puddleColor: [.72, .68, .62], waterRoughness: .07,
};
/** What is different for the broken stones under rails: gravelClose(place, { ...BALLAST, quality }) */
export const BALLAST = { broken: true, size: .056, depth: .031, fade: [.003, .028], drain: 24, tones: [.9, 1.7], warm: [1.06, 1, .92], cold: [.98, 1, 1.01], gap: [.26, .25, .24] };

const gravelKits = new WeakMap();
// functions with a name may be in a shader only once
function stonesOf(TSL, groundHash) {
  if (gravelKits.has(groundHash)) return gravelKits.get(groundHash);
  const { Fn, If, vec2, vec3, vec4, floor, fract, select } = TSL, numbers = h => fract(h.mul(vec3(157.31, 523.3, 311.7))).toVar();
  // The highest of the four nearest stones, one per unit: how high, 0..about .5, where its middle lies from here, and its number 0..1. much, in the thin ones: how many of them are there, the others have sunk
  const heap = (name, shape, thin) => Fn(([p, much]) => {
    const first = floor(p.y.sub(.5)).toVar(), top = vec4(-1, 0, 0, 0).toVar();
    // every row begins somewhere else, or they would stand in columns
    for (const k of [0, 1]) { const line = first.add(k).toVar(), on = vec2(p.x.add(fract(line.mul(.618))), p.y).toVar(), c = floor(on.x.sub(.5)).toVar(); for (const j of [0, 1]) {
      const i = vec2(c.add(j), line).toVar(), h = groundHash(i).toVar(), n = numbers(h), d = on.sub(i).sub(vec2(h, n.x).mul(.64).add(.18)).toVar();
      let up = shape(d, h, n).up; if (thin) up = up.sub(n.z.sub(much).max(0).mul(1.5)); up = up.toVar();
      If(up.greaterThan(top.x), () => { top.assign(vec4(up, d, h)); });
    } }
    return top;
  }).setLayout({ name, type: 'vec4', inputs: [{ name: 'p', type: 'vec2' }, { name: 'much', type: 'float' }] });
  // a dome with a flat crown and steep sides, longer than wide
  const round = (d, h, n) => {
    const r = n.y.mul(.24).add(.46).toVar(), way = vec2(n.x, h).sub(.5).mul(2.1).toVar(), along = d.dot(way).toVar(), e = d.dot(d).add(along.mul(along)).div(r.mul(r)).toVar(), tall = r.mul(h.mul(.24).add(.48)).toVar();
    return { up: tall.mul(e.mul(e.mul(.7).add(.3)).oneMinus()), rise: () => d.add(way.mul(along)).mul(tall).mul(e.mul(1.4).add(.3)).mul(-2).div(r.mul(r)) };
  };
  // a block: a leaning top, a second cut, and three pairs of sides that do not face each other evenly
  const broken = (d, h, n) => {
    const a = n.x, b = n.y, x = a.mul(2).sub(1).toVar(), way = vec2(x, x.abs().oneMinus()).mul(1.16).toVar(), u = vec2(d.dot(way), d.y.mul(way.x).sub(d.x.mul(way.y))).toVar();
    const r = b.mul(.22).add(.48).toVar(), lean = vec2(a.sub(.5), h.sub(.5)).mul(.6).toVar(), v = vec2(u.x.add(a.mul(.2).sub(.1)), u.y.add(h.mul(.2).sub(.1))).toVar(), w = u.x.mul(.62).add(u.y.mul(.78)).add(b.mul(.16).sub(.08)).toVar();
    const sx = r.sub(v.x.abs()).mul(1.9).toVar(), sy = r.mul(a.mul(.3).add(.62)).sub(v.y.abs()).mul(1.7).toVar(), sw = r.mul(.92).sub(w.abs()).mul(1.5).toVar(), flat = r.mul(.56).add(u.dot(lean)).toVar(), cut = r.mul(.66).sub(u.dot(vec2(b.sub(.35), a.sub(.6)))).toVar();
    return { up: sx.min(sy).min(sw).min(flat).min(cut), rise: () => {
      const side = sx.min(sy).min(sw).toVar(), t = select(flat.min(cut).lessThan(side), select(flat.lessThan(cut), lean, vec2(b.sub(.35), a.sub(.6)).negate()),
        select(sx.lessThanEqual(sy).and(sx.lessThanEqual(sw)), vec2(v.x.sign().mul(-1.9), 0), select(sy.lessThan(sw), vec2(0, v.y.sign().mul(-1.7)), vec2(.62, .78).mul(w.sign()).mul(-1.5)))).toVar();
      return vec2(t.x.mul(way.x).sub(t.y.mul(way.y)), t.x.mul(way.y).add(t.y.mul(way.x)));
    } };
  };
  const tone = top => fract(top.w.mul(877.1)), rise = shape => top => { const d = top.yz.toVar(), h = top.w.toVar(); return shape(d, h, numbers(h)).rise(); };
  const kit = { round: { heap: heap('gravelRound', round), thin: heap('gravelRoundThin', round, true), rise: rise(round), tone }, broken: { heap: heap('gravelBroken', broken), thin: heap('gravelBrokenThin', broken, true), rise: rise(broken), tone } };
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
  const { vec2, vec3, float, mix, smoothstep } = TSL, pair = pairOf(TSL, groundHash), stones = stonesOf(TSL, groundHash), ground = closeUp(TSL), poolOver = poolsOf(TSL), { soilClose } = soilNodes(TSL, { groundHash });
  const three = v => Array.isArray(v) ? vec3(...v) : vec3(v), on = v => v !== 0 && v !== undefined, one = vec3(1);

  const gravelClose = (place, look = {}) => {
    const o = { ...GRAVEL, ...look }, { grass, pressed, wetness, low, cover } = place, sparse = o.share !== 1, little = on(o.small), kind = o.broken ? stones.broken : stones.round, { rise: riseOf, tone: toneOf } = kind, heap = sparse ? kind.thin : kind.heap, tall = o.broken ? .47 : .5;
    // how many stones lie here, at any distance; the noise is bent so that a share asked for is about that share of the ground
    const there = float(1).toVar(), bare = float(0).toVar(); let patches = null;
    if (sparse) {
      const p = vec2(place.at), wide = float(place.pixel).toVar(), calm = smoothstep(float(o.patch).mul(.3), float(o.patch).mul(1.2), wide).oneMinus(), t = float(o.share).sub(.5).toVar();
      const n = o.quality === 'low' ? pair(p.div(o.patch).add(311)).x.mul(1.15) : pair(p.div(o.patch).add(311)).x.add(pair(p.div(float(o.patch).mul(.27)).add(323)).x.mul(.5));
      there.assign(smoothstep(-.36, .36, n.mul(calm).add(t.mul(t.mul(t).mul(2.9).add(.6))))); patches = smoothstep(.86, .26, there).toVar();
    }
    // where every stone has sunk nothing of them is worked out
    const none = sparse ? smoothstep(.06, .03, there) : null;
    const close = ground(sparse ? { ...place, cover: cover === undefined ? none : none.max(cover) } : place, o, ({ at, run, pixel, back, turn, size, read: sharp, quickRead, high }) => {
      const quick = quickRead(), read = high ? sharp : quick, cell = float(o.size).toVar(), depth = float(o.depth), up = depth.div(tall).toVar(), steep = up.div(cell).toVar();
      const level = on(grass) || on(pressed); let hold = float(1); if (on(grass)) hold = hold.mul(float(grass).clamp(0, 1).mul(o.calm).oneMinus()); if (on(pressed)) hold = hold.mul(float(pressed).clamp(0, 1).mul(.6).oneMinus());
      hold = hold.toVar(); const held = v => level ? v.mul(hold) : v;
      const uv = at.div(size).toVar(), broad = high ? read(1, uv, .31, .8, .6).toVar() : null;
      const much = there, stay = sparse ? much.mul(1.45).sub(.4).toVar() : float(1), bed = sparse ? much.oneMinus().mul(.26).add(.06).toVar() : float(.04);
      // small ones smaller than the pixel: only how high and how pale they are on average
      const fine = little ? smoothstep(cell.mul(.12), cell.mul(.36), pixel).oneMinus().toVar() : null;
      // bent a little, or the stones would lie in rows
      const sway = high ? vec2(broad.y.sub(.47), broad.z.sub(.54)) : vec2(0, run.x.div(cell).mul(.075).fract().sub(.5).abs().mul(1.5)), bent = run.div(cell).add(sway).toVar();
      const usual = (sparse ? stay.oneMinus().mul(-.8).add(.3) : float(.3)).toVar();
      const plain = () => {
        const s = heap(bent, stay).toVar(), h = s.x.mul(up).toVar(), tone = toneOf(s).toVar(), over = float(1).toVar(), speck = float(1).toVar(), rise = riseOf(s).mul(steep).toVar(), lowest = bed.mul(depth).toVar();
        // one look at the picture: small stones where no large one stands, the grain of the stone on one
        TSL.If(h.lessThan(depth.mul(.5)), () => {
          const n = read(0, uv, float(o.broken ? .044 : .031).div(cell)).toVar(), chips = lowest.add(n.w.mul(.7).mul(much).mul(depth)).toVar(), shown = smoothstep(-.0012, .0012, h.sub(chips)).toVar();
          rise.assign(mix(n.yz.sub(.5).mul(much.mul(2.4)), rise, shown)); tone.assign(mix(n.x.mul(1.6).sub(.25), tone, shown)); h.assign(h.max(chips)); over.assign(sparse ? shown.max(smoothstep(.05, .25, n.w).mul(smoothstep(.3, .7, much))) : shown);
        }).Else(() => { if (on(o.grain)) { const n = read(0, uv, 2.9).toVar(); speck.assign(n.x.sub(.385).mul(1.1).mul(o.grain).add(1)); rise.addAssign(n.yz.sub(.5).mul(.55).mul(o.grain)); } });
        rise.assign(held(rise.clamp(-.78, .78)));
        return { down: held(depth.sub(h).max(0)), rise, tone, over, speck };
      };
      const shape = coarse => q => {
        const p = bent.add(q.div(cell)).toVar(), s = heap(p, stay).toVar(), h = s.x.mul(up).toVar(), tone = toneOf(s).toVar(), floorAt = bed.mul(depth).toVar();
        if (coarse) return { down: held(depth.sub(h.max(little ? floorAt.max(usual.mul(up).mul(.5).add(depth.mul(.2)).mul(o.small)) : floorAt)).clamp(0, depth)) };
        const over = float(1).toVar();
        if (little) {
          const t = heap(vec2(p.y, p.x.negate()).mul(2.3).add(57), stay).toVar(), k = mix(usual, t.x, fine).mul(up).mul(.5).add(depth.mul(.2)).mul(o.small).toVar();
          TSL.If(k.greaterThan(h), () => { h.assign(k); tone.assign(mix(.5, toneOf(t), fine)); });
        }
        const n = read(0, uv.add(back(q).div(size)), 2.1, .6, .8).toVar(), sand = floorAt.add(n.w.mul(.1).mul(depth));
        over.assign(smoothstep(-.0006, .0006, h.sub(sand))); h.assign(h.max(sand));
        return { down: held(depth.sub(h).clamp(0, depth)), tone, over };
      }, below = high ? shape(false) : plain;
      return {
        below, ...(high ? { rough: shape(true), steps: 8 } : {}), deepest: held(depth), shadeDepth: held(depth).max(.002).toVar(),
        paint({ moved, here, deep, color, slope, roughness }) {
          const { tone, over } = here, p = uv.add(moved.div(size)).toVar(), strong = hold.mul(.6).add(.4), down = deep.div(level ? depth.mul(hold).max(1e-4) : depth), lie = (high ? smoothstep(.2, .95, down) : down.mul(1.5).sub(.36).clamp(0, 1)).toVar();
          const pale = mix(float(o.tones[0]), float(o.tones[1]), tone).toVar(), hue = mix(three(o.warm), three(o.cold), high ? smoothstep(.25, .75, tone.mul(7.13).fract()) : tone.mul(7.13).fract());
          const stone = hue.mul(pale.mul(high ? broad.x.sub(.54).mul(.35).add(1) : sparse ? much.mul(.19).add(.9) : 1.085)).toVar();
          if (high && on(o.grain)) {
            const speck = read(0, p, 3.7, .38, .925).toVar();
            stone.mulAssign(speck.x.sub(.385).mul(.8).mul(o.grain).add(1)); slope.addAssign(turn(speck.yz.sub(.5), .38, -.925).mul(.35).mul(o.grain));
          }
          if (!high) stone.mulAssign(here.speck);
          stone.mulAssign(mix(one, three(o.gap), lie)); roughness.addAssign(over.mul(-.08));
          if (sparse) { bare.assign(over.oneMinus().mul(smoothstep(0, .24, much.oneMinus()))); stone.assign(mix(stone, one, bare)); }
          color.mulAssign(level ? mix(one, stone, strong) : stone);
          // (bare earth lies lower than the stones round it, which is no hollow)
          return { open: lie, low: sparse ? deep.sub(much.oneMinus().mul(.68).mul(depth)).max(0) : deep };
        },
      };
    });
    if (sparse) {
      bare.assign(mix(patches, bare, close.near));
      const whole = smoothstep(float(o.fade[0]), float(o.fade[1]), close.pixel).oneMinus(); close.near = (cover === undefined ? whole : whole.mul(float(cover).mul(1.6).clamp(0, 1).oneMinus())).toVar();
    }
    // the picture beneath: read over so wide a piece that the stones on it are gone
    const soft = close.near.mul(close.near).toVar(), wide = float(o.soften).mul(soft.mul(soft)).toVar(), dx = vec2(close.dx.x.add(wide), close.dx.y).toVar(), dy = vec2(close.dy.x, close.dy.y.add(wide)).toVar(), lowest = float(close.low).toVar();
    if (sparse && on(o.earth)) {
      // the earth of soil.js where no stone lies; where one does it is covered, and not worked out
      const earth = soilClose({ at: close.at, dx: close.dx, dy: close.dy, pixel: close.pixel, grit: place.grit, cover: cover === undefined ? bare.oneMinus() : bare.oneMinus().max(cover), ...(on(grass) ? { grass } : {}), ...(on(pressed) ? { pressed } : {}) }, { quality: o.quality, turn: o.turn, fade: o.fade, grainSize: o.grainSize, craze: 0, ...o.soil });
      const much = float(o.earth); close.color.mulAssign(mix(one, earth.color, much)); close.slope.addAssign(earth.slope.mul(much)); close.roughness.addAssign(earth.roughness.mul(much)); lowest.addAssign(earth.low.mul(much));
    }
    const pool = poolOver({ ...close, dx, dy, low: lowest, bare }, on(wetness) ? { wetness: float(wetness).mul(o.soak), low } : {}, o);
    // shiny only where the water is level as well: on the shore round every stone the sun would sparkle
    if (on(wetness) && on(o.puddle)) pool.water.assign(pool.water.mul(pool.water).mul(pool.water));
    return pool;
  };
  return { gravelClose };
}
