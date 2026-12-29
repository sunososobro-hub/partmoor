import test from 'node:test'; import assert from 'node:assert/strict';
import { sitPose } from '../src/sit.js';
const BONES = { Root: [0, 0, 0], Chest: [0, 1.06, -.03], Head: [0, 1.47, 0] };
for (const [s, x] of [['L', -1], ['R', 1]]) Object.assign(BONES, { ['Thigh.' + s]: [.11 * x, .89, 0], ['Shin.' + s]: [.12 * x, .5, .02], ['Foot.' + s]: [.13 * x, .07, 0], ['UpperArm.' + s]: [.17 * x, 1.33, 0], ['Forearm.' + s]: [.22 * x, 1.1, 0], ['Grip.' + s]: [.26 * x, .87, 0] });
const PARENT = n => n === 'Root' ? null : n === 'Head' ? 'Chest' : n === 'Chest' || n.startsWith('Thigh') ? 'Root' : n.startsWith('Shin') ? 'Thigh' + n.slice(-2) : n.startsWith('Foot') ? 'Shin' + n.slice(-2) : n.startsWith('UpperArm') ? 'Chest' : n.startsWith('Forearm') ? 'UpperArm' + n.slice(-2) : 'Forearm' + n.slice(-2), names = Object.keys(BONES), person = { tall: 1, bones: names.map(name => ({ name, parent: names.indexOf(PARENT(name)), at: BONES[name] })) }, seat = { seatTop: .75, grip: [.3, 1, .35], gripRadius: .02, floor: .25, ankle: [.12, .3] };
test('sit: a game may give only one of the leans; the others stay as they were', () => {
  const tracks = how => [...sitPose(person, seat, how).tracks].map(([n, v]) => [n, Array.from(v)]), part = tracks({ lean: { chest: .3 } });
  assert.ok(part.every(([, v]) => v.every(Number.isFinite))); assert.deepEqual(part, tracks({ lean: { root: .12, chest: .3, head: .04 } }));
});
