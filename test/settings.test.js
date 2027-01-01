import test from 'node:test'; import assert from 'node:assert/strict';
import { cleanNumbers, loadConfig, layStyle, pickStyle, numberList } from '../src/data/config.js';
import { createSettings } from '../src/data/settings.js';
import { createSave } from '../src/data/save.js';

const box = (start = {}) => { const m = new Map(Object.entries(start)); return { m, getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } }; };
const TABLE = { quality: { options: ['low', 'high'], usual: 'high' }, volume: { range: [0, 1], usual: .8 }, shake: { usual: true } };

test('config: groups and lists are clamped, junk is left out', () => {
  const limits = { fog: [0, 2], light: { sun: [0, 3], deep: { a: [0, 1] } }, tint: numberList(.5, 1.5, { length: 3 }), keys: numberList(0, 10, { most: 2 }) };
  assert.deepEqual(cleanNumbers({ fog: 9, light: { sun: -1, deep: { a: .5 }, other: 1 }, tint: [0, 1, 2], keys: [1, 2, 3] }, limits), { fog: 2, light: { sun: 0, deep: { a: .5 } }, tint: [.5, 1, 1.5], keys: [1, 2] });
  for (const bad of [{ light: 5 }, { light: [1] }, { light: { sun: '1' } }, { tint: [1, 1] }, { tint: [1, 1, null] }, { tint: 1 }, { fog: [1] }]) assert.deepEqual(cleanNumbers(bad, limits), {}, JSON.stringify(bad));
});
test('config: a later file changes one number of a group and a whole list', async () => {
  const files = { a: '{"mobile":{"light":{"sun":1,"moon":2},"tint":[1,1,1]}}', b: '{"mobile":{"light":{"moon":3},"tint":[0.5,0.5,0.5]}}', c: '{"mobile":{"light":{"moon":"x"},"tint":[1]}}' }, old = globalThis.fetch;
  globalThis.fetch = async u => new Response(files[u]);
  try { assert.deepEqual(await loadConfig({ files: ['a', 'b', 'c'], section: 'mobile', limits: { light: { sun: [0, 9], moon: [0, 9] }, tint: numberList(0, 2, { length: 3 }) } }), { light: { sun: 1, moon: 3 }, tint: [.5, .5, .5] }); }
  finally { globalThis.fetch = old; }
});
test('styles lay on one another and nothing passed in changes', () => {
  const base = { light: { sun: 1, keys: [[1, 2]] }, name: 'a' }, over = { light: { moon: 2, sun: undefined }, name: 'b' }, was = JSON.stringify([base, over]);
  const out = layStyle(base, null, over, { light: { keys: [] } }, 'junk');
  assert.deepEqual(out, { light: { sun: 1, keys: [], moon: 2 }, name: 'b' });
  layStyle(base).light.keys[0][0] = 9; assert.equal(JSON.stringify([base, over]), was);
  const evil = layStyle({}, JSON.parse('{"__proto__":{"x":1},"a":{"__proto__":{"y":1}}}')); assert.equal(evil.x, undefined); assert.equal(evil.a.y, undefined);
  const styles = { default: { a: 1 }, night: { a: 2 }, broken: 3 };
  assert.deepEqual(['night', 'none', 'broken', 'toString', null].map(n => pickStyle(styles, n)), [{ a: 2 }, { a: 1 }, { a: 1 }, { a: 1 }, { a: 1 }]);
  assert.deepEqual(pickStyle(undefined, 'night'), {});
});
test('settings: what was saved is used only when it fits', () => {
  const at = text => createSettings(TABLE, { save: createSave('g', { storage: box({ 'g-settings': text }) }) }).all(), usual = { quality: 'high', volume: .8, shake: true };
  for (const text of ['nonsense', '5', '[]', 'null', '{"quality":"ultra","volume":2,"shake":"yes"}', '{"volume":"0.5"}', '{"volume":null}']) assert.deepEqual(at(text), usual, text);
  assert.deepEqual(at('{"quality":"low","volume":0,"shake":false}'), { quality: 'low', volume: 0, shake: false });
});
test('settings: only choices are saved; other names in the save are kept', () => {
  const storage = box({ 'g-settings': '{"later":7}' }), save = createSave('g', { storage }), s = createSettings(TABLE, { save });
  assert.equal(s.set('volume', .2), true); assert.equal(s.set('volume', 3), false); assert.equal(s.set('nope', 1), false); assert.equal(s.get('nope'), undefined);
  assert.deepEqual(JSON.parse(storage.m.get('g-settings')), { later: 7, volume: .2 });
  assert.equal(createSettings(TABLE, { save }).get('volume'), .2);
  s.reset(); assert.equal(s.get('volume'), .8); assert.deepEqual(JSON.parse(storage.m.get('g-settings')), { later: 7 });
});
test('settings: told at once and at every change, until it is ended', () => {
  const s = createSettings(TABLE), got = [], err = console.error; let errors = 0;
  console.error = () => errors++;
  try {
    s.on('volume', () => { throw new Error('mine'); });
    const off = s.on('volume', v => got.push(v)); s.on('volume', v => got.push(-v), { now: false });
    s.set('volume', .5); s.set('volume', .5); s.set('volume', 7); s.reset('volume'); off(); s.set('volume', .1);
  } finally { console.error = err; }
  assert.deepEqual(got, [.8, .5, -.5, .8, -.8, -.1]); assert.equal(errors, 4);
  s.on('nope', () => assert.fail())();
});
test('settings: a listener that sets again leaves everyone at the last value', () => {
  const s = createSettings(TABLE), got = [];
  s.on('volume', v => { if (v > .5) s.set('volume', .5); }, { now: false }); s.on('volume', v => got.push(v), { now: false });
  s.set('volume', 1); assert.equal(s.get('volume'), .5); assert.deepEqual(got, [.5]);
});
test('settings: no storage, a broken save, a wrong table', () => {
  const s = createSettings(TABLE, { save: { get() { throw new Error(); }, set() { throw new Error(); } } });
  assert.equal(s.set('shake', false), true); assert.equal(s.get('shake'), false);
  for (const row of [{}, { usual: 'x' }, { options: ['a'], usual: 'b' }, { range: [0, 1], usual: 2 }, null]) assert.throws(() => createSettings({ x: row }), /"x"/);
});
