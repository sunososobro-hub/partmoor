/* Old concrete outdoors, worked out per pixel, no pictures: how a yard, a quay or a road of concrete has weathered, and a wall that stands in the rain
 * or by the water. In TSL, for WebGPURenderer and its WebGL 2 fallback (three.js r180 or newer). Metres everywhere.
 *   floor   stains with ragged edges and the rings they leave as they dry, white salt along them, pale worn streaks, patches, filled joints and
 *           cracks, and water standing in the same low places the stains are in
 *   wall    black streaks running down, moss and algae at the foot or the waterline, the level lines the formwork has left
 * It gives a colour to multiply with, a roughness and a slope for the normal. How to draw only: where there is concrete, its picture, how old it is and
 * how wet the weather has made it are the game's business. Every strength, colour and size is handed in; a strength of plain 0 is not in the shader at all.
 * Nothing is imported here: TSL and the noise (groundNodes of `ground`) are handed in. */
import { pairOf, seamLines, bayCrack } from './seams.js';
import { CLOSE, closeNodes } from './close.js';
import { PATINA, wallPatina } from './patina.js';

/** Somewhere to start from: middling old concrete, not the numbers of any one place. Colours: what clean white turns into, in the colour space the
 *  caller multiplies in (meant for pictures still in sRGB). Metres, unless it says otherwise. Any number may be a uniform or a node, except `quality`. */
export const CONCRETE = {
  floor: {
    quality: 'high',                                          // 'low' (phones): fewer sizes of noise in every layer
    turn: 0,                                                  // radians: which way the joints, patches and worn streaks run
    tone: .5, toneSize: 9,                                    // one part paler than the next, and fine specks
    stain: .6, stainColor: [.56, .54, .5], stainSize: 3.4, stainShare: .4,   // about what share of the floor is stained
    stainEdge: .035, stainStretch: 1,                         // how soft its edge is (.035 a clear line, .5 no line at all); so many times longer along `turn` than across, as on a floor that drains one way
    ring: .5,                                                 // the dark line a stain has dried back from
    salt: .4, saltColor: [1.24, 1.24, 1.22],                  // white crust along those edges
    worn: .5, wornColor: [1.2, 1.19, 1.15], wornSize: 7,      // rubbed pale by wheels, boats, feet; length of a streak
    patch: .6, patchColor: [1.14, 1.13, 1.1], patchEvery: 8, patchShare: .3,   // mended with newer concrete: one to a square so wide, in so many of them
    seam: .6, seamColor: [1.2, 1.18, 1.12], seamWidth: .045, seamEvery: [6, 7.5], seamGaps: .35, seamCracks: .3,   // filled joints; how much of them is missing; how many bays have a filled crack
    open: 0, gap: .012, gapColor: [.56, .49, .42],            // the joint where its filler is missing: how dark, half as wide as this, twice; the dirt in it. With `close`: the last two as in CONCRETE.close, and 1
    puddle: 1, puddleColor: [.62, .64, .66], standing: 0,     // water in the low places when it is wet; standing: this wet there even in dry weather, 0..1
    puddleEdge: .1,                                           // how soft its shore is, in parts of `wetness`
    wetDark: .4, wetRoughness: .7, waterRoughness: .08,       // all over: how much darker when soaked, roughness times this; roughness of water
    roughness: .9,                                            // of the dry concrete: hand over what the picture says
    relief: 0,                                                // depth of the joints and cracks for `slope`; .004 is plenty
  },
  wall: {
    quality: 'high',
    tone: .5, toneSize: 2.6,
    streak: .8, streakColor: [.3, .3, .29], streakWidth: .36, streakLength: 2.6, streakShare: .45,
    moss: .9, mossColor: [.6, .64, .46], mossDeep: [.3, .32, .25], mossHeight: 1.1, mossRagged: .8,   // mossDeep: nearest to the water
    form: .6, formColor: [.55, .54, .51], formHeight: 1.2, formWidth: 2.4, formLine: .018,   // one lift of the formwork, one board or panel
    wetDark: .4, wetRoughness: .75, roughness: .9, relief: 0,
    ...PATINA,                                                // the whole wall gone dark with years of damp (patina.js); only where `damp` is handed over
  },
  close: CLOSE,
};

