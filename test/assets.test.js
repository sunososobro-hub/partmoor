import test from 'node:test'; import assert from 'node:assert/strict';
import { createAssets } from '../src/perf/load/assets.js';

const B = 'https://m.test/', REF = 'a'.repeat(40), O = h => B + 'o/' + h;
const files = { 'm/lamp.glb': '1.glb', 'm/lamp_far.glb': '2.glb', 'm/lamp_mid.glb': '3.glb', 'm/post.glb': '4.glb', 'm/post_far.glb': '5.glb', 'm/rock.glb': '6.glb', 's/hit.mp3': '7.mp3', 's/hit2.mp3': '8.mp3', 'constructor': '9' };
const slots = { lamp: 'm/lamp.glb', rock: 'm/rock.glb', gone: 'm/gone.glb' }, copies = { 'm/lamp.glb': 'c/lamp.glb', 'm/gone.glb': 'c/gone.glb' };
const shapes = { lamp: { min: [0, 0, 0], max: [1, 3, 1], sockets: { bulb: [[0, 3, 0, 0]] } } };
const pages = { 'v/g/version.json': { ref: REF }, [`r/${REF}.json`]: { files }, 'v/main.json': { ref: 'new', date: 'd', files } };

/** fetch from a table; `down` lists what fails */
function net(t, { down = [], hang = [] } = {}) {
  const asked = [], old = globalThis.fetch;
  globalThis.fetch = async (u, { signal } = {}) => {
    const p = u.startsWith(B) ? u.slice(B.length) : u; asked.push(p);
    if (hang.includes(p)) return new Promise((_, no) => signal?.addEventListener('abort', () => no(new Error('aborted'))));
    if (down.includes(p)) return new Response('', { status: 503 });
    if (pages[p]) return Response.json(pages[p]);
    return new Response(p);
  };
  t.after(() => { globalThis.fetch = old; }); return asked;
}
const make = (o = {}) => { const said = [], a = createAssets({ base: B, game: 'g', slots, copies, shapes, onError: m => said.push(m), ...o }); return { a, said }; };

