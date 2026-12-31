/* A train, tram or coaster on its track: speed up, brake, coast, back up, stop at the end of the line, where every car stands, and the
 * numbers for how it sounds. No drawing and no sound is made here; where the points come from (a map, by hand) is the game's business.
 *
 * A thin shell. The driving, the way from distance to place, a car on its two bogies and the motor's note are the own code of
 * https://github.com/pondahai/train_sim (MIT, Copyright (c) 2025-2026 彭大海), untouched in vendor/train_sim/ (the commit: pin.json,
 * the newer version: scripts/train-sim.mjs). Only our names are public, so a change over there is mended here and no game notices.
 * The loudness of the three loops and the clacks over joints are locked inside its createSounds: those lines are copied below and the
 * tests compare them with the original. trainAxles follows vehicle_axles of its sound_system.py.
 *
 * Metres, m/s, y up. `heading` 0 faces +z and turns towards +x, `pitch` is positive with the nose down (as in `drive`).
 * three.js comes from the game (createRailPath(THREE, …)): the original works out where a car stands with it. */

import { drive, createRoute, createCar, motorNote, TRAM, RAIL_HEIGHT } from '../../../vendor/train_sim.mjs';
import { clamp, clamp01 as unit } from '../../base/math.js';

// our own numbers (those of the original when this was made): a newer version over there does not move them
export const RAIL_DEFAULTS = {
  maxSpeed: 60,                            // m/s
  reverseSpeed: 25 / 3.6,                  // the most the reverse button gives; a game can ask for less, not more
  acceleration: 2, braking: 3, drag: .2,   // m/s²; reversing speeds up at half of acceleration
  loop: true,          // an open line: driving off its far end starts over at the near end
  length: 22.5,        // of one car
  spacing: 14.5,       // between the middles of its two bogies; 0 = one bogie, the car follows the track
  wheelbase: 2.1,      // between the two axles of a bogie
  cars: 1, coupling: 1,   // metres between two cars
  maxSeconds: .1,      // a longer frame (the tab was away) counts as this much
};
// the original also builds a platform car to look at: it goes nowhere, but it wants these sizes
const BODY = { width: 2.6, floor: 1.1, wheel: .66, eye: 2.7, left: .5 }, NOWHERE = { add() {} };

/**
 * @param THREE   the game's three.js
 * @param points  [{x, y, z, distance, heading, start}] along the track. y 0 when left out. distance: metres along the line, counted from
 *   the points when left out. heading: worked out from the neighbours when left out. start: true = this point begins another line that is
 *   not joined to the one before (the train stops at the end of each); its distances carry on from where the one before ended.
 * @param opts    closed: the track is a ring, the last point leads back to the first (not together with `start`)
 * @returns {length, start, closed, lines ([from, to] distance of each), breaks (where each further line begins),
 *   at(distance, out) -> {x, y, z, heading}}
 */
export function createRailPath(THREE, points, { closed = false } = {}) {
  const lines = []; let last = null, shift = 0, first = 0;
  for (const p of points || []) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
    const y = p.y || 0, gap = !last || p.start;
    let d = last ? last.d + (gap ? 0 : Math.hypot(p.x - last.x, y - last.y, p.z - last.z)) : 0;
    if (Number.isFinite(p.distance)) {
      if (!last) first = p.distance; else if (gap) shift = p.distance - first - d; else d = Math.max(p.distance - first - shift, last.d);
    }
    last = { d, x: p.x, y, z: p.z, heading: p.heading };
    if (gap) lines.push([]);
    lines[lines.length - 1].push(last);
  }
  // a lone point is no line, unless it is all there is
  if (lines.some(l => l.length > 1)) for (let i = lines.length - 1; i >= 0; i--) if (lines[i].length < 2) lines.splice(i, 1);
  let ring = !!closed && lines.length === 1 && lines[0].length > 1;
  if (ring) {
    const line = lines[0], a = line[0], b = line[line.length - 1], run = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    if (run > 1e-6) line.push({ ...a, d: b.d + run });
    ring = line[line.length - 1].d > a.d;
  }
  for (const line of lines) {
    const n = line.length, way = i => {   // direction of the piece from point i to the next, or null
      if (ring) i = (i + n - 1) % (n - 1);
      if (i < 0 || i >= n - 1) return null;
      const dx = line[i + 1].x - line[i].x, dz = line[i + 1].z - line[i].z, far = Math.hypot(dx, dz);
      return far > 1e-9 ? [dx / far, dz / far] : null;
    };
    let kept = [0, 1];
    for (let i = 0; i < n; i++) if (way(i)) { kept = way(i); break; }
    line.forEach((p, i) => {
      if (Number.isFinite(p.heading)) kept = [Math.sin(p.heading), Math.cos(p.heading)];
      else {
        const a = way(i - 1), b = way(i), x = (a?.[0] || 0) + (b?.[0] || 0), z = (a?.[1] || 0) + (b?.[1] || 0), far = Math.hypot(x, z);
        if (far > 1e-9) kept = [x / far, z / far]; else if (b || a) kept = b || a;
      }
      [p.fx, p.fz] = kept;
    });
  }
  // a ring is laid out three times over, so a train across the seam still stands on track; the game's distances live in the middle one
  const lap = ring ? lines[0].at(-1).d : 0;
  const samples = ring ? [0, 1, 2].flatMap(k => lines[0].slice(k ? 1 : 0).map(p => ({ ...p, d: p.d + k * lap }))) : lines.flat();
  const total = samples.length > 1 ? samples.at(-1).d : 0, one = samples[0] || { x: 0, y: 0, z: 0, fx: 0, fz: 1 };
  const breaks = ring ? [] : lines.slice(1).map(l => l[0].d);
  const route = createRoute({
    track: { path: Float64Array.from(samples.flatMap(p => [p.d, p.x, p.y, p.z, p.fx, p.fz])), length: total },
    start: { position: [one.x, one.y, one.z], angle: Math.atan2(one.fz, one.fx) * 180 / Math.PI },
  }, numbers => numbers);
  const spot = new Float64Array(5);
  const path = {
    closed: ring, start: first, length: ring ? lap : total,
    lines: (ring ? [[0, lap]] : samples.length ? lines.map(l => [l[0].d, l.at(-1).d]) : []).map(([a, b]) => [a + first, b + first]),
    breaks: breaks.map(d => d + first),
    at(distance, out = {}) {
      route.at(inner(path, distance), spot);
      out.x = spot[0]; out.y = spot[1]; out.z = spot[2]; out.heading = Math.atan2(spot[3], spot[4]);
      return out;
    },
  };
  Object.defineProperty(path, 'train', { value: { THREE, route, breaks, lap, cars: new Map() } });
  return path;
}

