// GroundsJS, https://github.com/maxliebscher/GroundsJS
// SPDX-FileCopyrightText: 2026 Max Liebscher
// SPDX-License-Identifier: Apache-2.0
// Modified for partmoor (2027): rewritten in TSL from `wave` and the finish of src/surfaces/sand.js,
// commit 8313d356eb0eb00d8fe7a4a8529641349895d24f.
// Changed: how the ripples run is worked out once at the pixel and taken on in a straight line from there, so that a step of the search costs two sines; they lie in patches,
// die down where waves and feet have been; colours are to multiply with, slopes say how it rises; the grains come out of the picture all grounds share; a cheap one for phones.
import { closeUp } from './closeup.js';
import { pairOf } from './seams.js';
import { shareOf } from './share.js';
import { poolsOf } from './water.js';

/** SAND: somewhere to start from, see sandNodes. Metres. A share or strength of plain 0 (ripples, grain, mottle) is not in the shader */
export const SAND = {
  quality: 'high',                                          // 'low' (phones): no search along the line of sight, no shade
  turn: 0, fade: [.006, .032], grainSize: .5,               // as in CONCRETE.close. The ripples lie along `turn`, their steep side towards +z then: that is where the wind blows to
  ripples: .9, patch: 3.4,                                  // what share of the sand the wind has rippled, and how wide such a patch is
  rippleSize: .096, rippleDepth: .0105,                     // from crest to crest, from a crest down to the trough
  crestColor: [1.18, 1.17, 1.15], troughColor: [.92, .9, .87], heavyColor: [.78, .7, .64],   // dry on top; down in the trough; the heavy dark grains that stay behind the crests
  mottle: .5,                                               // how much paler here than there, over metres
  grain: 1,                                                 // single grains
  calm: .8,                                                 // how much of the relief grass takes away where it is thick
  dampColor: [.62, .57, .52],                               // what `damp` multiplies with
  drain: 36, shade: .6,                                     // as in CONCRETE.close
  puddle: 1, puddleEdge: .1, puddleColor: [.76, .72, .66], waterRoughness: .07,
};

/**
 * Dry sand near the camera, as the wind leaves it. Call the result inside Fn(), outside any If().
 * @param {object} TSL      three/tsl
 * @param {object} noises   groundNodes(TSL), or the { groundHash } the shader already has
 * @returns {object}
 *   sandClose(place, look)   ask it first, then draw the sand there is now at the `at` it gives, and multiply with its colour
 *     place   at, dx, dy, pixel, grit, view, sun, cover, grass, pressed, wetness, low   as in soilClose; the same picture `grit`, one for the whole game
 *             washed    0..1, how smooth waves have washed it: flat there. It changes the relief only
 *             damp      0..1, wet sand by the water: dark and firm. Leave it out where something else draws that already (`ground` of surf)
 *     look    what differs from SAND. Numbers, uniforms or nodes, except `quality`
 *     gives   what soilClose gives
 */
