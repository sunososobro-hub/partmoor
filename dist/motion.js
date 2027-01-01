/* partmoor 0.43.0 motion | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* People that move like people, for bodies with bones: standing, walking and running go over into each other by the speed the body really has, feet
 * stay where they were put down, chest, arms and head follow a little later than the hips, everybody walks and stands a little differently.
 * No three.js: numbers in, twelve numbers per bone out, for any renderer (docs/people.md shows the few lines a shader needs). Made for the bodies of
 * `people` and the motions of the model library (people_moves.glb, people_clips.glb); other bodies work if the bones have the same names, legs
 * that bend forward, and no turns at rest. Metres, +y up, facing +z. `turn` = atan2(dx, dz) of where somebody faces. */
const { clamp, smooth01: smooth } = (() => {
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
return { clamp, smooth01 };
})();

const LEGS = [['Thigh.L', 'Shin.L', 'Foot.L'], ['Thigh.R', 'Shin.R', 'Foot.R']];
const LEG_BONES = new Set(['Root', ...LEGS.flat()]);
const TAU = Math.PI * 2, near = a => a - TAU * Math.round(a / TAU);

// ---- quaternions in flat arrays: target array, target place, ...
function mul(o, i, a, j, b, k) {
  const ax = a[j], ay = a[j + 1], az = a[j + 2], aw = a[j + 3], bx = b[k], by = b[k + 1], bz = b[k + 2], bw = b[k + 3];
  o[i] = aw * bx + ax * bw + ay * bz - az * by; o[i + 1] = aw * by - ax * bz + ay * bw + az * bx; o[i + 2] = aw * bz + ax * by - ay * bx + az * bw; o[i + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
function rotate(o, i, q, j, x, y, z) {
  const a = q[j], b = q[j + 1], c = q[j + 2], w = q[j + 3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  o[i] = x + w * tx + b * tz - c * ty; o[i + 1] = y + w * ty + c * tx - a * tz; o[i + 2] = z + w * tz + a * ty - b * tx;
}
function unit(q, i) { const l = 1 / (Math.hypot(q[i], q[i + 1], q[i + 2], q[i + 3]) || 1); q[i] *= l; q[i + 1] *= l; q[i + 2] *= l; q[i + 3] *= l; }
/** turn about y, then x, then z */
function euler(o, i, x, y, z) {
  const a = Math.sin(x / 2), b = Math.cos(x / 2), c = Math.sin(y / 2), d = Math.cos(y / 2), e = Math.sin(z / 2), f = Math.cos(z / 2);
  o[i] = d * a * f + c * b * e; o[i + 1] = c * b * f - d * a * e; o[i + 2] = d * b * e - c * a * f; o[i + 3] = d * b * f + c * a * e;
}
/** the smallest turn that takes direction a to direction b */
function between(o, ax, ay, az, bx, by, bz) {
  const l = Math.sqrt((ax * ax + ay * ay + az * az) * (bx * bx + by * by + bz * bz)) || 1; o[0] = ay * bz - az * by; o[1] = az * bx - ax * bz; o[2] = ax * by - ay * bx; o[3] = l + ax * bx + ay * by + az * bz; unit(o, 0);
}

/**
 * The motions in a GLB file. @returns {name: {name, seconds, metres, frames, turn: {bone: quaternions}, move: root offsets}}
 * `metres` = how far one round goes; 0 when the file does not say (it is then measured from the feet)
 */
function readMotions(buffer, fps = 30) {
  const view = new DataView(buffer), length = view.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, length))), out = {};
  const read = i => { const a = json.accessors[i], v = json.bufferViews[a.bufferView], n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type], at = 28 + length + (v.byteOffset ?? 0) + (a.byteOffset ?? 0); if (a.componentType !== 5126) throw new Error('motion: only float tracks'); return Float32Array.from({ length: a.count * n }, (_, k) => view.getFloat32(at + k * 4, true)); };
  for (const a of json.animations ?? []) {
    const tracks = a.channels.map(c => { const s = a.samplers[c.sampler]; return { bone: json.nodes[c.target.node].name, path: c.target.path, t: read(s.input), v: read(s.output) }; });
    const seconds = Math.max(...tracks.map(k => k.t[k.t.length - 1])), frames = Math.max(2, Math.round(seconds * fps)), clip = { name: a.name, seconds, metres: a.extras?.metres ?? 0, frames, turn: {}, move: new Float32Array((frames + 1) * 3) };
    for (const { bone, path, t, v } of tracks) {
      const size = path === 'rotation' ? 4 : 3; if (path === 'scale' || (size === 3 && bone !== 'Root')) continue;
      const to = size === 4 ? clip.turn[bone] = new Float32Array((frames + 1) * 4) : clip.move;
      for (let f = 0, k = 0; f <= frames; f++) {
        const now = f / frames * seconds; while (k < t.length - 2 && t[k + 1] < now) k++;
        const n = Math.min(k + 1, t.length - 1), u = n > k ? clamp((now - t[k]) / (t[n] - t[k]), 0, 1) : 0; let sign = 1;
        if (size === 4) { let d = 0; for (let c = 0; c < 4; c++) d += v[k * 4 + c] * v[n * 4 + c]; sign = d < 0 ? -1 : 1; }
        for (let c = 0; c < size; c++) to[f * size + c] = v[k * size + c] * (1 - u) + v[n * size + c] * sign * u;
        if (size === 4) unit(to, f * 4);
      }
    }
    out[a.name] = clip;
  }
  return out;
}

