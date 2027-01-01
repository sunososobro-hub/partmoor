/* partmoor 0.59.0 seawaves | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* A sea that really rises: waves out of wind and swell in the units of a weather report. Two tiers from the same numbers: whole (WebGPU compute shaders, an
 * inverse FFT) and light (a few waves, for phones and WebGL 2). Only the shape of the waves; how water looks is `water`'s. three.js comes from the game.
 * This file only passes the public names on; the code is in seawaves/. */


/* The numbers of a sea: how much of every wave there is for this wind and this swell, and how high the water stands at a place.
 * Needs no three.js: the same waves are drawn by full.js and light.js.
 *
 * Ported from web-ocean (https://github.com/Noniv/web-ocean, commit a07c7fd522ef0a897601c114f927a49d93d95520, js/wgsl/sim.js and js/main.js): JONSWAP for a
 * wind that has blown over a given distance, the Donelan-Banner spread of directions, the narrow swell, the patch sizes and how the waves are shared out over them.
 * MIT License, Copyright (c) 2026 Maksymilian Dendura (full text in NOTICE).
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"),
 * to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense,
 * and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above
 * copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS",
 * WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
 * CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE. */

/** What is used when nothing is said. Directions are where wind and waves come FROM, as in a weather report: 0 north, 90 east */
const SEA_WAVES = {
  windSpeed: 7, windFrom: 0, fetch: 90,              // m/s at 10 m height; degrees; km of open water the wind has blown over
  swellHeight: 1.8, swellPeriod: 8.8, swellFrom: 0,  // significant height in m; peak period in s; degrees
  north: [0, -1],                                    // which way north is in the game's [x, z]
  choppiness: 1,                                     // how pointed the crests are: 0 = round hills, 1 = like water, more = sharper
  foam: 1,                                           // how much white water: 0 = none
  shallowShare: .6,                                  // near the shore the sea is no higher than about this share of the depth
  shoreWidth: 15,                                    // metres from a bank (`shore`) over which the waves die out
  most: 6,                                           // metres: a wilder sea than this (significant height) is scaled down to it
  waves: 16,                                         // light: how many waves are added up
  foamArea: 205, foamCells: 512,                     // full: metres round `update`'s place in which foam stays behind, and how fine it is
  heightWaves: 1600,                                 // full: how many of the highest waves surfaceAt() adds up
  seed: 1,
};

const G = 9.81, SURFACE = 7.4e-5, TAU = Math.PI * 2, SPREAD = 48, PEAK = 3.3, SWELL_PEAK = 6;
/** full: one picture of waves covers this many metres, CELLS x CELLS points, and the whole sea repeats after LOOP seconds */
const PATCHES = [1103, 211.3, 39.7, 7.43];
const CELLS = 128;
const LOOP = 600;
const EDGE = 5;   // a patch has the waves that fit at least this many times into it; longer ones are in the patch before

/** Metres from crest to crest of a wave of that many seconds, in deep water: 1.56 x period squared */
const swellWavelength = period => G * period * period / TAU;
/** A direction of a weather report (where from, degrees, 0 north, clockwise) -> the way it travels, a unit vector [x, z] of the game */
function travelWay(from, north = SEA_WAVES.north) {
  const a = (from + 180) * Math.PI / 180, l = Math.hypot(north[0], north[1]) || 1, n = [north[0] / l, north[1] / l];   // east is to the right of north, seen from above
  return [n[0] * Math.cos(a) - n[1] * Math.sin(a), n[1] * Math.cos(a) + n[0] * Math.sin(a)];
}

const omegaOf = k => Math.sqrt(G * k + SURFACE * k * k * k), slopeOfOmega = k => (G + 3 * SURFACE * k * k) / (2 * omegaOf(k));
const wrap = a => a - TAU * Math.floor((a + Math.PI) / TAU);
/** rad/s -> 1/m, deep water */
const waveOf = w => { let k = w * w / G; for (let i = 0; i < 4; i++) k = w * w / (G + SURFACE * k * k); return k; };
function jonswap(w, peak, alpha, gamma) {
  const sigma = w <= peak ? .07 : .09, d = (w - peak) / (sigma * peak), q = (peak / w) ** 2;
  return alpha * G * G / w ** 5 * Math.exp(-1.25 * q * q) * gamma ** Math.exp(-.5 * d * d);
}
const spreadAt = ratio => ratio < .95 ? 2.61 * ratio ** 1.3 : ratio < 1.6 ? 2.28 * ratio ** -1.3 : 10 ** (-.4 + .8393 * Math.exp(-.567 * Math.log(ratio * ratio)));
const windSpread = (angle, ratio) => { const b = spreadAt(ratio); return b / (2 * Math.tanh(b * Math.PI)) / Math.cosh(Math.min(20, Math.abs(b * angle))) ** 2; };
const swellSpread = angle => Math.sqrt(SPREAD + .25) / (2 * Math.sqrt(Math.PI)) * Math.abs(Math.cos(angle / 2)) ** (2 * SPREAD);

