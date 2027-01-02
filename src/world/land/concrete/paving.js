// GroundsJS, https://github.com/maxliebscher/GroundsJS
// SPDX-FileCopyrightText: 2026 Max Liebscher
// SPDX-License-Identifier: Apache-2.0
// Modified for partmoor (2027): rewritten in TSL from `course` of src/surfaces/masonry.js (joints, chipped edges, firing of each block) and from `cobblesCell`, `settDepth` and the
// sand of `cobblesSurface` of src/surfaces/cobbles.js, commit 8313d356eb0eb00d8fe7a4a8529641349895d24f. Changed: the stones lie where the picture the game has puts
// them, nothing is baked, no mesh that sinks; how they lie and broken corners come out of slabs.js, as for concrete; colours are to multiply with, slopes say how it rises; a cheap one for phones.
import { closeUp } from './closeup.js';
import { pairOf } from './seams.js';
import { slabsOf } from './slabs.js';
import { standing } from './water.js';

/** PAVING: somewhere to start from, see pavingNodes. Metres. A strength of plain 0 (step, corner, chip, uneven, crown, grain, tone) is not in the shader */
export const PAVING = {
  quality: 'high',                                          // 'low' (phones): no search along the line of sight, no shade, the slopes come out of the same sums
  turn: 0, fade: [.004, .02], grainSize: .5,                // as in CONCRETE.close; `turn` only where the game gives no `tile`
  size: [.16, .16],                                         // one stone, from the middle of a joint to the middle of the next
  gap: .0055, gapDepth: .012, bevel: .005,                  // a joint: half as wide as this twice, so deep; how broad the shoulder of a stone is
  sand: .45, gapColor: [1.12, 1.03, .88],                   // how far sand fills the joints, 0..1, more here than there; its colour
  step: .009, uneven: .0015, crown: 0,                      // how much higher one stone may lie than the next; how much wider and narrower the joints get; how round the top is
  corner: .05, cornerSize: .026,                            // so many stones have lost a corner, about so large; sand lies there
  chip: 1, chipSize: .016, chipDepth: .005,                 // shells sprung off the edges, here and there, as far in and as deep as this
  grain: 1, tone: .12, stoneColor: [1.06, 1.05, 1.04],      // sand and small stones in the face; how much one stone differs from the next; the faces
  drain: 30, shade: .75,                                    // as in CONCRETE.close
  puddle: 1, puddleEdge: .1, puddleColor: [.72, .68, .62], waterRoughness: .07,
};

/**
 * Paving near the camera: blocks and slabs in rows. Call the result inside Fn(), outside any If().
 * @param {object} TSL      three/tsl
 * @param {object} noises   groundNodes(TSL), or the { groundHash } the shader already has
 * @returns {object}
 *   pavingClose(place, look)   ask it first, then draw the paving there is now at the `at` it gives, and multiply with its colour
 *     place   at, dx, dy, pixel, grit, view, sun   as in concreteClose; the same picture `grit`, one for the whole game
 *             tile      vec2, where this is counted in stones, whole numbers at the joints: the picture's own place times how many stones it has each way. Left out: `at` along `turn`, in `size`s
 *             tileWay   vec2, which way along `at` the first number of `tile` grows. Left out it is taken from how both change to the next pixel
 *             cover     0..1, what lies on it and hides it: snow, leaves. There nothing of it is left
 *             wetness   0 dry .. 1 soaked, as everywhere: water stands in the lowest places first. Left out: nothing of it in the shader
 *             low       0..1, how low the place lies, if the game knows
 *     look    what differs from PAVING. Numbers, uniforms or nodes, except `quality`
 *     gives   what concreteClose gives ({ at, dx, dy, pixel, near, lit, sink, color, roughness, slope, … }), and
 *             tile      `place.tile` where the line of sight meets the stones: read the picture there
 *             water     0..1, how much is under water
 */
