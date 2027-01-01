import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createMotion, readMotions } from '../src/motion.js';

// ---- a body and two motions made here, so that this runs without the model library
const BONES = [['Root', -1, 0, 0, 0], ['Chest', 0, 0, 1.06, -.03], ['Head', 1, 0, 1.47, 0]];
for (const [s, x] of [['L', -1], ['R', 1]]) { const n = BONES.length; BONES.push(['Thigh.' + s, 0, .11 * x, .89, 0], ['Shin.' + s, n, .12 * x, .5, .02], ['Foot.' + s, n + 1, .13 * x, .07, 0], ['UpperArm.' + s, 1, .17 * x, 1.33, 0], ['Forearm.' + s, n + 3, .22 * x, 1.1, 0], ['Grip.' + s, n + 4, .26 * x, .87, 0]); }
const bones = BONES.map(([name, parent, ...at]) => ({ name, parent, at, position: parent < 0 ? at : at.map((v, k) => v - BONES[parent][k + 2]) }));
const pitch = a => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
function file() {
  const parts = [], views = [], accessors = [], add = (list, type, size) => { const b = Buffer.from(Float32Array.from(list).buffer); views.push({ buffer: 0, byteOffset: parts.reduce((n, p) => n + p.length, 0), byteLength: b.length }); parts.push(b); accessors.push({ bufferView: views.length - 1, componentType: 5126, count: list.length / size, type }); return accessors.length - 1; };
  const animations = [['Stand', 2, 0], ['Walk', 1, 0], ['Fall', 1, 1]].map(([name, seconds, down]) => {
    const n = 32, time = add(Array.from({ length: n + 1 }, (_, i) => i / n * seconds), 'SCALAR', 1), samplers = [], channels = [], track = (bone, f) => { samplers.push({ input: time, output: add(Array.from({ length: n + 1 }, (_, i) => pitch(f(i / n))).flat(), 'VEC4', 4) }); channels.push({ sampler: samplers.length - 1, target: { node: BONES.findIndex(b => b[0] === bone), path: 'rotation' } }); };
    if (down) track('Root', t => -1.5 * t);
    if (name === 'Walk') for (const [s, o] of [['L', 0], ['R', .5]]) { const w = t => (t + o) % 1; track('Thigh.' + s, t => { const p = w(t); return p < .55 ? -.4 + p / .55 * .8 : .4 - (p - .55) / .45 * .8; }); track('Shin.' + s, t => { const p = w(t); return p < .55 ? .02 : .02 + Math.sin((p - .55) / .45 * Math.PI) * .9; }); track('UpperArm.' + s, t => .4 * Math.cos((t + o) * Math.PI * 2)); }
    return { name, samplers, channels };
  });
  let text = JSON.stringify({ nodes: BONES.map(b => ({ name: b[0] })), animations, accessors, bufferViews: views }); while (text.length % 4) text += ' ';
  const head = Buffer.alloc(20), bin = Buffer.concat(parts), next = Buffer.alloc(8); head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + bin.length, 8); head.writeUInt32LE(text.length, 12); head.write('JSON', 16); next.writeUInt32LE(bin.length); next.write('BIN', 4);
  const all = Buffer.concat([head, Buffer.from(text), next, bin]); return all.buffer.slice(all.byteOffset, all.byteOffset + all.length);
}
const point = (m, i, x, y, z) => [0, 4, 8].map((r, k) => m.bones[i * 12 + r] * x + m.bones[i * 12 + r + 1] * y + m.bones[i * 12 + r + 2] * z + m.bones[i * 12 + r + 3] + [m.x, m.y, m.z][k]);
const STYLE = { someone: { still: ['Stand'], moves: ['Walk'] } }, dt = 1 / 60;
/** how far the soles go over the ground while their foot carries weight (heel and ball: whichever of them touches) */
function slips(motion, body, man, path, seconds) {
  const feet = ['Foot.L', 'Foot.R'].map(n => bones.findIndex(b => b.name === n)); let was = null, downs = [false, false], slip = 0, frames = 0, walked = 0;
  for (let i = 0; i < seconds * 60; i++) {
    const [px, pz] = [man.x, man.z]; path(man, i / 60); walked += Math.hypot(man.x - px, man.z - pz); motion.update([man], dt, man); assert.ok(man.bones.every(Number.isFinite), 'a number is missing');
    const now = feet.map(f => { const a = body.at; return [-.05, .11].map(z => point(man, f, a[f * 3], 0, a[f * 3 + 2] + z)); });
    if (was) for (const k of [0, 1]) for (const e of [0, 1]) if (man.feet[k].down && downs[k] && now[k][e][1] < man.y + .006 && was[k][e][1] < man.y + .006) { frames++; slip += Math.hypot(now[k][e][0] - was[k][e][0], now[k][e][2] - was[k][e][2]); }
    was = now; downs = man.feet.map(f => f.down);
  }
  return { slip, frames, walked };
}

