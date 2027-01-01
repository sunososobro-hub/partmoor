// A motorcycle: `feel.tilt` of drive. It turns by leaning, not by the bars
import test from 'node:test'; import assert from 'node:assert/strict';
import { createDriveState, stepDrive, createDriveCamera, stepDriveCamera } from '../src/drive.js'; import { createRandom } from '../src/random.js';

const Scooter = { length: 1.9, width: .7, maxSpeed: 14, reverseSpeed: 1.5, acceleration: 5, braking: 9, drag: 1.6, turnRadius: 2, grip: 7.5, lean: .35, eye: { left: 0, up: 1.45, forward: -.15 }, chase: { back: 3.6, up: 1.5 }, feel: { response: 36, slip: .2, handbrakeGrip: .45, align: 2.6, bounce: .3, dive: .06, bank: .55, stiffness: 8, damping: .6 } };
const Moto = { ...Scooter, length: 2.1, maxSpeed: 33, acceleration: 6.5, braking: 11, turnRadius: 3.4, grip: 9.5, steerRate: 3, feel: { response: 40, slip: .06, handbrakeGrip: .5, align: 3, bounce: .3, dive: .08, lift: .06, tilt: .785, rise: .3, circle: .75, steerBack: 5, stiffness: 8, damping: .6 } };
const Free = () => 0, input = (throttle, steer = 0, handbrake = false) => ({ throttle, steer, handbrake }), deg = Math.PI / 180;
const start = (speed = 0) => Object.assign(createDriveState({ x: 0, z: 0, heading: 0 }), { speed });
function run(state, by, seconds, { spec = Moto, depth = Free, rate = 60, each } = {}) { for (let i = 0; i < Math.round(seconds * rate); i++) { const was = state.heading; stepDrive(state, typeof by === 'function' ? by(i / rate) : by, spec, 1 / rate, 1, depth); each?.(state, i / rate, (state.heading - was) * rate); } return state; }
const near = (a, b, by, what = '') => assert.ok(Math.abs(a - b) <= by, `${what} ${a} is not ${b}`);

test('it goes over first and turns after that', () => {
  const s = start(15); let turned = null, over = null;
  run(s, input(.45, 1), 2, { each: (s, t, turn) => { if (turned === null && turn < -.3) turned = t; if (over === null && s.lean > 10 * deg) over = t; } });
  const first = run(start(15), input(0, 1), 1 / 60); assert.ok(first.heading > -1e-3, `the bars alone do not turn it: ${first.heading}`);
  assert.ok(over !== null && turned > over, `over at ${over}, turns at ${turned}`); assert.ok(s.lean > 35 * deg && s.lean <= 46 * deg, `${s.lean / deg}`); assert.ok(s.heading < 0);
  const left = run(start(15), input(.45, -1), 2); near(left.heading, -s.heading, 1e-6); near(left.lean, -s.lean, 1e-6);
});

test('from one side to the other takes longer the faster it goes, and never snaps', () => {
  const flip = speed => { const s = run(start(speed), input(0, 1), 1.5, { spec: { ...Moto, drag: 0 } }); let t = 0, most = 0; while (s.lean > -30 * deg && t < 5) { const was = s.lean; run(s, input(0, -1), 1 / 60, { spec: { ...Moto, drag: 0 } }); most = Math.max(most, Math.abs(s.lean - was) * 60); t += 1 / 60; } return [t, most]; };
  const [slow] = flip(10), [fast, rate] = flip(30); assert.ok(slow > .55 && slow < 1.1, `${slow}`); assert.ok(fast > slow * 1.2 && fast < 1.8, `${fast}`); assert.ok(rate < 2.5, `${rate}`);
});

test('too fast for the bend it runs wide, by what the tyres hold', () => {
  const radius = speed => { const s = run(start(speed), input(0, 1), 1.5, { spec: { ...Moto, drag: 0 } }), { heading } = s; run(s, input(0, 1), .5, { spec: { ...Moto, drag: 0 } }); return speed * .5 / Math.abs(s.heading - heading); };
  for (const speed of [12, 18, 26]) near(radius(speed) / (speed * speed / 9.5), 1, .12, `${speed} m/s`);
  const slow = run(start(1.5), input(0, 1), .5, { spec: { ...Moto, drag: 0 } }); assert.ok(slow.heading < -.15, 'at walking pace the bars turn it');
});

