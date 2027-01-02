// A run along a road and its marks: `course`
import test from 'node:test'; import assert from 'node:assert/strict';
import { createRun, startRun, stepRun, addFault, holdFault, voidRun, getResult, isBetter, createLineWatch, watchLine } from '../src/people/ride/course.js';

const near = (a, b, by, what = '') => assert.ok(Math.abs(a - b) <= by, `${what} ${a} is not ${b}`);
const Faults = { line: { once: 5, each: 2, rest: 0.3 }, off: { once: 3, rest: 0.5, after: 0.2 }, bump: { once: 10 }, fall: { once: 15 } };
const straight = { points: [[0, 0], [0, 1000]] };
/** Up one leg, round and down the other, 20 m beside it */
const hairpin = { points: [[0, 0], [0, 200], [-10, 210], [-20, 200], [-20, 0]] };
/** Goes the way of these places at `speed`. @returns all that happened */
function ride(run, places, { speed = 20, step = 1 / 30, isRiding = true, each = () => null } = {}) {
  const told = [];
  for (let i = 1; i < places.length; i++) {
    const [[ax, az], [bx, bz]] = [places[i - 1], places[i]], long = Math.hypot(bx - ax, bz - az) / (run.scale ?? 1), count = Math.ceil(long / speed / step), heading = Math.atan2(bx - ax, bz - az);
    for (let k = 1; k <= count; k++) { const pose = { x: ax + (bx - ax) * k / count, z: az + (bz - az) * k / count, heading, speed, isRiding }; told.push(...stepRun(run, pose, step), ...[each(pose, step)].filter(Boolean)); }
  }
  return told;
}
const begin = (route, rules = { faults: Faults }) => { const run = createRun(route, rules); startRun(run); return run; };

test('it counts down, and the time runs from go to the finish', () => {
  const run = createRun(straight, { faults: Faults }); startRun(run, 3);
  assert.deepEqual(stepRun(run, { x: 0, z: 0, heading: 0, speed: 0 }, 2), []); assert.equal(run.stage, 'counting'); near(run.count, 1, 1e-9); assert.equal(addFault(run, 'bump'), null, 'nothing counts before');
  assert.deepEqual(stepRun(run, { x: 0, z: 0, heading: 0, speed: 0 }, 1.1), [{ kind: 'go' }]);
  const told = ride(run, [[2, 0], [2, 500]]); near(run.at, 500, .1); near(run.left, 500, .1); near(run.seconds, 25, .1); assert.deepEqual(told, []);
  assert.deepEqual(ride(run, [[2, 500], [2, 1100]]), [{ kind: 'done' }]);
  const result = getResult(run); assert.equal(result.score, 100); assert.equal(result.isDone, true); near(result.seconds, 49.9, .1); near(result.top, 20, 1e-9);
});

test('the marks are all that was taken off, each thing once, and never under nothing', () => {
  const run = begin(straight); ride(run, [[0, 0], [0, 20]]);
  assert.deepEqual(addFault(run, 'bump'), { kind: 'fault', name: 'bump', points: 10 }); assert.equal(addFault(run, 'bump'), null, 'the same knock');
  for (let i = 0; i < 60; i++) { stepRun(run, { x: 0, z: 20, heading: 0, speed: 0 }, 1 / 30); assert.equal(addFault(run, 'bump'), null, 'a long scrape is one'); }
  ride(run, [[0, 20], [0, 60]]); assert.ok(addFault(run, 'bump')); assert.ok(addFault(run, 'fall'));
  let { score, faults } = getResult(run); assert.equal(score, 65); assert.equal(score, 100 - faults.reduce((sum, { points }) => sum + points, 0)); assert.equal(faults.find(({ name }) => name === 'bump').times, 2);
  for (let i = 0; i < 12; i++) { ride(run, [[0, 60], [0, 100]]); ride(run, [[0, 100], [0, 60]]); addFault(run, 'fall'); } assert.equal(getResult(run).score, 0);
  assert.equal(addFault(run, 'nobody knows'), null);
});

