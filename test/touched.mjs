// Loaded before a browser test by run.mjs: notes in the file $TOUCHED which files of this repo the test reads, for itself or for its page.
import fs from 'node:fs'; import path from 'node:path'; import { syncBuiltinESMExports } from 'node:module'; import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url)), got = new Set();
const note = f => { if (typeof f !== 'string' && !(f instanceof URL)) return; const at = path.relative(root, path.resolve(f instanceof URL ? fileURLToPath(f) : f)).replaceAll('\\', '/'); if (!/^(\.\.|node_modules)(\/|$)/.test(at) && fs.statSync(path.join(root, at), { throwIfNoEntry: false })?.isFile()) got.add(at); };
for (const [on, name] of [[fs, 'readFile'], [fs, 'readFileSync'], [fs.promises, 'readFile']]) { const real = on[name]; on[name] = function (f, ...rest) { note(f); return real.call(this, f, ...rest); }; }
syncBuiltinESMExports();
process.on('exit', () => { if (process.env.TOUCHED) fs.writeFileSync(process.env.TOUCHED, [...got].join('\n')); });
