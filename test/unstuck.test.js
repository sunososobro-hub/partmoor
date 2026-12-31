import test from 'node:test';
import assert from 'node:assert/strict';
import { createStuck, stepStuck, findWayOut } from '../src/people/move/unstuck.js';

const push = (seconds, speed, options) => {
  const stuck = createStuck();
  let offered = false;
  for (let t = 0; t < seconds; t += 0.1) offered = stepStuck(stuck, speed * t, 0, true, 0.1, 1, options);
  return offered;
};
// a wall along x = 1; on this side only z < -3 has room, behind the wall everything does
const ground = { isClear: (a, b) => (a.x - 1) * (b.x - 1) > 0, isFree: (x, z) => x > 1.1 || (x < 0.9 && z < -3) };

test('unstuck: told after four seconds of pushing that get nowhere', () => {
  assert.equal(push(3.5, 0), false);
  assert.equal(push(4.5, 0), true);
  assert.equal(push(10, 1), false);
  assert.equal(push(2, 0, { after: 1 }), true);
});

test('unstuck: not told of somebody standing, nor while waiting', () => {
  const stuck = createStuck();
  for (let i = 0; i < 100; i++) assert.equal(stepStuck(stuck, 0, 0, false, 0.1), false);
  Object.assign(stuck, { pushed: 0, wait: 20 });
  for (let i = 0; i < 100; i++) assert.equal(stepStuck(stuck, 0, 0, true, 0.1), false);
});

test('unstuck: set on free ground on the same side of the wall, never behind it', () => {
  const to = findWayOut({ x: 0.55, z: 0 }, ground);
  assert.ok(to.x < 0.9 && to.z < -3);
  assert.equal(findWayOut({ x: 0.55, z: 0 }, { ...ground, isFree: x => x > 1.1 }), null);
});

test('unstuck: the place nearest to where it is told to go, in map units of any scale', () => {
  const open = { isClear: () => true, isFree: () => true };
  const to = findWayOut({ x: 0, z: 0 }, open, 1, { x: 3, z: 0 });
  assert.ok(Math.hypot(to.x - 3, to.z) < 0.3);
  const near = findWayOut({ x: 0, z: 0 }, open, 10);
  assert.ok(Math.abs(Math.hypot(near.x, near.z) - 10) < 0.01);
});
