// The picture of `detail`. Every kind is a height worked out from noise that repeats without a seam; what is stored comes out of that height.

const wrap = (i, n) => ((i % n) + n) % n, ease = t => t * t * t * (t * (t * 6 - 15) + 10), step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// even numbers 0..1 out of a place and a salt
function dice(i, j, salt) { let h = Math.imul(i + 1, 73856093) ^ Math.imul(j + 1, 19349663) ^ Math.imul(salt + 1, 83492791); h = Math.imul(h ^ (h >>> 13), 1274126177); h = Math.imul(h ^ (h >>> 16), 747796405); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; }

/** Soft bumps, `across` by `up` of them in the picture. u, v: 0..1 and beyond; gives 0..1 */
function bumps(across, up, salt) {
  const grid = new Float32Array(across * up); for (let j = 0; j < up; j++) for (let i = 0; i < across; i++) grid[j * across + i] = dice(i, j, salt);
  return (u, v) => {
    const x = u * across, y = v * up, i = Math.floor(x), j = Math.floor(y), a = ease(x - i), b = ease(y - j), l = wrap(i, across), r = wrap(i + 1, across), t = wrap(j, up) * across, d = wrap(j + 1, up) * across;
    return (grid[t + l] * (1 - a) + grid[t + r] * a) * (1 - b) + (grid[d + l] * (1 - a) + grid[d + r] * a) * b;
  };
}
/** Cells round scattered points, `across` by `up` of them: [how far to the nearest point, how far from the edge to the next cell], in cells */
function cells(across, up, salt) {
  const px = new Float32Array(across * up), py = new Float32Array(across * up); for (let j = 0; j < up; j++) for (let i = 0; i < across; i++) { px[j * across + i] = dice(i, j, salt); py[j * across + i] = dice(i, j, salt + 1); }
  const out = [0, 0];
  return (u, v) => {
    const x = u * across, y = v * up, i = Math.floor(x), j = Math.floor(y); let one = 9, two = 9;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const k = wrap(j + b, up) * across + wrap(i + a, across), dx = i + a + px[k] - x, dy = j + b + py[k] - y, d = Math.sqrt(dx * dx + dy * dy); if (d < one) { two = one; one = d; } else if (d < two) two = d; }
    out[0] = one; out[1] = two - one; return out;
  };
}

/* Each kind: salt => (u, v) => [height 0..1, lighter or darker than its height says]. u runs across the grain, v along it.
 * steep: how steep it is on average. tone: how much its light and dark differ */