/** Two kinds of waves, each as: how much there is at a frequency (m2 s), how it spreads, where it goes, how much in all (m2) */
function kinds(o) {
  const list = [], angle = from => { const [x, z] = travelWay(from, o.north); return Math.atan2(z, x); };
  const U = Math.max(0, o.windSpeed);
  if (U > .3 && o.fetch > 0) {
    // a wind raises the sea only so far, however wide the water is (web-ocean lets it grow on)
    const F = Math.min(o.fetch * 1000, 17036 * U * U / G), alpha = .076 * (U * U / (F * G)) ** .22, peak = 22 * (G * G / (U * F)) ** (1 / 3);
    list.push({ peak, at: w => jonswap(w, peak, alpha, PEAK), spread: (a, w) => windSpread(a, w / peak), way: angle(o.windFrom) });
  }
  if (o.swellHeight > .001 && o.swellPeriod > 0) {
    const peak = TAU / o.swellPeriod, want = o.swellHeight ** 2 / 16, shape = w => jonswap(w, peak, 1, SWELL_PEAK), alpha = want / energy(shape, peak * .4, peak * 6);
    list.push({ peak, at: w => shape(w) * alpha, spread: a => swellSpread(a), way: angle(o.swellFrom), swell: true });
  }
  return list;
}
function energy(at, from, to, steps = 400) { const q = (to / from) ** (1 / steps); let sum = 0, w = from; for (let i = 0; i < steps; i++) { const next = w * q; sum += at((w + next) / 2) * (next - w); w = next; } return sum; }

// one steady number 0..1 for a place in a list
const chance = (n, seed) => { let h = Math.imul(n + 1, 374761393) ^ Math.imul(seed + 7, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); h = Math.imul(h ^ h >>> 16, 2246822519); return ((h ^ h >>> 13) >>> 0) / 4294967296; };

/** The state of the sea that everything else is made from. `height`: significant height of all of it, `scale`: 1 unless `most` holds it down */
function seaState(o) {
  const list = kinds(o), low = Math.sqrt(G * Math.PI / PATCHES[0]), top = omegaOf(Math.PI * CELLS / PATCHES.at(-1));
  for (const one of list) one.energy = energy(one.at, low, top);
  const raw = 4 * Math.sqrt(list.reduce((s, one) => s + one.energy, 0)), scale = raw > o.most ? o.most / raw : 1;
  // how steep the waves shorter than a length are together (mean square), for lengths 1/8, 1/4, 1/2 ... 1024 m: what a pixel far away swallows
  const steep = []; for (let i = 0; i < 14; i++) { const k = TAU / (2 ** (i - 3)); steep.push(scale * scale * list.reduce((s, one) => s + energy(w => one.at(w) * waveOf(w) ** 2, Math.max(omegaOf(k), one.peak * .5), Math.max(omegaOf(k) * 1.01, 45), 160), 0)); }
  return { list, scale, height: raw * scale, steep };
}

// The waves of the four patches never change, only how high each of them is: [patch's cell, the mirrored one, kx, kz, k, angle, share of the spectrum, omega, cos, sin of the phase]
const places = new Map();
function placesOf(seed) {
  if (places.has(seed)) return places.get(seed);
  const N = CELLS, rows = [];
  PATCHES.forEach((size, c) => {
    const step = TAU / size, low = c ? step * EDGE : step * .5, high = c < PATCHES.length - 1 ? TAU * EDGE / PATCHES[c + 1] : Math.PI * N / size * .98, R = Math.min(N / 2 - 1, Math.ceil(high / step));
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const kx = x * step, kz = y * step, k = Math.hypot(kx, kz); if (k < low || k >= high) continue;
      const cell = (c * N + (y + N) % N) * N + (x + N) % N, turn = TAU * chance(cell, seed);
      rows.push(cell, (c * N + (N - y) % N) * N + (N - x) % N, kx, kz, k, Math.atan2(kz, kx), slopeOfOmega(k) / k * step * step, omegaOf(k), Math.cos(turn), Math.sin(turn));
    }
  });
  const made = Float64Array.from(rows); places.clear(); places.set(seed, made); return made;
}

const inLoop = w => Math.max(1, Math.round(w * LOOP / TAU)) * TAU / LOOP;
/** full: kx, kz, omega and 1 / k of every point of the four patches; never changes */
function patchPlaces(seed = 1) {
  const all = placesOf(seed), out = new Float32Array(CELLS * CELLS * PATCHES.length * 4);
  for (let j = 0; j < all.length; j += 10) out.set([all[j + 2], all[j + 3], inLoop(all[j + 7]), 1 / all[j + 4]], all[j] * 4);
  return out;
}
/** full: every wave of the four patches, held as what it is at time 0. `start` goes to the graphics card: h(k) and the conjugate of the mirrored one.
 *  `found` is the same as one row of WAVE numbers for each wave, the highest first, for addUp() */
