// GroundsJS, https://github.com/maxliebscher/GroundsJS
// SPDX-FileCopyrightText: 2026 Max Liebscher
// SPDX-License-Identifier: Apache-2.0
// Modified for partmoor (2027): rewritten in TSL from src/surfaces/tilth.js (the heaps and how dry they are), src/surfaces/rammed-earth.js (the trodden skin, its flakes and stones)
// and `plate`, `lipHeight` and the finish of `crackedClay` of src/surfaces/country.js, commit 8313d356eb0eb00d8fe7a4a8529641349895d24f.
// Changed: three looks of one ground, mixed by share in patches; nothing is baked, cracks are worked out from the three nearest plates at the pixel; the small crumbs and
// the stones come out of one picture all grounds share; grass and feet hold the relief down; colours are to multiply with, slopes say how it rises; a cheap one for phones.
import { closeUp } from './closeup.js';
import { lumpsOf } from './lumps.js';
import { pairOf } from './seams.js';
import { standing } from './water.js';

/** SOIL: somewhere to start from, see soilNodes. Metres. A share or strength of plain 0 (clods, cracked, packed, craze, grain) is not in the shader */
export const SOIL = {
  quality: 'high',                                          // 'low' (phones): no search along the line of sight, no shade, the slopes come out of the same sums
  turn: 0, fade: [.006, .034], grainSize: .5,               // as in CONCRETE.close
  packed: 1,                                                // trodden earth: how strong its thin flakes and stones are. It lies wherever the other two do not
  clods: 0, cracked: 0,                                     // what share of the ground is loose lumps, what share has dried and cracked, 0..1. Together no more than 1
  patch: 1.7,                                               // so wide are the patches one look takes from another
  clodSize: .12, clodDepth: .034, clodColor: [.65, .59, .54], clodTop: [1.5, 1.48, 1.45],   // the largest lumps; from their tops down to the bottom; the damp earth between them, and dry on top
  plate: .25, crackWidth: .006, crackDepth: .016, curl: .007, crackColor: [.36, .31, .27],   // one dried plate; half a crack at its widest; how far the rims have curled up
  flake: .003, skinColor: [1.34, 1.32, 1.3], bareColor: [.96, .91, .87],   // how thick the trodden skin is that comes off; the skin, and what is under it
  craze: .7,                                                // hair cracks in the trodden skin, here and there
  grain: 1, stones: .35, stoneColor: [1.28, 1.25, 1.2],     // crumbs and stones; about what share of the stones shows
  calm: .8,                                                 // how much of the relief grass takes away where it is thick
  drain: 13, shade: .75,                                    // as in CONCRETE.close
  puddle: 1, puddleEdge: .1, puddleColor: [.78, .7, .6], waterRoughness: .07,
};

/**
 * Bare earth near the camera. Call the result inside Fn(), outside any If().
 * @param {object} TSL      three/tsl
 * @param {object} noises   groundNodes(TSL), or the { groundHash } the shader already has
 * @returns {object}
 *   soilClose(place, look)   ask it first, then draw the earth there is now (groundSoil, groundTexture) at the `at` it gives, and multiply with its colour
 *     place   at, dx, dy, pixel, grit, view, sun   as in concreteClose; the same picture `grit`, one for the whole game
 *             cover     0..1, what lies on it and hides it: snow, paving, a road. There nothing of it is left
 *             grass     0..1, how much grows here (groundSoilCover has it): lumps and cracks get shallow
 *             pressed   0..1, how hard feet and wheels have pressed here (`packed` of imprint): flat there
 *             wetness   0 dry .. 1 soaked, as everywhere: water stands in the lowest places first. Left out: nothing of it in the shader
 *             low       0..1, how low the place lies, if the game knows
 *     look    what differs from SOIL. Numbers, uniforms or nodes, except `quality`
 *     gives   what concreteClose gives ({ at, dx, dy, pixel, near, lit, sink, color, roughness, slope, … }), and water: 0..1, how much is under water
 */
