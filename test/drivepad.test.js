import test from 'node:test'; import assert from 'node:assert/strict';
import { sliderSteer, slidePedal, createPedals, createDrivePad } from '../src/control/drivepad.js';
import { createDriveState, stepDrive } from '../src/people/drive.js';

const Gas = { left: 700, right: 780 }, Brake = { left: 600, right: 680 };

test('slider: straight in the middle, full at the ends and no further; the dead zone is the game’s', () => {
  assert.equal(sliderSteer(200, 100, 200, 60), 0); assert.equal(sliderSteer(204, 100, 200, 60), 0);
  assert.equal(sliderSteer(270, 100, 200, 60), 1); assert.equal(sliderSteer(130, 100, 200, 60), -1); assert.equal(sliderSteer(900, 100, 200, 60), 1);
  assert.ok(Math.abs(sliderSteer(235, 100, 200, 60) - (0.5 - 0.08) / 0.92) < 1e-9);
  assert.equal(sliderSteer(235, 100, 200, 60, 0), 0.5); assert.equal(sliderSteer(235, 100, 200, 60, 0.6), 0); assert.equal(sliderSteer(270, 100, 200, 60, 5), 1);
  assert.equal(sliderSteer(50, 0, 0, 0), 0);
});
test('pedals: go while held; one tap stops; pressed again backwards', () => {
  const p = createPedals();
  assert.equal(p.step(0).throttle, 0); p.press('gas', 0); assert.equal(p.step(12).throttle, 1); p.lift('gas'); assert.equal(p.step(12).throttle, 0);
  p.press('brake', 12); p.lift('brake'); assert.equal(p.step(8).throttle, -1); assert.equal(p.step(0.1).throttle, 0); assert.equal(p.step(0).throttle, 0);
  p.press('brake', 0); assert.equal(p.step(-2).throttle, -1); p.lift('brake'); assert.equal(p.step(-2).throttle, 0);
});
test('pedals: a thumb slides to the other and back; the brake wins; let go means come down again', () => {
  const p = createPedals();
  p.press('gas', 0); p.slide('gas', 690, Gas, Brake, 12); assert.equal(p.step(12).throttle, 1);
  p.slide('gas', 670, Gas, Brake, 12); assert.deepEqual([p.isHeld('gas'), p.isHeld('brake')], [false, true]); assert.equal(p.step(12).throttle, -1);
  p.slide('gas', 710, Gas, Brake, 10); assert.equal(p.step(10).throttle, 1);
  p.press('brake', 12); p.turn(1); assert.deepEqual(p.step(12), { throttle: -1, steer: 1, handbrake: true }); p.turn(0.3); assert.equal(p.step(12).handbrake, false);
  p.lift('brake'); assert.equal(p.step(0).throttle, 1);
  p.release(); p.slide('gas', 710, Gas, Brake, 5); assert.deepEqual(p.step(5), { throttle: 0, steer: 0, handbrake: false });
});
test('pedals: the game’s numbers', () => {
  const p = createPedals({ standing: 3, slideSteer: 0.9 });
  p.press('brake', 2); assert.equal(p.step(-1).throttle, -1, 'slower than its standing: reverse at once');
  p.release(); p.turn(0.8); p.press('brake', 10); assert.equal(p.step(10).handbrake, false);
});
test('pedals: brake on the right, or one above the other', () => {
  const right = { left: 800, right: 880 };
  assert.equal(slidePedal('gas', 750, Gas, right), 'gas'); assert.equal(slidePedal('gas', 810, Gas, right), 'brake');
  assert.equal(slidePedal('brake', 790, Gas, right), 'brake'); assert.equal(slidePedal('brake', 760, Gas, right), 'gas');
  const under = { left: 700, right: 780 };
  assert.equal(slidePedal('gas', 740, Gas, under), 'gas'); assert.equal(slidePedal('brake', 900, Gas, under), 'brake');
});
test('drives `drive`’s car: goes, turns right, rolls to a stop, brakes and backs up', () => {
  const spec = { length: 4.6, width: 1.8, maxSpeed: 16, reverseSpeed: 4, acceleration: 4, braking: 10, drag: 1.5, turnRadius: 5, grip: 6, lean: 0 };
  const p = createPedals(), s = createDriveState({ x: 0, z: 0, heading: 0 }), run = t => { for (let i = 0; i < t * 60; i++) stepDrive(s, p.step(s.speed), spec, 1 / 60, 1, () => 0); };
  run(2); assert.equal(s.speed, 0);
  p.press('gas', 0); run(3); assert.ok(s.speed > 8); p.turn(1); run(0.3); assert.ok(s.x < 0, 'right of a car heading +z is -x'); p.turn(0); p.lift('gas');
  const before = s.speed; run(1); assert.ok(s.speed > 0 && s.speed < before);
  p.press('brake', s.speed); p.lift('brake'); run(3); assert.equal(s.speed, 0);
  p.press('brake', s.speed); run(2); assert.ok(s.speed < -1);
});
test('the pad asks for press', () => assert.throws(() => createDrivePad({}), /press/));
