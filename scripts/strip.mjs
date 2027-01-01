// Takes the comments and the blank space out of a script, and nothing else: every name, number and string stays as it was written (so does a
// comment inside a string, which may be a shader somebody searches). The result is read again and must be the same program, or this throws.
// The reader is acorn 8.19.2, as it came, in vendor/: the same source gives the same file everywhere, and `npm test` needs no installing.
import { parse, tokTypes } from '../vendor/acorn.mjs';

const read = (code, onToken) => parse(code, { ecmaVersion: 2025, sourceType: 'script', onToken });
// Two tokens that would run into one another: a word after a word, + +, a / that would start a comment, <!-- and -->, 1 .toFixed, /x/ in y
const joins = (was, a, b) => (/[\w$\u0080-\uffff]/.test(a) && /[\w$\\#\u0080-\uffff]/.test(b)) || (/[-+/<]/.test(a) && /[-+/*>!]/.test(b)) || (/\d/.test(a) && b === '.') || (was === tokTypes.regexp && /\w/.test(b));
// Where the program says the same without the line break. Everywhere else it stays, so no rule about missing semicolons is needed
const OPEN = /[;,{([]$/, CLOSE = /^[)\],;}]/;

/** The whole program without where things stand, to compare two of them */
const shape = code => JSON.stringify(read(code), (key, v) => key === 'start' || key === 'end' ? undefined : typeof v === 'bigint' ? `${v}n` : v instanceof RegExp ? String(v) : v);

export function strip(code) {
  const tokens = []; read(code, tokens);
  let out = '', end = 0, was = null;
  for (const t of tokens) {
    if (t.type === tokTypes.eof) break;
    const gap = code.slice(end, t.start), text = code.slice(t.start, t.end);
    if (was && gap) {
      if (/[\n\r\u2028\u2029]/.test(gap) && !OPEN.test(out) && !CLOSE.test(text)) out += '\n';
      else if (joins(was, out.at(-1), text[0])) out += ' ';
    }
    out += text; end = t.end; was = t.type;
  }
  if (shape(out) !== shape(code)) throw new Error('strip: the short script is not the same program any more');
  return out;
}
