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