function patchWaves(state, seed = 1) {
  const all = placesOf(seed), n = all.length / 10, start = new Float32Array(CELLS * CELLS * PATCHES.length * 4), sums = new Float64Array(n);
  const T = 2400, fast = T / 30;   // tables over the frequency, up to 30 rad/s: set() runs while a game is being played
  for (const one of state.list) {
    const part = new Float64Array(n), much = Float64Array.from({ length: T + 2 }, (_, i) => i ? one.at(i / fast) : 0), narrow = one.swell ? null : Float64Array.from({ length: T + 2 }, (_, i) => spreadAt(Math.max(1, i) / fast / one.peak));
    let seen = 0;
    for (let i = 0, j = 0; i < n; i++, j += 10) {
      const at = Math.min(T, all[j + 7] * fast), a = at | 0, f = at - a, e = much[a] + (much[a + 1] - much[a]) * f; if (e < 1e-15) continue;
      const turn = wrap(all[j + 5] - one.way); let share;
      if (narrow) { const b = narrow[a] + (narrow[a + 1] - narrow[a]) * f, q = Math.exp(Math.min(20, Math.abs(b * turn))), sech = 2 * q / (q * q + 1), r = Math.exp(-2 * b * Math.PI); share = b * .5 * (1 + r) / (1 - r) * sech * sech; }
      else share = Math.abs(turn) > 1.2 ? 0 : swellSpread(turn);
      part[i] = e * share * all[j + 6]; seen += part[i];
    }
    // a narrow swell falls between the points of a patch: bring it back to what it has to have
    const back = seen > 0 ? one.energy / seen : 0; for (let i = 0; i < n; i++) sums[i] += part[i] * back;
  }
  // the highest first: size and number in one number, which sorts many times faster than a list of lists.
  const keys = new Float64Array(n); let much = 0;
  for (let i = 0, j = 0; i < n; i++, j += 10) {
    if (!(sums[i] > 1e-16)) continue;
    const size = Math.sqrt(sums[i] / 2) * state.scale, cell = all[j] * 4, other = all[j + 1] * 4, re = size * all[j + 8], im = size * all[j + 9];
    start[cell] = re; start[cell + 1] = im; start[other + 2] = re; start[other + 3] = -im; keys[much++] = -(Math.round(size * 1e9) * 65536 + i);
  }
  const order = keys.subarray(0, much).sort(), found = new Float64Array(much * WAVE);
  for (let m = 0, to = 0; m < much; m++, to += WAVE) { const j = (-order[m] % 65536) * 10, cell = all[j] * 4; found[to] = all[j + 2]; found[to + 1] = all[j + 3]; found[to + 2] = inLoop(all[j + 7]); found[to + 3] = start[cell]; found[to + 4] = start[cell + 1]; found[to + 5] = 1 / all[j + 4]; }
  return { start, found };
}
const WAVE = 6;   // kx, kz, omega, real and imaginary part at time 0, 1 / k
const waveRows = list => Float64Array.from(list.flatMap(([kx, kz, w, re, im]) => [kx, kz, w, re, im, 1 / Math.hypot(kx, kz)]));
/** Mean square height (m2) of the waves from number `from` on */
const energyFrom = (rows, from = 0) => { let e = 0; for (let j = from * WAVE; j < rows.length; j += WAVE) e += 2 * (rows[j + 3] ** 2 + rows[j + 4] ** 2); return e; };

/** light: a few waves that together are as high as the whole sea: rows of WAVE numbers, a third of them for the swell. Each keeps its place in the list when the sea changes */
function fewWaves(state, count = 16, seed = 1) {
  const few = [], share = (one, n, salt) => {
    if (!one) { for (let j = 0; j < n; j++) few.push([1e-3, 0, 0, 0, 0]); return; }
    // as many waves for equal shares of energy times frequency: more of the short ones, which make the sea look rough
    const from = one.swell ? one.peak * .8 : one.peak * .7, to = one.swell ? one.peak * 1.35 : one.peak * 3.2, steps = 600, cut = []; let sum = 0, at = 0, total = 0;
    for (let i = 0; i < steps; i++) { const w = from + (to - from) * (i + .5) / steps; sum += one.at(w) * w; cut.push(sum); }
    const whole = []; for (let j = 0; j < n; j++) { const begin = at; let e = 0, mean = 0; while (at < steps - (n - 1 - j) && (at === begin || cut[at] <= sum * (j + 1) / n)) { const w = from + (to - from) * (at + .5) / steps, s = one.at(w); e += s; mean += s * w; at++; } whole.push([mean / e, e]); total += e; }
    const order = whole.map((_, j) => j).sort((a, b) => chance(a, seed + salt) - chance(b, seed + salt));
    whole.forEach(([w, e], j) => {
      // direction: the middle of an equal share of the spread, dealt out in no order
      const want = (order[j] + .5) / n, step = TAU / 720; let a = -Math.PI, got = 0; while (a < Math.PI && got < want) { got += one.spread(a, w) * step; a += step; }
      const k = waveOf(w), way = one.way + a - step / 2, size = Math.sqrt(one.energy * e / total / 2) * state.scale, turn = TAU * chance(j, seed + salt + 31);
      few.push([k * Math.cos(way), k * Math.sin(way), w, size * Math.cos(turn), size * Math.sin(turn)]);
    });
  };
  const swells = Math.max(1, Math.round(count * .33));
  share(state.list.find(k => k.swell), swells, 3); share(state.list.find(k => !k.swell), count - swells, 11);
  return waveRows(few);
}

/** Where crests turn white: below this much of the fold (1 = level water, 0 = folded over), and how quickly. Chosen so that about as much of the sea is white as is
 *  seen from ships in that wind (Monahan and O'Muircheartaigh 1980: 3.84e-6 U^3.41, a hundredth at 10 m/s). steepness: mean square slope of the waves that are drawn */
function breaking(o, steepness, more = 1) {
  const white = Math.min(.3, 3.84e-6 * Math.max(0, o.windSpeed) ** 3.41 * o.foam * more), spread = o.choppiness * Math.sqrt(steepness);
  if (!(white > 1e-7) || !(spread > 1e-4)) return [-9, 1];
  const t = Math.sqrt(-2 * Math.log(white)), z = t - (2.30753 + .27061 * t) / (1 + .99229 * t + .04481 * t * t);   // the share of a bell curve beyond z
  return [1 - z * spread, 1 / (.7 * spread)];
}
/** Mean square slope of rows of waves that are at least `shortest` metres long */
const steepnessOf = (rows, shortest = 0) => { let e = 0; for (let j = 0; j < rows.length; j += WAVE) if (Math.PI * 2 * rows[j + 5] >= shortest) e += 2 * (rows[j + 3] ** 2 + rows[j + 4] ** 2) / rows[j + 5] ** 2; return e; };

