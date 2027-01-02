// GroundsJS, https://github.com/maxliebscher/GroundsJS
// SPDX-FileCopyrightText: 2026 Max Liebscher
// SPDX-License-Identifier: Apache-2.0
// Modified for partmoor (2027): rewritten in TSL from `paint` of src/surfaces/field-panels.js, `cornerFault`, `slabLevel`, `fieldMix` and the chipped edges of
// `concreteFinish` of src/surfaces/cast.js, and the search and shade of `reliefGLSL` of src/surfaces/base.js, commit 8313d356eb0eb00d8fe7a4a8529641349895d24f.
// Changed: no baked patch of ground and no mesh that sinks, everything is worked out at the pixel from metres, so that it goes on without end; the joints are
// those of `concreteFloor`; only slabs next to a joint are searched; it fades out with the size of a pixel; colours are to multiply with, slopes say how it rises.
import { pairOf, seamLines, bayCrack } from './seams.js';

/** CONCRETE.close: somewhere to start from, see concreteNodes. Metres. A strength of plain 0 (grain, chip, step, corner, crack) is not in the shader. What is also in CONCRETE.floor has to be the same there and here */
export const CLOSE = {
  quality: 'high',                                          // 'low' (phones): no search along the line of sight, no shade, one sample of stones instead of two
  turn: 0, seamEvery: [6, 7.5], seamWidth: .045, seamGaps: .35, seamCracks: .3, seamColor: [1.2, 1.18, 1.12],   // as in CONCRETE.floor
  fade: [.006, .024],                                       // gone between these sizes of a pixel
  grain: 1, grainSize: .5,                                  // stones and sand in the surface; one repeat of the picture
  bare: .34, stoneColor: [1.16, 1.12, 1.05],                 // how much of the skin is worn off the stones, 0..1
  gap: .012, gapDepth: .018, gapColor: [.56, .49, .42],     // a joint without its filler: half as wide as this, twice; so deep; the dirt in it
  chip: 1, chipDepth: .006,                                 // broken edges of the slabs
  step: .01,                                                // how much higher one slab may lie than the next. Things that stand on it do not know
  corner: .25, cornerDrop: .01,                             // in so many slabs one corner has broken off, and sunk so far
  crack: 1,                                                 // the cracks of `seamCracks`, open
  drain: 25,                                                // water: a metre lower counts for so much of `wetness` (a centimetre: .25)
  shade: .7,                                                // how dark the sun's shade in there is
};

