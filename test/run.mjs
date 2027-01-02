// Runs the browser tests. How it works and how to add one: docs/tools.md.
//   node test/run.mjs                           every one, one after another (npm run test:browser)
//   node test/run.mjs water grass               only these
//   node test/run.mjs --pick 2/3                prints the names in batch 2 of 3
//   node test/run.mjs --pick 2/3 --since HEAD^1 the same, but only what the files changed since then can touch, and the smoke tests
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
import { layout } from '../scripts/layout.mjs';

const root = new URL('../', import.meta.url), read = f => readFileSync(new URL(f, root), 'utf8');

/** Every browser test and the seconds it takes on GitHub (2026-12-31). The seconds only share the work out evenly */
export const TESTS = {
  browser: 27, phone: 60, basics: 10, dash: 5, loader: 1, forest: 10, grass: 4, ground: 3, snow: 12, alpine: 2, relief: 2, grime: 6, bodylight: 3, lens: 8, drive: 17, ragdoll: 27,
  webgpu: 3, behind: 4, darklights: 8, spread: 4, outdoor: 30, stars: 11, water: 7, flowwater: 11, clearwater: 5, 'clearwater-scene': 17, underwaterview: 3, imprint: 30, pictures: 1, titlesign: 1, underwater: 18, starts: 15, shoal: 7, seawaves: 45, surf: 60, seaspray: 130, rail: 40, menu: 12, assets: 4, drivepad: 14, soundlist: 6, modelist: 8, homepage: 8, lossrecord: 3, boardview: 8, spots: 12, weather: 9, weatherstate: 9, rain: 9, concrete: 25, concreteclose: 38, pavingclose: 60, soilclose: 130, asphaltclose: 90, sandclose: 110, gravelclose: 70, fieldclose: 110, enter: 12, selfie: 14, bends: 6, detail: 12, bakedlight: 8, indoorreflect: 14, resolution: 3, template: 45,
};
/** Files beside them that are not tests, and why */
export const NOT_TESTS = { run: 'this file', touched: 'used by this file', 'sideways-play': 'the part of phone.mjs for sideways', same: 'helper of same.test.js', 'terrain-compare': 'takes pictures by hand, checks nothing' };
/** Run for every change: the loader the games start with, real fingers on a phone both ways and a computer, WebGPU and WebGL 2 */
export const SMOKE = ['loader', 'dash', 'webgpu'];
/** The workflow has to start this many (run.test.js looks) */
export const BATCHES = 3;

// A change here can break any of them
const SHARED = /^(src\/base\/|tools\/|scripts\/layout\.mjs$|\.github\/|loader\.js$|package(-lock)?\.json$|test\/(run|touched)\.mjs$)/;
// No browser test reads these (a demo page that one does read counts for it); `npm test` looks after them
const NO_BROWSER = /^(docs\/[^/]+\.md|[^/]+\.md|LICENSE|NOTICE|\.gitignore|versions\.json|needs\.json|demo\/[^/]+\.(jpg|html)|server\/[^/]+\.js|test\/([^/]+\.test\.js|same\.json)|template\/(README\.md|\.gitignore|\.github\/.+\.yml)|scripts\/(quota-check|release|reuse-check|vendor)\.mjs)$/;

