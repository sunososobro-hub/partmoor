/* partmoor 0.37.0 engine | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* How an engine is heard, frame by frame: revs, gear and how loud and fast the two loops (idle, driving) play.
 * Numbers only: no sound is played and the physics is never touched. Play the loops with `sound` or your own.
 *
 * frame: speed (m/s, under 0 reversing), throttle (-1..1), handbrake. maxSpeed in m/s, seconds since the last frame.
 * spec (all from the game, each left out = the default, a small car):
 *   edges       share of the top speed where each gear ends, the last one 1          (stepGearedEngine)
 *   shift       seconds without power at a gear change (0.15), drop: share of the revs kept going up (0.7)
 *   rise, fall  seconds the revs take to follow, up and down
 *   idleRate, driveRate  [playback rate at rest, added at full revs]
 * Out: {rpm 0..1, idleGain, driveGain, idleRate, driveRate}, geared also {gear (from 0), shift (seconds left)}
 *
 * A train (stepTrainSound, trainJoints and the rest, at the end) is ported and rewritten from web/viewer.js (motorNote, updateVehicle,
 * playJoints) and sound_system.py (vehicle_axles) of https://github.com/pondahai/train_sim (commit 4be6a36a4fbad5b95e253a68522c0f03d9e6e4cd):
 *
 * MIT License
 *
 * Copyright (c) 2025-2026 彭大海 (pondahai)
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE. */
const { clamp, clamp01: unit } = (() => {
// Small sums that several parts need. Not a part: no state, no three.js, no DOM, no imports. build.mjs copies what a part asks
// for into its dist/ file, where nothing else can see it. Two sums belong together here only if they give the very same bits.
// Not named like TSL nodes (smoothstep…): a part's `const { smoothstep } = TSL` would hide ours without a word.

/** x held between a and b; a NaN stays a NaN. */
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
/** x held between 0 and 1; a NaN stays a NaN. */
const clamp01 = x => Math.max(0, Math.min(1, x));
/** The smooth S between 0 and 1, for a t already known to lie there: nothing is held. */
const smoothCurve = t => t * t * (3 - 2 * t);
/** smoothCurve of x, held between 0 and 1 first. */
const smooth01 = x => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
/** 0 at a, 1 at b, smooth between and held outside; b below a runs the other way. */
const smoothBetween = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
return { clamp, clamp01 };
})();

function pedals(frame, maxSpeed) {
  const speed = maxSpeed > 0 ? unit(Math.abs(frame.speed) / maxSpeed) : 0;
  const braking = frame.handbrake || frame.throttle * frame.speed < 0;
  return { speed, gas: braking ? 0 : unit(Math.abs(frame.throttle)) };
}

function layers(rpm, mix, level, idle, drive) {
  return {
    idleGain: level * Math.cos(mix * Math.PI / 2),
    driveGain: level * Math.sin(mix * Math.PI / 2),
    idleRate: idle[0] + rpm * idle[1],
    driveRate: drive[0] + rpm * drive[1],
  };
}

/** Gears: the revs climb in each one and drop at the change. Hand the result back as `state` next frame, start from {rpm: 0, gear: 0, shift: 0} */
function stepGearedEngine(state, frame, maxSpeed, seconds, spec = {}) {
  const { edges = [0.21, 0.4, 0.6, 0.8, 1], shift: cutSeconds = 0.15, drop = 0.7, rise = 0.15, fall = 0.34, idleRate = [0.9, 0.7], driveRate = [0.58, 0.76] } = spec;
  const dt = Math.max(0, seconds), { speed, gas } = pedals(frame, maxSpeed);
  let gear = Math.max(0, Math.min(edges.length - 1, state.gear)), shift = Math.max(0, state.shift - dt), rpm = state.rpm;

  if (frame.speed < 0 || speed < 0.02) {
    gear = 0;
    shift = 0;
  } else if (shift === 0) {
    const under = gear === 0 ? 0 : edges[gear - 1];
    const up = gear < edges.length - 1 && speed > edges[gear];
    const down = gear > 0 && speed < under - 0.045;
    if (up || down) {
      gear += up ? 1 : -1;
      shift = cutSeconds;
      if (up) rpm *= drop;
    }
  }

  const lower = gear === 0 ? 0 : edges[gear - 1];
  const progress = unit((speed - lower) / (edges[gear] - lower));
  const rolling = (gear === 0 ? 0 : 0.21) + progress * (gear === 0 ? 0.72 : 0.51);
  const target = unit(rolling + gas * 0.19);
  const cut = shift > 0;
  rpm = unit(rpm + ((cut ? target * 0.72 : target) - rpm) * (1 - Math.exp(-dt / (target > rpm ? rise : fall))));
  const level = (0.72 + rpm * 0.23 + gas * 0.05) * (cut ? 0.65 : 1);
  return { rpm, gear, shift, ...layers(rpm, unit((rpm - 0.1) / 0.75), level, idleRate, driveRate) };
}

