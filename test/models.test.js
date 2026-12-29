import test from 'node:test'; import assert from 'node:assert/strict';
import { storedUrl, runJobs, createModelStore } from '../src/models.js'; import { createLampLight } from '../src/indoor.js';
const B = 'https://m.test/', files = { 'styles/a/furniture/cabin/bed.glb': '11.glb', 'styles/a/tex/oak.jpg': '22.jpg', 'styles/b/bed2.glb': '33.glb' };
test('library address -> stored file; pictures next door; everything else untouched', () => {
  assert.equal(storedUrl(B + 'abc/styles/a/furniture/cabin/bed.glb', B, 'abc', files), B + 'o/11.glb');
  assert.equal(storedUrl(B + 'abc/styles/a/furniture/cabin/../../tex/oak.jpg', B, 'abc', files), B + 'o/22.jpg');
  for (const u of ['https://other.test/x.jpg', 'blob:1', B + 'abc/styles/a/missing.glb']) assert.equal(storedUrl(u, B, 'abc', files), u);
});
test('one bad model does not stop the others', async () => { const got = [], bad = []; let most = 0, now = 0;
  await runJobs([1, 2, 3, 4, 5].map(n => async () => { most = Math.max(most, ++now); await new Promise(r => setTimeout(r, 2)); now--; if (n === 2) throw n; got.push(n); }), { atOnce: 2, onError: e => bad.push(e) });
  assert.deepEqual(got.sort(), [1, 3, 4, 5]); assert.deepEqual(bad, [2]); assert.equal(most, 2); });
import { levelFor } from '../src/crowd.js';
test('crowd: simpler bodies further away, no flicker on the border', () => { assert.deepEqual([1, 8, 30].map(d => levelFor(d, [7, 18])), [0, 1, 2]); assert.equal(levelFor(7.3, [7, 18], 0), 0); assert.equal(levelFor(6.7, [7, 18], 1), 1); assert.equal(levelFor(5, [7, 18], 1), 0); });
class Loader { constructor(m) { this.m = m; } setCrossOrigin() {} load(u, ok) { ok({ scene: this.m.f(u) }); } }
const T = { LoadingManager: class { setURLModifier(f) { this.f = f; } }, GLTFLoader: Loader, TextureLoader: Loader };
test('store: released version, found by name in whatever folder, unreachable = reject', async () => { const old = globalThis.fetch, asked = [];
  globalThis.fetch = async u => { asked.push(u.slice(B.length)); const v = { 'v/g/version.json': { ref: 'abc' }, 'r/abc.json': { ref: 'abc', files }, 'v/main.json': { ref: 'new', files } }[u.slice(B.length)]; return v ? Response.json(v) : new Response('', { status: 404 }); };
  const s = await createModelStore(T, { base: B, game: 'g', folder: 'styles/a/' }).open(); assert.deepEqual(asked, ['v/g/version.json', 'r/abc.json']);
  assert.ok(s.has('bed') && !s.has('bed2')); assert.equal(await s.load('bed'), B + 'o/11.glb'); await assert.rejects(s.load('nope'));
  assert.equal((await createModelStore(T, { base: B, game: 'g', newest: true }).open()).ref, 'new'); await assert.rejects(createModelStore(T, { base: B, game: 'gone' }).open()); globalThis.fetch = old; });
test('lamps: brighter near, dimmer through a wall, other floors dark', () => { const L = createLampLight({ ambient: l => l ? [0, 0, 0] : [.1, .1, .1] }); L.add({ x: 0, z: 0, room: 'bar', color: [1, .5, 0] });
  const a = L.at(0, 0, 0, 'bar'); assert.ok(Math.abs(a[0] - 1.1) < 1e-9 && Math.abs(a[1] - .6) < 1e-9 && Math.abs(a[2] - .1) < 1e-9); assert.ok(Math.abs(L.at(1.8, 0, 0, 'bar')[0] - .6) < 1e-9);
  assert.ok(L.at(1, 0, 0, 'hall')[0] < L.at(1, 0, 0, 'bar')[0]); assert.deepEqual(L.at(50, 0, 0, 'bar'), [.1, .1, .1]); assert.deepEqual(L.at(0, 0, 1, 'bar'), [0, 0, 0]); });
test('parts: same name, another colour or vertex colours: not the same material', () => {
  const store = createModelStore({ LoadingManager: class { setURLModifier() {} } }, { game: 'g' }), m = (hex, vertexColors) => ({ name: 'Wood', side: 0, color: { getHexString: () => hex }, vertexColors });
  const red = m('ff0000'); assert.equal(store.shared(red), red); assert.equal(store.shared(m('ff0000')), red); const blue = m('0000ff'), painted = m('ff0000', true); assert.equal(store.shared(blue), blue); assert.equal(store.shared(painted), painted);
});