/**
 * Call the results inside Fn(), outside any If().
 * @param {object} TSL                  three/tsl
 * @param {object} noises               groundNodes(TSL), or the { groundHash, paintLine } the shader already has
 * @returns {object}
 *   concreteFloor(place, look)         { color, roughness, slope, water }
 *     place   at       vec2, metres
 *             pixel    metres one pixel covers there (groundPlace has it). What is finer fades to its average instead of flickering. Must be given
 *             wetness  0 dry .. 1 soaked, the same number as the wet road and `weatherstate`. Left out or plain 0: nothing of it in the shader, unless `standing`
 *             low      0..1, how low the place lies, if the game knows; left out, the water stands where the stains are
 *             close    what concreteClose gave for this pixel. Left out: nothing of it in the shader
 *     look    what differs from CONCRETE.floor
 *   concreteWall(place, look)          { color, roughness, slope, moss, film }
 *     place   at       vec2: metres along the wall, metres up
 *             pixel, wetness
 *             above    metres above the water, or above the foot of a wall on land (at.y)
 *             below    metres below the upper edge, where most streaks begin (a few begin at the lines of the formwork); left out, they come and go all over
 *             damp     0..1, how damp a place the wall stands in: by the sea high, inland low. The whole wall goes dark and olive with it, most of all out of the sun
 *                      and near the water, and pale and warm in the sun and at its upper edge. Left out or plain 0: nothing of it in the shader
 *             facing   unit vector out of the wall, in the world, y up; with look.sunSide it says how much sun the wall gets. Or hand that over as
 *             sunny    0 never any sun .. 1 all day. Neither: .5. Both count only with `damp`
 *     look    what differs from CONCRETE.wall
 *   concreteClose(place, look)         the floor near the camera: grains, joints that go down, broken edges, slabs that lie a little higher or lower. Ask it first,
 *                                      then draw the picture and concreteFloor at the `at` it gives, and hand all of it to concreteFloor as `close`
 *     place   at, dx, dy, pixel        groundPlace has them; without dx and dy it works them out. Grains are millimetres: keep `at` within some 4 km of 0
 *             grit     createConcreteGrit(THREE), one for the whole game
 *             view     unit vector from the ground to the camera, y up. Left out: nothing is moved along the line of sight, and no search for it in the shader
 *             sun      unit vector to the sun. Left out: no shade in the joints. Neither is used with quality 'low'
 *     look    what differs from CONCRETE.close. What is also in CONCRETE.floor (turn, seamEvery, seamWidth, seamGaps, seamCracks, seamColor) has to be the same in both
 *     gives   { at, dx, dy, pixel: the place to go on with; near: 1 close by, 0 where it has faded out; lit: 0..1, how much of the sun gets there (multiply the
 *             sun with it, or a good part of the colour); sink: metres below the highest slab; open: 0..1, in a joint or crack; color, roughness (to add), slope, low: for concreteFloor }
 *   color: vec3 to multiply with, may be a little above 1. slope: vec2, how the surface rises per metre along at.x and at.y (0, 0 without `relief`).
 *   water: 0..1, how much is under water: a picture's own bumps should go by as much. moss: 0..1, the same for moss. film: 0..1, how much of the dark of `damp`
 */
