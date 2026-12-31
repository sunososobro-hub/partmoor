/* partmoor 0.37.0 shoal | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* A school of fish and manta rays that swim by themselves. Every copy of one kind is drawn at once; where it is, which way it looks and how its
 * body bends are worked out on the graphics card, so a frame costs a few numbers in JavaScript and makes no rubbish. For WebGPURenderer
 * (WebGPU and its WebGL 2 fallback). The model and every number come from the game; nothing is imported here.
 *
 * How the game's model has to be made (as glTF has it): nose to +Z, back up to +Y, wings or sides along +-X, metres, the middle of the body at
 * the origin, a manta with its wings spread flat and its tail to -Z. Turned another way? Give `facing` (radians round Y).
 *
 * The swimming (path round a loop, tail beat, wing flap, banking, tail sway) is rewritten in TSL from vsFish and vsManta of Abyssal Garden
 * (https://github.com/Noniv/abyssal-garden, source/src/shaders.js), MIT License, Copyright (c) 2026 Maksymilian Dendura. Keeping clear of a
 * point is new here.
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"),
 * to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense,
 * and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above
 * copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS",
 * WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
 * CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE. */

const SHOAL_DEFAULTS = {
  count: 60,
  at: [0, 0, 0],            // middle of the loop they swim round
  range: [6, 4],            // metres from the middle, along x and z
  bob: .8,                  // metres the path rises and falls, three times a round
  spread: [5, 2, 1.5],      // size of the school: along the path, across, up and down (metres)
  speed: 1,                 // metres per second; below 0 = the other way round
  size: 1,                  // times the model
  jitter: .4,               // how much the copies differ in size (.4 = 0.8 to 1.2 times)
  wag: .12,                 // how far the tail swings, as a part of the body length
  beat: 1.8,                // tail beats per second
  flee: { radius: 2.5, regroup: 1.5 }, // metres they keep from the point given to update(), seconds to come back; false = they do not care
  between: null,            // [lowest, highest] y they stay between, for example sea bed and water surface
  facing: 0,
  seed: 1,
};

const MANTA_DEFAULTS = {
  count: 1,
  at: [0, 0, 0],
  range: [12, 9],
  bob: 1.2,                 // metres, twice a round
  spread: [0, 2, 1],
  speed: 1.2,
  size: 1,
  jitter: .2,
  flap: .36,                // how far a wing tip goes up and down, as a part of half the span
  beat: .2,                 // flaps per second
  bank: .28,                // radians it leans into the turn
  sway: .12,                // how far the tail end moves sideways, as a part of half the span
  tail: .35,                // the back part of the length that counts as tail
  rigid: 0,                 // part of half the span from the middle that does not bend: a turtle's shell (0 = a ray, soft all over)
  flee: false,
  between: null,
  facing: 0,
  seed: 1,
};

const TURN = Math.PI * 2, CLOCK = Math.PI * 20;   // the slow drifting comes round after 20 pi seconds
const fold = (v, n) => ((v % n) + n) % n;
const chance = (i, k, seed) => { let n = Math.imul(i + 1, 374761393) ^ Math.imul(k + 1, 668265263) ^ Math.imul(seed + 1, 1442695041); n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };

/** How scared they are (0..1) a moment later: up quickly while something is there, down slowly once it has gone. */
function stepScare(scare, dt, there, regroup = 1.5) {
  if (there) return scare + (1 - scare) * (1 - Math.exp(-dt * 8));
  const left = scare * Math.exp(-dt * 3 / Math.max(.01, regroup));
  return left < .001 ? 0 : left;
}

function nodeCopy(THREE, source) {
  if (source.isNodeMaterial) return source.clone();
  const Kind = THREE[String(source.type).replace(/Material$/, 'NodeMaterial')] ?? THREE.MeshStandardNodeMaterial, m = new Kind();
  for (const k in source) if (!['uuid', 'id', 'type', '_listeners'].includes(k) && !k.startsWith('is')) m[k] = source[k];
  return m;
}

