import test from 'node:test'; import assert from 'node:assert/strict';
import { nextMode } from '../src/control/modelist.js';
test('mode list: up and down go round the ends', () => {
  assert.equal(nextMode(['a', 'b', 'c'], 'a', -1), 'c'); assert.equal(nextMode(['a', 'b', 'c'], 'c', 1), 'a'); assert.equal(nextMode(['a', 'b', 'c'], 'a', 1), 'b');
  assert.equal(nextMode(['a', 'b'], 'gone', 1), 'a'); assert.equal(nextMode([], 'a', 1), null);
});
