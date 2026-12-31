import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSwim } from '../src/people/move/swim.js';

const run = (swim, input, seconds) => { let s; for (let t = 0; t < seconds; t += 0.05) s = swim.step(input, 0.05); return s; };

test('walking in the eyes come down with the ground, and float when it is too deep to stand', () => {
  const swim = createSwim();
  assert.equal(swim.step({ depth: -2 }, 0.1).eye, 3.6);
  const wading = swim.step({ depth: 1 }, 0.1);
  assert.ok(Math.abs(wading.eye - 0.6) < 1e-9 && !wading.afloat);
  const floating = run(swim, { depth: 4 }, 1);
  assert.ok(floating.afloat && !floating.under && floating.eye === 0.3);
  const out = swim.step({ depth: 0 }, 0.05);
  assert.ok(Math.abs(out.eye - 1.6) < 0.06 && !out.afloat, `${out.eye}`);
});

test('looking down puts the face in, and costs no breath', () => {
  const swim = createSwim();
  const s = run(swim, { depth: 4, pitch: 0.8 }, 30);
  assert.ok(s.under && Math.abs(s.eye + 0.25) < 1e-9);
  assert.equal(s.breath, 1);
});

test('diving goes down to above the bottom, and out of breath one comes up by oneself', () => {
  const swim = createSwim({ breath: 6 });
  run(swim, { depth: 3 }, 1);
  const down = run(swim, { depth: 3, dive: true }, 3);
  assert.ok(down.diving && Math.abs(down.eye + 2.4) < 1e-9 && down.breath < 1, `${down.eye}`);
  const spent = run(swim, { depth: 3, dive: true }, 8);
  assert.ok(spent.tired && !spent.diving && spent.eye === 0.3);
  const rested = run(swim, { depth: 3 }, 6);
  assert.ok(!rested.tired && rested.breath === 1);
});

test('the eyes never go into the bottom, and there is no diving where it is shallow', () => {
  const swim = createSwim();
  run(swim, { depth: 6 }, 1);
  assert.equal(run(swim, { depth: 6, dive: true }, 5).eye, -4);
  assert.ok(Math.abs(swim.step({ depth: 2, dive: true }, 0.05).eye + 1.4) < 1e-9);
  const shallow = createSwim();
  run(shallow, { depth: 1.35 }, 1);
  assert.equal(run(shallow, { depth: 1.35, dive: true, pitch: 1 }, 2).diving, false);
});

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
const free = () => { const swim = createSwim({ float: 0.6, hold: true, dive: 30 }); run(swim, { depth: 8 }, 1); return swim; };

test('with hold, letting go under water stays at that depth, with no breath to run out of', () => {
  const swim = free();
  const down = run(swim, { depth: 8, dive: true }, 3);
  assert.ok(down.diving && down.under && down.eye < -2.5, `${down.eye}`);
  const after = run(swim, { depth: 8 }, 60);
  near(after.eye, down.eye);
  assert.ok(after.diving && after.breath === 1 && !after.tired);
  // looking about moves nothing
  near(run(swim, { depth: 8, pitch: 1.2 }, 5).eye, down.eye);
  near(run(swim, { depth: 8, pitch: -1.2 }, 5).eye, down.eye);
});

test('with hold, one swims where one looks, and the buttons go up and down', () => {
  const swim = free();
  const down = run(swim, { depth: 8, pitch: 0.8, forward: 1 }, 3).eye;
  assert.ok(down < -1.5, `${down}`);
  const up = run(swim, { depth: 8, pitch: -0.5, forward: 1 }, 1).eye;
  assert.ok(up > down + 0.3, `${up}`);
  near(swim.step({ depth: 8, up: true }, 0.5).eye, up + 0.5);
  // backwards, the other way
  assert.ok(run(swim, { depth: 8, pitch: 0.8, forward: -1 }, 0.2).eye > up + 0.5);
});

test('with hold, never into the bottom nor out of the water, and at the surface one floats again', () => {
  const swim = free();
  near(run(swim, { depth: 8, dive: true }, 20).eye, -7.4);
  // never faster than rise, all buttons and the look together
  near(swim.step({ depth: 8, up: true, pitch: -1.5, forward: 5 }, 0.1).eye, -7.3);
  const top = run(swim, { depth: 8, up: true }, 20);
  assert.ok(top.eye === 0.6 && !top.under && !top.diving, `${top.eye}`);
  // a slight look down at the surface goes along it, a long one puts the face in
  near(run(swim, { depth: 8, pitch: 0.2, forward: 1 }, 3).eye, 0.6);
  near(run(swim, { depth: 8, pitch: 0.8 }, 3).eye, -0.25);
});

test('with hold, the bottom lifts one towards the shore, where one stands up as before', () => {
  const swim = free();
  run(swim, { depth: 8, dive: true }, 20);
  for (let depth = 8; depth > 0; depth -= 0.02) {
    const s = swim.step({ depth, pitch: 0.2 }, 0.05);
    assert.ok(s.eye >= Math.min(0.6, -depth + 0.6) - 1e-9, `${depth}: ${s.eye}`);
  }
  const out = run(swim, { depth: 0 }, 2);
  assert.ok(!out.afloat && !out.diving && out.eye === 1.6);
  // and no going down where it is shallow
  assert.equal(run(swim, { depth: 1.35, dive: true }, 3).under, false);
});
