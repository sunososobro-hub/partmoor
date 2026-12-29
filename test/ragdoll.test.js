import { test } from 'node:test'; import assert from 'node:assert/strict'; import { existsSync, readFileSync } from 'node:fs';
import { createRagdolls } from '../src/ragdoll.js'; import { createRandom } from '../src/random.js'; import { createMotion, readMotions } from '../src/motion.js'; import { createPeople } from '../src/people.js';

const BONES = [['Root', -1, 0, 0, 0], ['Chest', 0, 0, 1.068, -.033], ['Head', 1, 0, 1.471, 0]];
for (const [s, x] of [['L', -1], ['R', 1]]) { const n = BONES.length; BONES.push([`Thigh.${s}`, 0, .116 * x, .884, -.016], [`Shin.${s}`, n, .14 * x, .508, .016], [`Foot.${s}`, n + 1, .145 * x, .067, -.012], [`UpperArm.${s}`, 1, .168 * x, 1.333, -.005], [`Forearm.${s}`, n + 3, .217 * x, 1.102, -.009], [`Grip.${s}`, n + 4, .255 * x, .88, .004]); }
const bones = BONES.map(([name, parent, ...at]) => ({ name, parent, at })), index = n => bones.findIndex(b => b.name === n), DT = 1 / 60;

// ---- everything below is read from the numbers a game gets, man.bones, not from inside the part
const point = (man, i, [x, y, z]) => [0, 4, 8].map((r, k) => { const o = i * 12 + r, M = man.bones; return M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 3] + [man.x, man.y, man.z][k]; });
/** how a bone is turned against the one it hangs on, as axis times angle */
function bend(man, i, list = bones) {
  const p = list[i].parent * 12, c = i * 12, M = man.bones, k = man.scale ** 2, r = (a, b) => (M[p + a] * M[c + b] + M[p + 4 + a] * M[c + 4 + b] + M[p + 8 + a] * M[c + 8 + b]) / k;      // parent undone, times child
  const [x, y, z] = [r(2, 1) - r(1, 2), r(0, 2) - r(2, 0), r(1, 0) - r(0, 1)], s = Math.hypot(x, y, z), angle = Math.atan2(s, r(0, 0) + r(1, 1) + r(2, 2) - 1); return [x, y, z].map(v => s > 1e-6 ? v / s * angle : v / 2);
}
const SPOTS = [...bones.slice(1).map((b, i) => [i + 1, b.at, 0]), [2, [0, 1.62, .015], .09], ...['L', 'R'].flatMap(s => { const f = index('Foot.' + s), x = bones[f].at[0]; return [[f, [x, .005, -.04], 0], [f, [x, .005, .13], 0]]; })];
/** the rules nobody may break, in every single picture. `side`: how far a hand may be into the upright side of a kerb, where the ground is a jump */
function check(man, ground, what, { loose = 0, list = bones, side = 0, sink = .02 } = {}) {
  assert.ok(man.bones.every(Number.isFinite), what + ': a number is missing');
  for (const s of ['.L', '.R']) {
    const knee = bend(man, index('Shin' + s), list), elbow = bend(man, index('Forearm' + s), list);
    assert.ok(knee[0] > -.002 && knee[0] < 2.37, `${what}: knee ${knee}`); assert.ok(elbow[0] < .002 && elbow[0] > -2.32, `${what}: elbow ${elbow}`);
    if (!loose) assert.ok(Math.abs(knee[1]) < .05 && Math.abs(knee[2]) < .05 && Math.abs(elbow[2]) < .07, `${what}: bent sideways ${knee} ${elbow}`);
  }
  list.forEach((b, i) => { if (i) { const a = point(man, i, b.at), c = point(man, b.parent, b.at); assert.ok(Math.hypot(...a.map((v, k) => v - c[k])) < 1e-4 * man.scale + 1e-5 * Math.abs(man.x + man.z), `${what}: ${b.name} came off`); } });
  for (const [i, at, above] of SPOTS) { const [x, y, z] = point(man, i, at), e = side * man.scale, floor = side ? Math.min(...[-e, 0, e].flatMap(a => [-e, 0, e].map(c => ground(x + a, z + c)))) : ground(x, z), under = floor - y + above * man.scale; assert.ok(under < sink * man.scale, `${what}: ${list[i].name} is ${under.toFixed(3)} under the ground`); }
}
const GROUNDS = { flat: () => 0, slope: (x, z) => .35 * x + .1 * z, hills: (x, z) => .3 * Math.sin(x) * Math.cos(z * .8), kerb: (x, z) => z > 2 ? .15 : 0, steps: x => Math.floor(x / .4) * -.17 };

