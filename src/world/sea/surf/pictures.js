/* Foam and noise, made when the surf starts: no files to load.
 * Ported from three-waterworks (https://github.com/voyager-so/three-waterworks, commit 30473b0bd1d15e9f3458701a5e11a9612d0ab1db, src/detail/texture-data.ts, src/spectral/froth.ts,
 * src/noise-volume.ts): MIT License, Copyright (c) 2026 three-waterworks contributors, full text in NOTICE and, in short, at the top of field.js. */

const chanceFrom = seed => () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;

/** Red and green: two uneven fields round .5. Blue: hollows of single bubbles, alpha: their bright rims */
export function frothData(n = 256) {
  const field = new Float32Array(n * n * 4), chance = chanceFrom(7321);
  const scatter = (count, radius, weight) => {
    for (let i = 0; i < count; i++) {
      const x = chance() * n, y = chance() * n, r = radius * (.35 + .65 * chance()), a = (chance() - .5) * weight, b = (chance() - .5) * weight;
      for (let v = Math.ceil(y - r); v <= y + r; v++) for (let u = Math.ceil(x - r); u <= x + r; u++) {
        const d = ((u - x) ** 2 + (v - y) ** 2) / (r * r); if (d >= 1) continue;
        const j = 4 * ((v & (n - 1)) * n + (u & (n - 1)));
        if (weight) { const k = (1 - d) ** 2; field[j] += a * k; field[j + 1] += b * k; } else { field[j + 2] = Math.max(field[j + 2], 1 - d * d); field[j + 3] = Math.max(field[j + 3], 1 - Math.abs(d - .65) * 3); }
      }
    }
  };
  scatter(160, 32, .58); scatter(640, 16, .38); scatter(2560, 8, .26); scatter(10240, 4, .18); scatter(1800, 5, 0);
  const bytes = new Uint8ClampedArray(field.length); for (let i = 0; i < field.length; i++) bytes[i] = 255 * (field[i] + (i % 4 < 2 ? .5 : 0));
  return new Uint8Array(bytes.buffer);
}

/** Holes in a sheet of foam. Red and green: wide and fine ones, blue and alpha: the inside and the rim of small bubbles. A quarter of the original's picture, with as many holes to the metre */
export function holesData(size = 512) {
  const data = new Uint8ClampedArray(size * size * 4), chance = chanceFrom(3977), part = (size / 1024) ** 2, index = (x, y) => 4 * ((y & (size - 1)) * size + (x & (size - 1)));
  const layer = (channel, count, radius) => {
    for (let i = 0; i < count * part; i++) {
      const x = chance() * size, y = chance() * size, r = radius * (.48 + .52 * chance()); if (data[index(Math.floor(x), Math.floor(y)) + channel] > 54) continue;
      const height = 162 + 93 * chance();
      for (let j = Math.ceil(y - r); j <= y + r; j++) for (let k = Math.ceil(x - r); k <= x + r; k++) {
        const d = ((j - y) ** 2 + (k - x) ** 2) / (r * r); if (d >= 1) continue;
        const p = index(k, j) + channel; data[p] = Math.max(data[p], height * (1 - d * d)); if (channel === 2) data[p + 1] = Math.max(data[p + 1], 255 * (1 - Math.abs(d - .74) * 4));
      }
    }
  };
  for (const row of [[0, 88, 94], [0, 308, 46], [0, 890, 24], [1, 2400, 19], [1, 8700, 10], [1, 24000, 5], [2, 18500, 6], [2, 85000, 3], [2, 140000, 1.7]]) layer(...row);
  return new Uint8Array(data.buffer);
}

/** A block of noise that repeats: red broad billows with finer ones, green finer, blue ridges, alpha the broadest */
export function billowData(n = 48) {
  const noise = new Uint8Array(n ** 3 * 4), chance = chanceFrom(8537);
  const octave = m => {
    const cells = Float32Array.from({ length: m ** 3 }, chance), out = new Float32Array(n ** 3), lo = new Uint16Array(n), hi = new Uint16Array(n), weight = new Float32Array(n);
    for (let i = 0; i < n; i++) { const p = i * m / n, t = p % 1; lo[i] = Math.floor(p); hi[i] = (lo[i] + 1) % m; weight[i] = t * t * (3 - 2 * t); }
    let at = 0;
    for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) {
      const a = (lo[z] * m + lo[y]) * m, b = (lo[z] * m + hi[y]) * m, c = (hi[z] * m + lo[y]) * m, d = (hi[z] * m + hi[y]) * m, u = weight[y], v = weight[z];
      for (let x = 0; x < n; x++) {
        const i = lo[x], j = hi[x], t = weight[x], s = 1 - t;
        const top = (cells[a + i] * s + cells[a + j] * t) * (1 - u) + (cells[b + i] * s + cells[b + j] * t) * u, bottom = (cells[c + i] * s + cells[c + j] * t) * (1 - u) + (cells[d + i] * s + cells[d + j] * t) * u;
        out[at++] = top + (bottom - top) * v;
      }
    }
    return out;
  };
  const [a, b, c, d, e] = [3, 6, 12, 24, 40].map(octave);
  for (let i = 0; i < n ** 3; i++) noise.set([255 * (.56 * b[i] + .27 * c[i] + .12 * d[i] + .05 * e[i]), 255 * (.49 * c[i] + .31 * d[i] + .2 * e[i]), 255 * (1 - Math.abs(2 * (.62 * d[i] + .38 * e[i]) - 1)), 255 * (.7 * a[i] + .3 * b[i])], 4 * i);
  return noise;
}

/** The three of them as textures. sharp: anisotropy, the foam seen from low down; 1 on a phone, where it costs more than it shows */
export function surfPictures(THREE, sharp = 4) {
  const flat = (data, size, anisotropy) => {
    const t = new THREE.DataTexture(data, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = anisotropy; t.needsUpdate = true; return t;
  };
  const billow = new THREE.Data3DTexture(billowData(), 48, 48, 48); billow.wrapS = billow.wrapT = billow.wrapR = THREE.RepeatWrapping; billow.minFilter = billow.magFilter = THREE.LinearFilter; billow.needsUpdate = true;
  const made = { froth: flat(frothData(), 256, Math.min(2, sharp)), holes: flat(holesData(), 512, sharp), billow };
  return { ...made, dispose() { for (const t of Object.values(made)) t.dispose(); } };
}
