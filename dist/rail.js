/* partmoor 0.39.0 rail | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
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

const { drive, createRoute, createCar, motorNote, TRAM, RAIL_HEIGHT } = (() => {
/* Cut by scripts/build.mjs from vendor/train_sim/viewer.js, do not edit. https://github.com/pondahai/train_sim at 4be6a36a4fbad5b95e253a68522c0f03d9e6e4cd

MIT License

Copyright (c) 2025-2026 彭大海 (pondahai)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
const TRAM = { max: 60, accelerate: 2, brake: 3, friction: 0.2 }; // m/s、m/s²,與 tram.py 相同
const RAIL_WIDTH = 0.08, RAIL_HEIGHT = 0.15; // 軌頭寬、軌條高(公尺)
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const REVERSE_SPEED = 25 / 3.6; // 倒車按鈕的最高速度(m/s);滾輪不受此限
function drive(tram, input, length, dt, breaks, car) {
  if (tram.held) { // 停在路線終點:放開加速與倒車後再按,才駛入下一條路線
    if (input.go || input.reverse) { tram.speed = 0; return; }
    tram.held = false;
  }
  const from = tram.distance;
  const reversing = input.reverse && !input.go && !input.brake;
  if (input.go) tram.speed += TRAM.accelerate * dt;
  else if (reversing && tram.speed <= 0 && tram.speed >= -REVERSE_SPEED) {
    tram.speed = Math.max(-REVERSE_SPEED, tram.speed - TRAM.accelerate / 2 * dt);
  } else {
    const slowdown = (input.brake || reversing && tram.speed > 0 ? TRAM.brake : TRAM.friction) * dt;
    tram.speed = Math.sign(tram.speed) * Math.max(0, Math.abs(tram.speed) - slowdown);
  }
  tram.speed = clamp(tram.speed, -TRAM.max, TRAM.max);
  tram.distance += tram.speed * dt;
  if (car && length > 0) { car.drive(tram, from); return; }
  const stop = breaks.find(at => from < at - 0.02 && tram.distance >= at - 0.01 || from > at + 0.02 && tram.distance <= at + 0.01);
  if (stop !== undefined) {
    tram.distance = stop + (from < stop ? -0.01 : 0.01); tram.speed = 0; tram.held = true;
    return;
  }
  if (length <= 0 || reversing && tram.distance < 0) tram.distance = tram.speed = 0; // 按倒車退到起點就停,不繞到終點
  else if (tram.looping) tram.distance = ((tram.distance % length) + length) % length;
  else if (tram.distance < 0 || tram.distance > length) {
    tram.distance = clamp(tram.distance, 0, length);
    tram.speed = 0;
  }
}
function createRoute(meta, floats) {
  const samples = floats(meta.track.path), count = samples.length / 6;
  const angle = meta.start.angle * Math.PI / 180;
  return {
    samples, count, length: count > 1 ? meta.track.length : 0,
    at(distance, out) {
      if (count < 2) {
        out.set([...meta.start.position, Math.cos(angle), Math.sin(angle)]);
        return;
      }
      let low = 0, high = count - 1;
      while (high - low > 1) {
        const middle = (low + high) >> 1;
        if (samples[middle * 6] <= distance) low = middle; else high = middle;
      }
      const a = low * 6, b = high * 6, span = samples[b] - samples[a];
      const t = span > 0 ? clamp((distance - samples[a]) / span, 0, 1) : 0;
      for (let i = 0; i < 5; i++) out[i] = samples[a + 1 + i] + t * (samples[b + 1 + i] - samples[a + 1 + i]);
      const norm = Math.hypot(out[3], out[4]) || 1;
      out[3] /= norm; out[4] /= norm;
    },
  };
}
const CAR = {
  gap: 0.3,                      // 停在路線兩端時,車身離軌道盡頭幾公尺
  front: 0.95, eye: 1.45,        // 車頭端在列車里程前方幾公尺(與 sound_system.py 相同)、視點離車頭端
  desk: [0.35, 0.95], deskWidth: 1.35, brow: 0.4, // 駕駛台的前後位置、寬度、頂面比視點低多少
  deck: [0x9fabb5, 0x96a2ad], beam: 0x7c8893, dark: 0x3d4751, box: 0x66727e, cover: 0x84919c, console: 0x2f5d7c, seat: 0xa85f36,
};
function createCar(THREE, scene, spec, route, breaks) {
  const { length, width, floor, wheel, wheelbase, spacing, eye, left } = spec;
  const group = new THREE.Group(), color = new THREE.Color(), position = [], normal = [], colors = [];
  const add = (geometry, tint) => {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    position.push(...flat.attributes.position.array); normal.push(...flat.attributes.normal.array);
    color.set(tint);
    for (let i = 0; i < flat.attributes.position.count; i++) colors.push(color.r, color.g, color.b);
  };
  const box = (x0, x1, side, wide, low, high, tint) =>
    add(new THREE.BoxGeometry(wide, high - low, x1 - x0).translate(side, (low + high) / 2, -(x0 + x1) / 2), tint);

  const lowFloor = wheel > floor - 0.2, sill = lowFloor ? 0.16 : 0.26, plates = Math.round(length / 1.175);
  for (let i = 0; i < plates; i++) box(length * i / plates, length * (i + 1) / plates, 0, width - 0.24, floor - 0.08, floor, CAR.deck[i % 2]);
  for (const side of [-1, 1]) box(0, length, side * (width / 2 - 0.06), 0.12, floor - sill, floor, CAR.beam);
  for (const x of [0, length - 0.12]) box(x, x + 0.12, 0, width - 0.24, floor - sill, floor - 0.08, CAR.beam);
  const bogies = spacing ? [(length - spacing) / 2, (length + spacing) / 2] : [length / 2], radius = wheel / 2;
  for (const x of bogies) {
    for (const side of [-1, 1]) {
      for (const axle of [-1, 1]) add(new THREE.CylinderGeometry(radius, radius, 0.13, 24).rotateZ(Math.PI / 2).translate(side * 0.7525, radius, -(x + axle * wheelbase / 2)), CAR.dark);
      if (lowFloor) box(x - wheelbase / 2 - radius - 0.15, x + wheelbase / 2 + radius + 0.15, side * 0.7525, 0.34, floor, wheel + 0.08, CAR.cover);
      else box(x - wheelbase / 2 - 0.25, x + wheelbase / 2 + 0.25, side * 0.95, 0.12, radius - 0.08, radius + 0.08, CAR.box);
    }
    if (!lowFloor) for (const axle of [-1, 1]) box(x + axle * wheelbase / 2 - 0.07, x + axle * wheelbase / 2 + 0.07, 0, 1.4, radius - 0.07, radius + 0.07, CAR.box);
  }
  if (!lowFloor && spacing > 9) for (const [from, to] of [[0.27, 0.42], [0.46, 0.58], [0.61, 0.74]]) {
    const start = bogies[0], at = part => start + spacing * (part - 0.05);
    box(at(from), at(to), 0, width - 0.7, Math.max(0.3, floor - sill - 0.5), floor - sill, CAR.box);
  }
  const base = floor + (lowFloor ? 0.25 : 0), [x0, x1] = CAR.desk, top = eye - CAR.brow, edge = top - 0.24;
  const room = Math.max(0, width / 2 - 0.06 - CAR.deskWidth / 2), middle = clamp(left * 0.85, -room, room);
  if (lowFloor) box(0.25, 2, middle, Math.min(1.8, width - 0.3), floor, base, CAR.cover);
  const profile = new THREE.Shape([[x0, base], [x0, top], [x0 + 0.22, top], [x1, edge], [x1, edge - 0.1], [x0 + 0.35, edge - 0.18], [x0 + 0.35, base]]
    .map(([x, y]) => new THREE.Vector2(-x, y)));
  add(new THREE.ExtrudeGeometry(profile, { depth: CAR.deskWidth, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(middle + CAR.deskWidth / 2, 0, 0), CAR.console);
  const seat = eye - 0.78;
  box(CAR.eye + 0.08, CAR.eye + 0.16, left, 0.08, base, seat - 0.09, CAR.dark);
  box(CAR.eye - 0.12, CAR.eye + 0.33, left, 0.48, seat - 0.09, seat, CAR.seat);
  box(CAR.eye + 0.27, CAR.eye + 0.36, left, 0.48, seat, seat + 0.5, CAR.seat);

  const geometry = new THREE.BufferGeometry();
  for (const [name, values] of Object.entries({ position, normal, color: colors })) geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, 3));
  const body = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, fog: false }));
  body.receiveShadow = true;
  group.add(body);

  const slope = Math.atan2(top - edge, x1 - x0 - 0.22), onPanel = part => [top + (edge - top) * part, -(x0 + 0.22 + (x1 - x0 - 0.22) * part)];
  const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 128 }), pen = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.22), new THREE.MeshBasicMaterial({ map: texture, fog: false }));
  const [screenY, screenZ] = onPanel(0.42);
  screen.position.set(middle, screenY + 0.006 * Math.cos(slope), screenZ - 0.006 * Math.sin(slope));
  screen.rotation.set(Math.PI / 2 - slope, Math.PI, 0);
  group.add(screen);
  const levers = [1, -1].map(side => {
    const lever = new THREE.Group(), [y, z] = onPanel(0.6);
    lever.add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 8).translate(0, 0.07, 0), new THREE.MeshLambertMaterial({ color: 0x20262c, fog: false })),
      new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 8).translate(0, 0.16, 0), new THREE.MeshLambertMaterial({ color: side > 0 ? 0xe7c14b : 0xc8452f, fog: false })));
    lever.position.set(middle + side * 0.45, y, z);
    group.add(lever);
    return lever;
  });
  let shown = null;
  const showSpeed = speed => {
    if (speed === shown) return;
    shown = speed;
    pen.fillStyle = '#0d1a20'; pen.fillRect(0, 0, 256, 128);
    pen.fillStyle = '#8fe3c4'; pen.textAlign = 'right'; pen.textBaseline = 'middle';
    pen.font = 'bold 92px sans-serif'; pen.fillText(speed, 168, 68);
    pen.font = '26px sans-serif'; pen.fillText('km/h', 244, 92);
    texture.needsUpdate = true;
  };

  scene.add(group);
  const limits = [0, ...breaks, route.length], a = new Float64Array(5), b = new Float64Array(5);
  const routeAt = distance => { // 所在路線的終點是 limits 的第幾個
    const found = limits.findIndex((end, i) => i > 0 && end > distance);
    return found < 0 ? limits.length - 1 : found;
  };
  const span = i => {
    const low = limits[i - 1] + length - CAR.front + CAR.gap, high = limits[i] - CAR.front - CAR.gap;
    return low < high ? [low, high] : [limits[i - 1] + 0.01, limits[i] - 0.01];
  };
  const along = (distance, near, out) => {
    const i = routeAt(near);
    const low = limits[i - 1] + 0.02, inside = clamp(distance, low, Math.max(low, limits[i] - 0.02)); // 里程是單精度,太靠近分界會取到兩條路線之間
    route.at(inside, out);
    out[0] += out[3] * (distance - inside); out[2] += out[4] * (distance - inside);
  };
  const turn = new THREE.Quaternion(), tilt = new THREE.Euler(0, 0, 0, 'YXZ');
  return {
    group,
    fit(distance) { return clamp(distance, ...span(routeAt(distance))); },
    drive(tram, from) {
      const i = routeAt(from), [low, high] = span(i), way = Math.sign(tram.speed);
      if (!way || (way > 0 ? tram.distance < high : tram.distance > low)) { if (way) tram.leaving = 0; return; }
      const next = i + way, exists = next > 0 && next < limits.length;
      if (way > 0 && !exists && tram.looping) tram.distance = span(1)[0];
      else if (exists && tram.leaving === way) { tram.distance = span(next)[way > 0 ? 0 : 1]; tram.leaving = 0; }
      else { tram.distance = way > 0 ? high : low; tram.speed = 0; tram.held = exists; tram.leaving = way; }
    },
    place(distance) {
      const center = distance + CAR.front - length / 2, reach = spacing / 2 || 3;
      along(center + reach, distance, a); along(center - reach, distance, b);
      let forwardX = a[0] - b[0], forwardZ = a[2] - b[2];
      const pitch = Math.atan2(a[1] - b[1], Math.hypot(forwardX, forwardZ));
      if (spacing) for (let i = 0; i < 3; i++) a[i] = (a[i] + b[i]) / 2;
      else { along(center, distance, a); [forwardX, forwardZ] = [a[3], a[4]]; }
      group.rotation.set(-pitch, Math.atan2(forwardX, forwardZ), 0, 'YXZ');
      group.position.set(0, 0, length / 2).applyQuaternion(group.quaternion);
      group.position.x += a[0]; group.position.y += a[1] + RAIL_HEIGHT; group.position.z += a[2];
    },
    seat(camera, view) {
      camera.position.set(left, eye, -CAR.eye).applyQuaternion(group.quaternion).add(group.position);
      camera.quaternion.copy(group.quaternion).multiply(turn.setFromEuler(tilt.set(view.pitch, view.yaw + Math.PI, 0)));
    },
    control(input, speed, dt) {
      showSpeed(Math.abs(Math.round(speed * 3.6)));
      levers.forEach((lever, i) => { lever.rotation.x += ((i ? input.brake : input.go) * 0.75 - 0.35 - lever.rotation.x) * Math.min(1, dt * 12); });
    },
  };
}
function motorNote(speed, vvvf) {
  const mode = vvvf.modes.find(([start]) => speed >= start);
  if (mode) return mode[2] + (mode[3] - mode[2]) * Math.min(1, (speed - mode[0]) / (mode[1] - mode[0]));
  return vvvf.notes[Math.min(Math.floor(speed / vvvf.step), vvvf.notes.length - 1)];
}
return { drive, createRoute, createCar, motorNote, TRAM, RAIL_HEIGHT };
})();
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

// our own numbers (those of the original when this was made): a newer version over there does not move them
const RAIL_DEFAULTS = {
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
function createRailPath(THREE, points, { closed = false } = {}) {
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
function createRailState({ distance = 0, speed = 0 } = {}) {
  return { distance, speed, held: false, leaving: 0 };
}

/** Where a train put down at `distance` (a jump to a station) has to stand to be on its rails */
function fitRail(path, distance, spec = {}) {
  const o = { ...RAIL_DEFAULTS, ...spec };
  if (path.closed || !(path.length > 0)) return path.closed ? distance : path.start;
  return path.start + carOf(path, whole(o), o).fit(distance - path.start);
}

