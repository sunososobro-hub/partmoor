/* partmoor 0.49.0 engine | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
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
 * Out: {rpm 0..1, idleGain, driveGain, idleRate, driveRate}, geared also {gear (from 0), shift (seconds left)} */
const { clamp01: unit } = (() => {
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
return { clamp01 };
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

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { stepGearedEngine, stepCvtEngine });
P.parts.engine = '0.49.0';
})();
