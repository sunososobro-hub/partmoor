import test from 'node:test'; import assert from 'node:assert/strict';
import { sitPose } from '../src/sit.js';
const BONES = { Root: [0, 0, 0], Chest: [0, 1.06, -.03], Head: [0, 1.47, 0] };
for (const [s, x] of [['L', -1], ['R', 1]]) Object.assign(BONES, { ['Thigh.' + s]: [.11 * x, .89, 0], ['Shin.' + s]: [.12 * x, .5, .02], ['Foot.' + s]: [.13 * x, .07, 0], ['UpperArm.' + s]: [.17 * x, 1.33, 0], ['Forearm.' + s]: [.22 * x, 1.1, 0], ['Grip.' + s]: [.26 * x, .87, 0] });
const PARENT = n => n === 'Root' ? null : n === 'Head' ? 'Chest' : n === 'Chest' || n.startsWith('Thigh') ? 'Root' : n.startsWith('Shin') ? 'Thigh' + n.slice(-2) : n.startsWith('Foot') ? 'Shin' + n.slice(-2) : n.startsWith('UpperArm') ? 'Chest' : n.startsWith('Forearm') ? 'UpperArm' + n.slice(-2) : 'Forearm' + n.slice(-2), names = Object.keys(BONES), person = { tall: 1, bones: names.map(name => ({ name, parent: names.indexOf(PARENT(name)), at: BONES[name] })) }, seat = { seatTop: .75, grip: [.3, 1, .35], gripRadius: .02, floor: .25, ankle: [.12, .3] };
test('sit: a game may give only one of the leans; the others stay as they were', () => {
  const tracks = how => [...sitPose(person, seat, how).tracks].map(([n, v]) => [n, Array.from(v)]), part = tracks({ lean: { chest: .3 } });
  assert.ok(part.every(([, v]) => v.every(Number.isFinite))); assert.deepEqual(part, tracks({ lean: { root: .12, chest: .3, head: .04 } }));
});
test('sit: leaning into a bend moves hips and back to that side, hands and feet stay where they are, and nought of it changes nothing', () => {
  const plain = sitPose(person, seat), nought = sitPose(person, seat, { side: 0, roll: 0, headRoll: 0, headYaw: 0, footPitch: 0 });
  assert.deepEqual([...nought.tracks], [...plain.tracks]);
  // where each joint ends up, from the tracks as a game's skinning would
  const turn = ([x, y, z, w], v) => { const c = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], q = [x, y, z], t = c(q, v).map((n, i) => n + w * v[i]); return v.map((n, i) => n + 2 * c(q, t)[i]); };
  const times = ([a, b, c, d], [e, f, g, h]) => [d * e + a * h + b * g - c * f, d * f - a * g + b * h + c * e, d * g + a * f - b * e + c * h, d * h - a * e - b * f - c * g];
  const joints = pose => { const at = {}, q = {}; for (const { name, parent, at: p } of person.bones) {
    const own = pose.tracks.get(name + '.rotation'), over = person.bones[parent]; q[name] = over ? times(q[over.name], own) : own;
    at[name] = over ? turn(q[over.name], p.map((v, i) => v - over.at[i])).map((v, i) => v + at[over.name][i]) : p.map((v, i) => v + pose.tracks.get('Root.translation')[i]); } return at; };
  for (const way of [1, -1]) {
    const a = joints(plain), b = joints(sitPose(person, seat, { hipFront: .1, side: .1 * way, roll: .2 * way, headRoll: -.2 * way, headYaw: .2 * way, knees: way > 0 ? [.8, .1] : [.1, .8] }));
    assert.ok(b.Chest[0] * way > .1 && b.Head[0] * way > b.Chest[0] * way, 'the back goes over');
    for (const s of ['L', 'R']) for (const n of ['Foot.', 'Grip.']) assert.ok(Math.hypot(...a[n + s].map((v, i) => v - b[n + s][i])) < .012, n + s + ' stays');
    const knee = way > 0 ? 'Shin.R' : 'Shin.L'; assert.ok(b[knee][0] * way > a[knee][0] * way + .05, 'the inner knee opens');
  }
});
