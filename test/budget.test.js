import test from 'node:test'; import assert from 'node:assert/strict';
import { createBudget } from '../src/budget.js';
// every step takes `cost` milliseconds of a made-up clock
const rig = (o = {}) => { let t = 0; const log = [], b = createBudget({ ms: 4, now: () => t, onError: e => log.push('! ' + e.message), ...o }); return { b, log, step: (name, cost = 1) => () => { t += cost; log.push(name); }, spend: ms => { t += ms; } }; };

test('budget: stops when the time is up, goes on in the next frame', () => { const r = rig(); for (let i = 0; i < 10; i++) r.b.add(r.step(i)); assert.equal(r.b.run(), 4); assert.deepEqual(r.log, [0, 1, 2, 3]); assert.equal(r.b.size, 6); r.b.run(); r.b.run(); assert.equal(r.b.size, 0); assert.equal(r.b.run(), 0); });
test('budget: a step longer than the budget still gets done, one a frame', () => { const r = rig(); r.b.add(r.step('a', 50)); r.b.add(r.step('b', 50)); r.b.run(); assert.deepEqual(r.log, ['a']); r.b.run(0); assert.deepEqual(r.log, ['a', 'b']); });
test('budget: a generator is cut between its steps and finished before its equals', () => { const r = rig({ ms: 2 }); r.b.add(function* () { r.step('a1')(); yield; r.step('a2')(); yield; r.step('a3')(); }); r.b.add(r.step('b')); r.b.run(); r.b.run(); r.b.run(); r.b.run(); assert.deepEqual(r.log, ['a1', 'a2', 'a3', 'b']); });
test('budget: near things first', () => { const r = rig(); r.b.add(r.step('far'), { order: 9 }); r.b.add(r.step('near'), { order: 1 }); r.b.add(r.step('near too'), { order: 1 }); r.b.run(Infinity); assert.deepEqual(r.log, ['near', 'near too', 'far']); });
test('budget: the same key takes the place of the old one, drop cleans up', () => { const r = rig(); r.b.add(r.step('old'), { key: 'k' }); r.b.add(r.step('new'), { key: 'k' }); r.b.run(); assert.deepEqual(r.log, ['new']);
  r.b.add(function* () { try { yield; yield; } finally { r.log.push('cleaned'); } }, { key: 'g' }); r.b.run(0); r.b.run(0); assert.equal(r.b.drop('g'), true); assert.equal(r.b.drop('g'), false); assert.deepEqual(r.log, ['new', 'cleaned']); assert.equal(r.b.size, 0); });
test('budget: a job that drops itself, or adds another, is no trouble', () => { const r = rig(); r.b.add(() => { r.b.drop('me'); r.b.add(r.step('next')); }, { key: 'me' }); r.b.run(); assert.deepEqual(r.log, ['next']); assert.equal(r.b.size, 0); });
test('budget: one that throws does not stop the others', () => { const r = rig(); r.b.add(() => { throw new Error('x'); }); r.b.add(function* () { yield; throw new Error('y'); }); r.b.add(r.step('ok')); r.b.run(); assert.deepEqual(r.log, ['! x', '! y', 'ok']); });
test('budget: a generator that drops or replaces itself is still cleaned up', () => { const r = rig();
  r.b.add(function* () { try { yield; r.b.add(r.step('new'), { key: 'k' }); yield; r.step('never')(); } finally { r.log.push('cleaned'); } }, { key: 'k' }); r.b.run(Infinity); assert.deepEqual(r.log, ['cleaned', 'new']); assert.equal(r.b.size, 0); });