test('ragdoll: whatever hits: no joint bends backwards, nothing goes under the ground or comes apart, and it comes to rest', () => {
  let longest = 0, flips = 0;
  for (let seed = 1; seed <= 150; seed++) {
    const r = createRandom(seed), name = Object.keys(GROUNDS)[seed % 5], ground = GROUNDS[name], scale = seed % 3 ? .9 + r() * .2 : 2.5, dolls = createRagdolls({ ground: (x, z) => ground(x / scale, z / scale) * scale, friction: .4 + r() * .8 }), G = (x, z) => ground(x / scale, z / scale) * scale;
    const x = r() * 6, z = r() * 6, low = Math.max(...[-.2, 0, .2].flatMap(a => [-.2, 0, .2].map(b => G(x + a * scale, z + b * scale)))), man = dolls.stand(bones, { x, y: low, z, turn: r() * 7, scale }), a = r() * 7, v = r() * r() * 22, doll = dolls.fall(man, { push: { x: Math.sin(a) * v, y: r() * v * .5, z: Math.cos(a) * v }, height: r() * 1.7, spin: (r() - .5) * 8 });
    let t = 0, up = 1; for (; t < 14 && doll.state !== 'lying'; t += DT) { dolls.update(seed % 7 ? DT : .004 + r() * .06); check(man, G, `${seed} ${name} ${t.toFixed(2)}`, { side: name === 'kerb' || name === 'steps' ? .12 : 0 }); up = Math.min(up, man.bones[2 * 12 + 5] / scale); }
    assert.equal(doll.state, 'lying', `${seed} ${name}: still moving after ${t.toFixed(1)} s`); longest = Math.max(longest, t); if (name === 'flat') assert.ok(t < 5, `${seed}: ${t}`); if (up < -.5) flips++;
    const was = [...man.bones, man.x, man.y, man.z]; for (let i = 0; i < 60; i++) dolls.update(DT); assert.deepEqual([...man.bones, man.x, man.y, man.z], was, 'lies still');
  }
  assert.ok(flips > 15, `only ${flips} went head over heels`); if (process.env.SHOW) console.log('longest', longest.toFixed(1), 's; head over heels', flips);
});

test('ragdoll: the whole body gets the push it was given; low hits throw the head back, high hits throw it on', () => {
  const lean = height => { const dolls = createRagdolls({ ground: () => null }), man = dolls.stand(bones), d = dolls.fall(man, { push: { x: 0, y: 0, z: 6 }, height }); for (let i = 0; i < 12; i++) dolls.update(DT); const total = [0, 1, 2].map(c => d.s.list.reduce((s, p, i) => s + p.mass * d.V[i * 3 + c], 0) / d.s.sum); return { total, lean: point(man, 2, bones[2].at)[2] - point(man, 3, bones[3].at)[2] }; };
  const low = lean(.2), high = lean(1.6); assert.ok(Math.abs(low.total[2] - 6) < .1 && Math.abs(low.total[0]) < .1 && Math.abs(low.total[1] + 9.81 * .2) < .15, String(low.total)); assert.ok(low.lean < -.12 && high.lean > .12, `${low.lean} ${high.lean}`);
});

test('ragdoll: 30, 60 and 144 pictures a second give the same fall', () => {
  const end = rate => { const dolls = createRagdolls(), man = dolls.stand(bones), d = dolls.fall(man, { push: { x: 3, y: 2, z: 6 }, height: .4 }); for (let i = 0; i < 10 * rate; i++) dolls.update(1 / rate); assert.equal(d.state, 'lying'); return [man.x, man.y, man.z, ...man.bones]; }, a = end(60);
  for (const rate of [30, 144]) end(rate).forEach((v, i) => assert.ok(Math.abs(v - a[i]) < 1e-4, `${rate}: ${v} is not ${a[i]}`));
});

test('ragdoll: a wall holds, also a thin one hit fast; over a low one it can fly', () => {
  const wall = top => (x, z, r, y) => y - r > top ? 0 : Math.max(0, r + .1 - Math.abs(z - 4));
  for (const speed of [4, 9, 16, 24]) for (const turn of [0, 1, 2, 3]) {
    const dolls = createRagdolls({ depth: wall(9) }), man = dolls.stand(bones, { turn }), d = dolls.fall(man, { push: { z: speed, y: 1 }, height: .3 + turn * .4 }); let blow = 0, worst = 0, in_ = 0;
    for (let i = 0; i < 700 && d.state !== 'lying'; i++) { dolls.update(DT); blow = Math.max(blow, d.knock); check(man, () => 0, `wall ${speed}`); in_ = Math.max(...SPOTS.map(([b, at]) => point(man, b, at)[2] - 3.9)); worst = Math.max(worst, in_); }
    // 20 cm thick: for a moment a foot may be in it, at 24 metres per second, but never out at the other side, and nothing stays in it
    assert.ok(worst < .2 && in_ < .02, `${speed} ${turn}: ${worst} ${in_}`); assert.equal(d.state, 'lying'); assert.ok(blow > speed * .3 && blow < speed * 3 + 5, `${speed}: ${blow}`);
  }
  const dolls = createRagdolls({ depth: wall(.4) }), man = dolls.stand(bones), d = dolls.fall(man, { push: { z: 9, y: 5 }, height: 1 }); for (let i = 0; i < 600; i++) dolls.update(DT); assert.ok(d.z > 5, `${d.z}`);
});

