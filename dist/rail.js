/* partmoor 0.37.0 rail | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* A train, tram or coaster on its track: speed up, brake, coast, back up, stop at the end of the line, and where every car stands:
 * on two bogies it cuts the chord in a bend and pitches on a slope. Numbers only: no three.js, no drawing, no sound (`engine` has the
 * numbers for that). Where the points come from (a map, by hand) is the game's business.
 *
 * Metres, m/s, y up. `heading` 0 faces +z and turns towards +x, `pitch` is positive with the nose down (as in `drive`).
 *
 * Ported and rewritten from web/viewer.js (drive, createRoute, createCar) of https://github.com/pondahai/train_sim
 * (commit 4be6a36a4fbad5b95e253a68522c0f03d9e6e4cd):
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

const { clamp } = (() => {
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
return { clamp };
})();

const RAIL_DEFAULTS = {
  maxSpeed: 60, reverseSpeed: 25 / 3.6,   // m/s; reverseSpeed: the most the reverse button gives
  acceleration: 2, braking: 3, drag: .2,  // m/s²; reversing speeds up at half of acceleration
  loop: true,          // an open line: driving off its far end starts over at the near end
  length: 22.5,        // of one car
  spacing: 14.5,       // between the middles of its two bogies; 0 = one bogie, the car follows the track
  cars: 1, coupling: 1,   // metres between two cars
  front: .95,          // the front end of the first car is this far ahead of `distance`
  gap: .3,             // left between the train and the end of the line
  maxSeconds: .1,      // a longer frame (the tab was away) counts as this much
};

/**
 * @param points  [{x, y, z, distance, heading, start}] along the track. y 0 when left out. distance: metres along the line, counted from
 *   the points when left out. heading: worked out from the neighbours when left out. start: true = this point begins another line that is
 *   not joined to the one before (the train stops at the end of each).
 * @param opts    closed: the track is a ring, the last point leads back to the first (not together with `start`)
 * @returns {length, start, closed, lines ([from, to] distance of each), breaks (where each further line begins),
 *   at(distance, out) -> {x, y, z, heading}}
 */
function createRailPath(points, { closed = false } = {}) {
  const lines = []; let last = null;
  for (const p of points || []) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
    const y = p.y || 0, gap = !last || p.start;
    const run = gap ? 0 : Math.hypot(p.x - last.x, y - last.y, p.z - last.z);
    last = { d: Number.isFinite(p.distance) ? Math.max(p.distance, last ? last.d : p.distance) : last ? last.d + run : 0, x: p.x, y, z: p.z, heading: p.heading };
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
  const start = lines[0]?.[0].d ?? 0, end = lines.length ? lines[lines.length - 1].at(-1).d : 0, count = lines.reduce((n, l) => n + l.length, 0);
  const lineAt = distance => { let i = lines.length - 1; while (i > 0 && lines[i][0].d > distance) i--; return i; };
  const wrap = distance => start + (((distance - start) % (end - start)) + end - start) % (end - start);
  function read(line, distance, out) {
    let low = 0, high = line.length - 1;
    while (high - low > 1) { const mid = (low + high) >> 1; if (line[mid].d <= distance) low = mid; else high = mid; }
    const a = line[low], b = line[high], span = b.d - a.d, t = span > 0 ? clamp((distance - a.d) / span, 0, 1) : 0;
    out.x = a.x + t * (b.x - a.x); out.y = a.y + t * (b.y - a.y); out.z = a.z + t * (b.z - a.z);
    out.heading = Math.atan2(a.fx + t * (b.fx - a.fx), a.fz + t * (b.fz - a.fz));
    return out;
  }
  function at(distance, out = {}) {
    if (!lines.length) return Object.assign(out, { x: 0, y: 0, z: 0, heading: 0 });
    const d = ring ? wrap(distance) : distance;
    return read(lines[lineAt(d)], d, out);
  }
  return {
    closed: ring, start, length: count > 1 ? end - start : 0, lines: lines.map(l => [l[0].d, l[l.length - 1].d]), breaks: lines.slice(1).map(l => l[0].d), at,
    /** As `at`, but stays on the line `near` is on and runs straight on past its ends */
    along(distance, near, out = {}) {
      if (ring || !lines.length) return at(distance, out);
      const line = lines[lineAt(near)], inside = clamp(distance, line[0].d, line[line.length - 1].d);
      read(line, inside, out);
      out.x += Math.sin(out.heading) * (distance - inside); out.z += Math.cos(out.heading) * (distance - inside);
      return out;
    },
  };
}

