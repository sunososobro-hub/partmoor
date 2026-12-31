// `rail` and the train half of `engine` against the sums of the project they were ported from. The functions marked REFERENCE are that
// project's own, cut down to the arithmetic: web/viewer.js (drive, createRoute, createCar, motorNote, updateVehicle, playJoints) and
// sound_system.py (vehicle_axles) of https://github.com/pondahai/train_sim at 4be6a36a4fbad5b95e253a68522c0f03d9e6e4cd,
// MIT License, Copyright (c) 2025-2026 彭大海 (pondahai); the whole text is in NOTICE.
import test from 'node:test'; import assert from 'node:assert/strict';
import { RAIL_DEFAULTS, createRailPath, createRailState, stepRail, fitRail, placeRail } from '../src/people/ride/rail.js';
import { TRAIN_SOUND_DEFAULTS, trainMotorNote, stepTrainSound, trainAxles, trainJoints } from '../src/engine.js';

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const close = (got, want, what, by = 1e-9) => assert.ok(Math.abs(got - want) <= by, `${what}: ${got} is not ${want}`);

// ---- REFERENCE: driving
const TRAM = { max: 60, accelerate: 2, brake: 3, friction: 0.2 }, REVERSE_SPEED = 25 / 3.6, CAR = { gap: 0.3, front: 0.95 };
function drive(tram, input, length, dt, car) {
  if (tram.held) { if (input.go || input.reverse) { tram.speed = 0; return; } tram.held = false; }
  const from = tram.distance, reversing = input.reverse && !input.go && !input.brake;
  if (input.go) tram.speed += TRAM.accelerate * dt;
  else if (reversing && tram.speed <= 0 && tram.speed >= -REVERSE_SPEED) tram.speed = Math.max(-REVERSE_SPEED, tram.speed - TRAM.accelerate / 2 * dt);
  else { const slowdown = (input.brake || reversing && tram.speed > 0 ? TRAM.brake : TRAM.friction) * dt; tram.speed = Math.sign(tram.speed) * Math.max(0, Math.abs(tram.speed) - slowdown); }
  tram.speed = clamp(tram.speed, -TRAM.max, TRAM.max);
  tram.distance += tram.speed * dt;
  car(tram, from);
}
const carDrive = (length, breaks, total) => {
  const limits = [0, ...breaks, total];
  const routeAt = distance => { const found = limits.findIndex((end, i) => i > 0 && end > distance); return found < 0 ? limits.length - 1 : found; };
  const span = i => { const low = limits[i - 1] + length - CAR.front + CAR.gap, high = limits[i] - CAR.front - CAR.gap; return low < high ? [low, high] : [limits[i - 1] + 0.01, limits[i] - 0.01]; };
  return (tram, from) => {
    const i = routeAt(from), [low, high] = span(i), way = Math.sign(tram.speed);
    if (!way || (way > 0 ? tram.distance < high : tram.distance > low)) { if (way) tram.leaving = 0; return; }
    const next = i + way, exists = next > 0 && next < limits.length;
    if (way > 0 && !exists && tram.looping) tram.distance = span(1)[0];
    else if (exists && tram.leaving === way) { tram.distance = span(next)[way > 0 ? 0 : 1]; tram.leaving = 0; }
    else { tram.distance = way > 0 ? high : low; tram.speed = 0; tram.held = exists; tram.leaving = way; }
  };
};
// ---- REFERENCE: distance -> place; samples are [distance, x, y, z, forward x, forward z]
function routeAt(samples, distance) {
  let low = 0, high = samples.length - 1; const out = [];
  while (high - low > 1) { const middle = (low + high) >> 1; if (samples[middle][0] <= distance) low = middle; else high = middle; }
  const a = samples[low], b = samples[high], span = b[0] - a[0], t = span > 0 ? clamp((distance - a[0]) / span, 0, 1) : 0;
  for (let i = 0; i < 5; i++) out[i] = a[1 + i] + t * (b[1 + i] - a[1 + i]);
  const norm = Math.hypot(out[3], out[4]) || 1; out[3] /= norm; out[4] /= norm;
  return out;
}
// ---- REFERENCE: sound
function motorNote(speed, vvvf) {
  const mode = vvvf.modes.find(([start]) => speed >= start);
  if (mode) return mode[2] + (mode[3] - mode[2]) * Math.min(1, (speed - mode[0]) / (mode[1] - mode[0]));
  return vvvf.notes[Math.min(Math.floor(speed / vvvf.step), vvvf.notes.length - 1)];
}
const VVVF = { notes: [0, 2, 3, 5, 7, 8, 10, 12], step: 0.7, modes: [[21, 60, 7, 19], [14, 21, 8, 15], [9, 14, 10, 17]] };   // sorted high to low, as exported
function vehicleLevels() {
  let lastSpeed = 0, acceleration = 0;
  return (speed, dt) => {
    if (dt > 0) acceleration += (clamp((speed - lastSpeed) / dt, -4, 4) - acceleration) * Math.min(1, dt * 6);
    lastSpeed = speed;
    const effort = Math.min(1, Math.abs(acceleration) / 2);
    return {
      roll: 0.75 * Math.min(1, speed / 25) ** 0.8,
      motor: Math.min(1, speed / 0.15) * (0.03 + 0.4 * effort) * Math.max(0.3, 1 - speed / 40),
      brake: 0.22 * clamp(-acceleration - 1.5, 0, 1) * Math.min(1, speed) * Math.max(0, 1 - speed / 14),
    };
  };
}
function playJoints(before, after, speed, axles, joints) {
  const out = [];
  if (before === null || before === after || Math.abs(after - before) > 20) return out;
  const low = Math.min(before, after), high = Math.max(before, after), strength = 0.55 + 0.45 * Math.min(1, speed / 20);
  for (const [offset, axleLevel] of axles) for (const [station, level] of joints) { if (station + offset <= low || station + offset > high) continue; out.push(level * axleLevel * strength); }
  return out;
}
function vehicleAxles({ length, spacing, wheelbase }) {
  const middle = length / 2, half = spacing / 2, wheel = wheelbase / 2, set = new Set();
  for (const bogie of [middle - half, middle + half]) for (const axle of [-wheel, wheel]) set.add(bogie + axle - 0.95);
  return [...set].sort((a, b) => a - b).map(offset => [offset, Math.min(1, Math.max(0.2, 1 - 0.0275 * (offset - 2)))]);
}

