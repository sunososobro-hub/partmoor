import test from 'node:test'; import assert from 'node:assert/strict'; import { countFails, createStartLog } from '../src/data/startlog.js';
const box = (text = null) => { const m = new Map(text === null ? [] : [['g-start', text]]); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), now: () => JSON.parse(m.get('g-start')) }; };
const start = more => ({ step: 'game', seconds: 20, open: true, fails: 0, safe: false, about: '', note: '', at: 1000, ...more }), next = (storage, o) => createStartLog('g', { storage, ...o });

test('cut off counts, left by the player does not, yesterday says nothing', () => {
  assert.equal(countFails(null, 2000), 0); assert.equal(countFails(start(), 2000), 1); assert.equal(countFails(start({ fails: 1 }), 2000), 2);
  assert.equal(countFails(start({ open: false }), 2000), 0); assert.equal(countFails(start({ open: false, fails: 2 }), 2000), 2); assert.equal(countFails(start({ fails: 3 }), 3 * 864e5), 0);
  assert.equal(countFails(start(), 0), 0, 'a clock set back');
});
test('two starts cut off in a row bring the light picture, and it stays until somebody says otherwise', () => {
  const s = box(); assert.equal(next(s).fails, 0); assert.equal(next(s).fails, 1);
  assert.equal(next(s, { mayBeSafe: false }).safe, false); const c = next(s); assert.deepEqual([c.fails, c.safe], [3, true]);
  c.play(1); for (let i = 0; i < 200; i++) c.play(1); assert.equal(s.now().open, false); assert.equal(s.now().fails, 0);
  const d = next(s); assert.deepEqual([d.fails, d.safe], [0, true], 'it got in thanks to the light picture'); d.forget(); assert.deepEqual([next(s).safe, next(box(), { safe: true }).safe, next(s, { safe: false }).safe], [false, true, false]);
});
test('a failure the page knows of is counted once; steps, time and the last error are kept', () => {
  const s = box(), a = next(s); a.reach('town', 'WebGPU'); a.play(99); a.play(NaN); a.play(5); assert.equal(a.seconds, 2, 'a long frame counts as one second');
  a.fail(new Error('x'.repeat(500))); a.fail(); assert.equal(s.now().fails, 1); assert.equal(s.now().note.length, 160); assert.deepEqual([s.now().step, s.now().about, s.now().open], ['town', 'WebGPU', false]);
  const b = next(s); assert.equal(b.fails, 1); assert.equal(b.last.step, 'town');
});
test('rubbish and blocked storage are like the first time', () => {
  for (const t of ['{', '1', 'null', '{"step":1}', '{"step":"a","fails":"2","seconds":1,"at":1}']) { const l = next(box(t)); assert.equal(l.last, null); assert.equal(l.fails, 0); }
  const no = () => { throw new Error('blocked'); };
  for (const storage of [null, { getItem: no, setItem: no }]) { const l = next(storage); l.reach('a'); l.play(1); l.fail('b'); assert.equal(l.last, null); }
  assert.throws(() => createStartLog(''));
});
test('fail with safe brings the light picture at once, only while the start has not lasted (tin-apocalypse#885)', () => {
  const s = box(), a = next(s); a.play(1); a.fail('lost', { safe: true }); assert.equal(a.safe, false, 'this start stays as it was');
  const b = next(s); assert.deepEqual([b.fails, b.safe], [1, true]);
  for (const [opts, seconds] of [[{}, 121], [{ mayBeSafe: false }, 1]]) { const t = box(), c = next(t, opts); for (let i = 0; i < seconds; i++) c.play(1); c.fail('lost', { safe: true }); assert.equal(next(t).safe, false); }
});
