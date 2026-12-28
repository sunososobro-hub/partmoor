import test from 'node:test'; import assert from 'node:assert/strict';
import { sendChangedAttributes, sendChangedNumbers } from '../src/sendless.js';
import { keepShaders, buildShadersBeside } from '../src/keepshaders.js';

test('sendless: a buffer is sent again only after needsUpdate', () => {
  let n = 0; const b = { updateAttribute: () => n++, getBufferAttribute: a => a.data ?? a }, buf = { version: 1 };
  assert.equal(sendChangedAttributes(b), true); b.updateAttribute({ data: buf }); b.updateAttribute({ data: buf }); assert.equal(n, 1); buf.version++; b.updateAttribute({ data: buf }); assert.equal(n, 2);
});
function card() {
  const data = { buffer: new Float32Array(8) }, calls = [];
  const b = { isWebGPUBackend: true, get: () => data, device: { queue: { writeBuffer: (to, at, from, start, count) => { calls.push(count); to.set(from.subarray(start, start + count), at / 4); } } },
    updateBinding: ({ buffer }) => { calls.push(buffer.length); data.buffer.set(buffer); } };
  sendChangedNumbers(b); return { b, data, calls };
}
test('sendless: scattered changes go in one piece; a table only when it changes or has a new buffer', () => {
  const { b, data, calls } = card(), binding = { buffer: new Float32Array([1, 2, 3, 4, 5, 6, 7, 8]), updateRanges: [] };
  b.updateBinding(binding); b.updateBinding(binding); assert.deepEqual(calls, [8]);
  binding.buffer[1] = 20; binding.buffer[6] = 70; binding.updateRanges = [{ start: 1, count: 1 }, { start: 6, count: 1 }]; b.updateBinding(binding);
  assert.deepEqual(calls, [8, 6]); assert.deepEqual(data.buffer, binding.buffer);
  data.buffer = new Float32Array(8); binding.updateRanges = []; b.updateBinding(binding); assert.deepEqual(data.buffer, binding.buffer);
});
test('sendless: numbers put back after a partial send still reach the card', () => {
  const { b, data } = card(), binding = { buffer: new Float32Array(8), updateRanges: [] };
  b.updateBinding(binding);
  binding.buffer[2] = 5; binding.updateRanges = [{ start: 2, count: 1 }]; b.updateBinding(binding);
  binding.buffer[2] = 0; binding.updateRanges = []; b.updateBinding(binding); assert.equal(data.buffer[2], 0);
});
test('keepshaders: the last user never goes; a changed three.js is left alone', () => {
  const state = { usedTimes: 1 }, release = () => {}, create = () => {};
  const nodes = { nodeBuilderCache: new Map([['k', state]]), get: () => ({ nodeBuilderState: state }), getForRenderCacheKey: () => 'k', delete: () => 'gone' };
  const renderer = { _nodes: nodes, _pipelines: { _releasePipeline: release, _releaseProgram: release } };
  const count = keepShaders(renderer), object = { isRenderObject: true, material: {} };
  assert.equal(nodes.delete(object), 'gone'); nodes.delete(object); assert.equal(state.usedTimes, 2); assert.equal(count(), 1);
  assert.equal(keepShaders({}), null); assert.equal(buildShadersBeside({ backend: {} }), false);
  const seen = [], r = { _pipelines: { isReady: create }, backend: { isWebGPUBackend: true, createRenderPipeline: (o, p) => seen.push(p) } };
  assert.equal(buildShadersBeside(r), true); r.backend.createRenderPipeline({ object: {} }, null); r.backend.createRenderPipeline({ object: { isQuadMesh: true } }, null); assert.deepEqual(seen, [[], null]);
});
