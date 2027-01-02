// GroundsJS, https://github.com/maxliebscher/GroundsJS
// SPDX-FileCopyrightText: 2026 Max Liebscher
// SPDX-License-Identifier: Apache-2.0
// Modified for partmoor (2027): rewritten from `mineralMap` of src/mineral.js, `noisePixels` of src/textures.js and src/hash.js, commit
// 8313d356eb0eb00d8fe7a4a8529641349895d24f. Changed: the stones and the soft noise are two layers of one picture, the slopes say how the surface rises
// (there: the other way round), any size that is a power of two, no cache, three.js is handed in. The pictures it makes are its derivatives: Apache-2.0 too.

// four even numbers 0..1 out of a place and a salt
function hash4(i, j, salt) {
  const u = Math.imul; let h = u(i + 32768, 73856093) ^ u(j + 32768, 19349663) ^ u(salt, 83492791);
  h ^= h >>> 13; h = u(h, 1274126177); h ^= h >>> 16;
  let k = (u(h, 747796405) + 2891336453) >>> 0; k ^= k >>> 15; k = u(k, 277803737); k ^= k >>> 13;
  return [(h & 65535) / 65536, (h >>> 16) / 65536, (k & 65535) / 65536, (k >>> 16) / 65536];
}

// Broken stones in cement, the big ones first, small ones in what is left. R how pale, G and B how it rises along x and y (.5 is level), A how high
function stones(out, n) {
  const height = new Float32Array(n * n), m = n - 1, big = n / 512;
  for (let i = 0; i < n * n; i++) { const [a, b] = hash4(i, 0, 317); height[i] = .23 * a; out[4 * i] = 75 + 44 * b; }
  for (let i = 0; i < 26000; i++) {
    const [a, b, c, d] = hash4(i, 1, 318), x = a * n, z = b * n, r = (3.2 + 9.6 * c * Math.exp(-i / 2100)) * big;
    if (height[(Math.floor(x) & m) + n * (Math.floor(z) & m)] > .25) continue;
    const [e, f] = hash4(i, 2, 319), cos = Math.cos(e * 6.28), sin = Math.sin(e * 6.28), flat = 1 + .64 * f;
    for (let j = Math.floor(z - r); j <= z + r; j++) for (let k = Math.floor(x - r); k <= x + r; k++) {
      const u = (k - x) * cos + (j - z) * sin, v = ((j - z) * cos - (k - x) * sin) * flat, l = 1 - (u * u + v * v) / (r * r); if (l <= 0) continue;
      const h = Math.sqrt(l) * (.6 + r / big * .32), p = (k & m) + n * (j & m); if (h <= height[p]) continue;
      height[p] = h; out[4 * p] = (51 + 163 * d ** 1.5) * (.71 + .29 * l); out[4 * p + 3] = Math.min(255, 57 * h);
    }
  }
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const p = 4 * (x + n * z), at = (i, j) => height[(i & m) + n * (j & m)];
    out[p + 1] = Math.max(0, Math.min(255, 128 + 57 * big * (at(x + 1, z) - at(x - 1, z)))); out[p + 2] = Math.max(0, Math.min(255, 128 + 57 * big * (at(x, z + 1) - at(x, z - 1))));
  }
}

// Four soft noises, each of bumps an 8th of the picture wide and three times finer ones on them
function soft(out, n) {
  let s = 7; const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let c = 0; c < 4; c++) {
    const sum = new Float32Array(n * n); let lo = Infinity, hi = -Infinity;
    for (let cells = 8, gain = 1; cells <= 64; cells *= 2, gain *= .55) {
      const grid = Float32Array.from({ length: cells * cells }, random);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const u = x * cells / n, v = y * cells / n, i = Math.floor(u), j = Math.floor(v), ease = t => t * t * (3 - 2 * t), a = ease(u - i), b = ease(v - j), next = (i + 1) % cells, top = j * cells, low = (j + 1) % cells * cells;
        sum[y * n + x] += gain * ((grid[top + i] * (1 - a) + grid[top + next] * a) * (1 - b) + (grid[low + i] * (1 - a) + grid[low + next] * a) * b);
      }
    }
    for (const v of sum) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (let i = 0; i < sum.length; i++) out[4 * i + c] = 255 * (sum[i] - lo) / (hi - lo);
  }
}

/**
 * The picture `concreteClose` takes its grains and ragged edges from, worked out here (nothing is downloaded): one for the whole game.
 * @param {object} THREE
 * @param {object} [o]
 *   size          256 or 512 texels a side, for about half a metre of ground; 512 takes 2.7 MB of the graphics card, 256 (phones) .7 MB
 *   quick         for phones: each look at it reads half as much; a little softer where it is seen aslant
 * @returns {object} a THREE.DataArrayTexture of two layers; call its dispose() when nothing uses it any more
 */
export function createConcreteGrit(THREE, { size = 512, quick = false } = {}) {
  if (!(size >= 64 && size <= 2048 && (size & (size - 1)) === 0)) throw new Error('createConcreteGrit: size is a power of two, 64 to 2048');
  const one = size * size * 4, data = new Uint8Array(one * 2); stones(data.subarray(0, one), size); soft(data.subarray(one), size);
  const t = new THREE.DataArrayTexture(data, size, size, 2); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = quick ? THREE.LinearMipmapNearestFilter : THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = quick ? 1 : 4; t.needsUpdate = true; t.name = 'concreteGrit'; return t;
}
