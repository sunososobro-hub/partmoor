import test from 'node:test'; import assert from 'node:assert/strict';
import * as old from './drive-0.19.js'; import * as now from '../src/drive.js'; import { createRandom } from '../src/random.js';
const { createDriveState, stepDrive, createDriveCamera, stepDriveCamera } = now;

const Car = { length: 4.6, width: 1.8, maxSpeed: 17, reverseSpeed: 4, acceleration: 4.5, braking: 10, drag: 1.6, turnRadius: 5, grip: 6, lean: 0, eye: { left: .4, up: 1.2, forward: 0 }, chase: { back: 8, up: 2 } };
const Bike = { ...Car, length: 1.9, width: .7, maxSpeed: 14, reverseSpeed: 1.5, acceleration: 5, turnRadius: 2, grip: 7, lean: .35 };
const Feel = { response: 25, slip: .3, handbrakeGrip: .35, handbrakeBrake: .4, slope: 1, dive: .05, roll: .07, bounce: .35, jolt: .1 };
const heavy = { ...Car, feel: Feel }, bike = { ...Bike, feel: { ...Feel, roll: undefined, bank: .6 } };
const Free = () => 0, input = (throttle, steer = 0, handbrake = false) => ({ throttle, steer, handbrake });
const wall = (_, z, radius) => Math.max(0, z + radius - 20);
const start = (speed = 0, heading = 0) => Object.assign(createDriveState({ x: 0, z: 0, heading }), { speed });
function run(state, by, seconds, { spec = heavy, depth = Free, ground, rate = 60, each } = {}) {
  for (let i = 0; i < Math.round(seconds * rate); i++) { const hit = stepDrive(state, by, spec, 1 / rate, 1, depth, { ground }); each?.(state, hit, i); }
  return state;
}
const near = (a, b, by, what = '') => assert.ok(Math.abs(a - b) <= by, `${what} ${a} is not ${b}`);

test('without the new options every number is exactly the old one', () => {
  for (const name of Object.keys(old)) assert.equal(typeof now[name], typeof old[name], name);
  assert.deepStrictEqual(now.createDriveState({ x: 1, z: 2, heading: 3 }), old.createDriveState({ x: 1, z: 2, heading: 3 }));
  let hits = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const r = createRandom(seed), scale = 1 + r() * 2, spec = { ...(seed % 2 ? Car : Bike), ...(seed % 3 ? {} : { steerRate: 4, leanRate: 3 }) };
    const poles = Array.from({ length: 60 }, () => [(r() - .5) * 90 * scale, (r() - .5) * 90 * scale, (.2 + r() * 2) * scale]);
    const depth = (x, z, radius) => poles.reduce((sum, [px, pz, pr]) => sum + Math.max(0, pr + radius - Math.hypot(x - px, z - pz)), 0);
    const a = old.createDriveState({ x: 0, z: 0, heading: r() * 6 }), b = now.createDriveState({ ...a });
    let by = input(1), extra;
    for (let i = 0; i < 1200; i++) {
      if (i % 40 === 0) { by = input(r() < .6 ? 1 : r() * 2 - 1, r() * 2 - 1, r() < .1); extra = r() < .5 ? [] : [{ ground: x => x }]; }
      const dt = .004 + r() * .04, one = old.stepDrive(a, by, spec, dt, scale, depth), two = now.stepDrive(b, by, spec, dt, scale, depth, ...extra);
      hits += one > 1; assert.ok(Object.is(one, two), `${one} ${two}`); assert.deepStrictEqual(b, a);   // bit for bit, and no new fields
    }
    const blocked = (x, y, z) => depth(x, z, .1) > 0;
    assert.deepStrictEqual(now.getChaseCamera(b, spec, 3, 1, .2, scale, blocked), old.getChaseCamera(a, spec, 3, 1, .2, scale, blocked));
    assert.deepStrictEqual(now.getDriverEye(b, spec, 3, scale), old.getDriverEye(a, spec, 3, scale));
    assert.deepStrictEqual(now.getExitSpot(b, spec, .4, scale, x => x > 0), old.getExitSpot(a, spec, .4, scale, x => x > 0));
    assert.deepStrictEqual(now.getFootprint(b, spec, scale), old.getFootprint(a, spec, scale));
  }
  assert.ok(hits > 100, `the walls were really hit: ${hits}`);
});

test('an empty feel drives the same way too', () => {
  const a = start(), b = start(), spec = { ...Bike, feel: {} };
  for (let i = 0; i < 900; i++) { const by = input(i % 300 < 200 ? 1 : -1, Math.sin(i / 50), i % 400 > 380); old.stepDrive(a, by, Bike, 1 / 60, 1, wall); stepDrive(b, by, spec, 1 / 60, 1, wall); for (const k of Object.keys(a)) near(b[k], a[k], 1e-9, k); }
});

