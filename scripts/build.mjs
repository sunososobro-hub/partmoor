// Turns each part in src/ into one plain <script> file in dist/, without comments and blank space (strip.mjs). `--check` fails if dist/ is out of date.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Script } from 'node:vm';
import { layout } from './layout.mjs';
import { extract, WANTED } from './train-sim.mjs';
import { strip } from './strip.mjs';
const root = new URL('../', import.meta.url), read = f => readFileSync(new URL(f, root), 'utf8');
const { version } = JSON.parse(read('package.json')), check = process.argv.includes('--check'), stale = [];
export const PARTS = ['screen', 'input', 'buttons', 'loading', 'config', 'light', 'outdoor', 'models', 'batch', 'crowd', 'horde', 'indoor', 'particles', 'rain', 'water', 'underwaterview', 'grass', 'ground', 'grime', 'lens', 'forest', 'sound', 'engine', 'pause', 'quality', 'budget', 'stats', 'room', 'board', 'save', 'random', 'loop', 'caption', 'dash', 'share', 'warmup', 'timing', 'stream', 'people', 'motion', 'wear', 'drive', 'actors', 'stills', 'sit', 'ragdoll', 'sendless', 'keepshaders', 'pictures', 'bodylight', 'titlesign', 'report', 'online', 'pace', 'startlog', 'follow', 'device', 'radio', 'sight', 'underwater', 'shoal', 'swim', 'rail', 'menu', 'cables', 'unstuck', 'assets', 'drivepad', 'soundlist', 'modelist', 'settings', 'scrub', 'lossrecord', 'boardview', 'spots', 'sideways', 'homepage', 'weather', 'seawaves', 'imprint', 'weatherstate', 'concrete', 'interact'];
// src/<part>.js only forwards the old path; the part itself is in a folder of src/
// src/<part>.js only forwards the old path; the part itself is in a folder of src/. A big part's own files (see layout.mjs) are not parts
const { all, ownerOf } = layout(new URL('src/', root)), files = all.filter(f => f.includes('/') && !f.startsWith('base/') && !ownerOf(f));
const source = part => { const hit = files.filter(f => f.endsWith(`/${part}.js`)); if (hit.length !== 1) throw new Error(`${part}: expected one file in a folder of src/, found ${hit.length}`); return `src/${hit[0]}`; };
// import line in src/ -> the same library, wrapped so it leaves no global behind
// train_sim's viewer.js stays as it is in vendor/train_sim/; what `rail` calls is cut out of it into vendor/train_sim.mjs
const train = extract(), trainFile = new URL('vendor/train_sim.mjs', root);
if (check) { let old = ''; try { old = read('vendor/train_sim.mjs'); } catch { /* missing */ } if (old !== train) stale.push('vendor/train_sim.mjs'); } else writeFileSync(trainFile, train);
const vendor = { [`import { ${WANTED.join(', ')} } from '../../../vendor/train_sim.mjs';`]: () =>
  `const { ${WANTED.join(', ')} } = (() => {\n${train.replace(/^export \{.*\n/m, '').trim()}\nreturn { ${WANTED.join(', ')} };\n})();`,
  "import { create as createStick } from '../../vendor/nipplejs.mjs';": () =>
  `/* nipplejs 1.0.4\n${read('vendor/nipplejs.LICENSE').trim()}\n*/\nconst createStick = (() => { const module = { exports: {} }, exports = module.exports;\n${read('vendor/nipplejs.js').trim()}\nreturn module.exports.create; })();` };
