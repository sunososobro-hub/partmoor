// dist/ goes out without comments and blank space (docs/tools.md): nothing else may change, and whose work is in it must still be said.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, readdirSync } from 'node:fs';
import { strip } from '../scripts/strip.mjs'; import { layout } from '../scripts/layout.mjs'; import { parse } from '../vendor/acorn.mjs';
const root = new URL('../', import.meta.url), read = f => readFileSync(new URL(f, root), 'utf8'), dist = readdirSync(new URL('dist/', root)).filter(f => f.endsWith('.js'));

test('strip: only comments and blank space go; what would run together or lean on a line break stays apart', () => {
  for (const [from, to] of [
    ['const a = 1; // one\n/* two */ let b = a;', 'const a=1;let b=a;'],
    ['a = b + +c - -d + ++e;', 'a=b+ +c- -d+ ++e;'], ['a = b\n++c', 'a=b\n++c'], ['f = () => { return /* x\n */ 1; }', 'f=()=>{return\n1;}'],
    ['a = b / /x/.exec(c).length', 'a=b/ /x/.exec(c).length'], ['a = /x/ in b', 'a=/x/ in b'], ['a = 1 .toFixed()', 'a=1 .toFixed()'], ['if (a < !--b) c = a-- > b', 'if(a< !--b)c=a-- >b'],
    ['var 甲 = typeof 乙', 'var 甲=typeof 乙'], ['class A { #b = 1; static #c; d() { return #b in this; } }', 'class A{#b=1;static #c;d(){return #b in this;}}'],
    ['s = ` // kept  /* as\n it is */ ${ a /* gone */ } `', 's=` // kept  /* as\n it is */ ${a} `'], ["s = 'http://a  b'", "s='http://a  b'"]
  ]) assert.equal(strip(from), to);
  for (const bad of ['let a; let a;', 'f(']) assert.throws(() => strip(bad));
});
test('dist/: the first line says which version and where from, no comment after the first lines, and stripping it again changes nothing', () => {
  for (const f of dist) {
    const text = read('dist/' + f), at = text.indexOf('(()=>{'), comments = []; assert.match(text, new RegExp(`^/\\* partmoor \\d+\\.\\d+\\.\\d+ ${f.slice(0, -3)} \\| MIT \\| https://github\\.com/sunososobro-hub/partmoor \\| `), f);
    parse(text, { ecmaVersion: 2025, onComment: (block, t, start) => comments.push(start) });
    assert.ok(comments.length <= 2 && comments.every(c => c < at), `dist/${f}: a comment came through`); assert.equal(strip(text) + '\n', text.slice(at), f);
  }
});
// The full texts are in NOTICE, which goes wherever dist/ goes; the file itself names whose work it is
test('a part that says in src/ whose work it took says so in dist/ as well, and NOTICE has the full text', () => {
  const src = new URL('src/', root), { all, ownerOf } = layout(src), notice = read('NOTICE'), plain = s => s.replace(/©/g, '(c)'); let seen = 0;
  for (const f of all.filter(f => f.includes('/') && !f.startsWith('base/'))) {
    const part = (ownerOf(f) ?? f).split('/').pop().slice(0, -3), head = plain(read(`dist/${part}.js`).split('(()=>{')[0]);
    for (const [who] of plain(read('src/' + f)).matchAll(/Copyright \(c\) [\d-]+ [\p{L}.]+/gu)) { seen++; assert.ok(head.includes(who), `dist/${part}.js does not name ${who}: say "(and dist/${part}.js)" in its text in NOTICE`); assert.ok(plain(notice).includes(who), who); }
  }
  assert.ok(seen >= 9, `only ${seen}: did the pattern stop matching?`);
  assert.match(read('dist/input.js').split('(()=>{')[0], /Yoann Moinet/); assert.match(read('dist/rail.js').split('(()=>{')[0], /彭大海/); assert.match(read('dist/menu.js').split('(()=>{')[0], /Dendura/);
  for (const text of notice.split(/^(?=Copyright (?:\(c\)|©) )/m).slice(1)) assert.match(text, /^Copyright .+\n\nPermission is hereby granted[\s\S]+THE SOFTWARE IS PROVIDED "AS IS"/);
});
