// GroundsJS, https://github.com/maxliebscher/GroundsJS
// SPDX-FileCopyrightText: 2026 Max Liebscher
// SPDX-License-Identifier: Apache-2.0
// Modified for partmoor (2027): rewritten in TSL from `field` (the wave of the furrows, how it breaks up), `offset` and `lanes` (two wheel tracks that wander) of
// src/surfaces/country.js and from what src/surfaces/cart-track.js is for, commit 8313d356eb0eb00d8fe7a4a8529641349895d24f.
// Changed: only the shape the earth lies in, worked out at the pixel, no mesh and no baked picture; the earth on it is soil.js; rows as wide apart as the game says, with flat beds and
// drills on them if wanted; they run along the field or the road; wheels push up a rim beside the track; slopes say how the ground rises.
import { SOIL, soilNodes } from './soil.js';

/** FIELD: ploughed land and beds, see fieldNodes. What is not here is as in SOIL. Metres */
export const FIELD = {
  spacing: .34, depth: .07, bed: 0,                         // from ridge to ridge; how deep the furrow between them is; 0: a wave .. .8: flat beds with a narrow ditch between them
  drills: 0, drillDepth: .03,                               // so many small furrows on every row, and how deep
  ragged: .5,                                               // how unevenly the plough went
  fade: [.008, .05], drain: 6,                             // furrows are wider than clods and may be seen from further away; they are deep: the same rain must not drown the ridges
  clods: 1, clodSize: .13, clodDepth: .04, packed: .6, craze: 0,
  ridgeColor: [1.19, 1.18, 1.17], furrowColor: [.88, .85, .83], // dry on top, damp in the furrow
};
/** TRACK: a road of sand or earth with two wheel tracks. Metres */
export const TRACK = {
  gauge: 1.5, rut: .34, rutDepth: .06, rim: .016,          // from the middle of one track to that of the other; how wide one is, how deep, and how high the earth stands beside it
  wander: .09,                                              // how far the tracks sway
  patch: .9, clods: .78, clodSize: .1, clodDepth: .026, craze: 0, fade: [.008, .05], drain: 9, clodColor: [.8, .77, .74], clodTop: [1.24, 1.23, 1.22],
  rutColor: [.9, .885, .87],
};

/**
 * Ploughed fields, beds and roads with wheel tracks near the camera: the earth of soilClose, lying in furrows or ruts. Call them like soilClose, and draw the picture of the field at the `at` they give.
 * @param {object} TSL      three/tsl
 * @param {object} noises   groundNodes(TSL), or the { groundHash } the shader already has
 * @returns {object}
 *   fieldClose(place, look)   look: what differs from FIELD and SOIL
 *   trackClose(place, look)   look: what differs from TRACK and SOIL
 *     place   as in soilClose, and
 *             run   vec2, metres: across the rows (0 on top of a ridge) and along them; for a road across it (0 in its middle) and along it. Out of the uv the picture is laid with, so that both
 *                   have their rows in the same place. Which way it lies is found out from `at` (give dx, dy where `at` is far from 0), or say it with `turn`. Left out: `at`, turned by `turn`
 *     gives   what soilClose gives, and run: the `run` to draw the picture of the field with, if one was given
 */
