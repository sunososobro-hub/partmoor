import test from 'node:test'; import assert from 'node:assert/strict';
import { canSendAgain, createBehind, freePictures } from '../src/perf/card/behind.js';

const picture = (more = {}) => { const t = { isTexture: true, version: 1, image: { width: 512, height: 512, data: new Uint8Array(4) }, gone: 0, dispose() { t.gone++; }, ...more }; return t; };
const renderer = (...all) => ({ sent: 0, _textures: { _tracked: new Set(all.map(t => ({ deref: () => t }))) }, backend: { device: { queue: { submit() { this.count = (this.count || 0) + 1; } } } } });

test('behind: only a picture the page still has is taken off the card', () => {
  assert.equal(canSendAgain(picture()), true);
  assert.equal(canSendAgain(picture({ image: { width: 9, height: 9, close() {} } })), true, 'an ImageBitmap');
  assert.equal(canSendAgain(picture({ image: { width: 0, height: 0, close() {} } })), false, 'one that was closed');
  assert.equal(canSendAgain(picture({ image: { width: 9, height: 9, complete: true, naturalWidth: 9 } })), true, 'an <img>');
  assert.equal(canSendAgain(picture({ image: { width: 9, height: 9, complete: false, naturalWidth: 0 } })), false);
  assert.equal(canSendAgain(picture({ image: { width: 9, height: 9, data: null } })), false, 'given up after it was sent');
  assert.equal(canSendAgain(picture({ image: { width: 9, height: 9, data: new Uint8Array(0) } })), false, 'handed to a worker');
  assert.equal(canSendAgain(picture({ image: { width: 9, height: 9 } })), false, 'size only: made on the card');
  for (const kind of ['isRenderTargetTexture', 'isDepthTexture', 'isStorageTexture', 'isVideoTexture', 'isFramebufferTexture']) assert.equal(canSendAgain(picture({ [kind]: true })), false, kind);
  assert.equal(canSendAgain(picture({ version: 0 })), false);
  const bitmap = { width: 9, height: 9, close() {} };
  assert.equal(canSendAgain(picture({ image: Array(6).fill(bitmap) })), true, 'a cube'); assert.equal(canSendAgain(picture({ image: [bitmap, null] })), false);
  assert.equal(canSendAgain(picture({ image: { width: 9, height: 9 }, mipmaps: [{ data: new Uint8Array(4) }] })), true, 'compressed');
  assert.equal(canSendAgain(picture({ image: { width: 9, height: 9 }, mipmaps: [{ data: new Uint8Array(4) }, { data: null }] })), false);
});
test('behind: small ones, and what the game wants kept, stay; the browser is told to do it', () => {
  const big = picture({ layerUpdates: new Set([1]), clearLayerUpdates() { this.layerUpdates.clear(); } }), small = picture({ image: { width: 8, height: 8, data: new Uint8Array(4) } }), mine = picture();
  const layers = picture({ image: { width: 128, height: 128, depth: 8, data: new Uint8Array(4) } }), target = { isRenderTarget: true, gone: 0, dispose() { this.gone++; } };
  const r = renderer(big, small, mine, layers), { textures, targets } = freePictures(r, { keep: t => t === mine, targets: [target, null] });
  assert.deepEqual(textures, [big, layers]); assert.equal(targets, 1); assert.equal(target.gone, 1);
  assert.deepEqual([big.gone, small.gone, mine.gone, layers.gone], [1, 0, 0, 1]); assert.equal(r.backend.device.queue.count, 1);
  assert.equal(big.layerUpdates.size, 0, 'sent whole, not only the layers that had changed');
});
test('behind: a three.js that has changed inside is left alone', () => {
  const target = { isRenderTarget: true, dispose() { assert.fail(); } };
  for (const r of [{}, null, { _textures: {} }, { _textures: { _tracked: 3 } }]) assert.equal(freePictures(r, { targets: [target] }), null);
});

function page(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] }); let heard = null, time = 0;
  const doc = { hidden: false, addEventListener: (_, f) => { heard = f; }, removeEventListener: () => { heard = null; } };
  return { doc, now: () => time, go(hidden) { doc.hidden = hidden; heard?.(); }, wait(ms) { time += ms; t.mock.timers.tick(ms); } };
}
test('behind: a quick look at another tab does nothing; a long one frees once, and it is told of the way back', t => {
  const p = page(t), one = picture({ layerUpdates: new Set(), clearLayerUpdates() { this.layerUpdates.clear(); } }), r = renderer(one), told = [];
  const b = createBehind({ document: p.doc, now: p.now, renderer: () => r, onFree: f => told.push(['free', f.textures.length]), onBack: s => told.push(['back', s]) });
  p.go(true); p.wait(29000); p.go(false); p.wait(60000); assert.equal(one.gone, 0); assert.deepEqual(told, []);
  p.go(true); p.wait(30000); assert.equal(b.isFree, true); p.wait(600000); assert.equal(one.gone, 1, 'once');
  one.layerUpdates.add(2); p.go(false); assert.equal(one.layerUpdates.size, 0, 'a layer that changed meanwhile does not hide the others');
  assert.equal(b.isFree, false); assert.deepEqual(told, [['free', 1], ['back', 630]]);
  p.go(true); p.wait(30000); assert.equal(one.gone, 2, 'and the next time again'); b.destroy();
});
test('behind: opened behind another tab, and not ready yet: looked at again', t => {
  const p = page(t); let r = null; const one = picture(); p.doc.hidden = true;
  const b = createBehind({ document: p.doc, now: p.now, renderer: () => r });
  p.wait(30000); assert.equal(one.gone, 0); r = renderer(one); p.wait(30000); assert.equal(one.gone, 1);
  b.destroy(); p.go(false); p.go(true); p.wait(90000); assert.equal(one.gone, 1);
});