const MAKERS = {
  // ridges and furrows that run up the trunk and split and join, flakes cracked across, fibres
  bark: { steep: .36, tone: .2, make(s) {
    const bend = bumps(7, 3, s), bend2 = bumps(23, 11, s + 1), bend3 = bumps(61, 29, s + 9), plate = cells(15, 3, s + 2), flake = cells(21, 17, s + 4), fibre = bumps(97, 13, s + 6), fine = bumps(191, 53, s + 7), lump = bumps(31, 19, s + 8), dust = bumps(173, 149, s + 11);
    return (u, v) => {
      const x = u + (bend(u, v) - .5) * .09 + (bend2(u, v) - .5) * .035 + (bend3(u, v) - .5) * .014, y = v + (bend2(v, u) - .5) * .1, wide = .12 + .4 * lump(v, u), furrow = step(0, wide, plate(x, y)[1]), [, edge] = flake(x, y), crack = step(0, .16, edge), f = fibre(x, v), g = fine(x, v);
      const d = dust(u, v); return [furrow * (.3 + .3 * lump(u, v) + .05 * crack) + .24 * f + .17 * g + .16 * d, .4 * (f - .5) + .35 * (g - .5) + .25 * (d - .5) + .12 * (lump(u, v) - .5)];
    };
  } },
  // long lines, a little bent, and short open pores
  wood: { steep: .16, tone: .15, make(s) {
    const bend = bumps(4, 2, s), ring = bumps(26, 1, s + 1), line = bumps(83, 2, s + 2), fine = bumps(197, 5, s + 3), pore = cells(71, 7, s + 4), some = bumps(9, 5, s + 6);
    return (u, v) => { const x = u + (bend(u, v) - .5) * .09, hole = 1 - step(.1, .34, pore(x, v)[0]), deep = hole * step(.35, .7, some(u, v)); return [.3 * ring(x, v) + .34 * line(x, v) + .3 * fine(x, v) + .2 * (1 - deep), .5 * (line(x, v) - .5) - .35 * deep]; };
  } },
  // broken faces, grains of other minerals, pits, a few faint cracks
  stone: { steep: .3, tone: .16, make(s) {
    const a = bumps(9, 9, s), b = bumps(21, 21, s + 1), c = bumps(47, 47, s + 2), d = bumps(103, 103, s + 3), e = bumps(211, 211, s + 4), face = cells(13, 13, s + 5), pit = cells(41, 41, s + 7), crack = cells(4, 4, s + 9), grain = cells(67, 67, s + 11);
    return (u, v) => {
      const x = u + (b(u, v) - .5) * .05 + (a(u, v) - .5) * .09, y = v + (b(v, u) - .5) * .05 + (a(v, u) - .5) * .09, hair = 1 - step(0, .05, crack(x, y)[1]), hole = (1 - step(.1, .42, pit(u, v)[0])) * step(.5, .75, a(v + .3, u)), f = face(x, y)[0];
      return [.2 * a(u, v) + .2 * b(u, v) + .2 * (1 - Math.min(1, f)) + .2 * c(u, v) + .15 * d(u, v) + .12 * e(u, v) - .06 * hole - .035 * hair, .55 * (d(u, v) - .5) + .35 * (step(.25, .5, grain(u, v)[0]) - .6)];
    };
  } },
  // brushed along v, with dull spots
  metal: { steep: .07, tone: .09, make(s) {
    const line = bumps(151, 2, s), fine = bumps(251, 7, s + 1), dull = bumps(13, 11, s + 2), speck = cells(29, 9, s + 3), some = bumps(7, 7, s + 5);
    return (u, v) => { const spot = (1 - step(.02, .12, speck(u + v * .12, v)[0])) * step(.6, .8, some(u, v)); return [.3 * line(u, v) + .25 * fine(u, v) + .2 * dull(u, v) - .12 * spot, .25 * (dull(u, v) - .5) + .2 * spot]; };
  } },
  // sand in plaster or paint, strokes of the trowel, pin holes
  wall: { steep: .2, tone: .11, make(s) {
    const stroke = bumps(7, 13, s), mid = bumps(31, 37, s + 1), sand = cells(79, 79, s + 2), fine = bumps(197, 197, s + 4), pin = cells(23, 23, s + 5), some = bumps(11, 11, s + 7);
    return (u, v) => { const hole = (1 - step(.05, .14, pin(u, v)[0])) * step(.5, .7, some(u, v)); return [.22 * stroke(u, v) + .24 * mid(u, v) + .25 * (1 - Math.min(1, sand(u, v)[0])) + .12 * fine(u, v) - .35 * hole, .4 * (mid(u, v) - .5) - .3 * hole]; };
  } },
};

