// The numbers of the sea: directions, period and length, significant height, calm shores, the height at a place. What is drawn is checked in seawaves.mjs.
import test from 'node:test'; import assert from 'node:assert/strict';
import { SEA_WAVES, seaSheet, swellWavelength, travelWay } from '../src/world/sea/seawaves.js';
import { CELLS, LOOP, PATCHES, WAVE, addUp, breaking, calmShare, energyFrom, fewWaves, patchWaves, seaState, steepnessOf, streaked } from '../src/world/sea/seawaves/spectrum.js';
const near = (a, b, room, what) => assert.ok(Math.abs(a - b) <= room, `${what ?? ''} ${a} is not ${b}`), both = (a, b, what) => a.forEach((v, i) => near(v, b[i], 1e-9, what));
const state = o => seaState({ ...SEA_WAVES, ...o }), high = rows => 4 * Math.sqrt(energyFrom(rows)), seas = [{ windSpeed: 2.5, swellHeight: .3, swellPeriod: 7 }, { windSpeed: 7, swellHeight: 1.8 }, { windSpeed: 15, swellHeight: 3.5, swellPeriod: 11 }];

test('directions say where wind and waves come from, 0 north, clockwise; the waves travel the other way', () => {
  both(travelWay(0), [0, 1], 'from the north: southward, +z'); both(travelWay(90), [-1, 0], 'from the east: westward'); both(travelWay(180), [0, -1]); both(travelWay(270), [1, 0]);
  both(travelWay(0, [1, 0]), [-1, 0], 'north is +x'); both(travelWay(90, [1, 0]), [0, -1], 'and east is +z then');
  // the waves themselves: on the whole, and the crests of a swell alone, which must be further along a second later
  for (const from of [0, 60, 215]) { const way = travelWay(from);
    for (const rows of [patchWaves(state({ windFrom: from, swellFrom: from })).found, fewWaves(state({ windFrom: from, swellFrom: from }))]) { let x = 0, z = 0; for (let j = 0; j < rows.length; j += WAVE) { const e = rows[j + 3] ** 2 + rows[j + 4] ** 2; x += e * rows[j] * rows[j + 5]; z += e * rows[j + 1] * rows[j + 5]; } const l = Math.hypot(x, z); assert.ok(x / l * way[0] + z / l * way[1] > .97, `from ${from}: ${[x / l, z / l]}`); }
    const rows = patchWaves(state({ windSpeed: 0, swellFrom: from, swellPeriod: 8 })).found, c = swellWavelength(8) / 8, at = (d, t) => addUp(rows, way[0] * d, way[1] * d, t, 0, 1).height; let same = 0, back = 0; for (let d = 0; d < 300; d += 3) { same += (at(d, 20) - at(d + c, 21)) ** 2; back += (at(d, 20) - at(d - c, 21)) ** 2; } assert.ok(same < back / 4, `from ${from}: ${same} ${back}`); }
});
test('a swell is 1.56 x period squared long', () => { near(swellWavelength(1), 1.56, .005); near(swellWavelength(8), 99.9, .1); near(swellWavelength(12), 224.8, .1);
  // and the waves of a swell alone are about that long
  for (const period of [6, 9, 13]) { const few = fewWaves(state({ windSpeed: 0, swellPeriod: period })); let e = 0, l = 0; for (let j = 0; j < few.length; j += WAVE) { const s = few[j + 3] ** 2 + few[j + 4] ** 2; e += s; l += s * Math.PI * 2 * few[j + 5]; } near(l / e / swellWavelength(period), 1, .12, `${period} s`); } });
