import test from 'node:test'; import assert from 'node:assert/strict';
import { createPace, freeTime, pickRate } from '../src/control/pace.js'; import { createQuality } from '../src/perf/quality.js';

/** Times of the frames that ran on a screen of so many hertz, with a little unrest in the clock */
function run(hertz, rate, seconds = 10, busy = () => false) {
  const pace = createPace(), ran = [];
  for (let i = 0; i < hertz * seconds; i++) { const ms = 5000 + i * 1000 / hertz + (i % 3 - 1) * .4; if (!busy(ms) && pace.take(ms, rate)) ran.push(ms); }
  return ran;
}
const gaps = t => t.slice(1).map((v, i) => v - t[i]);

test('thirty steady frames on every screen', () => {
  for (const hz of [60, 90, 120]) { const t = run(hz, 30); assert.ok(Math.abs(t.length - 300) <= 1, `${hz}: ${t.length}`); for (const g of gaps(t)) assert.ok(Math.abs(g - 1000 / 30) < 2, `${hz}: ${g}`); }
  const odd = run(144, 30); assert.ok(Math.abs(odd.length - 300) <= 2); for (const g of gaps(odd)) assert.ok(Math.abs(g - 1000 / 30) < 8);
  assert.equal(run(60, null).length, 600); assert.equal(run(60, 0).length, 600); assert.equal(run(30, 30).length, 300);
});
test('no hurry after a slow frame; a higher rate counts at once; a clock set back does not stop the game', () => {
  const g = gaps(run(60, 30, 2, ms => ms > 5500 && ms < 5700)); assert.ok(g.every(v => v > 30)); assert.equal(g.filter(v => v > 40).length, 1);
  const p = createPace(); assert.equal(p.take(0, 10), true); assert.equal(p.gap, 0); assert.equal(p.take(17, 10), false); assert.equal(p.take(33, 30), true); assert.equal(p.gap, 33);
  assert.equal(p.take(-9000, 30), true); assert.equal(p.gap, 0);
});
test('minGapMs: sixty takes the same frame every time, on any screen', () => {
  for (const [hz, every] of [[60, 1], [90, 2], [120, 2], [144, 3]]) {
    const pace = createPace(), ran = [];
    for (let i = 0; i < hz * 5; i++) if (pace.take(5000 + i * 1000 / hz + (i % 3 - 1) * .4, 60, { minGapMs: 1000 / 60 - 1.4 })) ran.push(i);
    assert.ok(gaps(ran).every(v => v === every), `${hz}: ${[...new Set(gaps(ran))]}`);
  }
  const p = createPace(), how = { minGapMs: 15 }; assert.equal(p.take(100, 60, how), true); assert.equal(p.take(108, 60, how), false); assert.equal(p.take(0, 60, how), true, 'clock set back');
});
test('pickRate: the first state that is true decides', () => {
  assert.equal(pickRate([[false, 10], [true, null], [true, 5]], 30), null); assert.equal(pickRate([[false, 10]], 30), 30); assert.equal(pickRate([]), null);
});
test('freeTime: work on time, the frame itself when late, in between when there is no room or nothing is known', () => {
  const beat = 1000 / 30;
  assert.equal(freeTime(beat, 30, { code: 9, card: 12 }), 12); assert.equal(freeTime(beat, 30, { code: 9, card: null }), 9); assert.equal(freeTime(50, 30, { code: 9, card: 45 }), 50);
  for (const load of [{ code: 18, card: 32 }, { code: 0, card: null }, undefined]) { const fps = 1000 / freeTime(beat, 30, load); assert.ok(fps > 40 && fps < 55, String(fps)); }
});
test('covers: nothing under a full one, a third under a panel, all without', () => {
  const p = createPace(), map = {}, count = () => Array.from({ length: 30 }, () => p.wantsPicture()).filter(Boolean).length;
  assert.equal(count(), 30); p.cover('panel', 'part'); assert.equal(count(), 10); p.cover(map, 'all'); assert.equal(count(), 0); p.cover(map, null); p.cover('panel', null); assert.equal(count(), 30);
});
/** Where `quality` ends after a minute on a screen of 60 Hz. ms: what a frame takes; helped: with ticks(), as it should be used */
function settle(rate, ms, helped, start = 0) {
  const pace = createPace(), q = createQuality({ storage: null, start }); let free = 0;
  for (let i = 0; i < 60 * 60; i++) {
    const t = i * 1000 / 60; if (t < free || !pace.take(t, rate)) continue;
    free = t + ms; for (let n = helped ? pace.ticks({ code: ms, card: null }) : 1; n > 0; n--) q.tick(t);
  }
  return q.level;
}
test('quality: a fast phone held at 30 keeps its picture or gets a richer one, a slow one still gets the light one', () => {
  assert.equal(settle(30, 6, true), 0); assert.equal(settle(30, 6, true, 2), 0, 'and finds the way back up');
  assert.equal(settle(30, 25, true, 1), 1, 'on time but busy: stays'); assert.equal(settle(30, 60, true), 2);
  assert.equal(settle(null, 6, true), 0); assert.equal(settle(null, 60, true), 2, 'without a limit nothing changes');
});
