import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createPeople } from '../src/people.js';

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
