// save, random, loop, reading time, timing: what can be checked without a browser. The rest is in basics.mjs.
import test from 'node:test'; import assert from 'node:assert/strict';
import { createSave } from '../src/save.js'; import { createRandom, seedOf } from '../src/random.js'; import { createLoop } from '../src/loop.js'; import { readingTime } from '../src/caption.js'; import { createTiming } from '../src/timing.js'; import { createSound } from '../src/sound.js'; import { shareIt } from '../src/share.js';
const disk = (o = {}) => { const m = new Map(Object.entries(o)); return { m, get length() { return m.size; }, key: i => [...m.keys()][i], getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } }; };

test('save: comes back, stays apart from other games', () => {
  const d = disk({ 'other-best': '5' }), s = createSave('mine', { storage: d });
  assert.equal(s.get('best', 9), 9); assert.equal(s.set('best', 3), true); assert.equal(createSave('mine', { storage: d }).get('best', 9), 3); assert.equal(s.lasting, true);
  assert.deepEqual(s.update('times', t => [...t, 4], []), [4]); assert.deepEqual(s.get('times', []), [4]);
  s.clear(); assert.deepEqual([...d.m.keys()], ['other-best']); assert.equal(s.get('best'), undefined);
  s.set('x', 1); s.set('x', undefined); assert.equal(s.get('x', 'none'), 'none');
});
test('save: what older hand-made code wrote is still understood, damage is not', () => {
  const s = createSave('g', { storage: disk({ 'g-name': '小明', 'g-number': '123', 'g-on': '1', 'g-off': '0', 'g-mode': 'std', 'g-list': '{"a":1}', 'g-cut': '[1,2', 'g-null': 'null', 'g-times': '[3.5,4]' }) });
  assert.equal(s.get('name', ''), '小明'); assert.equal(s.get('number', ''), '123'); assert.equal(s.get('on', false), true); assert.equal(s.get('off', true), false); assert.equal(s.get('mode'), 'std');
  assert.deepEqual(s.get('list', []), []); assert.deepEqual(s.get('cut', [7]), [7]); assert.deepEqual(s.get('null', { a: 1 }), { a: 1 }); assert.deepEqual(s.get('times', []), [3.5, 4]); assert.equal(s.get('name', 4), 4);
});
test('save: blocked, full or missing storage never throws and lasts for this visit', () => {
  const no = () => { throw new Error('blocked'); }, blocked = { getItem: no, setItem: no, removeItem: no, key: no, get length() { return no(); } };
  for (const storage of [blocked, null]) { const s = createSave('g', { storage }); assert.equal(s.set('a', [1]), false); assert.deepEqual(s.get('a', []), [1]); assert.equal(s.lasting, false); s.clear(); assert.deepEqual(s.get('a', []), []); s.remove('a'); }
  const d = disk({ 'g-a': '1' }), put = d.setItem; d.setItem = no; const s = createSave('g', { storage: d }); s.set('a', 2); assert.equal(s.get('a', 0), 2, 'not the old value'); d.setItem = put; assert.equal(s.set('a', 3), true); assert.equal(s.get('a', 0), 3);
});
test('save: one id per device', () => { const d = disk(), a = createSave('g', { storage: d }).id(); assert.match(a, /^[0-9a-f]{32}$/); assert.equal(createSave('g', { storage: d }).id(), a); const old = 'ab'.repeat(16); assert.equal(createSave('h', { storage: disk({ 'h-id': old }) }).id(), old); });