/** How much of the waves is left: 1 at sea, 0 where the water is 0 deep, at a bank and on land */
function calmShare(depth, shore, height, o) {
  const deep = depth === Infinity || depth === undefined ? 1 : Math.tanh(o.shallowShare * Math.max(0, depth) / Math.max(.05, height)), t = shore === undefined ? 1 : Math.min(1, Math.max(0, shore / o.shoreWidth));
  return deep * t * t * (3 - 2 * t);
}

/** The water at x, z: the first `most` waves of `rows` added up at a moment. The point that stands there came from somewhere else (crests are pulled together):
 *  that is looked for first, with the highest `few` of them */
function addUp(rows, x, z, time, chop, share, most = Infinity, few = 200) {
  const end = Math.min(rows.length, most * WAVE), first = Math.min(end, few * WAVE), pull = chop * share; let px = x, pz = z;
  if (pull > 0) for (let turn = 0; turn < 4; turn++) {
    let dx = 0, dz = 0;
    for (let j = 0; j < first; j += WAVE) { const kx = rows[j], kz = rows[j + 1], a = kx * px + kz * pz - rows[j + 2] * time, side = -2 * (rows[j + 3] * Math.sin(a) + rows[j + 4] * Math.cos(a)) * rows[j + 5]; dx += side * kx; dz += side * kz; }
    px += (x - px - dx * pull) * .8; pz += (z - pz - dz * pull) * .8;
  }
  let h = 0, sx = 0, sz = 0, jx = 0, jz = 0;
  for (let j = 0; j < end; j += WAVE) {
    const kx = rows[j], kz = rows[j + 1], a = kx * px + kz * pz - rows[j + 2] * time, c = Math.cos(a), s = Math.sin(a), up = 2 * (rows[j + 3] * c - rows[j + 4] * s), side = -2 * (rows[j + 3] * s + rows[j + 4] * c), l = up * rows[j + 5];
    h += up; sx += side * kx; sz += side * kz; jx -= l * kx * kx; jz -= l * kz * kz;
  }
  return { height: h * share, slope: [sx * share / Math.max(.25, 1 + jx * pull), sz * share / Math.max(.25, 1 + jz * pull)] };
}

/* The whole sea on the graphics card (WebGPU, compute shaders): every wave of four patches, 128 x 128 points each, added up with an inverse FFT once per frame,
 * and foam that stays behind where crests break. The patches repeat at lengths that do not fit into one another, so the sea does not.
 *
 * Ported to TSL from web-ocean (https://github.com/Noniv/web-ocean, js/wgsl/sim.js: SIM_EVOLVE, FFT_ROWS, FFT_COLS, FOAM_UPDATE; js/wgsl/ocean.js: how the patches
 * are read by vertices and pixels): MIT License, Copyright (c) 2026 Maksymilian Dendura, full text in NOTICE and, in short, at the top of spectrum.js. */

/** Has this three.js and this renderer what fullWaves() needs? Before r183 a level of an array of textures cannot be read (textureSampleLevel is written without the layer) */
const canRunFull = (THREE, TSL, renderer) => !!(renderer?.backend?.isWebGPUBackend && parseInt(THREE.REVISION) >= 183 && THREE.StorageArrayTexture && TSL.workgroupArray && TSL.workgroupBarrier && TSL.computeKernel);