/** The same number is always the same person */
function manners(seed) {
  let s = Math.imul(seed + 11, 2654435761); const r = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, about = (a, b) => a + (b - a) * (r() + r()) / 2;
  return { stride: about(.84, 1), pace: about(.8, 1.2), arms: about(.6, 1.35), armsOut: about(-.035, .07), bend: about(-.05, .11), side: about(-.035, .035), head: about(-.05, .12), tilt: about(-.06, .06), toes: about(-.05, .14), wide: about(-.02, .035), uneven: about(-.16, .16), still: r(), start: r(), wait: Math.floor(r() * 12) };
}

const spring = (s, k, to, rate, damp, dt) => { s[k + 1] += ((to - s[k]) * rate * rate - 2 * damp * rate * s[k + 1]) * dt; s[k] += s[k + 1] * dt; };

/**
 * @param {object} o
 *   motions  from readMotions(); several files: {...a, ...b}
 *   styles   {name: {still: [motion, ...], moves: [motion, ...] slow to fast}}. Everybody keeps one of the still ones
 *   near     how many of the nearest get the full treatment (feet that stay put, bent to the ground); may be changed any time
 *   reach    metres: only within this distance
 *   middle   metres: up to here bones move every 2nd frame, further away every 3rd; people take turns
 * @returns motion = {body(bones), person(body, options), update(people, dt, eye), near}
 *   body(bones)   bones of people.make(): [{name, parent, at, position}], parents first. One for everybody of that build
 *   person(body, {style, seed}) -> man. The game sets, whenever it likes:
 *     x, y, z (feet), turn, scale (map units per metre x height), slopeX, slopeZ (how much the ground rises per unit), look: {x, y, z} or null, carry: {L, R} (0..1: a bag in that hand)
 *     and reads `man.bones`: per bone 3 rows of 4 numbers; point in the world = rows * (x, y, z, 1) of the resting body + (man.x, man.y, man.z)
 *   man.play(name, {from, to, hold, fade, legs, speed})   once over everything else: a bite, a fall. `hold` stays in the last moment; legs: false keeps walking
 *   man.stop(fade)   lets go of what play() holds
 *   man.hand(side, out)   where that hand is in the world -> {x, y, z}
 *   update(people, dt, eye {x, y, z})   once per frame, for those who may be seen
 */
