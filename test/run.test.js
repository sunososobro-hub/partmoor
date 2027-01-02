// The browser tests are shared out over parallel jobs and picked by what a change touches (run.mjs). None may fall out on the way.
import test from 'node:test'; import assert from 'node:assert/strict'; import { spawnSync } from 'node:child_process'; import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { BATCHES, NOT_TESTS, SMOKE, TESTS, meant, share, touches, wanted } from './run.mjs';
const root = fileURLToPath(new URL('../', import.meta.url)), every = Object.keys(TESTS), read = f => readFileSync(path.join(root, f), 'utf8');

test('every browser test in test/ is in a batch, once', () => {
  const files = readdirSync(path.join(root, 'test')).filter(f => f.endsWith('.mjs')).map(f => f.slice(0, -4));
  assert.deepEqual(files.filter(f => !(f in NOT_TESTS)).sort(), [...every].sort(), 'put a new test/<name>.mjs with its seconds in TESTS of test/run.mjs');
  for (const f of Object.keys(NOT_TESTS)) assert.ok(files.includes(f), `${f} is gone: take it out of NOT_TESTS`);
  assert.deepEqual(share(every, BATCHES).flat().sort(), [...every].sort());
  assert.deepEqual(share(SMOKE, BATCHES), [[...SMOKE].sort((a, b) => TESTS[b] - TESTS[a]), ...Array(BATCHES - 1).fill([])], 'a few short ones share one batch');
  for (const t of every) assert.ok(TESTS[t] > 0, `${t}: how many seconds does it take?`);
  for (const t of SMOKE) assert.ok(every.includes(t), t);
});
test('the workflow starts every batch, and its job `test` is red unless all of them ran green', () => {
  const yml = read('.github/workflows/test.yml');
  assert.deepEqual(yml.match(/batch: \[([\d, ]+)\]/)[1].split(',').map(Number), Array.from({ length: BATCHES }, (_, i) => i + 1));
  assert.ok(yml.includes(`--pick \${{ matrix.batch }}/${BATCHES}`), 'the same number of batches in both places');
  const last = yml.slice(yml.indexOf('\n  test:\n')), jobs = [...yml.slice(yml.indexOf('\njobs:')).matchAll(/^ {2}([\w-]+):$/gm)].map(m => m[1]).filter(j => j !== 'test');
  assert.deepEqual(last.match(/needs: \[([\w, -]+)\]/)[1].split(', ').sort(), jobs.sort()); assert.match(last, /if: always\(\)/);
  for (const j of jobs) assert.ok(last.includes(`test "\${{ needs.${j}.result }}" = success`), j);
  assert.equal(JSON.parse(read('package.json')).scripts['test:browser'], 'node test/run.mjs', 'on your own computer: all of them');
});
test('a change to a part runs that part and the smoke tests, not the rest', () => {
  const has = (files, yes, no) => { const got = wanted(files); for (const t of [...yes, ...SMOKE]) assert.ok(got.includes(t), `${files}: ${t} is missing`); for (const t of no) assert.ok(!got.includes(t), `${files}: ${t} has nothing to do with it`); };
  has(['src/world/land/shoal.js', 'dist/shoal.js'], ['shoal', 'browser'], ['drive', 'ragdoll', 'outdoor', 'lens']);
  has(['src/world/land/ground/relief.js'], ['ground', 'relief', 'alpine', 'grime', 'flowwater'], ['drive', 'outdoor']);   // a big part's own file
  has(['src/control/buttons.js'], ['phone', 'basics', 'drive', 'ragdoll', 'browser'], ['outdoor', 'shoal']);   // only through dist/ and the demo pages
  has(['demo/underwater.html'], ['underwater'], ['browser', 'shoal']); has(['test/water.mjs'], ['water'], ['flowwater']); has(['test/clearwater-0.35.js'], ['clearwater-scene'], ['clearwater']);
  assert.deepEqual(wanted(['docs/land.md', 'README.md', 'versions.json', 'server/room.js', 'test/sit.test.js']), every.filter(t => SMOKE.includes(t)));
});
test('a new version and a new test are no change of the rest', () => {
  const file = (v, code) => `/* partmoor ${v} dash | MIT */\n${code};P.parts.dash='${v}';})();\n`, pack = (version, more = {}) => JSON.stringify({ version, description: version, ...more });
  const list = (more, batches = 3) => `a\nexport const TESTS = {\n  loader: 1, 'clear-scene': 2,${more}\n};\nconst B = ${batches};`;
  const left = (old, now) => meant(Object.keys(now), f => old[f] ?? null, f => now[f] ?? null), old = { 'package.json': pack('1.0.0'), 'dist/dash.js': file('1.0.0', 'x(1)'), 'test/run.mjs': list('') };
  assert.deepEqual(left(old, { 'package.json': pack('1.1.0'), 'dist/dash.js': file('1.1.0', 'x(1)'), 'test/run.mjs': list(' new: 9,') }), ['test/new.mjs']);
  assert.deepEqual(left(old, { 'package.json': pack('1.1.0', { type: 'module' }), 'dist/dash.js': file('1.1.0', 'x(2)'), 'test/run.mjs': list('', 4), 'dist/new.js': 'x' }), ['package.json', 'dist/dash.js', 'test/run.mjs', 'dist/new.js']);
  assert.deepEqual(meant(['scripts/build.mjs', 'scripts/strip.mjs'], () => '{}', () => '{ }'), []);
  assert.deepEqual(wanted(['test/same.json', 'needs.json', 'demo/nobody-reads.html']), every.filter(t => SMOKE.includes(t)));
});
test('what all of them share, and what nobody knows, runs them all', () => {
  for (const f of ['src/base/math.js', 'loader.js', 'package.json', 'tools/fingers.mjs', 'test/run.mjs', 'test/touched.mjs', 'scripts/layout.mjs', '.github/workflows/test.yml', '.github/workflows/perf.yml', 'new.txt', 'docs/new.js', 'test/new.mjs', 'src/world/land/gone.js'])
    assert.deepEqual(wanted(['docs/land.md', f]), every, f);
});
test('every part is touched by some browser test', () => {
  for (const f of readdirSync(path.join(root, 'dist'))) assert.ok(every.some(t => touches(t).has('dist/' + f)), `dist/${f}`);
});
test('the files a test reads are written down', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'partmoor-')), out = path.join(dir, 'out'), code = path.join(dir, 'a.mjs'), at = JSON.stringify(root);
  writeFileSync(code, `import { readFile } from 'node:fs/promises'; import fs, { readFileSync } from 'node:fs'; await readFile(${at} + 'src/index.js'); readFileSync(new URL('file://' + ${at} + 'dist/dash.js')); await new Promise(y => fs.readFile(${at} + 'demo/dash.html', y)); await readFile(${at} + 'none.js').catch(() => {});`);
  const { status, stderr } = spawnSync(process.execPath, ['--import', new URL('touched.mjs', import.meta.url).href, code], { env: { ...process.env, TOUCHED: out }, encoding: 'utf8' });
  assert.equal(status, 0, stderr); assert.deepEqual(readFileSync(out, 'utf8').split('\n').sort(), ['demo/dash.html', 'dist/dash.js', 'src/index.js']); rmSync(dir, { recursive: true });
});
