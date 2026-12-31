// `rail`: our shell around the untouched viewer.js of https://github.com/pondahai/train_sim (vendor/train_sim/). These tests say what the
// shell promises, so they also fail when a newer version over there behaves differently (scripts/train-sim.mjs update runs them).
import test from 'node:test'; import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process'; import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { THREE } from './rail-three.js';
import { RAIL_DEFAULTS, createRailPath, createRailState, stepRail, fitRail, placeRail, TRAIN_SOUND_DEFAULTS, trainMotorNote, stepTrainSound, trainAxles, trainJoints } from '../src/people/ride/rail.js';
import { motorNote } from '../vendor/train_sim.mjs';
import { changed, declarations, extract, needed, sha256 } from '../scripts/train-sim.mjs';

const root = new URL('../', import.meta.url), read = f => readFileSync(new URL(f, root), 'utf8');
const viewer = read('vendor/train_sim/viewer.js'), pin = JSON.parse(read('vendor/train_sim/pin.json'));
const close = (got, want, what, by = 1e-9) => assert.ok(Math.abs(got - want) <= by, `${what}: ${got} is not ${want}`);
const line = (points, opts) => createRailPath(THREE, points, opts);
const straight = (length = 2000) => line([{ x: 0, z: 0 }, { x: 0, z: length }]);
const run = (s, input, p, spec, seconds, dt = 1 / 60) => { for (let i = 0; i < Math.round(seconds / dt); i++) stepRail(s, input, p, spec, dt); return s; };
// a bend with a hill in it
const POINTS = Array.from({ length: 121 }, (_, i) => { const a = i / 120 * Math.PI; return { x: 100 * Math.cos(a), y: 6 * Math.sin(a * 2), z: 100 * Math.sin(a) }; });
const BEND = line(POINTS);

test('the files in vendor/train_sim are as they were taken, and the cut-out is made from them', () => {
  for (const [name, f] of Object.entries(pin.files)) assert.equal(sha256(read('vendor/train_sim/' + name)), f.sha256, `${name} has been edited; change the shell, not the original`);
  assert.equal(read('vendor/train_sim.mjs'), extract(), 'run npm run build');
  assert.deepEqual(needed(viewer).flatMap(d => d.names).filter(n => /^(start|create(Sounds|Zones|Sky|Effects|Minimap)|bindInput)$/.test(n)), [], 'only what rail calls comes along');
  for (const name of ['drive', 'createRoute', 'createCar', 'motorNote']) assert.ok(read('vendor/train_sim.mjs').includes(declarations(viewer).find(d => d.names[0] === name).code.split('\n')[0]), name);
});

