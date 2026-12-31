// Turns each part in src/ into one plain <script> file in dist/. `--check` fails if dist/ is out of date.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Script } from 'node:vm';
const root = new URL('../', import.meta.url), read = f => readFileSync(new URL(f, root), 'utf8');
const { version } = JSON.parse(read('package.json')), check = process.argv.includes('--check'), stale = [];
export const PARTS = ['screen', 'input', 'buttons', 'loading', 'config', 'light', 'outdoor', 'models', 'batch', 'crowd', 'horde', 'indoor', 'particles', 'rain', 'water', 'underwaterview', 'grass', 'ground', 'grime', 'lens', 'forest', 'sound', 'engine', 'pause', 'quality', 'budget', 'stats', 'room', 'board', 'save', 'random', 'loop', 'caption', 'dash', 'share', 'warmup', 'timing', 'stream', 'people', 'motion', 'wear', 'drive', 'actors', 'stills', 'sit', 'ragdoll', 'sendless', 'keepshaders', 'pictures', 'bodylight', 'titlesign', 'report', 'online', 'pace', 'startlog', 'follow', 'device', 'radio', 'sight', 'underwater', 'shoal'];
// src/<part>.js only forwards the old path; the part itself is in a folder of src/
const files = readdirSync(new URL('src/', root), { recursive: true }).map(f => f.replaceAll('\\', '/')).filter(f => f.includes('/') && !f.startsWith('base/'));
const source = part => { const hit = files.filter(f => f.endsWith(`/${part}.js`)); if (hit.length !== 1) throw new Error(`${part}: expected one file in a folder of src/, found ${hit.length}`); return `src/${hit[0]}`; };
// import line in src/ -> the same library, wrapped so it leaves no global behind
const vendor = { "import { create as createStick } from '../../vendor/nipplejs.mjs';": () =>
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
mkdirSync(new URL('dist/', root), { recursive: true });
for (const part of PARTS) {
  const from = source(part); let s = inline(from, read(from));
  for (const [line, code] of Object.entries(vendor)) if (s.includes(line)) s = s.replace(line, code);
  if (/^import /m.test(s)) throw new Error(`${from} imports something build.mjs does not know`);
  const names = [...s.matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)].map(m => m[1]);
  const out = `/* partmoor ${version} ${part} | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */\n(() => {\n'use strict';\n${s.replace(/^export /gm, '')}\n`
    + `const P = globalThis.Partmoor ??= { parts: {} };\nObject.assign(P, { ${names.join(', ')} });\nP.parts.${part} = '${version}';\n})();\n`;
  new Script(out, { filename: `dist/${part}.js` });   // only reads it: a shared name that is also one of the part's own stops the build
  const file = new URL(`dist/${part}.js`, root);
  if (check) { let old = ''; try { old = readFileSync(file, 'utf8'); } catch { /* missing */ } if (old !== out) stale.push(part); } else writeFileSync(file, out);
}
if (stale.length) { console.error(`dist/ is out of date (${stale.join(', ')}): run npm run build`); process.exit(1); }
console.log(`partmoor ${version}: dist ok`);