/** The game's distance as the original counts it */
function inner(path, distance) {
  const d = distance - path.start, { lap } = path.train;
  return lap ? ((d % lap) + lap) % lap + lap : d;
}
/** One of the original's cars for a body of this size, made once */
function carOf(path, length, o) {
  const { THREE, route, breaks, cars } = path.train, key = `${length} ${o.spacing} ${o.wheelbase}`;
  if (!cars.has(key)) cars.set(key, createCar(THREE, NOWHERE, { ...BODY, length, spacing: o.spacing, wheelbase: o.wheelbase }, route, breaks));
  return cars.get(key);
}
const whole = o => o.cars * o.length + (o.cars - 1) * o.coupling;   // the train as one long car: what has to fit on the line

/** state = {distance (metres along the line), speed (m/s, under 0 reversing), held (stopped at the end of a line: let go and press again)} */
export function createRailState({ distance = 0, speed = 0 } = {}) {
  return { distance, speed, held: false, leaving: 0 };
}

/** Where a train put down at `distance` (a jump to a station) has to stand to be on its rails */
export function fitRail(path, distance, spec = {}) {
  const o = { ...RAIL_DEFAULTS, ...spec };
  if (path.closed || !(path.length > 0)) return path.closed ? distance : path.start;
  return path.start + carOf(path, whole(o), o).fit(distance - path.start);
}

/** One frame. input = {go, brake, reverse}. Changes `state` and returns it */
export function stepRail(state, input, path, spec = {}, seconds = 0) {
  const o = { ...RAIL_DEFAULTS, ...spec }, { breaks, lap } = path.train, dt = seconds > 0 ? Math.min(seconds, o.maxSeconds) : 0;
  Object.assign(TRAM, { max: o.maxSpeed, accelerate: o.acceleration, brake: o.braking, friction: o.drag });
  const tram = { distance: inner(path, state.distance), speed: state.speed, held: state.held, leaving: state.leaving, looping: o.loop };
  // a ring has no ends: the original's own way without a car, in the middle of the three laps
  if (lap) drive(tram, input, 3 * lap, dt, breaks, null);
  else drive(tram, input, path.length, dt, breaks, path.length > 0 ? carOf(path, whole(o), o) : null);
  state.distance = path.start + (lap ? (((tram.distance - lap) % lap) + lap) % lap : tram.distance);
  state.speed = Math.max(tram.speed, -o.reverseSpeed); state.held = !!tram.held; state.leaving = tram.leaving || 0;
  return state;
}

/**
 * Where car number `car` (0 = first) stands when the train is at `distance`: {x, y, z (middle of the car, at the height of the path),
 * heading, pitch}. In three.js: mesh.position.set(x, y + rail height, z); mesh.rotation.set(pitch, heading, 0, 'YXZ').
 */
export function placeRail(path, distance, spec = {}, car = 0, out = {}) {
  const o = { ...RAIL_DEFAULTS, ...spec }, body = carOf(path, o.length, o);
  body.place(inner(path, distance) - car * (o.length + o.coupling));
  // the original's group sits at the front end of the car, on the rail head
  const { position, rotation } = body.group, half = o.length / 2, flat = Math.cos(rotation.x) * half;
  out.x = position.x - Math.sin(rotation.y) * flat; out.y = position.y - RAIL_HEIGHT + Math.sin(rotation.x) * half; out.z = position.z - Math.cos(rotation.y) * flat;
  out.heading = rotation.y; out.pitch = rotation.x;
  return out;
}