test('what goes on costs once and then by the second; a moment of it is nothing, and a short break no new one', () => {
  const run = begin(straight), told = []; let on = true; const go = seconds => { for (let t = 0; t < seconds - 1e-9; t += .05) { stepRun(run, { x: 0, z: 1, heading: 0, speed: 0 }, .05); const one = holdFault(run, 'line', on, .05); if (one) told.push(one.points); } };
  go(3.1); assert.deepEqual(told, [5, 2, 2, 2]); on = false; go(.15); on = true; go(.1); assert.deepEqual(told, [5, 2, 2, 2], 'still the same one'); on = false; go(1); on = true; go(.1); assert.deepEqual(told, [5, 2, 2, 2, 5]);
  assert.equal(run.faults.line.times, 2); assert.equal(run.faults.line.points, 16);
  assert.equal(holdFault(run, 'off', true, .1), null); holdFault(run, 'off', false, .1); assert.equal(holdFault(run, 'off', true, .15), null); assert.equal(holdFault(run, 'off', true, .1).points, 3);
  const quiet = begin(straight); assert.equal(holdFault(quiet, 'line', true, .5, false), null); assert.equal(holdFault(quiet, 'line', true, 1, false).points, 2); assert.equal(quiet.faults.line.times, 0);
});

test('only going along the road brings one on: no short cut, no lift, and back where one left it goes on', () => {
  const run = begin(hairpin); ride(run, [[0, 0], [0, 100]]);
  assert.deepEqual(ride(run, [[0, 100], [-20, 100]]).concat(ride(run, [[-20, 100], [-20, 0]])), [{ kind: 'astray' }], 'across to the other leg');
  assert.equal(run.stage, 'running'); assert.ok(run.at < 150, `${run.at}`); assert.ok(run.back > 60);
  const left = run.at; assert.deepEqual(ride(run, [[-20, 0], [0, 0]]), [{ kind: 'back' }]); assert.ok(run.at <= left);
  assert.deepEqual(ride(run, [[0, 0], [0, 200], [-10, 210], [-20, 200], [-20, 0]]), [{ kind: 'done' }]);
  const lifted = begin(straight); ride(lifted, [[0, 0], [0, 100]]); assert.deepEqual(stepRun(lifted, { x: 0, z: 900, heading: 0, speed: 0 }, 1 / 30), [{ kind: 'astray' }]); ride(lifted, [[0, 900], [0, 1000]]); assert.equal(lifted.stage, 'running'); assert.ok(lifted.at < 110);
});

test('a bend may be cut and a wide road ridden at its edge', () => {
  const points = Array.from({ length: 41 }, (_, i) => [12 - 12 * Math.cos(i * Math.PI / 40), 100 + 12 * Math.sin(i * Math.PI / 40)]), run = begin({ points: [[0, 0], ...points, [24, 0]] });
  const inner = points.map(([x, z]) => [12 + (x - 12) * .7, 100 + (z - 100) * .7]); assert.deepEqual(ride(run, [[3.6, 0], ...inner, [20.4, 0]], { speed: 8 }), [{ kind: 'done' }]);
  const wide = begin({ points: [[0, 0], [0, 300]], halves: [15] }); assert.deepEqual(ride(wide, [[-14, 0], [-14, 300]]), [{ kind: 'done' }]); const lane = begin({ points: [[0, 0], [0, 300]], halves: [3] }); assert.equal(ride(lane, [[-14, 0], [-14, 300]])[0].kind, 'astray');
});

test('the other way round nobody arrives, and it is told', () => {
  const run = begin(straight); ride(run, [[0, 0], [0, 200]]); ride(run, [[0, 200], [0, 100]]); assert.equal(run.isBackwards, true); near(run.at, 100, 1); near(run.done, 200, .1);
  ride(run, [[0, 100], [0, 300]]); assert.equal(run.isBackwards, false); near(run.at, 300, .1);
  const wrong = begin(straight); assert.deepEqual(ride(wrong, [[0, 1000], [0, 0]]), [{ kind: 'astray' }, { kind: 'back' }]); assert.equal(wrong.stage, 'running');
});

test('after a fall the time runs on, the vehicle may slide, and only who rides arrives', () => {
  const run = begin(straight); ride(run, [[0, 0], [0, 980]]); const { seconds } = run; ride(run, [[0, 980], [0, 1000]], { isRiding: false, speed: 10 }); assert.equal(run.stage, 'running'); near(run.seconds - seconds, 2, .1); near(run.at, 1000, .5);
  assert.deepEqual(stepRun(run, { x: 0, z: 1000, heading: 0, speed: 0 }, .03), [{ kind: 'done' }]);
  const given = begin(straight); ride(given, [[0, 0], [0, 50]]); voidRun(given, 'called'); ride(given, [[0, 50], [0, 1000]]); const result = getResult(given); assert.deepEqual([result.isDone, result.why], [false, 'called']);
});

test('the better one has more points, or the same in less time', () => {
  const a = { score: 90, seconds: 200 }; assert.ok(isBetter(a, null)); assert.ok(isBetter(a, { score: 85, seconds: 100 })); assert.ok(isBetter(a, { score: 90, seconds: 201 })); assert.ok(!isBetter(a, a)); assert.ok(!isBetter(a, { score: 95, seconds: 500 }));
});

