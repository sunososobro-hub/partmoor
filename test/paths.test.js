// The old paths (src/<part>.js) are public: every one must load and give the very same things as the file in its folder.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, readdirSync } from 'node:fs'; import { layout } from '../scripts/layout.mjs';
const src = new URL('../src/', import.meta.url), all = readdirSync(src, { recursive: true }).map(f => f.replaceAll('\\', '/')).filter(f => f.endsWith('.js'));
const { ownerOf } = layout(src), real = all.filter(f => f.includes('/') && !ownerOf(f)), name = f => f.split('/').pop().replace('.js', '');
// every old path there has ever been, written out: a part that is moved or renamed may not lose its line here
const OLD = ('actors batch board budget buttons caption config crowd dash drive engine forest grass grime ground horde indoor input keepshaders lens light loading loop models motion '
  + 'outdoor particles pause people pictures quality ragdoll rain random room save screen sendless share sit sound stats stills stream timing warmup water wear').split(' ');
globalThis.window ??= new EventTarget();

test('every old path gives exactly what the new one gives', async () => {
  assert.deepEqual(real.map(name).filter(p => !OLD.includes(p)).filter(p => all.includes(p + '.js')), [], 'a new part needs no old path');
  for (const p of OLD) {
    const to = real.filter(f => name(f) === p); assert.equal(to.length, 1, p + ': one file in a folder');
    const code = readFileSync(new URL(p + '.js', src), 'utf8').split('\n').filter(l => l && !l.startsWith('//'));
    assert.deepEqual(code, [`export * from './${to[0]}';`], p + ': the old path only forwards, so nothing runs twice');
    const a = await import(new URL(p + '.js', src)), b = await import(new URL(to[0], src));
    assert.deepEqual(Object.keys(a), Object.keys(b), p); assert.ok(Object.keys(a).length, p + ' exports something');
    for (const k of Object.keys(a)) assert.equal(a[k], b[k], `${p}.${k}`);
  }
});
test('index offers everything the old paths offered', async () => {
  const index = await import(new URL('index.js', src));
  for (const f of real) { const m = await import(new URL(f, src)); for (const k of Object.keys(m)) if (k in index) assert.equal(index[k], m[k], `${f}: ${k}`); }
});
test('no folder holds more than ten parts', () => {
  const n = {}; for (const f of real) { const d = f.slice(0, f.lastIndexOf('/')); n[d] = (n[d] || 0) + 1; }
  for (const [d, c] of Object.entries(n)) assert.ok(c <= 10, `src/${d}: ${c}`);
  assert.deepEqual(all.filter(f => !f.includes('/') && f !== 'index.js' && !OLD.includes(name(f))), [], 'the top of src/ holds only old paths');
});
