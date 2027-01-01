/* partmoor 0.61.0 weatherstate | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* One weather for everything that shows it: clouds, mist, rain, snow, wind, how wet the ground is, how much snow lies and when lightning strikes.
 * Only numbers: no three.js, no page, no clock of its own, nothing drawn and nothing heard. The names and ranges are those the other parts take, so
 * `rain.update(dt, camera, { amount: state.rain, wind: state.wind })`, `particles.wind`, `outdoor.apply({ clouds, mist })` need no sums in between.
 *
 * It is worked out in small equal steps and shown in between them, so 60 and 120 pictures a second, a slow phone and a fast computer all get the same
 * weather, and two players with the same seed and the same shared time do too.
 * Wind is told by where it COMES FROM, 0 north, 90 east, clockwise, in m/s, as in the weather report (as `weather` and the sea have it).
 *
 * The idea of one state for all, the kinds of weather and surfaces that dry each at their own pace are rewritten from AllWeatherJS
 * (https://github.com/maxliebscher/AllWeatherJS, src/weather.js, commit 4cdd9a4), MIT License, Copyright (c) 2026 Max Liebscher and AllWeatherJS
 * contributors. There the wind is told by where it goes TO; here it is not.
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"),
 * to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense,
 * and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above
 * copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS",
 * WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
 * CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE. */
const { clamp, clamp01, smoothCurve } = (() => {
// Small sums that several parts need. Not a part: no state, no three.js, no DOM, no imports. build.mjs copies what a part asks
// for into its dist/ file, where nothing else can see it. Two sums belong together here only if they give the very same bits.
// Not named like TSL nodes (smoothstep…): a part's `const { smoothstep } = TSL` would hide ours without a word.

/** x held between a and b; a NaN stays a NaN. */
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
/** x held between 0 and 1; a NaN stays a NaN. */
const clamp01 = x => Math.max(0, Math.min(1, x));
/** The smooth S between 0 and 1, for a t already known to lie there: nothing is held. */
const smoothCurve = t => t * t * (3 - 2 * t);
/** smoothCurve of x, held between 0 and 1 first. */
const smooth01 = x => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
/** 0 at a, 1 at b, smooth between and held outside; b below a runs the other way. */
const smoothBetween = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
return { clamp, clamp01, smoothCurve };
})();

/** Kinds of weather. clouds, rain, snow, thunder 0..1; mist = times the usual mist (1 = as always); windSpeed m/s. A game brings its own with `weathers`. */
const WEATHERS = {
  clear: { clouds: .05, rain: 0, snow: 0, mist: 1, thunder: 0, windSpeed: 2 },
  fair: { clouds: .4, rain: 0, snow: 0, mist: 1, thunder: 0, windSpeed: 4 },
  cloudy: { clouds: .8, rain: 0, snow: 0, mist: 1.3, thunder: 0, windSpeed: 5 },
  fog: { clouds: .6, rain: 0, snow: 0, mist: 12, thunder: 0, windSpeed: 1 },
  drizzle: { clouds: .8, rain: .2, snow: 0, mist: 2.5, thunder: 0, windSpeed: 3.5 },
  rain: { clouds: .92, rain: .7, snow: 0, mist: 2.5, thunder: 0, windSpeed: 6 },
  storm: { clouds: 1, rain: 1, snow: 0, mist: 3, thunder: 1, windSpeed: 12 },
  snow: { clouds: .88, rain: 0, snow: .8, mist: 3, thunder: 0, windSpeed: 2.5 },
};

const WEATHER_STATE_DEFAULTS = {
  weather: 'clear',         // what it starts with: a name from WEATHERS or some of its numbers
  weathers: {},             // more kinds, or others under the same names
  seed: 1,                  // whole number: the gusts and the lightning
  time: 0,                  // seconds on the clock at the start
  north: 0,                 // where north is, degrees clockwise seen from above: 0 = -Z (as in sunDirection), 90 = +X
  windFrom: 45,             // where the wind comes from when nobody says
  easeSeconds: 12,          // two thirds of the way to another weather take so long; rain, snow and thunder follow the clouds a little later
  gustFactor: 1.4,          // the strongest gust, times windSpeed, when nobody gives `gust`; 1 = an even wind
  gustSeconds: 5,           // from one gust to the next, about
  nearGround: 1,            // `wind` times this: a wind measured at 10 m is about half as strong among houses
  surfaces: {               // seconds to get two thirds wet, and two thirds dry under a clear sky (up to 2.5 times as long under clouds)
    ground: { wets: 40, dries: 300 }, cloth: { wets: 30, dries: 200 }, leaves: { wets: 12, dries: 90 },
  },
  soakedBy: .4,             // this much rain or more wets through; less leaves it damp
  settles: 120,             // seconds of full snowfall for two thirds of a white ground
  melts: 400,               // seconds until two thirds of it are gone, in the sun
  deepSnow: .1, heavySnow: 3,   // `snowDepth` (m) that hides the ground, `snowfall` (cm in an hour) that counts as snow 1
  lightningEvery: 12,       // seconds between two strokes within reach at thunder 1, on average
  lightningReach: 3000,     // metres round the observer
  onLightning: null,        // called once for every stroke: ({ id, time, x, z, strength })
};

