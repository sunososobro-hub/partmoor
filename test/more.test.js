// sound, horde, grass, water: the arithmetic. What they look like is in browser.mjs.
import test from 'node:test'; import assert from 'node:assert/strict';
import { hear, createLimiter, SOUND_DEFAULTS } from '../src/sound.js'; import { rowsAt } from '../src/horde.js'; import { sowChunk, placeRandom, shareAt } from '../src/grass.js'; import { waveNoise } from '../src/water.js'; import { makeCode, cleanCode } from '../src/room.js';
test('hearing: right is right, far is quiet, late and dull, beyond the range nothing', () => { const ear = { x: 0, y: 0, z: 0, fx: 0, fz: -1 }, at = (x, z) => hear(ear, { x, y: 0, z });
  assert.ok(at(10, 0).pan > .5 && at(-10, 0).pan < -.5 && Math.abs(at(0, -10).pan) < 1e-9); assert.ok(hear({ ...ear, fz: 1 }, { x: 10, y: 0, z: 0 }).pan < -.5, 'turned round');
  assert.ok(Math.abs(at(.05, 0).pan) < .05, 'a sound inside your head does not jump from ear to ear'); assert.ok(at(0, -5).gain > at(0, -50).gain && at(0, -5).cutoff > at(0, -50).cutoff); assert.ok(Math.abs(at(0, -34.3).delay - .1) < 1e-9);
  assert.equal(at(0, -SOUND_DEFAULTS.range - 1), null); assert.ok(at(0, -SOUND_DEFAULTS.range + .1).gain < .001, 'fades out, is not cut'); assert.equal(hear(ear, { x: NaN, z: 0 }), null); });
test('at most so many sounds each second', () => { const ok = createLimiter(3); assert.deepEqual([0, .1, .2, .3, 1.1].map(ok), [true, true, true, false, true]); });
test('motions: loops wrap to their own first row, falls stop on their last', () => { const walk = { row: 10, rows: 4, seconds: 2, loop: true }, fall = { row: 14, rows: 5, seconds: 1, loop: false };
  assert.deepEqual(rowsAt(walk, 0), [10, 11, 0]); assert.deepEqual(rowsAt(walk, 1.75), [13, 10, .5]); assert.deepEqual(rowsAt(walk, 4), [10, 11, 0]); assert.deepEqual(rowsAt(walk, -.5), [13, 10, 0]);
  const end = rowsAt(fall, 9); assert.equal(end[1], 18); assert.equal(end[2], 1); assert.deepEqual(rowsAt(fall, 0), [14, 15, 0]); });
test('grass: the same place grows the same tuft, squares meet without a gap or a double', () => { const o = { chunk: 4, perM2: 4, size: [1, 2] }, a = sowChunk(2, -3, o); assert.deepEqual(a, sowChunk(2, -3, o)); assert.equal(a.length / 5, 64);
  for (let i = 0; i < a.length; i += 5) { assert.ok(a[i] >= 8 && a[i] < 12 && a[i + 1] >= -12 && a[i + 1] < -8); assert.ok(a[i + 3] >= 1 && a[i + 3] <= 2); }
  assert.equal(sowChunk(0, 0, { ...o, density: () => 0 }).length, 0); const half = sowChunk(0, 0, { ...o, chunk: 20, density: () => .5 }).length / 5; assert.ok(half > 700 && half < 900, String(half));
  let m = 0; for (let i = 0; i < 4000; i++) m += placeRandom(i, -i * 3, 1); assert.ok(Math.abs(m / 4000 - .5) < .03); });
test('water noise repeats without a seam', () => { const n = 64, d = waveNoise(n), h = (x, y) => d[(y * n + x) * 4 + 2]; let seam = 0, inside = 0; for (let i = 0; i < n; i++) { seam = Math.max(seam, Math.abs(h(0, i) - h(n - 1, i)), Math.abs(h(i, 0) - h(i, n - 1))); for (let j = 1; j < n; j++) inside = Math.max(inside, Math.abs(h(j, i) - h(j - 1, i))); } assert.ok(seam <= inside + 1, `${seam} ${inside}`); });
test('room codes', () => { for (let i = 0; i < 200; i++) assert.equal(cleanCode(makeCode(4)).length, 4); assert.equal(cleanCode(' ab-cd '), 'ABCD'); assert.equal(cleanCode('AB0D'), ''); assert.equal(cleanCode('abc'), ''); });
test('grass: what is left of it far away', () => { assert.equal(shareAt(0, 40, 1), 1); assert.equal(shareAt(14, 40, .5), .5); assert.ok(Math.abs(shareAt(38, 40, 1) - .3) < 1e-9 && shareAt(26, 40, 1) < 1); });
test('grass: density is told what it has to beat', () => { const o = { chunk: 4, perM2: 4, size: [1, 2] }, half = sowChunk(1, 1, { ...o, density: () => .5 }); assert.deepEqual(half, sowChunk(1, 1, { ...o, density: (x, z, lot) => lot < .5 ? 1 : 0 })); });