test('ragdoll: gets up from back and belly: ends in the pose the game gives, feet on the ground, without a jump', () => {
  for (const [name, push, height] of [['back', { z: -3.5 }, 1.2], ['belly', { z: 3.4 }, 1.5], ['side', { x: 5, y: 1 }, .4]]) for (const ground of [GROUNDS.flat, GROUNDS.hills]) for (const posed of [false, true]) {
    const dolls = createRagdolls({ ground }), man = dolls.stand(bones, { y: ground(0, 0) + .02 }), d = dolls.fall(man, { push, height }); assert.equal(d.rise(), false, 'not while it falls'); while (d.state !== 'lying') dolls.update(DT);
    let was = SPOTS.map(([i, at]) => point(man, i, at)), most = 0; assert.equal(d.rise({ seconds: 2 }), true); assert.ok(SPOTS.every(([i, at], n) => Math.hypot(...point(man, i, at).map((v, k) => v - was[n][k])) < 1e-4), 'rise() itself moves nothing');
    const [x, , z] = [man.x, man.y, man.z]; let frames = 0;
    while (d.state === 'rising' && frames++ < 200) {
      if (posed) { man.y = ground(man.x, man.z); const other = dolls.stand(bones, man); man.bones.set(other.bones); }      // as motion does
      dolls.update(DT); if (d.state === 'rising') check(man, ground, `${name} ${frames}`, { loose: 1, sink: ground === GROUNDS.flat ? .012 : .06 });      // at the end he stands the way the game stands him, on a hill with one foot a little in it
      const now = SPOTS.map(([i, at]) => point(man, i, at)); most = Math.max(most, ...now.map((p, n) => Math.hypot(...p.map((v, k) => v - was[n][k])))); was = now; assert.ok(Math.abs(man.x - x) + Math.abs(man.z - z) < 1e-9, 'he stays where he will stand');
    }
    assert.equal(d.state, 'up'); assert.ok(frames > 115 && frames < 125); assert.ok(most < .11, `${name}: jumps ${most.toFixed(3)} m`); assert.ok(Math.abs(man.bones[5] - 1) < 1e-6 && point(man, 2, bones[2].at)[1] > ground(man.x, man.z) + 1.4);
    const held = [...man.bones]; dolls.update(DT); assert.deepEqual([...man.bones], held, 'the body belongs to the game again');
  }
});

test('ragdoll: hit again while falling, lying, rising and after; motion may write over the lying one', () => {
  const dolls = createRagdolls(), man = dolls.stand(bones, { x: 5 }), d = dolls.fall(man, { push: { z: 5 } }), run = n => { let was = point(man, 1, bones[1].at), most = 0; for (let i = 0; i < n; i++) { dolls.update(DT); check(man, () => 0, d.state, { loose: 1 }); const now = point(man, 1, bones[1].at); most = Math.max(most, Math.hypot(...now.map((v, k) => v - was[k]))); was = now; } return most; };
  run(20); assert.equal(dolls.fall(man, { push: { x: 4, y: 2 } }), d); assert.ok(run(400) < .25); assert.equal(d.state, 'lying'); const lies = [...man.bones], x = man.x;
  man.bones.set(dolls.stand(bones).bones); man.x += 1; dolls.update(DT); assert.deepEqual([...man.bones], lies); assert.equal(man.x, x);
  man.bones.set(dolls.stand(bones).bones); d.push({ push: { y: 3, z: 2 } }); dolls.update(DT); assert.ok(Math.abs(man.y) < .15 && Math.abs(man.x - x) < .1 && point(man, 2, bones[2].at)[1] < .5, 'starts from where it lies'); run(400); d.rise(); run(50); assert.equal(d.state, 'rising'); d.push({ push: { x: 3 } }); assert.equal(d.state, 'falling'); assert.ok(run(400) < .2); assert.equal(d.state, 'lying'); d.rise(); run(150); assert.equal(d.state, 'up');
  d.push({ push: { x: -6 }, height: .3 }); run(400); assert.equal(d.state, 'lying'); assert.equal(dolls.all.length, 1); assert.ok(dolls.release(man)); assert.equal(dolls.all.length, 0);
});

