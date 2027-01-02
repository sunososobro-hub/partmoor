// GroundsJS, https://github.com/maxliebscher/GroundsJS
// SPDX-FileCopyrightText: 2026 Max Liebscher
// SPDX-License-Identifier: Apache-2.0
// Modified for partmoor (2027): rewritten in TSL from `brokenAsphalt` of src/surfaces/street.js (the net of cracks with a finer one in it, pieces that sink, the hole with its shelf and
// crumbling lip, the mended rectangle with its tar, paint that flakes), `roadAsphalt` of src/surfaces/masonry.js (the saw cut and its seal) and src/surfaces/asphalt.js (stones in
// their binder), commit 8313d356eb0eb00d8fe7a4a8529641349895d24f.
// Changed: no one place with one hole, but holes, mends and cracks strewn by share along a road of any length, in metres from its edge; nothing is baked and no mesh sinks; the stones come out
// of the one picture all grounds share; wheels wear it smooth; what a game draws by itself (mends, tracks, where it is tired) it hands in; colours are to multiply with; a cheap one for phones.
import { closeUp } from './closeup.js';
import { platesOf } from './plates.js';
import { pairOf } from './seams.js';
import { standing } from './water.js';

/** ASPHALT: somewhere to start from, see asphaltNodes. Metres. A share or strength of plain 0 (cracked, holes, mends, fine, grain, puddle) is not in the shader */
export const ASPHALT = {
  quality: 'high',                                          // 'low' (phones): no search along the line of sight, no shade, no finer cracks
  turn: 0, fade: [.006, .03], grainSize: .5,                // as in CONCRETE.close
  lane: 3, wheel: .78,                                      // how wide a lane is; how far from its middle the wheels run. Only where `road` is given
  grain: 1, stoneColor: [1.24, 1.22, 1.18], binderColor: [.88, .88, .9], polish: .6,   // the stones, what holds them, how much of them wheels have ground off
  cracked: .22, patch: 2.1,                                 // what share of the ground is a net of cracks, and how wide such a place is
  plate: .15, crackWidth: .0042, crackDepth: .012, sink: .009, crackColor: [.34, .32, .31], dustColor: [1.15, 1.06, .94],   // one piece; half a crack at its widest; how far a piece may sink; the crack, and the pale dust by it
  fine: .8,                                                 // finer cracks in the worst of it
  holes: .16, holeEvery: 3.4, holeSize: .42, holeDepth: .05, holeColor: [1.08, 1, .9],   // in what share of its cells there is a hole; a cell; the widest, half across; the deepest; the stones of the bed under it
  mends: .2, mendEvery: 7, mendStep: .006, mendColor: [.7, .7, .72], seal: .016, sealColor: [.42, .42, .43],   // as holes: pieces that were cut out and laid again; how much higher or lower they lie; the tar round them, half as wide
  flakes: .35,                                              // how much of the paint has come off the stones beside the cracks
  far: [.05, .16],                                          // holes and mends are still seen from further off, as a tint: gone between these sizes of a pixel
  drain: 15, shade: .75,                                    // as in CONCRETE.close
  puddle: 1, puddleEdge: .1, puddleColor: [.72, .7, .67], waterRoughness: .07, sealRoughness: -.25,
};