function fullWaves(THREE, TSL, o) {
  const { Fn, If, attributeArray, instancedArray, instanceIndex, invocationLocalIndex, workgroupId, workgroupArray, workgroupBarrier, textureStore, texture, uniform, uvec2, int, uint, float, vec2, vec4, cos, sin, exp, mix, smoothstep } = TSL;
  const N = CELLS, C = PATCHES.length, BITS = Math.log2(N), HALF = N / 2, all = N * N * C;
  const time = uniform(0), chop = uniform(1);
  const places = attributeArray(patchPlaces(o.seed), 'vec4').toReadOnly(), startData = new Float32Array(all * 4), start = attributeArray(startData, 'vec4').toReadOnly();
  const A = instancedArray(all, 'vec4'), B = instancedArray(all, 'vec4');
  const made = (name, size, layers) => {
    const t = layers ? new THREE.StorageArrayTexture(size, size, layers) : new THREE.StorageTexture(size, size);
    t.name = name; t.type = THREE.HalfFloatType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = t.mipmapsAutoUpdate = true; return t;
  };
  const moved = made('seaMoved', N, C), sloped = made('seaSloped', N, C);

  const times = (a, b) => vec2(a.x.mul(b.x).sub(a.y.mul(b.y)), a.x.mul(b.y).add(a.y.mul(b.x))), timesI = a => vec2(a.y.negate(), a.x);
  // what each wave is at this moment, and two real fields packed into one complex one
  const evolve = Fn(() => {
    const at = places.element(instanceIndex).toVar(), H = start.element(instanceIndex).toVar(), turn = at.z.mul(time).toVar(), c = cos(turn).toVar(), s = sin(turn).toVar();
    const h = times(H.xy, vec2(c, s.negate())).add(times(H.zw, vec2(c, s))).toVar(), ih = timesI(h).toVar(), kx = at.x, kz = at.y, pull = chop.mul(at.w).toVar();
    A.element(instanceIndex).assign(vec4(ih.mul(pull.mul(kx)).add(timesI(ih.mul(pull.mul(kz)))), h.add(timesI(h.mul(pull.mul(kx).mul(kz).negate())))));
    B.element(instanceIndex).assign(vec4(ih.mul(kx).add(timesI(ih.mul(kz))), h.mul(pull.mul(kx).mul(kx).negate()).add(timesI(h.mul(pull.mul(kz).mul(kz).negate())))));
  })().compute([all / 64, 1, 1], [64]);

  // One row or column per group of 64: in, its bits in backward order, seven rounds of butterflies, out
  const backward = i => i.mul(0x0802).bitAnd(0x22110).bitOr(i.mul(0x8020).bitAnd(0x88440)).mul(0x10101).shiftRight(uint(16)).bitAnd(0xff).shiftRight(uint(8 - BITS));
  const transform = (place, out) => Fn(() => {
    const a = workgroupArray('vec4', N), b = workgroupArray('vec4', N), one = invocationLocalIndex.toVar(), two = one.add(HALF).toVar();
    const load = e => { const from = place(e).toVar(), to = backward(e).toVar(); a.element(to).assign(A.element(from)); b.element(to).assign(B.element(from)); };
    load(one); load(two); workgroupBarrier();
    for (let round = 0; round < BITS; round++) {
      const half = 1 << round, pos = one.bitAnd(uint(half - 1)).toVar(), i = one.shiftRight(uint(round)).shiftLeft(uint(round + 1)).add(pos).toVar(), j = i.add(uint(half)).toVar();
      const angle = float(pos).mul(Math.PI / half).toVar(), w = vec2(cos(angle), sin(angle)).toVar();
      for (const list of [a, b]) { const low = list.element(i).toVar(), high = list.element(j).toVar(), t = vec4(times(high.xy, w), times(high.zw, w)).toVar(); list.element(i).assign(low.add(t)); list.element(j).assign(low.sub(t)); }
      workgroupBarrier();
    }
    for (const e of [one, two]) out(e, a.element(e).toVar(), b.element(e).toVar());
  })().compute([N * C, 1, 1], [HALF]);
  const line = workgroupId.x, rowPlace = e => line.mul(N).add(e), columnPlace = e => line.div(N).mul(N).add(e).mul(N).add(line.mod(N));
  const rows = transform(rowPlace, (e, a, b) => { A.element(rowPlace(e)).assign(a); B.element(rowPlace(e)).assign(b); });
  const columns = transform(columnPlace, (e, a, b) => {
    const at = uvec2(line.mod(N), e), layer = int(line.div(N));
    // set on the node itself: .depth() would make another one, and the first is already in the shader
    textureStore(moved, at, vec4(a.x, a.z, a.y, a.w)).depthNode = layer; textureStore(sloped, at, b).depthNode = layer;
  });

  // Foam lies on the water of a square round the player, made where the crests of all patches together fold over, and fades in seconds
  const F = o.foamCells, fine = o.foamArea / F, foamPicture = made('seaFoam', F), foamLeft = instancedArray(F * F, 'vec2');
  // cells are counted over the whole sea and laid into the picture going round and round; only differences go to the card, so a place far from [0, 0] is as exact as any
  const corner = uniform(new THREE.Vector2()), gone = uniform(new THREE.Vector2(F, F)), step = uniform(0), fold = uniform(new THREE.Vector2(.6, 2)), cornerIn = PATCHES.map(() => uniform(new THREE.Vector2()));
  const folding = J => fold.x.sub(J).mul(fold.y).clamp(0, 1);
  const foamKernel = Fn(() => {
    const cell = vec2(float(instanceIndex.mod(F)), float(instanceIndex.div(F))), from = cell.sub(corner).add(F).mod(F).toVar(), at = from.add(.5).mul(fine).toVar();
    const jxx = float(1).toVar(), jzz = float(1).toVar(), jxz = float(0).toVar();
    for (let c = 0; c < C; c++) { const level = Math.max(0, Math.log2(fine * N / PATCHES[c])), uv = at.div(PATCHES[c]).add(cornerIn[c]).toVar(), s = texture(sloped, uv).level(level).depth(c); jxx.addAssign(s.z); jzz.addAssign(s.w); jxz.addAssign(texture(moved, uv).level(level).depth(c).w); }
    const now = folding(jxx.mul(jzz).sub(jxz.mul(jxz))).toVar(), left = foamLeft.element(instanceIndex).toVar(), was = from.add(gone).toVar();
    // the square has moved on: what was not in it before starts clean
    If(was.x.lessThan(0).or(was.y.lessThan(0)).or(was.x.greaterThanEqual(F)).or(was.y.greaterThanEqual(F)), () => { left.assign(vec2(0)); });
    const old = left.x.mul(exp(step.mul(-.22))).max(now).add(now.mul(step)).min(1.5), fresh = left.y.mul(exp(step.mul(-1.6))).max(now), next = vec2(old, fresh).toVar();
    foamLeft.element(instanceIndex).assign(next); textureStore(foamPicture, uvec2(instanceIndex.mod(F), instanceIndex.div(F)), vec4(next, 0, 1));
  })().compute([F * F / 64, 1, 1], [64]);

  // ---- for the materials. `shift`: where the game's [0, 0] lies in each patch, so that an origin that moves does not move the sea
  const foamAt = uniform(new THREE.Vector2()), foamShift = uniform(new THREE.Vector2()), shift = PATCHES.map(() => uniform(new THREE.Vector2())), uvOf = (at, c) => at.div(PATCHES[c]).add(shift[c]);
  /** In a vertex: how far the water has moved from its place of rest. `spacing`: metres between the points of the mesh; waves too short for it are left out */
  const offset = (at, spacing) => {
    const sum = vec4(0).toVar(), wide = float(spacing).max(.01).toVar();
    for (let c = 0; c < C; c++) { const level = wide.mul(N / PATCHES[c]).log2().add(.5).max(0).toVar(); sum.addAssign(texture(moved, uvOf(at, c)).level(level).depth(c).mul(level.lessThan(BITS).select(1, 0))); }
    return sum.xyz;
  };
  /** In a pixel: slopes, and how much white water there is */
  const surface = (at, share) => {
    const sum = vec4(0).toVar(); for (let c = 0; c < C; c++) sum.addAssign(texture(sloped, uvOf(at, c)).depth(c));
    sum.mulAssign(share);
    const jx = sum.z.add(1).toVar(), jz = sum.w.add(1).toVar(), slope = vec2(sum.x.div(jx.max(.25)), sum.y.div(jz.max(.25)));
    // outside the square only what breaks at this moment
    const away = at.sub(foamAt).abs().toVar(), inside = smoothstep(o.foamArea * .36, o.foamArea * .48, away.x.max(away.y)).oneMinus(), left = texture(foamPicture, at.div(o.foamArea).add(foamShift)).toVar();
    return { slope, foam: mix(folding(jx.mul(jz)).mul(.8), left.x.add(left.y.mul(.5)), inside).mul(share) };
  };
  const rest = v => v - Math.floor(v), mod = (v, n) => v - Math.floor(v / n) * n; // point 0 of a transform lies in the middle of texel 0, half a texel in
  const middle = .5 / N; let before = null, foamy = true;
  return {
    offset, surface,
    change(waves, o) { startData.set(waves.start); start.value.needsUpdate = true; chop.value = o.choppiness; fold.value.set(...breaking(o, steepnessOf(waves.found, fine * 2))); foamy = o.foam > 0; },
    update(renderer, seconds, dt, x, z, ox, oz) {
      time.value = seconds % LOOP; step.value = Math.min(.1, dt);
      PATCHES.forEach((size, c) => shift[c].value.set(rest(ox / size) + middle, rest(oz / size) + middle));
      renderer.compute([evolve, rows, columns]);
      if (!foamy) return;
      const cx = Math.round((x + ox) / fine) - F / 2, cz = Math.round((z + oz) / fine) - F / 2, far = v => Math.max(-F, Math.min(F, v));
      if (before) gone.value.set(far(cx - before[0]), far(cz - before[1])); before = [cx, cz];
      corner.value.set(mod(cx, F), mod(cz, F)); PATCHES.forEach((size, c) => cornerIn[c].value.set(rest(cx * fine / size) + middle, rest(cz * fine / size) + middle));
      foamAt.value.set(x, z); foamShift.value.set(rest(ox / o.foamArea), rest(oz / o.foamArea));
      renderer.compute(foamKernel);
    },
    dispose() { for (const t of [moved, sloped, foamPicture]) t.dispose(); for (const k of [evolve, rows, columns, foamKernel]) k.dispose(); },
  };
}

