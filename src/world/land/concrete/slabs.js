// GroundsJS, https://github.com/maxliebscher/GroundsJS
// SPDX-FileCopyrightText: 2026 Max Liebscher
// SPDX-License-Identifier: Apache-2.0
// Modified for partmoor (2027): rewritten in TSL from `cornerFault` and `slabLevel` of src/surfaces/cast.js,
// commit 8313d356eb0eb00d8fe7a4a8529641349895d24f. Changed: the four slabs round a crossing of joints at once, in metres at the pixel; a slab does not end like a knife; slopes say how it rises.

/**
 * Slabs that do not lie level, and some with a corner broken off: concrete (close.js) and paving ask here. Inside the recipe, once a pixel; what it gives may be asked in `below`.
 *   line    vec2, the number of the nearest crossing of joints: the slabs round it are, in this order, before both lines, past the first, past the second, past both
 *   every   vec2, metres from joint to joint
 *   o       step: metres, how much higher one slab may lie than the next; corner: in so many slabs one corner has come off, 0..1. A plain 0 is not in the shader
 *   soft    metres each side of the middle of a joint in which one level runs over into the other
 *   gives   share(p)     vec4, whose ground it is at `p` metres from the crossing: of each slab, 0..1
 *           down(p, w)   metres below the highest a slab may lie; w: a share. Only if `stepped`
 *           rise(w)      vec2, how it leans
 *           broken       vec4, 1 for the slab whose corner is the one here and has come off. Only if `corners`
 *           fault(a, w)  metres to the line it has broken along, less than 0: the broken piece. a: how far from both joints. at, more: how far from the crossing that is, and up to so much further
 */
export function slabsOf(TSL, groundHash, line, every, o, soft = .016) {
  const { vec2, vec4, float, smoothstep, fract, floor, select } = TSL, on = v => v !== 0;
  const four = f => vec4(...[[-1, -1], [0, -1], [-1, 0], [0, 0]].map(([i, j], k) => f(vec2(i, j), k))), id = k => line.add(k), hash = four(v => groundHash(id(v).add(601))).toVar(), more = k => fract(hash.mul(k));
  const stepped = on(o.step), corners = on(o.corner), tiltX = more(157.31).sub(.5).toVar(), tiltY = more(311.7).sub(.5).toVar(), A = more(91.7).toVar(), B = more(523.3).toVar();
  const mid = vec4(.5, -.5, .5, -.5), far = vec4(.5, .5, -.5, -.5), flat = hash.mul(.5).add(.25).sub(tiltX.mul(mid).add(tiltY.mul(far)).mul(.5)).mul(float(o.step).negate()).toVar();
  const upX = tiltX.mul(.5).mul(o.step).div(every.x).toVar(), upY = tiltY.mul(.5).mul(o.step).div(every.y).toVar();
  // which of its corners has come off, if any: this one, or one that is not here
  const broken = corners ? four((v, k) => { const h = groundHash(id(v).add(631)); return select(h.lessThan(o.corner).and(floor(fract(h.mul(877.1)).mul(4)).equal(k)), 1, 0); }).toVar() : null;
  return {
    stepped, corners, broken, hash,
    // (in the joint one level runs over into the other)
    share(p) { const x = smoothstep(-soft, soft, p.x), y = smoothstep(-soft, soft, p.y); return vec4(x.oneMinus().mul(y.oneMinus()), x.mul(y.oneMinus()), x.oneMinus().mul(y), x.mul(y)); },
    down: (p, w) => w.dot(flat.add(upX.mul(p.x)).add(upY.mul(p.y))).negate(), rise: w => vec2(w().dot(upX), w().dot(upY)),
    fault: (a, w, at = .14, more = .29) => a.x.mul(w.dot(A).mul(.82).add(.61)).add(a.y).sub(at).sub(w.dot(B).mul(more)),
  };
}
