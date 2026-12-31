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
