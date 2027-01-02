// needs.json against the sources, and scripts/needs-check.mjs against a made-up library.
import test from 'node:test'; import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { execFile, execFileSync } from 'node:child_process';
import http from 'node:http'; import { tmpdir } from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { layout } from '../scripts/layout.mjs'; import { libraryFiles, missing, missingBeside } from '../scripts/needs-check.mjs';
import { FOREST_KINDS, FOREST_SETS } from '../src/world/land/forest/kinds.js'; import { BANK_PLANTS, BANK_STONES } from '../src/world/land/forest/bank.js';

const root = new URL('../', import.meta.url), needs = JSON.parse(readFileSync(new URL('needs.json', root), 'utf8')).parts;
const NATURE = 'styles/modern/realistic/nature/', library = fileURLToPath(new URL('../meshmoor/', root)), here = existsSync(library + '.git') ? false : 'no model library here';

test('needs.json names real parts, with sorted paths and no doubles', () => {
  for (const [part, files] of Object.entries(needs)) {
    assert.ok(existsSync(new URL(`dist/${part}.js`, root)), part + ' is not a part');
    assert.deepEqual(files, [...new Set(files)].sort(), part);
    for (const f of files) assert.match(f, /^(base|styles)\/[\w/-]+\.(glb|bin|webp)$/, part);
  }
});

test('forest: every plant and stone it can grow is listed, near, middle and far', () => {
  const names = new Set([...Object.keys(FOREST_KINDS), ...BANK_PLANTS, ...BANK_STONES]);
  const folder = n => n === 'silvergrass' ? '' : n.startsWith('bank_') ? 'bank/' : FOREST_SETS.forest_trees.includes(n) ? 'forest_trees/' : 'forest/';
  const want = [...names].flatMap(n => ['', '_mid', '_far'].map(s => NATURE + folder(n) + n + s + '.glb'));
  assert.deepEqual(needs.forest.filter(f => f.endsWith('.glb')), want.sort());
});

test('a library file named in a part is listed', () => {
  const src = new URL('src/', root), { all, ownerOf } = layout(src), listed = new Set(Object.values(needs).flat().map(f => f.split('/').pop()));
  for (const file of all.filter(f => f.includes('/') && !f.startsWith('base/'))) {
    const part = ownerOf(file)?.split('/').pop() ?? file.split('/').pop().replace('.js', '');
    const named = [...readFileSync(new URL(file, src), 'utf8').matchAll(/\b[\w-]+\.(?:glb|bin|webp)\b/g)].map(m => m[0]);
    if (named.length) assert.ok(Object.hasOwn(needs, part), `${file} names ${named[0]}: give ${part} a list in needs.json`);
    for (const n of named) assert.ok(listed.has(n), `${file}: ${n} is in no list of needs.json`);
  }
});

test('the library beside this checkout has every file, and what its models point at', { skip: here }, async () => {
  const { files, read } = libraryFiles(library, 'HEAD');
  assert.deepEqual(missing(needs, files), []); assert.deepEqual((await missingBeside(needs, files, read)).gone, []);
});

// a model that holds nothing but the addresses of its pictures
const model = (...uris) => { const j = Buffer.from(JSON.stringify({ images: uris.map(uri => ({ uri })) })), head = Buffer.alloc(20); head.write('glTF'); head.writeUInt32LE(j.length, 12); return Buffer.concat([head, j]); };

// a small partmoor and a small library of their own
function world(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'needs-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const put = (f, text = f.endsWith('.glb') ? model() : 'x') => { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); };
  const git = (repo, ...a) => execFileSync('git', ['-C', path.join(dir, repo), '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8' }).trim();
  const commit = repo => { git(repo, 'add', '-A'); git(repo, 'commit', '-qm', 'x'); return git(repo, 'rev-parse', 'HEAD'); };
  const list = parts => put('parts/needs.json', JSON.stringify({ parts }));
  mkdirSync(path.join(dir, 'parts/scripts'), { recursive: true }); mkdirSync(path.join(dir, 'lib'));
  copyFileSync(new URL('scripts/needs-check.mjs', root), path.join(dir, 'parts/scripts/needs-check.mjs'));
  for (const p of ['lamp', 'post', 'plain']) put(`parts/dist/${p}.js`);
  git('parts', 'init', '-q'); git('lib', 'init', '-q');
  const run = (...args) => new Promise(done => execFile(process.execPath, [path.join(dir, 'parts/scripts/needs-check.mjs'), ...args], (e, out, err) => done({ code: e ? e.code : 0, text: out + err })));
  return { dir, put, git, commit, list, run };
}

