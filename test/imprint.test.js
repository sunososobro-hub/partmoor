// What imprint draws next, without a graphics card: nothing when nothing happened, the same at any frame rate, no old marks after coming back.
import test from 'node:test'; import assert from 'node:assert/strict';
import { IMPRINT_QUALITY, IMPRINT_SURFACES, STAMPS, bytesOf, createPlan } from '../src/world/land/mark/imprint/plan.js';
const make = (o = {}) => createPlan({ size: 40, texels: 1024, surfaces: { snow: IMPRINT_SURFACES.snow, sand: IMPRINT_SURFACES.sand }, ...o });
const run = (p, seconds, fps, at = () => [0, 0]) => { const jobs = []; for (let i = 1; i <= Math.round(seconds * fps); i++) { const j = p.step(1 / fps, ...at(i / fps)); if (j) jobs.push(j); } return jobs; };

test('nobody has pressed anything: no pass, however long and far the player goes', () => {
  const p = make(); assert.equal(run(p, 60, 60, t => [t * 30, 0]).length, 0); assert.ok(p.empty);
});
test('a stamp is drawn in the very next pass, and then only healing in rare steps', () => {
  const p = make(); p.stamp({ x: 1, z: 2 }); const j = p.step(1 / 60, 0, 0); assert.equal(j.stamps.length, 1); assert.ok(j.fresh); assert.equal(p.step(1 / 60, 0, 0), null);
  const later = run(p, 60, 60); assert.ok(later.length >= 3 && later.length <= 5, 'a minute of standing in snow: ' + later.length); assert.ok(later.every(x => !x.fresh && !x.stamps.length));
});
test('healing adds up to one half after `heal` seconds at every frame rate, each ground for itself, and comes to an end', () => {
  for (const fps of [10, 30, 60, 144]) {
    const p = make({ surfaces: { a: { heal: 20 }, b: { heal: 200 } } }); p.stamp({ x: 0, z: 0, surface: 'a' }); p.stamp({ x: 1, z: 0, surface: 'b' }); p.step(0, 0, 0);
    const left = [1, 1]; for (const j of run(p, 20, fps)) j.heal.forEach((h, i) => { left[i] *= 1 - h[0]; });
    assert.ok(Math.abs(left[0] - .5) < .015, fps + ': ' + left); assert.ok(Math.abs(left[1] - 2 ** -.1) < .015, fps + ': ' + left);
  }
  const p = make({ surfaces: { a: { heal: 2 } } }); p.stamp({ x: 0, z: 0 }); p.step(0, 0, 0); run(p, 40, 30); assert.ok(p.empty); assert.equal(run(p, 40, 30).length, 0);
});
test('every healing step is big enough for a half float to notice', () => {
  for (const heal of [1, 20, 900, 7200]) { const p = make({ surfaces: { a: { heal } } }); p.stamp({ x: 0, z: 0 }); p.step(0, 0, 0); const j = run(p, Math.max(2, heal * .05), 144)[0]; assert.ok(j.heal[0][0] > 8 / 2048, heal + ': ' + j.heal[0][0]); assert.ok(j.heal[0][3] <= .2); }
});
test('the square follows in whole texels, and a spot keeps its place in the picture', () => {
  const p = make({ origin: [250000.3, -2650000.7] }), map = i => [250000.3 + i, -2650000.7]; p.stamp({ x: 0, z: 0 }); let j = p.step(0, 0, 0), middle = map(0).map(v => Math.round(v / p.texel));
  const spot = (job, stamp) => stamp.a.map((v, i) => ((v / p.texel + job.base[i]) % 1024 + 1024) % 1024), first = spot(j, j.stamps[0]);
  for (const x of [1.234, 3.9, -7.77, -7.7]) {
    p.stamp({ x: 0, z: 0 }); j = p.step(1 / 60, x, 0); const now = map(x).map(v => Math.round(v / p.texel));
    assert.deepEqual(j.shift, now.map((v, i) => v - middle[i])); middle = now; assert.ok(j.base.every(v => Number.isInteger(v) && v >= 0 && v < 1024));
    spot(j, j.stamps[0]).forEach((v, i) => assert.ok(Math.abs(v - first[i]) < 1e-3, 'same spot: ' + v + ' ' + first[i]));
  }
  // the scene's zero moves, the player stands still on the map
  p.setOrigin(250100.3, -2650000.7); p.stamp({ x: -100, z: 0 }); j = p.step(0, -100 - 7.7, 0); assert.deepEqual(j.shift, [0, 0]); spot(j, j.stamps[0]).forEach((v, i) => assert.ok(Math.abs(v - first[i]) < 1e-3));
  assert.ok(p.offset.every(v => v >= 0 && v < 40));
});
test('jumping away forgets everything: nothing of it is there on return', () => {
  const p = make(); p.stamp({ x: 0, z: 0 }); p.step(0, 0, 0); assert.equal(p.step(.1, 500, 0), null); assert.ok(p.empty); p.stamp({ x: 1, z: 0 }); assert.ok(p.step(.1, 0, 0).fresh);
});
test('stamps over the edge are left out whole; too many wait for the next pass, the oldest go last', () => {
  const p = make(); p.stamp({ x: 19.95, z: 0, width: .3 }); p.stamp({ x: 30, z: 0 }); assert.equal(p.step(0, 0, 0), null); assert.equal(p.dropped, 2);
  for (let i = 0; i < STAMPS * 2 + 3; i++) p.stamp({ x: i * .1, z: 0 });
  assert.deepEqual([0, 0, 0].map(() => p.step(0, 0, 0).stamps.length), [STAMPS, STAMPS, 3]); assert.equal(p.step(0, 0, 0), null);
  for (let i = 0; i < 1000; i++) p.stamp({ x: 0, z: 0 }); assert.ok(p.waiting <= 256);
});
test('a stamp: along yaw as a model that looks along +z, or one line from the last place', () => {
  const p = make(); p.stamp({ x: 0, z: 0, width: .1, length: .5, yaw: Math.PI / 2 }); p.stamp({ x: 2, z: 1, from: [1, 1], width: .2 }); const [foot, tyre] = p.step(0, 0, 0).stamps;
  assert.ok(Math.abs(foot.b[0] - .2) < 1e-9 && Math.abs(foot.b[1]) < 1e-9, 'its long side on x'); assert.deepEqual([tyre.a, tyre.b, tyre.r], [[1, 1], [2, 1], .1]);
});
test('numbers come from the surface, a harder press goes deeper, never below the most', () => {
  const p = make(); p.stamp({ x: 0, z: 0 }); p.stamp({ x: 0, z: 0, press: 2, surface: 'sand' }); p.stamp({ x: 0, z: 0, press: 99 }); p.stamp({ x: 0, z: 0, depth: .02, rise: 0 }); const s = p.step(0, 0, 0).stamps, { snow, sand } = IMPRINT_SURFACES;
  assert.deepEqual(s.map(v => v.depth), [snow.depth, sand.depth * 2, snow.most, .02]); assert.equal(s[3].rise, 0); assert.deepEqual(s.map(v => v.kind), [0, 1, 0, 0]);
  p.setSurface('sand', { depth: .1 }); p.stamp({ x: 0, z: 0, surface: 'sand' }); assert.equal(p.step(0, 0, 0).stamps[0].depth, .1);
});
test('junk leaves no mark; a wrong name is said out loud', () => {
  const p = make(); for (const s of [{}, { x: NaN, z: 0 }, { x: 0, z: 0, press: 0 }, { x: 0, z: 0, depth: -1 }, { x: 0, z: 0, from: [NaN, 0] }]) assert.equal(p.stamp(s), false); assert.equal(p.step(0, 0, 0), null);
  assert.throws(() => p.stamp({ x: 0, z: 0, surface: 'ice' }), /ice/); assert.throws(() => p.setSurface('ice', {}), /ice/); assert.throws(() => make({ surfaces: {} })); assert.throws(() => make({ surfaces: { a: {}, b: {}, c: {}, d: {}, e: {} } }));
});
test('memory: 17 MB, 4 MB on phones, none when off', () => {
  assert.deepEqual(['high', 'low', 'off'].map(q => bytesOf(IMPRINT_QUALITY[q].texels)), [16777216, 4194304, 0]);
});
