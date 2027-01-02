// The picture `detail` reads, without a graphics card: neutral on average, so the colour of a surface stays; no seam where it repeats; the same on every device. And detailMetres
import test from 'node:test'; import assert from 'node:assert/strict';
import { createDetailPicture, detailMetres, detailNodes, DETAIL } from '../src/world/surface/detail.js';
class DataArrayTexture { constructor(data, width, height, depth) { this.image = { data, width, height, depth }; } }
const THREE = { DataArrayTexture }, N = 128, KINDS = Object.keys(DETAIL.kinds), at = (d, k, x, y, c) => d[((k * N + (y + N) % N) * N + (x + N) % N) * 4 + c];

test('every kind has a layer of its own, neutral on average, without a seam', () => {
  const t = createDetailPicture(THREE, { size: N }), d = t.image.data; assert.deepEqual(t.userData.kinds, KINDS); assert.equal(t.image.depth, KINDS.length);
  for (let k = 0; k < KINDS.length; k++) {
    for (let c = 0; c < 4; c++) { let sum = 0, spread = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const v = at(d, k, x, y, c); sum += v; spread += Math.abs(v - 128); } assert.ok(Math.abs(sum / N / N - 128) < .6, `${KINDS[k]} ${c}: ${sum / N / N}`); if (c !== 2 || !['wood', 'metal'].includes(KINDS[k])) assert.ok(spread / N / N > 2, `${KINDS[k]} ${c} is empty`); }
    // from the last texel to the first it changes no more than anywhere else
    for (const [dx, dy] of [[1, 0], [0, 1]]) { let edge = 0, all = 0; for (let i = 0; i < N; i++) { edge += Math.abs(dx ? at(d, k, -1, i, 0) - at(d, k, 0, i, 0) : at(d, k, i, -1, 0) - at(d, k, i, 0, 0)) / N; for (let j = 0; j < N; j++) all += Math.abs(at(d, k, i, j, 0) - at(d, k, i + dx, j + dy, 0)) / N / N; } assert.ok(edge < all * 1.6 + .5, `${KINDS[k]}: a seam, ${edge} against ${all}`); }
  }
  assert.deepEqual(createDetailPicture(THREE, { size: N }).image.data, d);
});
test('a three.js that is too old: a warning, no picture, and so nothing changes', () => { const warn = console.warn, said = []; console.warn = t => said.push(t); const t = createDetailPicture({ ...THREE, REVISION: '180' }); console.warn = warn; assert.equal(t, null); assert.match(said[0], /r183/); assert.ok(createDetailPicture({ ...THREE, REVISION: '188' }, { size: 64, kinds: ['wall'] })); });
test('fewer kinds, or a picture of your own', () => {
  const all = createDetailPicture(THREE, { size: 64 }), one = createDetailPicture(THREE, { size: 64, kinds: ['stone'] }), i = KINDS.indexOf('stone') * 64 * 64 * 4;
  assert.deepEqual(one.image.data, all.image.data.slice(i, i + 64 * 64 * 4), 'a kind looks the same whichever others there are');
  const own = createDetailPicture(THREE, { kinds: ['tiles', 'rope'], image: { data: new Uint8ClampedArray(64 * 128 * 4).fill(128), width: 64, height: 128 } }); assert.deepEqual([own.image.depth, own.image.height, own.userData.kinds], [2, 64, ['tiles', 'rope']]);
  assert.throws(() => createDetailPicture(THREE, { kinds: ['tiles'], size: 64 }), /no kind tiles/); assert.throws(() => createDetailPicture(THREE, { size: 100 }), /power of two/); assert.throws(() => createDetailPicture(THREE, { kinds: [] }), /no kinds/);
  assert.throws(() => createDetailPicture(THREE, { kinds: ['a', 'b'], image: { data: new Uint8Array(64 * 64 * 4), width: 64, height: 64 } }), /bytes/);
});
test('metres per unit: out of the scale of everything the mesh hangs on, turned or not', () => {
  const c = Math.cos(.7), s = Math.sin(.7), mesh = { asked: 0, updateWorldMatrix() { this.asked++; }, matrixWorld: { elements: [2 * c, 2 * s, 0, 0, -3 * s, 3 * c, 0, 0, 0, 0, .5, 0, 7, 8, 9, 1] } };
  assert.deepEqual(detailMetres(mesh).map(v => +v.toFixed(9)), [2, 3, .5]); assert.equal(mesh.asked, 1);
});
test('switched off, the very nodes come back', () => {
  const TSL = new Proxy({}, { get: (_, k) => k === 'normalViewGeometry' ? { mul: () => 'geometry' } : (...a) => `${String(k)}(${a})` }), { detail } = detailNodes(TSL), color = {}, normal = {}, roughness = {}, picture = { userData: { kinds: ['bark'] } };
  for (const [input, o] of [[{ picture, strength: 0 }], [{ picture }, { quality: 'off' }], [{}]]) { const d = detail({ kind: 'bark', color, normal, roughness, ...input }, o); assert.ok(d.color === color && d.normal === normal && d.roughness === roughness); }
  assert.throws(() => detail({ picture, kind: 'wood' }), /no wood/); assert.throws(() => detail({ picture, layer: 0 }), /needs size/); assert.throws(() => detail({ picture, kind: 'bark', grain: 'up' }), /grain/);
});