const Bike = { length: 2.1, width: .7 };
/** Two stretches of line along +z with a crossroads of 20 m between them */
const painted = [[0, 0, 0, 100], [0, 100, 0, 300], [0, 320, 0, 500], [-50, 310, 50, 310]];
/** Goes to all these places: [metres right of the line, z]. @returns how often it came over, and how many steps it was there */
function pass(places, lines = painted, { spec = Bike, way = 0, turn = 1, scale = 1 } = {}) {
  const watch = createLineWatch(); let [crossed, over, gap] = [0, 0, 0];
  for (let i = 1; i < places.length; i++) for (let k = 0; k < 40; k++) {
    // right of +z is -x
    const [[a, p], [b, q]] = [places[i - 1], places[i]], t = k / 40, x = -(a + (b - a) * t) * turn * scale, z = (p + (q - p) * t) * scale, heading = Math.atan2(-(b - a) * turn, q - p);
    const found = watchLine(watch, lines, { x, z, heading }, spec, way, { scale }); crossed += found.isCrossed; over += found.isOver; gap += found.isOver && !found.hasCrossed;
  }
  return { crossed, over, gap };
}

test('over the line twenty times is twenty, and there and back is once', () => {
  const places = [[1.5, 5]]; for (let i = 0; i < 20; i++) places.push([-1.5, 10 + i * 14], [1.5, 17 + i * 14]);
  assert.equal(pass(places).crossed, 20); assert.equal(pass(places, painted.map(([ax, az, bx, bz]) => [bx, bz, ax, az])).crossed, 20, 'however it is drawn');
  assert.equal(pass(places, painted.map(line => line.map(v => v * 1.1)), { scale: 1.1 }).crossed, 20);
});

test('beside it, on it and trembling on it is nothing', () => {
  for (const at of [.54, .3, 0, -.3]) assert.deepEqual(pass([[1.5, 5], [at, 20], [at, 280]]), { crossed: 0, over: 0, gap: 0 }, `${at}`);
  const tremble = [[1, 5]]; for (let i = 0; i < 40; i++) tremble.push([i % 2 ? .45 : -.45, 10 + i * 6]); assert.equal(pass(tremble).crossed, 0);
  const once = [[1, 5], [-1.2, 20]]; for (let i = 0; i < 30; i++) once.push([i % 2 ? .1 : -1.2, 30 + i * 6]); assert.equal(pass(once).crossed, 1, 'not all back in between');
});

test('where there is no line nothing is crossed, and who stays over there after a gap is there without having crossed', () => {
  assert.deepEqual(pass([[1.5, 280], [1.5, 303], [-3, 309], [1.5, 317], [1.5, 400]]), { crossed: 0, over: 0, gap: 0 }, 'round something at the crossroads');
  const stays = pass([[1.5, 280], [1.5, 301], [-2, 312], [-2, 400]]); assert.equal(stays.crossed, 0); assert.ok(stays.gap > 20); assert.equal(stays.gap, stays.over);
  assert.deepEqual(pass([[1.5, 5], [-1.5, 50], [1.5, 90]], []), { crossed: 0, over: 0, gap: 0 }); assert.deepEqual(pass([[1.5, 305], [-20, 312]], [painted[3]]), { crossed: 0, over: 0, gap: 0 }, 'the line of the other road');
});

test('a car has to be over with all of it, askew too', () => {
  const car = { length: 4.6, width: 1.8 }; assert.equal(pass([[2, 5], [-.9, 40], [-.9, 100]], painted, { spec: car }).crossed, 0); assert.equal(pass([[2, 5], [-1.3, 40], [-1.3, 100]], painted, { spec: car }).crossed, 1);
});

test('round a bend the line is one all the way', () => {
  const at = (i, r = 15) => [r * Math.cos(i * Math.PI / 12), r * Math.sin(i * Math.PI / 12)], lines = Array.from({ length: 12 }, (_, i) => [...at(i), ...at(i + 1)]);
  for (const [r, expected] of [[16.5, 0], [13.5, 0]]) { const watch = createLineWatch(); let [crossed, missing] = [0, 0]; for (let i = 2; i < 118; i++) { const a = i * Math.PI / 120, pose = { x: r * Math.cos(a), z: r * Math.sin(a), heading: Math.atan2(-Math.sin(a), Math.cos(a)) }, found = watchLine(watch, lines, pose, Bike, pose.heading); crossed += found.isCrossed; missing += found.aside === null; } assert.equal(crossed, expected); assert.equal(missing, 0, `r ${r}`); }
});
