// GroundsJS, https://github.com/maxliebscher/GroundsJS
// SPDX-FileCopyrightText: 2026 Max Liebscher
// SPDX-License-Identifier: Apache-2.0
// Modified for partmoor (2027): rewritten in TSL from the search and the shade of `reliefGLSL` and from `gTex` of src/surfaces/base.js,
// commit 8313d356eb0eb00d8fe7a4a8529641349895d24f. Changed: one set of sums for every ground, in metres at the pixel, without a mesh that sinks and
// without end; the search goes on once more between the two sides of where it came out; it fades out with the size of a pixel; slopes say how the ground rises; another thing that lies on it can cover it; what is highest may lie above the mesh.

/**
 * What every ground close by has in common (docs/land.md「怎麼加一種新地面」). The one copy of it: concrete (close.js), soil (soil.js) and what comes after them only bring a recipe.
 * `closeUp(TSL)(place, o, recipe)`, inside Fn() and outside any If().
 *   place   at, dx, dy, pixel, grit, view, sun as in concreteClose. cover (optional): 0..1, how much of the ground something else hides (snow, a lawn, paving): there it is as if far away, and
 *           all of it gone before the ground itself is out of sight
 *   o       fade: [all of it, nothing] at these sizes of a pixel; grainSize: metres one picture of `grit` covers; turn: radians (or way: vec2, its cosine and sine, if those are known); shade: how dark the sun's shade is; drain:
 *           water, a metre lower counts for so much of `wetness`; quality: 'low' has no search and no shade
 *   recipe  (spot) => the ground at this pixel, asked once, inside the If() that leaves out what is far away. Of it:
 *     below(q)   metres below the highest the ground gets, `q` metres from the pixel (along and across `turn`), as `down`; whatever else it gives comes back in `here`.
 *                May give `rise` (vec2, along `turn`) as well, if the picture says how steep it is: then it is not asked three times to find out, and there is no shade (for 'low').
 *                It is put into the shader six times and runs up to 14 times a pixel: keep what does not change within a few centimetres out of it
 *     rough(q)   optional: the same without what is small, for the steps of the search and the shade. steps: how many of them, 8 if not given
 *     deepest    the most `down` can be: how far the search goes. shadeDepth: how deep the sun's shade is looked for
 *     lift       optional: metres the highest lies above the mesh (roots stand out of the ground they grow in). Left out: the highest lies in it
 *     close      optional: only here is it searched. flat(q, down): then, where nothing is searched, say where the line of sight meets the ground. rise(q, rise): adds to the slope there
 *     paint({ q, here, deep, rise, color, slope, roughness })   colours to multiply with, slopes and roughness to add, at `q`; gives { open: 0..1, in a gap; low: metres, how low for water }
 *   spot    at, near, pixel, blur (half a pixel), run (`at` along `turn`), along(v), back(v): into that and out of it, size, read(layer, uv, k, cos, sin): the picture, its mip already right; quickRead(): gives a cheaper read; high
 */
