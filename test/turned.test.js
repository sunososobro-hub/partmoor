// A page may be drawn turned a quarter (docs/control.md): a part must not put env() or vw straight into a style, or the turned page gets
// the notch of the wrong side. Each one goes through its --pm- variable, with the plain value to fall back on.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, readdirSync } from 'node:fs'; import { layout } from '../scripts/layout.mjs';
const src = new URL('../src/', import.meta.url), code = f => readFileSync(new URL(f, src), 'utf8').replace(/\/\*[\s\S]*?\*\/|(?<![:'"`])\/\/.*$/gm, '');
const files = layout(src).all, SAFE = /var\(--pm-safe-(top|right|bottom|left), ?env\(safe-area-inset-\1(?:, ?0px)?\)\)/g, VIEW = /var\(--pm-([dsl]?v[wh]), ?1\1\)/g;

test('every env(safe-area-inset-*) and viewport unit of a part can be turned', () => {
  let seen = 0;
  for (const f of files) {
    const left = code(f).replace(SAFE, () => (seen++, '')).replace(VIEW, '');
    assert.doesNotMatch(left, /env\(\s*safe-area/, `src/${f}: write var(--pm-safe-<side>, env(safe-area-inset-<side>, 0px)), the side spelled out`);
    assert.doesNotMatch(left, /(?<![\w.#-])(\d*\.?\d+|\})([dsl]?v(w|h|min|max))\b/, `src/${f}: write calc(<n> * var(--pm-vw, 1vw))`);
  }
  assert.ok(seen >= 12, `only ${seen}: did the pattern stop matching?`);
});
test('the built parts still read right when a game rewrites env() and vw as it packs its code', () => {
  // the rewrite a game may run over the source it packs; what is already a variable must stay whole around it
  const rewrite = s => s.replace(/(?<![\w.#-])(\d*\.?\d+)([dsl]?v[wh])\b/g, 'calc($1 * var(--$2))').replace(/env\(safe-area-inset-(top|right|bottom|left)(?:,\s*0(?:px)?)?\)/g, 'var(--safe-$1)');
  const all = readdirSync(new URL('../dist/', import.meta.url)).map(f => rewrite(readFileSync(new URL('../dist/' + f, import.meta.url), 'utf8'))).join('\n');
  assert.doesNotMatch(all, /env\(safe-area/, 'a side put together at run time would be left behind');
  // the part that sets the variables must come through whole, or a variable would end up naming itself
  const own = readFileSync(new URL('../dist/sideways.js', import.meta.url), 'utf8');
  assert.equal(rewrite(own).replace(/touch-action:\s*pan-y\b/g, 'touch-action: var(--pan-y)'), own);
  assert.match(all, /var\(--pm-safe-left, var\(--safe-left\)\)/); assert.match(all, /var\(--pm-vw, calc\(1 \* var\(--vw\)\)\)/);
});
