// Tidying the inside must not show outside: the same names on Partmoor and the same numbers as written in same.json.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { CHECKED, builtParts, namesOf, numbersOf } from './same.mjs'; import { layout } from '../scripts/layout.mjs';
const was = JSON.parse(readFileSync(new URL('same.json', import.meta.url), 'utf8')), how = 'if that is meant: node test/same.mjs --write';
const src = new URL('../src/', import.meta.url), { all, ownerOf } = layout(src), files = all.filter(f => !ownerOf(f));

test('every built part hangs exactly its own public names on Partmoor', async () => {
  for (const p of builtParts()) {
    const found = files.filter(f => f.includes('/') && f.endsWith(`/${p}.js`)); assert.equal(found.length, 1, p);
    const own = Object.keys(await import(new URL(found[0], src))).sort();
    assert.deepEqual(namesOf(p), own, `dist/${p}.js: something from inside is on Partmoor, or something public is not`);
  }
});
test('no public name has gone or come unnoticed', () => {
  for (const [p, names] of Object.entries(was.names)) assert.equal(namesOf(p).join(' '), names, `dist/${p}.js (${how})`);
});
test('fixed inputs give the very same numbers', () => {
  assert.deepEqual(Object.keys(was.numbers), CHECKED);
  for (const p of CHECKED) assert.equal(numbersOf(p), was.numbers[p], `${p} works something out differently (${how})`);
});
