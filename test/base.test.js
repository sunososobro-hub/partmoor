// src/base/ is what parts may share, and the only thing they may import besides what is in vendor/.
import test from 'node:test'; import assert from 'node:assert/strict'; import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'; import { spawnSync } from 'node:child_process'; import { tmpdir } from 'node:os'; import path from 'node:path';
const src = new URL('../src/', import.meta.url), all = readdirSync(src, { recursive: true }).map(f => f.replaceAll('\\', '/')).filter(f => f.endsWith('.js'));
const parts = all.filter(f => f.includes('/') && !f.startsWith('base/')), base = all.filter(f => f.startsWith('base/'));
// import … from 'x', export … from 'x', import 'x', import('./x'): at the start of a line, so the examples in comments do not count
const IMPORTS = /^[ \t]*(?:import|export)\b[^'";]*?\bfrom[ \t]*['"]([^'"]+)['"]|^[ \t]*import[ \t]*['"]([^'"]+)['"]|\bimport\(\s*['"](\.[^'"]*)['"]/gm;

test('a part imports no other part, only src/base/ and vendor/', () => {
  const may = ['base/', '../vendor/'].map(d => new URL(d, src).href);
  for (const f of parts) for (const [, a, b, c] of readFileSync(new URL(f, src), 'utf8').matchAll(IMPORTS)) {
    const to = new URL(a ?? b ?? c, new URL(f, src)).href; assert.ok(may.some(d => to.startsWith(d)), `src/${f} imports ${a ?? b ?? c}`);
  }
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
    for (const d of ['scripts/build.mjs', 'src', 'vendor', 'package.json']) cpSync(new URL('../' + d, import.meta.url), path.join(dir, d), { recursive: true });
    const build = () => spawnSync(process.execPath, ['scripts/build.mjs'], { cwd: dir, encoding: 'utf8' }), file = path.join(dir, 'src/av/engine.js'), code = readFileSync(file, 'utf8');
    assert.equal(build().status, 0, build().stderr);
    for (const [bad, why] of [[code + '\nfunction unit() {}\n', /already been declared/], ["import { sunDirection } from '../world/sky/light.js';\n" + code, /does not know/], ["import { nothing } from '../base/math.js';\n" + code, /has no nothing/]]) {
      writeFileSync(file, bad); const r = build(); assert.notEqual(r.status, 0, String(why)); assert.match(r.stderr, why);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
