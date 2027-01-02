import test from 'node:test'; import assert from 'node:assert/strict';
import { createDriveCamera, createDriveState, findVehicle, getDistanceToVehicle, getDriveInput, getExitSpot, stepDrive, stepDriveCamera, stepFallen } from '../src/drive.js';
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.005, `${a} is not ${b}`);

const Car = {
	length: 4.6, width: 1.8, maxSpeed: 16, reverseSpeed: 4, acceleration: 4, braking: 10, drag: 1.5, turnRadius: 5, grip: 6,
	lean: 0, eye: {left: 0.4, up: 1.2, forward: 0}, chase: {back: 8, up: 2}
};
const Free = () => 0;
const input = (throttle, steer = 0, handbrake = false) => ({throttle, steer, handbrake});

function run(state, by, seconds, depth = Free, spec = Car) {
	for (let i = 0; i < seconds * 60; i++) {
		stepDrive(state, by, spec, 1 / 60, 1, depth);
	}
}

test('speeds up to its top speed and straight ahead', () => {
	const state = createDriveState({x: 0, z: 0, heading: 0});
	run(state, input(1), 10);

	near(state.speed, 16);
	assert.ok(state.z > 100);
	near(state.x, 0);
	near(state.run, state.z);
});

test('turns right to -x when heading to +z', () => {
	const state = createDriveState({x: 0, z: 0, heading: 0});
	run(state, input(1, 1), 1);

	assert.ok(state.x < 0);
	assert.ok(state.heading < 0);
});

test('brakes, then backs up, and rolls to a stop', () => {
	const state = createDriveState({x: 0, z: 0, heading: 0});
	run(state, input(1), 2);
	run(state, input(-1), 3);
	near(state.speed, -4);

	run(state, input(0), 5);
	assert.equal(state.speed, 0);
});

test('stops at a wall without getting into it, and can back away', () => {
	const wall = (_, z, radius) => Math.max(0, z + radius - 20);
	const state = createDriveState({x: 0, z: 0, heading: 0});
	run(state, input(1), 8, wall);

	assert.equal(state.speed, 0);
	// the nose is at the wall, give or take one step
	assert.ok(state.z + Car.length / 2 <= 20.01);
	assert.ok(state.z + Car.length / 2 > 19.5);

	const before = state.z;
	run(state, input(-1), 2, wall);
	assert.ok(state.z < before - 2);
});

test('gets out of a wall it starts in', () => {
	const wall = (_, z, radius) => Math.max(0, z + radius - 2);
	const state = createDriveState({x: 0, z: 0, heading: 0});
	run(state, input(-1), 2, wall);

	assert.ok(state.z < -2);
});

test('counts in units of the world', () => {
	const a = createDriveState({x: 0, z: 0, heading: 0});
	const b = createDriveState({x: 0, z: 0, heading: 0});

	for (let i = 0; i < 120; i++) {
		stepDrive(a, input(1), Car, 1 / 60, 1, Free);
		stepDrive(b, input(1), Car, 1 / 60, 2, Free);
	}

	near(b.z, a.z * 2);
	near(b.run, a.run);
});

test('leans only on two wheels', () => {
	const bike = {...Car, lean: 0.4};
	const state = createDriveState({x: 0, z: 0, heading: 0});
	run(state, input(1, 1), 3, Free, bike);
	assert.ok(state.lean > 0.3);

	const car = createDriveState({x: 0, z: 0, heading: 0});
	run(car, input(1, 1), 3);
	assert.equal(car.lean, 0);
});

	const at = {pose: {x: 10, z: 0, heading: Math.PI / 2}, spec: Car};

test('measures to the side of the vehicle, turned as it stands', () => {
	// heading to +x: long along x
	near(getDistanceToVehicle(at.pose, Car, 13, 0, 1), 0.7);
	near(getDistanceToVehicle(at.pose, Car, 10, 2, 1), 1.1);
	assert.equal(getDistanceToVehicle(at.pose, Car, 11, 0.5, 1), 0);
});