test('ragdoll: lying bodies ask for nothing; no ground, no crash; the wrong bones are refused', () => {
  let asked = 0; const dolls = createRagdolls({ ground: () => { asked++; return 0; } }), men = Array.from({ length: 30 }, (_, i) => dolls.stand(bones, { x: i * 2 })); for (const m of men) dolls.fall(m, { push: { z: 3 } }); assert.equal(dolls.moving, 30); for (let i = 0; i < 700; i++) dolls.update(DT); assert.equal(dolls.moving, 0); asked = 0; for (let i = 0; i < 60; i++) dolls.update(DT); assert.equal(asked, 0);
  const nowhere = createRagdolls({ ground: () => null }), man = nowhere.stand(bones), d = nowhere.fall(man); for (let i = 0; i < 300; i++) nowhere.update(DT); assert.ok(man.bones.every(Number.isFinite) && man.y < -50 && d.state === 'falling');
  assert.throws(() => dolls.stand([]) && dolls.fall(dolls.stand([])), /no bone/);
});

// with real people and motions, if the model library lies next to this one: a walking man is hit, falls, gets up and walks on
const library = new URL('../../meshmoor/styles/', import.meta.url), file = f => { const b = readFileSync(new URL(f, library)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, PEOPLE = 'taiwan/realistic/characters/people/', CLIPS = 'modern/realistic/characters/';
test('ragdoll: real people, from walking to walking, and their skin stays out of the ground', { skip: !existsSync(new URL(PEOPLE + 'male.bin', library)) && 'no model library here' }, () => {
  const people = createPeople({ male: file(PEOPLE + 'male.bin'), female: file(PEOPLE + 'female.bin') }), motion = createMotion({ motions: { ...readMotions(file(CLIPS + 'people_clips.glb')), ...readMotions(file(CLIPS + 'people_moves.glb')) }, styles: { living: { still: ['Stand', 'StandBack', 'StandHips'], moves: ['Walk', 'Jog', 'Run'] } } }); let deepest = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const who = people.make(seed, { level: 2 }), man = motion.person(motion.body(who.bones), { seed }), dolls = createRagdolls(), { position, joints, weights } = who.mesh; man.scale = who.tall; let d;
    const skin = () => { let low = 9; for (let v = 0; v < position.length / 3; v++) { let y = man.y; for (let k = 0; k < 4; k++) { const w = weights[v * 4 + k] / 255, o = joints[v * 4 + k] * 12 + 4, M = man.bones; if (w) y += w * (M[o] * position[v * 3] + M[o + 1] * position[v * 3 + 1] + M[o + 2] * position[v * 3 + 2] + M[o + 3]); } low = Math.min(low, y); } return low; };
    for (let i = 0; i < 1100; i++) {
      if (!d || d.state === 'up') man.z += 1.3 * DT; motion.update([man], DT, man); if (i === 60) d = dolls.fall(man, { push: { x: Math.sin(seed) * (2 + seed), y: seed * .3, z: Math.cos(seed) * (2 + seed) }, height: .3 + seed % 4 * .3 }); dolls.update(DT);
      if (d && d.state !== 'up' && i % 9 === 0) { deepest = Math.max(deepest, -skin()); if (d.state !== 'rising') for (const s of ['.L', '.R']) { assert.ok(bend(man, index('Shin' + s), who.bones)[0] > -.002); assert.ok(bend(man, index('Forearm' + s), who.bones)[0] < .002); } }
      if (d?.state === 'lying' && d.time > .5) d.rise();
    }
    assert.equal(d.state, 'up'); assert.ok(man.speed > 1.2, 'walks on');
  }
  if (process.env.SHOW) console.log('skin under the ground at worst', deepest.toFixed(3), 'm'); assert.ok(deepest < .05, `${deepest}`);
});

test('ragdoll: getting up stays smooth when whoever poses him skips frames', () => {
  const dolls = createRagdolls(), man = dolls.stand(bones), d = dolls.fall(man, { push: { z: 4 } }); while (d.state !== 'lying') dolls.update(DT);
  d.rise({ seconds: 2 }); let was = null, most = 0;
  for (let i = 0; d.state === 'rising'; i++) {
    if (i % 3 === 0) { const low = dolls.stand(bones); for (let o = 7; o < low.bones.length; o += 12) low.bones[o] = -.45; man.bones.set(low.bones); }   // crouched, written on every third frame only
    dolls.update(DT); const now = SPOTS.map(([n, at]) => point(man, n, at)); if (was) most = Math.max(most, ...now.map((p, n) => Math.hypot(...p.map((v, k) => v - was[n][k])))); was = now;
  }
  assert.ok(most < .12, `a jump of ${most.toFixed(2)} m in one frame`);
});