/**
 * Asphalt near the camera: cracks, holes and mends that go down, and the stones in it. Call the result inside Fn(), outside any If().
 * @param {object} TSL      three/tsl
 * @param {object} noises   groundNodes(TSL), or the { groundHash } the shader already has
 * @returns {object}
 *   asphaltClose(place, look)   ask it first, then draw the asphalt there is now at the `at` it gives, and multiply with its colour
 *     place   at, dx, dy, pixel, grit, view, sun   as in concreteClose; the same picture `grit`, one for the whole game
 *             cover     0..1, what lies on it and hides it (snow, sand). wetness, low   as in soilClose: water stands in the lowest places first
 *             road      vec2, metres from the left edge and metres along: holes and mends then lie in the lanes, along them, and wheels run there. Left out: a yard without lanes
 *             seed      a whole number, another one for another street
 *             what a game already draws by itself, so that nothing is there twice:
 *             track     0..1, where wheels run
 *             tired     0..1, where the net of cracks is (instead of `cracked`). The cracks the game draws there have to go by `near`
 *             mend      { edge, way, fresh }: metres to the nearest border of a mend, negative inside; which way that grows (vec2, as `road`, or as `at` without one); 0..1, how new.
 *                       Instead of `mends`, and then its colour and tar are left to the game
 *     look    what differs from ASPHALT. Numbers, uniforms or nodes, except `quality`
 *     gives   what concreteClose gives, and water: 0..1, how much is under water; road: where on the road the line of sight comes down, lines of paint are to be drawn there;
 *             paint: 0..1, how much is left of paint at this place. Multiply the strength of the paint with it: it breaks with the cracks and is not in the holes
 */
