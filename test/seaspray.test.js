// The sums of the spray that need no graphics card: where along walls and round blocks it may fly up, which places are kept, when a wave counts as one strike. What is drawn is checked in seaspray.mjs.
import test from 'node:test'; import assert from 'node:assert/strict';
import { RATE, LIFE, SEA_SPRAY_TIERS, SLOTS, heightOf, loudOf, siteSlots, spraySites, strikes } from '../src/world/sea/seaspray/numbers.js';
import { strandData } from '../src/world/sea/seaspray/cloud.js';

test('a wall: places all along it, looking at the sea on the right of someone who walks along; flip looks the other way', () => {
  const line = [[0, 0], [10, 0], [10, 5]], sites = spraySites({ walls: [{ line, top: 3 }] }, .5); assert.equal(sites.length, 30);
  for (const s of sites.slice(0, 20)) { assert.ok(Math.abs(s.z) < 1e-9 && s.x > 0 && s.x < 10); assert.ok(Math.abs(s.nx) < 1e-9 && s.nz === 1); assert.equal(s.top, 3); }
  for (const s of sites.slice(20)) assert.ok(s.nx === -1 && Math.abs(s.nz) < 1e-9);
  const back = spraySites({ walls: [{ line, top: 3, flip: true }] }, .5); back.forEach((s, i) => assert.ok(Math.abs(s.nx + sites[i].nx) + Math.abs(s.nz + sites[i].nz) < 1e-9));
  assert.equal(spraySites({ walls: [{ line: [[0, 0], [4, 0], [4, 4], [0, 4]], closed: true }] }, 1).length, 16);
});
test('a block: a ring of places that look outwards; what is no number, or nothing at all, gives none', () => {
  for (const s of spraySites({ blocks: [{ x: 5, z: -2, radius: 2, top: 1 }] }, .5)) { assert.ok(Math.abs(Math.hypot(s.x - 5, s.z + 2) - 2) < 1e-9); assert.ok(Math.abs((s.x - 5) / 2 - s.nx) < 1e-9 && Math.abs((s.z + 2) / 2 - s.nz) < 1e-9); assert.equal(s.thick, 4); }
  assert.deepEqual(spraySites({ walls: [{}, { line: [[0, 0]] }, { line: [[1, 1], [1, 1]] }, { line: [[NaN, 0], [1, null]] }], blocks: [{ x: 1, z: 2, radius: 0 }, { x: NaN, z: 0, radius: 1 }] }, .5), []); assert.deepEqual(spraySites({}, .5), []);
});
test('only the nearest places count, never more than there is room for, and one that stays keeps its slot', () => {
  const all = spraySites({ walls: [{ line: [[0, 0], [1000, 0]] }] }, 1), kept = siteSlots(20), from = x => p => { const d = Math.abs(p.x - x); return d > 30 ? Infinity : d; };
  kept.choose(all, from(100)); assert.equal(kept.slots.filter(Boolean).length, 20); assert.ok(kept.slots.every(p => Math.abs(p.x - 100) <= 10.5));
  const before = [...kept.slots], changed = kept.choose(all, from(104)); assert.equal(changed.length, 4); kept.slots.forEach((p, i) => { if (!changed.includes(i)) assert.equal(p, before[i]); });
  // the same walls named again by the game: new objects, the same places
  assert.deepEqual(kept.choose(spraySites({ walls: [{ line: [[0, 0], [1000, 0]] }] }, 1), from(104)), []);
  assert.equal(kept.choose(all, () => Infinity).length, 20); assert.ok(kept.slots.every(p => p === null));
});
test('a wave is told once when it has stopped growing, as strong as it got, and the next one again', () => {
  const s = strikes(), at = (x, power) => ({ x, y: 1, z: 0, power, force: power * 20 });
  s.report([at(0, .3), at(3, .25), at(40, .9)], 1); assert.deepEqual(s.take(), []); s.report([at(1, .6)], 1.12); let got = s.take(); assert.deepEqual(got.map(h => h.x), [40], 'the far one has gone by: told');
  s.report([at(1, .5)], 1.24); got = s.take(); assert.equal(got.length, 1); assert.deepEqual([got[0].x, got[0].power], [1, .6]); s.report([at(2, .9)], 1.36); assert.deepEqual(s.take(), [], 'still the same wave');
  s.report([], 2.5); s.report([at(0, .4)], 6); s.report([], 6.12); s.shift(10, -5); got = s.take(); assert.deepEqual([got.length, got[0].x, got[0].z], [1, 10, -5]);
  // one that goes on growing is told all the same, before it is too late for its sound
  const g = strikes(); let n = 0; for (let i = 0; i < 6; i++) { g.report([at(0, .2 + i * .1)], 10 + i * .1); n += g.take().length; } assert.equal(n, 1);
});
test('harder means higher and louder; a strike is over before its slot comes round again', () => {
  for (const f of [heightOf, loudOf]) for (let p = .1; p < 1; p += .1) assert.ok(f(p + .1) > f(p)); assert.ok(heightOf(1) > 6 && heightOf(1) < 9 && loudOf(1) <= 1 && loudOf(0) === 0); assert.ok(Math.abs(heightOf(.5, 2) / heightOf(.5) - 2) < 1e-9);
  assert.ok(LIFE < SLOTS / RATE); for (const [name, t] of Object.entries(SEA_SPRAY_TIERS)) assert.ok(t.each % 8 === 0 && t.each <= 48 && t.most * t.each < 3e5, name);
  const { full, phone } = SEA_SPRAY_TIERS; assert.ok(phone.most * phone.each * 5 < full.most * full.each && phone.sites * phone.every >= 50, 'a phone has far fewer pieces over as long a wall');
});
test('the noise: none of its four is empty', () => { const d = strandData(12); assert.equal(d.length, 12 ** 3 * 4); for (let c = 0; c < 4; c++) { let low = 255, high = 0; for (let i = c; i < d.length; i += 4) { low = Math.min(low, d[i]); high = Math.max(high, d[i]); } assert.ok(high - low > 60); } });