export function closeNodes(TSL, { groundHash }) {
  const { Fn, If, Loop, Break, vec2, vec3, vec4, float, texture, mix, smoothstep, fract, floor, step, dFdx, dFdy, select } = TSL, noise = { groundHash, pair: pairOf(TSL, groundHash) }, { pair } = noise;
  const three = v => Array.isArray(v) ? vec3(...v) : vec3(v), on = v => v !== 0, one = vec3(1);

  return ({ at: place, dx, dy, pixel: wide, grit, view, sun }, look = {}) => {
    const o = { ...CLOSE, ...look }, high = o.quality !== 'low', at = vec2(place).toVar(), pixel = float(wide).max(1e-4).toVar();
    const gx = vec2(dx ?? dFdx(at)).toVar(), gy = vec2(dy ?? dFdy(at)).toVar(), turned = on(o.turn), c = float(o.turn).cos().toVar(), s = float(o.turn).sin().toVar();
    const along = v => turned ? vec2(v.x.mul(c).add(v.y.mul(s)), v.y.mul(c).sub(v.x.mul(s))) : v, back = v => turned ? vec2(v.x.mul(c).sub(v.y.mul(s)), v.y.mul(c).add(v.x.mul(s))) : v;
    const near = smoothstep(float(o.fade[0]), float(o.fade[1]), pixel).oneMinus().toVar();
    const moved = vec2(0).toVar(), color = vec3(1).toVar(), roughness = float(0).toVar(), slope = vec2(0).toVar(), sink = float(0).toVar(), low = float(0).toVar(), lit = float(1).toVar(), open = float(0).toVar();
    // one picture, two layers: 0 stones (how pale, slope x, slope y, height), 1 four soft noises. The second one of a pair is turned, so that no repeat shows
    const size = float(o.grainSize), tx = gx.div(size).toVar(), ty = gy.div(size).toVar(), turn = (v, a, b) => vec2(v.x.mul(a).add(v.y.mul(b)), v.y.mul(a).sub(v.x.mul(b)));
    const read = (layer, uv, k, a = 1, b = 0) => texture(grit, a === 1 ? uv.mul(k) : turn(uv, a, b).mul(k)).depth(layer).grad(a === 1 ? tx.mul(k) : turn(tx, a, b).mul(k), a === 1 ? ty.mul(k) : turn(ty, a, b).mul(k));

    If(near.greaterThan(0), () => {
      const run = along(at).toVar(), lines = seamLines(TSL, noise, run, pixel, o), { every, line, off } = lines;
      // The four slabs round the nearest crossing of joints, in this order: before both lines, past the first, past the second, past both
      const four = f => vec4(...[[-1, -1], [0, -1], [-1, 0], [0, 0]].map(([i, j], k) => f(vec2(i, j), k))), id = k => line.add(k), hash = four(v => groundHash(id(v).add(601))).toVar(), more = k => fract(hash.mul(k));
      const stepped = on(o.step), corners = on(o.corner), tiltX = more(157.31).sub(.5).toVar(), tiltY = more(311.7).sub(.5).toVar(), A = more(91.7).toVar(), B = more(523.3).toVar();
      const mid = vec4(.5, -.5, .5, -.5), far = vec4(.5, .5, -.5, -.5), flat = hash.mul(.5).add(.25).sub(tiltX.mul(mid).add(tiltY.mul(far)).mul(.5)).mul(float(o.step).negate()).toVar();
      const upX = tiltX.mul(.5).mul(o.step).div(every.x).toVar(), upY = tiltY.mul(.5).mul(o.step).div(every.y).toVar();
      // which of its corners has come off, if any: this one, or one that is not here
      const broken = corners ? four((v, k) => { const h = groundHash(id(v).add(631)); return select(h.lessThan(o.corner).and(floor(fract(h.mul(877.1)).mul(4)).equal(k)), 1, 0); }).toVar() : null;
      // (a slab does not end like a knife: in the joint one level runs over into the other)
      const share = p => { const x = smoothstep(-.016, .016, p.x), y = smoothstep(-.016, .016, p.y); return vec4(x.oneMinus().mul(y.oneMinus()), x.mul(y.oneMinus()), x.oneMinus().mul(y), x.mul(y)); };

      const weather = pair(run.div(.72).add(17)).toVar(), weak = pair(run.div(.33).add(43)).toVar();
      const gapAt = weather.y.mul(.5).add(1).mul(o.gap).toVar(), fillX = lines.filled(lines.goneX).toVar(), fillY = lines.filled(lines.goneY).toVar(), blur = pixel.mul(.5).toVar();
      const depth = float(o.gapDepth), chipped = on(o.chip), flake = smoothstep(.0, .22, weak.x).mul(o.chip).toVar(), ragged = smoothstep(-.2, .3, weak.y).toVar();
      // the crack of the slab, straight for the little way a line of sight runs on
      const bent = float(9).toVar(), across = vec2(0).toVar(), gapes = float(0).toVar();
      if (on(o.seamCracks) && on(o.crack)) { const crack = bayCrack(TSL, noise, run, lines, o); If(crack.here, () => { const l = crack.line(); bent.assign(l.bent); across.assign(l.across()); gapes.assign(l.open.mul(o.crack)); }); }

      const uv = at.div(size).toVar();
      // metres below the highest slab, at `q` metres from this pixel. Also: what of the joint is open, what is broken off
      const look = q => {
        const p = off.add(q).toVar(), a = p.abs().toVar(), w = share(p).toVar(), n = read(1, uv.add(back(q).div(size)), 1).toVar();
        const bite = chipped ? smoothstep(.5, .86, n.x).mul(ragged).mul(.03).add(n.y.sub(.5).mul(.009)).mul(o.chip).toVar() : float(0);
        const down = stepped ? w.dot(flat.add(upX.mul(p.x)).add(upY.mul(p.y))).negate().toVar() : float(0).toVar(), level = stepped ? float(down).toVar() : 0;
        const gap = (v, fill) => smoothstep(gapAt.mul(.6).sub(blur), gapAt.add(.006).add(blur), v.sub(bite)).oneMinus().mul(mix(1, .16, fill));
        const joint = gap(a.x, fillX).max(gap(a.y, fillY)).toVar(), split = bent.add(q.dot(across)).abs().add(n.y.sub(.5).mul(.012)).toVar(), cut = smoothstep(.001, float(.007).add(blur), split).oneMinus().mul(gapes).toVar();
        const edge = a.x.min(a.y).toVar();
        if (corners) {
          const fault = a.x.mul(w.dot(A).mul(.82).add(.61)).add(a.y).sub(.14).sub(w.dot(B).mul(.29)).toVar(), here = w.dot(broken).toVar(), away = fault.add(n.x.sub(.5).mul(.018)).abs();
          down.addAssign(smoothstep(-.067, .023, fault).oneMinus().mul(here).mul(o.cornerDrop)); cut.assign(cut.max(smoothstep(.001, float(.009).add(blur), away).oneMinus().mul(here))); split.assign(split.min(mix(9, away, here)));
        }
        const rim = edge.min(split.add(float(1).sub(gapes.min(1)).mul(.06))).toVar(), lost = smoothstep(0, .057, rim.sub(bite)).oneMinus().toVar();
        // shallow shells that have sprung off where the skin is weak
        const shell = chipped ? smoothstep(-.001, float(.006).add(blur), edge.sub(gapAt.mul(.6)).sub(flake.mul(n.z.mul(.75).add(.3)).mul(.06)).sub(n.w.sub(.5).mul(.012))).oneMinus().mul(flake).toVar() : float(0);
        return { down: down.add(joint.mul(.9).max(cut.mul(.56)).add(lost.mul(.08)).mul(depth)).add(shell.mul(o.chipDepth).mul(joint.oneMinus())), level, joint, cut, lost, shell };
      };

      const q = vec2(0).toVar(), busy = off.x.abs().min(off.y.abs()).lessThan(.14).or(bent.abs().lessThan(.06)); let close = busy;
      if (corners) close = busy.or(share(off).dot(broken).greaterThan(0).and(off.x.abs().add(off.y.abs()).lessThan(1)));
      const deepest = depth.add(stepped ? o.step : 0).add(corners ? o.cornerDrop : 0).add(chipped ? o.chipDepth : 0).toVar();
      if (high && view !== undefined) {
        // along the line of sight down to where it meets the concrete; away from the edges a slab is flat and one step is enough
        const v = vec3(view).toVar(), down = along(v.xz).negate().div(v.y.max(.25)).mul(near).toVar();
        If(close, () => {
          const last = float(0).toVar(), was = float(0).toVar();
          Loop(8, ({ i }) => {
            const h = float(i).add(1).div(8).mul(deepest).toVar(), d = look(down.mul(h)).down.toVar();
            If(d.lessThanEqual(h), () => { const a = h.sub(d), b = was.sub(last); const at = h.sub(a.div(a.add(b).max(1e-5)).mul(deepest.div(8))).toVar(), d2 = look(down.mul(at)).down.toVar();
              // once more, between the two sides of where that came out: without it the walls of a joint show steps
              const under = d2.lessThanEqual(at), top = select(under, at, h).toVar(), over = select(under, at.sub(d2), a).toVar();
              const low = select(under, last, at).toVar(), miss = select(under, b, d2.sub(at)).toVar();
              q.assign(down.mul(top.sub(over.div(over.add(miss).max(1e-5)).mul(top.sub(low))))); Break(); });
            last.assign(h); was.assign(d); q.assign(down.mul(h));
          });
        }).Else(() => { if (stepped) q.assign(down.mul(share(off).dot(flat.add(upX.mul(off.x)).add(upY.mul(off.y))).negate())); });
      }
      const here = look(q), rise = vec2(0).toVar(), deep = here.down.toVar(), e = pixel.mul(.6).max(.0012).toVar();
      If(close, () => {
        rise.assign(vec2(deep.sub(look(q.add(vec2(e, 0))).down), deep.sub(look(q.add(vec2(0, e))).down)).div(e)); rise.mulAssign(float(1.1).div(rise.length().max(1e-4)).min(1));
        if (high && sun !== undefined) {
          const l = vec3(sun).toVar(), to = along(l.xz).div(l.y.max(.2)).toVar(), hides = float(0).toVar();
          Loop(3, ({ i }) => { const u = float(i).add(1).div(3).mul(deep.min(depth)).toVar(); hides.assign(hides.max(deep.sub(u).sub(look(q.add(to.mul(u))).down))); });
          lit.assign(smoothstep(0, depth.mul(.22), hides).mul(o.shade).oneMinus());
        }
      });
      if (stepped) rise.addAssign(vec2(share(off.add(q)).dot(upX), share(off.add(q)).dot(upY)).mul(select(close, 0, 1)));

      moved.assign(back(q)); const p = uv.add(moved.div(size)).toVar(), n = read(1, p, .37, .8, .6).toVar();
      const worn = weather.x.mul(.9).add(n.x.sub(.5).mul(.7)).add(.5).clamp(0, 1).toVar();
      const bare = float(o.bare).mul(worn.mul(1.5).add(.25)).add(here.lost.mul(.3)).add(here.shell.mul(.8)).add(here.cut.mul(.3)).clamp(0, 1).toVar();
      if (on(o.grain)) {
        const stone = read(0, p, 1).toVar(), shown = smoothstep(.04, .31, stone.w).mul(bare).toVar();
        const bump = stone.yz.sub(.5).mul(1.3).mul(shown).toVar(), tone = mix(.64, 1.44, smoothstep(.19, .79, stone.x));
        color.mulAssign(mix(one, three(o.stoneColor).mul(tone), shown.mul(.75).mul(o.grain).min(1)));
        if (high) {
          // sand, and small holes where the cement had air in it
          const sand = read(0, p, 3.1, .38, .925).toVar(), pit = smoothstep(.02, .1, sand.w).oneMinus().mul(smoothstep(.5, .8, n.y)).mul(shown.oneMinus()).toVar();
          bump.addAssign(turn(sand.yz.sub(.5), .38, -.925).mul(.5)); color.mulAssign(sand.x.sub(.385).mul(.75).sub(pit.mul(.45)).mul(o.grain).add(1));
        }
        slope.addAssign(bump.mul(o.grain)); roughness.addAssign(shown.mul(-.1));
      }
      // dirt in the open joints, filler in the others, stones and shade in what has broken off
      const fill = select(off.x.add(q.x).abs().lessThan(off.y.add(q.y).abs()), fillX, fillY), floorOf = mix(three(o.gapColor).mul(n.z.mul(.7).add(.65)), three(o.seamColor).mul(n.z.mul(.3).add(.72)), fill);
      color.assign(mix(color, floorOf, smoothstep(.2, .8, here.joint.div(mix(1, .16, fill))))); color.mulAssign(here.cut.mul(.55).oneMinus()); color.mulAssign(here.shell.mul(here.joint.oneMinus()).mul(.16).oneMinus());
      const hollow = here.joint.max(here.cut.mul(.6)).add(here.shell.mul(.2)).min(1); color.mulAssign(hollow.mul(.3).oneMinus());
      slope.addAssign(back(rise)); open.assign(here.joint.max(here.cut)); sink.assign(deep); low.assign(deep.sub(here.level).mul(o.drain).mul(near).clamp(0, 1));
      color.assign(mix(one, color, near)); slope.mulAssign(near); roughness.mulAssign(near); sink.mulAssign(near); lit.assign(mix(1, lit, near));
    });
    return { at: at.add(moved), dx: gx, dy: gy, pixel, near, color, roughness, slope, sink, low, lit, open };
  };
}