export function sandNodes(TSL, { groundHash }) {
  const { If, vec2, vec3, vec4, float, mix, smoothstep } = TSL, pair = pairOf(TSL, groundHash), ground = closeUp(TSL), share = shareOf(TSL), poolOver = poolsOf(TSL);
  const three = v => Array.isArray(v) ? vec3(...v) : vec3(v), on = v => v !== 0 && v !== undefined, one = vec3(1);

  const sandClose = (place, look = {}) => {
    const o = { ...SAND, ...look }, { grass, pressed, washed, damp } = place, blown = on(o.ripples);
    const close = ground(place, o, ({ at, run, pixel, back, turn, size, read: sharp, quickRead, high }) => {
      const read = high ? sharp : quickRead(), uv = at.div(size).toVar();
      // where it is rippled and how strongly, and where paler: two soft noises and a look at the picture; for phones slow waves that cross, and no look
      let broad, patch; if (high) { broad = read(1, uv, .23, .8, .6).toVar(); patch = pair(run.div(o.patch).add(311)).toVar(); }
      else { const t = run.mul(5.2).div(o.patch).toVar(), w = vec3(t.x.add(t.y.mul(.44)), t.y.sub(t.x.mul(.37)), t.x.mul(1.9).sub(t.y.mul(1.3))).sin().toVar(); broad = vec4(w.x.mul(.2).add(.54), .47, w.z.mul(.25).add(.54), w.y.mul(.25).add(.51)).toVar(); patch = vec2(w.x.mul(w.y).mul(.6), w.z.mul(.3)).toVar(); }
      let hold = float(1); for (const [v, k, soon] of [[grass, o.calm, 1], [pressed, .9, 2.5], [washed, .96, 1]]) if (on(v)) hold = hold.mul(float(v).mul(soon).clamp(0, 1).mul(k).oneMinus());   // (loose sand hardly packs, yet a foot wipes the ripples away)
      const amount = (blown ? hold.mul(share(o.ripples, high ? patch.x.add(broad.y.sub(.47).mul(.25)) : patch.x)).mul(high ? smoothstep(.25, .6, broad.w).mul(.45).add(.55) : .95) : float(0)).toVar(), high2 = float(o.rippleDepth).mul(.46).toVar();
      // two trains of waves that cancel each other here and there, so that a crest ends and forks; the second one of the first makes the side away from the wind steeper
      let phase, run2, mixed;
      if (blown) {
        const wide = float(o.rippleSize).div(.0958).toVar(), p = run.div(wide).toVar(), { x, y } = p, bends = (high ? vec3(x.mul(1.7).add(y.mul(.78)), x.mul(4.61).add(y.mul(1.9)), y.mul(1.66).add(x.mul(.78))) : vec2(x.mul(1.7).add(y.mul(.78)), x.mul(4.61).add(y.mul(1.9)))).toVar(), sb = bends.sin().toVar(), cb = high ? bends.cos().toVar() : null;
        const q0 = y.add(sb.dot(high ? vec3(.044, .016, .043) : vec2(.044, .016))).add(patch.y.mul(high ? .35 : .2)).toVar(), dq = high ? vec2(cb.dot(vec3(.0748, .07376, .03354)), cb.dot(vec3(.03432, .0304, .07138)).add(1)).toVar() : vec2(0, 1), dx = dq.x.mul(vec2(65.6, 47.7)).add(vec2(0, 6.01)), dy = dq.y.mul(vec2(65.6, 47.7));
        mixed = (high ? x.mul(2.7).add(y.mul(.66)).sin().mul(.265).add(.32) : broad.z.sub(.2)).toVar(); phase = vec2(q0.mul(65.6), q0.mul(47.7).add(x.mul(6.01)));
        // both at once: how far along they are, and by how much that grows along x and y
        if (high) { const fine = x.mul(11.62).add(y.mul(.68)).toVar(), f = fine.cos().mul(.42); phase = phase.add(vec2(fine.sin().mul(.42), 0)).toVar(); run2 = [dx.add(vec2(f.mul(11.62), 0)).div(wide).toVar(), dy.add(vec2(f.mul(.68), 0)).div(wide).toVar()]; }
        else { phase = phase.toVar(); run2 = [dx.div(wide).toVar(), dy.div(wide).toVar()]; }
      }
      const below = q => {
        if (!blown) return { down: float(0), rise: vec2(0), h: float(0) };
        const w = (high ? phase.add(run2[0].mul(q.x)).add(run2[1].mul(q.y)) : phase).toVar(), s = w.sin().toVar(), c = w.cos().toVar(), parts = vec2(mixed.oneMinus(), mixed);
        const h = s.sub(vec2(s.x.mul(c.x).mul(.46), 0)).dot(parts).toVar(), grow = c.sub(vec2(c.x.mul(c.x).mul(2).sub(1).mul(.46), 0)).mul(parts).toVar(), steep = vec2(grow.dot(run2[0]), grow.dot(run2[1])).mul(high2).mul(amount).toVar();
        return { down: h.oneMinus().add(.09).mul(high2).mul(amount), h, steep, ...(high ? {} : { rise: steep }) };
      };
      const deepest = high2.mul(2.18).mul(amount).toVar();
      return {
        below, steps: 5, close: amount.greaterThan(.02), deepest, shadeDepth: deepest.max(.001),
        paint({ moved, here, deep, color, slope, roughness }) {
          const spot = uv.add(moved.div(size)).toVar(), crest = here.h.mul(.46).add(.5).clamp(0, 1);
          if (on(o.mottle)) color.mulAssign(patch.y.mul(.16).add(broad.x.sub(.54).mul(.3)).mul(o.mottle).add(1));
          if (blown) {
            color.mulAssign(mix(one, mix(three(o.troughColor), three(o.crestColor), crest), amount));
            // the heavier, darker grains stay in narrow bands on the side away from the wind
            const lee = smoothstep(.02, .26, here.steep.y.negate()).mul(high ? smoothstep(.36, .68, broad.z.add(broad.w.sub(.51).mul(.4))) : broad.w).toVar();
            color.mulAssign(mix(one, three(o.heavyColor), lee));
          }
          if (on(o.grain)) {
            // sand, and a few bits of shell among it; phones are spared it where a pixel covers several grains
            const seen = high ? float(1) : smoothstep(.0028, .0014, pixel).toVar(), grains = () => {
              const s = read(0, spot, 5.3, .38, .925).toVar(), g = seen.mul(o.grain);
              slope.addAssign(turn(s.yz.sub(.5), .38, -.925).mul(.9).mul(g)); color.mulAssign(s.x.sub(.385).mul(.95).mul(g).add(1));
              if (high) { const t = read(0, spot, 2.1).toVar(), pale = smoothstep(.68, .8, t.x); color.mulAssign(pale.mul(.4).mul(g).add(1)); slope.addAssign(t.yz.sub(.5).mul(pale.mul(.5).add(.12)).mul(g)); roughness.subAssign(pale.mul(.15).mul(g)); }
            };
            if (high) grains(); else If(seen.greaterThan(0), grains);
          }
          return { open: float(0), low: deep };
        },
      };
    });
    if (on(damp)) { const wet = float(damp).clamp(0, 1).toVar(); close.color.mulAssign(mix(one, three(o.dampColor), wet)); close.roughness.subAssign(wet.mul(.45)); }
    return poolOver(close, place, o);
  };
  return { sandClose };
}