test('both tiers are as high as the weather says', () => {
  for (const o of seas) { const s = state(o), p = patchWaves(s); near(high(p.found), s.height, .01); near(high(fewWaves(s)), s.height, .01); assert.equal(p.start.length, CELLS * CELLS * PATCHES.length * 4); assert.ok(p.start.every(Number.isFinite)); }
  near(state({ windSpeed: 0, swellHeight: 2 }).height, 2, .01, 'a swell alone'); assert.ok(state(seas[0]).height < .5 && state({ windSpeed: 15, swellHeight: 0 }).height > 2.3);
  // JONSWAP by hand for 10 m/s over 50 km: Hs = .0016 sqrt(g F) U / g ... about 1.6 m
  near(state({ windSpeed: 10, fetch: 50, swellHeight: 0 }).height, 1.6, .25); near(state({ windSpeed: 5, fetch: 1e5, swellHeight: 0 }).height, state({ windSpeed: 5, fetch: 1e4, swellHeight: 0 }).height, 1e-9, 'no higher than the wind can raise it');
  const storm = state({ windSpeed: 40, fetch: 800, swellHeight: 12, swellPeriod: 15 }); near(storm.height, SEA_WAVES.most, 1e-9); near(high(patchWaves(storm).found), SEA_WAVES.most, .03, 'a typhoon is held down');
  assert.equal(high(patchWaves(state({ windSpeed: 0, swellHeight: 0 })).found), 0);
});
test('the height at a place: the same twice, bell shaped, with its slope, and again after LOOP seconds', () => {
  const s = state(seas[1]), rows = patchWaves(s).found, at = (x, z, t, chop = 1) => addUp(rows, x, z, t, chop, 1, 1600); assert.deepEqual(at(3, 4, 5), at(3, 4, 5)); near(at(3, 4, 5).height, at(3, 4, 5 + LOOP).height, 1e-6);
  let sum = 0, n = 0; for (let x = 0; x < 1000; x += 37) for (let z = 0; z < 1000; z += 41) { sum += at(x, z, 7, 0).height ** 2; n++; } near(4 * Math.sqrt(sum / n), s.height, s.height * .12, 'measured on the water');
  const h = .01, a = at(50, 60, 7, 0); near(a.slope[0], (at(50 + h, 60, 7, 0).height - at(50 - h, 60, 7, 0).height) / 2 / h, 1e-4); near(a.slope[1], (at(50, 60 + h, 7, 0).height - at(50, 60 - h, 7, 0).height) / 2 / h, 1e-4);
  assert.ok(Math.sqrt(energyFrom(rows, 1600)) < s.height * .03, 'what 1600 waves leave out is small');
});
test('no waves where the water is 0 deep, at a bank, on land; the whole sea far out', () => {
  const calm = (d, shore, h = 4) => calmShare(d, shore, h, SEA_WAVES); for (const d of [0, -1, -50]) assert.equal(calm(d), 0); for (const d of [0, -3]) assert.equal(calm(30, d), 0);
  assert.equal(calm(undefined), 1); assert.equal(calm(Infinity, 500), 1); near(calm(100, 100), 1, 1e-6); let was = 0; for (let d = .1; d < 30; d += .1) { const now = calm(d); assert.ok(now > was && now * 4 <= d * SEA_WAVES.shallowShare + 1e-9, `${d} m`); was = now; }
});
test('white crests: none in light air, about a hundredth of the sea at 10 m/s, more in a gale', () => {
  const share = U => { const s = state({ windSpeed: U }), rows = patchWaves(s).found, [edge, steep] = breaking({ ...SEA_WAVES, windSpeed: U }, steepnessOf(rows)), spread = Math.sqrt(steepnessOf(rows)); assert.ok(steep > 0); let n = 0; for (let i = 0; i < 20000; i++) { const z = -6 + 12 * (i + .5) / 20000; if (1 + z * spread < edge) n += Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) * 12 / 20000; } return n; };
  assert.ok(share(2) < 1e-4); near(share(10), .01, .002); assert.ok(share(16) > .03); assert.ok(breaking({ ...SEA_WAVES, foam: 0 }, .03)[0] < -5, 'foam 0');
});
test('the sheet: small cells near by, large ones far off, facing up, closed', () => {
  const { position, spacing, index } = seaSheet({ near: .5, far: 3000, around: 96 }), at = i => [position[i * 3], position[i * 3 + 2]], n = position.length / 3; assert.equal(spacing.length, n); assert.ok(n < 12000); assert.equal(spacing[0], .5); assert.ok(spacing.at(-1) > 100); near(Math.hypot(...at(n - 1)), 3000, .01);
  const edges = new Map(); for (let i = 0; i < index.length; i += 3) { const t = [...index.slice(i, i + 3)], [a, b, c] = t.map(at); assert.ok((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0, 'a triangle seen from above'); for (const [p, q] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) { const k = Math.min(p, q) * n + Math.max(p, q); edges.set(k, (edges.get(k) ?? 0) + 1); } }
  assert.equal([...edges.values()].filter(v => v === 1).length, 96, 'open only at the rim'); assert.ok([...edges.values()].every(v => v <= 2));
});

test('old foam in lines: off unless asked for, none in a breeze, all of it in a storm', () => {
  assert.equal(SEA_WAVES.streaks, 0); const at = (windSpeed, streaks = 1) => streaked({ windSpeed, streaks }); for (const U of [0, 3, 6]) assert.equal(at(U), 0); assert.equal(at(30, 0), 0);
  let was = 0; for (let U = 6.5; U <= 16; U += .5) { const now = at(U); assert.ok(now > was, `${U} m/s`); was = now; } assert.equal(at(16), 1); assert.equal(at(40), 1); near(at(11), .5, .01); near(at(40, .4), .4, 1e-9);
});