export function concreteNodes(TSL, { groundHash, paintLine }) {
  const { float, vec2, vec3, If, mix, smoothstep, floor, fract, select } = TSL, pair = pairOf(TSL, groundHash), noise = { pair, groundHash };
  const three = v => Array.isArray(v) ? vec3(...v) : vec3(v), fade = (from, to, pixel) => smoothstep(from, to, pixel).oneMinus(), one = vec3(1), on = v => v !== 0;
  /** Noise of several sizes, each turned against the one before so that no grid shows; a size finer than the pixels is its average, 0 */
  const rough = (p, size, pixel, sizes, keep = .5) => {
    const sum = vec2(0).toVar(), q = p.div(size).toVar(), fine = pixel.div(size).toVar();
    for (let i = 0, big = 1, a = 1; i < sizes; i++, big *= 2.13, a *= keep) {
      const c = Math.cos(i * .9 + .4) * big, s = Math.sin(i * .9 + .4) * big;
      // too fine to see here: not worked out at all
      If(fine.lessThan(1.05 / big), () => { sum.addAssign(pair(vec2(q.x.mul(c).sub(q.y.mul(s)), q.x.mul(s).add(q.y.mul(c))).add(i * 19.7)).mul(a).mul(fade(.4 / big, 1.05 / big, fine))); });
    }
    return sum;
  };
  /** How a groove with its middle at 0 and so wide to each side falls and rises, per metre across */
  const groove = (off, half, depth, pixel) => {
    const t = off.abs().div(half).min(1).toVar(); return t.mul(t.oneMinus()).mul(6).mul(depth).div(half).mul(off.sign()).mul(fade(half, half.mul(3), pixel));
  };
  const damp = (color, roughness, wet, o) => { color.mulAssign(wet.mul(o.wetDark).oneMinus()); roughness.mulAssign(mix(1, float(o.wetRoughness), wet)); };

  const concreteFloor = ({ at: place, pixel: wide, wetness = 0, low, close }, look = {}) => {
    const o = { ...CONCRETE.floor, ...look }, high = o.quality !== 'low', at = vec2(place).toVar(), pixel = float(wide).max(1e-4).toVar();
    const color = vec3(1).toVar(), roughness = float(o.roughness).toVar(), slope = vec2(0).toVar(), water = float(0).toVar();
    const wet = on(wetness), stands = on(o.puddle) && (wet || on(o.standing)), stains = on(o.stain) || on(o.ring) || on(o.salt);
    const turned = on(o.turn), c = float(o.turn).cos(), s = float(o.turn).sin();
    // along and across the way things run here
    const run = turned ? vec2(at.x.mul(c).add(at.y.mul(s)), at.y.mul(c).sub(at.x.mul(s))).toVar() : at;

    if (on(o.tone)) {
      const big = rough(at, float(o.toneSize), pixel, high ? 4 : 2, .6), specks = high ? rough(at, .17, pixel, 2, .8).x : float(0);
      color.mulAssign(big.x.mul(.5).add(specks.mul(.3)).mul(o.tone).add(1));
    }

    // New concrete first: what has been spilt since lies over it
    const mended = float(0).toVar();
    if (on(o.patch)) {
      const every = float(o.patchEvery), cell = floor(run.div(every)).toVar(), pick = k => groundHash(cell.add(k));
      If(pick(301).lessThan(o.patchShare), () => {
        const half = vec2(pick(311), pick(313)).mul(.17).add(.05).mul(every).toVar(), lean = pick(317).sub(.5).mul(.16).toVar();
        const off = run.sub(cell.add(.5).mul(every)).sub(vec2(pick(331), pick(337)).sub(.5).mul(every.mul(.36))).toVar();
        off.assign(vec2(off.x.add(off.y.mul(lean)), off.y.sub(off.x.mul(lean))));
        const frayed = high ? pair(run.div(.3)).mul(.05).mul(fade(.1, .3, pixel)) : vec2(0), box = (p, h) => { const d = p.abs().sub(h); return d.x.max(d.y); };
        // two boxes of one piece of work: an L, a T or a plain square, as it comes
        const away = box(off.add(frayed), half).min(box(off.add(frayed).sub(half.mul(vec2(pick(347), pick(349)).sub(.5).mul(2.2))), half.mul(vec2(.55, .6)))).toVar();
        const soft = pixel.max(.02), inside = smoothstep(soft.negate(), soft, away).oneMinus().toVar(), age = pick(353).toVar();
        mended.assign(inside.mul(o.patch).min(1));
        // the old ones have gone darker than the floor round them
        color.assign(mix(color, mix(three(o.patchColor), three(o.patchColor).mul(.72), smoothstep(.35, 1, age)).mul(high ? pair(at.div(1.3).add(40)).x.mul(.12).add(1) : 1), mended));
        color.mulAssign(paintLine(away.abs(), .014, pixel).mul(.5).mul(o.patch).oneMinus());
      });
    }

    const seams = () => {
      const lines = seamLines(TSL, noise, run, pixel, o), { half, off, goneX, goneY, filled, thick } = lines;
      const x = paintLine(off.x.abs(), thick, pixel).mul(filled(goneX)).toVar(), y = paintLine(off.y.abs(), thick, pixel).mul(filled(goneY)).toVar(), all = x.max(y).toVar();
      if (on(o.relief)) slope.addAssign(vec2(groove(off.x, half, float(o.relief), pixel).mul(x.greaterThan(.01).select(1, 0)), groove(off.y, half, float(o.relief), pixel).mul(y.greaterThan(.01).select(1, 0))));
      if (on(o.seamCracks)) {
        const crack = bayCrack(TSL, noise, run, lines, o);
        If(crack.here.and(pixel.lessThan(.3)), () => { const { bent, open } = crack.line(); all.assign(all.max(paintLine(bent.abs(), thick.mul(.7), pixel).mul(open).mul(fade(.12, .3, pixel)))); });
      }
      // the same dark line `close` has there, as thin as it is
      const bare = on(o.open) ? paintLine(off.x.abs(), float(o.gap).add(.004), pixel).mul(filled(goneX).oneMinus()).max(paintLine(off.y.abs(), float(o.gap).add(.004), pixel).mul(filled(goneY).oneMinus())).toVar() : null;
      if (close) all.mulAssign(close.near.oneMinus());   // what fills them is drawn there
      color.assign(mix(color, three(o.seamColor), all.mul(o.seam).min(1)));
      if (bare) { if (close) bare.mulAssign(close.near.oneMinus()); color.mulAssign(mix(one, three(o.gapColor).mul(.7), bare.mul(o.open).min(1))); }
    };
    if (on(o.seam) || on(o.open)) { if (close) If(close.near.lessThan(1), seams); else seams(); }

    if (on(o.worn)) {
      const size = float(o.wornSize), bend = pair(run.div(size.mul(1.7)).add(11)).mul(size.mul(.5)).toVar(), w = run.add(bend).toVar();
      const where = pair(w.div(vec2(size, size.mul(.2))).add(23)).x.add(pair(w.div(vec2(size.mul(.43), size.mul(.07))).add(37)).y.mul(.6)).mul(fade(size.mul(.03), size.mul(.12), pixel)).toVar();
      const scratch = pair(w.div(vec2(size.mul(.2), .07)).add(51)).x.mul(fade(.025, .07, pixel)).add(high ? pair(w.div(vec2(size.mul(.07), .021))).y.mul(.7).mul(fade(.008, .021, pixel)) : 0);
      const rubbed = smoothstep(.02, .34, where.add(scratch.mul(.5))).mul(o.worn).min(1).toVar();
      color.mulAssign(mix(one, three(o.wornColor), rubbed)); roughness.mulAssign(rubbed.mul(.12).oneMinus());
    }

    // One shape for the stains, for what is left at their edges and for where water stands: a stain is a puddle that has dried
    const deep = float(0).toVar();
    if (stains || (stands && low === undefined)) {
      const size = float(o.stainSize), lie = o.stainStretch === 1 ? at : vec2(run.x.div(o.stainStretch), run.y).toVar(), bent = lie.add(pair(lie.div(size.mul(1.3)).add(5)).mul(size.mul(.5))).toVar(), two = rough(bent, size, pixel, high ? 6 : 4, .6).toVar();
      // none for a while, then many
      deep.assign(two.x.add(pair(lie.div(size.mul(5.3)).add(71)).x.mul(.5)).sub(mix(.49, -.37, float(o.stainShare))));
      const blur = pixel.div(size).mul(1.6).toVar(), seen = fade(size.mul(.1), size.mul(.5), pixel).toVar();
      if (on(o.stain)) {
        // darkest where the edge was, washed out further in, and never even
        // softer to both sides of where the clear line was: as much is stained as before
        const soft = o.stainEdge === .035 ? 0 : float(o.stainEdge).sub(.035).mul(.5), body = (soft ? smoothstep(blur.add(soft).negate(), blur.add(.035).add(soft), deep) : smoothstep(blur.negate(), blur.add(.035), deep)).mul(smoothstep(.02, .5, deep).mul(-.45).add(1)).mul(smoothstep(-.3, .3, two.y).mul(.7).add(.35));
        let amount = mix(float(o.stainShare).mul(.55), body, seen);
        if (high) {
          // drips and splashes, a hand or two wide, in some places only
          const small = rough(lie, size.mul(.16), pixel, 3, .7).toVar(), spill = smoothstep(soft ? float(.27).sub(soft.mul(.5)) : .27, soft ? float(.36).add(soft.mul(.5)) : .36, small.x.mul(.85).add(two.y.mul(.95))).mul(small.y.add(.6)).mul(fade(size.mul(.02), size.mul(.08), pixel));
          amount = amount.max(spill.mul(.8));
        }
        color.mulAssign(mix(one, three(o.stainColor), amount.mul(o.stain).mul(mended.mul(.5).oneMinus()).min(1)));
      }
      if (on(o.ring)) {
        // where it stood longest before it dried; once more a little further in
        const line = (from, width) => smoothstep(float(from).sub(blur), float(from + .006).add(blur), deep).mul(smoothstep(from + .006, float(from + width).add(blur.mul(2)), deep).oneMinus());
        const rings = high ? line(0, .05).max(line(.15, .05).mul(.35)) : line(0, .05);
        color.mulAssign(mix(one, three(o.stainColor), rings.mul(smoothstep(-.25, .15, two.y)).mul(o.ring).mul(fade(size.mul(.012), size.mul(.05), pixel)).min(1)));
      }
      if (on(o.salt)) {
        const powder = high ? pair(at.div(.13).add(9)).x.mul(.5).add(pair(at.div(.045)).y.mul(.4)).mul(fade(.03, .1, pixel)) : 0;
        const crust = smoothstep(float(-.13).sub(blur), -.02, deep).mul(smoothstep(-.01, float(.05).add(blur), deep).oneMinus()).mul(smoothstep(0, .3, two.y.add(powder).add(.05)));
        color.assign(mix(color, three(o.saltColor), crust.mul(o.salt).mul(fade(size.mul(.03), size.mul(.15), pixel)).min(1))); roughness.assign(mix(roughness, 1, crust.mul(o.salt).mul(.5).min(1)));
      }
    }

    if (close) { color.mulAssign(close.color); roughness.assign(roughness.add(close.roughness).clamp(.05, 1)); slope.assign(slope.mul(close.near.oneMinus()).add(close.slope)); }
    if (wet) damp(color, roughness, float(wetness).clamp(0, 1), o);
    if (stands) {
      // the same sum as in the tracks of a wet road: the lowest places fill first, a flat one not before .65
      // (close by, joints and broken places are low as well)
      const basin = low === undefined ? smoothstep(-.06, .42, deep) : float(low).clamp(0, 1), lowest = close ? basin.add(close.low).min(1).toVar() : basin, full = float(wetness).max(float(o.standing)).toVar();
      const shore = full.sub(lowest.oneMinus().mul(.65)).toVar(), edge = float(o.puddleEdge).add(pixel.div(float(o.stainSize)).mul(.6));
      water.assign(smoothstep(0, edge, shore).mul(smoothstep(0, .05, lowest)).mul(smoothstep(0, .1, full)).mul(o.puddle).min(1));
      // the ground drinks some of it: a dark hem round the water
      const hem = smoothstep(-.12, .02, shore).mul(smoothstep(0, .05, lowest)).mul(smoothstep(0, .1, full)).mul(o.puddle).min(1);
      color.mulAssign(mix(one, three(o.puddleColor), water.mul(.55).add(hem.mul(.45)))); roughness.assign(mix(mix(roughness, roughness.mul(o.wetRoughness), hem), float(o.waterRoughness), water));
      slope.mulAssign(water.oneMinus());
    }
    return { color, roughness, slope, water };
  };

  const concreteWall = ({ at: place, pixel: wide, wetness = 0, above, below, damp: moist = 0, sunny, facing }, look = {}) => {
    const o = { ...CONCRETE.wall, ...look }, high = o.quality !== 'low', at = vec2(place).toVar(), pixel = float(wide).max(1e-4).toVar();
    const color = vec3(1).toVar(), roughness = float(o.roughness).toVar(), slope = vec2(0).toVar(), moss = float(0).toVar(); let film = float(0);
    if (on(o.tone)) {
      const big = rough(at, float(o.toneSize), pixel, high ? 4 : 2, .6); color.mulAssign(big.x.mul(.42).mul(o.tone).add(1));
    }

    // how many lifts of the formwork up
    const lifts = on(o.form) || (on(o.streak) && high && below !== undefined) ? at.y.add(pair(vec2(at.x.div(2.1), 3)).x.mul(.02)).div(o.formHeight).toVar() : null;
    if (on(o.form)) {
      const tall = float(o.formHeight), up = lifts, line = floor(up.add(.5)).toVar(), lift = floor(up).toVar();
      const half = float(o.formLine).mul(.5).toVar(), off = up.sub(line).mul(tall).toVar(), broken = pair(vec2(at.x.div(.9), line.mul(17))).x.add(.5).toVar();
      // every second lift has its boards half a board further on
      const wideOne = float(o.formWidth), side = at.x.div(wideOne).add(groundHash(vec2(lift, 7))).toVar(), board = floor(side).toVar(), joint = side.sub(floor(side.add(.5))).mul(wideOne).toVar();
      color.mulAssign(groundHash(vec2(lift, board).add(211)).sub(.5).mul(.2).mul(o.form).mul(fade(tall.mul(.4), tall.mul(1.2), pixel)).add(1));
      const level = paintLine(off.abs(), half.mul(broken.mul(1.4).add(.5)), pixel).mul(smoothstep(.12, .4, broken)).toVar(), upright = paintLine(joint.abs(), half.mul(.6), pixel).mul(.5);
      // milk of the cement ran out under the boards: paler above the line, dirt hangs under it
      const hang = smoothstep(-.16, -.01, off).mul(smoothstep(0, .01, off).oneMinus()).mul(broken).mul(.35).mul(fade(.05, .2, pixel));
      color.mulAssign(mix(one, three(o.formColor), level.max(upright).max(hang).mul(o.form).min(1)));
      if (on(o.relief)) slope.addAssign(vec2(groove(joint, half.mul(.6), float(o.relief).mul(.5), pixel), groove(off, half, float(o.relief), pixel).mul(level.greaterThan(.01).select(1, 0))));
    }

    if (on(o.streak)) {
      // Each is a strip of its own, about as wide at its end as where it begins: it gets weaker downwards, not narrower
      const size = float(o.streakWidth), long = float(o.streakLength).max(.05), sway = pair(at.div(vec2(.7, 1.3)).add(3)).toVar(), x = at.x.add(sway.x.mul(size.mul(.2))).toVar(), seen = k => fade(size.mul(k * .3), size.mul(k * .9), pixel);
      // stretches with none at all, others where they run into one another
      const many = float(o.streakShare).add(pair(vec2(x.div(size.mul(7.3)), 5)).x.mul(1.9)).add(high ? pair(vec2(x.div(size.mul(1.9)), 9)).x.mul(.9).mul(seen(1.9)) : 0).clamp(0, 1).toVar();
      // threads in them: each ends somewhere else, and is darker or paler
      const grain = pair(vec2(x.div(size.mul(high ? .1 : .2)), at.y.div(1.7)).add(57)).mul(seen(high ? .1 : .2)).toVar(), blotch = high ? pair(vec2(x.div(size.mul(.45)), at.y.div(.42)).add(31)).x.mul(seen(.45)) : float(0);
      const clean = float(1).toVar(), from = below === undefined ? null : float(below).max(0).toVar();
      /** One to a strip of the wall, every (times streakWidth) wide, if there is one. thin, wide: half of it, in parts of that strip; rate: how many of the strips; dark: the darkest */
      const strips = (seed, every, thin, wide, rate, dark, reach, down, row = float(0)) => {
        const room = size.mul(every).toVar(), p = x.div(room).toVar(), n = floor(p).toVar(), h = groundHash(vec2(n, row.add(seed))).toVar(), often = many.mul(rate).toVar(), blurred = smoothstep(.3, .8, pixel.div(room)).toVar();
        If(h.lessThan(often).and(blurred.lessThan(1)), () => {
          const g = groundHash(vec2(n, row.add(seed + 41))).toVar(), more = k => fract(h.mul(k)).toVar(), other = k => fract(g.mul(k)).toVar(), big = more(157.31);
          const half = mix(thin, wide, big.mul(big)).mul(sway.y.mul(.5).add(1)).toVar(), soft = half.max(pixel.div(room).mul(.8)).toVar(), off = p.sub(n).sub(.5).sub(g.sub(.5).mul(half.mul(2).oneMinus().max(0))).abs().div(soft);
          const across = smoothstep(.15, 1, off).oneMinus().mul(half.div(soft)); let along;
          if (from) {
            const far = other(157.31), late = other(311.7).greaterThan(.7).toVar(), t = down.sub(select(late, other(71.3).mul(reach).mul(.2), 0)).toVar(), run = t.div(reach.mul(mix(.24, 1.3, far.mul(far.add(.5)).div(1.5)))).add(grain.y.mul(.5)).toVar();
            along = smoothstep(reach.mul(-.03), reach.mul(select(late, .16, .06)), t).mul(smoothstep(.1, 1, run).oneMinus()).mul(select(late, .75, 1));
          } else along = smoothstep(-.12, .2, pair(vec2(n.mul(3.7).add(seed), at.y.div(reach.mul(.55)))).x.add(grain.y.mul(.3)));
          const here = smoothstep(0, .25, often.sub(h)).mul(more(61.7).mul(.5).add(.5)).mul(dark);
          clean.mulAssign(across.mul(along).mul(here).mul(grain.x.add(blotch).mul(1.1).add(1)).clamp(0, 1).mul(blurred.oneMinus()).oneMinus());
        });
        // too narrow to tell apart: as dark as all of them together
        clean.mulAssign(often.mul(dark * .5 * (thin + (wide - thin) / 3)).mul(from ? smoothstep(0, 1, down.div(reach)).oneMinus() : .55).mul(blurred).oneMinus());
      };
      // from the upper edge, some from a little below it; where nobody said where that is, they come and go
      strips(101, 1.7, .16, .5, .8, .9, long, from); strips(211, .6, .14, .4, 1, 1, long, from); if (high) strips(307, .29, .16, .42, .95, .9, long, from);
      // and out of the lines of the formwork and the cracks along them, no further than the next one
      if (high && from) { const line = floor(lifts).toVar(), down = line.add(1).sub(lifts).mul(o.formHeight).toVar(); strips(401, .7, .08, .3, .5, .6, long.mul(.6).min(float(o.formHeight).mul(.77)), down, line); }
      // the edge itself is dirty too, here more than there
      if (from) clean.mulAssign(from.div(long.mul(many.mul(.22).add(.03)).mul(grain.y.mul(.6).add(sway.y.mul(.8)).add(1))).add(1).pow(-3).mul(many.mul(.6).add(.25)).oneMinus());
      color.mulAssign(mix(one, three(o.streakColor), clean.oneMinus().mul(o.streak).min(1)));
    }

    if (on(o.moss)) {
      // a film that follows the water: its upper edge is nearly level, frayed by what runs down and by single small cushions
      const tall = float(o.mossHeight), h = float(above ?? at.y).toVar(), two = rough(at, .34, pixel, high ? 4 : 2, .75).toVar(), much = float(o.mossRagged);
      const runs = pair(vec2(at.x.div(.19), at.y.div(1.7)).add(77)).x.mul(fade(.06, .2, pixel)), wave = pair(vec2(at.x.div(3.7), 5)).x.add(pair(vec2(at.x.div(1.1), 9)).x.mul(.5));
      const left = h.div(tall).oneMinus().add(wave.mul(.6).add(runs.mul(.3)).add(two.x.mul(.55)).mul(much).mul(h.div(tall).mul(.85).add(.15).clamp(0, 1.2))).toVar(), blur = pixel.div(tall);
      const grown = smoothstep(blur.negate(), float(.6).add(blur), left).mul(smoothstep(-.35, .25, two.y.add(left.mul(.9).sub(.15))).mul(.5).add(.5)).toVar(), deep = smoothstep(.5, .85, left).mul(two.y.mul(.5).add(.95)).clamp(0, 1).toVar();
      moss.assign(grown.max(smoothstep(.45, .8, left)).mul(o.moss).min(1));
      color.assign(mix(color, mix(three(o.mossColor), three(o.mossDeep), deep).mul(two.y.mul(.55).add(1)), moss));
      // by the water it stays slimy
      roughness.assign(mix(roughness, mix(.95, .5, deep), moss)); slope.mulAssign(moss.mul(.7).oneMinus());
    }

    // Over all of it, times what is there: lines and streaks stay as far apart from the wall as they were. Moss is dark already
    if (on(moist) && on(o.patina)) { const old = wallPatina(TSL, { pair, fade }, { at, pixel, above, below, damp: moist, sunny, facing }, o); film = old.film; color.mulAssign(mix(old.color, one, moss.mul(.6))); }

    if (on(wetness)) damp(color, roughness, float(wetness).clamp(0, 1), o);
    return { color, roughness, slope, moss, film };
  };
  return { concreteFloor, concreteWall, concreteClose: closeNodes(TSL, { groundHash }) };
}
