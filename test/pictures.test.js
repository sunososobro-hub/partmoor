import test from 'node:test'; import assert from 'node:assert/strict';
import { createPictures, fitPicture } from '../src/pictures.js';
import { createWarmup } from '../src/warmup.js';

test('pictures: size keeps its shape; without a worker read gives null and open works in the page', async () => {
  assert.deepEqual(fitPicture(2048, 1024, 512), { width: 512, height: 256 }); assert.deepEqual(fitPicture(100, 50, 512), { width: 100, height: 50 });
  const made = []; globalThis.createImageBitmap = async (from, o) => { const b = { width: o?.resizeWidth ?? 2048, height: o?.resizeHeight ?? 1024, close() {} }; made.push(b.width); return b; };
  const p = createPictures(); assert.equal(await p.read('a.png', 64), null); assert.equal((await p.open({}, {}, 512)).width, 512); assert.deepEqual(made, [2048, 512]);
  delete globalThis.createImageBitmap;
});
test('warmup: who shares a material with what is being prepared waits for it', async () => {
  const material = {}, mesh = { material, frustumCulled: true, traverse(f) { f(this); } };
  const renderer = { isWebGPURenderer: true, getRenderTarget: () => null, setRenderTarget() {}, compileAsync: async () => {} };
  const w = createWarmup({}, { renderer, scene: {}, camera: {} });
  assert.equal(w.waiting(mesh), null); const first = w.prepare(mesh); assert.equal(w.waiting({ material }), first); assert.equal(w.waiting({ material: {} }), null); await first; assert.equal(w.waiting(mesh), null);
});
test('warmup: an object that cannot be walked through still does not reject', async () => {
  const renderer = { isWebGPURenderer: true, getRenderTarget: () => null, setRenderTarget() {}, compileAsync: async () => {} }, warn = console.warn; console.warn = () => {};
  try { await createWarmup({}, { renderer, scene: {}, camera: {} }).prepare({ traverse() { throw new Error('no'); } }); } finally { console.warn = warn; }
});
