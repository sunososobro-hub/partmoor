/* partmoor 0.46.0 soundlist | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* A game's list of sounds: code name -> its files (several takes), how loud, how far. It fetches them and hands them to `sound`,
 * which plays them (never the same take twice in a row). Both are the game's to give: `sound` from createSound, `assets` from
 * createAssets (the library's file first, the copy the game ships last). Moved out of tin-apocalypse's street/sounds.js. */

const NUMBERS = ['volume', 'near', 'range'];

/** 'path' | [paths] | {files | file, volume, near, range} -> the same, only what was really given */
function read(entry) {
  const e = typeof entry === 'string' || Array.isArray(entry) ? { files: entry } : entry || {}, out = {};
  const files = [].concat(e.files ?? e.file ?? []).filter(f => typeof f === 'string' && f);
  if (files.length) out.files = files;
  for (const k of NUMBERS) if (Number.isFinite(e[k]) && e[k] >= 0) out[k] = e[k];
  return out;
}

/**
 * @param {object} o
 *   sound     from createSound
 *   sounds    { code: 'path' | [paths] | { files, volume, near, range, group } }; a path is one of the library, or a code `assets` knows
 *   assets    from createAssets (optional)
 *   urlOf     used without assets: file -> address, or several, best first
 *   onError(message, error)
 * @returns list: load(names), swap(entries), get(name), names, missing
 */
function createSoundList(o = {}) {
  const { sound, assets, urlOf = f => f } = o;
  const onError = o.onError || ((message, e) => console.warn(`partmoor soundlist: ${message}`, e ?? ''));
  const table = new Map(), loading = new Map(), missing = new Set();
  for (const [name, entry] of Object.entries(o.sounds || {})) {
    const e = read(entry);
    if (e.files) table.set(name, { ...e, group: entry.group });
    else onError(`no file for ${name}`);
  }

  async function bytes(file) {
    if (assets) return assets.load(file);
    let last = new Error('no address');
    for (const url of [].concat(urlOf(file))) {
      try { const r = await fetch(url); if (!r.ok) throw new Error(`status ${r.status}`); return await r.arrayBuffer(); }
      catch (e) { last = e; }
    }
    throw last;
  }
  // the bytes are fetched here, so that a copy can stand in, and reach `sound` through addresses that live only until it has them
  async function fetched(file) {
    try { const url = URL.createObjectURL(new Blob([await bytes(file)])); missing.delete(file); return url; }
    catch (e) { missing.add(file); onError(`did not load: ${file}`, e); return null; }
  }
  async function bring(name, { files, ...how }) {
    const urls = (await Promise.all(files.map(fetched))).filter(Boolean);
    if (!urls.length) return false;
    try { return (await sound.load({ [name]: { ...how, files: urls } })).includes(name); }
    finally { for (const url of urls) URL.revokeObjectURL(url); }
  }
  function one(name) {
    const e = table.get(name);
    if (!e) { onError(`not in the list: ${name}`); return false; }
    // once: `sound` would add the takes a second time. One that brought nothing may be asked for again
    if (!loading.has(name)) loading.set(name, bring(name, e).then(ok => { if (!ok) loading.delete(name); return ok; }));
    return loading.get(name);
  }

  return {
    /** Code names of the list */
    get names() { return [...table.keys()]; },
    /** Files that could not be fetched */
    get missing() { return [...missing]; },
    /** What is in the list under a name, a copy; null for a name it has not */
    get(name) { const e = table.get(name); return e ? { ...e, files: [...e.files] } : null; },
    /** From a config: new files or numbers for names of the list, before they are loaded. Other names are left alone,
     *  and so is `group` (in a config it is often a catalogue heading, not a volume knob). */
    swap(entries) {
      for (const [name, entry] of Object.entries(entries || {})) if (table.has(name)) table.set(name, { ...table.get(name), ...read(entry) });
    },
    /** Fetches these names (all by default). Resolves, after the first tap, to those that are ready to play. Never rejects for a missing file. */
    async load(names) {
      const want = [...new Set(names === undefined ? table.keys() : [].concat(names))];
      const got = await Promise.all(want.map(one));
      return want.filter((_, i) => got[i]);
    },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { createSoundList });
P.parts.soundlist = '0.46.0';
})();
