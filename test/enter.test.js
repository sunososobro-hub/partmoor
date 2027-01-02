import test from 'node:test'; import assert from 'node:assert/strict';
import { createProgress, createEnterCover, createNextStart } from '../src/perf/load/enter.js';

test('progress: several things by their weight, 1 only when all have come', () => {
  const p = createProgress({ pictures: 3, engine: 3, people: 4 }), told = []; const stop = p.listen(v => told.push(+v.toFixed(3)));
  p.report('pictures'); p.report('people', .5); assert.equal(+p.value.toFixed(6), .5); assert.deepEqual(p.waiting, ['engine', 'people']);
  p.report('people', .5); p.report('people', 7); assert.equal(+p.value.toFixed(6), .7); stop(); p.report('engine', true);
  assert.equal(p.value, 1); assert.deepEqual(p.waiting, []); assert.deepEqual(told, [0, .3, .5, .7], 'told at once, at every change, and not after stop');
  p.report('engine', .5); assert.equal(+p.value.toFixed(6), .85, 'it may go back');
});
test('progress: one that never reports keeps it under 1, however small', () => {
  const p = createProgress({ big: 1e6, small: 1, none: 0 }); p.report('big'); assert.equal(p.value, .999); p.report('small'); assert.equal(p.value, .999); assert.deepEqual(p.waiting, ['none']);
  p.report('none'); assert.equal(p.value, 1);
  const thirds = createProgress({ a: 1 / 3, b: 1 / 3, c: 1 / 3 }); for (const n of 'abc') thirds.report(n); assert.equal(thirds.value, 1, 'exactly');
});
test('progress: odd numbers and names do no harm', t => {
  const warn = t.mock.method(console, 'warn', () => {}), p = createProgress({ a: 1, b: NaN, c: -2 });
  p.report('a', NaN); p.report('a', -1); assert.equal(p.value, 0); p.report('A'); p.report('A'); p.report('toString'); assert.equal(p.value, 0); assert.equal(warn.mock.callCount(), 2, 'said once for each');
  assert.equal(createProgress({}).value, 1); const zero = createProgress({ a: 0 }); assert.equal(zero.value, 0);
});

/** A cover with a clock of the test's own; go(ms) lets time pass in steps */
function cover(opts = {}) {
  const win = new EventTarget(); win.document = Object.assign(new EventTarget(), { hidden: false });
  const s = { at: 0, share: 0, idle: true, bar: [], lifted: [], win };
  s.cover = createEnterCover({ window: win, now: () => s.at, tickMs: 0, settleMs: 1000, stuckMs: 5000, mostMs: 20000, share: () => s.share, idle: () => s.idle, onShare: k => s.bar.push(k), onLift: how => s.lifted.push(how), ...opts });
  s.go = (ms, step = 100) => { for (let t = 0; t < ms; t += step) { s.at += step; s.cover.update(); } };
  s.why = () => s.lifted.map(l => l.why).join();
  s.hide = on => { win.document.hidden = on; win.document.dispatchEvent(new Event('visibilitychange')); };
  return s;
}
test('cover: goes only when it has been ready for a while without a break', () => {
  const s = cover(); s.share = .5; s.go(1000); s.share = 1; s.go(800); assert.ok(s.cover.covered);
  s.share = .9; s.go(100); s.share = 1; s.go(900); assert.ok(s.cover.covered, 'counted anew after a break');
  s.go(200); assert.equal(s.why(), 'ready'); assert.ok(!s.cover.covered); assert.deepEqual(s.bar, [.5, 1], 'the bar never goes back');
  assert.deepEqual([s.lifted[0].share, s.lifted[0].seconds], [1, 3]); s.go(9000); s.cover.lift(); assert.equal(s.lifted.length, 1, 'once'); assert.equal(s.cover.seconds, 3);
});
test('cover: lets go when nothing more comes, not while something is being built', () => {
  const s = cover(); s.share = .4; s.go(4000); s.share = .5; s.go(4900); assert.ok(s.cover.covered, 'every step counts anew');
  s.idle = false; s.go(6000); assert.ok(s.cover.covered, 'slow is not stuck'); s.idle = true; s.go(300); assert.equal(s.why(), 'stuck'); assert.equal(s.lifted[0].share, .5);
  const busy = cover(); busy.idle = false; busy.go(19900); assert.ok(busy.cover.covered); busy.go(100); assert.equal(busy.why(), 'late', 'never longer than mostMs');
});
test('cover: a long frame or a page nobody looks at is not time spent', () => {
  const s = cover(); s.share = .5; s.go(100); s.at += 9000; s.cover.update(); assert.ok(s.cover.covered, 'nothing could come in that one frame');
  s.share = 1; s.go(100); s.at += 3000; s.cover.update(); assert.ok(s.cover.covered, 'nor is it calm');
  const h = cover(); h.share = .5; h.go(1000); h.hide(true); h.at += 60000; h.hide(false); h.go(1000); assert.ok(h.cover.covered); assert.equal(h.cover.seconds, 2);
  h.hide(true); h.go(60000, 1000); h.hide(false); assert.ok(h.cover.covered, 'also when the page is looked after now and then meanwhile');
});
test('cover: mistakes in the game do not keep the player behind it', t => {
  const warn = t.mock.method(console, 'warn', () => {}), bad = () => { throw new Error('x'); };
  const s = cover({ share: bad, idle: bad }); s.go(5000); assert.equal(s.why(), 'stuck'); assert.equal(warn.mock.callCount(), 2, 'said once each');
  const l = cover({ onLift: bad, onShare: bad }); l.share = 1; l.go(1200); assert.ok(!l.cover.covered);
  const n = cover(); n.share = NaN; n.go(300); assert.equal(n.cover.share, 0); n.cover.lift('left'); assert.equal(n.why(), 'left');
});
test('cover: looks by itself when the game does not call', async () => {
  let why; const c = createEnterCover({ window: new EventTarget(), tickMs: 5, settleMs: 20, share: () => 1, onLift: how => { why = how.why; } });
  await new Promise(y => setTimeout(y, 200)); assert.equal(why, 'ready'); assert.ok(!c.covered);
});