export function fieldNodes(TSL, noises) {
  const { vec2, vec3, float, mix, smoothstep, floor, dFdx, dFdy } = TSL, { soilClose } = soilNodes(TSL, noises), three = v => Array.isArray(v) ? vec3(...v) : vec3(v), on = v => v !== 0 && v !== undefined;
  // which way `run` lies against `at`: as an angle, both ways of the screen asked
  const lay = (place, o, given) => {
    if (place.run === undefined) return [place, o];
    const { run } = place; if (given !== undefined) return [place, o];
    const x = place.dx ?? dFdx(place.at), y = place.dy ?? dFdy(place.at), u = dFdx(run), v = dFdy(run);
    return [place, { ...o, way: vec2(x.dot(u).add(y.dot(v)), x.y.mul(u.x).sub(x.x.mul(u.y)).add(y.y.mul(v.x)).sub(y.x.mul(v.y))).normalize().toVar() }];
  };
  const moved = (place, { turn, way, quality }, close) => {
    if (place.run === undefined) return close; if (quality === 'low') return { ...close, run: place.run };   // nothing is looked for along the line of sight there
    const by = close.at.sub(place.at).toVar(), c = way ? way.x : float(turn).cos(), s = way ? way.y : float(turn).sin(); return { ...close, run: place.run.add(vec2(by.x.mul(c).add(by.y.mul(s)), by.y.mul(c).sub(by.x.mul(s)))) };
  };
  // a soft step from 0 to 1, and how steep it is there
  const ease = t => ({ up: t.mul(t).mul(float(3).sub(t.mul(2))), steep: t.mul(t.oneMinus()).mul(6) });

  const fieldClose = (place, look = {}) => {
    const o = { ...SOIL, ...FIELD, ...look }, drilled = on(o.drills), form = ({ run, high, pair, broad }) => {
      const spacing = float(o.spacing).toVar(), sway = high ? pair(vec2(run.x.div(1.9), run.y.div(2.7)).add(307)).toVar() : broad.xy.sub(.525).mul(1.3).toVar(), uneven = high ? pair(run.div(vec2(.31, .47)).add(331)).toVar() : broad.zw.sub(.525).mul(1.2).toVar();
      // the plough does not go straight, nor always as deep
      const bent = run.x.add(sway.x.mul(.1).add(uneven.x.mul(.05)).mul(o.ragged).mul(spacing.min(1))).toVar(), deep = float(o.depth).mul(sway.y.add(uneven.y.mul(.6)).mul(o.ragged).add(1).min(1.25)).toVar();
      const pitch = drilled ? spacing.div(o.drills).toVar() : null, fine = drilled ? float(o.drillDepth).mul(uneven.y.mul(.9).add(sway.y.mul(.6)).mul(o.ragged).add(1).min(1.25)).toVar() : null;
      const wave = (x, every, flat) => { const off = x.div(every), from = off.sub(floor(off.add(.5))).toVar(), t = from.abs().mul(2).sub(flat).div(float(1).sub(flat)).clamp(0, 1).toVar(), { up, steep } = ease(t); return { down: up, rise: steep.mul(from.sign()).mul(-2).div(every).div(float(1).sub(flat)) }; };
      return {
        at(q) {
          const x = bent.add(q.x).toVar(), row = wave(x, spacing, float(o.bed)), furrow = row.down.toVar(); let down = furrow.mul(deep), rise = row.rise.mul(deep);
          if (drilled) { const small = wave(x, pitch, float(0)), on = furrow.oneMinus(); down = down.add(small.down.mul(fine).mul(on)); rise = rise.add(small.rise.mul(fine).mul(on)); furrow.assign(furrow.add(small.down.mul(on).mul(.7))); }
          // what rolls down into the furrow is fine
          return { down, rise: vec2(rise, 0), soft: furrow.mul(-.45).add(1), furrow };
        },
        deepest: float(o.depth).mul(1.25).add(drilled ? float(o.drillDepth).mul(1.25) : 0),
        paint: ({ there }, strong) => mix(vec3(1), mix(three(o.ridgeColor), three(o.furrowColor), there.furrow), strong),
      };
    }, [at, l] = lay(place, o, look.turn);
    return moved(at, l, soilClose(at, l, form));
  };

  const trackClose = (place, look = {}) => {
    const o = { ...SOIL, ...TRACK, ...look }, form = ({ run, high, pair, broad }) => {
      const sway = high ? pair(vec2(3.1, run.y.div(3.7)).add(347)).toVar() : broad.xy.sub(.525).mul(.5).toVar(), uneven = high ? pair(run.div(vec2(.35, .6)).add(359)).toVar() : broad.zw.sub(.525).mul(1.2).toVar(), half = float(o.rut).mul(uneven.y.mul(.35).add(1)).mul(.5).toVar();
      const bent = run.x.add(sway.x.mul(o.wander).mul(2)).add(uneven.x.mul(.07)).add(high ? pair(run.div(vec2(.07, .09)).add(367)).x.mul(.03) : 0).toVar(), deep = float(o.rutDepth).mul(sway.y.mul(.9).add(1)).toVar(), rim = float(o.rim).mul(uneven.x.mul(1.2).add(1)).toVar(), wall = half.mul(.9).toVar();
      return {
        at(q) {
          const x = bent.add(q.x).toVar(), side = x.sign(), from = x.abs().sub(float(o.gauge).mul(.5)).toVar(), off = from.abs().toVar();
          const t = off.sub(half.sub(wall.mul(.5))).div(wall).clamp(0, 1).toVar(), { up, steep } = ease(t), out = from.sign().mul(side);
          // for phones the earth beside the track is level
          if (!high) return { down: up.oneMinus().mul(deep), rise: vec2(steep.div(wall).mul(deep).mul(out), 0), soft: up, rut: up.oneMinus() };
          const far = off.sub(half.mul(1.35)).div(half.mul(1.7)).clamp(0, 1).toVar(), fall = ease(far);
          return { down: up.oneMinus().mul(deep.add(rim)).add(fall.up.mul(rim)), rise: vec2(steep.div(wall).mul(deep.add(rim)).sub(fall.steep.div(half.mul(1.7)).mul(rim)).mul(out), 0), soft: up, rut: up.oneMinus() };
        },
        deepest: float(o.rutDepth).mul(1.45).add(float(o.rim).mul(1.6)),
        paint: ({ there }, strong) => mix(vec3(1), three(o.rutColor), there.rut.mul(strong)),
      };
    }, [at, l] = lay(place, o, look.turn);
    return moved(at, l, soilClose(at, l, form));
  };
  return { fieldClose, trackClose };
}
