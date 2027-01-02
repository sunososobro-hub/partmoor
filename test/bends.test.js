// The road ahead and the helping hand with it: `bends`. Roads here are made of straights and arcs, cut up as map tiles cut them
import test from 'node:test'; import assert from 'node:assert/strict';
import { createDriveState, stepDrive } from '../src/people/drive.js';
import { traceRoad, findOnRoad, getRoadSpeed, getNextBend, getSteer, createRideHelp, helpRide } from '../src/people/ride/bends.js';

/** [meters, radius (to the right positive, 0 straight)] one after the other, a point every `step` meters */
function draw(pieces, step = 6, scale = 1) { let x = 0, z = 0, h = 0; const out = [[0, 0]]; for (const [long, radius] of pieces) for (let s = 0; s < long; s += .5) { h -= radius ? .5 / radius : 0; x += Math.sin(h) * .5; z += Math.cos(h) * .5; out.push([x, z]); } return out.filter((_, i) => i % (step * 2) === 0 || i === out.length - 1).map(([a, b]) => [a * scale, b * scale]); }
const near = (a, b, by, what = '') => assert.ok(Math.abs(a - b) <= by, `${what} ${a} is not ${b}`);
const Moto = { length: 2.1, width: .7, maxSpeed: 33, reverseSpeed: 1.5, acceleration: 6.5, braking: 11, drag: 1.4, turnRadius: 3.4, grip: 9.5, lean: .785, steerRate: 5, feel: { response: 45, slip: .06, handbrakeGrip: .5, align: 3, bounce: .3, tilt: .785, tiltRate: 5.5, tiltHeavy: 60, rise: .2, circle: .5, steerBack: 9 } };
const Winding = [[120, 0], [60, 24], [20, 0], [70, -20], [60, 0], [40, 14], [12, 0], [44, -11], [150, 0]];

test('a bend is told with its way, its distance and the speed it can be taken at', () => {
  const road = traceRoad([{ points: draw([[100, 0], [50, 30], [100, 0]]), half: 3 }], 0, 20, 0), place = findOnRoad(road, 0, 20, 0), bend = getNextBend(road, place, { hold: 5, below: 20 });
  assert.equal(bend.way, 1); near(bend.distance, 80, 8); near(bend.radius, 30, 3); near(bend.speed, Math.sqrt(150), 1); near(bend.turn, 50 / 30, .25);
  const back = traceRoad([{ points: draw([[100, 0], [50, 30], [100, 0]]), half: 3 }], ...draw([[100, 0], [50, 30], [100, 0]]).at(-4), Math.PI - 50 / 30); assert.equal(getNextBend(back, findOnRoad(back, back.x, back.z, Math.PI - 50 / 30), { hold: 5, below: 20 }).way, -1, 'the other way round it goes left');
  assert.equal(getNextBend(traceRoad([{ points: [[0, 0], [0, 300]], half: 3 }], 0, 20, 0), { at: 14, aside: 0 }, { hold: 5, below: 20 }), null);
});

test('one bend that eases for a moment is one bend', () => {
  const points = draw([[40, 0], [30, 30], [8, 60], [30, 28], [60, 0]], 2), road = traceRoad([{ points, half: 3 }], 0, 5, 0);
  near(getNextBend(road, findOnRoad(road, 0, 5, 0), { hold: 5, below: 20 }).length, 68, 14);
});

test('right of the middle is positive, and so is a nose that points to the right', () => {
  const road = traceRoad([{ points: [[0, 0], [0, 200]], half: 3 }], -1, 50, -.1), place = findOnRoad(road, -1, 50, -.1);
  near(place.aside, 1, 1e-6); near(place.askew, .1, 1e-6); assert.equal(place.half, 3);
  assert.equal(traceRoad([{ points: [[0, 0], [0, 200]], half: 3 }], 20, 50, 0), null, 'too far off'); assert.equal(traceRoad([{ points: [[-50, 50], [50, 50]], half: 3 }], 0, 50, 0)?.ways.length > 0, true);
});

test('cut up at the edges of tiles, drawn either way round, it is the same road; at a crossing it goes straight on', () => {
  const points = draw(Winding, 5), whole = traceRoad([{ points, half: 3 }], 0, 90, 0, { reach: 250 });
  const cut = [points.slice(0, 20), points.slice(18, 41).reverse(), points.slice(40).map(([x, z], i) => i ? [x, z] : [x + .8, z])];
  const cross = [[...points[30].map(v => v - 60)], points[30], points[30].map(v => v + 60)];
  const pieces = traceRoad([{ points: cross, half: 3 }, ...cut.map(points => ({ points, half: 3 }))], 0, 90, 0, { reach: 250 });
  near(pieces.points.length, whole.points.length, 2);
  for (let i = 0; i < 120; i++) near(Math.hypot(pieces.points[i][0] - whole.points[i][0], pieces.points[i][1] - whole.points[i][1]), 0, 1, `point ${i}`);
});

test('in a world of other units it is the same in meters', () => {
  const one = traceRoad([{ points: draw(Winding), half: 3 }], 0, 50, 0), big = traceRoad([{ points: draw(Winding, 6, 1.1).map(([x, z]) => [x + 2.8e6, z + 1.35e7]), half: 3.3 }], 2.8e6, 1.35e7 + 55, 0, { scale: 1.1 });
  one.curves.forEach((curve, i) => near(big.curves[i], curve, 1e-3, `curve ${i}`)); near(big.halves[0], 3, 1e-6);
});