const box = (start = {}) => { const m = new Map(Object.entries(start)); return { m, getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: k => void m.delete(k) }; };
test('next start: heard once', () => {
  const storage = box({ other: '1' }), n = createNextStart('k', { storage }); assert.equal(n.take(), null);
  for (const what of [{ mode: 'race', who: [1] }, 'home', 0, false]) { assert.equal(n.set(what), true); assert.deepEqual(createNextStart('k', { storage }).take(), what); assert.equal(n.take(), null); }
  n.set('race'); assert.equal(n.set(null), false); assert.equal(n.take(), null, 'nothing wanted any more'); assert.deepEqual([...storage.m.keys()], ['other']);
});
test('next start: the home page when the browser keeps nothing', () => {
  const no = () => { throw new Error('blocked'); };
  const blocked = createNextStart('k', { storage: { getItem: no, setItem: no, removeItem: no } }); assert.equal(blocked.set('race'), false); assert.equal(blocked.take(), null);
  const none = createNextStart('k', { storage: null }); assert.equal(none.set('race'), false); assert.equal(none.take(), null);
  const deaf = createNextStart('k', { storage: { getItem: () => null, setItem() {}, removeItem() {} } }); assert.equal(deaf.set('race'), false);
  // full: the older wish must not come instead of this one
  const full = { ...box({ k: '"old"' }), setItem: no }, f = createNextStart('k', { storage: full }); assert.equal(f.set('new'), false); assert.equal(f.take(), null);
  // one that cannot be forgotten would come back at every load
  for (const removeItem of [no, () => {}]) assert.equal(createNextStart('k', { storage: { getItem: () => '"race"', setItem() {}, removeItem } }).take(), null);
  assert.equal(createNextStart('k', { storage: box({ k: '{half' }) }).take(), null); assert.throws(() => createNextStart(''));
});
test('next start: looking at sessionStorage can itself throw', () => {
  const was = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get() { throw new Error('SecurityError'); } });
  try { const n = createNextStart('k'); assert.equal(n.set('race'), false); assert.equal(n.take(), null); } finally { if (was) Object.defineProperty(globalThis, 'sessionStorage', was); else delete globalThis.sessionStorage; }
});
