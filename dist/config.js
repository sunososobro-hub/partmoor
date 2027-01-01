/* partmoor 0.51.0 config | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Numbers you want to change without a new deploy. Reads one or more JSON files, later files win key by key, keeps only the keys the
 * game lists, and clamps them, so a typo in a file can never break a game. Files look like {"mobile": {...}, "desktop": {...}}.
 * Numbers may come in groups and in lists, and a whole style (a named set of changes) can be laid on top of another. */

const LIST = Symbol.for('partmoor.numberList');
const isGroup = v => !!v && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const within = (x, min, max) => Math.max(min, Math.min(max, x));

/** A place in `limits` for a list of numbers, each clamped to [min, max]. `length`: exactly so many (a colour is 3), `most`: the
 * rest is cut off. A list of another length, or with anything but finite numbers in it, is ignored as a whole. */
function numberList(min, max, { length, most = 64 } = {}) {
  return { [LIST]: { min, max, length, most } };
}

/** Keep listed, finite numbers and clamp them. limits: {name: [min, max] | numberList(...) | {group: limits}} */
function cleanNumbers(raw, limits) {
  const out = {};
  if (raw && typeof raw === 'object') for (const k of Object.keys(limits)) {
    if (k === '__proto__' || !Object.hasOwn(raw, k)) continue;
    const rule = limits[k], v = raw[k], list = rule?.[LIST];
    if (list) {
      const n = list.length;
      if (Array.isArray(v) && (n === undefined || v.length === n) && v.every(x => Number.isFinite(x))) out[k] = v.slice(0, n ?? list.most).map(x => within(x, list.min, list.max));
    } else if (isGroup(rule)) {
      const group = isGroup(v) ? cleanNumbers(v, rule) : {};
      if (Object.keys(group).length) out[k] = group;
    } else if (typeof v === 'number' && Number.isFinite(v)) out[k] = within(v, rule[0], rule[1]);
  }
  return out;
}

const copy = v => Array.isArray(v) ? v.map(copy) : isGroup(v) ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== '__proto__').map(([k, x]) => [k, copy(x)])) : v;
const lay = (base, over) => {
  for (const [k, v] of Object.entries(over)) {
    if (k === '__proto__' || v === undefined) continue;
    if (isGroup(v) && Object.hasOwn(base, k) && isGroup(base[k])) lay(base[k], v);
    else base[k] = copy(v);
  }
  return base;
};

/** One style on top of another: groups are gone into, everything else (numbers, lists, words) is replaced. Gives a new object;
 * what is passed in stays as it was. Anything that is not an object (a missing file, a missing style) changes nothing. */
function layStyle(base, ...overs) {
  return overs.filter(isGroup).reduce(lay, isGroup(base) ? copy(base) : {});
}

/** The style called `name` out of {name: style}; without one of that name, the one called `usual`; without that, {}. */
function pickStyle(styles, name, usual = 'default') {
  const has = n => isGroup(styles) && typeof n === 'string' && Object.hasOwn(styles, n) && isGroup(styles[n]);
  const chosen = has(name) ? name : has(usual) ? usual : null;
  return chosen === null ? {} : copy(styles[chosen]);
}

/**
 * @param {object} o  files: URLs, weakest first (null entries are skipped); section: 'mobile' | 'desktop'; limits; timeoutMs
 * @returns {Promise<object>} the merged numbers; {} when nothing could be read. Never rejects.
 */
async function loadConfig({ files, section, limits, timeoutMs = 20000 }) {
  const read = async url => {
    let t = 0;
    try { const stop = new AbortController(); t = setTimeout(() => stop.abort(), timeoutMs); const r = await fetch(url, { signal: stop.signal, cache: 'no-cache' }); if (!r.ok) throw new Error(r.status); return await r.json(); }
    catch (e) { console.warn(`config ${url}: ${e.message}`); return null; } finally { clearTimeout(t); }
  };
  const all = await Promise.all(files.filter(Boolean).map(read));
  return layStyle({}, ...all.map(f => cleanNumbers(f?.[section], limits)));
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { numberList, cleanNumbers, layStyle, pickStyle, loadConfig });
P.parts.config = '0.51.0';
})();