export function asphaltNodes(TSL, { groundHash }) {
  const { If, vec2, vec3, vec4, float, mix, smoothstep, fract, floor, select, step, dFdx, dFdy } = TSL, pair = pairOf(TSL, groundHash), { plates, plateHere, gapOf } = platesOf(TSL, groundHash), ground = closeUp(TSL), pond = standing(TSL);
  const three = v => Array.isArray(v) ? vec3(...v) : vec3(v), on = v => v !== 0 && v !== undefined, one = vec3(1), given = v => v !== undefined;
  const more = (h, k) => fract(h.mul(k));

  const asphaltClose = (place, look = {}) => {
    const o = { ...ASPHALT, ...look }, { wetness, low } = place, high = o.quality !== 'low', cracks = given(place.tired) || on(o.cracked), pits = on(o.holes), cut = given(place.mend), mends = cut || on(o.mends), grains = on(o.grain);
    const at = vec2(place.at).toVar(), pixel = float(place.pixel).toVar(), gx = vec2(place.dx ?? dFdx(at)).toVar(), gy = vec2(place.dy ?? dFdy(at)).toVar(), turned = on(o.turn), c = float(o.turn).cos().toVar(), s = float(o.turn).sin().toVar();
    // the way the road runs. `onto(q)`: a step in the world as one along and across it; `off(v)`: back
    let along, onto, off;
    if (given(place.road)) {
      along = vec2(place.road).toVar(); const rx = dFdx(along).toVar(), ry = dFdy(along).toVar(), turnedBy = gx.x.mul(gy.y).sub(gx.y.mul(gy.x)).sign().toVar();
      const up = v => { const g = vec2(v.x.mul(gy.y).sub(v.y.mul(gx.y)), v.y.mul(gx.x).sub(v.x.mul(gy.x))).mul(turnedBy).toVar(); return g.div(g.length().max(1e-9)).toVar(); };
      const ways = () => [up(vec2(rx.x, ry.x)), up(vec2(rx.y, ry.y))], both = high ? ways() : null; onto = q => vec2(q.dot(both[0]), q.dot(both[1])); off = v => { const [a, b] = both ?? ways(); return a.mul(v.x).add(b.mul(v.y)); };
    } else {
      along = (turned ? vec2(at.x.mul(c).add(at.y.mul(s)), at.y.mul(c).sub(at.x.mul(s))) : at).toVar();
      onto = q => turned ? vec2(q.x.mul(c).add(q.y.mul(s)), q.y.mul(c).sub(q.x.mul(s))) : q; off = v => turned ? vec2(v.x.mul(c).sub(v.y.mul(s)), v.y.mul(c).add(v.x.mul(s))) : v;
    }
    const lanes = given(place.road), salt = given(place.seed) ? float(place.seed).mul(37).toVar() : float(0), lane = float(lanes ? o.lane : 1), inLane = lanes ? along.x.sub(floor(along.x.div(lane)).add(.5).mul(lane)).toVar() : null;
    const track = (given(place.track) ? float(place.track).clamp(0, 1) : lanes ? smoothstep(.12, .5, inLane.abs().sub(o.wheel).abs()).oneMinus().mul(.8) : float(0)).toVar();

    // what is large enough to be seen from further off as well: one hole and one mend a cell, neither near the rim of it, so that no neighbour has to be asked
    const wide = float(0).toVar(), deepHole = float(0).toVar(), mid = vec2(0).toVar(), tall = vec2(1).toVar(), lobe = vec2(0).toVar(), border = float(9).toVar(), way = vec2(1, 0).toVar(), fresh = float(.5).toVar();
    const hole = l => { const v = l.mul(tall).toVar(), w = v.sub(lobe).toVar(); return v.length().min(w.length().add(wide.mul(.3))).sub(wide).toVar(); };
    if (mends) {
      if (cut) { border.assign(place.mend.edge); way.assign(place.mend.way); if (given(place.mend.fresh)) fresh.assign(place.mend.fresh); } else {
        const cell = vec2(lanes ? lane : float(o.mendEvery).mul(.6), o.mendEvery).toVar(), k = floor(along.div(cell)).toVar(), h = groundHash(k.add(vec2(811, 37)).add(salt)).toVar();
        If(h.lessThanEqual(o.mends), () => {
          const half = vec2(more(h, 157.31).mul(.55).add(.3), more(h, 311.7).mul(1.2).add(.35)).min(cell.mul(.42)).toVar(), room = cell.mul(.5).sub(half).sub(.08), l = along.sub(k.add(.5).mul(cell)).sub(vec2(more(h, 523.3), more(h, 877.1)).mul(2).sub(1).mul(room)).toVar();
          const out = l.abs().sub(half).toVar(); border.assign(out.x.max(out.y)); way.assign(select(out.x.greaterThan(out.y), vec2(l.x.sign(), 0), vec2(0, l.y.sign()))); fresh.assign(more(h, 91.7));
        });
      }
    }
    if (pits) {
      const cell = vec2(lanes ? lane : float(o.holeEvery), o.holeEvery).toVar(), k = floor(along.div(cell)).toVar(), h = groundHash(k.add(vec2(907, 71)).add(salt)).toVar();
      If(h.lessThanEqual(o.holes), () => {
        const a = more(h, 157.31).toVar(), b = more(h, 311.7).toVar(), size = more(h, 523.3).toVar();
        // where wheels run, if there are any
        const x = lanes ? select(a.lessThan(.5), -1, 1).mul(o.wheel).add(more(a, 97.3).sub(.5).mul(.35)) : a.sub(.5).mul(cell.x.sub(float(o.holeSize).mul(3.2))), y = b.sub(.5).mul(cell.y.sub(float(o.holeSize).mul(3.6)));
        mid.assign(along.sub(k.add(.5).mul(cell)).sub(vec2(x, y))); tall.assign(vec2(more(h, 91.7).mul(.3).add(.95), more(h, 877.1).mul(.35).add(.68)));
        wide.assign(float(o.holeSize).mul(size.mul(.6).add(.4))); lobe.assign(vec2(a.sub(.5), b.sub(.5)).mul(2.1).mul(wide)); deepHole.assign(float(o.holeDepth).mul(size.mul(.5).add(.5)));
      });
    }
    const bend = high && (pits || cracks) ? pair(along.div(.38).add(17)).toVar() : vec2(0);
    // not through what was laid later
    const pit = float(9).toVar(); if (pits) If(wide.greaterThan(0), () => { pit.assign(hole(high ? mid.add(bend.mul(.13)) : mid)); if (mends) pit.assign(pit.max(border.negate().add(.03))); });
    const kept = float(1).toVar(), under = float(0).toVar(), moved = vec2(along).toVar();

    const close = ground({ ...place, at, pixel, dx: gx, dy: gy }, { ...o, turn: 0 }, ({ pixel, size, turn, read: sharp, quickRead }) => {
      const quick = quickRead(), read = high ? sharp : quick, uv = at.div(size).toVar(), blur = pixel.mul(.5).toVar(), gap = gapOf(blur), none = float(0), broad = (high ? read(1, uv, .31, .8, .6) : vec4(.54, .47, .54, .51)).toVar();
      // where it is tired: in places with soft rims, sooner where wheels run and round holes
      const tired = float(0).toVar(), worst = float(0).toVar(), crackHalf = float(0).toVar(), some = float(0).toVar();
      // phones look at the picture only where there is something to fray: most of a road is whole
      const look = where => { if (!high) If(where, () => { broad.assign(read(1, uv, .55, .8, .6)); }); }, by = pits ? pit.lessThan(.4) : pit.lessThan(0);
      if (!cracks) look(by); else {
        if (given(place.tired)) { tired.assign(float(place.tired).clamp(0, 1)); look(tired.greaterThan(0).or(by)); } else if (high) { const n = pair(along.div(vec2(o.patch, float(o.patch).mul(1.6))).add(211)).x.add(track.sub(.3).mul(.34)).toVar(), t = float(o.cracked).sub(.5).toVar(), t2 = t.mul(t); tired.assign(smoothstep(-.1, .2, n.add(t.mul(t2.mul(t2).mul(19).add(.55))))); } else {
          // phones: one place a cell, which needs no noise of its own
          const cell = vec2(lanes ? lane : float(o.patch).mul(1.4), float(o.patch).mul(1.6)).toVar(), k = floor(along.div(cell)).toVar(), h = groundHash(k.add(vec2(631, 211)).add(salt)).toVar(), much = float(o.cracked).mul(3).toVar();
          const l = along.sub(k.add(.5).mul(cell)).sub(vec2(lanes ? select(more(h, 91.7).lessThan(.5), -1, 1).mul(o.wheel).mul(.8) : 0, more(h, 311.7).sub(.5).mul(.3))).div(cell.mul(vec2(.26, .42))).toVar();
          const away = mix(9, l.length().div(much.max(1)), step(h, much)).toVar(); look(away.lessThan(1.7).or(by)); tired.assign(smoothstep(1.2, .6, away.add(broad.y.sub(.47).mul(.9))));
        }
        if (pits) tired.assign(tired.max(smoothstep(.34, .06, pit.add(broad.x.sub(.54).mul(.3))).mul(.9)).mul(smoothstep(-.14, -.1, pit)));   // (nothing is left to crack at the bottom of one)
        if (mends) tired.mulAssign(smoothstep(.0, .03, border));
        worst.assign(smoothstep(.45, .95, tired.mul(broad.w.mul(1.1).add(.4))));
        some.assign(smoothstep(0, .12, tired));   // (where no plate was asked for there is no distance to a crack either)
        // they thin out toward the rim of such a place, and here and there along their way
        crackHalf.assign(smoothstep(.02, .8, tired.mul(high ? pair(along.div(.27).add(37)).x.mul(1.1).add(.75) : broad.y.add(.3))).mul(worst.mul(.6).add(.4)).mul(o.crackWidth));
      }
      const net = cracks && high ? plates(along.add(bend.mul(.07)).div(o.plate), tired) : null, small = float(o.plate).mul(.36).toVar(), finer = cracks && high && on(o.fine) ? plates(along.add(bend.yx.mul(.06)).div(small).add(91), worst) : null;
      const level = mends ? float(o.mendStep) : none, mended = (e, fine) => smoothstep(fine.negate(), fine, e).oneMinus(), lies = mends ? smoothstep(.35, .65, fresh).oneMinus().mul(2).mul(level).toVar() : none;   // new ones lie higher than the road, old ones have sunk
      // a hole: the top layer has broken off, then the bed has been washed out
      const bowl = d => smoothstep(.006, -.022, d).mul(.42).add(smoothstep(-.03, -.13, d).mul(.58)).mul(deepHole);
      const crumb = float(o.sink), crackDepth = float(o.crackDepth);

      // the cheap one: asked once, how steep it is comes with it
      const plain = () => {
        const down = float(level).toVar(), rise = vec2(0).toVar(), open = float(0).toVar(), tone = float(.5).toVar(), d = pit.add(broad.x.sub(.54).mul(.17)).add(broad.w.sub(.51).mul(.1)).toVar(), inside = float(0).toVar(), seal = float(0).toVar(), lip = float(0).toVar();
        if (mends) { inside.assign(mended(border, blur.add(.003))); down.assign(mix(level, lies, inside)); seal.assign(smoothstep(0, float(o.seal).add(blur), border.abs()).oneMinus()); }
        if (cracks) If(tired.greaterThan(0), () => { const piece = plateHere(along.add(broad.zy.sub(.5).mul(.12)).add(broad.xw.sub(.5).mul(.05)).div(o.plate)); tone.assign(piece.number); open.assign(gap(piece.edge.mul(o.plate).toVar(), crackHalf).mul(some)); down.addAssign(open.mul(crackDepth).add(tone.mul(tone).mul(crumb).mul(tired))); });
        if (pits) If(d.lessThan(.03), () => { const b = bowl(d).toVar(); If(d.greaterThan(-.13), () => { rise.assign(off(mid.mul(tall).mul(tall)).normalize().mul(b.sub(bowl(d.add(.012))).div(.012)).mul(.6)); rise.mulAssign(float(1.1).div(rise.length().max(1e-4)).min(1)); }); down.assign(mix(down, down.mul(.3), smoothstep(.0, -.02, d)).add(b)); open.mulAssign(smoothstep(-.02, 0, d)); });
        if (pits) lip.assign(smoothstep(.006, -.022, d));
        return { down, rise, n: broad, open, tone, seal, inside, lip, d, rim: none };
      };
      const shape = coarse => q => {
        const to = onto(q).toVar(), there = uv.add(q.div(size)).toVar(), n = (coarse ? quick : read)(1, there, 1).toVar(), down = float(level).toVar(), open = float(0).toVar(), rim = float(0).toVar(), tone = float(.5).toVar(), seal = float(0).toVar(), inside = float(0).toVar(), lip = float(0).toVar(), d = float(9).toVar();
        const grainy = coarse ? { x: float(.4), w: float(.3) } : read(0, there, .9, .6, .8).toVar(), frayed = to.add(n.xz.sub(.5).mul(.022)).toVar();
        if (mends) {
          const e = border.add(to.dot(way)).add(n.y.sub(.47).mul(.016)).add(grainy.x.sub(.4).mul(.005)).toVar(); inside.assign(mended(e, blur.add(.0025))); seal.assign(smoothstep(float(o.seal).mul(.35), float(o.seal).mul(n.w.add(.5)).add(blur), e.abs()).oneMinus());
          // a bead of tar over a cut that has settled
          down.assign(mix(level, lies, inside).add(smoothstep(.0, .035, e.abs()).oneMinus().mul(level).mul(.9)).sub(seal.mul(level).mul(.7)).max(0));
        }
        if (cracks) {
          const piece = net(frayed.div(o.plate)), edge = piece.edge.mul(o.plate).add(grainy.x.sub(.4).mul(.004)).max(0).toVar(); tone.assign(piece.number); open.assign(gap(edge, crackHalf).mul(some));
          rim.assign(smoothstep(.022, .0, edge.sub(n.w.mul(.008))).mul(tired)); down.addAssign(tone.mul(tone).mul(crumb).mul(worst.mul(.7).add(.3)).mul(tired).add(rim.mul(worst).mul(.004)).add(open.mul(crackDepth).mul(n.y.mul(.5).add(.75))));
          if (finer && !coarse) { const hair = gap(finer(frayed.div(small)).edge.mul(small), worst.mul(.0021)).mul(smoothstep(.0, .5, worst)).mul(o.fine).toVar(); down.addAssign(hair.mul(.004).mul(open.oneMinus())); open.assign(open.max(hair.mul(.8))); }
        }
        if (pits) If(pit.lessThan(.3), () => {
          d.assign(pit.add(to.dot(mid.mul(tall).mul(tall)).div(mid.mul(tall).length().max(.02))).add(n.x.sub(.54).mul(.12)).add(n.w.sub(.51).mul(.045)).add(grainy.x.sub(.4).mul(.012)));
          lip.assign(smoothstep(.004, -.014, d)); const floorOf = smoothstep(-.02, -.05, d), pebbles = coarse ? float(.25) : read(0, there, .36, .8, .6).w;
          down.assign(mix(down, down.mul(.25), lip).add(bowl(d)).sub(pebbles.sub(.25).mul(.011).mul(floorOf))); open.mulAssign(lip.oneMinus()); rim.mulAssign(lip.oneMinus());
        });
        return { down, n, open, rim, tone, seal, inside, lip, d };
      }, below = high ? shape(false) : plain;
      let deepest = float(level).mul(2); if (cracks) deepest = deepest.add(crackDepth.mul(1.25).add(crumb).add(.0045).mul(tired)); if (pits) deepest = deepest.add(select(pit.lessThan(.2), deepHole.add(.006), 0));
      let busy = float(0); if (cracks) busy = busy.add(tired); if (pits) busy = busy.add(step(pit, .16)); if (mends) busy = busy.add(step(border.abs(), .07));
      deepest = deepest.toVar();
      return {
        below, ...(high ? { rough: shape(true), steps: 8 } : {}), close: busy.greaterThan(0), deepest, shadeDepth: deepest.max(.003).min(.022).toVar(),
        flat(q, down) { if (mends) q.assign(down.mul(mix(level, lies, step(border, 0)))); },
        paint({ q, here, deep, color, slope, roughness }) {
          const { open, tone, seal, inside, lip, d, rim } = here, p = uv.add(q.div(size)).toVar(); if (high) moved.addAssign(onto(q));
          // (phones: on the road itself the picture the game lays there is grain enough, only the bed of a hole has stones of its own)
          const stone = high ? read(0, p, 1).toVar() : null, smooth = track.mul(o.polish).add(inside.mul(.35)).min(1).toVar(), floorOf = smoothstep(-.012, -.045, d).toVar();
          if (grains && high) {
            // stones in their binder; on the bed of a hole they lie loose and larger
            const shown = smoothstep(.1, .34, stone.w).toVar(), bump = stone.yz.sub(.5).mul(1.25).mul(shown).mul(smooth.mul(.75).oneMinus()).toVar(), tint = mix(.66, 1.3, smoothstep(.19, .79, stone.x));
            color.mulAssign(mix(one, mix(three(o.binderColor), three(o.stoneColor).mul(tint), shown.mul(smooth.mul(-.35).add(.9))), o.grain));
            const sand = read(0, p, 2.3, .38, .925).toVar(); bump.addAssign(turn(sand.yz.sub(.5), .38, -.925).mul(smooth.mul(-.5).add(.8))); color.mulAssign(sand.x.sub(.385).mul(1.1).mul(o.grain).add(1));
            slope.addAssign(bump.mul(o.grain).mul(seal.mul(.8).oneMinus())); roughness.addAssign(shown.mul(-.08).mul(o.grain));
          }
          if (cracks) {
            // tired asphalt is pale, and sand and crumbs lie along its cracks
            color.mulAssign(mix(1, tone.mul(.26).add(high ? .95 : .93), tired)); const dusty = rim.mul(smoothstep(.35, .7, broad.z)).toVar(); color.mulAssign(mix(one, three(o.dustColor), dusty.mul(.6)));
            color.mulAssign(mix(one, three(o.crackColor), open.mul(dusty.mul(.35).oneMinus())));
          }
          if (pits) {
            const bed = () => {
              const big = read(0, p, high ? .36 : .9, .8, .6).toVar(), bare = three(o.holeColor).mul(smoothstep(.15, .8, big.x).mul(.7).add(.5)).mul(smoothstep(.02, .3, big.w).mul(.45).add(.62));
              color.assign(mix(color, color.mul(.72), lip)); color.assign(mix(color, bare, floorOf)); slope.addAssign(big.yz.sub(.5).mul(.7).mul(floorOf)); roughness.addAssign(lip.mul(.06));
              // crumbs strewn round the rim
              if (high) { const crumbs = smoothstep(.3, .5, big.w).mul(smoothstep(.16, .0, d)).mul(lip.oneMinus()).mul(smoothstep(.42, .62, here.n.z)).toVar(); color.mulAssign(crumbs.mul(.35).add(1)); slope.addAssign(big.yz.sub(.5).mul(crumbs)); }
            };
            If(d.lessThan(high ? .17 : .01), bed);
          }
          if (mends) {
            if (!cut) { color.mulAssign(mix(one, mix(vec3(1.06), three(o.mendColor), smoothstep(.25, .75, fresh)), inside)); color.assign(mix(color, three(o.sealColor), seal.mul(.85).mul(lip.oneMinus()))); }
            roughness.addAssign(seal.mul(o.sealRoughness));
          }
          // paint comes off in flakes with sharp edges, first beside the cracks and where wheels run
          const chips = high ? read(1, p, 2.7, .6, -.8).toVar() : broad, bare = smoothstep(.0, .05, chips.x.mul(.5).add(chips.z.mul(.28)).add(high ? stone.x.mul(.16) : .075).add(rim.mul(.16)).add(track.mul(.05)).add(float(o.flakes).mul(.3)).sub(.72)).mul(on(o.flakes) ? high ? 1 : some : 0);
          kept.assign(open.mul(1.3).min(1).oneMinus().mul(smoothstep(.01, -.01, d).oneMinus()).mul(bare.oneMinus()));
          return { open: open.max(lip.mul(.4)), low: deep.sub(level).max(0).add(open.mul(high ? .012 : 0)) };
        },
      };
    });
    kept.assign(mix(1, kept, close.near));
    // from further off: a tint where the holes and mends are
    if (pits || (mends && !cut)) If(close.near.lessThan(1).and(pixel.lessThan(o.far[1])), () => {
      const seen = smoothstep(float(o.far[0]), float(o.far[1]), pixel).oneMinus().mul(close.near.oneMinus()); let tint = one; const edge = pixel.mul(.6).add(.01), covered = given(place.cover) ? float(place.cover).mul(1.6).clamp(0, 1).oneMinus() : 1;
      if (mends && !cut) { const inside = smoothstep(edge.negate(), edge, border).oneMinus(); tint = mix(tint, mix(vec3(1.06), three(o.mendColor), smoothstep(.25, .75, fresh)), inside); tint = mix(tint, three(o.sealColor), smoothstep(0, edge.add(o.seal), border.abs()).oneMinus().mul(float(o.seal).div(edge.add(o.seal)))); }
      if (pits) { const rim = edge.add(.05), inside = smoothstep(rim.negate(), rim, pit).oneMinus(); tint = mix(tint, three(o.holeColor).mul(.66), inside); kept.assign(kept.sub(inside.mul(seen)).max(0)); }
      close.color.mulAssign(mix(one, tint, seen.mul(covered)));
    });
    if (on(wetness) && on(o.puddle)) {
      const lowest = (low === undefined ? float(close.low) : float(low).clamp(0, 1).mul(close.near).add(close.low).min(1)).toVar();
      const { water, hem } = pond({ full: float(wetness).clamp(0, 1).toVar(), lowest, edge: float(o.puddleEdge), much: o.puddle });
      under.assign(water); close.color.mulAssign(mix(one, three(o.puddleColor), under.mul(.55).add(hem.mul(.45)))); close.slope.mulAssign(under.max(hem.mul(.75)).oneMinus());
    }
    return { ...close, water: under, road: moved, paint: kept };
  };
  return { asphaltClose };
}
