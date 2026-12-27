import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepGearedEngine, stepCvtEngine } from '../src/engine.js';

const run = (speed, throttle, steps = 120, spec) => {
  let s = { rpm: 0, gear: 0, shift: 0 };
  for (let i = 0; i < steps; i++) s = stepGearedEngine(s, { speed, throttle, handbrake: false }, 20, 1 / 60, spec);
  return s;
};

test('geared: stands in first, climbs to the top gear, the game gives the gears', () => {
  assert.equal(run(0, 0).gear, 0);
  assert.equal(run(19, 1, 600).gear, 4);
  assert.equal(run(19, 1, 600, { edges: [0.5, 1] }).gear, 1);
});

test('geared: a change cuts the power for a moment', () => {
  const s = stepGearedEngine({ rpm: 0.9, gear: 0, shift: 0 }, { speed: 6, throttle: 1, handbrake: false }, 20, 1 / 60);
  assert.equal(s.gear, 1);
  assert.equal(s.shift, 0.15);
  assert.ok(s.rpm < 0.9);
});

test('cvt: revs run ahead of the speed; braking takes the throttle away', () => {
  const go = stepCvtEngine(0, { speed: 0, throttle: 1, handbrake: false }, 20, 0.5);
  assert.ok(go.rpm > 0.5 && go.driveGain > 0);
  const brake = stepCvtEngine(go.rpm, { speed: 0, throttle: 1, handbrake: true }, 20, 2);
  assert.ok(brake.rpm < 0.05 && brake.idleGain > brake.driveGain);
});
