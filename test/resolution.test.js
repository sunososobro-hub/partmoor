import test from 'node:test'; import assert from 'node:assert/strict';
import { createResolution } from '../src/perf/frame/resolution.js';

// A phone: the card takes `card` ms at 0.6, and in proportion to the pixels; a frame comes on the beat, or when the card is done.
function phone(o = {}, { card = 8, code = 8, beat = 1000 / 30, blind = false } = {}) {
  const r = createResolution({ base: .6, max: .85, ...o }), log = []; let t = 0;
  const at = { r, log, card, code, beat, blind, run(secs, extra = {}) {
    for (const end = t + secs * 1000; t < end;) {
      const took = at.card * (r.pixels / .6) ** 2, gap = Math.max(at.beat, Math.ceil(took / at.beat - 1e-9) * at.beat); t += gap;
      if (r.tick(t, { gap, beat: at.beat, code: at.code, card: at.blind ? null : took, ...extra })) log.push(r.pixels);
    }
    return r.pixels;
  } };
  return at;
}

test('time to spare: up step by step to the limit, and no further', () => { const p = phone(); assert.equal(p.run(60), .85); assert.deepEqual(p.log, [.7, .8, .85]); });
test('no time to spare: as it was', () => { const p = phone({}, { card: 25 }); assert.equal(p.run(120), .6); assert.deepEqual(p.log, []); });
test('only as far as there is room', () => { assert.equal(phone({}, { card: 16 }).run(120), .7); });
test('sixty frames are judged by their own beat', () => { assert.equal(phone({}, { card: 12, beat: 1000 / 60 }).run(120), .6); assert.equal(phone({}, { card: 5, beat: 1000 / 60 }).run(120), .85); });
test('a busy page gets no more pixels', () => { assert.equal(phone({}, { card: 5, code: 30 }).run(120), .6); });
test('gets warm: takes back first, and not below what the level gives', () => { const p = phone(); p.run(60); p.card = 40; assert.equal(p.run(60), .6); p.card = 60; assert.equal(p.run(60), .6); });
test('without the card\'s time it goes by late frames, to its own limit', () => { assert.equal(phone({ blindMax: .75 }, { blind: true }).run(120), .75); });
test('without the card\'s time, one that cannot is tried a few times and then left', () => {
  const p = phone({ blindMax: .75 }, { card: 27, blind: true }); p.run(3000); assert.equal(p.r.pixels, .6);
  assert.deepEqual(p.log, [.7, .6, .7, .6, .7, .6]);
});
test('while the map is built nothing is judged', () => { const p = phone(); assert.equal(p.run(120, { skip: true }), .6); });
test('short stops to build do not keep it from going up', () => { const p = phone(); for (let i = 0; i < 40; i++) { p.run(4); p.run(.5, { skip: true }); } assert.equal(p.r.pixels, .85); });
test('a hidden tab is not a slow phone', () => { const p = phone(); p.run(60); assert.equal(p.r.tick(1e7, { gap: 60000, beat: 33, card: 8 }), 0); assert.equal(p.r.pixels, .85); });
test('the level changes: lighter takes back what was added, richer keeps it', () => {
  const p = phone(); p.run(60);
  p.r.setBase(.75); assert.equal(p.r.pixels, .85);
  p.r.setBase(.6); assert.equal(p.r.pixels, .6);
  p.r.setBase(.9); assert.equal(p.r.pixels, .9);
  p.r.setBase(.6); p.run(60); p.r.reset(); assert.equal(p.r.pixels, .6);
});