test('needs-check: a missing file fails, by either version, and moved files count at their old place', async t => {
  const w = world(t), lib = path.join(w.dir, 'lib');
  w.list({ lamp: ['base/a/lamp.glb'] }); const first = w.commit('parts');
  w.list({ lamp: ['base/a/lamp.glb'], post: ['styles/x/post.glb'] }); w.commit('parts');
  w.put('lib/base/a/lamp.glb'); w.put('lib/docs/skip.glb'); w.put('lib/top.glb'); const before = w.commit('lib');
  w.put('lib/styles/y/post.glb'); w.put('lib/tools/r2/moved.json', JSON.stringify([['styles/y/', 'styles/x/']])); const after = w.commit('lib');
  assert.deepEqual([...libraryFiles(lib, after).files].sort(), ['base/a/lamp.glb', 'styles/x/post.glb', 'styles/y/post.glb']);
  let r = await w.run('--library', lib, '--meshmoor', before); assert.equal(r.code, 1, r.text); assert.match(r.text, /post: styles\/x\/post\.glb/);
  r = await w.run('--library', lib, '--meshmoor', after); assert.equal(r.code, 0, r.text); assert.match(r.text, /2 files asked for/);
  r = await w.run('--library', lib, '--meshmoor', before, '--partmoor', first); assert.equal(r.code, 0, 'the older parts ask for less: ' + r.text);
  r = await w.run('--library', lib, '--meshmoor', before, 'lamp', 'plain'); assert.equal(r.code, 0, 'only the parts the game has: ' + r.text);
});

test('needs-check: the pictures a model points at, as that version has it', async t => {
  const w = world(t), lib = path.join(w.dir, 'lib'); w.list({ lamp: ['styles/x/lamp.glb'] });
  w.put('lib/styles/x/lamp.glb', model('tex/c.webp', 'data:,')); w.put('lib/styles/x/tex/c.webp'); const first = w.commit('lib');
  w.put('lib/styles/x/lamp.glb', model('tex/c.webp', '../shared%20n.webp')); const second = w.commit('lib');
  let r = await w.run('--library', lib, '--meshmoor', first); assert.equal(r.code, 0, r.text); assert.match(r.text, /and 1 that the models point at/);
  r = await w.run('--library', lib, '--meshmoor', second); assert.equal(r.code, 1, r.text); assert.match(r.text, /lamp: styles\/shared n\.webp/);
  w.put('lib/styles/y/lamp.glb', model()); w.put('lib/tools/r2/moved.json', JSON.stringify([['styles/y/', 'styles/z/']])); const moved = w.commit('lib');
  w.list({ lamp: ['styles/z/lamp.glb'] }); r = await w.run('--library', lib, '--meshmoor', moved); assert.equal(r.code, 0, 'read under its old name: ' + r.text);
});

test('needs-check: the list on line', async t => {
  const w = world(t), ref = 'a'.repeat(40), pages = { [`/r/${ref}.json`]: { ref, files: { 'base/a/lamp.glb': '1.glb' } }, '/v/main.json': { ref: 'b'.repeat(40), files: { 'base/a/other.glb': '2.glb' } } };
  pages['/o/1.glb'] = model('tex/c.webp');
  const server = http.createServer((q, s) => pages[q.url] ? s.end(Buffer.isBuffer(pages[q.url]) ? pages[q.url] : JSON.stringify(pages[q.url])) : s.writeHead(404).end()).listen(0); t.after(() => server.close());
  await new Promise(ok => server.once('listening', ok)); const base = `http://127.0.0.1:${server.address().port}`;
  w.list({ lamp: ['base/a/lamp.glb'] });
  let r = await w.run('--base', base, '--meshmoor', ref); assert.equal(r.code, 1, r.text); assert.match(r.text, /base\/a\/tex\/c\.webp/);
  pages[`/r/${ref}.json`].files['base/a/tex/c.webp'] = '3.webp';
  r = await w.run('--base', base, '--meshmoor', ref); assert.equal(r.code, 0, r.text);
  r = await w.run('--base', base, '--meshmoor', 'main'); assert.equal(r.code, 1, r.text); assert.match(r.text, /lamp\.glb/);
  r = await w.run('--base', base, '--meshmoor', 'c'.repeat(40)); assert.equal(r.code, 2, 'a list that cannot be read is no pass: ' + r.text);
});

test('needs-check: what cannot be checked does not pass', async t => {
  const w = world(t), lib = path.join(w.dir, 'lib'); w.put('parts/x'); const old = w.commit('parts');
  w.list({ lamp: ['base/a/lamp.glb'] }); w.put('lib/base/a/lamp.glb', 'broken'); w.commit('lib');
  for (const [args, why] of [[[], /--meshmoor/], [['--meshmoor'], /needs a value/], [['--meshmoor', 'HEAD'], /40-character/], [['--library', lib, '--meshmoor', 'nowhere'], /could not check/],
    [['--library', lib, '--meshmoor', 'HEAD', 'lmap'], /no part named lmap/], [['--library', lib, '--meshmoor', 'HEAD', '--partmoor', old], /has no needs\.json/], [['--all', '--meshmoor', 'main'], /unknown option/], [['--library', lib, '--meshmoor', 'HEAD'], /is not a GLB/]]) {
    const r = await w.run(...args); assert.equal(r.code, 2, args.join(' ') + ': ' + r.text); assert.match(r.text, why);
  }
});