test('a road goes against its one way only backwards in the trace, never on', () => {
  const road = traceRoad([{ points: [[0, 0], [0, 60]], half: 3, oneway: true }, { points: [[0, 160], [0, 60]], half: 3, oneway: true }], 0, 10, 0);
  assert.ok(road.points.at(-1)[1] < 51, `${road.points.at(-1)[1]}`);
});

/** Rides a whole road. @returns how far beside the middle at most, seconds, most speed */
function ride(pieces, input, how, { spec = Moto, seconds = 120 } = {}) {
  const roads = [{ points: draw(pieces), half: 3.2 }], state = createDriveState({ x: -1.1, z: 2, heading: 0 }), help = createRideHelp(), end = roads[0].points.at(-1); let t = 0, aside = 0, top = 0, slowed = 0;
  for (; t < seconds && Math.hypot(state.x - end[0], state.z - end[1]) > 12; t += 1 / 60) {
    const road = traceRoad(roads, state.x, state.z, state.heading), place = road && findOnRoad(road, state.x, state.z, state.heading);
    if (!place) { aside = Infinity; break; }
    stepDrive(state, helpRide(help, input, state, spec, road, place, how, 1 / 60), spec, 1 / 60, 1, () => 0); aside = Math.max(aside, Math.abs(place.aside)); top = Math.max(top, state.speed); slowed = Math.max(slowed, help.slowing);
  }
  return { aside, t, top, slowed };
}
const Full = { throttle: 1, steer: 0, handbrake: false }, Slow = { hold: 5, brake: 4 };

test('on full throttle and hands off it gets through bends of 11 to 24 m, on its own side', () => {
  const { aside, t, top, slowed } = ride(Winding, Full, { slow: Slow, follow: 1 }); assert.ok(aside < 3.2, `${aside} m beside the middle`); assert.ok(t < 119); assert.ok(top > 22, `${top} m/s on the straight`); assert.ok(slowed > .1, `${slowed}`);
  const car = { ...Moto, length: 4.4, width: 1.8, lean: 0, turnRadius: 5, grip: 6.5, maxSpeed: 17, feel: undefined }; assert.ok(ride(Winding, Full, { slow: { hold: 3.5, brake: 4 }, follow: 1 }, { spec: car }).aside < 3.2, 'a car too');
  assert.ok(ride(Winding, Full, {}).aside > 6, 'without help it runs out of the road');
});

test('a straight road is left alone', () => {
  const road = traceRoad([{ points: [[0, 0], [0, 400]], half: 3 }], 0, 20, 0), state = Object.assign(createDriveState({ x: 0, z: 20, heading: 0 }), { speed: 30 }), help = createRideHelp();
  assert.deepEqual(helpRide(help, Full, state, Moto, road, findOnRoad(road, 0, 20, 0), { slow: Slow }, 1 / 60), Full); assert.equal(help.slowing, 0);
});

test('whoever steers is obeyed, and brakes as hard as they like', () => {
  const points = draw(Winding), road = traceRoad([{ points, half: 3 }], 0, 100, 0), place = findOnRoad(road, 0, 100, 0), state = Object.assign(createDriveState({ x: 0, z: 100, heading: 0 }), { speed: 30 }), help = createRideHelp(), how = { slow: Slow, follow: 1 };
  for (const steer of [1, -1, .3]) assert.equal(helpRide(help, { throttle: 1, steer, handbrake: false }, state, Moto, road, place, how, .5).steer, steer);
  assert.equal(helpRide(help, { throttle: -1, steer: 1, handbrake: false }, state, Moto, road, place, how, .5).throttle, -1);
  const own = { throttle: 1, steer: 0, handbrake: true }; assert.equal(helpRide(help, own, state, Moto, road, place, how, .5), own, 'the handbrake is the rider\'s own');
  for (const off of [{ ...place, aside: 9 }, { ...place, askew: 2 }, null]) assert.equal(helpRide(help, Full, state, Moto, road, off, how, .5), Full);
  assert.equal(helpRide(help, Full, { ...state, speed: 1 }, Moto, road, place, how, .5), Full);
});

test('the less is held, the slower; what one rides on the inside is tighter', () => {
  const road = traceRoad([{ points: draw([[100, 0], [60, 20], [60, 0]], 3), half: 3 }], 0, 40, 0), place = { at: 84, aside: 0, askew: 0, half: 3 };
  assert.ok(getRoadSpeed(road, place, { hold: 4, brake: 4 }) < getRoadSpeed(road, place, { hold: 7, brake: 4 })); assert.ok(getRoadSpeed(road, { ...place, aside: 2 }, Slow) < getRoadSpeed(road, { ...place, aside: -2 }, Slow)); assert.equal(getRoadSpeed(road, { ...place, at: 160 }, { ...Slow, most: 33 }), 33);
});

test('the steering for a curve is the one that gives it', () => {
  const state = Object.assign(createDriveState({ x: 0, z: 0, heading: 0 }), { speed: 12 }), still = { ...Moto, drag: 0 }, steer = getSteer(still, 12, 1 / 30); let before = 0;
  for (let i = 0; i < 180; i++) { before = state.heading; stepDrive(state, { throttle: 0, steer, handbrake: false }, still, 1 / 60, 1, () => 0); } near(-(state.heading - before) * 60 / state.speed, 1 / 30, .003);
  assert.equal(getSteer(still, 30, 1), 1); assert.equal(getSteer(still, 30, -1), -1);
});