/* The same sea for phones and WebGL 2: a handful of waves added up in the vertices. No compute shaders, no textures. Crests are pointed the way
 * F. J. Gerstner described in 1802: the water goes round in circles instead of up and down. */

function lightWaves(THREE, TSL, o) {
  const { uniformArray, uniform, Loop, int, float, vec2, vec3, vec4, sin, cos, smoothstep } = TSL;
  const count = o.waves, rows = new Float64Array(count * WAVE), turns = new Float64Array(count), list = Array.from({ length: count }, () => new THREE.Vector4(1, 0, 0, 0)), waves = uniformArray(list, 'vec4'), chop = uniform(1), fold = uniform(new THREE.Vector2(.6, 2));
  let begun = false;
  return {
    rows,   // as they stand at this moment: addUp(rows, x, z, 0, …)
    /** In a vertex: { offset, slope, fold } */
    offset(at, spacing) {
      const moved = vec3(0).toVar(), slope = vec2(0).toVar(), pull = vec3(0).toVar(), wide = float(spacing).max(.01).toVar();
      Loop({ start: int(0), end: int(count), type: 'int', condition: '<' }, ({ i }) => {
        const w = waves.element(i).toVar(), k = w.xy.length().toVar(), way = w.xy.div(k).toVar(), a = w.xy.dot(at).add(w.w).toVar();
        const size = w.z.mul(smoothstep(2, 4, float(Math.PI * 2).div(k.mul(wide)))).toVar(), up = cos(a).mul(size).toVar(), side = sin(a).mul(size).negate().toVar();
        moved.addAssign(vec3(way.x.mul(side).mul(chop), up, way.y.mul(side).mul(chop))); slope.addAssign(w.xy.mul(side)); pull.subAssign(vec3(way.x.mul(w.x), way.y.mul(w.y), way.x.mul(w.y)).mul(up).mul(chop));
      });
      return { moved, slope, pull };
    },
    /** In a pixel, from what the vertex found */
    surface(slope, pull, share) {
      const jx = pull.x.mul(share).add(1).toVar(), jz = pull.y.mul(share).add(1).toVar(), jxz = pull.z.mul(share);
      return { slope: vec2(slope.x.mul(share).div(jx.max(.25)), slope.y.mul(share).div(jz.max(.25))), foam: fold.x.sub(jx.mul(jz).sub(jxz.mul(jxz))).mul(fold.y).clamp(0, 1).mul(share) };
    },
    /** x, z: the place where a change must not be seen */
    change(next, o, x, z) {
      for (let j = 0; j < count; j++) {
        const at = j * WAVE, size = Math.hypot(next[at + 3], next[at + 4]), turn = Math.atan2(next[at + 4], next[at + 3]);
        turns[j] = begun && Math.hypot(rows[at + 3], rows[at + 4]) > 0 && size > 0 ? turns[j] + (rows[at] - next[at]) * x + (rows[at + 1] - next[at + 1]) * z : turn - next[at + 2] * this.seconds;
        for (let i = 0; i < WAVE; i++) rows[at + i] = next[at + i]; list[j].set(next[at], next[at + 1], size * 2, 0);
      }
      begun = true; chop.value = o.choppiness; fold.value.set(...breaking(o, steepnessOf(rows), 3));   // nothing stays behind here, so more at a time
    },
    seconds: 0,
    update(seconds, ox, oz) {
      const gone = seconds - this.seconds; this.seconds = seconds;
      for (let j = 0; j < count; j++) {
        const at = j * WAVE, size = list[j].z / 2, turn = turns[j] = (turns[j] - rows[at + 2] * gone) % (Math.PI * 2);
        rows[at + 3] = size * Math.cos(turn); rows[at + 4] = size * Math.sin(turn); list[j].w = (turn + rows[at] * ox + rows[at + 1] * oz) % (Math.PI * 2);
      }
    },
    dispose() {},
  };
}

