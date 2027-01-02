// Work of others keeps its licence: the second line of dist/<part>.js says which one, the full text goes wherever the code goes (scripts/notices.mjs, NOTICE).
import test from 'node:test'; import assert from 'node:assert/strict'; import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import path from 'node:path';
import { owed, readNotices } from '../scripts/notices.mjs'; import { layout } from '../scripts/layout.mjs';
const root = new URL('../', import.meta.url), read = f => readFileSync(new URL(f, root), 'utf8'), head = f => read('dist/' + f).split('(()=>{')[0].trim().split('\n').slice(1);
const APACHE = '/* with work of others, Apache-2.0: Copyright 2026 Max Liebscher. Changed here: see NOTICE. Full text: vendor/groundsjs.LICENSE in that repository */';

test('dist/: every part names the licence of what it took, MIT as before, GroundsJS as Apache-2.0', () => {
  const notices = readNotices(read); assert.ok(notices.length >= 15, String(notices.length));
  assert.deepEqual(head('concrete.js'), [APACHE]);
  for (const f of readdirSync(new URL('dist/', root)).filter(f => f !== 'concrete.js')) for (const line of head(f)) assert.match(line, /^\/\* with work of others, MIT: Copyright .+\. Full text: NOTICE in that repository \*\/$/, f);
  assert.deepEqual(head('input.js'), ['/* with work of others, MIT: Copyright (c) 2025 Yoann Moinet <yoann.moinet@gmail.com>. Full text: NOTICE in that repository */']);
  assert.equal(owed(notices, 'save'), '');
});
test('a file of src/ under another licence says so at its top, what was changed, and NOTICE names it', () => {
  const src = new URL('src/', root), { all, ownerOf } = layout(src), notices = readNotices(read); let seen = 0;
  for (const f of all) {
    const text = read('src/' + f), spdx = text.match(/^\/\/ SPDX-License-Identifier: (\S+)$/m)?.[1]; if (!spdx || spdx === 'MIT') continue; seen++;
    const n = notices.find(n => n.about.includes('src/' + f)); assert.ok(n, `src/${f} is not in NOTICE`); assert.equal(n.licence, spdx, f);
    assert.ok(text.includes(`// SPDX-FileCopyrightText: ${n.who.replace('Copyright ', '')}\n`), `src/${f}: whose`); assert.match(text, /^\/\/ Modified for partmoor .+\n(\/\/ .*\n)*\/\/ .*\b[0-9a-f]{40}\b/m, `src/${f}: changed from what`); assert.match(text, /Changed: /);
    const part = (ownerOf(f) ?? f).split('/').pop(); assert.ok(head(part).some(l => l.includes(spdx)), part);
  }
  assert.ok(seen >= 2, String(seen));
});
test('a wrong licence, a missing text or the wrong text stops the build', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'notices-'));
  try {
    for (const d of ['scripts', 'src', 'dist', 'vendor', 'package.json', 'NOTICE']) cpSync(new URL('../' + d, import.meta.url), path.join(dir, d), { recursive: true });
    const build = (...more) => spawnSync(process.execPath, ['scripts/build.mjs', ...more], { cwd: dir, encoding: 'utf8' }), notice = read('NOTICE'), at = f => path.join(dir, f), from = notice.indexOf('src/world/land/concrete/close.js'), swap = (a, b) => notice.slice(0, from) + notice.slice(from).replace(a, b);
    assert.equal(build('--check').status, 0, build('--check').stderr);
    for (const [bad, why] of [[swap('Apache License, Version 2.0\n', 'Some Licence\n'), /no licence this knows/], [swap('Apache License, Version 2.0\n', 'MIT License\n'), /not the full text of MIT/], [swap(/^Full text: .+\n/m, ''), /needs a line "Full text/], [swap('vendor/groundsjs.LICENSE', 'vendor/acorn.LICENSE'), /not the full text of Apache-2\.0/]]) {
      writeFileSync(at('NOTICE'), bad); const r = build(); assert.notEqual(r.status, 0, String(why)); assert.match(r.stderr, why);
    }
    writeFileSync(at('NOTICE'), notice); rmSync(at('vendor/groundsjs.LICENSE')); const r = build('--check'); assert.notEqual(r.status, 0); assert.match(r.stderr, /groundsjs\.LICENSE is missing/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('a copy for a game takes NOTICE and every licence it points at along', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'copy-')), git = (...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
  try {
    for (const d of ['scripts', 'dist', 'vendor', 'package.json', 'NOTICE', 'LICENSE']) cpSync(new URL('../' + d, import.meta.url), path.join(dir, d), { recursive: true });
    git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'x'); const to = mkdtempSync(path.join(tmpdir(), 'game-'));
    try {
      const r = spawnSync(process.execPath, ['scripts/vendor.mjs', to, 'concrete', 'ground'], { cwd: dir, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr);
      assert.deepEqual(readdirSync(to).sort(), ['LICENSE', 'NOTICE', 'VERSION', 'concrete.js', 'ground.js', 'groundsjs.LICENSE']); assert.equal(readFileSync(path.join(to, 'groundsjs.LICENSE'), 'utf8'), read('vendor/groundsjs.LICENSE'));
    } finally { rmSync(to, { recursive: true, force: true }); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('the full text of Apache-2.0 is there, and the other texts too', () => { for (const n of readNotices(read)) if (n.file) assert.ok(existsSync(new URL(n.file, root))); assert.match(read('vendor/groundsjs.LICENSE'), /TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION/); });