// ---- a made-up line: a bend and a hill
const POINTS = Array.from({ length: 121 }, (_, i) => { const a = i / 120 * Math.PI; return { x: 100 * Math.cos(a), y: 6 * Math.sin(a * 2), z: 100 * Math.sin(a) }; });
const PATH = createRailPath(POINTS), SAMPLES = (() => { const out = {}; let d = 0; return POINTS.map((p, i) => { if (i) d += Math.hypot(p.x - POINTS[i - 1].x, p.y - POINTS[i - 1].y, p.z - POINTS[i - 1].z); const { heading } = PATH.at(d, out); return [d, p.x, p.y, p.z, Math.sin(heading), Math.cos(heading)]; }); })();
const INPUTS = [{ go: true }, {}, { brake: true }, { reverse: true }, { go: true, brake: true }, { reverse: true, brake: true }, { go: true, reverse: true }];
let seed = 7; const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;

test('distance -> place: the same as the reference', () => {
  assert.equal(PATH.length, SAMPLES.at(-1)[0]);
  for (let d = -5; d < PATH.length + 5; d += 1.37) {
    const want = routeAt(SAMPLES, d), got = PATH.at(d);
    close(got.x, want[0], 'x'); close(got.y, want[1], 'y'); close(got.z, want[2], 'z'); close(got.heading, Math.atan2(want[3], want[4]), 'heading');
  }
});
test('headings worked out from the points follow the bend; given ones are used as they are', () => {
  for (let i = 1; i < 120; i += 7) { const d = SAMPLES[i][0], tangent = Math.atan2(-Math.sin(i / 120 * Math.PI), Math.cos(i / 120 * Math.PI)); close(PATH.at(d).heading, tangent, 'heading', 2e-3); }
  const given = createRailPath([{ x: 0, z: 0, heading: 1 }, { x: 0, z: 10, heading: 2 }]);
  close(given.at(0).heading, 1, 'first'); close(given.at(10).heading, 2, 'last'); close(given.at(5).heading, 1.5, 'between');
});
test('speed up, brake, coast, back up, stop at the end and go on: frame by frame the same as the reference', () => {
  // two lines that are not joined, so both ways of passing an end happen
  const points = [{ x: 0, z: 0 }, { x: 0, z: 150 }, { x: 40, z: 150, start: true }, { x: 40, z: 320 }], path = createRailPath(points);
  assert.deepEqual(path.breaks, [150]); assert.equal(path.length, 320);
  for (const loop of [true, false]) {
    const spec = { length: 20, loop }, car = carDrive(20, [150], 320), mine = createRailState({ distance: 30 }), theirs = { distance: 30, speed: 0, held: false, leaving: 0, looping: loop };
    let input = {}, jumps = 0, holds = 0;
    for (let frame = 0; frame < 40000; frame++) {
      // spells of driving one way, then the other, with anything in between
      if (random() < .006) input = random() < .5 ? (frame % 8000 < 4000 ? { go: true } : { reverse: true }) : INPUTS[Math.floor(random() * INPUTS.length)];
      const dt = 1 / 60, was = mine.distance; drive(theirs, input, 320, dt, car); stepRail(mine, input, path, spec, dt);
      close(mine.distance, theirs.distance, `distance, frame ${frame}`); close(mine.speed, theirs.speed, `speed, frame ${frame}`); assert.equal(mine.held, !!theirs.held, `held, frame ${frame}`);
      if (Math.abs(mine.distance - was) > 5) jumps++; if (mine.held) holds++;
    }
    assert.ok(jumps >= 3 && holds > 3, `the run passed ends and was held: ${jumps} jumps, ${holds} frames held (loop ${loop})`);
  }
});
test('held at the end of a line: nothing until the pedal is let go and pressed again', () => {
  const path = createRailPath([{ x: 0, z: 0 }, { x: 0, z: 100 }, { x: 9, z: 100, start: true }, { x: 9, z: 200 }]), s = createRailState({ distance: 60, speed: 10 }), spec = { length: 20 };
  for (let i = 0; i < 600; i++) stepRail(s, { go: true }, path, spec, 1 / 60);
  assert.ok(s.held); close(s.distance, 100 - .95 - .3, 'stops short of the end'); assert.equal(s.speed, 0);
  stepRail(s, {}, path, spec, 1 / 60); assert.ok(!s.held);
  stepRail(s, { go: true }, path, spec, 1 / 60); close(s.distance, 100 + 20 - .95 + .3, 'on the next line, at its start');
});
test('own distances with room between two lines: the train still stops at each line\'s own end', () => {
  const path = createRailPath([{ x: 0, z: 0, distance: 1000 }, { x: 0, z: 100, distance: 1100 }, { x: 9, z: 0, distance: 5000, start: true }, { x: 9, z: 100, distance: 5100 }]), s = createRailState({ distance: 1060, speed: 10 }), spec = { length: 20 };
  assert.deepEqual([path.start, path.lines, path.breaks], [1000, [[1000, 1100], [5000, 5100]], [5000]]);
  for (let i = 0; i < 600; i++) stepRail(s, { go: true }, path, spec, 1 / 60);
  assert.ok(s.held); close(s.distance, 1100 - .95 - .3, 'the first end');
  for (const input of [{}, { go: true }]) stepRail(s, input, path, spec, 1 / 60); close(s.distance, 5000 + 20 - .95 + .3, 'the next line');
  close(fitRail(path, 3000, spec), 1100 - .95 - .3, 'a distance between the lines'); close(path.at(5050).x, 9, 'on the second');
});
test('a car on two bogies cuts the chord and pitches, one bogie follows the track', () => {
  const spec = { length: 20, spacing: 14 };
  for (const d of [30, 71.3, 150, 260]) {
    const middle = d + .95 - 10, limit = 0, ref = k => { const inside = clamp(middle + k, limit, PATH.length), o = routeAt(SAMPLES, inside); o[0] += o[3] * (middle + k - inside); o[2] += o[4] * (middle + k - inside); return o; };
    const a = ref(7), b = ref(-7), got = placeRail(PATH, d, spec);
    close(got.x, (a[0] + b[0]) / 2, 'x'); close(got.y, (a[1] + b[1]) / 2, 'y'); close(got.z, (a[2] + b[2]) / 2, 'z');
    close(got.heading, Math.atan2(a[0] - b[0], a[2] - b[2]), 'heading');
    close(got.pitch, -Math.atan2(a[1] - b[1], Math.hypot(a[0] - b[0], a[2] - b[2])), 'pitch: nose down is positive here, the reference counts nose up');
    const one = placeRail(PATH, d, { length: 20, spacing: 0 }), on = ref(0);
    close(one.x, on[0], 'one bogie x'); close(one.z, on[2], 'one bogie z'); close(one.heading, Math.atan2(on[3], on[4]), 'one bogie heading');
    const p = ref(3), q = ref(-3); close(one.pitch, -Math.atan2(p[1] - q[1], Math.hypot(p[0] - q[0], p[2] - q[2])), 'one bogie pitch');
  }
  const mid = placeRail(PATH, 150, { length: 20, spacing: 14 }), rail = PATH.at(150 + .95 - 10);
  assert.ok(Math.hypot(mid.x, mid.z) < Math.hypot(rail.x, rail.z) - .1, 'the middle of the car is inside the bend');
  assert.ok(placeRail(PATH, 40, { length: 20 }).pitch < 0 && placeRail(PATH, 130, { length: 20 }).pitch > 0, 'nose up climbing, down going down');
});
test('more cars stand further back on the same line', () => {
  const spec = { length: 12, spacing: 8, coupling: 1.5, cars: 3 };
  for (let car = 1; car < 3; car++) assert.deepEqual(placeRail(PATH, 200, spec, car), placeRail(PATH, 200 - car * 13.5, spec, 0));
});
test('a ring goes round: the train straddles the seam and the distance starts over', () => {
  const ring = createRailPath(Array.from({ length: 90 }, (_, i) => ({ x: 50 * Math.sin(i / 90 * Math.PI * 2), z: 50 * Math.cos(i / 90 * Math.PI * 2) })), { closed: true });
  assert.ok(ring.closed); close(ring.length, 90 * 100 * Math.sin(Math.PI / 90), 'round');
  close(ring.at(ring.length + 3).x, ring.at(3).x, 'wraps'); close(ring.at(-3).z, ring.at(ring.length - 3).z, 'both ways');
  close(ring.at(0).heading, Math.PI / 2, 'heading across the seam', 1e-9);
  const s = createRailState({ distance: ring.length - 1, speed: 20 }); stepRail(s, {}, ring, {}, .1); close(s.distance, -1 + 19.98 * .1, 'past the seam'); assert.ok(!s.held);
  s.distance = 1; s.speed = -20; stepRail(s, {}, ring, {}, .1); close(s.distance, 1 - 19.98 * .1 + ring.length, 'backwards past the seam');
  const before = placeRail(ring, -.001, {}, 0), after = placeRail(ring, .001, {}, 0); assert.ok(Math.hypot(before.x - after.x, before.z - after.z) < .01, 'no jump of the body');
});
test('backing up: no faster than reverseSpeed, stops at the near end without going round', () => {
  const path = createRailPath([{ x: 0, z: 0 }, { x: 0, z: 500 }]), s = createRailState({ distance: 100 });
  let fastest = 0; for (let i = 0; i < 3000; i++) { stepRail(s, { reverse: true }, path, { length: 10 }, 1 / 60); fastest = Math.min(fastest, s.speed); }
  close(fastest, -25 / 3.6, 'reverse speed'); close(s.distance, 10 - .95 + .3, 'the near end'); assert.equal(s.speed, 0); assert.ok(!s.held);
});
test('empty path, one point, a train longer than the line, a long gap between frames', () => {
  for (const empty of [createRailPath([]), createRailPath(), createRailPath([{ x: NaN, z: 1 }])]) {
    assert.equal(empty.length, 0); assert.deepEqual(empty.at(5), { x: 0, y: 0, z: 0, heading: 0 });
    const s = createRailState({ distance: 9, speed: 5 }); stepRail(s, { go: true }, empty, {}, .1); assert.deepEqual([s.distance, s.speed, s.held], [0, 0, false]);
    const p = placeRail(empty, 0); assert.ok([p.x, p.y, p.z, p.heading, p.pitch].every(Number.isFinite)); assert.equal(fitRail(empty, 4), 0);
  }
  const one = createRailPath([{ x: 3, y: 1, z: 4, heading: Math.PI / 2 }]);
  assert.equal(one.length, 0); assert.equal(one.at(100).x, 3); const p = placeRail(one, 0, { length: 10, spacing: 6 }); close(p.heading, Math.PI / 2, 'it stands along the heading'); close(p.x, 3 + .95 - 5, 'its middle');
  assert.equal(createRailPath([{ x: 0, z: 0 }], { closed: true }).closed, false);
  const short = createRailPath([{ x: 0, z: 0 }, { x: 0, z: 8 }]), s = createRailState({ distance: 4 });
  for (let i = 0; i < 300; i++) stepRail(s, { go: true }, short, { length: 30, loop: false }, 1 / 60);
  close(s.distance, 7.99, 'as the reference: no room rule, only the ends'); const car = placeRail(short, s.distance, { length: 30, spacing: 20 }); close(car.heading, 0, 'straight on past both ends'); close(car.pitch, 0, 'level');
  for (const seconds of [600, Infinity]) { const t = createRailState({ speed: 10 }), long = createRailPath([{ x: 0, z: 0 }, { x: 0, z: 999 }]); t.distance = 100; stepRail(t, { go: true }, long, {}, seconds); close(t.speed, 10.2, 'counts as 0.1 s'); close(t.distance, 101.02, 'no leap'); }
  for (const seconds of [0, -1, NaN, undefined]) { const t = createRailState({ distance: 100, speed: 10 }); stepRail(t, {}, PATH, {}, seconds); assert.deepEqual([t.distance, t.speed], [100, 10], `seconds ${seconds}`); }
});
test('fitRail puts a jump to a station onto the rails', () => {
  const path = createRailPath([{ x: 0, z: 0 }, { x: 0, z: 100 }]);
  close(fitRail(path, 0, { length: 20 }), 20 - .95 + .3, 'near end'); close(fitRail(path, 999, { length: 20 }), 100 - .95 - .3, 'far end'); close(fitRail(path, 50, { length: 20 }), 50, 'middle');
  close(fitRail(path, 0, { length: 20, cars: 2, coupling: 2 }), 42 - .95 + .3, 'the whole train');
});

