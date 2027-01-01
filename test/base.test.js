// src/base/ is what parts may share, and the only thing they may import besides what is in vendor/ and, for a big part, its own files.
import test from 'node:test'; import assert from 'node:assert/strict'; import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'; import { spawnSync } from 'node:child_process'; import { tmpdir } from 'node:os'; import path from 'node:path'; import { layout } from '../scripts/layout.mjs';
const src = new URL('../src/', import.meta.url), { all, ownerOf } = layout(src);
const parts = all.filter(f => f.includes('/') && !f.startsWith('base/') && !ownerOf(f)), own = all.filter(ownerOf), base = all.filter(f => f.startsWith('base/'));
// import … from 'x', export … from 'x', import 'x', import('./x'): at the start of a line, so the examples in comments do not count
const IMPORTS = /^[ \t]*(?:import|export)\b[^'";]*?\bfrom[ \t]*['"]([^'"]+)['"]|^[ \t]*import[ \t]*['"]([^'"]+)['"]|\bimport\(\s*['"](\.[^'"]*)['"]/gm;

test('a part imports no other part, only src/base/, vendor/ and its own files', () => {
  const check = (f, may) => { for (const [, a, b, c] of readFileSync(new URL(f, src), 'utf8').matchAll(IMPORTS)) {
    const to = new URL(a ?? b ?? c, new URL(f, src)).href; assert.ok(may.some(d => to.startsWith(new URL(d, src).href)), `src/${f} imports ${a ?? b ?? c}`);
  } };
  for (const f of parts) check(f, ['base/', '../vendor/', f.replace(/\.js$/, '/')]);
  assert.ok(own.length);
  for (const f of own) check(f, ['base/', ownerOf(f).replace(/\.js$/, '/')]);
});
test('src/base/ holds only small sums: no imports, no state, no three.js, no DOM', () => {
  assert.ok(base.length);
  for (const f of base) {
    const code = readFileSync(new URL(f, src), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    assert.doesNotMatch(code, /\bimport\b|^(?:export )?(?:let|var)\b|\b(?:THREE|TSL|window|document|globalThis|navigator|localStorage)\b/m, f);
  }
});
test('build: what is shared stays inside dist/<part>.js, and a clash of names or a part importing a part stops it', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'base-'));
  try {
    for (const d of ['scripts', 'src', 'vendor', 'package.json', 'NOTICE']) cpSync(new URL('../' + d, import.meta.url), path.join(dir, d), { recursive: true });
    const build = () => spawnSync(process.execPath, ['scripts/build.mjs'], { cwd: dir, encoding: 'utf8' }), file = path.join(dir, 'src/av/engine.js'), code = readFileSync(file, 'utf8');
    assert.equal(build().status, 0, build().stderr);
    for (const [bad, why] of [[code + '\nfunction unit() {}\n', /already been declared/], ["import { sunDirection } from '../world/sky/light.js';\n" + code, /does not know/], ["import { nothing } from '../base/math.js';\n" + code, /has no nothing/]]) {
      writeFileSync(file, bad); const r = build(); assert.notEqual(r.status, 0, String(why)); assert.match(r.stderr, why);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('build: the files of a big part go into its one dist/ file, and what would go wrong there stops the build', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'own-'));
  try {
    for (const d of ['scripts', 'src', 'vendor', 'package.json', 'NOTICE']) cpSync(new URL('../' + d, import.meta.url), path.join(dir, d), { recursive: true });
    const build = () => spawnSync(process.execPath, ['scripts/build.mjs'], { cwd: dir, encoding: 'utf8' }), at = f => path.join(dir, 'src/world/land', f), was = readFileSync(at('forest/bank.js'), 'utf8');
    assert.equal(build().status, 0, build().stderr);
    for (const [bad, why] of [
      [was + '\nfunction forestQuads() {}\n', /two functions named forestQuads/],
      ["import { createGrass } from '../grass.js';\n" + was, /does not know/],
      ["import { nothing } from './noise.js';\n" + was, /has no nothing/],
      ["import { hash as chance } from './noise.js';\n" + was, /keep their names/],
    ]) { writeFileSync(at('forest/bank.js'), bad); const r = build(); assert.notEqual(r.status, 0, String(why)); assert.match(r.stderr, why); }
    writeFileSync(at('forest/bank.js'), was); writeFileSync(at('forest/left.js'), 'export const left = 1;\n');
    const r = build(); assert.notEqual(r.status, 0); assert.match(r.stderr, /does not use src\/world\/land\/forest\/left\.js/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
