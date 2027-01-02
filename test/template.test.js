// The template of a new game, the shortest list in docs/shared-inventory.md and the parts there are must say the same.
import test from 'node:test'; import assert from 'node:assert/strict'; import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { findNew } from '../scripts/reuse-check.mjs'; import { layout } from '../scripts/layout.mjs'; import { touches } from './run.mjs'; import { GAME } from '../template/site/config.js';
const root = new URL('../', import.meta.url), read = f => readFileSync(new URL(f, root), 'utf8'), sorted = a => [...a].sort();
const list = read('docs/shared-inventory.md').split('### 從 partmoor 拿')[1].split('\n### ')[0], main = read('template/site/main.js');
const { all } = layout(new URL('src/', root)), fileOf = p => all.find(f => f.includes('/') && f.endsWith(`/${p}.js`));
const site = readdirSync(new URL('template/site/', root)).map(f => 'template/site/' + f);

test('the shortest list and the template name the same parts', () => {
  const rows = list.split('\n').filter(l => /^\| \d/.test(l)).flatMap(l => [...l.split('|')[3].matchAll(/`([a-z]+)`/g)].map(m => m[1]));
  assert.ok(rows.length > 10); assert.equal(new Set(rows).size, rows.length, 'one row for a part');
  assert.deepEqual(sorted(rows), sorted(GAME.parts), 'the table, and `parts` in template/site/config.js');
  assert.deepEqual(sorted(/vendor\.mjs \.\.\/my-game\/partmoor ([a-z ]+)/.exec(list)[1].trim().split(' ')), sorted([...GAME.parts, 'loader']), 'the command under the table');
});
test('every part of the template is used there, and the wiring in the list is the one of the template', () => {
  for (const p of GAME.parts) {
    const names = [...read('src/' + fileOf(p)).matchAll(/^export (?:async )?(?:function|const|class) (\w+)/gm)].map(m => m[1]);
    assert.ok(names.some(n => new RegExp(`\\b(?:P|Partmoor)\\.${n}\\b`).test(main)), `${p}: nothing of it is used in template/site/main.js`);
  }
  const calls = new Set([...list.matchAll(/\bP\.(\w+)/g)].map(m => m[1])), own = new Set([...main.matchAll(/\b(?:P|Partmoor)\.(\w+)/g)].map(m => m[1]).filter(n => n !== 'parts'));
  assert.deepEqual(sorted(calls), sorted(own), 'P.… in docs/shared-inventory.md, and in template/site/main.js');
});
test('the template makes nothing of its own that a part does, and sends nothing by itself', () => {
  assert.deepEqual(findNew(site.map(f => ({ path: f.replace('template/', ''), before: null, after: read(f) }))), []);
  assert.equal(GAME.stats, null); assert.equal(GAME.pin, null, 'the copy gets its own'); assert.ok(!existsSync(new URL('template/site/partmoor', root)), 'copies of the parts belong in the game, not here');
});
test('the template calls the shared checks, with scripts it has, and deploys nothing', () => {
  const yml = read('template/.github/workflows/check.yml'), { scripts } = JSON.parse(read('template/package.json'));
  assert.match(yml, /uses: sunososobro-hub\/partmoor\/\.github\/workflows\/web-game-pr-check\.yml@[0-9a-f]{40}\n/); assert.ok(read('template/.github/workflows/reuse.yml').includes('partmoor/.github/workflows/reuse.yml@main'));
  const checks = JSON.parse(/checks: >-\n([\s\S]*?\])\n/.exec(yml)[1]); assert.deepEqual(checks.map(c => c.name), ['unit', 'play']);
  for (const c of checks) for (const [, run, name] of c.run.matchAll(/npm (run )?([\w:]+)/g)) assert.ok(scripts[name], `npm ${run ?? ''}${name}`);
  assert.deepEqual(sorted(readdirSync(new URL('template/.github/workflows/', root))), ['check.yml', 'reuse.yml']);
});
test('a change to anything of the template runs its browser test', () => {
  const got = touches('template');
  for (const f of [...GAME.parts.map(p => `dist/${p}.js`), ...GAME.parts.map(p => 'src/' + fileOf(p)), ...site, 'scripts/vendor.mjs', ...['tools', 'test'].flatMap(d => readdirSync(new URL(`template/${d}/`, root)).map(f => `template/${d}/${f}`))]) assert.ok(got.has(f), `${f}: write it at the top of test/template.mjs`);
});
