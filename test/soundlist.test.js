import test from 'node:test'; import assert from 'node:assert/strict';
import { createSoundList } from '../src/av/soundlist.js'; import { createSound } from '../src/av/sound.js'; import { createAssets } from '../src/perf/load/assets.js';

/** stands in for `sound`: keeps what it was handed, and reads the addresses while they live, as sound.load does */
function ear() {
  const loaded = [], bank = new Set();
  return { loaded, async load(table) {
    for (const [name, e] of Object.entries(table)) { loaded.push({ name, ...e, got: await Promise.all(e.files.map(async u => (await fetch(u)).text())) }); bank.add(name); }
    return [...bank];
  } };
}
function net(t, down = []) {
  const asked = [], old = globalThis.fetch;
  globalThis.fetch = async u => { if (u.startsWith('blob:')) return old(u); asked.push(u); return down.includes(u) ? new Response('', { status: 404 }) : new Response(u); };
  t.after(() => { globalThis.fetch = old; }); return asked;
}
const sounds = { step: { files: ['s/1.wav', 's/2.wav'], volume: .14 }, groan: { files: ['z/a.wav'], volume: .8, near: 9, range: 45, group: 'zombie' }, door: 'd/slam.wav' };
const make = (o = {}) => { const said = [], sound = ear(), list = createSoundList({ sound, sounds, onError: m => said.push(m), ...o }); return { list, sound, said }; };

test('the list reaches sound: every take, volume, distance, group; each name once', async t => {
  const asked = net(t), { list, sound, said } = make({ urlOf: f => 'https://x.test/' + f });
  assert.deepEqual(list.names, ['step', 'groan', 'door']);
  const [a, b] = await Promise.all([list.load('groan'), list.load()]);
  assert.deepEqual(a, ['groan']); assert.deepEqual(b, ['step', 'groan', 'door']); assert.deepEqual(await list.load(['groan', 'groan']), ['groan']);
  assert.equal(asked.length, 4); assert.equal(sound.loaded.length, 3);
  const { files, got, ...groan } = sound.loaded.find(x => x.name === 'groan');
  assert.deepEqual(groan, { name: 'groan', volume: .8, near: 9, range: 45, group: 'zombie' }); assert.deepEqual(got, ['https://x.test/z/a.wav']);
  assert.deepEqual(sound.loaded.find(x => x.name === 'step').got, ['https://x.test/s/1.wav', 'https://x.test/s/2.wav']);
  assert.deepEqual(said, []);
});
test('a config swaps files and numbers; not the group, not names the list has not', async t => {
  net(t); const { list, sound } = make();
  list.swap({ step: ['n/1.wav'], groan: { file: 'n/g.wav', near: 12, volume: -1, range: 'far', zh: '低吼', group: '音效' }, door: {}, other: 'n/x.wav' }); list.swap(null);
  assert.deepEqual(list.get('groan'), { files: ['n/g.wav'], volume: .8, near: 12, range: 45, group: 'zombie' });
  assert.deepEqual(list.get('door').files, ['d/slam.wav']); assert.equal(list.get('other'), null);
  list.get('step').files.push('nothing'); assert.deepEqual(list.get('step').files, ['n/1.wav']);
  await list.load(['step']); assert.deepEqual(sound.loaded[0].got, ['n/1.wav']);
});
test('a missing take is left out; the next address stands in; a name with nothing is tried again; unknown names are said', async t => {
  const down = ['s/2.wav', 'd/slam.wav', 'a/z/a.wav'], asked = net(t, down);
  const { list, sound, said } = make({ urlOf: f => f.startsWith('z/') ? ['a/' + f, 'b/' + f] : f });
  assert.deepEqual(await list.load(['step', 'groan', 'door', 'nobody']), ['step', 'groan']);
  assert.deepEqual(sound.loaded.find(x => x.name === 'step').got, ['s/1.wav']); assert.deepEqual(sound.loaded.find(x => x.name === 'groan').got, ['b/z/a.wav']);
  assert.deepEqual(list.missing.sort(), ['d/slam.wav', 's/2.wav']); assert.equal(said.length, 3);
  down.length = 0; asked.length = 0; assert.deepEqual(await list.load(['door', 'step']), ['door', 'step']);
  assert.deepEqual(asked, ['d/slam.wav']); assert.deepEqual(list.missing, ['s/2.wav']);
});
test('with assets: the library first, the shipped copy when it is down, and assets.swap changes one take', async t => {
  const B = 'https://m.test/', asked = net(t, [B + 'o/2.wav']);
  const page = globalThis.fetch;
  globalThis.fetch = async u => u === B + 'v/main.json' ? Response.json({ ref: 'r', files: { 's/1.wav': '1.wav', 's/2.wav': '2.wav', 'n/3.wav': '3.wav' } }) : page(u);
  const assets = createAssets({ base: B, newest: true, slots: { one: 's/1.wav' }, copies: { 's/2.wav': 'copy/2.wav' }, onError: () => {} });
  assets.swap({ one: { file: 'n/3.wav' } });
  const { list, sound } = make({ assets, sounds: { step: { files: ['one', 's/2.wav'] } } });
  assert.deepEqual(await list.load(), ['step']); assert.deepEqual(sound.loaded[0].got, [B + 'o/3.wav', 'copy/2.wav']);
  assert.ok(asked.includes(B + 'o/2.wav'));
});

// the distance written in the list is what `sound` plays with
test('sound keeps near and range of an entry, for one-shots and for loops; a play call still overrides', () => {
  const gains = [];
  const node = () => ({ gain: { value: 1, setTargetAtTime(v) { this.value = v; gains.push(v); }, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, frequency: { value: 0, setTargetAtTime() {} }, pan: { value: 0, setTargetAtTime() {} }, Q: {}, threshold: {}, ratio: {}, playbackRate: {}, connect() {}, disconnect() {}, start() {}, stop() {} });
  class Context { constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 10; } createGain() { return node(); } createBiquadFilter() { return node(); } createStereoPanner() { return node(); } createDynamicsCompressor() { return node(); } createBufferSource() { return node(); } createBuffer() { return { getChannelData: () => new Float32Array(1) }; } }
  const sound = createSound({ Context, maxPerSecond: 99 }); sound.start();
  sound.add('short', {}, { range: 10 }); sound.add('long', {}, { range: 500, near: 50 }); sound.add('plain', {});
  const at = { x: 300, y: 0, z: 0 };
  assert.equal(sound.play('short', { at }), false); assert.equal(sound.play('plain', { at }), false); assert.equal(sound.play('long', { at }), true);
  assert.equal(sound.play('short', { at, range: 500 }), true);
  gains.length = 0; const h = sound.loop('long', { at }); assert.ok(gains.some(g => g > .01 && g < 1), 'heard: ' + gains);
  gains.length = 0; h.set({ at: { x: 400, y: 0, z: 0 } }); assert.ok(gains[0] > .01, 'moved with its own distance: ' + gains);
  gains.length = 0; sound.loop('short', { at }); assert.ok(gains.includes(0), 'out of its own range');
});