/** one kind into n * n * 4 bytes. 128 is "nothing" in all four, and what the whole layer comes to on average */
function layerPixels(out, n, { steep, tone, make }, salt) {
  const at = make(salt), count = n * n, height = new Float32Array(count), light = new Float32Array(count);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const [h, l] = at((x + .5) / n, (y + .5) / n); height[y * n + x] = h; light[y * n + x] = l; }
  // what is wide and low would show as patches that come back: taken out, a box a sixth of the picture wide, twice over each way
  const level = new Float32Array(height), line = new Float32Array(n), half = Math.max(1, Math.round(n / 12));
  for (const [go, next] of [[1, n], [n, 1], [1, n], [n, 1]]) for (let k = 0; k < n; k++) { let sum = 0; for (let i = -half; i <= half; i++) sum += level[k * next + wrap(i, n) * go]; for (let i = 0; i < n; i++) { line[i] = sum / (2 * half + 1); sum += level[k * next + wrap(i + half + 1, n) * go] - level[k * next + wrap(i - half, n) * go]; } for (let i = 0; i < n; i++) level[k * next + i * go] = line[i]; }
  for (let i = 0; i < count; i++) height[i] -= level[i];
  const even = a => { let m = 0, s = 0; for (const v of a) m += v / count; for (const v of a) s += (v - m) ** 2 / count; s = Math.sqrt(s) || 1; for (let i = 0; i < count; i++) a[i] = (a[i] - m) / s; };
  even(height); for (let i = 0; i < count; i++) light[i] = light[i] * 2.2 + Math.max(-2.5, height[i]) * .75; even(light);
  const sx = new Float32Array(count), sy = new Float32Array(count); let s = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x; sx[i] = height[y * n + wrap(x + 1, n)] - height[y * n + wrap(x - 1, n)]; sy[i] = height[wrap(y + 1, n) * n + x] - height[wrap(y - 1, n) * n + x]; s += (sx[i] ** 2 + sy[i] ** 2) / count; }
  const k = steep / (Math.sqrt(s) || 1);
  // cut off where a byte ends, then moved until the average is nothing again
  const put = (channel, a, much) => { let off = 0; for (let t = 0; t < 12; t++) { let m = 0; for (let i = 0; i < count; i++) m += Math.max(-1, Math.min(1, a[i] * much + off)) / count; off -= m; } for (let i = 0; i < count; i++) out[4 * i + channel] = Math.round(128 + 127 * Math.max(-1, Math.min(1, a[i] * much + off))); };
  put(0, light, tone); put(1, sx, k); put(2, sy, k); put(3, height, .3);
}

/**
 * The picture `detail` reads: one for the whole game, a layer for each kind of surface. Worked out here (nothing is downloaded) or out of a file of yours.
 * @param {object} THREE
 * @param {object} [o]
 *   kinds     which layers, in this order: 'bark' 'wood' 'stone' 'metal' 'wall' (all five). Fewer is quicker and smaller
 *   size      texels a side, a power of two: 512 is 1.4 MB of the graphics card for each kind, 256 (phones) .35 MB
 *   quick     for phones: each look at it reads less; a little softer where it is seen aslant
 *   image     your own instead: { data, width, height }, RGBA bytes, the layers below one another, each width * width; `kinds` then says what you call them. In each
 *             layer 128 is "nothing" and should be the average: R lighter (255) or darker, G and B how steeply it rises along u and along v (255: as far up as along), A how high it is
 * @returns {object|null} null for a three.js that is too old: detail() then gives back what it was given. Else a THREE.DataArrayTexture; call its dispose() when nothing uses it any more
 */
export function createDetailPicture(THREE, { kinds = Object.keys(MAKERS), size = 512, quick = false, image } = {}) {
  // before r183 WebGPU forgot which layer was meant where the slopes of a place are given (generateTextureGrad), and the shader did not compile
  if (parseInt(THREE.REVISION) < 183) { console.warn(`detail: needs three.js r183 or newer, not r${THREE.REVISION}: left as it was`); return null; }
  const n = image ? image.width : size; if (!(n >= 64 && n <= 2048 && (n & (n - 1)) === 0)) throw new Error('createDetailPicture: size is a power of two, 64 to 2048');
  if (!kinds.length) throw new Error('createDetailPicture: no kinds');
  const one = n * n * 4; let data;
  if (image) { if (image.data.length !== one * kinds.length) throw new Error(`createDetailPicture: ${kinds.length} kinds of ${n} x ${n} need ${one * kinds.length} bytes, not ${image.data.length}`); data = new Uint8Array(image.data); }
  else { data = new Uint8Array(one * kinds.length); kinds.forEach((kind, i) => { if (!Object.hasOwn(MAKERS, kind)) throw new Error(`createDetailPicture: no kind ${kind}`); layerPixels(data.subarray(i * one, (i + 1) * one), n, MAKERS[kind], 100 + 40 * Object.keys(MAKERS).indexOf(kind)); }); }
  const t = new THREE.DataArrayTexture(data, n, n, kinds.length); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = quick ? THREE.LinearMipmapNearestFilter : THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = quick ? 1 : 4; t.needsUpdate = true;
  t.name = 'detail'; t.userData = { ...t.userData, kinds: [...kinds] }; return t;
}
