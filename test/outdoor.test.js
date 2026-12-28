// outdoor: the numbers of each hour. What it looks like is in outdoor.mjs.
import test from 'node:test'; import assert from 'node:assert/strict'; import { outdoorMoment, OUTDOOR_KEYS } from '../src/outdoor.js';
const L = c => c[0] * .2126 + c[1] * .7152 + c[2] * .0722;
test('no jumps while the sun moves', () => { let last = outdoorMoment(60); for (let el = 60; el > -40; el -= .25) { const m = outdoorMoment(el); for (const n of ['zenith', 'horizon', 'glow', 'sun', 'fill', 'ground']) m[n].forEach((v, i) => assert.ok(v >= 0 && Math.abs(v - last[n][i]) < .16, `${n} at ${el}`)); last = m; } });
test('the sun is gone below the horizon, then the moon lights the way', () => { assert.equal(L(outdoorMoment(-5).sun), 0); assert.equal(outdoorMoment(0).moon, 0); assert.equal(outdoorMoment(-20).moon, 1); assert.ok(L(outdoorMoment(-20).fill) > .15); });
test('shadows by day: clearly darker than the sun, clearly not black, and the ground sends back warm light', () => { const m = outdoorMoment(45), open = Math.PI * (.45 * L(m.horizon) + .55 * L(m.zenith)) + L(m.fill), r = L(m.sun) * .7 / open; assert.ok(r > 1.5 && r < 5, String(r)); assert.ok(m.ground[0] > m.ground[2]); });
test('overcast: hardly any sun, a sky brighter overhead, thicker air; at night it stays dark', () => { const c = outdoorMoment(45, { clouds: 1 }), n = outdoorMoment(-20, { clouds: 1 }); assert.ok(L(c.sun) < .3 && L(c.zenith) > L(c.horizon) && c.air > outdoorMoment(45).air); assert.ok(L(n.zenith) < .05); });
test('a game can bring its own table', () => { assert.equal(outdoorMoment(50, { keys: OUTDOOR_KEYS.map(k => ({ ...k, exposure: 2 })) }).exposure, 2); });
test('night-only fill improves surfaces without lifting sky or exposure', () => {
  for (const clouds of [0, .85, 1]) {
    assert.deepEqual(outdoorMoment(20, { clouds, nightFill: 1.8 }), outdoorMoment(20, { clouds }));
    const base = outdoorMoment(-20, { clouds }), lift = outdoorMoment(-20, { clouds, nightFill: 1.8 });
    for (const key of ['zenith', 'horizon', 'glow', 'moon', 'sun', 'air', 'mist', 'exposure']) assert.deepEqual(lift[key], base[key], key);
    assert.ok(L(lift.fill) > L(base.fill) * 1.79 && L(lift.ground) > L(base.ground));
    assert.deepEqual(outdoorMoment(-20, { clouds, nightFill: NaN }), base);
    assert.deepEqual(outdoorMoment(-20, { clouds, nightFill: 100 }), outdoorMoment(-20, { clouds, nightFill: 3 }));
    assert.ok(L(outdoorMoment(-20, { clouds, nightFill: 0 }).fill) === 0);
  }
  let previous = outdoorMoment(0, { nightFill: 1.8 });
  for (let el = -.1; el >= -10; el -= .1) {
    const next = outdoorMoment(el, { nightFill: 1.8 });
    assert.ok(Math.abs(L(next.fill) - L(previous.fill)) < .02, String(el)); previous = next;
  }
});