export function closeUp(TSL) {
  const { If, Loop, Break, vec2, vec3, float, texture, mix, smoothstep, dFdx, dFdy, select } = TSL, on = v => v !== 0, one = vec3(1);

  return ({ at: place, dx, dy, pixel: wide, grit, view, sun, cover }, o, recipe) => {
    const high = o.quality !== 'low', at = vec2(place).toVar(), pixel = float(wide).max(1e-4).toVar();
    const gx = vec2(dx ?? dFdx(at)).toVar(), gy = vec2(dy ?? dFdy(at)).toVar(), turned = o.way !== undefined || on(o.turn), c = (o.way ? o.way.x : float(o.turn).cos()).toVar(), s = (o.way ? o.way.y : float(o.turn).sin()).toVar();
    const along = v => turned ? vec2(v.x.mul(c).add(v.y.mul(s)), v.y.mul(c).sub(v.x.mul(s))) : v, back = v => turned ? vec2(v.x.mul(c).sub(v.y.mul(s)), v.y.mul(c).add(v.x.mul(s))) : v;
    const clear = smoothstep(float(o.fade[0]), float(o.fade[1]), pixel).oneMinus(), near = (cover === undefined ? clear : clear.mul(float(cover).mul(1.6).clamp(0, 1).oneMinus())).toVar();
    const moved = vec2(0).toVar(), color = vec3(1).toVar(), roughness = float(0).toVar(), slope = vec2(0).toVar(), sink = float(0).toVar(), low = float(0).toVar(), lit = float(1).toVar(), open = float(0).toVar();
    // one picture, two layers: 0 stones (how pale, slope x, slope y, height), 1 four soft noises. The second one of a pair is turned, so that no repeat shows
    const size = float(o.grainSize), tx = gx.div(size).toVar(), ty = gy.div(size).toVar(), turn = (v, a, b) => vec2(v.x.mul(a).add(v.y.mul(b)), v.y.mul(a).sub(v.x.mul(b)));
    const read = (layer, uv, k, a = 1, b = 0) => texture(grit, a === 1 ? uv.mul(k) : turn(uv, a, b).mul(k)).depth(layer).grad(a === 1 ? tx.mul(k) : turn(tx, a, b).mul(k), a === 1 ? ty.mul(k) : turn(ty, a, b).mul(k));

    // the same for phones: one look, a little softer where it is seen aslant
    const quickRead = () => { const mip = tx.dot(tx).max(ty.dot(ty)).max(1e-12).log2().mul(.5).add(Math.log2(grit.image.width) - .5).toVar(); return (layer, uv, k, a = 1, b = 0) => texture(grit, a === 1 ? uv.mul(k) : turn(uv, a, b).mul(k)).depth(layer).level(mip.add(float(k).log2()).max(0)); };

    If(near.greaterThan(0), () => {
      const run = along(at).toVar(), ground = recipe({ at, run, near, pixel, along, back, turn, size, read, quickRead, high }), { below, rough = below, steps = 8, close, shadeDepth, lift } = ground;
      const where = (yes, no) => { if (close === undefined) yes(); else { const i = If(close, yes); if (no) i.Else(no); } };
      const q = vec2(0).toVar(), deepest = float(ground.deepest).toVar();
      if (high && view !== undefined) {
        // along the line of sight down to where it meets the ground
        const v = vec3(view).toVar(), down = along(v.xz).negate().div(v.y.max(.25)).mul(near).toVar(), into = h => down.mul(lift === undefined ? h : h.sub(lift));
        where(() => {
          const last = float(0).toVar(), was = float(0).toVar();
          Loop(steps, ({ i }) => {
            const h = float(i).add(1).div(steps).mul(deepest).toVar(), d = rough(into(h)).down.toVar();
            If(d.lessThanEqual(h), () => { const a = h.sub(d), b = was.sub(last); const at = h.sub(a.div(a.add(b).max(1e-5)).mul(deepest.div(steps))).toVar(), d2 = below(into(at)).down.toVar();
              // once more, between the two sides of where that came out: without it the walls of a joint show steps
              const under = d2.lessThanEqual(at), top = select(under, at, h).toVar(), over = select(under, at.sub(d2), a).toVar();
              const low = select(under, last, at).toVar(), miss = select(under, b, d2.sub(at)).toVar();
              q.assign(into(top.sub(over.div(over.add(miss).max(1e-5)).mul(top.sub(low))))); Break(); });
            last.assign(h); was.assign(d); q.assign(into(h));
          });
        }, () => ground.flat?.(q, down));
      }
      const here = below(q), rise = vec2(0).toVar(), deep = here.down.toVar(), e = pixel.mul(.6).max(.0012).toVar();
      if (here.rise) rise.assign(here.rise); else where(() => {
        rise.assign(vec2(deep.sub(below(q.add(vec2(e, 0))).down), deep.sub(below(q.add(vec2(0, e))).down)).div(e)); rise.mulAssign(float(1.1).div(rise.length().max(1e-4)).min(1));
        if (high && sun !== undefined) {
          const l = vec3(sun).toVar(), to = along(l.xz).div(l.y.max(.2)).toVar(), hides = float(0).toVar();
          Loop(3, ({ i }) => { const u = float(i).add(1).div(3).mul(deep.min(shadeDepth)).toVar(); hides.assign(hides.max(deep.sub(u).sub(rough(q.add(to.mul(u))).down))); });
          lit.assign(smoothstep(0, shadeDepth.mul(.22), hides).mul(o.shade).oneMinus());
        }
      });
      ground.rise?.(q, rise);

      moved.assign(back(q)); const made = ground.paint({ q, moved, here, deep, rise, color, slope, roughness });
      slope.addAssign(back(rise)); open.assign(made.open); sink.assign(lift === undefined ? deep : deep.sub(lift)); low.assign(made.low.mul(o.drain).mul(near).clamp(0, 1));
      color.assign(mix(one, color, near)); slope.mulAssign(near); roughness.mulAssign(near); sink.mulAssign(near); lit.assign(mix(1, lit, near));
    });
    return { at: at.add(moved), dx: gx, dy: gy, pixel, near, color, roughness, slope, sink, low, lit, open };
  };
}