test('distance -> place and heading', () => {
  let d = 0;
  for (let i = 0; i < POINTS.length; i++) {
    if (i) d += Math.hypot(POINTS[i].x - POINTS[i - 1].x, POINTS[i].y - POINTS[i - 1].y, POINTS[i].z - POINTS[i - 1].z);
    const got = BEND.at(d); close(got.x, POINTS[i].x, 'x', 1e-6); close(got.y, POINTS[i].y, 'y', 1e-6); close(got.z, POINTS[i].z, 'z', 1e-6);
    if (i && i < 120) close(got.heading, Math.atan2(-Math.sin(i / 120 * Math.PI), Math.cos(i / 120 * Math.PI)), 'heading follows the bend', 2e-3);
  }
  close(BEND.length, d, 'length');
  const two = line([{ x: 0, z: 0, heading: 1 }, { x: 0, z: 10, heading: 2 }]);
  close(two.at(0).heading, 1, 'first'); close(two.at(10).heading, 2, 'last'); close(two.at(5).heading, 1.5, 'between'); close(two.at(5).z, 5, 'halfway'); close(two.at(99).z, 10, 'held at the end');
});
test('speed up, coast, brake, back up: the game gives the numbers', () => {
  const p = straight(), s = createRailState({ distance: 500 });
  run(s, { go: true }, p, {}, 5); close(s.speed, 10, '2 m/s²', 1e-6); close(s.distance, 500 + 25, 'gone', .2);
  run(s, {}, p, {}, 5); close(s.speed, 9, 'coasting', 1e-6);
  run(s, { brake: true }, p, {}, 2); close(s.speed, 3, 'braking', 1e-6); run(s, { brake: true }, p, {}, 2); assert.equal(s.speed, 0);
  run(s, { reverse: true }, p, {}, 20); close(s.speed, -25 / 3.6, 'the most backwards');
  const own = createRailState({ distance: 500 }); run(own, { go: true }, p, { acceleration: 4, maxSpeed: 12 }, 9); assert.equal(own.speed, 12);
  run(own, {}, p, { drag: 1 }, 2); close(own.speed, 10, 'drag', 1e-6); run(own, { brake: true }, p, { braking: 5 }, 1); close(own.speed, 5, 'braking', 1e-6);
  run(own, { reverse: true }, p, { braking: 5, reverseSpeed: 2, acceleration: 4 }, 9); close(own.speed, -2, 'a lower reverse speed');
  // the numbers of one train do not stay for the next
  const next = createRailState({ distance: 500 }); run(next, { go: true }, p, {}, 5); close(next.speed, 10, 'defaults again', 1e-6);
  // public defaults are our own: a newer version over there does not move them
  assert.deepEqual([RAIL_DEFAULTS.maxSpeed, RAIL_DEFAULTS.reverseSpeed, RAIL_DEFAULTS.acceleration, RAIL_DEFAULTS.braking, RAIL_DEFAULTS.drag, TRAIN_SOUND_DEFAULTS.maxStep], [60, 25 / 3.6, 2, 3, .2, 20]);
});
test('the end of a line: held until the pedal is let go and pressed again, then the next line or round to the start', () => {
  const p = line([{ x: 0, z: 0 }, { x: 0, z: 150 }, { x: 40, z: 150, start: true }, { x: 40, z: 320 }]), spec = { length: 20 }, s = createRailState({ distance: 60, speed: 10 });
  assert.deepEqual([p.length, p.breaks, p.lines], [320, [150], [[0, 150], [150, 320]]]);
  run(s, { go: true }, p, spec, 15); assert.ok(s.held); close(s.distance, 150 - .95 - .3, 'short of the end'); assert.equal(s.speed, 0);
  stepRail(s, {}, p, spec, 1 / 60); assert.ok(!s.held);
  stepRail(s, { go: true }, p, spec, 1 / 60); close(s.distance, 150 + 20 - .95 + .3, 'on the next line'); close(placeRail(p, s.distance, spec).x, 40, 'over there');
  run(s, { go: true }, p, spec, 13); assert.ok(s.distance < 250 && s.speed > 0, 'past the far end of the last line it starts over: ' + s.distance);
  const stop = createRailState({ distance: 250, speed: 10 }); run(stop, { go: true }, p, { ...spec, loop: false }, 20); close(stop.distance, 320 - .95 - .3, 'no loop: stays'); assert.ok(!stop.held && stop.speed < .1);
});
test('backing up stops at the near end and does not go round', () => {
  const s = createRailState({ distance: 100 }); run(s, { reverse: true }, straight(500), { length: 10 }, 40);
  close(s.distance, 10 - .95 + .3, 'the near end'); assert.equal(s.speed, 0); assert.ok(!s.held);
});
test('own distances: the line starts where the game says; a further line carries on from the one before', () => {
  const p = line([{ x: 0, z: 0, distance: 1000 }, { x: 0, z: 100, distance: 1200 }, { x: 9, z: 0, distance: 5000, start: true }, { x: 9, z: 100, distance: 5100 }]);
  assert.deepEqual([p.start, p.length, p.lines], [1000, 300, [[1000, 1200], [1200, 1300]]]); close(p.at(1100).z, 50, 'halfway'); close(p.at(1250).x, 9, 'second');
  const s = createRailState({ distance: 1100, speed: 10 }); run(s, { go: true }, p, { length: 20 }, 15); assert.ok(s.held); close(s.distance, 1200 - .95 - .3, 'the first end');
});
test('a car on two bogies cuts the chord and pitches, one bogie follows the track', () => {
  const spec = { length: 20, spacing: 14 };
  for (const d of [30, 71.3, 150, 260]) {
    const middle = d + .95 - 10, a = BEND.at(middle + 7), b = BEND.at(middle - 7), got = placeRail(BEND, d, spec);
    close(got.x, (a.x + b.x) / 2, 'x', 1e-6); close(got.y, (a.y + b.y) / 2, 'y', 1e-6); close(got.z, (a.z + b.z) / 2, 'z', 1e-6);
    close(got.heading, Math.atan2(a.x - b.x, a.z - b.z), 'heading'); close(got.pitch, -Math.atan2(a.y - b.y, Math.hypot(a.x - b.x, a.z - b.z)), 'nose down is positive');
    const one = placeRail(BEND, d, { length: 20, spacing: 0 }), on = BEND.at(middle), p = BEND.at(middle + 3), q = BEND.at(middle - 3);
    close(one.x, on.x, 'one bogie x', 1e-6); close(one.z, on.z, 'one bogie z', 1e-6); close(one.heading, on.heading, 'one bogie heading'); close(one.pitch, -Math.atan2(p.y - q.y, Math.hypot(p.x - q.x, p.z - q.z)), 'one bogie pitch');
  }
  const mid = placeRail(BEND, 150, spec), on = BEND.at(150 + .95 - 10);
  assert.ok(Math.hypot(mid.x, mid.z) < Math.hypot(on.x, on.z) - .1, 'the middle of the car is inside the bend');
  assert.ok(placeRail(BEND, 40, { length: 20 }).pitch < 0 && placeRail(BEND, 130, { length: 20 }).pitch > 0, 'nose up climbing, down going down');
});
test('more cars stand further back on the same line', () => {
  const spec = { length: 12, spacing: 8, coupling: 1.5, cars: 3 };
  for (let car = 1; car < 3; car++) assert.deepEqual(placeRail(BEND, 200, spec, car), placeRail(BEND, 200 - car * 13.5, spec, 0));
  const s = createRailState({ distance: 60 }); run(s, { reverse: true }, straight(), spec, 20); close(s.distance, 3 * 12 + 2 * 1.5 - .95 + .3, 'the whole train stays on the line');
});
test('a ring goes round: the train straddles the seam and the distance starts over', () => {
  const ring = line(Array.from({ length: 90 }, (_, i) => ({ x: 50 * Math.sin(i / 90 * Math.PI * 2), z: 50 * Math.cos(i / 90 * Math.PI * 2) })), { closed: true });
  assert.ok(ring.closed); close(ring.length, 90 * 100 * Math.sin(Math.PI / 90), 'round', 1e-6);
  close(ring.at(ring.length + 3).x, ring.at(3).x, 'wraps'); close(ring.at(-3).z, ring.at(ring.length - 3).z, 'both ways'); close(ring.at(0).heading, Math.PI / 2, 'heading across the seam');
  const s = createRailState({ distance: ring.length - 1, speed: 20 }); stepRail(s, {}, ring, {}, .1); close(s.distance, -1 + 19.98 * .1, 'past the seam', 1e-6); assert.ok(!s.held);
  s.distance = .2; s.speed = -5; stepRail(s, {}, ring, {}, .1); close(s.distance, .2 - 4.98 * .1 + ring.length, 'backwards past the seam', 1e-6); assert.ok(s.speed < 0, 'no near end to stop at');
  for (const car of [0, 1]) { const a = placeRail(ring, -.001, { cars: 2 }, car), b = placeRail(ring, .001, { cars: 2 }, car); assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < .01, 'no jump of the body'); close(Math.hypot(a.x, a.z), 50, 'on the circle, a little inside', 1); }
  assert.equal(fitRail(ring, 12), 12);
});
test('empty path, one point, a train longer than the line, the tab was away', () => {
  for (const empty of [line([]), line(), line([{ x: NaN, z: 1 }])]) {
    assert.equal(empty.length, 0); const o = empty.at(5); assert.deepEqual([o.x, o.y, o.z], [0, 0, 0]); close(o.heading, 0, 'heading'); assert.deepEqual(empty.lines, []);
    const s = createRailState({ distance: 9, speed: 5 }); stepRail(s, { go: true }, empty, {}, .1); assert.deepEqual([s.distance, s.speed, s.held], [0, 0, false]);
    const p = placeRail(empty, 0); assert.ok([p.x, p.y, p.z, p.heading, p.pitch].every(Number.isFinite)); assert.equal(fitRail(empty, 4), 0);
  }
  const one = line([{ x: 3, y: 1, z: 4, heading: Math.PI / 2 }]);
  assert.equal(one.length, 0); close(one.at(100).x, 3, 'there'); const p = placeRail(one, 0, { length: 10, spacing: 6 }); close(p.heading, Math.PI / 2, 'it stands along the heading'); close(p.y, 1, 'height');
  assert.equal(line([{ x: 0, z: 0 }], { closed: true }).closed, false);
  const short = straight(8), s = createRailState({ distance: 4 }); run(s, { go: true }, short, { length: 30, loop: false }, 5);
  close(s.distance, 7.99, 'no room rule, only the ends'); const car = placeRail(short, s.distance, { length: 30, spacing: 20 }); close(car.heading, 0, 'straight on past both ends'); close(car.pitch, 0, 'level');
  for (const seconds of [600, Infinity]) { const t = createRailState({ distance: 100, speed: 10 }); stepRail(t, { go: true }, straight(), {}, seconds); close(t.speed, 10.2, 'counts as 0.1 s'); close(t.distance, 101.02, 'no leap'); }
  for (const seconds of [0, -1, NaN, undefined]) { const t = createRailState({ distance: 100, speed: 10 }); stepRail(t, {}, BEND, {}, seconds); assert.deepEqual([t.distance, t.speed], [100, 10], `seconds ${seconds}`); }
});
test('fitRail puts a jump to a station onto the rails', () => {
  const p = straight(100);
  close(fitRail(p, 0, { length: 20 }), 20 - .95 + .3, 'near end'); close(fitRail(p, 999, { length: 20 }), 100 - .95 - .3, 'far end'); close(fitRail(p, 50, { length: 20 }), 50, 'middle');
  close(fitRail(p, 0, { length: 20, cars: 2, coupling: 2 }), 42 - .95 + .3, 'the whole train');
});

