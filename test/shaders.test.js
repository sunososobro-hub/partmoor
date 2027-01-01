import test from 'node:test'; import assert from 'node:assert/strict';
import { sendChangedAttributes, sendChangedNumbers } from '../src/sendless.js';
import { keepShaders, buildShadersBeside, spreadShaders } from '../src/keepshaders.js';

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
function drawing() {
  const states = new Map(), drawn = [], nodes = { nodeBuilderCache: new Map(), get: o => { if (!states.has(o)) states.set(o, {}); return states.get(o); }, getForRenderCacheKey: o => o.key,
    getForRender(o) { const s = this.get(o); if (!s.nodeBuilderState) { s.nodeBuilderState = this.nodeBuilderCache.get(o.key) ?? {}; this.nodeBuilderCache.set(o.key, s.nodeBuilderState); } return s.nodeBuilderState; } };
  const r = { _nodes: nodes, _objects: { get: object => object }, _currentRenderBundle: null, _renderObjectDirect(object) { nodes.getForRender(object); drawn.push(object.key); } }; r._handleObjectFunction = r._renderObjectDirect;
  return { r, nodes, draw: list => { drawn.length = 0; for (const o of list) r._handleObjectFunction(o, o.material ?? {}); return drawn.join(''); } };
}
test('spreadshaders: one new kind a frame when it takes long, those known already always', () => {
  const { r, nodes, draw } = drawing(); let frame = 1; const left = spreadShaders(r, { ms: 0, frame: () => frame }), all = ['a', 'b', 'b', 'c'].map(key => ({ key }));
  assert.equal(r._handleObjectFunction, r._renderObjectDirect); assert.equal(draw(all), 'a'); assert.equal(draw(all), 'a', 'the same frame'); frame++; assert.equal(draw(all), 'abb'); frame++; assert.equal(draw(all), 'abbc'); assert.equal(left(), 7);
  // not held back: what covers the picture, shadow maps, bundles, and what was written beside the game
  frame++; assert.equal(draw([{ key: 'd' }, { key: 'e', isQuadMesh: true }, { key: 'f', material: { isShadowPassMaterial: true } }, { key: 'g' }]), 'def');
  nodes.getForRender({ key: 'h' }); assert.equal(draw([{ key: 'h' }]), 'h'); r._currentRenderBundle = {}; assert.equal(draw([{ key: 'i' }]), 'i');
});
test('spreadshaders: quick ones all come at once, and a changed three.js is left alone', () => {
  const { r, draw } = drawing(); const left = spreadShaders(r, { ms: 1000 }); assert.equal(draw(['a', 'b', 'c'].map(key => ({ key }))), 'abc'); assert.equal(left(), 0);
  const other = { _renderObjectDirect() {}, _nodes: {} }, was = other._renderObjectDirect; assert.equal(spreadShaders(other), null); assert.equal(other._renderObjectDirect, was); assert.equal(spreadShaders(undefined), null);
});
