// release.mjs, run on a copy of the repo's shape: it must never point a game at HEAD when the commit was mistyped.
import test from 'node:test'; import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { execFileSync, spawnSync } from 'node:child_process'; import { tmpdir } from 'node:os'; import path from 'node:path';
test('release: a mistyped commit changes nothing', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'release-')), git = (...a) => execFileSync('git', a, { cwd: dir, stdio: 'pipe' });
  try {
    mkdirSync(path.join(dir, 'scripts')); cpSync(new URL('../scripts/release.mjs', import.meta.url), path.join(dir, 'scripts/release.mjs')); writeFileSync(path.join(dir, 'versions.json'), '{ "default": null }\n');
    git('init', '-q'); git('add', '.'); git('-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'x');
    for (const bad of ['6c83c', 'main~3', 'v1.0', 'ABCDEF1']) {
      const r = spawnSync(process.execPath, ['scripts/release.mjs', 'default', bad], { cwd: dir, encoding: 'utf8' });
      assert.equal(r.status, 1, bad); assert.match(r.stderr, /not a commit/, bad); assert.deepEqual(JSON.parse(readFileSync(path.join(dir, 'versions.json'))), { default: null });
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
