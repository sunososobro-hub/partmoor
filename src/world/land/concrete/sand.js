// GroundsJS, https://github.com/maxliebscher/GroundsJS
// SPDX-FileCopyrightText: 2026 Max Liebscher
// SPDX-License-Identifier: Apache-2.0
// Modified for partmoor (2027): rewritten in TSL from `wave` and the finish of src/surfaces/sand.js, commit 8313d356eb0eb00d8fe7a4a8529641349895d24f.
// Changed: how the ripples run is worked out once at the pixel and taken on in a straight line from there, so that a step of the search costs two sines; they lie in patches,
// die down where waves and feet have been; colours are to multiply with, slopes say how it rises; the grains come out of the picture all grounds share; a cheap one for phones.
import { closeUp } from './closeup.js';
import { pairOf } from './seams.js';
import { shareOf } from './share.js';
import { poolsOf } from './water.js';

/** SAND: somewhere to start from, see sandNodes. Metres. A share or strength of plain 0 (ripples, grain) is not in the shader */
export const SAND = {
  quality: 'high',                                          // 'low' (phones): no search along the line of sight, no shade
  turn: 0, fade: [.006, .032], grainSize: .5,               // as in CONCRETE.close. The ripples lie along `turn`, their steep side towards +z then: that is where the wind blows to
  ripples: .9, patch: 3.4,                                  // what share of the sand the wind has rippled, and how wide such a patch is
  rippleSize: .096, rippleDepth: .0105,                     // from crest to crest, from a crest down to the trough
  crestColor: [1.1, 1.09, 1.07], troughColor: [.86, .84, .81], heavyColor: [.78, .7, .64],   // dry on top; down in the trough; the heavy dark grains that stay behind the crests
  mottle: .5,                                               // how much paler here than there, over metres
  grain: 1,                                                 // single grains
  calm: .8,                                                 // how much of the relief grass takes away where it is thick
  dampColor: [.62, .57, .52],                               // what `damp` multiplies with
  drain: 22, shade: .6,                                     // as in CONCRETE.close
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
  const { vec2, vec3, float, mix, smoothstep } = TSL, pair = pairOf(TSL, groundHash), ground = closeUp(TSL), share = shareOf(TSL), poolOver = poolsOf(TSL);
  const three = v => Array.isArray(v) ? vec3(...v) : vec3(v), on = v => v !== 0 && v !== undefined, one = vec3(1);

  const sandClose = (place, look = {}) => {
    const o = { ...SAND, ...look }, { grass, pressed, washed, damp } = place, blown = on(o.ripples);
    const close = ground(place, o, ({ at, run, pixel, back, turn, size, read: sharp, quickRead, high }) => {
      const read = high ? sharp : quickRead(), uv = at.div(size).toVar(), broad = read(1, uv, high ? .23 : .5, .8, .6).toVar(), patch = pair(run.div(o.patch).add(311)).toVar();
      let hold = float(1); for (const [v, k] of [[grass, o.calm], [pressed, .9], [washed, .96]]) if (on(v)) hold = hold.mul(float(v).clamp(0, 1).mul(k).oneMinus());
      // two trains of waves that cancel each other here and there, so that a crest ends and forks; the second one of the first makes the side away from the wind steeper
      const wide = float(o.rippleSize).div(.0958).toVar(), p = run.div(wide).toVar(), { x, y } = p, amount = (blown ? hold.mul(share(o.ripples, patch.x.add(broad.y.sub(.47).mul(.25)))).mul(smoothstep(.25, .6, broad.w).mul(.45).add(.55)) : float(0)).toVar(), high2 = float(o.rippleDepth).mul(.46).toVar();
      const bends = vec3(x.mul(1.7).add(y.mul(.78)), x.mul(4.61).add(y.mul(1.9)), y.mul(1.66).add(x.mul(.78))).toVar(), sb = bends.sin().toVar(), cb = bends.cos().toVar(), fine = x.mul(11.62).add(y.mul(.68)).toVar(), mixed = x.mul(2.7).add(y.mul(.66)).sin().mul(.265).add(.32).toVar();
      const q0 = y.add(sb.dot(vec3(.044, .016, .043))).add(patch.y.mul(.35)).toVar(), dq = vec2(cb.dot(vec3(.0748, .07376, .03354)), cb.dot(vec3(.03432, .0304, .07138)).add(1)).toVar();
      const a0 = q0.mul(65.6).add(fine.sin().mul(.42)).toVar(), da = dq.mul(65.6).add(vec2(11.62, .68).mul(fine.cos().mul(.42))).div(wide).toVar(), b0 = q0.mul(47.7).add(x.mul(6.01)).toVar(), db = dq.mul(47.7).add(vec2(6.01, 0)).div(wide).toVar();
      const wave = q => {
        const a = a0.add(da.dot(q)).toVar(), b = b0.add(db.dot(q)).toVar(), s = a.sin().toVar(), c = a.cos().toVar();
        return { h: s.sub(s.mul(c).mul(.46)).mul(mixed.oneMinus()).add(b.sin().mul(mixed)).toVar(), s, c, b };
      };
      const rises = ({ s, c, b }) => da.mul(c.sub(c.mul(c).sub(s.mul(s)).mul(.46)).mul(mixed.oneMinus())).add(db.mul(b.cos().mul(mixed)));
      const below = q => {
        if (!blown) return { down: float(0), rise: vec2(0), h: float(0) };
        const w = wave(q), down = w.h.oneMinus().add(.09).mul(high2).mul(amount), rise = rises(w).mul(high2).mul(amount).toVar();
        return high ? { down, h: w.h, steep: rise } : { down, h: w.h, steep: rise, rise };
      };
      const deepest = high2.mul(2.18).mul(amount).toVar();
      return {
        below, steps: 5, close: amount.greaterThan(.02), deepest, shadeDepth: deepest.max(.001),
        paint({ moved, here, deep, color, slope, roughness }) {
          const spot = uv.add(moved.div(size)).toVar(), crest = here.h.mul(.46).add(.5).clamp(0, 1);
          color.mulAssign(patch.y.mul(.16).add(broad.x.sub(.54).mul(.3)).mul(o.mottle).add(1));
          if (blown) {
            color.mulAssign(mix(one, mix(three(o.troughColor), three(o.crestColor), crest), amount));
            // the heavier, darker grains stay in narrow bands on the side away from the wind
            const lee = smoothstep(.02, .26, here.steep.y.negate()).mul(smoothstep(.36, .68, broad.z.add(broad.w.sub(.51).mul(.4)))).toVar();
            color.mulAssign(mix(one, three(o.heavyColor), lee));
          }
          if (on(o.grain)) {
            // sand, and a few bits of shell among it
            const s = read(0, spot, 5.3, .38, .925).toVar(), g = float(o.grain);
            slope.addAssign(turn(s.yz.sub(.5), .38, -.925).mul(.9).mul(g)); color.mulAssign(s.x.sub(.385).mul(.95).mul(g).add(1));
            if (high) { const t = read(0, spot, 2.1).toVar(), pale = smoothstep(.68, .8, t.x); color.mulAssign(pale.mul(.4).mul(g).add(1)); slope.addAssign(t.yz.sub(.5).mul(pale.mul(.5).add(.12)).mul(g)); roughness.subAssign(pale.mul(.15).mul(g)); }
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