const seen = new Map(), { all, ownerOf } = layout(new URL('src/', root));
const part = name => all.find(f => f.includes('/') && !f.startsWith('base/') && !ownerOf(f) && f.endsWith(`/${name}.js`));
const isTest = f => /^test\/[\w-]+\.mjs$/.test(f) && f.slice(5, -4) in TESTS;   // tests mention one another in comments, they do not use one another
/** The files of this repo that one file names, straight from its text */
function names(file) {
  if (!/\.(m?js|html)$/.test(file)) return [];
  const text = read(file), out = [], dist = file.match(/^dist\/(\w+)\.js$/);
  if (dist) return part(dist[1]) ? [`src/${part(dist[1])}`] : [];   // built from there
  const found = file.startsWith('src/') ? [...text.matchAll(/\b(?:from|import)[ (]*'([^']+)'/g)].map(m => m[1]) : text.match(/[\w./-]+\.(?:m?js|html|json)\b/g) ?? [];
  for (const name of found) for (const at of [new URL(name, new URL(file, root)), new URL(name.replace(/^\/+/, ''), root)]) {
    const to = at.href.startsWith(root.href) ? at.href.slice(root.href.length) : ''; if (to && !to.startsWith('node_modules/') && existsSync(at)) { if (!isTest(to)) out.push(to); break; }
  }
  return out;
}
/** Every file a test can touch: what it names, what those name, and so on */
export function touches(test) {
  if (!seen.has(test)) { const got = new Set(), next = [`test/${test}.mjs`]; while (next.length) { const f = next.pop(); if (!got.has(f)) { got.add(f); next.push(...names(f)); } } seen.set(test, got); }
  return seen.get(test);
}
/** The tests a change needs. A file nobody knows means all of them */
export function wanted(changed) {
  const every = Object.keys(TESTS), need = new Set(SMOKE);
  for (const f of changed) {
    const hit = SHARED.test(f) ? every : every.filter(t => touches(t).has(f));
    if (!hit.length && !NO_BROWSER.test(f)) return every;
    for (const t of hit) need.add(t);
  }
  return every.filter(t => need.has(t));
}
/** What of a change says something. A new version writes its number into every file of dist/, a new test its line into TESTS here: that changes
 *  none of the other parts, and no other test. `was` and `is` read a file before and after, null where there is none */
export function meant(files, was, is) {
  const version = read => JSON.parse(read('package.json') ?? '{}').version, before = version(was), after = version(is);
  const bare = (text, v) => text.replace(`/* partmoor ${v} `, '/* partmoor ').replaceAll(`='${v}';`, "='';");
  const table = /export const TESTS = \{[^}]*\};/, entries = text => new Set(text.match(table)[0].match(/[\w-]+'?: [\d.]+/g).map(e => e.match(/[\w-]+/)[0]));
  return files.flatMap(f => {
    if (/^scripts\/(build|strip)\.mjs$/.test(f)) return [];   // what they make lies in dist/, and `npm test` looks that the two agree
    const old = was(f), now = is(f); if (old === null || now === null) return [f];
    if (/^dist\/[^/]+\.js$/.test(f)) return bare(old, before) === bare(now, after) ? [] : [f];
    if (f === 'package.json') { const rest = t => JSON.stringify({ ...JSON.parse(t), version: '', description: '' }); return rest(old) === rest(now) ? [] : [f]; }
    if (f === 'test/run.mjs' && table.test(old) && old.replace(table, '') === now.replace(table, '')) { const had = entries(old); return [...entries(now)].filter(t => !had.has(t)).map(t => `test/${t}.mjs`); }
    return [f];
  });
}
/** Shares tests out over n batches, the longest first, each to the batch with the least to do. A few tests fill only the first
 *  batches, no fuller than when all the tests run: a batch with nothing in it gives its computer back at once */
export function share(tests, n) {
  const sum = list => list.reduce((s, t) => s + TESTS[t], 0), used = Math.min(n, Math.ceil(sum(tests) / (sum(Object.keys(TESTS)) / n)) || 1);
  const batches = Array.from({ length: used }, () => ({ s: 0, tests: [] }));
  for (const t of [...tests].sort((a, b) => TESTS[b] - TESTS[a] || (a < b ? -1 : 1))) { const b = batches.reduce((x, y) => y.s < x.s ? y : x); b.s += TESTS[t]; b.tests.push(t); }
  return Array.from({ length: n }, (_, i) => batches[i]?.tests ?? []);
}

function run(tests) {
  const dir = mkdtempSync(path.join(tmpdir(), 'partmoor-')), list = path.join(dir, 'touched'), red = [];
  for (const t of tests) {
    const from = performance.now(); rmSync(list, { force: true });
    const { status, signal } = spawnSync(process.execPath, ['--import', new URL('touched.mjs', import.meta.url).href, `test/${t}.mjs`], { cwd: root, stdio: 'inherit', env: { ...process.env, TOUCHED: list } });
    if (status !== 0) red.push(`${t}: ${signal ?? 'exit ' + status}`);
    // a file the test read that touches() missed would let a change to it slip by
    else for (const f of existsSync(list) ? readFileSync(list, 'utf8').split('\n').filter(Boolean) : []) if (!touches(t).has(f)) red.push(`${t}: reads ${f}, but nothing names it. Write that path in full in test/${t}.mjs (a comment will do)`);
    console.log(`-- ${t} ${((performance.now() - from) / 1000).toFixed(1)} s`);
  }
  rmSync(dir, { recursive: true, force: true });
  if (red.length) { console.error('RED\n' + red.join('\n')); process.exit(1); }
  console.log(`browser tests: ${tests.length} ok`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2), after = k => args.includes(k) ? args[args.indexOf(k) + 1] : undefined, pick = after('--pick'), since = after('--since');
  if (pick) {
    const [i, n] = pick.split('/').map(Number); if (!(i >= 1 && i <= n && n === BATCHES)) throw new Error(`--pick ${pick}: want 1/${BATCHES} to ${BATCHES}/${BATCHES}`);
    // both names of a moved file count; -z leaves odd names as they are
    const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'ignore'] });
    const at = commit => f => { try { return git('show', `${commit}:${f}`); } catch { return null; } };
    const tests = since ? wanted(meant(git('diff', '--name-only', '--no-renames', '-z', since, 'HEAD').split('\0').filter(Boolean), at(since), at('HEAD'))) : Object.keys(TESTS);
    console.log(share(tests, n)[i - 1].join(' '));
  } else {
    const odd = args.filter(t => !(t in TESTS)); if (odd.length) throw new Error(`no such browser test: ${odd.join(', ')}`);
    run(args.length ? args : Object.keys(TESTS));
  }
}