/** No gears (scooters): the revs run ahead with the throttle and the speed catches up. `rpm` is last frame's, start from 0 */
function stepCvtEngine(rpm, frame, maxSpeed, seconds, spec = {}) {
  const { rise = 0.16, fall = 0.42, idleRate = [0.9, 0.55], driveRate = [0.72, 0.53] } = spec;
  const { speed, gas } = pedals(frame, maxSpeed);
  const target = unit(Math.max(speed * 0.78, gas * 0.68 + speed * 0.32));
  const next = unit(rpm + (target - rpm) * (1 - Math.exp(-Math.max(0, seconds) / (target > rpm ? rise : fall))));
  return { rpm: next, ...layers(next, unit((next - 0.12) / 0.76), 0.72 + next * 0.28, idleRate, driveRate) };
}

/* ---- A train: three loops (rolling, motor, brakes), the motor's note, and the clack of each axle over a joint ---- */

const TRAIN_SOUND_DEFAULTS = {
  // The motor's note, in semitones above `root` Hz. Pulling away it steps up `notes`, one every `step` m/s; faster, it glides in `modes`
  // [from m/s, to m/s, note at from, note at to]: each begins lower again
  notes: [0, 2, 3, 5, 7, 8, 10, 12], step: .7,
  modes: [[9, 14, 10, 17], [14, 21, 8, 15], [21, 60, 7, 19]],
  root: 174.61,
  // [metres behind the train's `distance`, loudness] of each axle; a game with its own train: trainAxles
  axles: [[2, 1], [4.1, .9], [16.5, .55], [18.6, .5], [25.5, .3], [27.6, .27]],
  maxStep: 20,   // metres: moved further than this in one frame = a jump, not a ride: no clack
};

/** Semitones above `root` at this speed */
function trainMotorNote(speed, spec = {}) {
  const { notes, step, modes } = { ...TRAIN_SOUND_DEFAULTS, ...spec }, v = Math.abs(speed) || 0;
  let mode = null; for (const m of modes) if (v >= m[0] && (!mode || m[0] > mode[0])) mode = m;
  if (!mode) return notes[Math.min(Math.floor(v / step), notes.length - 1)] ?? 0;
  const [from, to, low, high] = mode;
  return low + (high - low) * (to > from ? Math.min(1, (v - from) / (to - from)) : 1);
}

/**
 * One frame. Hand the result back as `state` next frame, start from {speed: 0, acceleration: 0}.
 * Out: {speed (m/s, never under 0), acceleration (smoothed), roll, motor, brake (loudness, 0..1 before the game's own volume),
 * note, hz (pitch of the motor: a synth plays this, a recording plays at hz / the pitch it was made at)}
 */
function stepTrainSound(state, speed, seconds, spec = {}) {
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

/** `axles` for a train of this size: the car spec of `rail` fits as it is. Cars further back are quieter */
function trainAxles({ length = 22.5, spacing = 14.5, wheelbase = 2.1, cars = 1, coupling = 1, front = .95 } = {}) {
  const at = new Set();
  for (let car = 0; car < cars; car++) for (const bogie of [(length - spacing) / 2, (length + spacing) / 2]) for (const axle of [-wheelbase / 2, wheelbase / 2]) at.add(car * (length + coupling) + bogie + axle - front);
  return [...at].sort((a, b) => a - b).map(offset => [offset, Math.min(1, Math.max(.2, 1 - .0275 * (offset - 2)))]);
}

/**
 * The clacks of this frame: the train went from `before` to `after` (its distance along the line). joints = [{at (distance), gain (1)}],
 * rail joints and switches. spec: axles, maxStep, loop (length of a ring line, where distance starts over), count (clacks so far,
 * so that no two in a row sound alike). Out: [{gain, rate (playback speed, .94 to 1.06), joint, axle (its number)}]
 */
function trainJoints(before, after, speed, joints, spec = {}) {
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

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { stepGearedEngine, stepCvtEngine, TRAIN_SOUND_DEFAULTS, trainMotorNote, stepTrainSound, trainAxles, trainJoints });
P.parts.engine = '0.37.0';
})();
