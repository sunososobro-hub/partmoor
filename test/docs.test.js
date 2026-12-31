// The manual is split: README.md is the front page, docs/<category>.md holds usage, choices and pitfalls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { layout } from '../scripts/layout.mjs';

const root = new URL('../', import.meta.url), read = f => readFileSync(new URL(f, root), 'utf8');
const pages = readdirSync(new URL('docs/', root)).filter(f => f.endsWith('.md')).map(f => 'docs/' + f);
const prose = f => read(f).replace(/^```[\s\S]*?^```/gm, '');
const anchors = f => prose(f).split('\n').filter(l => /^#{1,6} /.test(l)).map(l => l.replace(/^#+ /, '').trim().toLowerCase().replace(/[^\p{L}\p{N}\p{M}_ -]/gu, '').replace(/ /g, '-'));

test('every part is listed by one manual page, and README links that page', () => {
  const { all, ownerOf } = layout(new URL('src/', root)), readme = read('README.md');
  const parts = all.filter(f => !f.startsWith('base/') && !ownerOf(f)).map(f => f.split('/').pop().replace('.js', '')).filter(f => f !== 'index');
  const listed = pages.flatMap(f => [...(read(f).match(/^零件：.*$/m)?.[0].matchAll(/`([a-z]+)`/g) ?? [])].map(m => [m[1], f]));
  for (const p of parts) {
    const where = listed.filter(([name]) => name === p).map(([, f]) => f);
    assert.equal(where.length, 1, `${p}: put it on the 零件： line of one docs/<category>.md (found: ${where.join(', ') || 'none'})`);
    assert.ok(readme.includes(`](${where[0]})`), 'README does not link ' + where[0]);
  }
  for (const [name, f] of listed) assert.ok(parts.includes(name), `${f} lists ${name}, which is not a part`);
});

test('README stays the front page', () => {
  assert.deepEqual(prose('README.md').split('\n').filter(l => /^#{2,6} /.test(l)), ['## 說明書', '## 放進遊戲：兩種方式', '## 授權'], 'usage and pitfalls go in docs/<category>.md');
});

test('links between the manual pages lead somewhere', () => {
  for (const f of ['README.md', 'PARTS.md', ...pages]) for (const [, url] of prose(f).matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^[a-z]+:/.test(url)) continue;
    const [path, hash] = url.split('#'), to = path ? new URL(path, new URL(f, root)) : new URL(f, root);
    assert.ok(existsSync(to), `${f}: ${url} is missing`);
    if (hash && to.pathname.endsWith('.md')) assert.ok(anchors(to.href.slice(root.href.length)).includes(decodeURIComponent(hash).toLowerCase()), `${f}: no heading for ${url}`);
  }
});