/* ---- How it sounds: three loops (rolling, motor, brakes), the motor's note, and the clack of each axle over a joint ---- */

export const TRAIN_SOUND_DEFAULTS = {
  // The motor's note, in semitones above `root` Hz. Pulling away it steps up `notes`, one every `step` m/s; faster, it glides in `modes`
  // [from m/s, to m/s, note at from, note at to]: each begins lower again
  notes: [0, 2, 3, 5, 7, 8, 10, 12], step: .7,
  modes: [[9, 14, 10, 17], [14, 21, 8, 15], [21, 60, 7, 19]],
  root: 174.61,
  // [metres behind the train's `distance`, loudness] of each axle; a game with its own train: trainAxles
  axles: [[2, 1], [4.1, .9], [16.5, .55], [18.6, .5], [25.5, .3], [27.6, .27]],
  maxStep: 20,         // metres: moved further than this in one frame = a jump, not a ride: no clack
};

/** Semitones above `root` at this speed */
export function trainMotorNote(speed, spec = {}) {
  const { notes, step, modes } = { ...TRAIN_SOUND_DEFAULTS, ...spec };
  return motorNote(Math.abs(speed) || 0, { notes, step, modes: [...modes].sort((a, b) => b[0] - a[0]) }) ?? 0;
}

/**
 * One frame. Hand the result back as `state` next frame, start from {speed: 0, acceleration: 0}.
 * Out: {speed (m/s, never under 0), acceleration (smoothed), roll, motor, brake (loudness, 0..1 before the game's own volume),
 * note, hz (pitch of the motor: a synth plays this, a recording plays at hz / the pitch it was made at)}
 */
export function stepTrainSound(state, speed, seconds, spec = {}) {
  const v = Math.abs(speed) || 0, last = state.speed || 0;
  let acceleration = state.acceleration || 0;
  if (seconds > 0) acceleration += (clamp((v - last) / seconds, -4, 4) - acceleration) * Math.min(1, seconds * 6);
  const effort = Math.min(1, Math.abs(acceleration) / 2), note = trainMotorNote(v, spec);
  return {
    speed: v, acceleration,
    roll: .75 * Math.min(1, v / 25) ** .8,
    motor: Math.min(1, v / .15) * (.03 + .4 * effort) * Math.max(.3, 1 - v / 40),
    brake: .22 * unit(-acceleration - 1.5) * Math.min(1, v) * Math.max(0, 1 - v / 14),
    note, hz: (spec.root ?? TRAIN_SOUND_DEFAULTS.root) * 2 ** (note / 12),
  };
}

/** `axles` for a train of this size: the car spec of the functions above fits as it is. Cars further back are quieter */
export function trainAxles({ length = 22.5, spacing = 14.5, wheelbase = 2.1, cars = 1, coupling = 1 } = {}) {
  const at = new Set();   // .95: the front of the train is that far ahead of `distance`, as in the original
  for (let car = 0; car < cars; car++) for (const bogie of [(length - spacing) / 2, (length + spacing) / 2]) for (const axle of [-wheelbase / 2, wheelbase / 2]) at.add(car * (length + coupling) + bogie + axle - .95);
  return [...at].sort((a, b) => a - b).map(offset => [offset, Math.min(1, Math.max(.2, 1 - .0275 * (offset - 2)))]);
}

/**
 * The clacks of this frame: the train went from `before` to `after` (its distance along the line). joints = [{at (distance), gain (1)}],
 * rail joints and switches. spec: axles, maxStep, loop (length of a ring line, where distance starts over), count (clacks so far,
 * so that no two in a row sound alike). Out: [{gain, rate (playback speed, .94 to 1.06), joint, axle (its number)}]
 */
export function trainJoints(before, after, speed, joints, spec = {}) {
  const { axles, maxStep, loop = 0, count = 0 } = { ...TRAIN_SOUND_DEFAULTS, ...spec }, hits = [];
  if (before === null || before === undefined) return hits;
  const laps = loop > 0 ? Math.round((after - before) / loop) : 0, to = after - laps * loop;
  if (!(Math.abs(to - before) <= maxStep)) return hits;
  const low = Math.min(before, to), high = Math.max(before, to), strength = .55 + .45 * Math.min(1, Math.abs(speed) / 20);
  axles.forEach(([offset, level], axle) => {
    for (const joint of joints) {
      let at = joint.at + offset;
      if (loop > 0) at += loop * (Math.floor((low - at) / loop) + 1);   // its first pass after `low`
      if (at > low && at <= high) hits.push({ gain: (joint.gain ?? 1) * level * strength, rate: .94 + .12 * (((count + hits.length) * .618) % 1), joint, axle });
    }
  });
  return hits;
}