test('opening up stands it up and lets it run wide; braking takes from what holds it', () => {
  const held = run(start(14), input(.42, 1), 1), open = run(start(14), input(1, 1), 1), brake = run(start(20), input(-1, 1), .7); assert.ok(open.lean < held.lean * .85, `${open.lean} ${held.lean}`);
  const coast = run(start(20), input(0, 1), .7), turn = (s, by) => { const { heading, speed } = s; run(s, input(by, 1), 1 / 60); return Math.abs(s.heading - heading) * 60 * speed; }; assert.ok(turn(brake, -1) < turn(coast, 0) * .85, 'braking hard it holds less to the side'); assert.ok(brake.pitch > .04 && open.pitch < -.02);
  const up = by => { const s = run(start(14), input(0, 1), 1.2); let t = 0; while (s.lean > 8 * deg && t < 3) { run(s, by, 1 / 60); t += 1 / 60; } return t; }; assert.ok(up(input(1)) < up(input(0)), 'and out of a bend it is upright sooner with the throttle');
});

test('a hundred in about four seconds, and it stops', () => {
  const s = start(); let t = 0; while (s.speed < 27.78 && t < 9) { run(s, input(1), 1 / 60); t += 1 / 60; } assert.ok(t > 3.4 && t < 4.8, `${t}`); run(s, input(1), 3); near(s.speed, 33, .01);
  assert.ok(run(s, input(-1), 3.2).speed < .5); run(s, input(0, 1), 6); near(s.lean, 0, .01); near(s.pitch, 0, .01);
});

test('a key tapped for a wide bend does not shake it from side to side', () => {
  // right for a third of every 0.3 s
  const tapped = t => input(.4, t % .3 < .1 ? 1 : 0), wobble = spec => { let least = 9, most = -9; run(start(13), tapped, 4, { spec, each: (s, t, turn) => { if (t > 2) { least = Math.min(least, turn); most = Math.max(most, turn); } } }); return most - least; };
  const moto = wobble(Moto), scooter = wobble(Scooter); assert.ok(moto < .2 && moto < scooter * .4, `${moto} ${scooter}`);
});

test('the same at 30, 60 and 120 frames a second; any driving stays finite', () => {
  const go = rate => { const s = start(); run(s, input(1), 2, { rate }); run(s, input(.2, .7), 1.5, { rate }); run(s, input(-.5, -.6), 1, { rate }); return s; }, a = go(60);
  for (const rate of [30, 120]) { const b = go(rate); near(b.x, a.x, 1.5, 'x'); near(b.z, a.z, 1.5, 'z'); near(b.heading, a.heading, .06, 'heading'); near(b.speed, a.speed, .35, 'speed'); }
  for (let seed = 1; seed <= 30; seed++) {
    const r = createRandom(seed), poles = Array.from({ length: 80 }, () => [(r() - .5) * 90, (r() - .5) * 90, .2 + r() * 2]).filter(([x, z]) => Math.hypot(x, z) > 7), s = start(); let by = input(1);
    const depth = (x, z, radius) => poles.reduce((sum, [px, pz, pr]) => sum + Math.max(0, pr + radius - Math.hypot(x - px, z - pz)), 0) + Math.max(0, Math.abs(x) + radius - 45) + Math.max(0, Math.abs(z) + radius - 45);
    for (let i = 0; i < 2000; i++) { if (i % 40 === 0) by = input(r() < .7 ? 1 : -1, r() * 2 - 1, r() < .1); stepDrive(s, by, { ...Moto, feel: { ...Moto.feel, jolt: .12 } }, .004 + r() * .06, 1, depth); for (const k of ['x', 'z', 'heading', 'speed', 'slide', 'pitch', 'lean']) assert.ok(Number.isFinite(s[k]), k); assert.ok(Math.abs(s.lean) < 1.5 && Math.hypot(s.speed, s.slide) < 36, JSON.stringify(s)); }
  }
});

test('the wind trembles the picture only at speed', () => {
  const most = (speed, camera) => { const s = start(speed), c = createDriveCamera(s), spec = { ...Moto, camera }; let far = 0; for (let i = 0; i < 120; i++) { stepDriveCamera(c, s, spec, 1 / 60); far = Math.max(far, Math.abs(c.x), Math.abs(c.y)); } return far; };
  assert.ok(most(33, { rush: .01 }) > .005 && most(33, { rush: .01 }) <= .01); assert.ok(most(7, { rush: .01 }) < .001); assert.equal(most(33, {}), 0);
});
