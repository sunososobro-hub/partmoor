// The picture of wear that `indoor` works out, without a graphics card: no seam, even lines, the same on every device. And what switched-off mirrors give
import test from 'node:test'; import assert from 'node:assert/strict';
import { createRoomProbe, createWearPicture, indoorReflectNodes, INDOOR_REFLECT } from '../src/world/sky/indoor.js';
class DataTexture { constructor(data, width, height) { this.image = { data, width, height }; } }
const THREE = { DataTexture }, N = 128;

test('wear: lines and dents even on average, no seam, the same every time', () => {
  const d = createWearPicture(THREE, { size: N }).image.data, at = (x, y, c) => d[(((y + N) % N) * N + (x + N) % N) * 4 + c], mean = c => { let s = 0; for (let i = c; i < d.length; i += 4) s += d[i]; return s / N / N; };
  assert.ok(Math.abs(mean(0) - 128) < 1 && Math.abs(mean(3) - 128) < 1, `${mean(0)} ${mean(3)}`); assert.ok(mean(1) > 1 && mean(1) < 60, `scratches ${mean(1)}`); assert.ok(mean(2) > 90 && mean(2) < 160, `smears ${mean(2)}`);
  for (const c of [0, 2, 3]) for (const [dx, dy] of [[1, 0], [0, 1]]) { let edge = 0, all = 0; for (let i = 0; i < N; i++) { edge += Math.abs(dx ? at(-1, i, c) - at(0, i, c) : at(i, -1, c) - at(i, 0, c)) / N; for (let j = 0; j < N; j++) all += Math.abs(at(i, j, c) - at(i + dx, j + dy, c)) / N / N; } assert.ok(edge < all * 1.6 + 1, `a seam in ${c}: ${edge} against ${all}`); }
  let along = 0, across = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { along += Math.abs(at(x, y, 0) - at(x + 1, y, 0)); across += Math.abs(at(x, y, 0) - at(x, y + 1, 0)); } assert.ok(across > along * 8, 'lines run along u');
  assert.deepEqual(createWearPicture(THREE, { size: N }).image.data, d); assert.notDeepEqual(createWearPicture(THREE, { size: N, seed: 8 }).image.data, d); assert.throws(() => createWearPicture(THREE, { size: 100 }), /power of two/);
});
test('switched off, or no probe: no slots at all; a quality nobody knows is said', () => {
  const TSL = new Proxy({}, { get: (_, k) => k === 'normalWorldGeometry' ? { mul: () => 'geometry' } : () => String(k) }), { brushedSteel, floorSheen, pbrReflect } = indoorReflectNodes(TSL), probe = {};
  for (const f of [brushedSteel, floorSheen, pbrReflect]) { assert.deepEqual(f(), {}); assert.deepEqual(f({ probe }, { quality: 'off' }), {}); assert.deepEqual(f({ probe }, { strength: 0 }), {}); assert.throws(() => f({ probe }, { quality: 'best' }), /no quality best/); }
  assert.ok(INDOOR_REFLECT.steel.taps.low < INDOOR_REFLECT.steel.taps.high);
});
test('a three.js that cannot: a warning and no probe; corners the wrong way round are said', () => {
  const warn = console.warn, said = []; console.warn = t => said.push(t); const room = { min: [0, 0, 0], max: [1, 1, 1] }; assert.equal(createRoomProbe({}, { isWebGPURenderer: true }, room), null); assert.equal(createRoomProbe({ CubeRenderTarget: class {}, CubeCamera: class {} }, {}, room), null); console.warn = warn; assert.equal(said.length, 2); assert.match(said[0], /WebGPURenderer/);
  assert.throws(() => createRoomProbe({ CubeRenderTarget: class {}, CubeCamera: class {} }, { isWebGPURenderer: true }, { min: [0, 2, 0], max: [1, 1, 1] }), /min has to be below max/);
});
