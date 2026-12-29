import test from 'node:test'; import assert from 'node:assert/strict';
import { createActors } from '../src/actors.js'; import { shambleTracks, bakePose } from '../src/stills.js';
const fake = () => ({ near: 8, body: b => ({ b }), person: body => ({ body, detail: 1, ready: true, log: [], play(n) { this.log.push(n); }, stop() { this.log.push('stop'); } }), update() {} });
const place = { x: 0, y: 1, z: 0, turn: 0, scale: 2 };
test('actors: same one is kept, away one starts afresh, forgotten after a while, slope told', () => {
  const a = createActors(fake(), { getHeight: (x, z) => 1 + x * .1, forget: 3 }), who = {}, bones = [];
  a.begin(); const first = a.put(who, { bones, style: 'living', place, tall: .5 });
  assert.equal(first.man.scale, 1); assert.ok(Math.abs(first.man.slopeX - .1) < 1e-9); assert.equal(first.man.slopeZ, 0);
  a.begin(); a.begin(); const again = a.put(who, { bones, style: 'living', place }); assert.equal(again, first); assert.equal(first.man.ready, false);
  for (let i = 0; i < 5; i++) { a.begin(); a.update(.1, place); }
  a.begin(); assert.notEqual(a.put(who, { bones, style: 'living', place }), first);
});
test('actors: struck down lies, sinks and is gone; a gesture is held and let go', () => {
  const a = createActors(fake(), { lie: 1, sink: 1 }), who = {};
  a.begin(); const role = a.put(who, { bones: [], style: 'dead', place });
  a.hold(role, true, 'ShowArmL'); a.hold(role, true, 'ShowArmL'); a.hold(role, false); assert.deepEqual(role.man.log, ['ShowArmL', 'stop']);
  a.fell(who, 'Turn'); a.begin(); a.update(1.5, place); assert.equal(a.shown.length, 1); assert.ok(role.man.y < 1);
  a.begin(); a.update(1, place); a.begin(); a.update(.1, place); assert.equal(a.shown.length, 0);
});
test('stills: the dead reach forward, the living tracks are left alone', () => {
  const walk = new Map([['Root.rotation', [0, 0, 0, 1]]]), dead = shambleTracks(walk);
  assert.equal(walk.size, 1); assert.ok(dead.get('UpperArm.L.rotation')[0] < 0);
  const mesh = { position: new Float32Array([0, 1, 0]), normal: new Float32Array([0, 1, 0]), joints: new Uint8Array([0, 0, 0, 0]), weights: new Uint8Array([255, 0, 0, 0]) };
  assert.deepEqual(Array.from(bakePose({ mesh, bones: [{ name: 'Root', parent: -1, at: [0, 0, 0], position: [0, 0, 0] }] }, walk).position), [0, 1, 0]);
});
test('actors: struck down in the same frame it was put: in the picture once', () => {
  const a = createActors(fake()), who = {};
  a.begin(); const role = a.put(who, { bones: [], style: 'living', place }); a.fell(who, 'Turn'); a.update(1, place);
  assert.equal(a.shown.length, 1); assert.equal(role.down, 1);
});
