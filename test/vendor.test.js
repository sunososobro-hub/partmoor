// vendor.mjs --check: which version each copied file is, and a warning when they differ. It copies nothing.
import test from 'node:test'; import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'; import { spawnSync } from 'node:child_process'; import { tmpdir } from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const script = fileURLToPath(new URL('../scripts/vendor.mjs', import.meta.url));

test('vendor --check lists every file with its version and warns only when they are mixed', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'vendor-')), check = () => spawnSync(process.execPath, [script, '--check', dir], { encoding: 'utf8' });
  try {
    const built = readFileSync(new URL('../dist/save.js', import.meta.url), 'utf8'), version = /^\/\* partmoor (\S+) /.exec(built)[1];
    writeFileSync(path.join(dir, 'save.js'), built); mkdirSync(path.join(dir, 'net')); writeFileSync(path.join(dir, 'net/own.js'), '// copied by hand\n');
    let r = check(); assert.equal(r.status, 0, r.stderr); assert.equal(r.stderr, ''); assert.match(r.stdout, /\?\tnet\/own\.js/); assert.ok(r.stdout.includes(`${version}\tsave.js`));
    writeFileSync(path.join(dir, 'net/old.js'), '/* partmoor 0.7.0 stats | built */\n');
    r = check(); assert.equal(r.status, 0); assert.match(r.stdout, /0\.7\.0\tnet\/old\.js/); assert.ok(r.stderr.includes(`mixes 2 versions of partmoor (0.7.0, ${version})`), r.stderr);
    assert.deepEqual(readdirSync(dir).sort(), ['net', 'save.js'], 'nothing is copied');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
