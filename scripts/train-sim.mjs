// The train of `rail` is somebody else's code, kept as it is in vendor/train_sim/ (pin.json says which commit, with a sha256 per file).
//   node scripts/train-sim.mjs check              is there a newer version there, and what changed in viewer.js
//   node scripts/train-sim.mjs update [commit]    take that commit (default: the newest), rebuild, run the tests of `rail`
// Never merged by itself: it is another person's program, so somebody reads the difference first. A changed licence stops `update`.
// build.mjs uses `extract` to cut the few declarations we call out of the untouched viewer.js into vendor/train_sim.mjs.
// TRAIN_SIM_REPO = another address of the same repository (a local clone, to try this out).
import { execFileSync, spawnSync } from 'node:child_process'; import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url), dir = new URL('vendor/train_sim/', root), read = u => readFileSync(u, 'utf8').replace(/\r\n/g, '\n');
/** What `rail` calls. Whatever these need from the file comes along by itself */
export const WANTED = ['drive', 'createRoute', 'createCar', 'motorNote', 'TRAM', 'RAIL_HEIGHT'];
export const sha256 = text => createHash('sha256').update(text).digest('hex');

/** The top-level declarations of a module: [{names, code, line}]. Each ends at its own `;` or at the first closing bracket in column 0 */
export function declarations(source) {
  const lines = source.split('\n'), out = [], bare = s => s.replace(/(['"`])(?:\\.|(?!\1).)*\1/g, "''").replace(/\/\/.*$/, '').trimEnd();
  for (let i = 0; i < lines.length; i++) {
    const head = /^(?:export )?(?:async )?(?:(function)\*?|(const|let|var|class))\s+([A-Za-z_$][\w$]*)/.exec(lines[i]);
    if (!head) continue;
    const first = bare(lines[i]), open = (first.match(/[{[(]/g) || []).length - (first.match(/[}\])]/g) || []).length;
    let end = i;
    if (!(open === 0 && /[;}]$/.test(first))) while (end + 1 < lines.length && !/^[}\])]/.test(lines[++end]));
    // `const A = 1, B = 2;` declares both
    const names = head[2] && head[2] !== 'class' && end === i ? [head[3], ...[...first.matchAll(/,\s*([A-Z_$][A-Z0-9_$]*)\s*=/g)].map(m => m[1])] : [head[3]];
    out.push({ names, code: lines.slice(i, end + 1).join('\n'), line: i + 1 }); i = end;
  }
  return out;
}

/** Names a piece of code declares for itself: variables, also taken apart, and parameters */
function locals(code) {
  const out = new Set(), add = list => { for (const piece of String(list).split(',')) { const name = /[A-Za-z_$][\w$]*/.exec(piece.split('=')[0]); if (name) out.add(name[0]); } };
  for (const m of code.matchAll(/\b(?:const|let|var)\s+(\[[^\]=]*\]|\{[^}=]*\}|[A-Za-z_$][\w$]*)/g)) add(m[1]);
  for (const m of code.matchAll(/(?:\(([^()]*)\)|(?<![\w$.])([A-Za-z_$][\w$]*))\s*=>/g)) add(m[1] ?? m[2]);
  return out;
}