// ---- sound. The formulas locked inside the original's createSounds are run here from its own text
const VVVF = { notes: [0, 2, 3, 5, 7, 8, 10, 12], step: 0.7, modes: [[21, 60, 7, 19], [14, 21, 8, 15], [9, 14, 10, 17]] };
function original(data = {}) {
  const inside = declarations(viewer).find(d => d.names[0] === 'createSounds').code, take = name => {
    const hit = new RegExp(`\\n  function ${name}\\([\\s\\S]*?\\n  }\\n`).exec(inside); assert.ok(hit, `createSounds no longer has ${name}`); return hit[0]; };
  return new Function('data', 'motorNote', `
    const clamp = (value, low, high) => Math.min(high, Math.max(low, value)), MAX_STEP = 20, vehicle = {}, buffers = [1], sounds = { jointCount: 0 }, context = { currentTime: 0 }, played = [];
    let lastSpeed = 0, acceleration = 0;
    const play = () => { const v = { gain: { value: 0 }, rate: { value: 0, setTargetAtTime() {} } }; played.push(v); return v; }, glide = () => {};
    ${take('playJoints')} ${take('updateVehicle')}
    return { sounds, played, playJoints, updateVehicle };`)({ vehicle: {}, vvvf: VVVF, ...data }, motorNote);
}
let seed = 7; const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;