test('random: the numbers of mulberry32, the same every time', () => {
  const theirs = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  for (const seed of [0, 1, 229, -5, 4294967295]) { const a = createRandom(seed), b = theirs(seed); for (let i = 0; i < 50; i++) assert.equal(a(), b()); }
  assert.notEqual(seedOf('a'), seedOf('b')); assert.equal(createRandom('城')(), createRandom('城')());
  const r = createRandom(7); r(); const at = r.state, next = [r(), r()]; r.state = at; assert.deepEqual([r(), r()], next);
});
test('random: helpers stay inside their limits', () => {
  const r = createRandom(3), seen = new Set(), n = { a: 0, b: 0, c: 0 }; for (let i = 0; i < 500; i++) { seen.add(r.int(2, 4)); const v = r.range(-1, 1); assert.ok(v >= -1 && v < 1); n[r.pick(['a', 'b', 'c'], [3, 0, 1])]++; }
  assert.deepEqual([...seen].sort(), [2, 3, 4]); assert.equal(n.b, 0); assert.ok(n.a > n.c * 2 && n.c > 60); assert.equal(r.pick([]), undefined); assert.equal(r.pick([1, 2], [0, 0]), undefined); assert.equal(r.chance(0), false); assert.equal(r.chance(1), true);
  const list = [1, 2, 3, 4, 5, 6, 7, 8], s = r.shuffle(list); assert.deepEqual(list, [1, 2, 3, 4, 5, 6, 7, 8]); assert.deepEqual([...s].sort(), list); assert.notDeepEqual(s, list);
  const a = createRandom(9), b = createRandom(9); const t = a.fork('trees')(); assert.equal(a(), b(), 'a fork takes no number'); assert.notEqual(t, createRandom(9).fork('houses')());
});

test('loop: the same game on every screen', () => {
  const run = hz => { let n = 0, drawn = 0; const l = createLoop({ update() { n++; }, draw() { drawn++; } }); for (let i = 0; i <= hz * 2; i++) l.frame(i * 1000 / hz); return [n, drawn]; };
  for (const hz of [30, 60, 90, 120, 144]) { const [n, drawn] = run(hz); assert.ok(Math.abs(n - 120) <= 1, `${hz} Hz: ${n}`); assert.equal(drawn, hz * 2 + 1); }
});
test('loop: long gaps are cut, a pause leaves nothing behind, part stays between 0 and 1', () => {
  let n = 0, paused = false; const parts = [], dts = [], l = createLoop({ update() { n++; }, draw(dt, p) { parts.push(p); dts.push(dt); }, paused: () => paused, drawPaused: true });
  l.frame(0); l.frame(5000); assert.equal(n, 6); paused = true; l.frame(6000); l.frame(9000); assert.equal(n, 6); assert.deepEqual(dts.slice(-2), [0, 0]); paused = false; l.frame(9016.7); assert.ok(n <= 8); assert.ok(parts.every(p => p >= 0 && p <= 1), parts.join());
  let k = 0, over = false; const m = createLoop({ update() { k++; over = true; }, paused: () => over }); m.frame(0); m.frame(100); assert.equal(k, 1, 'a step that ends the round is the last');
  const free = []; const f = createLoop({ step: 0, update: dt => free.push(dt) }); f.frame(0); f.frame(20); f.frame(20); f.frame(50); assert.deepEqual(free, [.02, .03]);
});
test('loop: start twice is one loop, stop stops, a mistake is reported', () => {
  const q = []; let n = 0; const l = createLoop({ request: f => q.push(f), cancel() {}, draw() { n++; } }); l.start(); l.start(); assert.equal(q.length, 1); q.shift()(0); assert.equal(n, 1); l.stop(); q.shift()(16); assert.equal(n, 1, 'a frame already on its way does nothing');
  const bad = []; const e = createLoop({ request: f => q.push(f), cancel() {}, draw() { throw new Error('x'); }, onError: x => bad.push(x.message) }); q.length = 0; e.start(); q.shift()(0); assert.deepEqual(bad, ['x']); assert.ok(e.running && q.length === 1);
  let k = 0; const twice = createLoop({ request: f => q.push(f), cancel() {}, draw() { if (!k++) { twice.stop(); twice.start(); } } }); q.length = 0; twice.start(); q.shift()(0); assert.equal(q.length, 1, 'restarted from inside: still one loop');
  const dies = createLoop({ request: f => q.push(f), cancel() {}, draw() { throw new Error('y'); } }); q.length = 0; dies.start(); assert.throws(() => q.shift()(0), /y/); assert.equal(dies.running, false);
});

test('captions stay long enough to read', () => { assert.equal(readingTime('好'), 1.8); assert.equal(readingTime('字'.repeat(14)), 3); assert.equal(readingTime('字'.repeat(500)), 9); assert.ok(Math.abs(readingTime('a'.repeat(42)) - 3) < 1e-6); });