test('motion: a foot on the ground stays where it is, also at a speed the motion was not made for', () => {
  const motion = createMotion({ motions: readMotions(file()), styles: STYLE }), body = motion.body(bones);
  for (const speed of [.7, 1.2, 1.7]) {
    const man = motion.person(body, { seed: 4 }), { slip, frames, walked } = slips(motion, body, man, (m, t) => { m.z = t * speed; }, 5);
    assert.ok(frames > 60, `feet hardly touch the ground at ${speed}: ${frames}`); assert.ok(slip < walked * .06, `slides ${slip.toFixed(2)} m of ${walked.toFixed(2)} at ${speed} m/s`);
  }
});

test('motion: man.feet tells when a foot comes down, and where', () => {
  const motion = createMotion({ motions: readMotions(file()), styles: STYLE, near: 1 }), body = motion.body(bones), man = motion.person(body, { seed: 4 }), far = motion.person(body, { seed: 5 }); man.scale = 2; far.x = 30; far.scale = 2;
  let was = [true, true]; const landed = [];
  for (let i = 0; i < 300; i++) {
    man.z = far.z = i / 60 * 1.2 * 2; motion.update([man, far], dt, man); assert.ok(far.feet.every(f => !f.down), 'feet are not worked out for those far off');
    man.feet.forEach((f, k) => { if (f.down && !was[k]) landed.push({ k, x: f.x * 2, z: f.z * 2, turn: f.turn, sole: f.sole, at: man.z }); }); was = man.feet.map(f => f.down);
  }
  assert.ok(landed.length >= 6 && landed.length <= 16, `${landed.length} steps in 6 m`);
  landed.forEach((f, i) => {
    if (i) { assert.notEqual(f.k, landed[i - 1].k, 'left and right in turns'); assert.ok(f.z > landed[i - 1].z, 'each before the last one'); }
    assert.ok(Math.abs(f.z - f.at) < 1.6 && Math.abs(f.x) < .6 && Math.abs(f.turn) < .01 && (f.sole === 0 || f.sole === 1), JSON.stringify(f));
  });
});

test('motion: standing, walking, stopping go over into each other without a jump', () => {
  const motion = createMotion({ motions: readMotions(file()), styles: STYLE }), man = motion.person(motion.body(bones), { seed: 2 }); let was = null, most = 0;
  for (let i = 0; i < 360; i++) {
    const t = i / 60, v = t > 1 && t < 4 ? 1.2 : 0; man.z += v * dt; if (i === 150) man.turn = 2.5; motion.update([man], dt, man);
    const now = bones.map((b, k) => point(man, k, ...b.at)); if (was) now.forEach((p, k) => { most = Math.max(most, Math.hypot(...p.map((x, c) => x - was[k][c]))); }); was = now;
  }
  assert.ok(most < .16, `a joint jumps ${most.toFixed(3)} m in one frame`); assert.ok(man.go === 0 && man.speed < .01);
});

test('motion: hips turn first, then the shoulders; two people are not alike; far ones take turns', () => {
  const motion = createMotion({ motions: readMotions(file()), styles: STYLE, near: 1 }), body = motion.body(bones), a = motion.person(body, { seed: 1 }), b = motion.person(body, { seed: 2 }); b.x = 20; let far = 0;
  for (let i = 0; i < 60; i++) b.z = far += .02, motion.update([a, b], dt, { x: 0, y: 0, z: 0 });
  assert.notDeepEqual([...a.bones], [...b.bones]); assert.equal(a.detail, 1); assert.equal(b.detail, 0);
  const facing = (m, n) => { const i = bones.findIndex(q => q.name === n) * 12; return Math.atan2(m.bones[i + 2], m.bones[i + 10]); }, h = facing(a, 'Root'), s = facing(a, 'Chest'); a.turn = 1.2;
  for (let i = 0; i < 6; i++) motion.update([a, b], dt, a); assert.ok(facing(a, 'Root') - h > (facing(a, 'Chest') - s) * 1.05 + .01);
  let moved = 0, was = [...b.bones]; for (let i = 0; i < 30; i++) { b.z = far += .02; motion.update([a, b], dt, { x: 0, y: 0, z: 0 }); if (b.bones.some((x, k) => x !== was[k])) moved++; was = [...b.bones]; } assert.ok(moved >= 14 && moved <= 16, String(moved));
});