/** One frame. input = {go, brake, reverse}. Changes `state` and returns it */
function stepRail(state, input, path, spec = {}, seconds = 0) {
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
function placeRail(path, distance, spec = {}, car = 0, out = {}) {
  const o = { ...RAIL_DEFAULTS, ...spec }, body = carOf(path, o.length, o);
  body.place(inner(path, distance) - car * (o.length + o.coupling));
  // the original's group sits at the front end of the car, on the rail head
  const { position, rotation } = body.group, half = o.length / 2, flat = Math.cos(rotation.x) * half;
  out.x = position.x - Math.sin(rotation.y) * flat; out.y = position.y - RAIL_HEIGHT + Math.sin(rotation.x) * half; out.z = position.z - Math.cos(rotation.y) * flat;
  out.heading = rotation.y; out.pitch = rotation.x;
  return out;
}

/* ---- How it sounds: three loops (rolling, motor, brakes), the motor's note, and the clack of each axle over a joint ---- */

const TRAIN_SOUND_DEFAULTS = {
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
function trainMotorNote(speed, spec = {}) {
  const { notes, step, modes } = { ...TRAIN_SOUND_DEFAULTS, ...spec };
  return motorNote(Math.abs(speed) || 0, { notes, step, modes: [...modes].sort((a, b) => b[0] - a[0]) }) ?? 0;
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

/** `axles` for a train of this size: the car spec of the functions above fits as it is. Cars further back are quieter */
function trainAxles({ length = 22.5, spacing = 14.5, wheelbase = 2.1, cars = 1, coupling = 1 } = {}) {
  const at = new Set();   // .95: the front of the train is that far ahead of `distance`, as in the original
  for (let car = 0; car < cars; car++) for (const bogie of [(length - spacing) / 2, (length + spacing) / 2]) for (const axle of [-wheelbase / 2, wheelbase / 2]) at.add(car * (length + coupling) + bogie + axle - .95);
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
Object.assign(P, { RAIL_DEFAULTS, createRailPath, createRailState, fitRail, stepRail, placeRail, TRAIN_SOUND_DEFAULTS, trainMotorNote, stepTrainSound, trainAxles, trainJoints });
P.parts.rail = '0.39.0';
})();
