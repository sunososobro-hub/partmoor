// clearWaterNodes as it was in 0.35.0, word for word: without the inputs added later, today's must draw the same picture (clearwater-scene.mjs)
/* Clear water for WebGPURenderer (TSL): dark and blue where it is deep, green and light along the bank, the sky in it, crests that catch the sun
 * and torn strands of foam, all carried by the current. For the many separate pieces of water of a map: no mirror camera, no second drawing.
 *
 * Ported from Cozywater 0.4.4 (https://github.com/LeanEntropy/cozywater): the ripple picture, the ripple layers that form anew, the wind patches,
 * depth colours, reflection and foam lace. MIT License, Copyright (c) 2026 Ohad Barzilay (Civax) (full text in NOTICE).
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"),
 * to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense,
 * and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above
 * copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS",
 * WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
 * CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE. */

/** What is used when nothing is said. Colours are handed back in the space they come in */
export const CLEAR_WATER = {
  speed: .8, slopeSpeed: 4.6,           // metres per second on level water, and how much more per unit of `slope`
  drift: [.22, .12],                    // metres per second that ripples travel by themselves, with the wind
  sizes: [13, 4.1, 1.3],                // metres one ripple picture covers: long waves, wavelets, fine ones
  heights: [.10, .15, .10],             // how steep each of them is
  periods: [4.6, 2.8, 1.6],             // seconds after which each forms anew
  shallow: '#6b9c8c', middle: '#1f4f5e', deep: '#12313f', foam: '#e6efee',
  shelf: 2.6, depthAt: 13,              // metres from the bank where the green ends, and where the water is as dark as it gets
  reflection: 1, hill: '#2c3a34', bank: .1,   // share of the mirrored sky; colour and height (0..1) of the far bank in it. bank 0 = open sea
  calm: .45,                            // share of the water that lies smooth between the patches of wind
  strands: 1, strandSize: 17,           // white lines on the water, and metres one picture of them covers
  roughness: .1, foamRoughness: .8,
};

/** The picture clearWaterNodes reads, repeats without a seam. Red and green = slope of crested waves, .5 = level; blue and alpha = two smooth noises. size x size x 4 bytes */
export function rippleNoise(size = 256) {
  const N = size, fract = v => v - Math.floor(v);
  const field = (px, py, salt) => {
    const g = Array.from({ length: px * py }, (_, i) => { const x = i + 1, y = salt * 131 + 7; return [fract(Math.sin(x * 127.1 + y * 311.7 + salt * 17.3) * 43758.5453) * 2 - 1, fract(Math.sin(x * 269.5 + y * 183.3 + salt * 91.7) * 43758.5453) * 2 - 1]; });
    const at = (x, y) => g[(y % py) * px + x % px], bend = t => t * t * t * (t * (t * 6 - 15) + 10);
    return (u, v) => {
      const x = u * px, y = v * py, i = Math.floor(x), j = Math.floor(y), s = x - i, t = y - j, a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
      const A = a[0] * s + a[1] * t, B = b[0] * (s - 1) + b[1] * t, C = c[0] * s + c[1] * (t - 1), D = d[0] * (s - 1) + d[1] * (t - 1), p = bend(s), q = bend(t);
      return A + p * (B - A) + q * (C - A) + p * q * (A - B - C + D);
    };
  };
  // longer across the wind than along it, the middle one folded into ridges: pointed crests catch the sun
  const low = field(5, 8, 1), mid = field(9, 15, 2), high = field(19, 28, 3), H = new Float32Array(N * N), one = field(4, 4, 4), two = field(6, 6, 5), one2 = field(9, 9, 6), two2 = field(13, 13, 7);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = (x + .5) / N, v = (y + .5) / N; H[y * N + x] = low(u, v) + .55 * (.5 - Math.abs(mid(u, v)) * 1.6) + .3 * high(u, v); }
  const at = (x, y) => H[(y + N) % N * N + (x + N) % N], byte = v => Math.round(Math.max(0, Math.min(1, v)) * 255), out = new Uint8Array(N * N * 4); let sum = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) sum += (at(x + 1, y) - at(x - 1, y)) ** 2 + (at(x, y + 1) - at(x, y - 1)) ** 2;
  const scale = 1 / (6 * Math.sqrt(sum / (2 * N * N)));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = (x + .5) / N, v = (y + .5) / N;
    out.set([byte((at(x + 1, y) - at(x - 1, y)) * scale + .5), byte((at(x, y + 1) - at(x, y - 1)) * scale + .5), byte(one(u, v) * .9 + one2(u, v) * .14 + .5), byte(two(u, v) * .8 + two2(u, v) * .3 + .5)], (y * N + x) * 4); }
  return out;
}

