/* partmoor 0.59.0 scrub | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Takes personal things out of a problem report. The page and the server use this same file (it imports nothing: copy it beside
 * server/report.js). Only what is named gets through; free text loses addresses, mail, places and long numbers.
 * It would rather remove too much than let something out. It cannot know a person's name or a street address written in words:
 * never put what the player typed about themselves anywhere but a field the player was told is sent. */

const SCRUB_DEFAULTS = {
  length: 200,   // of one text
  most: 12,      // of one list; the last ones are kept
};

// only a file of the game itself is worth naming; any other last part of an address may be somebody's name
const FILE = /^[\w.-]{1,40}\.(?:m?js|css|json|html?|glb|gltf|png|jpe?g|webp|ktx2|wasm|mp3|ogg|m4a|wav|woff2?)$/i;
const READ = 4000;   // characters looked at

function address(found) {
  const tail = /[)\]}'’,.;:）】」』]*$/.exec(found)[0], core = found.slice(0, found.length - tail.length);
  const line = /(?::\d{1,7}){1,2}$/.exec(core)?.[0] ?? '';
  const parts = core.slice(0, core.length - line.length).split(/[?#]/)[0].split('/'), name = parts.length > 3 ? parts.at(-1) : '';
  return (FILE.test(name) ? `<網址 ${name.replace(/\d{3,}/g, '#')}>` : '<網址>') + line + tail;
}

/** A text such as an error message or a note, without what could point to somebody. Not a text: ''. */
function scrubText(value, length = SCRUB_DEFAULTS.length) {
  if (typeof value !== 'string') return '';
  // cut long before the end, and not in the middle of a number or an address
  let text = value.length > READ ? value.slice(0, READ).replace(/[\d\s().+_,-]*\S*$/, '') : value;
  text = text
    .replace(/[\u00ad\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')    // unseen: would split a number or an address
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
    .replace(/[\uff10-\uff19\uff21-\uff3a\uff41-\uff5a\uff20\uff0e\uff1d\uff06\uff05]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/\\\//g, '/');
  // %40 is @, %253F is ?
  for (let i = 0; i < 2; i++) text = text.replace(/%([2-7][0-9a-f])/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
  return text
    .replace(/\b(?:data|blob):[^\s<>"]+/gi, '<網址>')
    .replace(/\b[a-z][a-z0-9+.-]{0,30}:\/\/[^\s<>"]+/gi, address)
    .replace(/"[^"\n]{0,64}"@[^\s<>"'()（）,;，；。]+/g, '<信箱>')
    .replace(/[^\s<>"'()（）,;，；：]+@[^\s<>"'()（）,;，；。]+/g, '<信箱>')
    // the folder of a person on a computer, also one with a space in its name
    .replace(/\b(Users|home)([\\/])[^\\/"'<>]{1,60}(?=[\\/])/gi, '$1$2<名>')
    .replace(/\b(Users|home)([\\/])(?!<名>)[^\\/\s"'<>]+/gi, '$1$2<名>')
    .replace(/\b((?:set-)?cookie["']?\s*[:=]).*/gi, '$1 #')
    // without a scheme: what follows a question mark or a #, and pairs joined by &
    .replace(/(\/[^\s?"'<>]*)\?[^\s"'<>()（）]+/g, '$1')
    .replace(/[?#&][^\s?#&=<>"'()（）]*=[^\s<>"'()（）]*/g, '')
    .replace(/[^\s?#&=<>"'()（）]+=[^\s&<>"'()（）]*(?:&[^\s&<>"'()（）]*)+/g, '#')
    // a name that says what follows is somebody's: password=, client_secret:, "userId":
    .replace(/\b([\w-]{0,20}?(?:token|secret|passw(?:or)?d|pwd|api[_-]?key|session|auth|authorization|code|e?mail|user|uid|sid|name|phone)(?:[_-]?(?:id|name|key))?)(["']?\s*[=:：]\s*["']?)(?:(?:Bearer|Basic)\s+)?(?![<#])[^\s&"',;<>]+/gi, '$1$2#')
    .replace(/\b(Bearer|Basic)\s+[\w.+/=-]{8,}/gi, '$1 #')
    .replace(/\beyJ[\w-]+\.[\w.-]+/g, '#')
    .replace(/\bwww\.[^\s<>"'()（）]+/gi, '<網址>')
    .replace(/\b[\w-]+(?:\.[\w-]+)*\.(?:de|com|net|org|dev|tw|io|app|cn|hk|jp|uk|co|me|cc|xyz)\b(?:[/:][^\s<>"'()（）]*)?/gi, '<網址>')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '<IP>')
    .replace(/\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/gi, '#')
    .replace(/\b(?:[0-9a-f]{1,4}:){4,7}[0-9a-f]{0,4}\b/gi, '<IP>')
    .replace(/\b(?:[0-9a-f]{1,4}:){1,6}:(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,5})?/gi, '<IP>')
    // a phone number written with dots, before it is taken for a decimal
    .replace(/\d+(?:\.\d+){2,}/g, m => m.replace(/\./g, '').length > 5 ? '#' : m)
    // places: named, a pair of decimals, degrees, a long decimal, a map tile
    .replace(/(?<![a-z])(lat(?:itude)?|lng|lon(?:gitude)?|緯度|經度)(["']?\s*[:=：]?\s*["']?)[+-]?\d+(?:\.\d+)?/gi, '$1$2#')
    .replace(/\b[NSEW]\s?\d{1,3}\.\d+/g, '#')
    .replace(/[+-]?\d{1,3}\.\d+\s*[,，、/; ]\s*[+-]?\d{1,3}\.\d+/g, '#')
    .replace(/\d+(?:\.\d+)?\s*[°度](?:\s*\d+(?:\.\d+)?\s*['′’分])?(?:\s*\d+(?:\.\d+)?\s*["″”秒])?/g, '#')
    .replace(/[+-]?\d+\.\d{3,}/g, '#')
    .replace(/\b\d+\/\d+\/\d+\b/g, '#')
    // ids, keys, phone numbers
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '#')
    .replace(/\b(?=[a-z_-]*\d)[\w-]{16,}\b/gi, '#')
    .replace(/\b0\d{2,3}(?:,\d{3}){2}\b/g, '#')
    .replace(/\d(?:[\s().\-_]{0,3}\d){5,}/g, '#')
    .trim()
    .slice(0, length);
}

/** A count or a measure: finite, kept inside min..max, rounded to `digits` decimals. Anything else: undefined.
 *  Only for things you know are counts: a number is not looked at for what it means. */
function scrubNumber(value, { min = 0, max = 1e6, digits = 0 } = {}) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const k = 10 ** digits;
  return Math.round(Math.min(max, Math.max(min, value)) * k) / k;
}

/** A list, each item through `one`; what that refuses (undefined, '') is left out and the last `most` are kept. */
function scrubList(value, one = v => scrubText(v) || undefined, { most = SCRUB_DEFAULTS.most } = {}) {
  if (!Array.isArray(value) || most <= 0) return [];
  return value.slice(-most * 4).map(v => one(v)).filter(v => v !== undefined && v !== '' && v !== null).slice(-most);
}

/** Only the fields named in `shape`, each through its own function. The rest is never copied.
 *  scrubFields(data, { fps: v => scrubNumber(v, { max: 1000 }), errors: v => scrubList(v) }) */
function scrubFields(value, shape) {
  const from = value && typeof value === 'object' && !Array.isArray(value) ? value : {}, kept = {};
  for (const [name, one] of Object.entries(shape)) {
    const v = Object.hasOwn(from, name) ? one(from[name]) : undefined;
    if (v !== undefined && v !== '' && v !== null && !(Array.isArray(v) && !v.length)) kept[name] = v;
  }
  return kept;
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { SCRUB_DEFAULTS, scrubText, scrubNumber, scrubList, scrubFields });
P.parts.scrub = '0.59.0';
})();