test('code or path -> library first, shipped copy last; the pinned version', async t => {
  const asked = net(t), { a, said } = make();
  assert.deepEqual(await a.urls('lamp'), [O('1.glb'), 'c/lamp.glb']); assert.deepEqual(await a.urls('m/lamp.glb'), [O('1.glb'), 'c/lamp.glb']);
  assert.deepEqual(await a.urls('s/hit.mp3'), [O('7.mp3')]); assert.deepEqual(asked, ['v/g/version.json', `r/${REF}.json`]);
  assert.equal(a.loaded.ref, REF); assert.deepEqual(said, []); assert.equal(await a.open(), a);
});
test('_mid and _far first, then the model; a model without them is itself, and that is not a missing file', async t => {
  net(t); const { a, said } = make();
  assert.deepEqual(await a.urls('lamp', { level: 'far' }), [O('2.glb'), O('1.glb'), 'c/lamp.glb']);
  assert.deepEqual(await a.urls('lamp', { level: 'mid' }), [O('3.glb'), O('1.glb'), 'c/lamp.glb']);
  assert.deepEqual(await a.urls('lamp', { level: 'near' }), [O('1.glb'), 'c/lamp.glb']);
  assert.deepEqual(await a.urls('rock', { level: 'far' }), [O('6.glb')]); assert.deepEqual(said, []);
});
test('a config swaps files; levels, size and mounts go with the new one', async t => {
  net(t); const { a } = make({ setup: a => a.swap({ lamp: { path: 'm/post.glb', max: [2, 5, 2] }, nobody: 'm/rock.glb', rock: 7 }) });
  assert.deepEqual(await a.urls('lamp'), [O('4.glb'), O('1.glb'), 'c/lamp.glb']);
  assert.deepEqual(await a.urls('lamp', { level: 'far' }), [O('5.glb'), O('4.glb'), O('1.glb'), 'c/lamp.glb'], 'never the old lamp_far');
  assert.deepEqual(await a.urls('lamp', { level: 'mid' }), [O('4.glb'), O('1.glb'), 'c/lamp.glb'], 'the new one has no _mid');
  assert.deepEqual(await a.urls('m/lamp_far.glb'), [O('5.glb'), O('4.glb'), O('2.glb')], 'asked by path it follows too');
  assert.equal(a.path('lamp'), 'm/post.glb'); assert.equal(a.path('rock'), 'm/rock.glb');
  assert.deepEqual(a.shape('lamp'), { min: [0, 0, 0], max: [2, 5, 2], sockets: shapes.lamp.sockets }); assert.deepEqual(a.shape('rock'), {});
  a.swap({ lamp: 'm/lamp.glb' }); assert.deepEqual(await a.urls('lamp'), [O('1.glb'), 'c/lamp.glb']); assert.deepEqual(a.shape('lamp').max, [1, 3, 1]);
});
test('another table of codes (sounds): asked for by the usual path', async t => {
  net(t); const { a } = make(); a.swap({ hit: { file: 's/hit2.mp3' } }, { hit: 's/hit.mp3' });
  assert.deepEqual(await a.urls('s/hit.mp3'), [O('8.mp3'), O('7.mp3')]); assert.equal(a.path('hit'), 'hit', 'not a code of this one');
});
test('two codes on one file: swapping one leaves the other', async t => {
  net(t); const { a } = make({ slots: { a: 'm/lamp.glb', b: 'm/lamp.glb' } }); a.swap({ a: 'm/post.glb' });
  assert.deepEqual(await a.urls('b'), [O('1.glb'), 'c/lamp.glb']); assert.deepEqual(await a.urls('b', { level: 'far' }), [O('2.glb'), O('1.glb'), 'c/lamp.glb']);
  a.swap({ a: 'm/post.glb', b: 'm/lamp.glb' }); assert.equal(a.path('m/lamp.glb'), 'm/post.glb', 'a code left as usual does not undo the other');
});
test('a file the library lacks is said once; a swap to nothing keeps the usual size', async t => {
  net(t); const { a, said } = make(); await a.open(); a.swap({ lamp: { path: 'm/nope.glb', max: [9, 9, 9] } });
  for (let i = 0; i < 3; i++) { await a.urls('gone'); await a.urls('lamp'); }
  assert.deepEqual(a.missing, ['m/gone.glb', 'm/nope.glb']); assert.equal(said.length, 2); assert.deepEqual(a.shape('lamp').max, [1, 3, 1]);
});
test('no list at all: said once, then the shipped copies and nothing else', async t => {
  net(t, { down: ['v/g/version.json'] }); const { a, said } = make();
  assert.deepEqual(await a.urls('lamp', { level: 'far' }), ['c/lamp.glb']); assert.deepEqual(await a.urls('rock'), []); assert.deepEqual(await a.urls('gone'), ['c/gone.glb']);
  assert.equal(said.length, 1); assert.deepEqual(a.missing, []); assert.equal(a.loaded, null);
  await assert.rejects(a.load('rock'), /nothing to load/); await assert.rejects(a.latest());
});
test('newest; if that does not come, the pinned one, said once', async t => {
  net(t); const one = make({ newest: true }); await one.a.open(); assert.deepEqual(one.a.loaded, { ref: 'new', date: 'd' }); assert.deepEqual(await one.a.latest(), { ref: 'new', date: 'd' });
  net(t, { down: ['v/main.json'] }); const two = make({ newest: true }); await two.a.open(); assert.equal(two.a.loaded.ref, REF); assert.equal(two.said.length, 1);
});
test('the first picture does not wait for a slow library, unless there is no copy', async t => {
  net(t, { hang: ['v/g/version.json'] }); const { a } = make({ firstMs: 5, listMs: 60 });
  assert.deepEqual(await a.urls('lamp', { first: true }), ['c/lamp.glb']); assert.equal(a.loaded, null);
  assert.deepEqual(await a.urls('rock', { first: true }), [], 'no copy: it waited until the list was given up on');
});
test('setup that fails or never ends does not stop the files', async t => {
  net(t);
  for (const setup of [() => { throw new Error('bad'); }, () => new Promise(() => {})]) {
    const { a, said } = make({ setup, listMs: 20 }); assert.deepEqual(await a.urls('lamp'), [O('1.glb'), 'c/lamp.glb']); assert.equal(said.length, 1);
  }
});
test('load: the next address when one fails or cannot be read', async t => {
  net(t, { down: ['o/2.glb'] }); const { a, said } = make();
  assert.equal(await a.load('lamp', { level: 'far', read: d => new TextDecoder().decode(d) }), 'o/1.glb');
  assert.equal(await a.load('lamp', { read: d => { const s = new TextDecoder().decode(d); if (s.startsWith('o/')) throw new Error('broken'); return s; } }), 'c/lamp.glb');
  assert.equal(said.length, 2);
});
test('a name like constructor is a path, not a code', async t => { net(t); const { a } = make(); assert.deepEqual(await a.urls('constructor'), [O('9')]); assert.deepEqual(a.shape('constructor'), {}); });
test('asked by path, a swapped model without that level is itself, and that is not a missing file', async t => {
  net(t); const { a, said } = make(); await a.open(); a.swap({ lamp: 'm/post.glb' });
  assert.deepEqual(await a.urls('m/lamp_mid.glb'), [O('4.glb'), O('3.glb')]); assert.deepEqual(said, []); assert.deepEqual(a.missing, []);
});
test('a _far with a code name of its own does not follow its model', async t => {
  net(t); const { a } = make({ slots: { ...slots, lampFar: 'm/lamp_far.glb' } }); await a.open(); a.swap({ lamp: 'm/post.glb' });
  for (const name of ['lamp', 'm/lamp.glb']) assert.deepEqual(await a.urls(name, { level: 'far' }), [O('2.glb'), O('4.glb'), O('1.glb'), 'c/lamp.glb']);
  assert.deepEqual(await a.urls('m/lamp_far.glb'), [O('2.glb')]);
});
test('levelCopyFirst: the shipped simple copy before the full model of the library; copy: one thing has its own shipped copy', async t => {
  net(t); const o = { copies: { ...copies, 'm/lamp_far.glb': 'c/lamp_far.glb' } };
  assert.deepEqual(await make(o).a.urls('lamp', { level: 'far' }), [O('2.glb'), O('1.glb'), 'c/lamp_far.glb', 'c/lamp.glb'], 'as it was');
  const { a } = make({ ...o, levelCopyFirst: true });
  assert.deepEqual(await a.urls('lamp', { level: 'far' }), [O('2.glb'), 'c/lamp_far.glb', O('1.glb'), 'c/lamp.glb']);
  assert.deepEqual(await a.urls('lamp', { copy: 'x.glb' }), [O('1.glb'), 'x.glb']);
  assert.equal(await a.load('rock', { copy: 'x.glb', read: d => { const s = new TextDecoder().decode(d); if (s !== 'x.glb') throw new Error('broken'); return s; } }), 'x.glb');
});
test('known: what there is now, without starting anything', async t => {
  const asked = net(t), { a } = make(); assert.deepEqual(a.known('lamp'), ['c/lamp.glb']); assert.deepEqual(asked, []);
  await a.open(); for (const how of [{}, { level: 'far' }]) assert.deepEqual(a.known('lamp', how), await a.urls('lamp', how));
});
test('onMissing takes the files the library lacks, once each', async t => {
  net(t); const gone = [], { a, said } = make({ onMissing: p => gone.push(p) }); await a.urls('gone'); await a.urls('gone');
  assert.deepEqual(gone, ['m/gone.glb']); assert.deepEqual(a.missing, ['m/gone.glb']); assert.deepEqual(said, []);
});