function createMotion({ motions, styles, near: most = 8, reach = 16, middle = 32 }) {
  const need = n => { if (!motions[n]) throw new Error('motion: no motion ' + n); return motions[n]; };
  const sets = Object.fromEntries(Object.entries(styles).map(([k, s]) => [k, { still: s.still.map(need), moves: s.moves.map(need) }]));

  /** How a motion's feet meet the ground, on this body: which one stands when, and how far a round goes */
  function measure(body, clip, still) {
    const { frames, seconds } = clip, stand = [new Float32Array(frames + 1).fill(1), new Float32Array(frames + 1).fill(1)]; if (still) return { stand, metres: 0 };
    const q = new Float32Array(body.count * 4), w = new Float32Array(body.count * 4), p = new Float32Array(body.count * 3), pt = new Float32Array(3), z = [[], []], y = [[], []]; let floor = Infinity;
    for (let f = 0; f <= frames; f++) {
      for (let b = 0; b < body.count; b++) { const t = body.tracks.get(clip)[b]; if (t) for (let c = 0; c < 4; c++) q[b * 4 + c] = t[f * 4 + c]; else { q[b * 4] = q[b * 4 + 1] = q[b * 4 + 2] = 0; q[b * 4 + 3] = 1; } }
      forward(body, q, clip.move[f * 3], clip.move[f * 3 + 1], clip.move[f * 3 + 2], w, p);
      for (const s of [0, 1]) { const a = body.legs[s][2]; let low = Infinity, at = 0; for (const e of body.sole[s]) { rotate(pt, 0, w, a * 4, e[0], e[1], e[2]); if (p[a * 3 + 1] + pt[1] < low) low = p[a * 3 + 1] + pt[1]; at += (p[a * 3 + 2] + pt[2]) / 2; } z[s].push(at); y[s].push(low); floor = Math.min(floor, low); }
    }
    const back = (s, f) => { const a = f ? f - 1 : 0, b = f < frames ? f + 1 : frames; return -(z[s][b] - z[s][a]) / ((b - a) / frames * seconds); };
    let speed = clip.metres / seconds; if (!speed) { const list = []; for (const s of [0, 1]) for (let f = 0; f <= frames; f++) if (y[s][f] < floor + .04 && back(s, f) > .1) list.push(back(s, f)); list.sort((a, b) => a - b); speed = list[Math.floor(list.length * .6)] || .5; }
    for (const s of [0, 1]) for (let f = 0; f <= frames; f++) stand[s][f] = y[s][f] < floor + .045 && back(s, f) > speed * .45 ? 1 : 0;
    return { stand, metres: speed * seconds };
  }

  function body(bones) {
    const index = new Map(bones.map((b, i) => [b.name, i])), at = n => { const i = index.get(n); if (i === undefined) throw new Error('motion: no bone ' + n); return i; };
    const o = { count: bones.length, bones, parent: bones.map(b => b.parent), at: Float32Array.from(bones.flatMap(b => b.at)), step: Float32Array.from(bones.flatMap(b => b.position)), index, legs: LEGS.map(l => l.map(at)), chest: at('Chest'), head: at('Head'), arms: [at('UpperArm.L'), at('UpperArm.R')], elbows: [at('Forearm.L'), at('Forearm.R')], hands: [at('Grip.L'), at('Grip.R')], isLeg: bones.map(b => LEG_BONES.has(b.name)), tracks: new Map(), mean: new Map(), feet: new Map() };
    // heel and ball under the ankle
    o.sole = o.legs.map(l => { const h = bones[l[2]].at[1]; return [[0, -h, -h * .8], [0, -h, h * 1.7]]; });
    o.size = bones[o.legs[0][0]].at[1];
    for (const c of Object.values(motions)) {
      o.tracks.set(c, bones.map(b => c.turn[b.name] ?? null));
      o.mean.set(c, bones.map(b => { const t = c.turn[b.name]; if (!t) return null; const m = new Float32Array(4); for (let f = 0; f < c.frames; f++) { const s = t[f * 4] * t[0] + t[f * 4 + 1] * t[1] + t[f * 4 + 2] * t[2] + t[f * 4 + 3] * t[3] < 0 ? -1 : 1; for (let k = 0; k < 4; k++) m[k] += t[f * 4 + k] * s; } unit(m, 0); return m; }));
    }
    for (const still of [false, true]) for (const s of Object.values(sets)) for (const c of still ? s.still : s.moves) if (!o.feet.has(c)) o.feet.set(c, measure(o, c, still));   // moving first: a motion used both ways must keep how far it goes
    return o;
  }

  function forward(b, q, x, y, z, w, p) {
    for (let i = 0; i < b.count; i++) {
      const a = b.parent[i];
      if (a < 0) { for (let c = 0; c < 4; c++) w[i * 4 + c] = q[i * 4 + c]; p[i * 3] = b.step[i * 3] + x; p[i * 3 + 1] = b.step[i * 3 + 1] + y; p[i * 3 + 2] = b.step[i * 3 + 2] + z; }
      else { mul(w, i * 4, w, a * 4, q, i * 4); rotate(p, i * 3, w, a * 4, b.step[i * 3], b.step[i * 3 + 1], b.step[i * 3 + 2]); p[i * 3] += p[a * 3]; p[i * 3 + 1] += p[a * 3 + 1]; p[i * 3 + 2] += p[a * 3 + 2]; }
    }
  }

  // working room, shared: people are worked out one after the other
  const Q = new Float32Array(256), W = new Float32Array(256), P = new Float32Array(192), one = new Float32Array(4), two = new Float32Array(4), v = new Float32Array(3), add = new Float32Array(4);

  /** adds a share of a motion's moment to the pose in Q; `only` = 1 body without the legs */
  function mix(m, clip, phase, share, root, swing) {
    const b = m.body, tracks = b.tracks.get(clip), means = b.mean.get(clip), f = clamp(phase, 0, 1) * clip.frames, i = Math.min(clip.frames - 1, Math.floor(f)), u = f - i;
    for (let k = 0; k < b.count; k++) {
      const t = tracks[k], o = k * 4; if (!t) { Q[o + 3] += Q[o + 3] < 0 ? -share : share; continue; }
      let x = t[i * 4] * (1 - u) + t[i * 4 + 4] * u, y = t[i * 4 + 1] * (1 - u) + t[i * 4 + 5] * u, z = t[i * 4 + 2] * (1 - u) + t[i * 4 + 6] * u, w = t[i * 4 + 3] * (1 - u) + t[i * 4 + 7] * u;
      const side = swing ? b.arms.indexOf(k) + b.elbows.indexOf(k) + 1 : -1;   // arms swing more or less wide around the middle of their swing
      if (side >= 0) { const a = swing[side], c = means[k], s = c[0] * x + c[1] * y + c[2] * z + c[3] * w < 0 ? -1 : 1; x = c[0] * s * (1 - a) + x * a; y = c[1] * s * (1 - a) + y * a; z = c[2] * s * (1 - a) + z * a; w = c[3] * s * (1 - a) + w * a; const l = Math.hypot(x, y, z, w); x /= l; y /= l; z /= l; w /= l; }
      const s = Q[o] * x + Q[o + 1] * y + Q[o + 2] * z + Q[o + 3] * w < 0 ? -share : share; Q[o] += x * s; Q[o + 1] += y * s; Q[o + 2] += z * s; Q[o + 3] += w * s;
    }
    for (let c = 0; c < 3; c++) root[c] += (clip.move[i * 3 + c] * (1 - u) + clip.move[i * 3 + 3 + c] * u) * share;
  }
  const extra = (bone, x, y, z) => { euler(add, 0, x, y, z); mul(Q, bone * 4, Q, bone * 4, add, 0); };

  function person(b, { style = Object.keys(sets)[0], seed = 0 } = {}) {
    const set = sets[style]; if (!set) throw new Error('motion: no style ' + style); const own = manners(seed);
    const m = {
      x: 0, y: 0, z: 0, turn: 0, scale: 1, slopeX: 0, slopeZ: 0, look: null, carry: { L: 0, R: 0 }, bones: new Float32Array(b.count * 12), speed: 0, detail: 0, body: b, own, set, ready: false,
      yaw: 0, phase: own.start, idle: own.start * 7 % 1, go: 0, vx: 0, vz: 0, forward: 0, last: null, shove: [0, 0], owed: 0, wait: own.wait, drop: 0, short: 0, once: null, fine: 0,
      still: set.still[Math.floor(own.still * set.still.length)], s: new Float32Array(20), feet: [0, 1].map(() => ({ down: false, x: 0, z: 0, turn: 0, sole: 0, ox: 0, oz: 0, ot: 0, t: 1, long: .2, high: 0, c: 1 })),
      play(name, { from = 0, to = 1, hold = false, fade = .15, legs = true, speed = 1 } = {}) { const c = need(name); m.once = { c, t: from * c.seconds, to: to * c.seconds, hold, fade, legs, speed, w: 0, leaving: false }; },
      stop(fade) { if (m.once) { m.once.leaving = true; if (fade !== undefined) m.once.fade = fade; } },
      get playing() { return m.once?.c.name ?? null; },
      hand(side, out = {}) { const h = b.hands[side === 'L' ? 0 : 1], k = h * 12, a = b.at[h * 3], c = b.at[h * 3 + 1], d = b.at[h * 3 + 2], B = m.bones; out.x = m.x + B[k] * a + B[k + 1] * c + B[k + 2] * d + B[k + 3]; out.y = m.y + B[k + 4] * a + B[k + 5] * c + B[k + 6] * d + B[k + 7]; out.z = m.z + B[k + 8] * a + B[k + 9] * c + B[k + 10] * d + B[k + 11]; return out; },
    };
    return m;
  }

  function step(m, dt) {
    const b = m.body, own = m.own, S = m.s, { scale } = m, fresh = !m.ready; m.ready = true;
    // ---- how does the body really move
    if (fresh) { m.last = { x: m.x, z: m.z }; m.yaw = S[0] = S[2] = m.turn; for (const f of m.feet) { f.down = false; f.t = 1; f.ox = f.oz = f.ot = 0; } }
    let dx = (m.x - m.last.x) / scale, dz = (m.z - m.last.z) / scale; m.last.x = m.x; m.last.z = m.z; const jump = Math.hypot(dx, dz);
    if (jump > 2.5) { dx = dz = 0; m.shove[0] = m.shove[1] = 0; for (const f of m.feet) { f.down = false; f.t = 1; f.ox = f.oz = f.ot = 0; } }   // put somewhere else
    else if (jump > .25 && jump > dt * 12) { m.shove[0] -= dx; m.shove[1] -= dz; const f = dx * Math.sin(m.yaw) + dz * Math.cos(m.yaw); S[5] += clamp(f * 9, -5, 5); S[9] -= clamp(f * 12, -7, 7); dx = dz = 0; }   // pushed: slides there, the chest gives way
    const calm = Math.exp(-dt * 8), ease = 1 - Math.exp(-dt * 11); m.shove[0] *= calm; m.shove[1] *= calm;
    if (dt > 0) { m.vx += (dx / dt - m.vx) * ease; m.vz += (dz / dt - m.vz) * ease; }
    const speed = m.speed = Math.hypot(m.vx, m.vz), off = near(m.turn - m.yaw), was = m.yaw;
    // hips turn at once but not in an instant, shoulders come after them, arms after the shoulders
    m.yaw += clamp(off * (1 - Math.exp(-dt * 7)), -dt * 5.5, dt * 5.5); const spin = dt > 0 ? near(m.yaw - was) / dt : 0;
    if (Math.abs(m.yaw) > 100) { const t = TAU * Math.round(m.yaw / TAU); m.yaw -= t; S[0] -= t; S[2] -= t; for (const f of m.feet) f.turn -= t; }
    const forth = m.vx * Math.sin(m.yaw) + m.vz * Math.cos(m.yaw), push = dt > 0 && !fresh ? clamp((forth - m.forward) / dt, -9, 9) : 0; m.forward = forth;
    for (let left = Math.min(dt, .12); left > 1e-6; left -= 1 / 60) {
      const h = Math.min(left, 1 / 60);
      spring(S, 0, m.yaw, 9.5, .72, h); spring(S, 2, S[0], 7.5, .45, h);           // shoulders, arms: where they face
      spring(S, 4, clamp(push * .028, -.16, .2), 9, .5, h); spring(S, 6, clamp(-spin * speed * .035, -.16, .16), 8, .7, h);   // leaning into starting, stopping and curves
      spring(S, 8, clamp(push * .055, -.4, .4), 7, .28, h);                          // arms hang like pendulums
    }
    S[0] = m.yaw + clamp(S[0] - m.yaw, -.7, .7); S[2] = S[0] + clamp(S[2] - S[0], -.8, .8);
    // ---- which motions, how much of each
    const moves = m.set.moves, slow = b.feet.get(moves[0]).metres / moves[0].seconds, want = speed < .06 ? 0 : clamp(Math.sqrt(speed / slow), .25, 1) * own.stride ** (speed < slow * 1.3 ? 1 : 0); m.go += (want - m.go) * (1 - Math.exp(-dt * (want > m.go ? 9 : 6))); if (m.go < .004) m.go = 0;
    let i = 0, u = 0; for (; i < moves.length - 1; i++) { const a = b.feet.get(moves[i]).metres / moves[i].seconds, c = b.feet.get(moves[i + 1]).metres / moves[i + 1].seconds; u = smooth((speed - a * 1.35) / (c * .82 - a * 1.35)); if (u < 1) break; } if (i === moves.length - 1) u = 0;
    const A = moves[i], B = moves[Math.min(i + 1, moves.length - 1)], metres = b.feet.get(A).metres * (1 - u) + b.feet.get(B).metres * u, seconds = A.seconds * (1 - u) + B.seconds * u;
    m.phase += dt * Math.min(1.7 / seconds, speed / (metres * Math.max(.2, m.go))) * (forth < -.3 * speed ? -1 : 1); m.phase -= Math.floor(m.phase); m.idle += dt * own.pace / m.still.seconds; m.idle -= Math.floor(m.idle);
    // ---- the pose
    const root = [0, 0, 0], go = m.go, bags = [m.carry.L, m.carry.R], arms = own.arms, swing = bags.map((c, k) => (arms * (1 + (k ? own.uneven : -own.uneven))) * (1 - .75 * c)); Q.fill(0, 0, b.count * 4);
    if (go < 1) mix(m, m.still, m.idle, 1 - go, root, null); if (go > 0) { mix(m, A, m.phase, go * (1 - u), root, swing); if (u > 0) mix(m, B, m.phase, go * u, root, swing); }
    for (let k = 0; k < b.count; k++) unit(Q, k * 4);
    const O = m.once; let whole = 0;
    if (O) {
      O.t += dt * O.speed; const over = O.t >= O.to; if (over && !O.hold) O.leaving = true; O.w = clamp(O.w + (O.leaving ? -dt : dt) / Math.max(1e-6, O.fade), 0, 1);
      if (O.leaving && O.w === 0) m.once = null; else {
        const c = O.c, f = clamp(Math.min(O.t, O.to) / c.seconds, 0, 1) * c.frames, a = Math.min(c.frames - 1, Math.floor(f)), r = f - a, w = smooth(O.w), t = b.tracks.get(c); if (O.legs) whole = w;
        for (let k = 0; k < b.count; k++) if (t[k] && (O.legs || !b.isLeg[k])) { const o = k * 4; for (let j = 0; j < 4; j++) one[j] = t[k][a * 4 + j] * (1 - r) + t[k][a * 4 + 4 + j] * r; const s = one[0] * Q[o] + one[1] * Q[o + 1] + one[2] * Q[o + 2] + one[3] * Q[o + 3] < 0 ? -w : w; for (let j = 0; j < 4; j++) Q[o + j] = Q[o + j] * (1 - w) + one[j] * s; unit(Q, o); }
        if (O.legs) for (let j = 0; j < 3; j++) root[j] = root[j] * (1 - w) + (c.move[a * 3 + j] * (1 - r) + c.move[a * 3 + 3 + j] * r) * w;
      }
    }
    // ---- what is this person's own, and what follows late
    for (const k of [0, 1]) if (bags[k] && !whole) for (const [bone, part] of [[b.arms[k], .9 - .55 * go], [b.elbows[k], .9 - .2 * go], [b.hands[k], .6]]) { const o = bone * 4, f = 1 - bags[k] * part; for (let j = 0; j < 3; j++) Q[o + j] *= f; if (Q[o + 3] < 0) for (let j = 0; j < 4; j++) Q[o + j] *= -1; Q[o + 3] = Math.max(Q[o + 3], .05); unit(Q, o); }   // a weight pulls the arm straight down, whatever the pose does with it
    const self = 1 - whole, lagC = near(S[0] - m.yaw), lagA = near(S[2] - S[0]);
    let headY = clamp(near(m.turn - m.yaw), -.7, .7), headX = 0;
    if (m.look) { const lx = m.look.x - m.x, lz = m.look.z - m.z, a = near(Math.atan2(lx, lz) - m.yaw); if (Math.abs(a) < 2.1) { headY = clamp(a, -1.15, 1.15); headX = clamp(-Math.atan2(m.look.y - m.y - 1.5 * scale, Math.hypot(lx, lz)), -.5, .6); } }
    spring(S, 10, headY, 8, .95, Math.min(dt, .06)); spring(S, 12, headX, 7, 1, Math.min(dt, .06));
    extra(b.chest, (own.bend + S[4]) * self, (lagC + S[10] * .22) * self, (own.side + S[6]) * self);
    extra(b.head, (own.head - own.bend * .7 - S[4] * .6 + S[12]) * self, (S[10] * .78 - lagC * .8) * self, (own.tilt - S[6] * .8) * self);
    for (const k of [0, 1]) { const s = k ? 1 : -1, c = bags[k]; extra(b.arms[k], (S[8] * (1 - c * .6) + lagA * .9 * s) * self, 0, s * (own.armsOut + Math.min(.22, Math.abs(spin) * .045) + c * .06) * self); extra(b.elbows[k], -Math.max(-.1, S[8] * .5) * self, 0, 0); extra(b.legs[k][0], 0, own.toes * s * self, own.wide * s * self); extra(b.legs[k][2], 0, 0, -own.wide * s * self); }
    // ---- feet
    const c = Math.cos(m.yaw), s = Math.sin(m.yaw), sx = m.slopeX * c - m.slopeZ * s, sz = m.slopeX * s + m.slopeZ * c;   // the ground's rise, seen by the body
    m.fine += ((m.detail && !whole ? 1 : 0) - m.fine) * (1 - Math.exp(-dt * 7)); const fine = fresh && m.detail ? m.fine = 1 : m.fine;
    root[1] += m.drop * fine; forward(b, Q, root[0], root[1], root[2], W, P);
    if (fine > .01) legs(m, dt, fine, go, u, A, B, c, s, sx, sz); else for (const f of m.feet) { f.down = false; f.t = 1; f.ox = f.oz = f.ot = 0; }
    // ---- for the graphics card
    const out = m.bones; euler(one, 0, 0, m.yaw, 0);
    for (let k = 0; k < b.count; k++) {
      mul(two, 0, one, 0, W, k * 4); const [x, y, z, w] = two, o = k * 12, X = b.at[k * 3], Y = b.at[k * 3 + 1], Z = b.at[k * 3 + 2], px = P[k * 3] * c + P[k * 3 + 2] * s + m.shove[0], pz = P[k * 3 + 2] * c - P[k * 3] * s + m.shove[1];
      out[o] = (1 - 2 * (y * y + z * z)) * scale; out[o + 1] = 2 * (x * y - z * w) * scale; out[o + 2] = 2 * (x * z + y * w) * scale; out[o + 4] = 2 * (x * y + z * w) * scale; out[o + 5] = (1 - 2 * (x * x + z * z)) * scale; out[o + 6] = 2 * (y * z - x * w) * scale; out[o + 8] = 2 * (x * z - y * w) * scale; out[o + 9] = 2 * (y * z + x * w) * scale; out[o + 10] = (1 - 2 * (x * x + y * y)) * scale;
      out[o + 3] = px * scale - out[o] * X - out[o + 1] * Y - out[o + 2] * Z; out[o + 7] = P[k * 3 + 1] * scale - out[o + 4] * X - out[o + 5] * Y - out[o + 6] * Z; out[o + 11] = pz * scale - out[o + 8] * X - out[o + 9] * Y - out[o + 10] * Z;
    }
  }

  /** While a foot carries weight, the part of the sole that touches stays on its spot; then it swings back into the motion */
  function legs(m, dt, fine, go, u, A, B, c, s, sx, sz) {
    const b = m.body, stands = (clip, k, phase) => b.feet.get(clip).stand[k][Math.min(clip.frames, Math.round(phase * clip.frames))]; let low = 0, lacking = 0; const goal = [];
    for (const k of [0, 1]) {
      const F = m.feet[k], other = m.feet[1 - k], a = b.legs[k][2], ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
      F.c = (1 - go) + go * (stands(A, k, m.phase) * (1 - u) + (u > 0 ? stands(B, k, m.phase) * u : 0));
      const tip = [0, 1].map(e => { const p = b.sole[k][e]; rotate(v, 0, W, a * 4, p[0], p[1], p[2]); return [ax + v[0], ay + v[1], az + v[2]]; });
      const at = e => { const [x, , z] = tip[e]; return [m.x / m.scale + x * c + z * s + m.shove[0], m.z / m.scale + z * c - x * s + m.shove[1]]; };
      F.t = Math.min(1, F.t + dt / F.long); const rest = 1 - smooth(F.t), wants = F.c > .5;
      if (F.down) {
        const [x, z] = at(F.sole), far = Math.hypot(F.x - x, F.z - z), round = Math.abs(near(F.turn - m.yaw)), late = go < .5 && (far > .13 || round > .55) && (other.down || far > .3);
        if (!wants || late || far > .34) { F.ox = F.x - x; F.oz = F.z - z; F.ot = near(F.turn - m.yaw); if (far > .8) F.ox = F.oz = 0; F.down = false; F.t = 0; F.long = late ? .3 : .22; F.high = late ? .055 : 0; }
        else { const e = tip[1][1] < tip[0][1] - .006 ? 1 : tip[0][1] < tip[1][1] - .006 ? 0 : F.sole; if (e !== F.sole) { const [x0, z0] = at(F.sole), [x1, z1] = at(e), t = near(F.turn - m.yaw), ct = Math.cos(t), st = Math.sin(t), ex = x1 - x0, ez = z1 - z0; F.x += ex * ct + ez * st; F.z += ez * ct - ex * st; F.sole = e; } }
      } else if (wants && F.t >= (go < .5 ? 1 : .55)) { F.sole = tip[1][1] < tip[0][1] ? 1 : 0; const [x, z] = at(F.sole); F.x = x + F.ox * rest; F.z = z + F.oz * rest; F.turn = m.yaw + F.ot * rest; F.down = true; }
      let ox, oz, ot, lift = 0; if (F.down) { const [x, z] = at(F.sole); ox = F.x - x; oz = F.z - z; ot = near(F.turn - m.yaw); } else { const r = 1 - smooth(F.t); ox = F.ox * r; oz = F.oz * r; ot = F.ot * r; lift = F.high * Math.sin(Math.PI * F.t); }
      ox *= fine; oz *= fine; ot *= fine; const p = tip[F.sole], ct = Math.cos(ot), st = Math.sin(ot), rx = ax - p[0], rz = az - p[2], lx = ox * c - oz * s, lz = ox * s + oz * c;   // into the body's own directions
      const tx = p[0] + rx * ct + rz * st + lx, tz = p[2] + rz * ct - rx * st + lz, floor = clamp(sx * tx + sz * tz, -.35, .35) * fine; low = Math.min(low, floor); goal[k] = [tx, ay + lift * fine + floor - m.drop * fine, tz, ot];
    }
    for (const k of [0, 1]) {
      const [h, n, a] = b.legs[k], [tx, ty, tz, ot] = goal[k], hx = P[h * 3], hy = P[h * 3 + 1], hz = P[h * 3 + 2], kx = P[n * 3] - hx, ky = P[n * 3 + 1] - hy, kz = P[n * 3 + 2] - hz, ax = P[a * 3], az = P[a * 3 + 2];
      let dx = tx - hx, dy = ty - hy, dz = tz - hz, d = Math.hypot(dx, dy, dz); const one_ = Math.hypot(kx, ky, kz), two_ = Math.hypot(P[a * 3] - P[n * 3], P[a * 3 + 1] - P[n * 3 + 1], P[a * 3 + 2] - P[n * 3 + 2]), most_ = (one_ + two_) * .9985;
      if (d > most_) { lacking = Math.max(lacking, d - most_); dx *= most_ / d; dy *= most_ / d; dz *= most_ / d; d = most_; } if (d < .2) continue;
      // the knee keeps pointing where the motion had it
      const ex = ax - hx, ey = P[a * 3 + 1] - hy, ez = az - hz, el = ex * ex + ey * ey + ez * ez, along = (kx * ex + ky * ey + kz * ez) / el; rotate(v, 0, W, h * 4, 0, 0, 1);
      let px = kx - ex * along + v[0] * .02, py = ky - ey * along + v[1] * .02, pz = kz - ez * along + v[2] * .02; const nx = dx / d, ny = dy / d, nz = dz / d, dot = px * nx + py * ny + pz * nz; px -= nx * dot; py -= ny * dot; pz -= nz * dot; const pl = Math.hypot(px, py, pz) || 1;
      const x = (one_ * one_ + d * d - two_ * two_) / (2 * d), r = Math.sqrt(Math.max(0, one_ * one_ - x * x)), nkx = nx * x + px / pl * r, nky = ny * x + py / pl * r, nkz = nz * x + pz / pl * r;
      between(add, kx, ky, kz, nkx, nky, nkz); mul(W, h * 4, add, 0, W, h * 4);
      between(add, P[a * 3] - P[n * 3], P[a * 3 + 1] - P[n * 3 + 1], P[a * 3 + 2] - P[n * 3 + 2], dx - nkx, dy - nky, dz - nkz); mul(W, n * 4, add, 0, W, n * 4);
      P[n * 3] = hx + nkx; P[n * 3 + 1] = hy + nky; P[n * 3 + 2] = hz + nkz; P[a * 3] = hx + dx; P[a * 3 + 1] = hy + dy; P[a * 3 + 2] = hz + dz;
      euler(add, 0, 0, ot, 0); mul(W, a * 4, add, 0, W, a * 4); if ((sx || sz) && m.feet[k].down) { between(add, 0, 1, 0, -clamp(sx, -.6, .6) * fine, 1, -clamp(sz, -.6, .6) * fine); mul(W, a * 4, add, 0, W, a * 4); }
    }
    m.short += (Math.min(.12, m.short + lacking) - m.short) * (1 - Math.exp(-dt * 14)) - m.short * dt * 2.5; m.drop += (low - m.short - m.drop) * (1 - Math.exp(-dt * 12));
  }

  const order = [];
  return {
    near: most, body, person,
    update(people, dt, eye) {
      order.length = 0; for (const m of people) { m.away = Math.hypot(m.x - eye.x, (m.y - eye.y) || 0, m.z - eye.z) / m.scale; order.push(m); }
      order.sort((a, b) => a.away - b.away);
      for (let i = 0; i < order.length; i++) {
        const m = order[i], full = i < this.near && m.away < reach * (m.detail ? 1.15 : 1); m.detail = full ? 1 : 0; m.owed += dt; const every = full || !m.ready || m.once ? 1 : m.away < middle ? 2 : 3; if (m.wait++ % every) continue;
        step(m, m.owed); m.owed = 0;
      }
    },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { readMotions, createMotion });
P.parts.motion = '0.43.0';
})();
