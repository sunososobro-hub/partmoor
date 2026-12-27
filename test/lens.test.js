// Shake and exposure of lens: with nothing set the same numbers as tiecuo's bodycamMotion.ts before it moved here (WAS, only the types taken out).
import test from 'node:test'; import assert from 'node:assert/strict'; import { EXPOSURE, SHAKE, createShake, stepExposure } from '../src/lens.js';
const WAS = (() => {
/** A longer move in one frame is a jump to another place, in meters */
const MaxStep = 5;
const Stride = 1.5;
const Stiffness = 220;
const Damping = 16;
/** Exposure: seconds to get most of the way there (about 0.8 s to look right again) */
const Adapt = 0.3;
/** Motion blur: seconds the shutter stays open, and radians a frame may smear at most */
const Shutter = 0.014;
const MostSmear = 0.06;
const clamp = (value, most) => Math.max(-most, Math.min(most, value));
class BodycamMotion {
	x = 0;
	y = 0;
	roll = 0;
	/** Radians the view turns while the shutter is open: to the right, and up */
	smear = 0;
	smearUp = 0;
	last = null;
	phase = 0;
	speed = 0;
	lean = 0;
	spring = 0;
	velocity = 0;
	wasShot = false;
	reset() {
		this.x = this.y = this.roll = this.smear = this.smearUp = 0;
		this.phase = this.speed = this.lean = this.spring = this.velocity = 0;
		this.last = null;
		this.wasShot = false;
	}
	update(deltaTime, x, z, yaw, isShot, pitch = 0) {
		const last = this.last;
		this.last = {x, z, yaw, pitch};
		const dt = Math.min(deltaTime, 0.05);
		if (!last || dt <= 0) {
			this.wasShot = isShot;
			return;
		}
		const step = Math.hypot(x - last.x, z - last.z);
		const moved = step < MaxStep ? step : 0;
		const turned = Math.atan2(Math.sin(yaw - last.yaw), Math.cos(yaw - last.yaw));
		const ease = 1 - Math.exp(-10 * dt);
		const speed = this.speed + (moved / deltaTime - this.speed) * ease;
		// losing speed fast throws the camera forward
		this.velocity += Math.max(0, this.speed - speed) * 0.05;
		this.speed = speed;
		if (isShot && !this.wasShot) {
			this.velocity -= 0.35;
		}
		this.wasShot = isShot;
		this.velocity += (-Stiffness * this.spring - Damping * this.velocity) * dt;
		this.spring += this.velocity * dt;
		this.phase = (this.phase + moved / Stride * Math.PI) % (Math.PI * 2);
		this.lean += (clamp(turned / dt * 0.008, 0.03) - this.lean) * ease;
		const amount = Math.min(this.speed / 2.5, 1.5);
		this.x = Math.sin(this.phase) * 0.006 * amount;
		this.y = Math.sin(this.phase * 2) * 0.004 * amount + clamp(this.spring, 0.03);
		this.roll = Math.sin(this.phase) * 0.009 * amount + this.lean;
		// the mouse comes in jumps: a little of the last frame evens them out
		const open = Math.min(Shutter, deltaTime) / deltaTime;
		const even = 1 - Math.exp(-40 * dt);
		this.smear += (clamp(turned * open, MostSmear) - this.smear) * even;
		this.smearUp += (clamp((pitch - last.pitch) * open, MostSmear) - this.smearUp) * even;
	}
}
/**
 * How bright the camera takes the picture. Coming out of a house it is too bright for a moment, going in too dark.
 * `daylight` is the height of the sun: below 0 there is little difference.
 */
function stepExposure(gain, wasIndoors, isIndoors, daylight, deltaTime) {
	if (wasIndoors !== null && wasIndoors !== isIndoors) {
		const much = 0.25 + 0.75 * Math.max(0, Math.min(1, daylight * 3));
		return isIndoors ? 1 - 0.55 * much : 1 + 1.3 * much;
	}
	return 1 + (gain - 1) * Math.exp(-deltaTime / Adapt);
}
return { BodycamMotion, stepExposure };
})();
let seed = 1; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, KEYS = ['x', 'y', 'roll', 'smear', 'smearUp'], pick = o => KEYS.map(k => o[k]);
test('nothing set: a long walk with turns, shots, jumps and pauses is the same to the last digit', () => {
  const a = new WAS.BodycamMotion(), b = createShake(); let x = 0, z = 0, yaw = 0, pitch = 0, most = 0;
  for (let i = 0; i < 20000; i++) {
    const dt = i % 97 ? .004 + rnd() * .06 : 0, fast = Math.sin(i / 200) > 0 ? 6 : 0, shot = i % 50 < 4; yaw += (rnd() - .45) * .2; pitch = Math.sin(i / 30); x += Math.cos(yaw) * fast * dt; z += Math.sin(yaw) * fast * dt; if (i % 1500 === 0) x += 400;
    if (i % 4000 === 3999) { a.reset(); b.reset(); }
    a.update(dt, x, z, yaw, shot, pitch); b.update(dt, { x, z, yaw, pitch, shot }); assert.deepEqual(pick(b), pick(a), 'frame ' + i); most = Math.max(most, Math.abs(b.y));
  }
  assert.ok(most > .01, 'something moved');
});
test('nothing set: exposure as before', () => { let a = 1, b = 1, was = null, seen = 0; for (let i = 0; i < 3000; i++) { const is = Math.sin(i / 40) > 0, sun = Math.sin(i / 500), dt = rnd() * .05; a = WAS.stepExposure(a, was, is, sun, dt); b = stepExposure(b, was, is, sun, dt); assert.equal(b, a); seen = Math.max(seen, b); was = is; } assert.ok(seen > 2); assert.equal(stepExposure(1, undefined, true, 1, .016), 1); });
test('every number of the shake does something, and set() works later', () => {
  const run = (numbers, later) => { const s = createShake(numbers), out = []; if (later) s.set(later); let x = 0, yaw = 0; for (let i = 0; i < 200; i++) { x += i < 120 ? .1 : 0; if (i === 60) x += 4; yaw += i > 90 && i < 150 ? .08 : 0; s.update(1 / 60, { x, z: 0, yaw, pitch: yaw / 2, shot: i > 20 && i < 24 }); out.push(...pick(s)); } return out; }, plain = run();
  for (const k in SHAKE) { const more = { [k]: k === 'maxStep' ? 1 : SHAKE[k] / 2 }, changed = run(more); assert.ok(changed.every(Number.isFinite)); assert.notDeepEqual(changed, plain, k); assert.deepEqual(run({}, more), changed, 'set ' + k); }
  assert.ok(run({ swayX: 0, swayY: 0, swayRoll: 0, lean: 0, stop: 0, kick: 0, shutter: 0 }).every(v => v === 0), 'all off is still');
});
test('every number of the exposure does something', () => { assert.ok(stepExposure(1, true, false, 1, .016, { out: .5 }) === 1.5); assert.ok(stepExposure(1, false, true, 1, .016, { in: .2 }) === .8); assert.equal(stepExposure(1, true, false, -1, .016, { night: 0 }), 1); assert.ok(stepExposure(2, true, true, 1, .1, { adapt: 1 }) > stepExposure(2, true, true, 1, .1)); assert.deepEqual(EXPOSURE, { adapt: .3, out: 1.3, in: .55, night: .25 }); });