test('timing: a hitch is blamed on the frame it happened in', () => {
  let t = 0, stage = 'menu'; const info = { render: { calls: 40, triangles: 9000 }, memory: { textures: 1 }, programs: [1] }, m = createTiming({ now: () => t, label: () => stage, renderer: { info }, title: '測試' }); assert.match(m.text(), /還沒有資料/);
  let ms = 0; const frame = (gap, work = 2) => { m.frame(ms); m.part('模擬', () => { t += work; m.part('裡面', () => { t += 1; }); }); ms += gap; };
  for (let i = 0; i < 120; i++) frame(1000 / 60); stage = 'fight'; frame(120, 90); info.programs.push(2); stage = 'after'; for (let i = 0; i < 30; i++) frame(1000 / 60); m.frame(ms);
  assert.equal(m.hitches.length, 1); const h = m.hitches[0]; assert.equal(h.label, 'fight'); assert.equal(Math.round(h.ms), 120); assert.equal(h.parts['模擬'], 91); assert.equal(h.shaders, 1); assert.equal(h.parts['裡面'], undefined, 'counted once');
  const s = m.stats(); assert.equal(s.frames, 151); assert.equal(s.hitches, 1); assert.ok(s.fps > 55 && s.fps < 60); assert.equal(s.calls, 40); assert.match(m.text(), /測試[\s\S]*最慢的 1 次[\s\S]*fight/);
});
test('timing: a renderer that comes later, and counts like WebGPURenderer', () => {
  const m = createTiming({ now: () => 0 }), info = { render: { calls: 9000, drawCalls: 12, triangles: 600 }, memory: { textures: 1, programs: 4 } }; m.frame(0); m.frame(16); assert.equal(m.stats().calls, 0); m.reset();
  m.renderer = { info, backend: { device: { adapterInfo: { vendor: 'acme', architecture: 'x1', description: '' } } } }; assert.match(m.text(), /顯卡：acme x1（WebGPU）/);
  m.frame(0); m.frame(16); m.frame(32); info.memory.programs = 6; m.frame(132); assert.equal(m.stats().calls, 12, 'of one frame, not of all'); assert.equal(m.hitches[0].shaders, 2);
});
test('timing: pauses and hidden tabs are not hitches, old seconds are dropped', () => {
  const m = createTiming({ keep: 5 }); m.frame(0); m.frame(16); m.frame(null); m.frame(900); m.frame(916); m.frame(60000); m.frame(60016); assert.equal(m.hitches.length, 0); assert.equal(m.stats().frames, 1, 'only the last five seconds');
  for (let i = 0; i < 5000; i++) m.frame(70000 + i * 100); assert.ok(m.hitches.length <= 20); assert.ok(m.stats().frames <= 60); m.reset(); assert.equal(m.stats().frames, 0); assert.equal(m.part('x', () => 5), 5);
});
test('sound: muffled before the first tap, muffled once it starts', () => {
  const made = []; const param = () => ({ value: 0, setTargetAtTime() {} }), node = () => ({ gain: param(), frequency: param(), threshold: param(), ratio: param(), connect() {}, start() {} });
  class Context { state = 'running'; sampleRate = 100; currentTime = 0; destination = {}; createDynamicsCompressor = node; createGain = node; createBufferSource = node; createBiquadFilter() { const f = node(); made.push(f); return f; } createBuffer(_, n) { const d = new Float32Array(n); return { getChannelData: () => d }; } }
  const s = createSound({ Context }); s.muffle(1); s.start(); assert.ok(Math.abs(made[0].frequency.value - 180) < 1e-9);
});
test('share: files alone on a computer do not wipe the clipboard', async () => {
  const was = Object.getOwnPropertyDescriptor(globalThis, 'navigator'), wrote = [];
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async t => { wrote.push(t); } } } });
  try { assert.equal(await shareIt({ files: [{}] }), 'failed'); assert.deepEqual(wrote, []); assert.equal(await shareIt({ title: 'T' }), 'copied'); assert.deepEqual(wrote, ['T']); }
  finally { Object.defineProperty(globalThis, 'navigator', was); }
});
