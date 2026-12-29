import test from 'node:test'; import assert from 'node:assert/strict';
import { titleLines } from '../src/av/titlesign.js';
test('title: up to three on one line, more on two, a break of one\'s own wins', () => {
  const rows = s => titleLines(s).map(l => l.join(''));
  assert.deepEqual(rows('鬼島'), ['鬼島']); assert.deepEqual(rows('打鬼島'), ['打鬼島']); assert.deepEqual(rows('屍戰鬼島'), ['屍戰', '鬼島']);
  assert.deepEqual(rows('一二三四五'), ['一二三', '四五']); assert.deepEqual(rows('一二三四五六'), ['一二三', '四五六']); assert.deepEqual(rows('屍\n戰鬼島'), ['屍', '戰鬼島']);
});