test('motion: feet follow a slope, a fall is played once and held, a bag hangs still', () => {
  const motion = createMotion({ motions: readMotions(file()), styles: STYLE }), body = motion.body(bones), man = motion.person(body, { seed: 3 }); man.slopeZ = .25; man.turn = Math.PI / 2;
  for (let i = 0; i < 120; i++) motion.update([man], dt, man);
  for (const n of ['Foot.L', 'Foot.R']) { const k = bones.findIndex(b => b.name === n), [x, y, z] = point(man, k, body.at[k * 3], 0, body.at[k * 3 + 2]); assert.ok(Math.abs(y - z * .25) < .03, `${n} is ${(y - z * .25).toFixed(3)} off the slope`); void x; }
  man.slopeZ = 0;
  man.play('Fall', { hold: true }); for (let i = 0; i < 120; i++) motion.update([man], dt, man); const lying = point(man, 2, ...bones[2].at); assert.ok(lying[1] < .4, 'still standing'); assert.equal(man.playing, 'Fall');
  man.stop(.2); for (let i = 0; i < 60; i++) motion.update([man], dt, man); assert.equal(man.playing, null); assert.ok(point(man, 2, ...bones[2].at)[1] > 1.3);
  assert.throws(() => man.play('Dance'), /no motion/);
});

// with the real motions, if the model library lies next to this one
const clips = new URL('../../meshmoor/styles/modern/realistic/characters/', import.meta.url), bin = n => { const b = readFileSync(new URL(n, clips)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
test('motion: the motions of the library fit', { skip: !existsSync(new URL('people_moves.glb', clips)) && 'no model library here' }, () => {
  const motions = { ...readMotions(bin('people_clips.glb')), ...readMotions(bin('people_moves.glb')) }, motion = createMotion({ motions, styles: { living: { still: ['Stand', 'StandBack', 'StandHips'], moves: ['Walk', 'Jog', 'Run'] }, dead: { still: ['ZIdle'], moves: ['ZWalk'] } } }), body = motion.body(bones);
  for (const [style, speed, part] of [['living', 1.2, .05], ['living', 3.2, .08], ['living', 6.5, .12], ['dead', .75, .08]]) { const { slip, frames, walked } = slips(motion, body, motion.person(body, { style, seed: 5 }), (m, t) => { m.x = t * speed; m.turn = Math.PI / 2; }, 4); if (process.env.SHOW) console.log(style, speed, frames, (slip / walked).toFixed(3)); assert.ok(slip < walked * part, `${style} at ${speed}: slides ${(slip / walked * 100).toFixed(0)} %`); }
});

test('motion: a bag pulls the arm down, also of somebody who stands with his hands on his hips', { skip: !existsSync(new URL('people_moves.glb', clips)) && 'no model library here' }, () => {
  const motion = createMotion({ motions: readMotions(bin('people_moves.glb')), styles: { hips: { still: ['StandHips'], moves: ['Walk'] } } }), body = motion.body(bones), man = motion.person(body, { seed: 1 }), side = () => { for (let i = 0; i < 90; i++) motion.update([man], dt, man); const hand = man.hand('R'), i = body.arms[1], [x, y] = point(man, i, ...bones[i].at); return [hand.x - x, y - hand.y]; };
  const [, up] = side(); man.carry = { L: 0, R: 1 }; const [out, down] = side(); assert.ok(up < .4 && down > .42 && Math.abs(out) < .16, JSON.stringify({ up, out, down }));
});

test('motion: one motion may both stand and move; a fade of nothing on a paused frame breaks nobody', () => {
  const motion = createMotion({ motions: readMotions(file()), styles: { a: { still: ['Stand'], moves: ['Walk'] }, b: { still: ['Walk'], moves: ['Stand'] } } }), body = motion.body(bones);
  for (const style of ['a', 'b']) { const man = motion.person(body, { style }); for (let i = 0; i < 30; i++) { man.z += .02; motion.update([man], dt, man); } assert.ok(man.bones.every(Number.isFinite), style); }
  const man = motion.person(body, { style: 'a' }); motion.update([man], dt, man);
  man.play('Fall', { fade: 0 }); motion.update([man], 0, man); motion.update([man], dt, man); assert.ok(man.bones.every(Number.isFinite), 'after fade 0');
  man.stop(0); motion.update([man], dt, man); assert.equal(man.playing, null, 'stop(0) is at once');
});