export function pavingNodes(TSL, { groundHash }) {
  const { If, vec2, vec3, vec4, float, mix, smoothstep, fract, floor, select, dFdx, dFdy } = TSL, pair = pairOf(TSL, groundHash), ground = closeUp(TSL), pond = standing(TSL);
  const three = v => Array.isArray(v) ? vec3(...v) : vec3(v), two = v => Array.isArray(v) ? vec2(...v) : vec2(v), on = v => v !== 0 && v !== undefined, one = vec3(1);

  const pavingClose = (place, look = {}) => {
    const o = { ...PAVING, ...look }, { wetness, low } = place, every = two(o.size).toVar(), metres = vec2(place.at).toVar();
    // how the stones lie in the ground: along `u` and across it, `v`. They may be turned, and turned over
    const u = vec2(1, 0).toVar(), v = vec2(0, 1).toVar(); let tile;
    if (place.tile === undefined) { const t = float(o.turn); u.assign(vec2(t.cos(), t.sin())); v.assign(vec2(t.sin().negate(), t.cos())); tile = vec2(metres.dot(u), metres.dot(v)).div(every).toVar(); } else {
      tile = vec2(place.tile).toVar(); const a = vec2(place.dx ?? dFdx(metres)).toVar(), b = vec2(place.dy ?? dFdy(metres)).toVar(), tx = dFdx(tile).toVar(), ty = dFdy(tile).toVar(), over = a.x.mul(b.y).sub(a.y.mul(b.x)).sign().toVar();
      const way = (p, q) => vec2(b.y.mul(p).sub(a.y.mul(q)), a.x.mul(q).sub(b.x.mul(p))).mul(over).toVar(), unit = w => w.div(w.length().max(1e-12)), second = way(tx.y, ty.y);
      u.assign(unit(place.tileWay === undefined ? way(tx.x, ty.x) : vec2(place.tileWay))); v.assign(vec2(u.y.negate(), u.x)); v.mulAssign(select(v.dot(second).lessThan(0), -1, 1));
    }
    const into = q => vec2(q.dot(u), q.dot(v)), outOf = s => u.mul(s.x).add(v.mul(s.y)), turnBack = s => vec2(s.x.mul(.38).sub(s.y.mul(.925)), s.y.mul(.38).add(s.x.mul(.925)));

    // so far from a joint the line of sight may still come to it
    const reach = place.view === undefined ? float(0) : vec3(place.view).xz.length().div(vec3(place.view).y.max(.25)).toVar();

    const close = ground(place, { ...o, turn: 0 }, ({ at, pixel, size, read: sharp, quickRead, high }) => {
      const read = high ? sharp : quickRead(), uv = at.div(size).toVar(), broad = (high ? read(1, uv, .31, .8, .6) : vec4(.54, .47, .54, .51)).toVar(), blur = pixel.mul(.5).toVar();
      const stepped = on(o.step), corners = on(o.corner), chipped = on(o.chip), uneven = on(o.uneven), round = on(o.crown), half = every.mul(.5);
      // how deep the sand lies, and where edges are weak
      const bottom = float(o.gapDepth).toVar(), flaw = float(0).toVar(), look = () => { bottom.assign(smoothstep(.25, .8, broad.x).mul(.9).add(.55).mul(o.sand).min(.9).oneMinus().mul(o.gapDepth)); flaw.assign(smoothstep(.4, .65, broad.y).mul(o.chip)); };
      const bevel = float(o.bevel).add(blur).toVar(), fine = vec4(.385, .5, .5, 0).toVar(); if (high) look();
      // what has sprung off, `e` metres in from the edge of a stone
      const shell = (e, n, small) => smoothstep(-.0005, float(.004).add(blur), smoothstep(.4, .75, n).mul(flaw).mul(o.chipSize).add(small.sub(.5).mul(.006).mul(flaw)).sub(e)).toVar();
      const dome = a => half.sub(a).div(half).toVar(), line = floor(tile.add(.5)).toVar(), off = tile.sub(line).mul(every).toVar();
      const deepest = float(o.gapDepth).add(stepped ? o.step : 0).add(chipped ? o.chipDepth : 0).add(round ? o.crown : 0), recipe = { deepest, shadeDepth: float(o.gapDepth) };

      if (high) {
        const slabs = slabsOf(TSL, groundHash, line, every, o, .004), { broken, hash } = slabs, more = k => fract(hash.mul(k));
        const wide = uneven ? more(77.3).sub(.3).mul(o.uneven).mul(1.4).add(o.gap).toVar() : null, lean = uneven ? more(523.3).sub(.5).mul(o.uneven).div(every.x).mul(3).toVar() : null;
        const shape = coarse => q => {
          const p = off.add(into(q)).toVar(), a = p.abs().toVar(), w = slabs.share(p).toVar(), n = coarse ? null : read(1, uv.add(q.div(size)), 1.7, .28, .96).toVar();
          const down = (stepped ? slabs.down(p, w) : float(0)).toVar(), own = float(down).toVar(), lost = float(0).toVar(), e = a.sub(uneven ? w.dot(wide) : o.gap).toVar();
          if (uneven) e.addAssign(a.yx.mul(w.dot(lean)));
          if (n) e.addAssign(n.xy.sub(.5).mul(.0045));
          if (chipped && n) { lost.assign(shell(e.x.min(e.y), n.z.mul(.55).add(broad.w.mul(.45)), n.w)); }
          // the shoulders go round the corners
          const r = bevel.mul(1.5).toVar(), edge = r.sub(vec2(r).sub(e).max(0).length()).toVar(), open = smoothstep(0, bevel, edge).oneMinus().toVar();
          if (corners) open.assign(open.max(smoothstep(-.004, .003, slabs.fault(a, w, o.cornerSize, float(o.cornerSize).mul(1.2)).add(n ? n.w.sub(.5).mul(.012) : 0)).oneMinus().mul(w.dot(broken))));
          down.addAssign(open.mul(bottom)); if (chipped && n) down.addAssign(lost.mul(open.oneMinus()).mul(o.chipDepth)); if (round) { const d = dome(a); down.addAssign(d.dot(d).mul(.5).mul(o.crown).mul(open.oneMinus())); }
          return { down, own, open, lost, number: w.dot(hash) };
        };
        const near = off.x.abs().min(off.y.abs()).lessThan(reach.mul(deepest).add(bevel).add(o.gap).add(chipped ? o.chipSize : 0).add(.004)); let busy = near; if (corners) busy = near.or(slabs.share(off).dot(broken).greaterThan(0));
        Object.assign(recipe, {
          below: shape(false), rough: shape(true), steps: 7, close: busy,
          flat(q, down) { const at = float(0).toVar(); if (stepped) at.addAssign(slabs.down(off, slabs.share(off))); if (round) { const d = dome(off.abs()); at.addAssign(d.dot(d).mul(.5).mul(o.crown)); } q.assign(down.mul(at)); },
          rise(q, rise) { const p = off.add(into(q)).toVar(), up = vec2(0).toVar(); if (stepped) up.addAssign(slabs.rise(() => slabs.share(p))); if (round) up.addAssign(dome(p.abs()).mul(p.sign()).div(half).mul(o.crown)); rise.addAssign(outOf(up).mul(select(busy, 0, 1))); },
        });
      } else {
        // asked once, one stone, how steep it is comes with it
        recipe.below = () => {
          const id = floor(tile).toVar(), h = groundHash(id.add(601)).toVar(), more = k => fract(h.mul(k)), side = off.sign(), a = off.abs().toVar(), up = vec2(0).toVar(), down = float(0).toVar(), lost = float(0).toVar();
          const open = float(0).toVar(), gap = uneven ? more(77.3).sub(.3).mul(o.uneven).mul(1.4).add(o.gap).toVar() : float(o.gap);
          // (which corner has come off, and how steep it is there, is simpler than in slabs.js)
          const broke = corners ? select(fract(h.mul(877.1)).lessThan(o.corner).and(side.x.mul(h.sub(.5)).greaterThan(0)).and(side.y.mul(more(311.7).sub(.5)).greaterThan(0)), 1, 0).toVar() : null;
          // most of it is the face of a stone: the pictures are only read round the joints
          let here = a.x.min(a.y).lessThan(gap.add(bevel).add(chipped ? float(o.chipSize).mul(.4) : 0).add(.002)); if (corners) here = here.or(broke.greaterThan(0).and(a.x.add(a.y).lessThan(float(o.cornerSize).mul(3.6))));
          If(here, () => {
            broad.assign(read(1, uv, .55, .8, .6)); look();
            const e = a.sub(gap).add(broad.zw.sub(.5).mul(.004)).toVar(), t = e.x.min(e.y).div(bevel).clamp(0, 1).toVar(); open.assign(t.mul(t).mul(float(3).sub(t.mul(2))).oneMinus());
            if (chipped) lost.assign(shell(e.x.min(e.y), broad.w, broad.z));
            if (corners) open.assign(open.max(smoothstep(-.004, .003, a.x.mul(more(91.7).mul(.82).add(.61)).add(a.y).sub(more(523.3).mul(1.2).add(1).mul(o.cornerSize))).oneMinus().mul(broke)));
            down.assign(open.mul(bottom)); if (chipped) down.addAssign(lost.mul(open.oneMinus()).mul(o.chipDepth)); up.assign(select(e.x.lessThan(e.y), vec2(side.x, 0), vec2(0, side.y)).mul(t.mul(t.oneMinus()).mul(6).mul(bottom).div(bevel).min(1.1)));
            if (on(o.grain)) If(open.add(lost).greaterThan(.05), () => { fine.assign(read(0, uv, 2.3, .38, .925)); });
          });
          if (round) { const d = dome(a); down.addAssign(d.dot(d).mul(.5).mul(o.crown)); up.addAssign(d.mul(side).div(half).mul(o.crown)); }
          const own = float(0).toVar(); if (stepped) { const tilt = vec2(more(157.31), more(311.7)).sub(.5).mul(.5).mul(o.step).div(every).toVar(); own.assign(h.mul(.5).add(.25).mul(o.step).sub(tilt.dot(tile.sub(id).sub(.5).mul(every)))); down.addAssign(own); up.addAssign(tilt); }
          return { down, rise: outOf(up), own, open, lost, number: h };
        };
      }

      recipe.paint = ({ q, here, deep, color, slope, roughness }) => {
        const { open, lost, own, number } = here, p = uv.add(q.div(size)).toVar();
        if (on(o.tone)) color.mulAssign(fract(number.mul(37.7)).sub(.5).mul(o.tone).add(1));
        color.mulAssign(three(o.stoneColor));
        const shade = float(1).toVar();
        if (on(o.grain)) {
          if (high) fine.assign(read(0, p, 3.1, .38, .925)); const bump = turnBack(fine.yz.sub(.5)).toVar();
          // (sand in the joints is coarser to look at than the face of a stone)
          shade.assign(fine.x.sub(.385).mul(mix(.35, 1.1, open.max(lost))).mul(o.grain).add(1)); slope.addAssign(bump.mul(mix(.22, .6, open.max(lost))).mul(o.grain));
          if (high) { const stone = read(0, p, 1).toVar(); shade.mulAssign(stone.x.sub(.33).mul(.3).mul(o.grain).add(1)); slope.addAssign(stone.yz.sub(.5).mul(mix(.16, .3, lost)).mul(o.grain)); }
        }
        color.assign(mix(color, three(o.gapColor).mul(broad.z.mul(.5).add(.73)), smoothstep(.35, .9, open).max(lost.mul(.5)))); color.mulAssign(shade);
        // dirt lies against the shoulders
        color.mulAssign(open.mul(open.oneMinus()).mul(-.5).add(1)); roughness.addAssign(open.mul(.1));
        return { open, low: deep.sub(own.mul(.5)) };
      };
      return recipe;
    });
    const under = float(0).toVar();
    if (on(wetness) && on(o.puddle)) {
      const lowest = (low === undefined ? float(close.low) : float(low).clamp(0, 1).mul(close.near).add(close.low).min(1)).toVar(), { water, hem } = pond({ full: float(wetness).clamp(0, 1).toVar(), lowest, edge: float(o.puddleEdge), much: o.puddle });
      under.assign(water); close.color.mulAssign(mix(one, three(o.puddleColor), under.mul(.55).add(hem.mul(.45)))); close.slope.mulAssign(under.oneMinus());
    }
    return { ...close, tile: tile.add(into(close.at.sub(metres)).div(every)), water: under };
  };
  return { pavingClose };
}