// src/base/ holds small sums that parts share (it is not a part). What a part imports from there is copied into its dist/ file,
// shut in so that only the names asked for are seen, and nothing of it is hung on Partmoor
const inline = (from, s) => s.replace(/^import \{ ([\w, ]+) \} from '((?:\.\.\/)+base\/[\w-]+\.js)';$/gm, (line, list, to) => {
  const at = new URL(to, new URL(from, root)); if (!at.href.startsWith(new URL('src/base/', root).href)) throw new Error(`${from}: ${to} is not in src/base/`);
  const code = readFileSync(at, 'utf8'); if (/^import /m.test(code)) throw new Error(`${to}: src/base/ imports nothing`);
  const has = [...code.matchAll(/^export (?:function|const) (\w+)/gm)].map(m => m[1]), wanted = list.split(',').map(x => x.trim().split(' as '));
  for (const [name] of wanted) if (!has.includes(name)) throw new Error(`${from}: ${to} has no ${name}`);
  return `const { ${wanted.map(([name, as]) => as ? `${name}: ${as}` : name).join(', ')} } = (() => {\n${code.replace(/^export /gm, '').trim()}\nreturn { ${wanted.map(([name]) => name).join(', ')} };\n})();`;
});
// A part with files of its own is put back into one text before all else: its files in the order they need one another, what they take from
// src/base/ asked for once at the top. Its public names are those the part's own file passes on; what the files pass among themselves stays inside
const exportsOf = code => [...code.matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)].map(m => m[1]);
function whole(from) {
  const own = all.filter(f => ownerOf(f) === from.slice(4)).map(f => `src/${f}`);
  if (!own.length) { const text = read(from); return { text, names: exportsOf(text) }; }
  const base = new URL('src/base/', root).href, names = [], taken = new Map(), bodies = [], done = new Set(), open = new Set();
  const take = file => read(file).replace(/^(import|export) \{ ([\w, ]+) \} from '(\.[^']+)';\n/gm, (line, how, list, to) => {
    const at = new URL(to, new URL(file, root)), path = at.href.slice(root.href.length), wanted = list.split(',').map(x => x.trim().split(' as '));
    if (at.href.startsWith(base) && how === 'import') { const had = taken.get(path) ?? taken.set(path, new Set()).get(path); for (const w of wanted) had.add(w.join(' as ')); return ''; }
    if (!own.includes(path)) return line;   // left in: the build stops at it below
    if (how === 'export' && file !== from) throw new Error(`${file}: only ${from} passes names on`);
    const has = exportsOf(read(path));
    for (const [name, as] of wanted) { if (as) throw new Error(`${file}: the files of a part keep their names, no "as"`); if (!has.includes(name)) throw new Error(`${file}: ${to} has no ${name}`); if (how === 'export') names.push(name); }
    visit(path); return '';
  });
  const visit = file => { if (done.has(file)) return; if (open.has(file)) throw new Error(`${file}: the files of a part need each other in a circle`); open.add(file); const body = take(file); done.add(file); bodies.push(body); };
  const top = take(from), unused = own.filter(f => !done.has(f)), made = new Set();
  if (unused.length) throw new Error(`${from} does not use ${unused.join(', ')}`);
  // two functions of one name would silently be one (two consts do stop the build by themselves)
  for (const [, name] of [top, ...bodies].join('\n').matchAll(/^(?:export )?(?:async )?function\*? (\w+)/gm)) { if (made.has(name)) throw new Error(`${from}: two functions named ${name} in the files of this part`); made.add(name); }
  const up = '../'.repeat(from.split('/').length - 2), asked = [...taken].map(([path, list]) => `import { ${[...list].join(', ')} } from '${up}${path.slice(4)}';\n`).join('');
  return { text: [top, asked, ...bodies].join('\n'), names: [...exportsOf(top), ...names] };
}
// The comments do not go into dist/, so what a part took from others is named in its second line. NOTICE has the full texts and says, at the
// top of each, which files it is about: it lies beside dist/ at every version, and vendor.mjs copies it along
const notices = read('NOTICE').split(/^(?=.*(?:src|vendor)\/.*: )/m).slice(1).map(t => ({ about: t.slice(0, t.indexOf('\n\n')), who: t.match(/^Copyright .+$/m)[0] }));
const owed = part => [...new Set(notices.filter(n => n.about.includes(`dist/${part}.js`)).map(n => n.who))];
mkdirSync(new URL('dist/', root), { recursive: true });
for (const part of PARTS) {
  const from = source(part), { text, names } = whole(from); let s = inline(from, text);
  for (const [line, code] of Object.entries(vendor)) if (s.includes(line)) s = s.replace(line, code);
  if (/^import /m.test(s)) throw new Error(`${from} imports something build.mjs does not know`);
  const others = owed(part), head = `/* partmoor ${version} ${part} | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */\n`
    + (others.length ? `/* with work of others, MIT: ${others.join('; ')}. Full text: NOTICE in that repository */\n` : '');
  const out = head + strip(`(() => {\n'use strict';\n${s.replace(/^export /gm, '')}\n`
    + `const P = globalThis.Partmoor ??= { parts: {} };\nObject.assign(P, { ${names.join(', ')} });\nP.parts.${part} = '${version}';\n})();\n`) + '\n';
  new Script(out, { filename: `dist/${part}.js` });   // only reads it: a shared name that is also one of the part's own stops the build
  const file = new URL(`dist/${part}.js`, root);
  if (check) { let old = ''; try { old = readFileSync(file, 'utf8'); } catch { /* missing */ } if (old !== out) stale.push(part); } else writeFileSync(file, out);
}
if (stale.length) { console.error(`dist/ is out of date (${stale.join(', ')}): run npm run build`); process.exit(1); }
console.log(`partmoor ${version}: dist ok`);