test('motor note: the original\'s at every speed; the game gives the scale', () => {
  assert.match(viewer, new RegExp(`const MAX_STEP = ${TRAIN_SOUND_DEFAULTS.maxStep}\\b`), 'the jump distance of the original');
  for (let v = 0; v < 65; v += .013) assert.equal(trainMotorNote(v), motorNote(v, VVVF), `note at ${v}`);
  assert.equal(trainMotorNote(-3), trainMotorNote(3));
  const own = { notes: [0, 4], step: 2, modes: [] }; assert.deepEqual([0, 2.5, 99].map(v => trainMotorNote(v, own)), [0, 4, 4]);
  assert.equal(trainMotorNote(12, { modes: [[5, 10, 1, 9], [10, 20, 2, 12]] }), 4, 'modes in any order');
});
test('the three loops: as loud as the original\'s through a whole ride', () => {
  const theirs = original(); let state = { speed: 0, acceleration: 0 }, speed = 0, loud = 0;
  for (let i = 0; i < 6000; i++) {
    const dt = i % 7 === 0 ? .1 : i % 11 === 0 ? 0 : 1 / 60;
    speed = Math.max(0, speed + [2, 0, -3, 1.4, -4, -.2][Math.floor(i / 1000)] * dt);
    theirs.updateVehicle(speed, dt); state = stepTrainSound(state, i % 2 ? -speed : speed, dt);
    for (const k of ['roll', 'motor', 'brake']) close(state[k], theirs.sounds.levels[k], `${k} at frame ${i}: the original's formula`);
    assert.equal(state.note, theirs.sounds.note); close(state.hz, 174.61 * 2 ** (state.note / 12), 'hz'); loud = Math.max(loud, state.brake);
  }
  assert.ok(loud > .05, 'the ride did brake');
  const back = stepTrainSound({ speed: 20, acceleration: 0 }, 20, 600); assert.deepEqual([back.acceleration, back.brake], [0, 0]);
});
test('joints: the original\'s clacks, several in one frame, backwards, none on a jump', () => {
  const joints = [{ at: 30, gain: .8 }, { at: 31, gain: 1 }, { at: 40, gain: .6 }, { at: 90 }];
  const theirs = original({ axles: TRAIN_SOUND_DEFAULTS.axles, joints: joints.map(j => [j.at, j.gain ?? 1, 0]) });
  let before = 0, count = 0, most = 0;
  for (let i = 0; i < 4000; i++) {
    const after = before + (i % 97 === 0 ? 45 : (random() - .35) * 6), speed = Math.abs(random() * 40 - 10), was = theirs.played.length;
    theirs.playJoints(before, after, speed);
    const got = trainJoints(before, after, speed, joints, { count }), want = theirs.played.slice(was);
    assert.equal(got.length, want.length, `frame ${i}`); got.forEach((hit, k) => { close(hit.gain, want[k].gain.value, 'gain'); close(hit.rate, want[k].rate.value, 'rate'); });
    count += got.length; most = Math.max(most, got.length); before = after > 150 || after < -20 ? 0 : after;
  }
  assert.ok(count > 50 && most > 3, `${count} clacks, up to ${most} in one frame`);
  const all = trainJoints(29, 49, 20, joints); assert.ok(all.length >= 8 && all.every(h => joints.includes(h.joint)), 'many joints in one step');
  assert.deepEqual(trainJoints(49, 29, -20, joints).map(h => [h.gain, h.axle]), all.map(h => [h.gain, h.axle]), 'backwards: the same ones');
  for (const jump of [trainJoints(0, 20.001, 9, joints), trainJoints(null, 5, 9, joints), trainJoints(40, 40, 9, joints), trainJoints(0, NaN, 9, joints)]) assert.deepEqual(jump, []);
});
test('joints on a ring: heard across the seam, once a lap for every axle', () => {
  const L = 200, joints = [{ at: 0 }, { at: 100 }, { at: 199 }];
  for (const way of [1, -1]) {
    let at = 5; const seen = new Map();
    for (let i = 0; i < 1000; i++) { const next = ((at + way * .8) % L + L) % L; for (const hit of trainJoints(at, next, 10, joints, { loop: L })) { const k = hit.joint.at + '/' + hit.axle; seen.set(k, (seen.get(k) || 0) + 1); } at = next; }
    assert.equal(seen.size, joints.length * TRAIN_SOUND_DEFAULTS.axles.length); for (const [k, n] of seen) assert.equal(n, 4, `${k} heard ${n} times in 4 laps (way ${way})`);
  }
  assert.deepEqual(trainJoints(1, 100, 10, joints, { loop: L }), [], 'a jump on a ring is still a jump');
});
test('axles: as vehicle_axles of sound_system.py for a car; further cars follow', () => {
  const theirs = ({ length, spacing, wheelbase }) => [...new Set([length / 2 - spacing / 2, length / 2 + spacing / 2].flatMap(b => [-wheelbase / 2, wheelbase / 2].map(a => b + a - .95)))].sort((a, b) => a - b).map(o => [o, Math.min(1, Math.max(.2, 1 - .0275 * (o - 2)))]);
  for (const car of [{ length: 22.5, spacing: 14.5, wheelbase: 2.1 }, { length: 12, spacing: 8, wheelbase: 1.8 }, { length: 10, spacing: 0, wheelbase: 2 }, { length: 60, spacing: 40, wheelbase: 2.5 }]) {
    const got = trainAxles(car), want = theirs(car); assert.equal(got.length, want.length); got.forEach(([offset, level], i) => { close(offset, want[i][0], 'offset'); close(level, want[i][1], 'level'); });
  }
  const two = trainAxles({ ...RAIL_DEFAULTS, cars: 2 }); assert.equal(two.length, 8); close(two[4][0] - two[0][0], 23.5, 'one car and its coupling further back');
  two.slice(0, 6).forEach(([offset], i) => close(offset, TRAIN_SOUND_DEFAULTS.axles[i][0], 'the default places', .051));
});