test('pedals take a moment, and the top speed stays', () => {
  const light = run(start(), input(1), .1, { spec: Car }), slow = run(start(), input(1), .1); assert.ok(slow.speed < light.speed * .7 && slow.speed > 0);
  near(run(start(), input(1), 12).speed, 17, .01); assert.equal(run(start(17), input(-1), 2).speed <= 0, true);
});

test('the nose goes down when braking, up when starting, and comes to rest', () => {
  const s = run(start(15), input(-1), .5); assert.ok(s.pitch > .03, `${s.pitch}`); assert.ok(run(start(), input(1), .4).pitch < -.005);
  run(s, input(0), 14); assert.equal(s.speed, 0); near(s.pitch, 0, 1e-3);
});

test('cars lean out of a bend, two wheels into it', () => {
  // right is positive, steer 1 is right
  const car = run(start(12), input(1, 1), 1); assert.ok(car.roll < -.05, `${car.roll}`); assert.equal(car.lean, 0);
  const two = run(start(10), input(1, 1), 1, { spec: bike }); assert.ok(two.lean > .45 && two.lean < .75, `${two.lean}`); assert.equal(two.roll, 0);
  const left = run(start(10), input(1, -1), 1, { spec: bike }); near(left.lean, -two.lean, 1e-6);
});

test('holds the road in slow bends, drifts in fast ones, and the handbrake throws the tail out', () => {
  const angle = s => Math.abs(Math.atan2(s.slide, s.speed));
  assert.ok(angle(run(start(3), input(.2, 1), 1)) < .01); const fast = run(start(16), input(1, 1), 1.2); assert.ok(angle(fast) > .03 && angle(fast) < .4, `${angle(fast)}`); assert.ok(fast.slide > 0, 'it still goes to the outside');
  const tail = run(start(14), input(0, 1, true), .8); assert.ok(angle(tail) > angle(fast) * 1.5, `${angle(tail)}`);
  run(tail, input(1), 1.5); assert.ok(angle(tail) < .01, 'and catches itself');
});

test('climbs slower, rolls on faster, holds when parked', () => {
  const hill = k => (x, z) => z * k, flat = run(start(), input(1), 15).speed, up = run(start(), input(1), 15, { ground: hill(.12) }), down = run(start(), input(1), 15, { ground: hill(-.12) });
  assert.ok(up.speed < flat * .85 && up.speed > flat * .5, `${up.speed}`); assert.ok(down.speed > flat * 1.1 && down.speed < flat * 1.5, `${down.speed}`); near(up.grade, Math.atan(.12), 1e-6);
  assert.equal(run(start(), input(0), 5, { ground: hill(-.3) }).z, 0); assert.ok(Math.abs(run(start(), input(0, 0, true), 5, { ground: hill(-.3) }).z) < 1e-9);
  assert.equal(run(start(), input(1), 5, { ground: hill(.12), spec: { ...heavy, feel: { ...Feel, slope: 0 } } }).speed > up.speed, true);
});

test('head on into a wall: says how hard and which way, and comes back a little', () => {
  let hit = null, back = 0; const s = run(start(14), input(0), 7, { depth: wall, each: (s, force) => { if (force > 1 && !hit) hit = { force, ...s.hit }; back = Math.min(back, s.speed); assert.ok(s.z + Car.length / 2 <= 20.02); } });
  assert.ok(hit.force > 11 && hit.force < 14); assert.equal(hit.force, hit.speed); near(hit.z, -1, 1e-6); near(hit.x, 0, 1e-6); near(hit.forward, 2.3, .05); near(hit.left, 0, .01);
  assert.ok(back < -3 && back > -6, `${back}`); assert.equal(s.speed, 0); assert.ok(s.z < 17); near(s.heading, 0, 1e-6); assert.equal(s.hit, null);
});

test('at an angle it is turned along the wall and goes on', () => {
  const s = start(14, .7); let first = null; run(s, input(0), 2.2, { depth: wall, each: s => { first ??= s.hit && { ...s.hit, heading: s.heading, spin: s.spin }; } });
  assert.ok(first.speed > 6 && first.speed < 12, `${first.speed}`); assert.ok(first.left < 0 && first.forward > 1, 'hit with the right of its nose'); assert.ok(s.heading > .9, `turned along it: ${s.heading}`); assert.ok(s.x > 12, `went on: ${s.x}`); assert.ok(run(s, input(0), 6, { depth: wall }).spin === 0);
});

test('grinds along a wall it steers into, and can back away', () => {
  const s = run(start(10, 1.45), input(1, -1), 4, { depth: wall }); assert.ok(Math.abs(s.x) > 8, `${s.x}`); assert.ok(Number.isFinite(s.heading));
  const p = run(start(), input(1), 6, { depth: wall }), z = p.z; assert.ok(Math.abs(p.speed) < 1); run(p, input(-1), 2, { depth: wall }); assert.ok(p.z < z - 2);
});