test('motor note: the same as the reference at every speed; the game gives the scale', () => {
  for (let v = 0; v < 65; v += .013) close(trainMotorNote(v), motorNote(v, VVVF), `note at ${v}`);
  for (const [from, to] of TRAIN_SOUND_DEFAULTS.modes) for (const v of [from - 1e-9, from, to]) close(trainMotorNote(v), motorNote(v, VVVF), `edge ${v}`);
  assert.equal(trainMotorNote(-3), trainMotorNote(3));
  const own = { notes: [0, 4], step: 2, modes: [] }; assert.deepEqual([0, 2.5, 99].map(v => trainMotorNote(v, own)), [0, 4, 4]);
  assert.equal(trainMotorNote(5, { modes: [[5, 5, 1, 9]] }), 9);
});
test('the three loops: the same loudness as the reference through a whole ride', () => {
  const theirs = vehicleLevels(); let state = { speed: 0, acceleration: 0 }, speed = 0, loud = 0;
  for (let i = 0; i < 6000; i++) {
    const phase = Math.floor(i / 1000), dt = i % 7 === 0 ? .1 : i % 11 === 0 ? 0 : 1 / 60;
    speed = Math.max(0, speed + [2, 0, -3, 1.4, -4, -.2][phase] * dt);
    const want = theirs(speed, dt); state = stepTrainSound(state, i % 2 ? -speed : speed, dt);
    for (const k of ['roll', 'motor', 'brake']) close(state[k], want[k], `${k} at frame ${i}`);
    close(state.note, motorNote(speed, VVVF), 'note'); close(state.hz, 174.61 * 2 ** (state.note / 12), 'hz'); loud = Math.max(loud, state.brake);
  }
  assert.ok(loud > .05, 'the ride did brake');
  const back = stepTrainSound({ speed: 20, acceleration: 0 }, 20, 600); assert.deepEqual([back.acceleration, back.brake], [0, 0]);   // the tab was away
});
test('axles: the same as the reference for a car; further cars follow', () => {
  for (const car of [{ length: 22.5, spacing: 14.5, wheelbase: 2.1 }, { length: 12, spacing: 8, wheelbase: 1.8 }, { length: 10, spacing: 0, wheelbase: 2 }, { length: 60, spacing: 40, wheelbase: 2.5 }]) {
    const got = trainAxles(car), want = vehicleAxles(car); assert.equal(got.length, want.length);
    got.forEach(([offset, level], i) => { close(offset, want[i][0], 'offset'); close(level, want[i][1], 'level'); });
  }
  const two = trainAxles({ cars: 2 }); assert.equal(two.length, 8); close(two[4][0] - two[0][0], 23.5, 'one car and its coupling further back');
  // the defaults of `rail` give the places of the reference's own list
  two.slice(0, 6).forEach(([offset], i) => close(offset, TRAIN_SOUND_DEFAULTS.axles[i][0], 'default place', .051));
});
test('joints: the same clacks as the reference, several in one frame, backwards, none on a jump', () => {
  const joints = [{ at: 30, gain: .8 }, { at: 31, gain: 1 }, { at: 40, gain: .6 }, { at: 90 }], list = joints.map(j => [j.at, j.gain ?? 1]);
  let before = 0, hits = 0, most = 0;
  for (let i = 0; i < 4000; i++) {
    const after = before + (i % 97 === 0 ? 45 : (random() - .35) * 6), speed = random() * 40 - 10;
    const got = trainJoints(before, after, speed, joints), want = playJoints(before, after, Math.abs(speed), TRAIN_SOUND_DEFAULTS.axles, list);
    assert.equal(got.length, want.length, `frame ${i}`); got.forEach((hit, k) => close(hit.gain, want[k], 'gain'));
    hits += got.length; most = Math.max(most, got.length); before = after > 150 || after < -20 ? 0 : after;
  }
  assert.ok(hits > 50 && most > 3, `${hits} clacks, up to ${most} in one frame`);
  const all = trainJoints(29, 49, 20, joints); assert.ok(all.length >= 8 && all.every(h => joints.includes(h.joint)), 'many joints in one step');
  assert.deepEqual(trainJoints(49, 29, -20, joints).map(h => [h.gain, h.axle]), all.map(h => [h.gain, h.axle]), 'backwards: the same ones');
  for (const jump of [trainJoints(0, 20.001, 9, joints), trainJoints(null, 5, 9, joints), trainJoints(40, 40, 9, joints), trainJoints(0, NaN, 9, joints)]) assert.deepEqual(jump, []);
  trainJoints(29, 49, 20, joints, { count: 3 }).forEach((hit, i) => close(hit.rate, .94 + .12 * (((3 + i) * .618) % 1), 'rate'));
});
test('joints on a ring: heard across the seam, once a lap for every axle', () => {
  const L = 200, joints = [{ at: 0 }, { at: 100 }, { at: 199 }], axles = TRAIN_SOUND_DEFAULTS.axles;
  for (const way of [1, -1]) {
    let at = 5, count = 0; const seen = new Map();
    for (let i = 0; i < 1000; i++) { const next = ((at + way * .8) % L + L) % L; for (const hit of trainJoints(at, next, 10, joints, { loop: L, count })) { const k = hit.joint.at + '/' + hit.axle; seen.set(k, (seen.get(k) || 0) + 1); count++; } at = next; }
    assert.equal(seen.size, joints.length * axles.length); for (const [k, n] of seen) assert.equal(n, 4, `${k} heard ${n} times in 4 laps (way ${way})`);
  }
  assert.deepEqual(trainJoints(1, 100, 10, joints, { loop: L }), [], 'a jump on a ring is still a jump');
});
test('the car spec of rail fits trainAxles as it is', () => assert.equal(trainAxles({ ...RAIL_DEFAULTS, cars: 2 }).length, 8));
