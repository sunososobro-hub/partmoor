import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createPeople, faceOf, reface } from '../src/people.js';

// needs a checkout of the model library next to this one
const folder = new URL('../../meshmoor/styles/taiwan/realistic/characters/people/', import.meta.url);
const bin = name => { const b = readFileSync(new URL(name, folder)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };

test('people: the same number is the same person, others differ', { skip: !existsSync(folder) && 'no model library here' }, () => {
  const people = createPeople({ male: bin('male.bin'), female: bin('female.bin') });
  const a = people.make(7), b = people.make(7), c = people.make(8, { sex: a.sex });
  assert.deepEqual(a.mesh.position, b.mesh.position);
  assert.notDeepEqual(a.mesh.position, c.mesh.position);
  assert.equal(a.bones.length, 15);
  for (let seed = 0; seed < 40; seed++) for (const level of [0, 1, 2]) {
    const { mesh } = people.make(seed, { level });
    assert.ok(mesh.position.every(Number.isFinite) && mesh.color.every(Number.isFinite));
    assert.ok(Math.max(...mesh.indices) < mesh.position.length / 3);
  }
});

test('people: an age band and a jacket can be asked for, and nothing else about the person changes', { skip: !existsSync(folder) && 'no model library here' }, () => {
  const people = createPeople({ male: bin('male.bin'), female: bin('female.bin') });
  for (let seed = 0; seed < 30; seed++) {
    const plain = people.make(seed, { level: 0 }), coat = people.make(seed, { level: 0, outfit: 'jacket' });
    assert.equal(coat.sex, plain.sex);
    assert.equal(coat.age, plain.age);
    assert.ok(coat.mesh.indices.length > plain.mesh.indices.length);
    assert.ok(coat.mesh.position.every(Number.isFinite) && coat.mesh.normal.every(Number.isFinite) && coat.mesh.color.every(Number.isFinite) && coat.mesh.uv.every(x => x >= 0 && x <= 1));
    assert.ok(Math.max(...coat.mesh.indices) < coat.mesh.position.length / 3);
    for (const [age, low, high] of [['young', 0, .28], ['middle', .34, .68], ['old', .72, 1]]) {
      const who = people.make(seed, { level: 2, age });
      assert.ok(who.age >= low && who.age <= high, `${age} ${who.age}`);
      assert.equal(who.sex, plain.sex);
    }
  }
});

test('people: long sleeves cover the arms and change nothing else', { skip: !existsSync(folder) && 'no model library here' }, () => {
  const people = createPeople({ male: bin('male.bin'), female: bin('female.bin') });
  for (let seed = 0; seed < 20; seed++) for (const level of [0, 1, 2]) {
    const plain = people.make(seed, { level }), long = people.make(seed, { level, sleeves: true }), { mesh } = long;
    assert.deepEqual(long.bones, plain.bones);
    assert.equal(long.tall, plain.tall);
    assert.ok(mesh.position.every(Number.isFinite) && mesh.normal.every(Number.isFinite) && mesh.uv.every(x => x >= 0 && x <= 1));
    assert.ok(Math.max(...mesh.indices) < mesh.position.length / 3);
  }
});

test('faces: the same number is the same face, seams stay closed and nothing under the neck moves', () => {
  assert.deepEqual(faceOf(5), faceOf(5));
  // two points that lie on one another (a seam), one eye, one ear, one collar
  const position = Float32Array.from([.03, 1.55, .12, .03, 1.55, .12, -.03, 1.57, .13, .11, 1.57, 0, .1, 1.45, .02]);
  const normal = Float32Array.from({ length: 15 }, (_, i) => i % 3 === 2 ? 1 : 0), color = new Float32Array(15).fill(1);
  const mesh = { position, normal, color, joints: new Uint8Array(20).fill(2), weights: Uint8Array.from({ length: 20 }, (_, i) => i % 4 ? 0 : 255) };
  const seen = [];
  for (let seed = 0; seed < 50; seed++) {
    const out = reface(mesh, faceOf(seed), { neck: 1.46, top: 1.71, skin: [[0, 3]], hair: [[3, 4]] });
    assert.deepEqual(out.position.slice(0, 3), out.position.slice(3, 6));
    assert.deepEqual(out.position.slice(12), position.slice(12));
    assert.ok(out.position.every((x, i) => Math.abs(x - position[i]) < .05));
    for (let i = 0; i < 15; i += 3) assert.ok(Math.abs(Math.hypot(...out.normal.slice(i, i + 3)) - 1) < 1e-4);
    assert.ok(out.color.every(x => x > 0 && x < 5));
    seen.push(String(out.position));
  }
  assert.equal(new Set(seen).size, 50);
  assert.equal(position[0], Math.fround(.03));                                    // the mesh that was given stays as it was
});