const STEP = .25, DAY = 86400, LATE = 2;   // seconds: one step; the longest gap that is worked through; a stroke missed by more than this is not told
const AIR = ['clouds', 'rain', 'snow', 'mist', 'thunder', 'windSpeed', 'gust'], LATER = { rain: 1.35, snow: 1.35, thunder: 1.35 };
const LIMIT = { clouds: 1, rain: 1, snow: 1, thunder: 1, mist: 1000, windSpeed: 100, gust: 150, snowDepth: 100, snowfall: 1000 };
const real = Number.isFinite, turn = (a, b) => ((b - a) % 360 + 540) % 360 - 180, round360 = a => (a % 360 + 360) % 360;
const near = (v, goal, tiny) => Math.abs(goal - v) < tiny ? goal : v;
function chance(...n) { let h = 0x2545f491; for (const v of n) { h = Math.imul(h ^ v, 0x5bd1e995); h ^= h >>> 15; } h = Math.imul(h ^ h >>> 13, 0x27d4eb2d); return ((h ^ h >>> 16) >>> 0) / 4294967296; }

/** Which way the air goes, [x, z] in m/s, for a wind that comes from `from` (degrees). `north` as in WEATHER_STATE_DEFAULTS. Writes into `out`. */
function windVector(speed, from, north = 0, out = [0, 0]) { const a = (from + north) * Math.PI / 180; out[0] = 0 - Math.sin(a) * speed; out[1] = Math.cos(a) * speed; return out; }

/** How wet a surface is (0..1) `dt` seconds later. By itself: a game that only wants wet ground needs nothing else from here. */
function stepWetness(wet, dt, { rain = 0, clouds = 0, wets = 40, dries = 300, soakedBy = .4 } = {}) {
  const goal = clamp01(rain / soakedBy), slow = goal > wet ? wets : dries / (1 - .6 * clamp01(clouds));
  return near(slow > 0 ? goal + (wet - goal) * Math.exp(-dt / slow) : goal, goal, .002);
}

/** How much of the ground is white (0..1) `dt` seconds later. temperature in °C; without it snow melts whenever none is falling. By itself as well. */
function stepSnowCover(cover, dt, { snow = 0, rain = 0, clouds = 0, temperature = null, settles = 120, melts = 400 } = {}) {
  const warm = real(temperature) ? clamp(temperature / 5, 0, 3) : snow > 0 ? 0 : 1, more = snow / settles, less = warm * (1 - .6 * clamp01(clouds) + 2.5 * rain) / melts, all = more + less;
  if (!(all > 0)) return cover; const goal = more / all; return near(goal + (cover - goal) * Math.exp(-dt * all), goal, .002);
}

/**
 * @param {object} opts  WEATHER_STATE_DEFAULTS
 * @returns {{state, update(dt, at), updateTo(time, at), set(weather, {at, now}), name, save(), load(saved)}}
 *   state     always the same object, new numbers in it after every update:
 *             time, clouds, rain, snow, thunder (0..1), mist (times the usual), wind ([x, z] m/s with its gusts), windSpeed (m/s, without them), windFrom (degrees),
 *             wetness (0..1, the ground), wet ({ground, cloth, leaves}, or the game's own `surfaces`), snowCover (0..1), lightning (the last stroke, or null)
 *   update    every frame, seconds. at = {x, z, snowCover}: where the observer is, in metres, for the lightning; and the snow on the ground where something else
 *             knows it (a map, real data): it is taken as it is and nothing is worked out. Leave it away and it goes on from there
 *   updateTo  the same with the time itself: for players who share a clock (`room`). An earlier time changes nothing
 *   set       another weather: a name, or the numbers to change: those of WEATHERS, windFrom, gust (m/s, the strongest), temperature (°C), snowDepth (m, holds
 *             snowCover), snowfall (cm in an hour, becomes `snow`). Other names and missing numbers are passed over, so the values of `weather` (real weather)
 *             can be given as they are, every frame if you like. {at: time} = from that moment on, the same for every player who hears of it in time; {now: true} = without easing
 *   save      plain numbers, good for JSON; load goes on exactly there and gives false for anything else. Also for somebody who joins later
 *   lightning {id, time, x, z, strength 0..1}: the same id for the same stroke on every device, told once. Give x and z to `sound`, it knows how late thunder is
 */