function swimmers(THREE, TSL, o, manta) {
  const { Fn, float, vec3, vec4, uniform, attribute, positionGeometry, normalGeometry, normalLocal, tangentGeometry, tangentLocal, sin, cos, cross, normalize, length, clamp, max, abs, sign, pow, step, smoothstep } = TSL;
  if (!o.model) throw new Error('shoal: give a model');
  const count = Math.max(1, Math.floor(o.count));
  const meshes = [];
  if (o.model.isObject3D) { o.model.updateWorldMatrix(true, true); o.model.traverse(q => { if (q.isMesh) meshes.push({ geometry: q.geometry, material: q.material, matrix: q.matrixWorld }); }); }
  else meshes.push({ geometry: o.model.geometry, material: o.model.material, matrix: new THREE.Matrix4() });
  if (!meshes.length) throw new Error('shoal: the model has no mesh');

  // where each part of the model sits once turned to face +Z and sized, and how large the whole animal is
  const turn = new THREE.Matrix4().makeRotationY(o.facing).scale(new THREE.Vector3(o.size, o.size, o.size)), box = new THREE.Box3();
  for (const m of meshes) { m.matrix = new THREE.Matrix4().multiplyMatrices(turn, m.matrix); m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrix)); }
  const nose = box.max.z, end = box.min.z, long = Math.max(1e-3, nose - end), half = Math.max(1e-3, box.max.x, -box.min.x);
  const reach = Math.max(long, half * 2, box.max.y - box.min.y) * (1 + o.jitter / 2);

  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) for (let k = 0; k < 4; k++) seeds[i * 4 + k] = k === 3 ? i / count : chance(i, k, o.seed);
  const seedBuffer = new THREE.InstancedBufferAttribute(seeds, 4);

  const uniforms = {
    center: uniform(new THREE.Vector3(...o.at)), range: uniform(new THREE.Vector2()), spread: uniform(new THREE.Vector3(...o.spread)),
    bob: uniform(o.bob), way: uniform(1), orbit: uniform(chance(0, 7, o.seed) * TURN), clock: uniform(0), beat: uniform(0), slow: uniform(0),
    point: uniform(new THREE.Vector3()), scare: uniform(0), radius: uniform(1), low: uniform(-1e9), high: uniform(1e9),
    swing: uniform(manta ? o.flap : o.wag), bank: uniform(manta ? o.bank : 0), sway: uniform(manta ? o.sway : 0),
  };
  const u = uniforms;

  const swim = (matrix, normals, tangents) => Fn(() => {
    const seed = attribute('swimSeed', 'vec4').toVar(), up = vec3(0, 1, 0);
    const uModel = uniform(matrix), uNormal = uniform(new THREE.Matrix3().getNormalMatrix(matrix));
    const grown = seed.z.sub(.5).mul(o.jitter).add(1).toVar();
    const body = uModel.mul(vec4(positionGeometry, 1)).xyz.mul(grown).toVar();

    // place on the loop
    const radius = u.range.x.add(u.range.y).mul(.5);
    const angle = u.orbit.add(manta ? seed.w.mul(TURN).add(seed.x.sub(.5).mul(.6)) : seed.x.sub(.5).mul(u.spread.x).div(radius)).toVar();
    const times = manta ? 2 : 3, lift = angle.mul(times).add(manta ? seed.y.mul(TURN) : float(chance(1, 7, o.seed) * TURN)).toVar();
    const place = u.center.add(vec3(cos(angle).mul(u.range.x), sin(lift).mul(u.bob), sin(angle).mul(u.range.y))).toVar();
    const forward = normalize(vec3(sin(angle).mul(u.range.x).negate(), cos(lift).mul(u.bob).mul(times), cos(angle).mul(u.range.y)).mul(u.way)).toVar();
    const side = normalize(cross(up, forward)).toVar(), back = cross(forward, side).toVar();
    // each has its own place in the school and drifts a little about it
    const across = seed.y.sub(.5).mul(u.spread.y).add(sin(u.clock.mul(.6).add(seed.x.mul(40))).mul(u.spread.y).mul(.1));
    const over = seed.z.sub(.5).mul(u.spread.z).add(cos(u.clock.mul(.5).add(seed.x.mul(31))).mul(u.spread.z).mul(.1));
    place.addAssign(side.mul(across).add(back.mul(over)));

    // keep clear of the point: at least three quarters of the radius, and nothing moves at its edge
    const off = place.sub(u.point).add(seed.xyz.sub(.5).mul(.02)).toVar(), far = length(off).max(1e-4).toVar();
    const near = clamp(far.div(u.radius).oneMinus(), 0, 1).toVar(), fright = near.mul(u.scare).toVar();
    place.addAssign(off.div(far).mul(near.mul(near).mul(u.radius).mul(u.scare)));
    place.y.assign(clamp(place.y, u.low, u.high));
    // and turn tail on it
    const away = normalize(off.mul(vec3(1, .3, 1)));
    forward.assign(normalize(forward.add(away.mul(fright.mul(2.5))).add(side.mul(.001))));
    side.assign(normalize(cross(up, forward)));
    back.assign(cross(forward, side));

    let normal = normals ? normalize(uNormal.mul(normalGeometry)).toVar() : vec3(0, 1, 0);
    if (manta) {
      const lean = u.bank.mul(u.way), s = side.mul(cos(lean)).add(back.mul(sin(lean))).toVar(), b = back.mul(cos(lean)).sub(side.mul(sin(lean))).toVar();
      side.assign(s); back.assign(b);
      // a wave that runs from the middle out to the tips
      const span = float(half).mul(grown).toVar(), out = body.x.div(span).toVar(), reachOut = clamp(abs(out).sub(o.rigid).div(1 - o.rigid), 1e-4, 1).toVar();
      const phase = u.beat.add(seed.x.mul(5)).sub(reachOut.mul(1.2)).toVar();
      body.y.addAssign(pow(reachOut, 1.6).mul(sin(phase)).sub(sin(u.beat.add(seed.x.mul(5))).mul(.28)).mul(u.swing).mul(span));
      const slope = pow(reachOut, .6).mul(1.6).mul(sin(phase)).sub(pow(reachOut, 1.6).mul(1.2).mul(cos(phase))).mul(u.swing).mul(sign(out)).mul(step(o.rigid, abs(out))).div(1 - o.rigid);
      normal = vec3(normal.x.sub(normal.y.mul(slope)), normal.y, normal.z);
      const along = body.z.sub(float(end).mul(grown)).div(float(long).mul(grown));
      const tail = clamp(along.div(o.tail), 0, 1).oneMinus().mul(smoothstep(.04, .14, abs(out)).oneMinus());
      body.x.addAssign(tail.mul(u.sway).mul(span).mul(sin(u.slow.sub(along.mul(4)))));
    } else {
      // still at the head, more and more towards the tail; the wave runs backwards
      const size = float(long).mul(grown).toVar(), along = clamp(body.z.sub(float(end).mul(grown)).div(size), 0, 1).toVar(), PIVOT = .7;
      const part = max(along.oneMinus().sub(1 - PIVOT), 0).div(PIVOT).toVar();
      const phase = u.beat.add(seed.x.mul(40)).add(along.mul(4)).toVar(), swing = u.swing.mul(size).mul(fright.add(1)).toVar();
      body.x.addAssign(swing.mul(part).mul(sin(phase)));
      const slope = swing.mul(sin(phase).mul(step(along, PIVOT)).div(-PIVOT).add(part.mul(cos(phase)).mul(4))).div(size);
      normal = vec3(normal.x, normal.y, normal.z.sub(normal.x.mul(slope)));
    }
    const out = v => side.mul(v.x).add(back.mul(v.y)).add(forward.mul(v.z));
    if (normals) normalLocal.assign(normalize(out(normal)));
    if (tangents) tangentLocal.assign(normalize(out(uNormal.mul(tangentGeometry.xyz))));
    return place.add(out(body));
  })();

  const object = new THREE.Group(), owned = [];
  object.name = manta ? 'manta' : 'shoal';
  const sphere = new THREE.Sphere();
  for (const m of meshes) {
    const geometry = new THREE.InstancedBufferGeometry(), from = m.geometry;
    for (const name in from.attributes) geometry.setAttribute(name, from.attributes[name]);
    geometry.setIndex(from.index);
    for (const g of from.groups) geometry.addGroup(g.start, g.count, g.materialIndex);
    geometry.setDrawRange(from.drawRange.start, from.drawRange.count);
    geometry.setAttribute('swimSeed', seedBuffer);
    geometry.instanceCount = count;
    geometry.boundingSphere = sphere;
    const material = [m.material].flat().map(source => {
      const copy = nodeCopy(THREE, source);
      copy.positionNode = swim(m.matrix, !!from.attributes.normal, !!from.attributes.tangent);
      return copy;
    });
    const mesh = new THREE.Mesh(geometry, Array.isArray(m.material) ? material : material[0]);
    object.add(mesh); owned.push(mesh);
  }

  const here = new THREE.Vector3();
  let scare = 0, radius = 1, beat = o.beat, speed = o.speed;
  const apply = () => {
    const rx = Math.max(.1, o.range[0]), rz = Math.max(.1, o.range[1]);
    u.range.value.set(rx, rz); u.center.value.set(...o.at); u.spread.value.set(...o.spread); u.bob.value = o.bob;
    speed = o.speed; beat = o.beat; u.way.value = speed < 0 ? -1 : 1;
    u.swing.value = manta ? o.flap : o.wag; if (manta) { u.bank.value = o.bank; u.sway.value = o.sway; }
    radius = o.flee ? o.flee.radius ?? 2.5 : 0; u.radius.value = Math.max(1e-3, radius);
    u.low.value = o.between?.[0] ?? -1e9; u.high.value = o.between?.[1] ?? 1e9;
    sphere.center.set(...o.at);
    sphere.radius = Math.max(rx, rz) + Math.hypot(...o.spread) + Math.abs(o.bob) + radius + reach;
  };
  apply();

  return {
    object, uniforms, capacity: count,
    /** Every frame. `point` = {x, y, z} in the world (the player), or nothing when there is nobody to keep clear of. */
    update(dt, point) {
      const there = !!point && radius > 0;
      if (there) { here.set(point.x, point.y, point.z); object.worldToLocal(here); u.point.value.copy(here); }
      scare = stepScare(scare, dt, there, o.flee?.regroup); u.scare.value = scare;
      const mean = (u.range.value.x + u.range.value.y) / 2;
      u.orbit.value = fold(u.orbit.value + dt * speed / mean, TURN);
      u.clock.value = fold(u.clock.value + dt, CLOCK);
      u.beat.value = fold(u.beat.value + dt * beat * TURN, TURN);
      u.slow.value = fold(u.slow.value + dt * beat * TURN * .64, TURN);
    },
    /** Change numbers while it runs: at, range, bob, spread, speed, beat, wag or flap, bank, sway, flee, between. */
    set(changes) { Object.assign(o, changes); apply(); },
    /** Draw only the first n (a weak phone). */
    setCount(n) { for (const m of owned) m.geometry.instanceCount = Math.max(0, Math.min(count, Math.floor(n))); },
    /** Frees what was made here. The game's model and pictures stay its own. */
    dispose() { object.removeFromParent(); for (const m of owned) { m.geometry.dispose(); for (const x of [m.material].flat()) x.dispose(); } },
  };
}

/**
 * One kind of fish: all of them in one drawing call for each mesh of the model (a fish should be one mesh).
 * @param {object} THREE  the game's own three.js (three/webgpu, r180 or newer)
 * @param {object} TSL    three/tsl
 * @param {object} o      SHOAL_DEFAULTS plus model = a Mesh, a loaded scene, or {geometry, material}
 * @returns {{object, uniforms, capacity, update(dt, point), set(changes), setCount(n), dispose()}}
 */
function createShoal(THREE, TSL, o = {}) {
  return swimmers(THREE, TSL, { ...SHOAL_DEFAULTS, ...o, flee: o.flee === false ? false : { ...SHOAL_DEFAULTS.flee, ...o.flee } }, false);
}

/** Manta rays (or any ray): the same, with flapping wings. @param {object} o  MANTA_DEFAULTS plus model */
function createManta(THREE, TSL, o = {}) {
  return swimmers(THREE, TSL, { ...MANTA_DEFAULTS, ...o, flee: o.flee ? { ...SHOAL_DEFAULTS.flee, ...o.flee } : false }, true);
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { SHOAL_DEFAULTS, MANTA_DEFAULTS, stepScare, createShoal, createManta });
P.parts.shoal = '0.37.0';
})();
