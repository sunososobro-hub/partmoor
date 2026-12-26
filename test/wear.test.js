import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createPeople } from '../src/people.js';
import { wearOn } from '../src/wear.js';

const folder = new URL('../../meshmoor/styles/taiwan/realistic/characters/people/', import.meta.url);
const bin = name => { const b = readFileSync(new URL(name, folder)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };

/** a straight arm: a tube of 4 cm around two bones that hang down */
function tube() {
  const n = 12, rows = 10, position = [], normal = [], joints = [], weights = [], indices = [];
  for (let r = 0; r <= rows; r++) for (let c = 0; c < n; c++) {
    const a = c / n * Math.PI * 2, down = r / rows; position.push(Math.cos(a) * .04, 1 - down * .3, Math.sin(a) * .04); normal.push(Math.cos(a), 0, Math.sin(a));
    joints.push(1, 2, 0, 0); weights.push(Math.round(255 * (1 - down)), 255 - Math.round(255 * (1 - down)), 0, 0);
    if (r < rows) { const i = r * n + c, j = r * n + (c + 1) % n; indices.push(i, j, i + n, j, j + n, i + n); }
  }
  return { mesh: { position, normal, joints, weights, indices }, bones: [{ name: 'Upper', parent: -1, at: [0, 1.3, 0] }, { name: 'Fore', parent: 0, at: [0, 1, 0] }, { name: 'Hand', parent: 1, at: [0, .7, 0] }] };
}

test('wear: a patch lies just above the skin, faces the asked side and moves with the bones there', () => {
  const o = wearOn(tube(), { from: 'Fore', to: 'Hand', at: .5, long: .1, around: .06, facing: [0, 0, 1], lift: .002, picture: [.5, 0, 1, .5] });
  for (let i = 0; i < o.position.length / 3; i++) {
    const [x, y, z] = o.position.subarray(i * 3), r = Math.hypot(x, z), w = o.weights.subarray(i * 4, i * 4 + 4);
    assert.ok(r > .038 && r < .0425, `radius ${r}`); assert.ok(z > 0); assert.ok(y > .799 && y < .901);
    assert.equal(w[0] + w[1] + w[2] + w[3], 255);
    assert.ok(o.uv[i * 2] >= .5 && o.uv[i * 2] <= 1 && o.uv[i * 2 + 1] >= 0 && o.uv[i * 2 + 1] <= .5);
  }
  // triangles look outwards
  for (let c = 0; c < o.indices.length; c += 3) { const [a, b, d] = [0, 1, 2].map(k => Array.from(o.position.subarray(o.indices[c + k] * 3, o.indices[c + k] * 3 + 3))), u = b.map((x, k) => x - a[k]), v = d.map((x, k) => x - a[k]); assert.ok((u[1] * v[2] - u[2] * v[1]) * a[0] + (u[0] * v[1] - u[1] * v[0]) * a[2] > 0); }
});

test('wear: all the way round closes, and a wrong bone says so', () => {
  const o = wearOn(tube(), { from: 'Fore', to: 'Hand', around: Infinity, columns: 16, rows: 4 }), p = (r, c) => Array.from(o.position.subarray((r * 17 + c) * 3, (r * 17 + c) * 3 + 3));
  for (let r = 0; r <= 4; r++) p(r, 0).forEach((x, k) => assert.ok(Math.abs(x - p(r, 16)[k]) < 1e-5));
  assert.throws(() => wearOn(tube(), { from: 'Fore', to: 'Paw' }), /no bone Paw/);
});

test('wear: fits the arms of everybody', { skip: !existsSync(folder) && 'no model library here' }, () => {
  const people = createPeople({ male: bin('male.bin'), female: bin('female.bin') });
  for (let seed = 0; seed < 20; seed++) for (const level of [0, 1, 2]) for (const [side, x] of [['L', -.7], ['R', .7]]) for (const around of [.1, Infinity]) {
    const who = people.make(seed, { level }), at = n => who.bones.find(b => b.name === n).at, a = at('Forearm.' + side), b = at('Grip.' + side), o = wearOn(who, { from: 'Forearm.' + side, to: 'Grip.' + side, around, facing: [x, 0, .7] });
    assert.ok(o.position.every(Number.isFinite) && o.normal.every(Number.isFinite));
    for (let i = 0; i < o.position.length; i += 3) { const p = Array.from(o.position.subarray(i, i + 3)), d = b.map((q, k) => q - a[k]), t = p.reduce((s, q, k) => s + (q - a[k]) * d[k], 0) / d.reduce((s, q) => s + q * q, 0), r = Math.hypot(...p.map((q, k) => q - a[k] - d[k] * t)); assert.ok(r > .015 && r < .08, `seed ${seed} level ${level}: ${r}`); }
  }
});