/** Which line `distance` is on, and the distances between which the whole train is on its rails */
function room(path, distance, o) {
  let i = path.lines.length - 1; while (i > 0 && path.lines[i][0] > distance) i--;
  const span = k => {
    const [from, to] = path.lines[k], low = from + o.cars * o.length + (o.cars - 1) * o.coupling - o.front + o.gap, high = to - o.front - o.gap;
    return low < high ? [low, high] : [from + .01, to - .01];   // a line shorter than the train: no limit
  };
  return { i, lines: path.lines.length, span };
}

/** state = {distance (metres along the line), speed (m/s, under 0 reversing), held (stopped at the end of a line: let go and press again)} */
function createRailState({ distance = 0, speed = 0 } = {}) {
  return { distance, speed, held: false, leaving: 0 };
}

/** Where a train put down at `distance` (a jump to a station) has to stand to be on its rails */
function fitRail(path, distance, spec = {}) {
  const o = { ...RAIL_DEFAULTS, ...spec };
  if (path.closed || !(path.length > 0)) return path.closed ? distance : path.start;
  const { i, span } = room(path, distance, o);
  return clamp(distance, ...span(i));
}

/** One frame. input = {go, brake, reverse}. Changes `state` and returns it */
function stepRail(state, input, path, spec = {}, seconds = 0) {
  const o = { ...RAIL_DEFAULTS, ...spec }, dt = seconds > 0 ? Math.min(seconds, o.maxSeconds) : 0;
  if (state.held) {
    if (input.go || input.reverse) { state.speed = 0; return state; }
    state.held = false;
  }
  const from = state.distance, reversing = input.reverse && !input.go && !input.brake;
  if (input.go) state.speed += o.acceleration * dt;
  else if (reversing && state.speed <= 0 && state.speed >= -o.reverseSpeed) state.speed = Math.max(-o.reverseSpeed, state.speed - o.acceleration / 2 * dt);
  else {
    const less = (input.brake || reversing && state.speed > 0 ? o.braking : o.drag) * dt;
    state.speed = Math.sign(state.speed) * Math.max(0, Math.abs(state.speed) - less);
  }
  state.speed = clamp(state.speed, -o.maxSpeed, o.maxSpeed);
  state.distance += state.speed * dt;
  if (!(path.length > 0)) { state.distance = path.start; state.speed = 0; return state; }
  if (path.closed) {
    state.distance = path.start + (((state.distance - path.start) % path.length) + path.length) % path.length;
    return state;
  }
  const { i, lines, span } = room(path, from, o), [low, high] = span(i), way = Math.sign(state.speed);
  if (!way || (way > 0 ? state.distance < high : state.distance > low)) { if (way) state.leaving = 0; return state; }
  const next = i + way, exists = next >= 0 && next < lines;
  if (way > 0 && !exists && o.loop) state.distance = span(0)[0];
  else if (exists && state.leaving === way) { state.distance = span(next)[way > 0 ? 0 : 1]; state.leaving = 0; }
  else { state.distance = way > 0 ? high : low; state.speed = 0; state.held = exists; state.leaving = way; }
  return state;
}

/**
 * Where car number `car` (0 = first) stands when the train is at `distance`: {x, y, z (middle of the car, at the height of the path),
 * heading, pitch}. In three.js: mesh.position.set(x, y + rail height, z); mesh.rotation.set(pitch, heading, 0, 'YXZ').
 */
function placeRail(path, distance, spec = {}, car = 0, out = {}) {
  const o = { ...RAIL_DEFAULTS, ...spec }, reach = o.spacing / 2 || 3;
  const middle = distance + o.front - o.length / 2 - car * (o.length + o.coupling);
  const a = path.along(middle + reach, distance), b = path.along(middle - reach, distance), dx = a.x - b.x, dz = a.z - b.z;
  const pitch = 0 - Math.atan2(a.y - b.y, Math.hypot(dx, dz));
  if (o.spacing) {
    out.x = (a.x + b.x) / 2; out.y = (a.y + b.y) / 2; out.z = (a.z + b.z) / 2;
    out.heading = dx || dz ? Math.atan2(dx, dz) : a.heading;
  } else path.along(middle, distance, out);
  out.pitch = pitch;
  return out;
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { RAIL_DEFAULTS, createRailPath, createRailState, fitRail, stepRail, placeRail });
P.parts.rail = '0.37.0';
})();
