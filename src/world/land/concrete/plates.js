// GroundsJS, https://github.com/maxliebscher/GroundsJS
// SPDX-FileCopyrightText: 2026 Max Liebscher
// SPDX-License-Identifier: Apache-2.0
// Modified for partmoor (2027): rewritten in TSL from `plate` of `crackedClay` of src/surfaces/country.js,
// commit 8313d356eb0eb00d8fe7a4a8529641349895d24f.
// Changed: nothing is baked, the cracks are worked out from the three nearest plates at the pixel, which hold for the few centimetres a line of sight runs on; for phones from two.

/**
 * Ground broken into plates: dried mud, alligator cracks in asphalt, crazy paving. For a recipe of closeup.js. Lengths are in plates: divide metres by how wide one is, multiply `edge` with it.
 *   plates(p, wanted)   ask once a pixel. `p`: where it is; `wanted`: a node, where it is 0 nothing is worked out. Gives q => ({ edge, number }), to be asked `q` from there as often as the
 *                       search likes: how far the nearest crack is, and which plate this is, 0..1. Right as long as `q` stays well within one plate
 *   plateHere(p)        the same at `p` only, for phones: { edge, number }. Inside an If()
 *   gapOf(blur)         (edge, half) => 0..1, how open the crack is there, both in metres; half: half a crack; blur: half a pixel
 */
export function platesOf(TSL, groundHash) {
  const { If, Loop, vec2, vec3, float, fract, floor, select, smoothstep } = TSL;
  const plateAt = (k, p, even) => { const h = groundHash(k.add(701)).toVar(); return vec3(k.add(vec2(h, fract(h.mul(157.31))).mul(even).add(.5 - even / 2)).sub(p), fract(h.mul(311.7))).toVar(); };
  // the three plates nearest to `p`: which way their middles lie and how far apart they are
  const plates = (p, wanted) => {
    const cell = floor(p).sub(1).toVar(), a = vec3(9).toVar(), b = vec3(9).toVar(), c = vec3(9).toVar(), la = float(99).toVar(), lb = float(99).toVar(), lc = float(99).toVar();
    If(wanted.greaterThan(0), () => Loop(9, ({ i }) => {
      const w = plateAt(cell.add(vec2(float(i.mod(3)), float(i.div(3)))).toVar(), p, .8), l = w.xy.dot(w.xy).toVar();
      If(l.lessThan(la), () => { c.assign(b); lc.assign(lb); b.assign(a); lb.assign(la); a.assign(w); la.assign(l); })
        .ElseIf(l.lessThan(lb), () => { c.assign(b); lc.assign(lb); b.assign(w); lb.assign(l); })
        .ElseIf(l.lessThan(lc), () => { c.assign(w); lc.assign(l); });
    }));
    const ab = a.xy.sub(b.xy).length().mul(2).toVar(), ac = a.xy.sub(c.xy).length().mul(2).toVar(), bc = b.xy.sub(c.xy).length().mul(2).toVar();
    return q => {
      const A = a.xy.sub(q).toVar(), B = b.xy.sub(q).toVar(), C = c.xy.sub(q).toVar(), l = vec3(A.dot(A), B.dot(B), C.dot(C)).toVar();
      const first = l.x.lessThanEqual(l.y).and(l.x.lessThanEqual(l.z)), second = l.y.lessThanEqual(l.z);
      const x = l.x.sub(l.y).abs().div(ab), y = l.x.sub(l.z).abs().div(ac), z = l.y.sub(l.z).abs().div(bc);
      return { edge: select(first, x.min(y), select(second, x.min(z), y.min(z))), number: select(first, a.z, select(second, b.z, c.z)) };
    };
  };
  // four plates are asked, which have to lie more evenly then, and the nearest two kept
  const plateHere = p => {
    const cell = floor(p.sub(.5)).toVar(), a = plateAt(cell, p, .5), b = vec3(9).toVar(), la = a.xy.dot(a.xy).toVar(), lb = float(99).toVar();
    for (const k of [[1, 0], [0, 1], [1, 1]]) { const w = plateAt(cell.add(vec2(...k)).toVar(), p, .5), l = w.xy.dot(w.xy).toVar(); If(l.lessThan(la), () => { b.assign(a); lb.assign(la); a.assign(w); la.assign(l); }).ElseIf(l.lessThan(lb), () => { b.assign(w); lb.assign(l); }); }
    return { edge: lb.sub(la).div(a.xy.sub(b.xy).length().mul(2)), number: a.z };
  };
  const gapOf = blur => (e, w) => smoothstep(w.mul(.3).sub(blur), w.add(blur).add(.0008), e).oneMinus();
  return { plates, plateHere, gapOf };
}
