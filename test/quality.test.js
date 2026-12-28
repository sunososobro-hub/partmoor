import test from 'node:test'; import assert from 'node:assert/strict';
import { createQuality, findSpared } from '../src/quality.js';
const mem = () => { const m = {}; return { m, getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = v; }, removeItem: k => { delete m[k]; } }; };
function rig(o = {}) { const log = []; let t = 0; const q = createQuality({ storage: null, apply: (l, w) => log.push(w + l), ...o });
  return { q, log, run(secs, fps) { const end = t + secs * 1000; while (t < end) { const f = typeof fps === 'function' ? fps(q.level) : fps; t += 1000 / f; q.tick(t); } }, jump(ms) { t += ms; } }; }

test('good frame rate: nothing changes', () => { const r = rig(); r.run(120, 60); assert.deepEqual(r.log, ['start0']); });
test('slow start is ignored, lasting slowness goes lighter', () => { const r = rig(); r.run(3.5, 10); r.run(20, 60); assert.equal(r.q.level, 0); r.run(5, 20); assert.equal(r.q.level, 1); });
test('gets better again after a hot spell', () => { const r = rig(); r.run(12, l => l ? 60 : 25); assert.equal(r.q.level, 1); r.run(40, 60); assert.equal(r.q.level, 0); });
test('a device on the edge does not flip back and forth', () => { const r = rig(); r.run(1200, l => l ? 60 : 30); assert.ok(r.log.length < 16, r.log.join()); });
test('a hidden tab is not a slow device', () => { const r = rig(); r.run(6, 60); for (let i = 0; i < 30; i++) { r.jump(60000); r.run(.5, 60); } assert.equal(r.q.level, 0); });
test('phone capped at 30 keeps the good picture', () => { const r = rig(); r.run(120, 30); assert.equal(r.q.level, 0); assert.ok(r.q.capped); assert.equal(r.log.at(-1), 'capped0'); });
test('one that happens to reach 30 on the lightest picture is not capped', () => { const r = rig(); r.run(200, l => [18, 22, 30][l]); assert.equal(r.q.level, 2, r.log.join()); assert.ok(!r.q.capped); assert.equal(r.log.filter(x => x.startsWith('capped')).length, 1, 'tried once'); });
test('truly slow phone stays light', () => { const r = rig(); r.run(120, l => 15 + l * 4); assert.equal(r.q.level, 2); assert.ok(!r.q.capped); });
test('remembered level is used, then forgotten', () => { const s = mem(); let now = 1e12; const o = { storage: s, storageKey: 'q', now: () => now, keepMs: 1000 };
  const r = rig(o); r.run(10, l => l ? 50 : 20); assert.equal(r.q.level, 1); assert.deepEqual(rig(o).log, ['saved1']); now += 2000; assert.deepEqual(rig(o).log, ['start0']); s.m.q = '{bad'; assert.deepEqual(rig(o).log, ['start0']); });
test('forced level stays', () => { const r = rig(); r.q.force(2); r.run(200, 60); assert.equal(r.q.level, 2); r.q.resumeAuto(); r.run(60, 60); assert.equal(r.q.level, 0); });
test('the side that is far faster is spared; forced and another version forget it', () => {
  assert.equal(findSpared({ code: 40, card: 10 }), 'card'); assert.equal(findSpared({ code: 8, card: 30 }), 'code'); assert.equal(findSpared({ code: 31, card: 24 }), null); assert.equal(findSpared({ code: 40, card: null }), null);
  const seen = [], r = rig({ load: () => ({ code: 40, card: 10 }), apply: (l, w, spared) => seen.push(spared) }); r.run(10, 20); assert.equal(seen.at(-1), 'card'); assert.equal(r.q.spared, 'card'); r.q.force(1); assert.equal(seen.at(-1), null);
  const s = mem(), o = { storage: s, storageKey: 'q', version: 'a' }; rig(o).run(10, l => l ? 50 : 20); assert.deepEqual(rig(o).log, ['saved1']); assert.deepEqual(rig({ ...o, version: 'b' }).log, ['start0']);
});
