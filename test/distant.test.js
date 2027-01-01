// The trees beyond the last pictures (#1207 of tin-apocalypse): which ones are left, how far, and where the land is a ridge. No drawing.
import test from 'node:test'; import assert from 'node:assert/strict';
import { forestRules } from '../src/forest.js'; import { FOREST_DISTANT, distantEnd, distantShare, ridgeAt } from '../src/world/land/forest/distant.js';

test('sparse lists some of the very trees of the near wood, and the first of them stay', () => {
  const o = { seed: 3, spacing: 4.5, height: (x, z) => x * .2 }, r = forestRules(o), key = p => [p.kind, p.x, p.y, p.z, p.scale, p.yaw, p.hue].join(), all = new Set(r.big(0, 0, 216, 216).map(key));
  let last = null; for (const share of [1, .5, .2, 1 / 9, .05]) { const l = r.sparse(0, 0, 216, 216, share), keys = new Set(l.map(key)); for (const k of keys) assert.ok(all.has(k), 'not a tree of the near wood'); if (last) for (const k of keys) assert.ok(last.has(k), 'fewer must not bring new ones'); assert.ok(Math.abs(keys.size / all.size - share) < .06, `${keys.size} of ${all.size} at ${share}`); last = keys; }
  const parts = [[0, 0, 100, 216], [100, 0, 216, 216]].flatMap(a => r.sparse(...a, .1)).map(key); assert.deepEqual(parts.sort(), [...new Set(r.sparse(0, 0, 216, 216, .1).map(key))].sort(), 'squares fit together');
});
test('fewer the farther away, more on a ridge, none beyond the end', () => {
  const o = FOREST_DISTANT; for (let d = 340, was = 2; d < 1600; d += 60) { const s = distantShare(o, 340, d); assert.ok(s < was && distantShare(o, 340, d, 1) > s); was = s; }
  for (const rank of [.02, .1, .3, .5]) { const end = distantEnd(o, 340, rank, 0); assert.ok(end === o.to || Math.abs(distantShare(o, 340, end) - rank) < .01); assert.ok(distantEnd(o, 340, rank, 1) >= end); } assert.equal(distantEnd(o, 340, .99, 0), 0);
});
test('a ridge, whichever way it runs; no slope, plain or valley', () => {
  const at = h => ridgeAt(FOREST_DISTANT, h, 10, 20); for (let a = 0; a < 3.2; a += .2) { const across = (x, z) => (x - 10) * Math.cos(a) + (z - 20) * Math.sin(a); assert.ok(at((x, z) => -Math.abs(across(x, z)) * .4) > .9, `ridge ${a}`); assert.equal(at((x, z) => across(x, z) * .8), 0); assert.equal(at((x, z) => Math.abs(across(x, z)) * .4), 0); }
});