export function soilNodes(TSL, { groundHash }) {
  const { If, Loop, vec2, vec3, vec4, float, mix, smoothstep, fract, floor, select } = TSL, pair = pairOf(TSL, groundHash), lumps = lumpsOf(TSL, groundHash), ground = closeUp(TSL), pond = standing(TSL);
  const three = v => Array.isArray(v) ? vec3(...v) : vec3(v), on = v => v !== 0 && v !== undefined, one = vec3(1);

  const plateAt = (k, p, even) => { const h = groundHash(k.add(701)).toVar(); return vec3(k.add(vec2(h, fract(h.mul(157.31))).mul(even).add(.5 - even / 2)).sub(p), fract(h.mul(311.7))).toVar(); };
  /** The three plates nearest to `p` (one per unit): which way their middles lie and how far apart they are. Of a plate: its number 0..1. Not worked out where nothing is `wanted` */
  const plates = (p, wanted) => {
    const cell = floor(p).sub(1).toVar(), a = vec3(9).toVar(), b = vec3(9).toVar(), c = vec3(9).toVar(), la = float(99).toVar(), lb = float(99).toVar(), lc = float(99).toVar();
    If(wanted.greaterThan(0), () => Loop(9, ({ i }) => {
      const w = plateAt(cell.add(vec2(float(i.mod(3)), float(i.div(3)))).toVar(), p, .8), l = w.xy.dot(w.xy).toVar();
      If(l.lessThan(la), () => { c.assign(b); lc.assign(lb); b.assign(a); lb.assign(la); a.assign(w); la.assign(l); })
        .ElseIf(l.lessThan(lb), () => { c.assign(b); lc.assign(lb); b.assign(w); lb.assign(l); })
        .ElseIf(l.lessThan(lc), () => { c.assign(w); lc.assign(l); });
    }));
    const ab = a.xy.sub(b.xy).length().mul(2).toVar(), ac = a.xy.sub(c.xy).length().mul(2).toVar(), bc = b.xy.sub(c.xy).length().mul(2).toVar();
    /** at `q` from there: how far it is to the nearest crack, and which plate that is */
    return q => {
      const A = a.xy.sub(q).toVar(), B = b.xy.sub(q).toVar(), C = c.xy.sub(q).toVar(), l = vec3(A.dot(A), B.dot(B), C.dot(C)).toVar();
      const first = l.x.lessThanEqual(l.y).and(l.x.lessThanEqual(l.z)), second = l.y.lessThanEqual(l.z);
      const x = l.x.sub(l.y).abs().div(ab), y = l.x.sub(l.z).abs().div(ac), z = l.y.sub(l.z).abs().div(bc);
      return { edge: select(first, x.min(y), select(second, x.min(z), y.min(z))), number: select(first, a.z, select(second, b.z, c.z)) };
    };
  };
  /** The same at `p` only, for phones: four plates are asked, which have to lie more evenly then, and the nearest two kept. Inside an If() */
  const plateHere = p => {
    const cell = floor(p.sub(.5)).toVar(), a = plateAt(cell, p, .5), b = vec3(9).toVar(), la = a.xy.dot(a.xy).toVar(), lb = float(99).toVar();
    for (const k of [[1, 0], [0, 1], [1, 1]]) { const w = plateAt(cell.add(vec2(...k)).toVar(), p, .5), l = w.xy.dot(w.xy).toVar(); If(l.lessThan(la), () => { b.assign(a); lb.assign(la); a.assign(w); la.assign(l); }).ElseIf(l.lessThan(lb), () => { b.assign(w); lb.assign(l); }); }
    return { edge: lb.sub(la).div(a.xy.sub(b.xy).length().mul(2)), number: a.z };
  };

  // form (for field.js): (spot) => what the earth lies on, if not on the flat. Of it: at(q) gives { down: metres; soft: 0..1, how much of the loose earth stays loose there; … }, and rise
  //   (along `turn`) for phones; deepest: the most that `down` can be; paint(here, hold): colours to multiply with. Left out: not a word of it in the shader
  const soilClose = (place, look = {}, form) => {
    const o = { ...SOIL, ...look }, { grass, pressed, wetness, low } = place, cheap = form !== undefined && o.quality === 'low', all = cheap && o.clods === 1, lumpy = on(o.clods), cracks = on(o.cracked) && !cheap, trodden = on(o.packed) && !cheap, crazed = on(o.craze) && o.quality !== 'low', grains = on(o.grain);
    const close = ground(place, o, ({ at, run: along, pixel, back, turn, size, read: sharp, quickRead, high }) => {
      const quick = quickRead(), read = high ? sharp : quick, run = place.run ?? along;
      // who has the ground here: patches with soft rims, as much of them as was asked for
      let hold = float(1); if (on(grass)) hold = hold.mul(float(grass).clamp(0, 1).mul(o.calm).oneMinus()); if (on(pressed)) hold = hold.mul(float(pressed).clamp(0, 1).mul(.9).oneMinus());
      hold = hold.toVar();
      const uv = at.div(size).toVar();
      // (a form on a phone: a look at the picture costs more than sums do, so a few waves across one another stand in for the soft noises; not even sines, those cost a tenth of them)
      const wavy = v => { const t = fract(v).sub(.5).abs().mul(2).toVar(); return t.mul(t).mul(t.mul(-2).add(3)).sub(.5); };
      const ripple = () => { const a = wavy(run.yxyx.mul(vec4(.31, .43, .37, .53)).add(run.xyxy.mul(vec4(.17, -.21, -.29, .11)))).toVar(), b = wavy(run.xyyx.mul(vec4(.97, 1.13, 1.37, 1.21)).add(run.yxxy.mul(vec4(.61, -.47, .71, -.83))).add(a.yzwx.mul(.9))); return a.mul(.38).add(b.mul(.3)).add(.525); };
      const broad = (high ? read(1, uv, .31, .8, .6) : cheap ? ripple() : read(1, uv, .55, .8, .6)).toVar();
      const patch = (cheap ? broad.xy.sub(.525).mul(1.8) : high ? pair(run.div(o.patch).add(211)).add(pair(run.div(float(o.patch).mul(.31)).add(223)).mul(.35)) : pair(run.div(o.patch).add(211)).mul(1.15)).toVar();
      // bent so that a quarter asked for is a quarter of the ground, and 0 and 1 are none and all of it
      const share = (much, n) => { const t = float(much).sub(.5).toVar(), t2 = t.mul(t); return smoothstep(-.12, .12, n.add(t.mul(t2.mul(t2).mul(19).add(.55)))); };
      const loose = all ? float(1) : lumpy ? share(o.clods, patch.x).toVar() : float(0), dry = cracks ? share(o.cracked, patch.y).mul(loose.oneMinus()).toVar() : float(0), firm = loose.add(dry).oneMinus().clamp(0, 1).toVar();
      const lie = form?.({ run, pixel, high, pair, broad }), crumbly = there => there ? loose.mul(there.soft).toVar() : loose, trod = (there, soft) => there ? soft.add(dry).oneMinus().clamp(0, 1).toVar() : firm;

      const blur = pixel.mul(.5).toVar(), none = float(0);
      const clod = float(o.clodSize), clodDepth = float(o.clodDepth), crackDepth = float(o.crackDepth), curl = float(o.curl), bend = !high ? broad.yz.sub(.5).mul(.7) : lumpy || cracks || crazed ? pair(run.div(.38).add(17)).toVar() : null;
      // plates do not end in straight lines: bent in the large here, frayed in the small below. A second, finer net of cracks in the driest of them; hair cracks in trodden earth
      let cut = null, split = null; const wide = float(0).toVar(), dust = float(0).toVar(), fine = float(0).toVar();
      if (cracks) {
        if (high) cut = plates(run.add(bend.mul(.13)).div(o.plate), dry);
        wide.assign(smoothstep(-.34, .36, high ? pair(run.div(.3).add(37)).x : broad.x.sub(.5)).mul(.88).add(.12).mul(o.crackWidth)); dust.assign(smoothstep(.45, .7, broad.y).mul(.7));
      }
      if (high && (cracks || crazed)) {
        // one net for both: they are never in the same place
        if (cracks) fine.assign(smoothstep(.02, .3, patch.x.add(broad.z.sub(.5))).mul(dry).mul(.0024)); if (crazed) fine.addAssign(smoothstep(.43, .6, broad.w.mul(.7).add(broad.z.mul(.35))).mul(firm).mul(o.craze).mul(.0017));
        const s = float(o.plate).mul(.42).toVar(), net = plates(run.add(bend.yx.mul(.09)).div(s).add(91), fine); split = q => net(q.div(s)).edge.mul(s);
      }
      const gap = (e, w) => smoothstep(w.mul(.3).sub(blur), w.add(blur).add(.0008), e).oneMinus();
      const peeled = n => smoothstep(.44, .56, n).mul(o.packed);
      // the cheap one: asked once, how steep it is comes with it
      const plain = () => {
        const down = float(0).toVar(), rise = vec2(0).toVar(), open = float(0).toVar(), tone = float(.5).toVar(), heap = float(1).toVar(), skin = trodden ? peeled(broad.x.mul(.5).add(broad.w.mul(.5))).toVar() : none;
        const there = lie?.at(vec2(0)), much = crumbly(there), loose = cheap ? much.mul(smoothstep(.3, .5, much)).toVar() : much, firm = trod(there, loose); let crumbs = null;
        if (cheap) {
          // one look for all of it: where the earth is loose the stones of the picture, laid as large as clods (heaps worked out at the pixel cost a phone more than all the rest); where it is firm, grains
          const soft = much.greaterThan(.3), s = read(0, uv.add(wavy(run.yx.mul(vec2(9.1, 7.7)).add(run.mul(vec2(3.3, 4.1)))).mul(.022)), lumpy ? select(soft, float(.032).div(o.clodSize), 1.3) : 1.3, .6, .8).toVar(), grain = smoothstep(.3, .1, much).mul(o.grain).toVar();
          if (lumpy) { heap.assign(smoothstep(.02, .8, s.w).mul(.75).add(.1)); down.addAssign(heap.oneMinus().mul(clodDepth).mul(loose)); }
          crumbs = { bump: turn(s.yz.sub(.5), .6, -.8).mul(grain.mul(1.3).add(loose.mul(2.1).mul(hold))), tone: s.x.sub(.33).mul(.9).mul(grain).add(1) };
        } else if (lumpy) If(loose.greaterThan(0), () => {
          // crumbs make their outlines ragged; how steep those are is left to the picture the game lays there
          const big = lumps(run.add(bend.mul(.13)).div(clod)).toVar(), crumbs = broad.x.sub(.542).mul(.022).add(broad.w.sub(.514).mul(.012));
          rise.assign(big.yz.mul(.85 * 1.2).mul(loose)); rise.mulAssign(float(1.1).div(rise.length().max(1e-4)).min(1));
          heap.assign(big.x.mul(.85).mul(clod).add(crumbs.add(.006)).div(clodDepth).sub(.05).clamp(0, 1)); down.addAssign(heap.oneMinus().mul(clodDepth).mul(loose));
        });
        if (cracks) If(dry.greaterThan(0), () => {
          const plate = plateHere(run.add(bend.mul(.13)).div(o.plate)); tone.assign(plate.number); open.assign(gap(plate.edge.mul(o.plate).toVar(), wide).mul(dry));
          down.addAssign(open.mul(crackDepth).mul(dust.oneMinus()));
        });
        return { down: there ? down.mul(hold).add(there.down) : down.mul(hold), rise: there ? rise.mul(hold).add(there.rise) : rise.mul(hold), n: broad, heap, open, rim: none, tone, skin, loose, firm, there, crumbs };
      };
      const shape = coarse => q => {
        const there = uv.add(back(q).div(size)).toVar(), p = run.add(q).toVar(), n = (coarse ? quick : read)(1, there, 1).toVar(), down = float(0).toVar(), heap = float(1).toVar(), open = float(0).toVar(), rim = float(0).toVar(), tone = float(.5).toVar(), skin = float(0).toVar();
        const lies = lie?.at(q, coarse), loose = crumbly(lies), firm = trod(lies, loose);
        const small = coarse ? { x: float(.4), w: float(.3) } : lumpy || cracks ? read(0, there, .9, .6, .8).toVar() : null;
        if (lumpy) {
          const bent = p.add(bend.mul(.1)).add(n.xy.sub(.5).mul(.06)).add(n.zw.sub(.5).mul(.012)).div(clod).toVar();
          heap.assign(lumps(bent).x.mul(.8).add(coarse ? .15 * .7 / 2.55 : lumps(bent.yx.mul(2.55).add(41)).x.mul(.7 / 2.55)).mul(clod).add(small.w.mul(.0065)).div(clodDepth).clamp(0, 1)); down.addAssign(heap.oneMinus().mul(clodDepth).mul(loose));
        }
        const frayed = q.add(n.xz.sub(.5).mul(.035)).toVar();
        if (cracks) {
          const plate = cut(frayed.div(o.plate)), edge = plate.edge.mul(o.plate).add(small.x.sub(.4).mul(.004)).max(0).toVar(); tone.assign(plate.number); open.assign(gap(edge, wide).mul(dry));
          rim.assign(smoothstep(.05, .006, edge).mul(tone.mul(tone).mul(.85).add(.15)));
          down.addAssign(rim.mul(open.oneMinus()).oneMinus().mul(curl).mul(dry).add(open.mul(crackDepth).mul(dust.oneMinus())));
        }
        if (split && !coarse) { const hair = gap(split(frayed), fine).mul(smoothstep(.0002, .0012, fine)).toVar(); open.assign(open.max(hair)); down.addAssign(hair.mul(.0035)); }
        if (trodden) {
          // the skin feet have pressed firm comes off in thin flakes
          skin.assign(peeled(broad.x.mul(.55).add(n.x.mul(.33)).add(n.w.mul(.17)))); down.addAssign(skin.mul(o.flake).mul(firm));
        }
        return { down: lies ? down.mul(hold).add(lies.down) : down.mul(hold), n, heap, open, rim, tone, skin, loose, firm, there: lies };
      }, below = high ? shape(false) : plain;
      let deepest = float(0); if (lumpy) deepest = deepest.max(clodDepth.mul(loose)); if (cracks) deepest = deepest.max(crackDepth.add(curl).mul(dry)); if (trodden) deepest = deepest.add(float(o.flake).mul(o.packed)); if (split) deepest = deepest.add(.0035);
      return {
        // trodden earth without cracks is all but flat: one step is enough
        below, ...(high ? { rough: shape(true), steps: 6 } : {}), ...(lie ? {} : { close: loose.add(dry).add(fine).greaterThan(0), flat(q, down) { if (trodden) q.assign(down.mul(below(vec2(0)).down)); } }), deepest: lie ? deepest.mul(hold).add(lie.deepest) : deepest.mul(hold), shadeDepth: deepest.mul(hold).max(.002).toVar(),
        paint({ moved, here, deep, color, slope, roughness }) {
          const { n, heap, open, rim, tone, skin, loose, firm } = here, p = uv.add(moved.div(size)).toVar(), strong = hold.mul(.6).add(.4);
          if (lumpy) {
            // dry and pale on top, damp and dark below
            const up = smoothstep(.1, .8, heap.add(broad.y.sub(.5).mul(.5))); color.mulAssign(mix(one, mix(three(o.clodColor), three(o.clodTop), up), loose.mul(strong)));
          }
          if (cracks) {
            const clay = tone.mul(.3).add(high ? rim.mul(.16).add(.86) : .88); color.mulAssign(mix(one, vec3(clay), dry.mul(strong)));
          }
          if (trodden) color.mulAssign(mix(one, mix(three(o.skinColor), three(o.bareColor), skin).mul(high ? 1 : .94), firm.mul(strong)));
          if (lie) color.mulAssign(lie.paint(here, strong));
          if (cracks || split) color.mulAssign(mix(one, three(o.crackColor), open.mul(dust.mul(.6).oneMinus()).mul(strong)));
          const grit = () => {
            const bare = firm.mul(skin.mul(.6).add(.3)).add(loose.mul(.35)).add(dry.mul(.12)).mul(o.stones).mul(2).toVar(), stone = read(0, p, 1).toVar(), shown = smoothstep(.1, .3, stone.w).mul(smoothstep(.62, .5, stone.x.mul(.3).add(n.z).sub(bare.mul(.5)))).mul(bare.min(1)).toVar();
            color.mulAssign(mix(one, three(o.stoneColor).mul(mix(.55, 1.3, smoothstep(.19, .79, stone.x))), shown.mul(o.grain).min(1)));
            const bump = stone.yz.sub(.5).mul(1.2).mul(shown).toVar();
            if (high) { const sand = read(0, p, 3.3, .38, .925).toVar(); bump.addAssign(turn(sand.yz.sub(.5), .38, -.925).mul(.6)); color.mulAssign(sand.x.sub(.385).mul(.9).mul(o.grain).add(1)); }
            slope.addAssign(bump.mul(o.grain)); roughness.addAssign(shown.mul(-.12).mul(o.grain));
          };
          if (here.crumbs) { slope.addAssign(here.crumbs.bump); color.mulAssign(here.crumbs.tone); }
          // for phones only on trodden earth: on lumps and plates the picture the game lays there is grain enough. (With a form: see `crumbs`)
          if (grains) { if (high) grit(); else if (!lie && trodden) If(firm.greaterThan(.2), grit); }
          // (a crack is narrow and has nowhere to drain to: it fills sooner than as deep a hollow between lumps)
          return { open, low: deep.add(open.mul(.014).mul(hold)) };
        },
      };
    });
    // water in the lowest places: only close by, further off they are smaller than a pixel
    const under = float(0).toVar();
    if (on(wetness) && on(o.puddle)) {
      const lowest = (low === undefined ? float(close.low) : float(low).clamp(0, 1).mul(close.near).add(close.low).min(1)).toVar();
      const { water, hem } = pond({ full: float(wetness).clamp(0, 1).toVar(), lowest, edge: float(o.puddleEdge), much: o.puddle });
      under.assign(water);
      close.color.mulAssign(mix(one, three(o.puddleColor), under.mul(.55).add(hem.mul(.45)))); close.slope.mulAssign(under.oneMinus());
    }
    return { ...close, water: under };
  };
  return { soilClose };
}
