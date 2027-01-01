import test from 'node:test';
import assert from 'node:assert/strict';
import { pickInteraction } from '../src/control/play/interact.js';

const door = { label: '開門', x: 10, z: 0 }, car = { label: '上車', x: 0, z: 10 };

test('interact: nothing in reach, nothing to do', () => {
  assert.equal(pickInteraction([], { x: 0, z: 0, yaw: 0 }), null);
});

test('interact: the one looked at wins; yaw 0 is towards +x and grows towards +z', () => {
  assert.equal(pickInteraction([door, car], { x: 0, z: 0, yaw: 0.2 }), door);
  assert.equal(pickInteraction([door, car], { x: 0, z: 0, yaw: Math.PI / 2 }), car);
});

test('interact: a whole turn more is the same look', () => {
  assert.equal(pickInteraction([car, door], { x: 0, z: 0, yaw: -2 * Math.PI }), door);
});

test('interact: any list that can be walked, the first of equals', () => {
  const twin = { ...door };
  assert.equal(pickInteraction(new Set([door, twin]), { x: 0, z: 0, yaw: 0 }), door);
});