/** The declarations `wanted` need, in the order of the file */
export function needed(source, wanted = WANTED) {
  const all = declarations(source), by = new Map(all.flatMap(d => d.names.map(n => [n, d]))), take = new Set(), todo = [...wanted];
  const missing = wanted.filter(n => !by.has(n)); if (missing.length) throw new Error(`viewer.js no longer has: ${missing.join(', ')}`);
  while (todo.length) {
    const d = by.get(todo.pop()); if (!d || take.has(d)) continue; take.add(d);
    const code = d.code.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').replace(/(['"])(?:\\.|(?!\1).)*\1/g, "''");
    const own = locals(code);   // a local of the same name is not the one outside (motorNote calls a parameter `start`)
    // names that are used: not a property (a.name) and not a key ({ name: … })
    for (const [, name] of code.replace(/([{,]\s*)[A-Za-z_$][\w$]*\s*:/g, '$1').matchAll(/(?<![\w$.]|[^.]\.)([A-Za-z_$][\w$]*)/g)) if (by.has(name) && !own.has(name)) todo.push(name);
  }
  return all.filter(d => take.has(d));
}

/** The text of vendor/train_sim.mjs: the licence, the declarations as they stand, and one line of export */
export function extract(source = read(new URL('viewer.js', dir)), licence = read(new URL('LICENSE', dir)), commit = JSON.parse(read(new URL('pin.json', dir))).commit) {
  return `/* Cut by scripts/build.mjs from vendor/train_sim/viewer.js, do not edit. https://github.com/pondahai/train_sim at ${commit}\n\n${licence.replace(/\r/g, '').trim()}\n*/\n`
    + `${needed(source).map(d => d.code.replace(/^export /, '').replace(/^[ \t]*\/\/.*\n/gm, '')).join('\n')}\nexport { ${WANTED.join(', ')} };\n`;
}

/** Names whose text differs between two versions, among those we use */
export function changed(before, after) {
  const text = s => new Map(needed(s).flatMap(d => d.names.map(n => [n, d.code]))), was = text(before);
  let now; try { now = text(after); } catch (e) { return [e.message]; }
  return [...new Set([...was.keys(), ...now.keys()])].filter(n => was.get(n) !== now.get(n));
}

function main([what, want]) {
  if (what !== 'check' && what !== 'update') { console.error('usage: node scripts/train-sim.mjs check | update [commit]'); process.exit(1); }
  const pin = JSON.parse(read(new URL('pin.json', dir))), tmp = mkdtempSync(path.join(tmpdir(), 'train-sim-'));
  const git = (...a) => execFileSync('git', a, { cwd: tmp, encoding: 'utf8', maxBuffer: 1 << 28 });
  try {
    git('clone', '-q', '--no-checkout', process.env.TRAIN_SIM_REPO || pin.repo, '.');
    const to = git('rev-parse', '--verify', `${want || 'origin/HEAD'}^{commit}`).trim(), show = from => { try { return execFileSync('git', ['show', `${to}:${from}`], { cwd: tmp, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; } };
    const theirs = Object.fromEntries(Object.entries(pin.files).map(([name, f]) => [name, show(f.from)]));
    const same = Object.keys(pin.files).filter(n => theirs[n] !== null && sha256(theirs[n]) === pin.files[n].sha256);
    console.log(`pinned  ${pin.commit}\n${want ? 'asked   ' : 'newest  '}${to}`);
    if (same.length === Object.keys(pin.files).length) return console.log('the files we take are the same: nothing to do');
    if (!same.includes('LICENSE')) { console.error('LICENSE has changed there (or is not there at all). Stopped: nothing was touched. Read it before going on.'); process.exitCode = 1; return; }
    if (theirs['viewer.js'] === null) { console.error(`${pin.files['viewer.js'].from} is not there any more. Stopped: nothing was touched.`); process.exitCode = 1; return; }
    const before = read(new URL('viewer.js', dir)), names = changed(before, theirs['viewer.js']);
    console.log(names.length ? `changed among what we use: ${names.join(', ')}` : 'viewer.js changed, but nothing that we use');
    if (what === 'check') {
      writeFileSync(path.join(tmp, 'ours.js'), before); writeFileSync(path.join(tmp, 'theirs.js'), theirs['viewer.js']);
      console.log(spawnSync('git', ['diff', '--no-index', '--stat', '-p', 'ours.js', 'theirs.js'], { cwd: tmp, encoding: 'utf8', maxBuffer: 1 << 28 }).stdout);
      return console.log(`to take it: node scripts/train-sim.mjs update ${to}`);
    }
    needed(theirs['viewer.js']);   // a missing function stops it before anything is written
    writeFileSync(new URL('viewer.js', dir), theirs['viewer.js']);
    writeFileSync(new URL('pin.json', dir), JSON.stringify({ ...pin, commit: to, files: { ...pin.files, 'viewer.js': { ...pin.files['viewer.js'], sha256: sha256(theirs['viewer.js']) } } }, null, 2) + '\n');
    const run = args => spawnSync(process.execPath, args, { cwd: fileURLToPath(root), stdio: 'inherit' }).status === 0;
    if (run(['scripts/build.mjs']) && run(['--test', 'test/rail.test.js'])) return console.log(`taken and the tests of rail pass. Read the difference (git diff vendor/train_sim), then open a pull request. Do not merge without reading it.`);
    console.error(`the tests did not pass with ${to}. Changed there: ${names.join(', ') || 'nothing we use'}. The new files are left in place to look at; git checkout vendor dist puts the old ones back.`); process.exitCode = 1;
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
