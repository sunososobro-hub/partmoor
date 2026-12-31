/* partmoor 0.30.0 ragdoll | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Falling over: somebody is hit, goes limp, flies, tumbles, comes to rest on the ground, and lies there or gets up again. Made for the 15 bones
 * of `people`; starts from the very pose `motion` left the body in and writes the same numbers back, so whatever draws the walking body draws the
 * falling one. No three.js and no physics engine: 13 stiff pieces, joints that only bend the way they do in people, balls for elbows, knees, head.
 * Ground and walls are functions of the game.
 *   const dolls = createRagdolls({ ground: (x, z, y) => height | null, depth: (x, z, radius, y) => how deep that circle is in a wall });
 *   const doll = dolls.fall(man, { push: { x, y, z }, height: .5 });      // man: a person of `motion`, or dolls.stand(bones, place) without it
 *   each frame: motion.update(...); dolls.update(dt);                      // in this order: motion writes everybody, this writes over who is down
 *   doll.state   'falling' | 'lying' | 'rising' | 'up'
 *   doll.rise(); dolls.release(man);
 * Places and `depth` are in the game's units, `man.scale` units are one metre of the body; pushes and speeds are metres per second. +y up,
 * bodies face +z at rest without any turns, as in `people`.
 *
 * Kept whatever happens: a knee and an elbow never bend the wrong way, bones stay as long as they are, and no ball is under the ground when the
 * numbers are handed out. A body on the ground is slowed more and more, so it always comes to rest; then it costs nothing. */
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

const TAU = Math.PI * 2, long = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
const STEP = 1 / 480, LOOK = 8, OUT = 2.5, FASTEST = 45;                         // seconds of one step; every how many steps ground and walls are asked for again; metres per second: out of the ground, at all

// bone, kilos, how far it may turn against the bone it hangs on (radians: about x = forward and back, y = along itself, z = sideways; y and z for the
// side +x, mirrored for the other), and where it likes to be when nothing pulls
const PIECES = [
  ['Root', 13],
  ['Chest', 25, [-.35, .9], [-.5, .5], [-.4, .4], [.15, 0, 0]],
  ['Head', 5, [-.55, .6], [-.9, .9], [-.45, .45], [.1, 0, 0]],
  ['Thigh', 8, [-1.95, .35], [-.35, .5], [-.2, .75], [-.35, .1, .12]],
  ['Shin', 4, [0, 2.35], [-.04, .04], [-.04, .04], [.5, 0, 0]],
  ['Foot', 1.4, [-.45, .85], [-.2, .2], [-.2, .2], [.3, 0, 0]],
  ['UpperArm', 2.6, [-2.3, .8], [-.5, .8], [-.12, 1.5], [-.3, 0, .5]],
  ['Forearm', 2, [-2.3, 0], [-.3, .3], [-.06, .06], [-.6, 0, 0]],
];
const HINGES = ['Shin', 'Forearm'];
const LIMP = .3;                                         // seconds in which a pose outside these limits (hands before the face) is led back into them

