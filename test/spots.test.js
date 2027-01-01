import test from 'node:test'; import assert from 'node:assert/strict';
import { spotBox, layoutBoxes, findOverlaps, findOutside, pickBeside, locksRun, createRunLock } from '../src/control/spots.js';

test('a box: size held between its limits, words grow to the left', () => {
  assert.deepEqual(spotBox({ x: .5, y: .5, size: .2, min: 64, max: 104 }, 800, 400), { left: 360, top: 160, right: 440, bottom: 240, width: 80, height: 80 });
  assert.equal(spotBox({ x: .5, y: .5, size: .2, min: 64, max: 104 }, 800, 200).height, 64); assert.equal(spotBox({ x: .5, y: .5, size: .2, min: 64, max: 104 }, 800, 900).height, 104);
  const pill = spotBox({ x: .8, y: .5, size: .16, min: 56, max: 72, wide: .15, anchor: 'right' }, 1000, 400); assert.equal(pill.right, 800); assert.equal(pill.width, 150); assert.equal(pill.height, 64);
  assert.equal(spotBox({ x: .1, y: .5, size: .2, aspect: 3, anchor: 'left' }, 1000, 400).width, 240);
  assert.equal(layoutBoxes({ a: { x: 0, y: 0, size: .1 } }, 100, 100, { left: 44, top: 5 }).a.left, 39);
});
test('lying on one another, and out of the area', () => {
  const b = (left, top, right, bottom) => ({ left, top, right, bottom }), boxes = { a: b(0, 0, 10, 10), b: b(10, 0, 20, 10), c: b(5, 5, 15, 15), d: b(-1, 40, 9, 50) };
  assert.deepEqual(findOverlaps(boxes), [['a', 'c'], ['b', 'c']], 'touching is not lying on');
  assert.deepEqual(findOverlaps(boxes, { gap: 1 }), [['a', 'b'], ['a', 'c'], ['b', 'c']]);
  assert.deepEqual(findOverlaps(boxes, { groups: [['a', 'c'], ['b', 'd']] }), [['a', 'c']]);
  assert.deepEqual(findOutside(boxes, 20, 45), ['d']);
});
test('beside the trigger, and what locks a run', () => {
  assert.equal(pickBeside(['take', 'door'], ['door', 'take']), 'door'); assert.equal(pickBeside([], ['door']), null);
  assert.ok(locksRun(0, -105, 50)); assert.ok(!locksRun(0, -104, 50)); assert.ok(locksRun(60, -120, 50)); assert.ok(!locksRun(61, -120, 50)); assert.ok(!locksRun(0, 120, 50)); assert.ok(!locksRun(0, -1, 0));
  assert.ok(locksRun(0, -80, 50, { far: 1.5 }));
});
test('run lock: on top of input, and everything that ends it', () => {
  const win = new EventTarget(), doc = new EventTarget(); doc.defaultView = win; doc.visibilityState = 'visible';
  const stick = { contains: t => t === stick, ownerDocument: doc }, input = { enabled: true, move: { x: 0, y: 0, amount: 0 } }, changes = [];
  const run = createRunLock(input, { zone: stick, onChange: (l, a) => changes.push([l, a]) });
  const send = (type, id, x, y, kind = 'touch', on = stick) => { const e = new Event(type); Object.defineProperties(e, { target: { value: on } }); Object.assign(e, { pointerId: id, clientX: x, clientY: y, pointerType: kind }); win.dispatchEvent(e); };
  const push = () => { send('pointerdown', 1, 100, 300); send('pointermove', 1, 100, 150); send('pointerup', 1, 100, 150); };
  send('pointerdown', 1, 100, 300); send('pointermove', 1, 100, 150); assert.ok(run.armed && !run.locked); send('pointerup', 1, 100, 150);
  assert.ok(run.locked); assert.deepEqual(run.move, { x: 0, y: 1, amount: 1 }); assert.deepEqual(changes, [[false, true], [true, false]]);
  send('pointerdown', 2, 500, 200, 'touch', {}); send('pointerup', 2, 500, 100, 'touch', {}); assert.ok(run.locked, 'a finger elsewhere does not end it');
  send('pointerdown', 3, 100, 300); assert.ok(!run.locked, 'the thumb back on the stick'); send('pointerup', 3, 100, 300); assert.ok(!run.locked);
  push(); input.move = { x: 0, y: -1, amount: 1 }; assert.deepEqual(run.move, input.move); assert.ok(!run.locked, 'a walking key'); input.move = { x: 0, y: 0, amount: 0 };
  push(); input.enabled = false; assert.ok(!run.locked, 'a menu'); input.enabled = true; assert.equal(run.move.amount, 0);
  push(); win.dispatchEvent(new Event('blur')); assert.ok(!run.locked);
  push(); doc.visibilityState = 'hidden'; doc.dispatchEvent(new Event('visibilitychange')); assert.ok(!run.locked); doc.visibilityState = 'visible';
  send('pointerdown', 1, 100, 300); send('pointermove', 1, 100, 150); send('pointercancel', 1, 100, 150); assert.ok(!run.locked && !run.armed, 'taken away by the system');
  send('pointerdown', 1, 100, 300, 'mouse'); send('pointerup', 1, 100, 100, 'mouse'); assert.ok(!run.locked);
  push(); run.destroy(); assert.ok(!run.locked); push(); assert.ok(!run.locked, 'no longer listening');
});
