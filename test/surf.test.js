// The sums of the surf that need no graphics card: which cells are new when the square moves, when a wave counts as one that has just come ashore, the sheet of water. What is drawn is checked in surf.mjs.
import test from 'node:test'; import assert from 'node:assert/strict';
import { surfSheet, surfSheetAt } from '../src/world/sea/surf.js';
import { DEEP, SURF_TIERS, TICK, forceOf, hitList, loudOf, nextStrip, slotOf } from '../src/world/sea/surf/numbers.js';
import { frothData, holesData, billowData } from '../src/world/sea/surf/pictures.js';

test('a cell keeps its slot wherever the square goes, and only the new strip is read', () => {
  const N = 161, most = 4; let at = [-80, -80]; const slots = new Map(), fill = (axis, first, count) => { for (let r = 0; r < count; r++) for (let a = 0; a < N; a++) { const cell = axis ? [at[0] + a, first + r] : [first + r, at[1] + a]; slots.set(slotOf(cell[1], N) * N + slotOf(cell[0], N), cell.join()); } };
  fill(1, at[1], N);
  for (const want of [[-50, -80], [-50, -31], [-97, -95], [-80, -80]]) {
    let turns = 0; for (let go; (go = nextStrip(at, want, N, most)); turns++) { assert.ok(!go.far && go.count <= most && go.count > 0); at = go.corner; fill(go.axis, go.first, go.count); assert.ok(turns < 100); }
    assert.deepEqual(at, want);
    for (let z = 0; z < N; z += 7) for (let x = 0; x < N; x += 7) assert.equal(slots.get(slotOf(at[1] + z, N) * N + slotOf(at[0] + x, N)), [at[0] + x, at[1] + z].join());
  }
  assert.ok(nextStrip(at, [at[0] + N, at[1]], N, most).far, 'nothing of the old square is left'); assert.equal(nextStrip(at, [...at], N, most), null);
});
test('no wave crosses a cell in one step: the fastest the water is let run, both ways at once', () => {
  for (const [name, t] of Object.entries(SURF_TIERS)) { assert.ok(2 * (4.4 + Math.sqrt(9.81 * 5.5)) * TICK / t.steps <= t.cell, name); assert.ok(t.cells % 2 === 1 && t.cells ** 2 < 2 ** 18, name + ': an odd number of cells, few enough for the place of a hit'); }
  assert.ok(DEEP > 2);
});
test('a wave is told once where it comes ashore, and the next one again', () => {
  const hits = hitList(); hits.report([{ x: 0, z: 0, force: 1 }, { x: 2, z: 0, force: 2 }, { x: 30, z: 0, force: .5 }], 0);
  const first = hits.take(); assert.deepEqual(first.map(h => [h.x, h.force]), [[2, 2], [30, .5]]); assert.ok(first[0].loud > first[1].loud && first[0].loud < 1); assert.deepEqual(hits.take(), []);
  for (let t = .12; t < 2; t += .12) hits.report([{ x: 2, z: t * 2, force: 2 }], t); assert.deepEqual(hits.take(), [], 'it runs up the beach: still the same wave');
  hits.report([], 3); hits.report([{ x: 2, z: 0, force: 2 }], 6); assert.equal(hits.take().length, 1); hits.report([{ x: 50, z: 0, force: 1 }], 6.1); hits.shift(10, -5); assert.deepEqual(hits.take().map(h => [h.x, h.z]), [[60, -5]]);
  assert.equal(forceOf(.5, 2), 2); assert.ok(loudOf(0) === 0 && loudOf(3) > .8);
});
test('the sheet: a point on every cell of the surf, larger cells to the horizon, all facing up', () => {
  const { position, spacing, index } = surfSheet({ tier: 'phone', rim: 20, far: 1000 }), n = 161 + 40; assert.equal(position.length, n * n * 3);
  const xs = Array.from({ length: n }, (_, i) => position[i * 3]); assert.ok(xs.every((x, i) => !i || x > xs[i - 1])); assert.ok(Math.abs(xs[0] + 1000) < .01 && Math.abs(xs[n - 1] - 1000) < .01);
  for (let i = 20; i < 180; i++) assert.ok(Math.abs(xs[i + 1] - xs[i] - .4) < 1e-4); assert.ok(spacing[0] > 50 && Math.abs(spacing[100 * n + 100] - .4) < 1e-4);
  for (let t = 0; t < index.length; t += 3 * 977) { const p = k => [position[index[t + k] * 3], position[index[t + k] * 3 + 2]], [a, b, c] = [p(0), p(1), p(2)]; assert.ok((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0); }
  assert.equal(surfSheet({ tier: 'light' }).index.length, surfSheet({ tier: 'phone' }).index.length, 'a game that fell back to the plain sea still has a sheet'); assert.deepEqual(surfSheetAt(1, 1, { tier: 'light' }), surfSheetAt(1, 1, { tier: 'phone' }));
  const [x, z] = surfSheetAt(10.13, -3.9, { tier: 'phone', origin: [1000.1, 7] }); assert.ok(Math.abs(((x + 1000.1) / .4) % 1 - Math.round(((x + 1000.1) / .4) % 1)) < 1e-6 && Math.abs(x - 10.13) <= .2 && Math.abs(z + 3.9) <= .2);
});
test('the pictures: holes and bubbles, none of them empty', () => {
  for (const [data, side] of [[frothData(), 256 * 256], [holesData(256), 256 * 256], [billowData(12), 12 ** 3]]) { assert.equal(data.length, side * 4); for (let c = 0; c < 4; c++) { let low = 255, high = 0; for (let i = c; i < data.length; i += 4) { low = Math.min(low, data[i]); high = Math.max(high, data[i]); } assert.ok(high - low > 60, `channel ${c}: ${low} to ${high}`); } }
});
