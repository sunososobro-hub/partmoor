// Copies the built parts into a game: node scripts/vendor.mjs <folder> [part ...]. Writes VERSION there, so everyone can see which one it is.
// Then says which version each part in that folder is, and warns when they differ. Only look, copy nothing: node scripts/vendor.mjs --check <folder>
import { closeSync, copyFileSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, writeFileSync } from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { execSync } from 'node:child_process'; import { readNotices } from './notices.mjs';
/** One line per .js file under `dir` (the version is in the first line build.mjs writes), then a warning when there is more than one */
function versions(dir) {
  const head = file => { const b = Buffer.alloc(200), fd = openSync(file, 'r'); try { return b.toString('utf8', 0, readSync(fd, b, 0, b.length, 0)); } finally { closeSync(fd); } };
  const walk = at => readdirSync(path.join(dir, at), { withFileTypes: true }).flatMap(e => e.name.startsWith('.') || e.name === 'node_modules' ? [] : e.isDirectory() ? walk(path.join(at, e.name)) : e.name.endsWith('.js') ? [path.join(at, e.name)] : []);
  const found = new Set();
  for (const f of walk('').sort()) { const v = /^\/\* partmoor (\S+) /.exec(head(path.join(dir, f)))?.[1]; if (v) found.add(v); console.log(`  ${v ?? '?'}\t${f}`); }
  if (found.size > 1) console.warn(`warning: ${dir} mixes ${found.size} versions of partmoor (${[...found].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).join(', ')}): copy all its parts again in one go`);
}
if (process.argv[2] === '--check') {
  if (!process.argv[3]) { console.error('usage: node scripts/vendor.mjs --check <folder>'); process.exit(1); }
  versions(process.argv[3]); process.exit(0);
}
const [to, ...parts] = process.argv.slice(2), root = fileURLToPath(new URL('../', import.meta.url)), git = c => execSync('git ' + c, { cwd: root, encoding: 'utf8' }).trim();
if (!to || !parts.length) { console.error('usage: node scripts/vendor.mjs <folder> <part> [part ...]'); process.exit(1); }
if (git('status --porcelain')) { console.error('commit first: a copy must point at a real version'); process.exit(1); }
mkdirSync(to, { recursive: true });
// two that are no parts: fingers is a test tool, never for the page; loader is what brings the parts from the CDN
for (const p of parts) { const from = p === 'fingers' ? 'tools/fingers.mjs' : p === 'loader' ? `${p}.js` : `dist/${p}.js`; copyFileSync(path.join(root, from), path.join(to, path.basename(from))); }
for (const f of ['LICENSE', 'NOTICE']) copyFileSync(path.join(root, f), path.join(to, f));
// NOTICE goes along whole, so every licence it points at goes too, beside it
for (const f of new Set(readNotices(f => readFileSync(path.join(root, f), 'utf8')).map(n => n.file).filter(Boolean))) copyFileSync(path.join(root, f), path.join(to, path.basename(f)));
const { version } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')), sha = git('rev-parse HEAD');
writeFileSync(path.join(to, 'VERSION'), `partmoor ${version}\n${sha}\n${parts.join(' ')}\nhttps://github.com/sunososobro-hub/partmoor (do not edit these copies; change partmoor and copy again)\n`);
console.log(`${parts.join(', ')} -> ${to} (${sha.slice(0, 8)})`);
versions(to);
