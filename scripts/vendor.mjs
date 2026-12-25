// Copies the built parts into a game: node scripts/vendor.mjs <folder> [part ...]. Writes VERSION there, so everyone can see which one it is.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { execSync } from 'node:child_process';
const [to, ...parts] = process.argv.slice(2), root = fileURLToPath(new URL('../', import.meta.url)), git = c => execSync('git ' + c, { cwd: root, encoding: 'utf8' }).trim();
if (!to || !parts.length) { console.error('usage: node scripts/vendor.mjs <folder> <part> [part ...]'); process.exit(1); }
if (git('status --porcelain')) { console.error('commit first: a copy must point at a real version'); process.exit(1); }
mkdirSync(to, { recursive: true });
for (const p of parts) p === 'fingers' ? copyFileSync(path.join(root, 'tools/fingers.mjs'), path.join(to, 'fingers.mjs')) : copyFileSync(path.join(root, 'dist', p + '.js'), path.join(to, p + '.js'));   // fingers is a test tool, not a script for the page
for (const f of ['LICENSE', 'NOTICE']) copyFileSync(path.join(root, f), path.join(to, f));
const { version } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')), sha = git('rev-parse HEAD');
writeFileSync(path.join(to, 'VERSION'), `partmoor ${version}\n${sha}\n${parts.join(' ')}\nhttps://github.com/sunososobro-hub/partmoor (do not edit these copies; change partmoor and copy again)\n`);
console.log(`${parts.join(', ')} -> ${to} (${sha.slice(0, 8)})`);
