import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groundAlpineShare } from '../src/ground.js';

const profile = {
  heightRange: [500, 1500], raggedHeight: 200, slopeRange: [.2, .8],
  distanceRange: [100, 300], usageRange: [0, .2], patchSize: [100, 200], patchOffset: 3,
  bounds: [-400, -600, 400, 600], gentleColors: [[.2,.3,.4],[.4,.5,.6]],
  steepColors: [[.1,.1,.1],[.3,.3,.3]], brightnessRange: [.7,1.3], brightnessMix: .5
};
const input = {at: [40,-30], height: 1000, slope: .1, distance: 400, usage: 0};
const mid = () => .5;

test('alpine altitude, slope, near fade, and built-up fade have matching endpoints', () => {
  assert.equal(groundAlpineShare(input, profile, mid), .5);
  assert.equal(groundAlpineShare({...input, height: 100}, profile, mid), 0);
  assert.equal(groundAlpineShare({...input, height: 1600}, profile, mid), 1);
  assert.equal(groundAlpineShare({...input, height: 1600, distance: 200}, profile, mid), .5);
  assert.equal(groundAlpineShare({...input, height: 1600, usage: .1}, profile, mid), .5);
  assert.ok(groundAlpineShare({...input, slope: .9}, profile, mid) > .5);
  assert.ok(groundAlpineShare(input, profile, () => 1) > groundAlpineShare(input, profile, () => 0));
});

test('guard avoids noise outside the area or material transition', () => {
  const unexpected = () => assert.fail('noise must not run here');
  for (const change of [{enabled: 0}, {at: [-400,0]}, {at:[400,0]}, {at:[0,-600]}, {at:[0,600]},
    {height: 200}, {distance: 100}, {usage: .2}]) {
    assert.equal(groundAlpineShare({...input,...change}, profile, unexpected), 0);
  }
  assert.ok(groundAlpineShare({...input, at:[500,0]}, {...profile, bounds:undefined}, mid) > 0);
  let coords;
  groundAlpineShare(input, profile, (x,z) => { coords=[x,z]; return .5; });
  assert.deepEqual(coords,[3.4, 2.85]);
});

test('the default integer world noise is deterministic including negative coordinates', () => {
  const shares = [-350, -170, -50, 0, 35, 170, 350].map(x => groundAlpineShare({...input,at:[x,-47]}, profile));
  assert.ok(shares.every(x => Number.isFinite(x) && x >= 0 && x <= 1));
  assert.ok(new Set(shares).size > 3);
  assert.deepEqual(shares, [-350, -170, -50, 0, 35, 170, 350].map(x => groundAlpineShare({...input,at:[x,-47]}, profile)));
});