test('gets out of a wall it starts in, and never gets deeper into one', () => {
  assert.ok(run(start(), input(-1), 2, { depth: (_, z, r) => Math.max(0, z + r - 2) }).z < -2);
  for (let seed = 1; seed <= 40; seed++) {
    const r = createRandom(seed), spec = seed % 2 ? heavy : bike, poles = Array.from({ length: 80 }, () => [(r() - .5) * 90, (r() - .5) * 90, .2 + r() * 2]).filter(([x, z]) => Math.hypot(x, z) > 7);
    const depth = (x, z, radius) => poles.reduce((sum, [px, pz, pr]) => sum + Math.max(0, pr + radius - Math.hypot(x - px, z - pz)), 0) + Math.max(0, Math.abs(x) + radius - 45) + Math.max(0, Math.abs(z) + radius - 45);
    const s = start(0, r() * 6); let by;
    for (let i = 0; i < 2400; i++) {
      if (i % 40 === 0) by = input(r() < .7 ? 1 : -1, r() * 2 - 1, r() < .1);
      stepDrive(s, by, spec, .004 + r() * .06, 1, depth, { ground: x => Math.sin(x / 9) * 3 });
      const deep = now.getFootprint(s, spec, 1).reduce((sum, c) => sum + depth(c.x, c.z, c.radius), 0); assert.ok(deep < .35, `seed ${seed} frame ${i}: ${deep}`);
      for (const k of ['x', 'z', 'heading', 'speed', 'slide', 'spin', 'pitch', 'roll', 'lean']) assert.ok(Number.isFinite(s[k]), k); assert.ok(Math.hypot(s.speed, s.slide) < 30 && Math.abs(s.pitch) < .6 && Math.abs(s.roll) < .6 && Math.abs(s.lean) < 1.3, JSON.stringify(s));
    }
  }
});

test('a wall that only says yes or no still throws it back', () => { const s = run(start(12), input(0), 1.5, { depth: (x, z, r) => z + r > 10 ? 1 : 0 }); assert.ok(s.z < 7.7 && s.speed <= 0); });

test('the same on a 30, 60 and 120 Hz screen, and in units of the world', () => {
  const drive = rate => { const s = start(); run(s, input(1), 3, { rate }); run(s, input(1, .8), 1.5, { rate }); run(s, input(-.6, -.5), 1, { rate }); return s; }, a = drive(60);
  for (const rate of [30, 120]) { const b = drive(rate); near(b.x, a.x, 1.2, 'x'); near(b.z, a.z, 1.2, 'z'); near(b.heading, a.heading, .06, 'heading'); near(b.speed, a.speed, .35, 'speed'); }
  const one = start(12, .5), two = start(12, .5); for (let i = 0; i < 240; i++) { stepDrive(one, input(1, .4), heavy, 1 / 60, 1, wall); stepDrive(two, input(1, .4), heavy, 1 / 60, 2, (x, z, r) => Math.max(0, z + r - 40)); }
  near(two.x, one.x * 2, 1e-6); near(two.z, one.z * 2, 1e-6); near(two.heading, one.heading, 1e-6);
});

test('the camera widens, trails the turn, shakes after a hit and calms down', () => {
  const spec = { ...heavy, camera: { wide: 12, lag: .25, shake: .3 } }, s = start(16), c = createDriveCamera(s);
  for (let i = 0; i < 120; i++) { stepDrive(s, input(1), spec, 1 / 60, 1, Free); stepDriveCamera(c, s, spec, 1 / 60); } assert.ok(c.wide > 10 && c.wide <= 12); assert.equal(c.x, 0); near(c.heading, s.heading, 1e-6);
  for (let i = 0; i < 60; i++) { stepDrive(s, input(1, 1), spec, 1 / 60, 1, Free); stepDriveCamera(c, s, spec, 1 / 60); } assert.ok(c.heading > s.heading + .04 && c.heading < s.heading + .61, 'behind the turn');
  const w = start(14), k = createDriveCamera(w); let most = 0; for (let i = 0; i < 300; i++) { stepDrive(w, input(0), spec, 1 / 60, 1, wall); stepDriveCamera(k, w, spec, 1 / 60); most = Math.max(most, Math.hypot(k.x, k.y)); }
  assert.ok(most > .08 && most <= .43, `${most}`); near(k.x, 0, 1e-9); near(k.roll, 0, 1e-9);
  const still = createDriveCamera(s); stepDriveCamera(still, s, Car, 1 / 60); assert.deepEqual([still.heading, still.wide, still.x, still.y, still.roll], [s.heading, 0, 0, 0, 0], 'without spec.camera nothing');
});