/**
 * Call the results inside Fn(). Colours and single numbers of `look` may also be TSL nodes (uniforms).
 * @param {object} TSL   three/tsl (r180 or newer)
 * @returns {object}
 *   surface(input, look)   { color, light, roughness, normal, foam }
 *     color                what the light falls on; hand it to a lit material
 *     light                the mirrored sky, linear: add it to what the material gives off (emissive)
 *     input.picture        repeating texture of rippleNoise, with mipmaps
 *          .at .time       metres (world x and z, shifted as the game likes) and seconds
 *          .toEye          vec3 from the water to the camera, metres
 *          .sky            { horizon, zenith }: linear colours. Leave it out and light is 0
 *          .flow .slope    which way the water runs, 0 still to .5 and more fully running; how steeply it runs down
 *          .shore          metres to the bank; below 0 is land and is discarded unless clip is false. Leave it out far from banks (1000)
 *          .strength       how high the waves stand (1)
 */
export function clearWaterNodes(TSL) {
  const { float, vec2, vec3, mix, smoothstep, texture, floor, fract, exp, reflect, fwidth, Discard } = TSL;
  const tint = c => Array.isArray(c) ? vec3(...c) : typeof c === 'string' ? vec3(...[1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255)) : vec3(c), pair = v => Array.isArray(v) ? vec2(...v) : vec2(v);

  // One layer of ripples: runs at a speed of its own, is carried by the current, and forms anew from two halves that take turns, or the bends of a river would pull it apart
  const layer = (picture, at, time, stream, own, size, period, salt) => {
    const clock = time.div(period).add(salt).toVar(), base = at.sub(own.mul(time)).toVar();
    const half = by => { const c = clock.add(by).toVar(); return texture(picture, base.sub(stream.mul(fract(c).sub(.5).mul(period))).div(size).add(floor(c).mul(vec2(.618, .414)).add(salt + by).fract())); };
    const turn = fract(clock).mul(2).sub(1).abs().toVar();
    // two on top of each other are paler than one
    return { a: half(0).toVar(), b: half(.5).toVar(), turn, even: turn.mul(turn).add(turn.oneMinus().mul(turn.oneMinus())).sqrt() };
  };
  const slopes = l => mix(l.a.xy, l.b.xy, l.turn).mul(2).sub(1).div(l.even);

  const surface = ({ picture, at, time, toEye, sky, strength = 1, flow = [0, 0], slope = 0, shore = 1000, clip = true }, look = {}) => {
    const o = { ...CLEAR_WATER, ...look }, p = vec2(at).toVar(), t = float(time), bank = float(shore).toVar(), steep = float(slope).max(0).toVar(), run = pair(flow).toVar();
    if (clip) Discard(bank.lessThan(0));
    const pixel = fwidth(p).length().toVar(), way = vec3(toEye), away = way.length().toVar(), V = way.div(away.max(.01)).toVar();
    const strongest = run.length().toVar(), current = smoothstep(.03, .5, strongest).toVar();
    // slower along the bank
    const stream = run.div(strongest.max(.001)).mul(current).mul(steep.mul(o.slopeSpeed).add(o.speed)).mul(mix(.35, 1, smoothstep(-.5, 5, bank))).toVar();
    const own = pair(o.drift).toVar(), rotate = v => vec2(v.dot(vec2(.8, -.6)), v.dot(vec2(.6, .8))), back = v => vec2(v.dot(vec2(.8, .6)), v.dot(vec2(-.6, .8)));
    const long = slopes(layer(picture, p, t, stream, own, float(o.sizes[0]), o.periods[0], .11));
    const small = back(slopes(layer(picture, rotate(p), t, rotate(stream), rotate(own).mul(-1.6), float(o.sizes[1]), o.periods[1], .37)));
    const fine = slopes(layer(picture, p, t, stream, vec2(own.y, own.x.negate()).mul(1.3), float(o.sizes[2]), o.periods[2], .73));
    // patches of wind: between them the water lies smooth. Lots of white water leaves none
    const patch = texture(picture, p.sub(own.add(stream.mul(.4)).mul(t)).div(vec2(97, 61))).toVar();
    const windy = smoothstep(float(o.calm).sub(.14), float(o.calm).add(.2), patch.z.mul(.62).add(patch.w.mul(.38))).max(smoothstep(.05, .3, steep)).toVar();
    const lee = smoothstep(-.3, 3.5, bank).mul(.65).add(.35);
    const [h0, h1, h2] = o.heights;
    const tilt = long.mul(h0).add(small.mul(mix(float(h1).mul(.4), h1, windy))).add(fine.mul(mix(float(h2).mul(.15), h2, windy))).mul(lee).mul(steep.mul(1.6).add(1).min(2)).mul(strength).toVar();
    const normal = vec3(tilt.x.negate(), 1, tilt.y.negate()).normalize().toVar();

    // green over the shelf, blue where it drops away, darker again further out. The edge between them wanders
    const wander = patch.w.sub(.5).mul(6).toVar(), out = bank.add(wander.mul(smoothstep(0, 4, bank))).toVar();
    const shelf = exp(out.max(0).div(o.shelf).negate()), depth = smoothstep(float(o.shelf), float(o.depthAt), out);
    const facing = normal.xz.dot(V.xz.div(V.xz.length().max(.01)));
    const water = mix(mix(tint(o.middle), tint(o.deep), depth), tint(o.shallow), shelf)
      // light comes through the side of a wave that leans to the eye
      .mul(facing.mul(2.2).clamp(-.45, .6).add(1)).toVar();

    // White lines along one height of a slow noise: long arcs, open, torn into pieces. They are carried along, and form anew
    const lines = layer(picture, p, t, stream, own.mul(.3), float(o.strandSize), 7, .53);
    const width = smoothstep(.02, .5, pixel).mul(.05).add(.012);
    const arc = s => smoothstep(0, width, s.z.sub(.5).add(small.x.mul(.012)).abs()).oneMinus();
    const torn = smoothstep(.25, .85, fine.x.add(small.y).mul(.55).add(.5)).toVar(), piece = s => smoothstep(.56, .68, s.w);
    const arcs = mix(arc(lines.a).mul(piece(lines.a)), arc(lines.b).mul(piece(lines.b)), lines.turn).mul(torn).mul(smoothstep(15, 110, away).oneMinus()).mul(.7).mul(o.strands).mul(mix(.35, 1, current));
    // a ragged line that comes and goes along the bank, and white water where it is steep
    const lap = patch.z.mul(1.6).add(t.mul(.5)).add(small.x.mul(.4)).sin().mul(.14).add(.26);
    const edge = smoothstep(lap.mul(.5), lap, bank.sub(small.y.mul(.25))).oneMinus().mul(torn.mul(.75).add(.12)).mul(.65);
    const rapid = smoothstep(.12, .8, steep).mul(current).toVar(), wild = smoothstep(mix(1.02, .3, rapid), mix(1.3, .75, rapid), small.length().mul(.6).add(long.length().mul(.5))).mul(rapid.min(.25).mul(4)).mul(.85);
    const foam = arcs.max(edge).max(wild).clamp(0, 1).toVar();

    // Schlick, with the ripples too small to be seen taken in: far away they turn the mirror towards the eye
    const unseen = smoothstep(.05, 1.2, pixel).mul(.11).add(.02);
    const mirror = normal.dot(V).max(0).add(unseen).min(1).oneMinus().pow(5).mul(.98).add(.02).mul(o.reflection).clamp(0, 1).mul(foam.oneMinus()).toVar();
    let light = vec3(0);
    if (sky) {
      const R = reflect(V.negate(), normal), up = R.y.abs().toVar(), air = mix(vec3(sky.horizon), vec3(sky.zenith), up.pow(.55));
      // a dark far bank below the sky, or a river far off is one pale sheet
      const hill = smoothstep(0, float(o.bank).add(.02), up.add(tilt.x.mul(.3))).oneMinus().mul(smoothstep(0, .02, float(o.bank)));
      light = mix(air, tint(o.hill).mul(vec3(sky.horizon)), hill.mul(.8)).mul(mirror);
    }
    return {
      color: mix(water.mul(mirror.oneMinus()), tint(o.foam), foam), light, normal, foam,
      // ripples that a pixel swallows would leave a glaring sheet under the sun
      roughness: mix(float(o.roughness).add(smoothstep(.03, .8, pixel).mul(.2)), o.foamRoughness, foam),
    };
  };
  return { surface };
}
