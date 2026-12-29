// Points a game, or "default", at a commit: node scripts/release.mjs <game|default> [commit|follow]. Then commit versions.json and push.
import { readFileSync, writeFileSync } from 'node:fs'; import { execSync } from 'node:child_process';
const [name, want] = process.argv.slice(2), git = c => execSync('git ' + c, { encoding: 'utf8' }).trim(), file = new URL('../versions.json', import.meta.url);
if (!/^[a-z0-9-]{1,32}$/.test(name || '')) { console.error('usage: node scripts/release.mjs <game|default> [commit|follow]'); process.exit(1); }
const v = JSON.parse(readFileSync(file, 'utf8'));
if (want === 'follow') { if (name === 'default') { console.error('default needs a commit'); process.exit(1); } delete v[name]; } else {
  if (want && !/^[0-9a-f]{7,40}$/.test(want)) { console.error(`not a commit: ${want} (7 to 40 of 0-9a-f, or follow)`); process.exit(1); }   // never release HEAD by mistake
  const sha = git(`rev-parse --verify ${want || 'HEAD'}^{commit}`);
  git(`cat-file -e ${sha}:dist/input.js`);
  if (!git(`branch -r --contains ${sha}`)) { console.error('push that commit first: the CDN can only serve what is on GitHub'); process.exit(1); }
  v[name] = sha;
}
writeFileSync(file, JSON.stringify(v, null, 2) + '\n'); console.log(v);