// ---- keeping up with the original
test('a newer version: which of our functions changed, a missing one, a changed licence', () => {
  assert.deepEqual(changed(viewer, viewer), []);
  assert.deepEqual(changed(viewer, viewer.replace(/function motorNote\([^)]*\) \{/, '$& // other')), ['motorNote']);
  assert.deepEqual(changed(viewer, viewer.replace(/friction: [\d.]+/, 'friction: 9')), ['TRAM']);
  assert.match(changed(viewer, viewer.replace('function drive(', 'function steer(')).join(), /no longer has: drive/);
  assert.match(changed(viewer, viewer.replace(/function createRoute\([^)]*\) \{/, 'const bend = x => x;\n$& bend(1);')).join(), /bend.*createRoute|createRoute.*bend/);
  // the command itself, against a copy made here: nothing new, then a new viewer.js, then a new licence
  const dir = mkdtempSync(path.join(tmpdir(), 'rail-')), git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, encoding: 'utf8' });
  const put = (name, text) => { writeFileSync(path.join(dir, name), text); git('add', '-A'); git('commit', '-qm', 'x'); };
  const command = (...a) => spawnSync(process.execPath, [fileURLToPath(new URL('scripts/train-sim.mjs', root)), ...a], { env: { ...process.env, TRAIN_SIM_REPO: dir }, encoding: 'utf8' });
  try {
    git('init', '-q'); mkdirSync(path.join(dir, 'web')); writeFileSync(path.join(dir, 'LICENSE'), read('vendor/train_sim/LICENSE')); put('web/viewer.js', viewer);
    let r = command('check'); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /nothing to do/);
    put('web/viewer.js', viewer.replace(/friction: [\d.]+/, 'friction: 9'));
    r = command('check'); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /changed among what we use: TRAM/); assert.match(r.stdout, /\+const TRAM = .*friction: 9/);
    put('LICENSE', 'All rights reserved.\n');
    for (const what of ['check', 'update']) { r = command(what); assert.equal(r.status, 1); assert.match(r.stderr, /LICENSE has changed/); }
    rmSync(path.join(dir, 'LICENSE')); git('add', '-A'); git('commit', '-qm', 'x');
    r = command('update'); assert.equal(r.status, 1); assert.match(r.stderr, /LICENSE has changed/);
    writeFileSync(path.join(dir, 'LICENSE'), read('vendor/train_sim/LICENSE')); rmSync(path.join(dir, 'web/viewer.js')); git('add', '-A'); git('commit', '-qm', 'x');
    r = command('update'); assert.equal(r.status, 1); assert.match(r.stderr, /viewer\.js is not there/);
    assert.equal(sha256(read('vendor/train_sim/viewer.js')), pin.files['viewer.js'].sha256, 'nothing was touched');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