function createWeatherState(opts = {}) {
  const o = { ...WEATHER_STATE_DEFAULTS, ...opts, surfaces: { ...(opts.surfaces ?? WEATHER_STATE_DEFAULTS.surfaces) } }, kinds = { ...WEATHERS, ...o.weathers }, places = Object.keys(o.surfaces);
  const ALL = [...AIR, 'windFrom', 'snowCover', ...places.map(p => 'wet.' + p)], share = Object.fromEntries(AIR.map(k => [k, o.easeSeconds > 0 ? 1 - Math.exp(-STEP / (o.easeSeconds * (LATER[k] ?? 1))) : 1]));
  let seed = o.seed | 0, time = Math.max(0, +o.time || 0), tick = Math.floor(time / STEP), name = '', plan = [], last = null, held = null;
  const goal = { ...WEATHERS.clear, windFrom: round360(o.windFrom), gust: null, temperature: null, snowDepth: null };
  const read = w => {
    const kind = typeof w === 'string' ? kinds[w] : w; if (!kind || typeof kind !== 'object') throw new Error('weatherstate: no weather called ' + w);
    const to = {}; if (typeof w === 'string') to.gust = null;   // a named weather has its own gusts
    for (const k of Object.keys(LIMIT)) if (real(kind[k])) to[k] = clamp(kind[k], 0, LIMIT[k]);
    if (real(kind.windFrom)) to.windFrom = round360(kind.windFrom); if (real(kind.temperature)) to.temperature = kind.temperature;
    if ('snowfall' in to) { to.snow = clamp01(to.snowfall / o.heavySnow); delete to.snowfall; }
    return to;
  };
  const wanted = k => k === 'gust' ? Math.max(goal.windSpeed, goal.gust ?? goal.windSpeed * o.gustFactor) : goal[k];
  const cover = () => held ?? (goal.snowDepth === null ? null : clamp01(goal.snowDepth / o.deepSnow));
  const was = {}, next = {};   // the weather at tick and at tick + 1
  const apply = (to, called, now) => { Object.assign(goal, to); name = called; if (now) for (const v of [was, next]) { for (const k of AIR) v[k] = wanted(k); v.windFrom = goal.windFrom; } };
  function step() {
    tick++; Object.assign(was, next);
    while (plan.length && plan[0].tick <= tick) { const p = plan.shift(); apply(p.to, p.name, p.now); }
    for (const k of AIR) { const g = wanted(k); next[k] = near(was[k] + (g - was[k]) * share[k], g, .005); }   // near enough is there: the last drops do not fall for minutes
    const d = turn(was.windFrom, goal.windFrom); next.windFrom = Math.abs(d) < .05 ? goal.windFrom : round360(was.windFrom + d * share.windSpeed);
    for (const p of places) next['wet.' + p] = stepWetness(was['wet.' + p], STEP, { rain: was.rain, clouds: was.clouds, soakedBy: o.soakedBy, ...o.surfaces[p] });
    next.snowCover = cover() ?? stepSnowCover(was.snowCover, STEP, { snow: was.snow, rain: was.rain, clouds: was.clouds, temperature: goal.temperature, settles: o.settles, melts: o.melts });
  }
  /** Strokes of this step after `from` and not after `to`. Each square of the map has its own, so players side by side see the same ones */
  function strike(from, to, x, z) {
    const often = was.thunder > .02 && o.lightningEvery > 0 ? was.thunder * STEP / o.lightningEvery / Math.PI : 0, size = o.lightningReach; if (!often) return;
    const found = [], cx = Math.floor(x / size), cz = Math.floor(z / size);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
      const c = n => chance(seed, tick, i, j, n); if (c(0) >= often) continue;
      const e = { id: `${tick}.${i}.${j}`, time: (tick + c(1)) * STEP, x: (i + c(2)) * size, z: (j + c(3)) * size, strength: .5 + .5 * c(4) };
      if (e.time > from && e.time <= to && Math.hypot(e.x - x, e.z - z) <= size) found.push(e);
    }
    for (const e of found.sort((a, b) => a.time - b.time)) { last = state.lightning = e; o.onLightning?.({ ...e }); }
  }
  const noise = (t, n) => { const i = Math.floor(t), a = chance(seed, i, n, 71), b = chance(seed, i + 1, n, 71); return (a + (b - a) * smoothCurve(t - i)) * 2 - 1; };
  const state = { time, clouds: 0, rain: 0, snow: 0, mist: 1, thunder: 0, wind: [0, 0], windSpeed: 0, windFrom: 0, wetness: 0, wet: {}, snowCover: 0, lightning: null };
  function show() {
    const f = clamp01(time / STEP - tick), mid = k => was[k] + (next[k] - was[k]) * f; state.time = time; state.lightning = last;
    for (const k of AIR) if (k !== 'gust') state[k] = mid(k);
    state.windFrom = round360(was.windFrom + turn(was.windFrom, next.windFrom) * f); state.snowCover = mid('snowCover'); for (const p of places) state.wet[p] = mid('wet.' + p); state.wetness = state.wet.ground ?? 0;
    const t = time / o.gustSeconds, blow = o.gustSeconds > 0 ? noise(t, 0) * .7 + noise(t * 2.3, 1) * .3 : 0;
    windVector(Math.max(0, state.windSpeed + (mid('gust') - state.windSpeed) * blow) * o.nearGround, state.windFrom, o.north, state.wind); return state;
  }
  function updateTo(to, { x = 0, z = 0, snowCover } = {}) {
    held = real(snowCover) ? clamp01(snowCover) : null; if (held !== null) was.snowCover = next.snowCover = held;
    if (!real(to) || to < time) return show();
    if (to - time > DAY) { time = to - DAY; tick = Math.floor(time / STEP); }   // after a day nothing is left of what was before
    for (;;) {
      const end = (tick + 1) * STEP; if (to - Math.min(to, end) < LATE) strike(time, Math.min(to, end), x, z);
      if (to < end) break; time = end; step();
    }
    time = to; return show();
  }
  apply(read(o.weather), typeof o.weather === 'string' ? o.weather : 'custom', true);
  for (const p of places) was['wet.' + p] = next['wet.' + p] = clamp01(goal.rain / o.soakedBy);   // it has been like this for a while
  was.snowCover = next.snowCover = cover() ?? (goal.snow > 0 ? 1 : 0); show();
  return {
    state, updateTo, update: (dt, at) => updateTo(time + (dt > 0 ? dt : 0), at), get name() { return name; },
    set(w, { at, now = false } = {}) {
      const to = read(w), called = typeof w === 'string' ? w : 'custom'; if (!real(at)) { if (Object.keys(to).length) apply(to, called, now); if (now) show(); return; }
      plan.push({ tick: Math.ceil(at / STEP), to, name: called, now }); plan.sort((a, b) => a.tick - b.tick);
    },
    save: () => JSON.parse(JSON.stringify({ v: 1, seed, time, tick, name, goal, was, next, plan, last })),
    load(s) {
      const fits = (a, keys) => a && typeof a === 'object' && keys.every(k => real(a[k]));
      if (s?.v !== 1 || ![s.seed, s.time, s.tick].every(real) || s.time < 0 || s.tick !== Math.floor(s.time / STEP) || !fits(s.was, ALL) || !fits(s.next, ALL) || !fits(s.goal, [...AIR.filter(k => k !== 'gust'), 'windFrom']) || !Array.isArray(s.plan) || !s.plan.every(p => real(p?.tick) && p.to && typeof p.to === 'object')) return false;
      const c = JSON.parse(JSON.stringify(s)); seed = c.seed | 0; time = c.time; tick = c.tick; name = String(c.name); plan = c.plan; last = c.last ?? null; held = null;
      for (const k of Object.keys(goal)) goal[k] = c.goal[k] ?? null; for (const k of ALL) { was[k] = c.was[k]; next[k] = c.next[k]; } show(); return true;
    },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { WEATHERS, WEATHER_STATE_DEFAULTS, windVector, stepWetness, stepSnowCover, createWeatherState });
P.parts.weatherstate = '0.61.0';
})();