test('finds the nearest within reach', () => {
	const other = {pose: {x: 20, z: 0, heading: 0}, spec: Car};

	assert.equal(findVehicle([at, other], 14, 0, 2, 1), at);
	assert.equal(findVehicle([at, other], 18, 0, 2, 1), other);
	assert.equal(findVehicle([at, other], 16, 5, 2, 1), null);
});

test('steps out on the left, or where there is room', () => {
	const pose = {x: 0, z: 0, heading: 0};

	// heading +z, the left is +x
	assert.ok(getExitSpot(pose, Car, 0.4, 1, () => true)[0] > Car.width / 2 + 0.4);
	assert.ok(getExitSpot(pose, Car, 0.4, 1, x => x < 0)[0] < 0);
	assert.equal(getExitSpot(pose, Car, 0.4, 1, () => false), null);
});

test('reads keys and the thumb the same way', () => {
	assert.deepEqual(getDriveInput(new Set(['KeyW', 'KeyA', 'Space'])), {throttle: 1, steer: -1, handbrake: true});
	assert.deepEqual(getDriveInput(new Set(), 0.5, -1), {throttle: -1, steer: 0.5, handbrake: false});
});

test('the driver looks into the bend and feels the engine, only when asked', () => {
    const spec = { maxSpeed: 20, camera: { look: 0.2, buzz: 0.01 } };
    const state = createDriveState({ x: 0, z: 0, heading: 0 });
    Object.assign(state, { speed: 10, steer: 1 });
    const camera = createDriveCamera(state), plain = createDriveCamera(state);
    for (let i = 0; i < 120; i++) {
        stepDriveCamera(camera, state, spec, 1 / 60);
        stepDriveCamera(plain, state, { maxSpeed: 20 }, 1 / 60);
    }
    assert.ok(Math.abs(camera.look + 0.2) < 0.001);
    assert.ok(Math.abs(camera.buzz) <= 0.01 && camera.buzz !== 0);
    assert.ok(plain.look === 0 && plain.buzz === 0);
    state.steer = 0;
    for (let i = 0; i < 120; i++) stepDriveCamera(camera, state, spec, 1 / 60);
    assert.ok(Math.abs(camera.look) < 0.001);
});

test('without its rider it falls over, slides and stops (tin-apocalypse#1401)', () => {
	const slide = (seconds, canLie, scale = 1) => {
		const state = createDriveState({x: 0, z: 0, heading: 0}), fallen = {share: 0, vx: 0, vz: 12};
		let time = 0;
		while (stepFallen(state, fallen, seconds, scale, canLie) && time < 10) time += seconds;
		return {state, fallen, time};
	};
	const free = slide(1 / 60);
	// 12 m/s less 6 m/s² : two seconds, twelve metres
	assert.ok(Math.abs(free.state.z - 12) < 0.2 && Math.abs(free.time - 2) < 0.1, JSON.stringify(free));
	assert.equal(free.fallen.share, 1);
	assert.equal(free.state.x, 0);
	near(slide(1 / 60, undefined, 3).state.z, free.state.z * 3);

	// a rail no thicker than a hand, asked with the breadth of the vehicle: not gone through, however long the frame
	for (const seconds of [1 / 60, 0.1, 0.5]) {
		const {state, fallen} = slide(seconds, (x, z) => z + .2 < 5 || z - .2 > 5.1);
		assert.ok(state.z < 4.8 && state.z > 4.5, `${seconds}: ${state.z}`);
		assert.deepEqual([fallen.vx, fallen.vz], [0, 0]);
	}

	// where it may not lie at all it does not move, and still goes down on its side
	const stuck = createDriveState({x: 1, z: 2, heading: 0}), fallen = {share: 0, vx: 5, vz: 0};
	for (let i = 0; i < 60; i++) stepFallen(stuck, fallen, 1 / 60, 1, () => false);
	assert.deepEqual([stuck.x, stuck.z, fallen.share], [1, 2, 1]);
});