// ---- turns: quaternions in flat arrays, and as "axis times angle", which is what the limits are written in
function rotate(o, q, j, x, y, z) {
  const a = q[j], b = q[j + 1], c = q[j + 2], w = q[j + 3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  o[0] = x + w * tx + b * tz - c * ty; o[1] = y + w * ty + c * tx - a * tz; o[2] = z + w * tz + a * ty - b * tx;
}
function multiply(o, i, a, j, b, k, back = 1) {          // back = -1: a undone, times b
  const ax = a[j] * back, ay = a[j + 1] * back, az = a[j + 2] * back, aw = a[j + 3], bx = b[k], by = b[k + 1], bz = b[k + 2], bw = b[k + 3];
  o[i] = aw * bx + ax * bw + ay * bz - az * by; o[i + 1] = aw * by - ax * bz + ay * bw + az * bx; o[i + 2] = aw * bz + ax * by - ay * bx + az * bw; o[i + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
function nudge(q, i, x, y, z) {
  const a = q[i], b = q[i + 1], c = q[i + 2], w = q[i + 3], p = a + .5 * (x * w + y * c - z * b), r = b + .5 * (y * w + z * a - x * c), s = c + .5 * (z * w + x * b - y * a), t = w - .5 * (x * a + y * b + z * c), l = 1 / Math.sqrt(p * p + r * r + s * s + t * t);
  q[i] = p * l; q[i + 1] = r * l; q[i + 2] = s * l; q[i + 3] = t * l;
}
function toAngles(o, i, q, j) {
  const s = q[j + 3] < 0 ? -1 : 1, x = q[j] * s, y = q[j + 1] * s, z = q[j + 2] * s, l = Math.sqrt(x * x + y * y + z * z), k = l > 1e-7 ? 2 * Math.atan2(l, q[j + 3] * s) / l : 2;
  o[i] = x * k; o[i + 1] = y * k; o[i + 2] = z * k;
}
function fromAngles(o, i, x, y, z) { const l = Math.sqrt(x * x + y * y + z * z), k = l > 1e-7 ? Math.sin(l / 2) / l : .5; o[i] = x * k; o[i + 1] = y * k; o[i + 2] = z * k; o[i + 3] = Math.cos(l / 2); }
function fromRows(o, i, m, k, scale) {
  const a = m[k] / scale, b = m[k + 1] / scale, c = m[k + 2] / scale, d = m[k + 4] / scale, e = m[k + 5] / scale, f = m[k + 6] / scale, g = m[k + 8] / scale, h = m[k + 9] / scale, j = m[k + 10] / scale, t = a + e + j;
  let x, y, z, w;
  if (t > 0) { x = h - f; y = c - g; z = d - b; w = 1 + t; } else if (a > e && a > j) { x = 1 + a - e - j; y = b + d; z = c + g; w = h - f; } else if (e > j) { x = b + d; y = 1 - a + e - j; z = f + h; w = c - g; } else { x = c + g; y = f + h; z = 1 - a - e + j; w = d - b; }
  const l = 1 / (Math.hypot(x, y, z, w) || 1); o[i] = x * l; o[i + 1] = y * l; o[i + 2] = z * l; o[i + 3] = w * l;
}
function blend(o, i, a, j, b, k, u) {
  let d = 0; for (let c = 0; c < 4; c++) d += a[j + c] * b[k + c];
  const s = d < 0 ? -1 : 1, angle = Math.acos(Math.min(1, d * s)), p = angle < 1e-3 ? 1 - u : Math.sin((1 - u) * angle) / Math.sin(angle), r = (angle < 1e-3 ? u : Math.sin(u * angle) / Math.sin(angle)) * s;
  let l = 0; for (let c = 0; c < 4; c++) { const v = a[j + c] * p + b[k + c] * r; o[i + c] = v; l += v * v; } l = 1 / Math.sqrt(l); for (let c = 0; c < 4; c++) o[i + c] *= l;
}

/** The poses on the way up, in the angles of PIECES: {pitch of the hips, then x, or [x, y, z], per bone; L and R where the sides differ} */
const FROM_BACK = [
  [.34, { pitch: -.35, Chest: .55, Head: .2, Thigh: [-1.35, .1, .12], Shin: .45, Foot: .2, UpperArm: [.45, 0, .35], Forearm: -.25 }],
  [.64, { pitch: .75, Chest: .45, Head: -.3, Thigh: [-1.9, .15, .2], Shin: 1.75, Foot: -.42, UpperArm: [-.75, 0, .15], Forearm: -.7 }],
];
const FROM_FRONT = [
  [.36, { pitch: 1.25, Chest: .1, Head: -.45, Thigh: [-1.25, 0, .1], Shin: 1.5, Foot: .8, UpperArm: [-1.4, 0, .12], Forearm: -.12 }],
  [.66, { pitch: .55, Chest: .35, Head: -.25, ThighL: [-1.75, 0, .1], ShinL: 1.35, FootL: -.1, ThighR: [-.55, 0, .08], ShinR: 1.55, FootR: .55, UpperArm: [-.7, 0, .1], Forearm: -.6 }],
];

/**
 * @param {object} o
 *   ground     (x, z, y) => height of the ground there, or null where there is none. y: where the body is now, for games with bridges, floors, tops of walls
 *   depth      (x, z, radius, y) => how deep a circle is inside walls, 0 when free (the same function `drive` takes; y: height of its middle, for walls one can fly over)
 *   gravity    metres per second squared
 *   friction   of clothes on the ground: .4 wet tiles, .8 asphalt, 1.2 tall grass
 *   bounce     how much of a knock comes back, 0..1
 *   stiff      0 a wet cloth, 1 normal, 2 tense: how much the body still holds itself together
 * @returns dolls
 *   fall(man, {push, height, spin, velocity}) -> doll   push: speed the hit gives the whole body {x, y, z}; height: metres above the feet where it hits (low: feet
 *                  go first; high: head goes first); spin: turning about the upright axis, radians per second; velocity: what the body already had, `motion` people bring theirs
 *   stand(bones, {x, y, z, turn, scale}) -> man         a body without `motion`, bones of people.make()
 *   update(dt)     once per frame, after motion.update()
 *   get(man), release(man), all: every doll, moving: how many are being worked out now
 * doll = {man, state, knock, time, push(options), rise({seconds, turn}), x, y, z}
 *   knock          hardest blow against ground or wall since the last update, metres per second: for sound, dust, hurt. Arms and legs count less than half
 *   time           seconds in this state
 *   push(options)  hit again, also while lying or getting up
 *   rise()         stands up where it lies, into whatever pose `motion` gives that man (he must be in motion.update again), or simply upright; `turn` = which way
 *                  he will face, by itself the way that is the least effort. When state is 'up' the body belongs to the game again
 *   x, y, z        middle of the hips, for a camera
 * man.x, y, z follow the body: y is its lowest point. While he is down, leave them alone; from rise() on they are where he will stand, and he faces man.turn.
 */
function createRagdolls({ ground = () => 0, depth = null, gravity = 9.81, friction = .8, bounce = .15, stiff = 1 } = {}) {
  const shapes = new WeakMap(), dolls = new Map();
  // working room, shared: bodies are worked out one after the other
  const A = new Float64Array(3), B = new Float64Array(3), R = new Float64Array(4), T = new Float64Array(4), D = new Float64Array(4), E = new Float64Array(3);

  /** Pieces, joints and balls of one build */
  function shapeOf(bones) {
    let s = shapes.get(bones); if (s) return s;
    const at = name => { const i = bones.findIndex(b => b.name === name); if (i < 0) throw new Error('ragdoll: no bone ' + name); return i; };
    const list = [];
    for (const [name, mass, ...rest] of PIECES) for (const side of mass === 13 || mass === 25 || mass === 5 ? [''] : ['.L', '.R']) list.push({ name, bone: at(name + side), side, mass, rest });
    const count = list.length, pieceOf = new Map(list.map((p, i) => [p.bone, i])), joint = n => bones[at(n)].at;
    s = { count, bones, list, bone: list.map(p => p.bone), parent: list.map(p => p.name === 'Root' ? -1 : pieceOf.get(bones[p.bone].parent)), middle: new Float64Array(count * 3), anchor: new Float64Array(count * 3), light: new Float64Array(count), loose: new Float64Array(count), mass: new Float64Array(count), low: new Float64Array(count * 3), high: new Float64Array(count * 3), easy: new Float64Array(count * 3), hinge: [], hands: [], balls: [], pairs: [], sum: 0 };
    if (s.parent.some((p, i) => i && !(p >= 0 && p < i))) throw new Error('ragdoll: bones hang on each other in another way than in `people`');
    const between = (a, b, u = .5) => a.map((v, k) => v + (b[k] - v) * u), hips = between(joint('Thigh.L'), joint('Thigh.R')), size = joint('Head')[1] / 1.47;
    const ball = (piece, p, radius, name) => { s.balls.push({ piece, name, radius, x: p[0] - s.middle[piece * 3], y: p[1] - s.middle[piece * 3 + 1], z: p[2] - s.middle[piece * 3 + 2], rest: p }); return s.balls.length - 1; };
    const named = {};
    list.forEach((p, i) => {
      const here = bones[p.bone].at, way = Math.sign(here[0]) || 1, [x, y, z, easy] = p.rest;
      const next = { Thigh: 'Shin', Shin: 'Foot', UpperArm: 'Forearm', Forearm: 'Grip' }[p.name], end = next && joint(next + p.side);
      const middle = p.name === 'Root' ? between(hips, joint('Chest'), .45) : p.name === 'Chest' ? [0, (here[1] + joint('Head')[1]) / 2, here[2] * .3] : p.name === 'Head' ? [here[0], here[1] + .1 * size, here[2] + .02 * size] : p.name === 'Foot' ? [here[0], here[1] - .02 * size, here[2] + .05 * size] : between(here, end, p.name === 'Forearm' ? .65 : .5);
      s.middle.set(middle, i * 3); s.anchor.set(here, i * 3); s.mass[i] = p.mass; s.sum += p.mass; s.light[i] = 1 / p.mass;
      // the same inertia about every axis: long pieces are a little too lazy about their own length, which is what keeps this steady
      const reach = { Root: .3, Chest: .42, Head: .24, Foot: .3 }[p.name] * size || Math.hypot(...end.map((v, k) => v - here[k])) * 1.15; s.loose[i] = 1 / (p.mass * reach * reach / 9);
      if (i) for (let k = 0; k < 3; k++) { const [a, b] = [x, y, z][k], turned = k && way < 0; s.low[i * 3 + k] = turned ? -b : a; s.high[i * 3 + k] = turned ? -a : b; s.easy[i * 3 + k] = easy[k] * (turned ? -1 : 1); }
      s.hinge.push(HINGES.includes(p.name));
      const put = (key, ...q) => { named[key + p.side] = ball(i, ...q, key + p.side); };
      if (p.name === 'Root') { put('belly', [0, middle[1], middle[2] + .015], .14 * size); for (const n of ['.L', '.R']) { const h = joint('Thigh' + n); named['hip' + n] = ball(i, [h[0] * .8, h[1], h[2] - .012 * size], .118 * size, 'hip' + n); } }
      if (p.name === 'Chest') { put('chest', [0, middle[1] + .02, .015 * size], .145 * size); for (const n of ['.L', '.R']) { const h = joint('UpperArm' + n); named['shoulder' + n] = ball(i, [h[0] * .84, h[1] - .01, h[2]], .1 * size, 'shoulder' + n); } }
      if (p.name === 'Head') { put('head', [here[0], here[1] + .15 * size, here[2] + .015 * size], .105 * size); put('chin', [here[0], here[1] + .06 * size, here[2] + .055 * size], .07 * size); }
      if (p.name === 'Thigh') put('thigh', between(here, end, .45), .085 * size), put('knee', [end[0], end[1], end[2] - .002], .062 * size);
      if (p.name === 'Shin') put('calf', between(here, end, .35), .06 * size);
      if (p.name === 'Foot') { put('heel', [here[0], .036 * size, here[2] - .03 * size], .036 * size); put('toes', [here[0] * 1.02, .03 * size, here[2] + .15 * size], .03 * size); }
      if (p.name === 'UpperArm') put('elbow', end, .043 * size);
      if (p.name === 'Forearm') { put('wrist', end, .034 * size); put('hand', [end[0] * .97, end[1] - .09 * size, end[2] + .03 * size], .05 * size); s.hands.push({ bone: at('Grip' + p.side), piece: i }); }
    });
    // what must not go through what: only the pairs one would see
    const apart = (a, b) => { const p = s.balls[a = named[a]], q = s.balls[b = named[b]]; s.pairs.push([a, b, Math.min(p.radius + q.radius, Math.hypot(...p.rest.map((v, k) => v - q.rest[k])) * .96)]); };
    for (const n of ['.L', '.R']) { for (const to of ['belly', 'chest', 'head']) apart('hand' + n, to); apart('elbow' + n, 'chest'); apart('elbow' + n, 'belly'); }
    apart('knee.L', 'knee.R'); apart('heel.L', 'heel.R'); apart('calf.L', 'calf.R'); apart('hand.L', 'hand.R');
    shapes.set(bones, s); return s;
  }

  const bonesOf = man => man.body?.bones ?? man.body;

  function create(man) {
    const s = shapeOf(bonesOf(man)), n = s.count, m = s.balls.length;
    return {
      man, s, state: 'up', knock: 0, time: 0, x: 0, y: 0, z: 0,
      X: new Float64Array(n * 3), X0: new Float64Array(n * 3), Q: new Float64Array(n * 4), Q0: new Float64Array(n * 4), V: new Float64Array(n * 3), W: new Float64Array(n * 3),
      wide: new Float64Array(n * 3),                      // how far the pose at the start was outside the limits
      angles: new Float64Array(n * 3), P: new Float64Array(n * 3), O: new Float64Array(n * 4),   // the pose handed out: angles, middles, turns
      grips: new Float64Array(6), wrote: new Float32Array(man.bones.length),
      floor: new Float64Array(m * 6), wall: new Float64Array(m * 6), hit: new Float64Array(m * 4),   // planes: point, normal
      owed: 0, count: 0, since: 0, touched: 0, still: 0, marked: 0, mark: new Float64Array(3), up: null,
    };
  }

  /** Takes over the body as it stands (or flies, or lies) in man.bones */
  function load(d) {
    const { s, man } = d, k = man.scale || 1, M = man.bones;
    for (let i = 0; i < s.count; i++) {
      const o = s.bone[i] * 12, x = s.middle[i * 3], y = s.middle[i * 3 + 1], z = s.middle[i * 3 + 2]; fromRows(d.Q, i * 4, M, o, k);
      d.X[i * 3] = (man.x + M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 3]) / k; d.X[i * 3 + 1] = (man.y + M[o + 4] * x + M[o + 5] * y + M[o + 6] * z + M[o + 7]) / k; d.X[i * 3 + 2] = (man.z + M[o + 8] * x + M[o + 9] * y + M[o + 10] * z + M[o + 11]) / k;
    }
    read(d, d.angles, d.Q);
    for (let i = 3; i < s.count * 3; i++) { const v = d.angles[i]; d.wide[i] = s.hinge[Math.floor(i / 3)] && i % 3 === 0 ? 0 : v < s.low[i] ? v - s.low[i] : v > s.high[i] ? v - s.high[i] : 0; }
    s.hands.forEach((h, j) => { fromRows(R, 0, M, h.bone * 12, k); multiply(T, 0, d.Q, h.piece * 4, R, 0, -1); toAngles(d.grips, j * 3, T, 0); });
    d.since = d.touched = d.still = d.owed = d.count = 0;
  }
  const read = (d, to, Q) => { for (let i = 1; i < d.s.count; i++) { multiply(T, 0, Q, d.s.parent[i] * 4, Q, i * 4, -1); toAngles(to, i * 3, T, 0); } };

  function hit(d, { push = {}, height = 1, spin = 0 } = {}) {
    const { s } = d; let low = Infinity, mean = 0; const cx = d.X[0], cz = d.X[2];
    for (let i = 0; i < s.count; i++) low = Math.min(low, d.X[i * 3 + 1]); low -= .05;
    const near = Array.from({ length: s.count }, (_, i) => { const w = Math.exp(-(((d.X[i * 3 + 1] - low - height) / .45) ** 2)); mean += w * s.mass[i] / s.sum; return w; });
    for (let i = 0; i < s.count; i++) {
      const w = 1 + .9 * (near[i] - mean), o = i * 3;        // together exactly `push`, more of it where it hits: that is what turns the body over
      d.V[o] += (push.x || 0) * w + spin * (d.X[o + 2] - cz); d.V[o + 1] += (push.y || 0) * w; d.V[o + 2] += (push.z || 0) * w - spin * (d.X[o] - cx); d.W[o + 1] += spin;
    }
  }

  const heightAt = (d, x, z, y) => { const k = d.man.scale || 1, h = ground(x * k, z * k, y * k); return h === null || h === undefined || !Number.isFinite(h) ? null : h / k; };
  function ballAt(d, b, X = d.X, Q = d.Q) { const p = b.piece * 3; rotate(A, Q, b.piece * 4, b.x, b.y, b.z); A[0] += X[p]; A[1] += X[p + 1]; A[2] += X[p + 2]; }

  /** Ground and walls near each ball, as flat pieces that hold for the next few steps */
  function look(d) {
    const { s } = d, k = d.man.scale || 1, F = d.floor, L = d.wall, e = .06, ahead = STEP * LOOK;
    s.balls.forEach((b, j) => {
      const o = j * 6; ballAt(d, b); const x = A[0], y = A[1], z = A[2], v = b.piece * 3, whirl = long(d.W[v], d.W[v + 1], d.W[v + 2]) * .3 * ahead, sx = Math.abs(d.V[v]) * ahead + whirl, sy = Math.abs(d.V[v + 1]) * ahead + whirl, sz = Math.abs(d.V[v + 2]) * ahead + whirl, h = heightAt(d, x, z, y);
      F[o + 4] = 0;
      if (h !== null) {
        F[o] = x; F[o + 1] = h; F[o + 2] = z; F[o + 4] = 1; F[o + 3] = F[o + 5] = 0;
        if (y - b.radius - h < .25 + sy + long(sx, sz, 0)) {
          const gx = heightAt(d, x + e, z, y), gz = heightAt(d, x, z + e, y), dx = gx === null ? 0 : clamp((gx - h) / e, -1.5, 1.5), dz = gz === null ? 0 : clamp((gz - h) / e, -1.5, 1.5), l = 1 / Math.sqrt(1 + dx * dx + dz * dz);
          F[o + 3] = -dx * l; F[o + 4] = l; F[o + 5] = -dz * l;
        }
      }
      L[o + 3] = L[o + 4] = L[o + 5] = 0; if (!depth) return;
      const reach = long(sx, sz, 0) + .04, r = (b.radius + reach) * k, deep = depth(x * k, z * k, r, y * k); if (!(deep > 0)) return;
      const nx = depth((x - e) * k, z * k, r, y * k) - depth((x + e) * k, z * k, r, y * k), nz = depth(x * k, (z - e) * k, r, y * k) - depth(x * k, (z + e) * k, r, y * k), l = long(nx, nz, 0); if (l < .1 * e * k) return;
      const steep = l / (2 * e * k), out = deep / k / steep - reach;      // how far the ball itself is in, now
      L[o] = x + nx / l * (out - b.radius); L[o + 2] = z + nz / l * (out - b.radius); L[o + 3] = nx / l; L[o + 5] = nz / l; L[o + 1] = y;
    });
  }

  /** Moves the ends of two pieces towards each other; b < 0: against the world */
  function pull(d, a, ax, ay, az, b, bx, by, bz, nx, ny, nz, far) {
    const { light, loose } = d.s, { X, Q } = d, cx = ay * nz - az * ny, cy = az * nx - ax * nz, cz = ax * ny - ay * nx; let ex = 0, ey = 0, ez = 0, w = light[a] + loose[a] * (cx * cx + cy * cy + cz * cz);
    if (b >= 0) { ex = by * nz - bz * ny; ey = bz * nx - bx * nz; ez = bx * ny - by * nx; w += light[b] + loose[b] * (ex * ex + ey * ey + ez * ez); }
    const f = far / w, la = f * light[a], ia = f * loose[a], o = a * 3; X[o] += nx * la; X[o + 1] += ny * la; X[o + 2] += nz * la; nudge(Q, a * 4, cx * ia, cy * ia, cz * ia);
    if (b >= 0) { const lb = f * light[b], ib = f * loose[b], p = b * 3; X[p] -= nx * lb; X[p + 1] -= ny * lb; X[p + 2] -= nz * lb; nudge(Q, b * 4, -ex * ib, -ey * ib, -ez * ib); }
  }

  /** One ball against one plane, with the grip that holds it in place */
  function against(d, b, planes, o, grip, most) {
    ballAt(d, b); const nx = planes[o + 3], ny = planes[o + 4], nz = planes[o + 5]; let far = b.radius - ((A[0] - planes[o]) * nx + (A[1] - planes[o + 1]) * ny + (A[2] - planes[o + 2]) * nz); if (far <= 0) return false;
    // deeper than it can have come in one step (a kerb, a corner): out gently, not like a shot
    const i = b.piece, p = i * 3, came = Math.max(0, -(d.V[p] * nx + d.V[p + 1] * ny + d.V[p + 2] * nz)) + long(d.W[p], d.W[p + 1], d.W[p + 2]) * .25; far = Math.min(far, (came + most) * STEP);
    const X = d.X, X0 = d.X0; let x = A[0] - X[p] - nx * b.radius, y = A[1] - X[p + 1] - ny * b.radius, z = A[2] - X[p + 2] - nz * b.radius; pull(d, i, x, y, z, -1, 0, 0, 0, nx, ny, nz, far);
    // where was this spot of the skin before the step? It must not slide unless it is pulled harder than the ground holds
    multiply(T, 0, d.Q, i * 4, IDENTITY, 0, -1); rotate(E, T, 0, x, y, z); rotate(B, d.Q0, i * 4, E[0], E[1], E[2]);
    let sx = X[p] + x - X0[p] - B[0], sy = X[p + 1] + y - X0[p + 1] - B[1], sz = X[p + 2] + z - X0[p + 2] - B[2]; const along = sx * nx + sy * ny + sz * nz; sx -= nx * along; sy -= ny * along; sz -= nz * along;
    const slid = Math.sqrt(sx * sx + sy * sy + sz * sz); if (slid > 1e-9) pull(d, i, x, y, z, -1, 0, 0, 0, -sx / slid, -sy / slid, -sz / slid, Math.min(slid, far * grip));
    return true;
  }

  function step(d) {
    const { s, X, X0, Q, Q0, V, W, angles } = d, n = s.count, h = STEP, H = d.hit, wide = Math.max(0, 1 - d.since / LIMP); let touch = 0; d.since += h;
    X0.set(X); Q0.set(Q);
    for (let i = 0; i < n; i++) { const o = i * 3; V[o + 1] -= gravity * h; X[o] += V[o] * h; X[o + 1] += V[o + 1] * h; X[o + 2] += V[o + 2] * h; nudge(Q, i * 4, W[o] * h, W[o + 1] * h, W[o + 2] * h); }
    for (let i = 1; i < n; i++) {
      const p = s.parent[i], o = i * 3, q = p * 3, M = s.middle, x = s.anchor[o], y = s.anchor[o + 1], z = s.anchor[o + 2];
      rotate(A, Q, p * 4, x - M[q], y - M[q + 1], z - M[q + 2]); rotate(B, Q, i * 4, x - M[o], y - M[o + 1], z - M[o + 2]);
      const dx = X[o] + B[0] - X[q] - A[0], dy = X[o + 1] + B[1] - X[q + 1] - A[1], dz = X[o + 2] + B[2] - X[q + 2] - A[2], far = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (far > 1e-9) pull(d, p, A[0], A[1], A[2], i, B[0], B[1], B[2], dx / far, dy / far, dz / far, far);
      // the way it bends
      multiply(R, 0, Q, p * 4, Q, i * 4, -1); toAngles(angles, o, R, 0); const a = angles[o], b = angles[o + 1], c = angles[o + 2];
      const A_ = limit(d, o, a, wide), B_ = limit(d, o + 1, b, wide), C_ = limit(d, o + 2, c, wide); if (A_ === a && B_ === b && C_ === c) continue;
      fromAngles(D, 0, A_, B_, C_); D[0] = -D[0]; D[1] = -D[1]; D[2] = -D[2]; multiply(T, 0, R, 0, D, 0); toAngles(E, 0, T, 0); rotate(B, Q, p * 4, E[0], E[1], E[2]);
      const lp = s.loose[p], li = s.loose[i], w = 1 / (lp + li); nudge(Q, i * 4, -B[0] * li * w, -B[1] * li * w, -B[2] * li * w); nudge(Q, p * 4, B[0] * lp * w, B[1] * lp * w, B[2] * lp * w);
    }
    for (const [j, k, least] of s.pairs) {
      const a = s.balls[j], b = s.balls[k]; ballAt(d, a); const x = A[0], y = A[1], z = A[2]; ballAt(d, b); const dx = x - A[0], dy = y - A[1], dz = z - A[2], far = dx * dx + dy * dy + dz * dz; if (far >= least * least || far < 1e-9) continue;
      const l = Math.sqrt(far), p = a.piece * 3, q = b.piece * 3; pull(d, a.piece, x - X[p], y - X[p + 1], z - X[p + 2], b.piece, A[0] - X[q], A[1] - X[q + 1], A[2] - X[q + 2], dx / l, dy / l, dz / l, (least - l) * .5);
    }
    // the longer on the ground, the more it holds: nobody slides for ever, not even down a hill
    const grip = friction * (1 + Math.max(0, d.touched - 1.5));
    s.balls.forEach((b, j) => { H[j] = 0; if (d.floor[j * 6 + 4] && against(d, b, d.floor, j * 6, grip, OUT)) H[j] = 1; if ((d.wall[j * 6 + 3] || d.wall[j * 6 + 5]) && against(d, b, d.wall, j * 6, friction * .5, OUT * 6)) H[j] += 2; if (H[j]) touch++; });
    // ---- what speed that makes
    const slow = touch ? Math.exp(-h * (.5 + 2.5 * Math.max(0, d.touched - .6) ** 2)) : 1, turn = touch ? Math.exp(-h * (2 + 3 * Math.max(0, d.touched - .6) ** 2)) : Math.exp(-h * .3); let fastest = 0;
    if (touch) d.touched += h;
    for (let j = 0; j < s.balls.length; j++) if (H[j]) { const v = s.balls[j].piece * 3; for (let w = 1; w < 3; w++) if (H[j] & w) { const P = w === 1 ? d.floor : d.wall, o = j * 6, into = -(V[v] * P[o + 3] + V[v + 1] * P[o + 4] + V[v + 2] * P[o + 5]) * (s.mass[s.balls[j].piece] < 5 ? .4 : 1); if (into > d.knock && into > gravity * h * 4) d.knock = into; } }
    d.before ??= new Float64Array(n * 3); d.before.set(V);
    for (let i = 0; i < n; i++) {
      const o = i * 3; for (let c = 0; c < 3; c++) V[o + c] = (X[o + c] - X0[o + c]) / h * slow;
      const j = i * 4, q0 = Q0[j], q1 = Q0[j + 1], q2 = Q0[j + 2], q3 = Q0[j + 3], a = Q[j], b = Q[j + 1], c = Q[j + 2], w = Q[j + 3], sign = (a * q0 + b * q1 + c * q2 + w * q3 < 0 ? -2 : 2) / h * turn;
      W[o] = (-w * q0 + a * q3 - b * q2 + c * q1) * sign; W[o + 1] = (-w * q1 + a * q2 + b * q3 - c * q0) * sign; W[o + 2] = (-w * q2 - a * q1 + b * q0 + c * q3) * sign;
      const l = long(W[o], W[o + 1], W[o + 2]); if (l > 28) for (let c = 0; c < 3; c++) W[o + c] *= 28 / l;
      const v = long(V[o], V[o + 1], V[o + 2]); if (v > FASTEST) for (let c = 0; c < 3; c++) V[o + c] *= FASTEST / v;
    }
    // no ball leaves the ground faster than it came, times `bounce`: being pushed out of the ground is not a jump
    s.balls.forEach((b, j) => { if (H[j] & 1) leave(d, b, d.floor, j * 6); if (H[j] & 2) leave(d, b, d.wall, j * 6); });
    // ---- muscles: they brake every joint and lead it to where it likes to be, less and less
    const hold = stiff * (.35 + .65 * Math.exp(-d.since * .9)), brake = 1 - Math.exp(-h * (6 + 8 * hold));
    for (let i = 1; i < n; i++) {
      const p = s.parent[i], o = i * 3, q = p * 3, lp = s.loose[p], li = s.loose[i], w = 1 / (lp + li), k = 45 * hold * h;
      rotate(B, Q, p * 4, (s.easy[o] - angles[o]) * k, (s.easy[o + 1] - angles[o + 1]) * k, (s.easy[o + 2] - angles[o + 2]) * k);
      for (let c = 0; c < 3; c++) { const f = ((W[q + c] - W[o + c]) * brake + B[c]) * w; W[o + c] += f * li; W[q + c] -= f * lp; }
    }
    for (let i = 0; i < n * 3; i += 3) fastest = Math.max(fastest, long(V[i], V[i + 1], V[i + 2]) + .15 * long(W[i], W[i + 1], W[i + 2]));
    d.still = touch > 1 && fastest < .12 + .1 * Math.max(0, d.touched - 3) ? d.still + h : 0;
    // caught on an edge and only trembling: not getting anywhere for a second is lying too, and after ten seconds of ground it is over
    if (d.touched > d.marked + 1) { if ((d.touched > 2.5 && long(X[0] - d.mark[0], X[1] - d.mark[1], X[2] - d.mark[2]) < .04) || d.touched > 10) d.still = 1; d.marked = d.touched; for (let c = 0; c < 3; c++) d.mark[c] = X[c]; }
  }
  const limit = (d, o, v, wide) => { const low = d.s.low[o], high = d.s.high[o], more = d.wide[o] * wide; return clamp(v, more < 0 ? low + more : low, more > 0 ? high + more : high); };

  function leave(d, b, planes, o) {
    const { V, W } = d, { light, loose } = d.s, i = b.piece, p = i * 3, nx = planes[o + 3], ny = planes[o + 4], nz = planes[o + 5]; ballAt(d, b); const x = A[0] - d.X[p], y = A[1] - d.X[p + 1], z = A[2] - d.X[p + 2], cx = y * nz - z * ny, cy = z * nx - x * nz, cz = x * ny - y * nx;
    const now = V[p] * nx + V[p + 1] * ny + V[p + 2] * nz + W[p] * cx + W[p + 1] * cy + W[p + 2] * cz, F = d.before, came = Math.max(0, -(F[p] * nx + F[p + 1] * ny + F[p + 2] * nz)), most = came > .6 ? came * bounce : 0; if (now <= most) return;
    const f = (most - now) / (light[i] + loose[i] * (cx * cx + cy * cy + cz * cz)); V[p] += nx * f * light[i]; V[p + 1] += ny * f * light[i]; V[p + 2] += nz * f * light[i]; W[p] += cx * f * loose[i]; W[p + 1] += cy * f * loose[i]; W[p + 2] += cz * f * loose[i];
  }

  /** From the hips outwards, with the angles in d.angles: joints exactly together, whatever the steps left open */
  function assemble(d) {
    const { s, P, O, angles } = d, M = s.middle;
    for (let i = 1; i < s.count; i++) {
      const p = s.parent[i], o = i * 3, q = p * 3; fromAngles(D, 0, angles[o], angles[o + 1], angles[o + 2]); multiply(O, i * 4, O, p * 4, D, 0);
      rotate(A, O, p * 4, s.anchor[o] - M[q], s.anchor[o + 1] - M[q + 1], s.anchor[o + 2] - M[q + 2]); rotate(B, O, i * 4, s.anchor[o] - M[o], s.anchor[o + 1] - M[o + 1], s.anchor[o + 2] - M[o + 2]);
      for (let c = 0; c < 3; c++) P[o + c] = P[q + c] + A[c] - B[c];
    }
  }
  /** How far the deepest ball is under the ground (less than nothing: how far above it the lowest one is) */
  function sunk(d) { let most = -Infinity; for (const b of d.s.balls) { ballAt(d, b, d.P, d.O); const h = heightAt(d, A[0], A[2], A[1]); if (h !== null) most = Math.max(most, h + b.radius - A[1]); } return most === -Infinity ? 0 : most; }
  const lift = (d, by) => { for (let i = 1; i < d.s.count * 3; i += 3) d.P[i] += by; };

  /** The pose in P and O, as man.bones; `grip` = how much is left of what the hands did before */
  function write(d, grip, x = null, y, z) {
    const { s, man, P, O } = d, k = man.scale || 1, M = man.bones; let low = Infinity; for (const b of s.balls) { ballAt(d, b, P, O); low = Math.min(low, A[1] - b.radius); }
    if (x === null) { man.x = P[0] * k; man.y = low * k; man.z = P[2] * k; } else { man.x = x; man.y = y; man.z = z; } d.x = P[0] * k; d.y = P[1] * k; d.z = P[2] * k;
    const put = (bone, q, j, x, y, z, mx, my, mz) => {      // the turn q, and where the point m of the resting body goes
      const a = q[j], b = q[j + 1], c = q[j + 2], w = q[j + 3], o = bone * 12;
      M[o] = (1 - 2 * (b * b + c * c)) * k; M[o + 1] = 2 * (a * b - c * w) * k; M[o + 2] = 2 * (a * c + b * w) * k; M[o + 4] = 2 * (a * b + c * w) * k; M[o + 5] = (1 - 2 * (a * a + c * c)) * k; M[o + 6] = 2 * (b * c - a * w) * k; M[o + 8] = 2 * (a * c - b * w) * k; M[o + 9] = 2 * (b * c + a * w) * k; M[o + 10] = (1 - 2 * (a * a + b * b)) * k;
      rotate(A, q, j, mx, my, mz); M[o + 3] = (x - A[0]) * k - man.x; M[o + 7] = (y - A[1]) * k - man.y; M[o + 11] = (z - A[2]) * k - man.z;
    };
    for (let i = 0; i < s.count; i++) put(s.bone[i], O, i * 4, P[i * 3], P[i * 3 + 1], P[i * 3 + 2], s.middle[i * 3], s.middle[i * 3 + 1], s.middle[i * 3 + 2]);
    s.hands.forEach((h, j) => {
      const at = s.bones[h.bone].at, i = h.piece, g = d.grips; fromAngles(D, 0, g[j * 3] * grip, g[j * 3 + 1] * grip, g[j * 3 + 2] * grip); multiply(T, 0, O, i * 4, D, 0);
      rotate(B, O, i * 4, at[0] - s.middle[i * 3], at[1] - s.middle[i * 3 + 1], at[2] - s.middle[i * 3 + 2]); put(h.bone, T, 0, P[i * 3] + B[0], P[i * 3 + 1] + B[1], P[i * 3 + 2] + B[2], ...at);
    });
    d.wrote.set(M); d.at = [man.x, man.y, man.z];
  }

  function show(d) {
    const { s, angles } = d, wide = Math.max(0, 1 - d.since / LIMP); read(d, angles, d.Q); for (let i = 3; i < s.count * 3; i++) angles[i] = limit(d, i, angles[i], wide);
    for (let c = 0; c < 3; c++) d.P[c] = d.X[c]; for (let c = 0; c < 4; c++) d.O[c] = d.Q[c]; assemble(d); const deep = sunk(d); if (deep > 0) lift(d, deep + 1e-6); write(d, wide);
  }

  // ---- getting up
  function pose(s, key) {
    const out = new Float64Array(s.count * 3);
    s.list.forEach((p, i) => { if (!i) return; const v = key[p.name + p.side.slice(1)] ?? key[p.name] ?? 0, way = Math.sign(s.bones[p.bone].at[0]) || 1; (typeof v === 'number' ? [v, 0, 0] : v).forEach((a, c) => { out[i * 3 + c] = c ? a * way : a; }); });
    return out;
  }
  function rise(d, { seconds = 1.9, turn } = {}) {
    if (d.state !== 'lying') return false;
    const { s, man } = d, k = man.scale || 1; rotate(A, d.O, 0, 0, 1, 0); rotate(B, d.O, 0, 0, 0, 1);      // where the head is, where the belly looks
    const back = B[1] >= 0, way = Math.hypot(A[0], A[2]) > .3 ? Math.atan2(A[0], A[2]) + (back ? Math.PI : 0) : Math.atan2(B[0], B[2]), yaw = turn ?? way - TAU * Math.round(way / TAU);
    const keys = (back ? FROM_BACK : FROM_FRONT).map(([t, key]) => { const q = new Float64Array(4); fromAngles(R, 0, 0, yaw - (yaw - way) * (1 - t), 0); fromAngles(T, 0, key.pitch, 0, 0); multiply(q, 0, R, 0, T, 0); return { t, q, angles: pose(s, key) }; });
    let ahead = back ? .28 : .05; const free = f => !depth || !(depth((d.P[0] + Math.sin(way) * f) * k, (d.P[2] + Math.cos(way) * f) * k, .25 * k, d.P[1] * k) > 0); if (!free(ahead)) ahead = 0;
    d.up = { seconds, keys: [{ t: 0, q: d.O.slice(0, 4), angles: d.angles.slice() }, ...keys], x: d.P[0], y: d.P[1], z: d.P[2], own: null, target: { q: new Float64Array(4), angles: new Float64Array(s.count * 3), p: new Float64Array(3) } };
    const was = [man.x, man.y, man.z]; man.x = (d.P[0] + Math.sin(way) * ahead) * k; man.z = (d.P[2] + Math.cos(way) * ahead) * k; const h = heightAt(d, man.x / k, man.z / k, d.P[1]); man.y = h === null ? man.y : h * k; man.turn = yaw; if ('ready' in man) man.ready = false;      // motion starts him afresh here
    for (let o = 0; o < man.bones.length; o += 12) for (let c = 0; c < 3; c++) man.bones[o + 3 + c * 4] += was[c] - [man.x, man.y, man.z][c]; d.wrote.set(man.bones);      // and until then he lies where he lay
    d.state = 'rising'; d.time = 0; return true;
  }
  /** Upright, arms hanging: for a body nobody else poses */
  function upright(man, M = man.bones) { const k = man.scale || 1, c = Math.cos(man.turn || 0) * k, s = Math.sin(man.turn || 0) * k; for (let o = 0; o < M.length; o += 12) { M[o] = c; M[o + 1] = 0; M[o + 2] = s; M[o + 3] = 0; M[o + 4] = 0; M[o + 5] = k; M[o + 6] = 0; M[o + 7] = 0; M[o + 8] = -s; M[o + 9] = 0; M[o + 10] = c; M[o + 11] = 0; } }

  function climb(d, dt) {
    const { s, man, up } = d, k = man.scale || 1, G = up.target, t = Math.min(1, d.time / up.seconds), posed = man.bones.some((v, i) => v !== d.wrote[i]);
    // where he is going: what motion has just written, or simply upright
    const { x, y, z } = man; let M = man.bones;
    if (posed) { up.seen ??= new Float32Array(M.length); up.seen.set(M); }   // motion leaves far people alone on some frames: the last it wrote still counts
    else if (up.seen) M = up.seen; else { M = up.own ??= new Float32Array(man.bones.length); upright(man, M); }
    if (t >= 1) { man.x = x; man.y = y; man.z = z; if (!posed) man.bones.set(M); d.state = 'up'; d.time = 0; d.up = null; return; }
    const Q = d.Q; for (let i = 0; i < s.count; i++) fromRows(Q, i * 4, M, s.bone[i] * 12, k); read(d, G.angles, Q); for (let c = 0; c < 4; c++) G.q[c] = Q[c];
    const [a, b, c] = [s.middle[0], s.middle[1], s.middle[2]]; G.p[0] = (x + M[0] * a + M[1] * b + M[2] * c + M[3]) / k; G.p[1] = (y + M[4] * a + M[5] * b + M[6] * c + M[7]) / k; G.p[2] = (z + M[8] * a + M[9] * b + M[10] * c + M[11]) / k;
    d.P.set(G.p); for (let c = 0; c < 4; c++) d.O[c] = G.q[c]; d.angles.set(G.angles); assemble(d); const own = sunk(d);      // how motion itself stands on the ground
    const from = [...up.keys].reverse().find(key => key.t <= t), next = up.keys[up.keys.indexOf(from) + 1] ?? { t: 1, q: G.q, angles: G.angles }, last = next.t === 1, u = smooth((t - from.t) / (next.t - from.t)), go = smooth((t - .12) / .6);
    blend(d.O, 0, from.q, 0, next.q, 0, u); for (let i = 3; i < s.count * 3; i++) d.angles[i] = from.angles[i] + (next.angles[i] - from.angles[i]) * u;
    d.P[0] = up.x + (G.p[0] - up.x) * go; d.P[2] = up.z + (G.p[2] - up.z) * go; d.P[1] = up.y; assemble(d);
    // whatever is lowest stands on the ground; at the end it is motion that knows where the feet are
    const deep = sunk(d); lift(d, (deep > 0 ? deep : deep * Math.min(1, d.time / .25)) - (last ? u * own : 0));
    write(d, 0, x, y, z);
  }

  /** Hit: from the pose of the game's body when it stood, from where it is now when it was already down */
  function knockDown(d, options = {}) {
    if (d.state === 'up') {
      load(d); const { man } = d, v = options.velocity ?? { x: man.vx || 0, y: 0, z: man.vz || 0 };
      for (let i = 0; i < d.s.count; i++) { d.V[i * 3] = v.x || 0; d.V[i * 3 + 1] = v.y || 0; d.V[i * 3 + 2] = v.z || 0; } d.W.fill(0);
    } else if (d.state !== 'falling') { d.X.set(d.P); d.Q.set(d.O); d.V.fill(0); d.W.fill(0); d.wide.fill(0); d.grips.fill(0); d.owed = d.count = d.since = 0; }
    d.state = 'falling'; d.time = d.touched = d.still = d.marked = 0; d.up = null; hit(d, options); return d;
  }

  const api = {
    get all() { return [...dolls.values()]; },
    get moving() { let n = 0; for (const d of dolls.values()) if (d.state === 'falling' || d.state === 'rising') n++; return n; },
    get: man => dolls.get(man),
    release(man) { return dolls.delete(man); },
    stand(bones, { x = 0, y = 0, z = 0, turn = 0, scale = 1 } = {}) { const man = { x, y, z, turn, scale, body: { bones }, bones: new Float32Array(bones.length * 12) }; upright(man); return man; },
    fall(man, options) {
      let d = dolls.get(man);
      if (!d) { d = create(man); dolls.set(man, d); const mine = d; d.push = o => { knockDown(mine, o); }; d.rise = o => rise(mine, o); }
      return knockDown(d, options);
    },
    update(dt) {
      for (const d of dolls.values()) {
        d.knock = 0; if (d.state === 'up') continue; d.time += dt;
        if (d.state === 'rising') { climb(d, dt); continue; }
        if (d.state === 'falling') {
          d.owed = Math.min(d.owed + dt, .1);
          while (d.owed >= STEP - 1e-9) { if (d.count++ % LOOK === 0) look(d); step(d); d.owed -= STEP; if (d.still > .35) { d.state = 'lying'; d.time = d.owed = 0; break; } }
          show(d);
        } else { const M = d.man.bones; if (M.some((v, i) => v !== d.wrote[i]) || d.man.x !== d.at[0] || d.man.y !== d.at[1] || d.man.z !== d.at[2]) { d.man.bones.set(d.wrote); [d.man.x, d.man.y, d.man.z] = d.at; } }      // lying: motion may have written over it
      }
    },
  };
  return api;
}
const IDENTITY = Float64Array.of(0, 0, 0, 1);

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { createRagdolls });
P.parts.ragdoll = '0.30.0';
})();
