// Are the files that the parts need in the model library? needs.json (beside this folder) lists them; a missing one fails.
//   node needs-check.mjs --meshmoor <commit|main> [--partmoor <commit>] [--library <meshmoor checkout>] [part ...]
// --meshmoor  the library version the game uses (games/<game>/version.json there). Read from the list on line, r/<commit>.json
// --partmoor  the partmoor version the game uses: its needs.json is asked. Left out: the one of this checkout
// --library   read a git checkout of meshmoor instead of the list on line (then any git name will do for --meshmoor)
// part ...    only the parts the game has; none given: all. A part that needs no file passes
// --base      another address for the list on line
// Exit 0: all there. 1: files are missing. 2: could not check, which is not a pass.
import { execFileSync } from 'node:child_process'; import { existsSync, readFileSync } from 'node:fs'; import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url)), BASE = 'https://models.jovenven.com/';
const RAW = 'https://raw.githubusercontent.com/sunososobro-hub/partmoor/';
const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
const full = v => /^[0-9a-f]{40}$/.test(v);

/** The paths a game can ask the library for at one commit of a checkout: what tools/r2/upload.py of meshmoor lists, old places included. */
export function libraryFiles(dir, ref) {
  const commit = git(dir, 'rev-parse', '--verify', `${ref}^{commit}`).trim(), here = [];
  for (const row of git(dir, 'ls-tree', '-r', '-z', commit).split('\0')) {
    if (!row) continue;
    const tab = row.indexOf('\t'), path = row.slice(tab + 1), [mode, kind] = row.split(' ');
    if (kind === 'blob' && mode !== '120000' && path.includes('/') && !/^(docs|tools|\.github|phone)\//.test(path)) here.push(path);
  }
  const files = new Set(here);
  let moved = [];   // [new, old]: a moved folder (ends in /) or file is listed at the old place too
  if (git(dir, 'ls-tree', '--name-only', commit, 'tools/r2/moved.json').trim()) moved = JSON.parse(git(dir, 'show', `${commit}:tools/r2/moved.json`));
  for (const [to, from] of moved) for (const path of here) if (to.endsWith('/') ? path.startsWith(to) : path === to) files.add(from + path.slice(to.length));
  return { commit, files };
}

async function json(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000), cache: 'no-store' });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

async function onlineFiles(ref, base) {
  if (ref !== 'main' && !full(ref)) throw new Error(`--meshmoor ${ref}: the list on line needs a 40-character commit or "main"`);
  const list = await json(base.replace(/\/?$/, '/') + (ref === 'main' ? 'v/main.json' : `r/${ref}.json`));
  if (!list?.files || !Object.keys(list.files).length) throw new Error('the list on line has no files');
  return { commit: list.ref || ref, files: new Set(Object.keys(list.files)) };
}

/** needs.json of one partmoor version: {part: [paths]} */
async function needsAt(version) {
  let text;
  if (!version) text = readFileSync(ROOT + 'needs.json', 'utf8');
  else {
    const none = `partmoor ${version} has no needs.json (older than the list). Leave --partmoor out to ask with this checkout's list`;
    let commit = null;
    try { commit = git(ROOT, 'rev-parse', '--verify', '-q', `${version}^{commit}`).trim(); } catch { /* not in this checkout */ }
    if (commit) { if (!git(ROOT, 'ls-tree', '--name-only', commit, 'needs.json').trim()) throw new Error(none); text = git(ROOT, 'show', `${commit}:needs.json`); }
    else {
      if (!full(version)) throw new Error(`--partmoor ${version}: not in this checkout; give the 40-character commit`);
      try { return (await json(`${RAW}${version}/needs.json`)).parts; } catch (e) { throw new Error(e.message.endsWith(': 404') ? none + ' (or there is no such commit)' : e.message); }
    }
  }
  return JSON.parse(text).parts;
}

/** @returns [[part, path]] that `files` does not have */
export const missing = (needs, files, parts = Object.keys(needs)) => parts.flatMap(p => (Object.hasOwn(needs, p) ? needs[p] : []).filter(f => !files.has(f)).map(f => [p, f]));

async function main(argv) {
  const opts = {}, parts = [];
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i].match(/^--(meshmoor|partmoor|library|base)$/)?.[1];
    if (name) { opts[name] = argv[++i]; if (!opts[name] || opts[name].startsWith('-')) throw new Error(`--${name} needs a value`); }
    else if (argv[i].startsWith('-')) throw new Error('unknown option ' + argv[i]);
    else parts.push(argv[i]);
  }
  if (!opts.meshmoor) throw new Error('which library version? --meshmoor <commit|main>');
  const needs = await needsAt(opts.partmoor);
  if (!needs || !Object.keys(needs).length) throw new Error('needs.json lists nothing');
  for (const p of parts) if (!Object.hasOwn(needs, p) && !existsSync(`${ROOT}dist/${p}.js`)) throw new Error(`no part named ${p}`);
  const { commit, files } = opts.library ? libraryFiles(opts.library, opts.meshmoor) : await onlineFiles(opts.meshmoor, opts.base || BASE);
  const asked = parts.length ? parts : Object.keys(needs), gone = missing(needs, files, asked), what = `partmoor ${opts.partmoor || 'this checkout'}, meshmoor ${commit}`;
  if (gone.length) { console.error(`${what}: ${gone.length} missing\n` + gone.map(([p, f]) => `  ${p}: ${f}`).join('\n')); return 1; }
  console.log(`${what}: ${asked.reduce((n, p) => n + (Object.hasOwn(needs, p) ? needs[p].length : 0), 0)} files asked for, all there`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  try { process.exitCode = await main(process.argv.slice(2)); } catch (e) { console.error('needs-check could not check: ' + (e.stderr?.trim() || e.message)); process.exitCode = 2; }
}
