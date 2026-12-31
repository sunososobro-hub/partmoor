// Turns each part in src/ into one plain <script> file in dist/. `--check` fails if dist/ is out of date.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
const root = new URL('../', import.meta.url), read = f => readFileSync(new URL(f, root), 'utf8');
const { version } = JSON.parse(read('package.json')), check = process.argv.includes('--check'), stale = [];
export const PARTS = ['screen', 'input', 'buttons', 'loading', 'config', 'light', 'outdoor', 'models', 'batch', 'crowd', 'horde', 'indoor', 'particles', 'rain', 'water', 'underwaterview', 'grass', 'ground', 'grime', 'lens', 'forest', 'sound', 'engine', 'pause', 'quality', 'budget', 'stats', 'room', 'board', 'save', 'random', 'loop', 'caption', 'dash', 'share', 'warmup', 'timing', 'stream', 'people', 'motion', 'wear', 'drive', 'actors', 'stills', 'sit', 'ragdoll', 'sendless', 'keepshaders', 'pictures', 'bodylight', 'titlesign', 'report', 'online', 'pace', 'startlog', 'follow', 'device', 'radio', 'sight'];
// src/<part>.js only forwards the old path; the part itself is in a folder of src/
const files = readdirSync(new URL('src/', root), { recursive: true }).map(f => f.replaceAll('\\', '/')).filter(f => f.includes('/'));
const source = part => { const hit = files.filter(f => f.endsWith(`/${part}.js`)); if (hit.length !== 1) throw new Error(`${part}: expected one file in a folder of src/, found ${hit.length}`); return `src/${hit[0]}`; };
// import line in src/ -> the same library, wrapped so it leaves no global behind
const vendor = { "import { create as createStick } from '../../vendor/nipplejs.mjs';": () =>
  `/* nipplejs 1.0.4\n${read('vendor/nipplejs.LICENSE').trim()}\n*/\nconst createStick = (() => { const module = { exports: {} }, exports = module.exports;\n${read('vendor/nipplejs.js').trim()}\nreturn module.exports.create; })();` };
mkdirSync(new URL('dist/', root), { recursive: true });
for (const part of PARTS) {
  const from = source(part); let s = read(from);
  for (const [line, code] of Object.entries(vendor)) if (s.includes(line)) s = s.replace(line, code);
  if (/^import /m.test(s)) throw new Error(`${from} imports something build.mjs does not know`);
  const names = [...s.matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)].map(m => m[1]);
  const out = `/* partmoor ${version} ${part} | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */\n(() => {\n'use strict';\n${s.replace(/^export /gm, '')}\n`
    + `const P = globalThis.Partmoor ??= { parts: {} };\nObject.assign(P, { ${names.join(', ')} });\nP.parts.${part} = '${version}';\n})();\n`;
  const file = new URL(`dist/${part}.js`, root);
  if (check) { let old = ''; try { old = readFileSync(file, 'utf8'); } catch { /* missing */ } if (old !== out) stale.push(part); } else writeFileSync(file, out);
}
if (stale.length) { console.error(`dist/ is out of date (${stale.join(', ')}): run npm run build`); process.exit(1); }
console.log(`partmoor ${version}: dist ok`);
