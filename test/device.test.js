import test from 'node:test'; import assert from 'node:assert/strict';
import { classifyDevice, readDevice, createDevice } from '../src/data/device.js';

const env = ({ coarse = true, memory, cores, picture, noCard = false } = {}) => {
  const asked = { card: 0, dropped: 0 };
  return { asked, matchMedia: () => ({ matches: coarse }), navigator: { deviceMemory: memory, hardwareConcurrency: cores },
    document: { createElement: () => ({ getContext: () => { asked.card++; if (noCard) return null; return { MAX_TEXTURE_SIZE: 1, getParameter: () => picture, getExtension: () => ({ loseContext: () => asked.dropped++ }) }; } }) } };
};

test('a computer is a computer whatever else it says, and its graphics card is not asked', () => {
  const e = env({ coarse: false, memory: 2, cores: 2 });
  assert.deepEqual(readDevice({ env: e }), { isPhone: false }); assert.equal(e.asked.card, 0);
  assert.equal(createDevice({ env: e }).tier, 'computer'); assert.equal(createDevice({ env: e }).level, 0);
});

test('a phone is medium only with all three, weak when any is short or not told', () => {
  const full = { isPhone: true, memory: 8, cores: 8, largestPicture: 8192 };
  assert.equal(classifyDevice(full), 'medium');
  for (const [k, v] of [['memory', 4], ['cores', 6], ['largestPicture', 4096]]) assert.equal(classifyDevice({ ...full, [k]: v }), 'weak', k);
  for (const k of ['memory', 'cores', 'largestPicture']) assert.equal(classifyDevice({ ...full, [k]: undefined }), 'weak', k);
  assert.equal(classifyDevice({ ...full, memory: 4, cores: 6 }, { memory: 4, cores: 6 }), 'medium');
});

test('the graphics card is asked only when the memory is enough, and given back', () => {
  const little = env({ memory: 4, cores: 8, picture: 16384 }); assert.equal(createDevice({ env: little }).level, 2); assert.equal(little.asked.card, 0);
  const enough = env({ memory: 8, cores: 8, picture: 16384 }), d = createDevice({ env: enough });
  assert.equal(d.tier, 'medium'); assert.equal(d.level, 1); assert.equal(d.largestPicture, 16384); assert.deepEqual(enough.asked, { card: 1, dropped: 1 });
});

test('no window, no graphics card, own levels: no errors', () => {
  assert.equal(createDevice().tier, 'computer');
  assert.equal(createDevice({ env: env({ memory: 8, cores: 8, noCard: true }) }).tier, 'weak');
  assert.equal(createDevice({ env: { matchMedia: () => ({ matches: true }) } }).tier, 'weak');
  assert.equal(createDevice({ env: env({ memory: 4 }), levels: { weak: 3 } }).level, 3);
});