/* createSeaWaves: one sea out of weather numbers, whole or light, and the water's height for who swims or sails in it. */

const LIVE = ['windSpeed', 'windFrom', 'fetch', 'swellHeight', 'swellPeriod', 'swellFrom', 'choppiness', 'foam', 'most'];

/**
 * Waves that really rise, for WebGPURenderer (TSL). Only their shape: colour, mirrored sky and foam at the shore stay with `clearWaterNodes` (water), which takes
 * what comes out of here as `waves`.
 * @param {object} THREE three/webgpu, r180 or newer; r183 or newer for the whole sea
 * @param {object} TSL   three/tsl
 * @param {object} options  any of SEA_WAVES, and
 *   renderer   the renderer, initialised; needed for the whole sea
 *   tier       'auto': whole where it can run, else light. 'full', 'light'. A phone should be given 'light'. What it became is in .tier
 */
function createSeaWaves(THREE, TSL, { renderer = null, tier = 'auto', ...options } = {}) {
  const o = { ...SEA_WAVES, ...options }, can = canRunFull(THREE, TSL, renderer), full = tier !== 'light' && can;
  if (tier === 'full' && !can) console.warn('partmoor seawaves: no compute shaders here (WebGPU and three.js r183 or newer are needed), the light sea is used');
  const { Fn, float, vec2, vec3, varyingProperty, uniform, uniformArray, fwidth, smoothstep, mix, int } = TSL;
  const engine = full ? fullWaves(THREE, TSL, o) : lightWaves(THREE, TSL, o), height = uniform(1), steepList = Array(14).fill(0), steep = uniformArray(steepList, 'float');
  let state, rows, seconds = 0, left = 0, ox = 0, oz = 0, px = 0, pz = 0, changed = 0, waiting = false;
  const change = () => {
    changed = seconds; waiting = false;
    state = seaState(o); height.value = Math.max(.05, state.height); state.steep.forEach((v, i) => { steepList[i] = v; });
    if (full) { const waves = patchWaves(state, o.seed); rows = waves.found; engine.change(waves, o); left = Math.sqrt(energyFrom(rows, o.heightWaves)); }
    else { engine.change(fewWaves(state, o.waves, o.seed), o, px + ox, pz + oz); rows = engine.rows; engine.update(seconds, ox, oz); }
  };
  change();
  // the same rule as calmShare()
  const calm = (depth, shore) => {
    let share = float(1); if (depth !== undefined && depth !== Infinity) share = float(1).sub(float(2).div(float(depth).max(0).mul(o.shallowShare * 2).div(height).min(40).exp().add(1)));   // tanh, which r170 has not
    return shore === undefined ? share : share.mul(smoothstep(0, o.shoreWidth, float(shore)));
  };
  const sea = {
    tier: full ? 'full' : 'light',
    /** Change the weather while it goes on: any of LIVE. May be called every frame (weather turns slowly): the waves are worked out anew at most twice a second.
     *  What is not a number is left out, so a report with holes does no harm */
    set(next) { let is = false; for (const k of LIVE) if (Number.isFinite(next[k]) && o[k] !== next[k]) { o[k] = next[k]; is = true; } if (is) { if (Math.abs(seconds - changed) >= .5) change(); else waiting = true; } return sea; },
    get settings() { return { ...o }; },
    /** Significant height of the whole sea, metres: about the mean of the highest third of the waves, from trough to crest */
    get height() { return state.height; },
    /** How far surfaceAt() is off the picture, metres (root mean square), for the waves it leaves out */
    get heightError() { return left; },
    get seconds() { return seconds; }, set seconds(v) { seconds = v; if (!full) engine.update(seconds, ox, oz); },
    /** Once per frame, before drawing. x, z: where the player is */
    update(dt, x = 0, z = 0) { seconds += dt; px = x; pz = z; if (waiting && Math.abs(seconds - changed) >= .5) change(); if (full) engine.update(renderer, seconds, dt, x, z, ox, oz); else engine.update(seconds, ox, oz); },
    /** For a map whose [0, 0] moves: where it lies in a place that never moves */
    setOrigin(x, z) { ox = x; oz = z; if (!full) engine.update(seconds, ox, oz); },
    /** For a material. Metres, nodes or numbers:
     *   at          vec2, x and z of the vertex where the water lies at rest: from the geometry, not positionWorld (that has moved already)
     *   waterDepth  how deep the still water is there; leave it out at sea. 0 and less: the water does not move
     *   shore       metres to the nearest bank or wall; leave it out if there is none
     *   spacing     metres between neighbouring vertices there
     * Gives offset (vec3, add it to the vertex: it must be used, the rest hangs on it) and for the pixels slope (vec2), normal (vec3, y up), foam (0..1 and a little more), roughness */
    waves({ at, waterDepth, shore, spacing = .5 }) {
      const rest = varyingProperty('vec2', 'seaRest'), share = varyingProperty('float', 'seaShare'), slopes = varyingProperty('vec2', 'seaSlopes'), pulls = varyingProperty('vec3', 'seaPulls');
      const offset = Fn(() => {
        const p = vec2(at).toVar(), some = calm(waterDepth, shore).toVar(); rest.assign(p); share.assign(some); let moved;
        if (full) moved = engine.offset(p, spacing); else { const got = engine.offset(p, spacing); slopes.assign(got.slope); pulls.assign(got.pull); moved = got.moved; }
        const out = moved.mul(some).toVar();
        if (waterDepth !== undefined && waterDepth !== Infinity) { const most = float(waterDepth).max(0).mul(.9); out.y.assign(out.y.clamp(most.negate(), most)); }
        return out;
      })();
      const pixel = Fn(() => {
        const got = full ? engine.surface(rest, share) : engine.surface(slopes, pulls, share);
        // what a pixel far away swallows makes the water rougher instead (after the far water of web-ocean's ocean.js)
        const place = fwidth(rest).length().mul(3).max(.001).log2().add(3).clamp(0, 12.99).toVar(), low = int(place.floor()), lost = mix(steep.element(low), steep.element(low.add(1)), place.fract());
        return TSL.vec4(got.slope, got.foam, lost.mul(share.mul(share).add(.05)).sqrt().sqrt());
      })().toVar();
      return { offset, slope: pixel.xy, normal: vec3(pixel.x.negate(), 1, pixel.y.negate()).normalize(), foam: pixel.z, roughness: pixel.w };
    },
    /** The water at a place of the game: { height (metres above the still water), normal [x, y, z] }. `place`: { waterDepth, shore } as in waves(), numbers */
    surfaceAt(x, z, { waterDepth, shore } = {}) {
      const share = calmShare(waterDepth, shore, state.height, o); if (!(share > 0)) return { height: 0, normal: [0, 1, 0] };
      const got = full ? addUp(rows, x + ox, z + oz, seconds % LOOP, o.choppiness, share, o.heightWaves) : addUp(rows, x + ox, z + oz, 0, o.choppiness, share), most = .9 * (waterDepth ?? Infinity), [sx, sz] = got.slope, l = Math.hypot(sx, 1, sz);
      return { height: Math.max(-most, Math.min(most, got.height)), normal: [-sx / l, 1 / l, -sz / l] };
    },
    dispose() { engine.dispose(); },
  };
  return sea;
}

