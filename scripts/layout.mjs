// What is in src/: the parts, and the files that are a big part's own. Used by build.mjs and the tests.
import { readdirSync } from 'node:fs';

/** all: every .js under src/. ownerOf(f): the part that f belongs to, or null if f is a part, an old path or in src/base/.
 *  A part's own files are in the folder beside it, with its name: world/land/forest.js and world/land/forest/*.js */
export function layout(src) {
  const all = readdirSync(src, { recursive: true }).map(f => f.replaceAll('\\', '/')).filter(f => f.endsWith('.js'));
  const ownerOf = f => { const dir = f.slice(0, f.lastIndexOf('/')); return dir.includes('/') && all.includes(`${dir}.js`) ? `${dir}.js` : null; };
  return { all, ownerOf };
}