/** A round sheet of water to lie under the camera: small cells near by, large ones far off, no seams. Arrays for a BufferGeometry; `spacing` is the size of a cell at
 *  each vertex, for waves(). near: metres of the smallest cell, far: metres to the rim, around: cells in one turn (160 computer, 96 phone) */
function seaSheet({ near = .4, far = 4000, around = 160 } = {}) {
  const radii = []; for (let r = 0; r < far;) { r += Math.max(near, r * Math.PI * 2 / around); radii.push(Math.min(r, far)); }
  const position = new Float32Array((1 + radii.length * around) * 3), spacing = new Float32Array(1 + radii.length * around), index = []; spacing[0] = near;
  radii.forEach((r, i) => { const wide = Math.max(near, r * Math.PI * 2 / around); for (let j = 0; j < around; j++) { const at = 1 + i * around + j, a = (j + (i % 2) / 2) / around * Math.PI * 2; position[at * 3] = Math.cos(a) * r; position[at * 3 + 2] = Math.sin(a) * r; spacing[at] = wide; } });
  for (let j = 0; j < around; j++) index.push(0, 1 + (j + 1) % around, 1 + j);
  for (let i = 1; i < radii.length; i++) for (let j = 0; j < around; j++) {
    const a = 1 + (i - 1) * around + j, b = 1 + (i - 1) * around + (j + 1) % around, c = a + around, d = b + around;
    if (i % 2) index.push(a, b, c, b, d, c); else index.push(a, d, c, a, b, d);
  }
  return { position, spacing, index: new Uint32Array(index) };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { SEA_WAVES, swellWavelength, travelWay, createSeaWaves, seaSheet });
P.parts.seawaves = '0.59.0';
})();
