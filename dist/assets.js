/* partmoor 0.56.0 assets | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Where to get a file of the owner's library (meshmoor), by a code name of the game or by its path. No three.js, no engine:
 * it hands out addresses, best first, and can fetch the bytes. The library's copy comes first, the copy the game ships comes last,
 * so the game still runs when the store is down. A config can swap files without a new release. Moved out of tin-apocalypse's
 * ModelLibrary. `models` is the ready-made three.js store; this is the layer for everything else. */

const LEVELS = ['mid', 'far'];
const levelled = (path, level) => path.replace(/(\.[^./]*)$/, `_${level}$1`);

/**
 * @param {object} [o]
 *   game      name in the library's games/ folder: v/<game>/version.json pins the version (needed unless newest)
 *   newest    true on a test site: the newest list; the pinned one if that does not come
 *   slots     { code: 'path in the library' }
 *   copies    { 'path in the library': 'address of the copy shipped with the game' }
 *   shapes    { code: { min, max, sockets } } size and mounts of the usual file
 *   setup     async (assets) => {}: runs beside the list, before the first answer; read your config and call assets.swap here
 *   base, listMs, pinnedMs, firstMs, onError(message, error)
 * @returns assets: open(), swap(), urls(), load(), path(), shape(), latest(), loaded, missing
 */
function createAssets(o = {}) {
  const base = o.base || 'https://models.jovenven.com/', slots = o.slots || {}, copies = o.copies || {}, shapes = o.shapes || {};
  const listMs = o.listMs ?? 20000, pinnedMs = o.pinnedMs ?? 8000, firstMs = o.firstMs ?? 4000;
  const onError = o.onError || ((message, e) => console.error(`partmoor assets: ${message}`, e ?? ''));
  const byPath = new Map(), byCode = new Map(), missing = new Set();   // swaps: usual path -> {to, by}; code -> {path, shape}
  const own = (table, k) => Object.hasOwn(table, k) ? table[k] : undefined;
  let files = {}, loaded = null, opening = null, settled = false;

  async function json(path, ms, cache) {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), ms);
    try { const r = await fetch(base + path, { signal: stop.signal, cache }); if (!r.ok) throw new Error(`${path}: ${r.status}`); return await r.json(); }
    finally { clearTimeout(t); }
  }
  function take(list, ref) {
    if (!list?.files || !Object.keys(list.files).length) throw new Error('empty list');
    files = list.files; loaded = { ref: ref ?? list.ref, date: list.date };
  }
  async function pinned(ms) {
    const { ref } = await json(`v/${o.game}/version.json`, ms, 'no-cache');
    if (!/^[0-9a-f]{40}$/.test(ref)) throw new Error('invalid version');
    take(await json(`r/${ref}.json`, ms, 'default'), ref);
  }
  // the whole list missing is said once here; after that no file is reported
  async function list() {
    let first = null;
    if (o.newest) try { return take(await json('v/main.json', listMs, 'no-cache')); } catch (e) { first = e; }
    try {
      if (!o.game) throw first || new Error('no game name: give `game`, or `newest: true`');
      await pinned(o.newest ? pinnedMs : listMs);
      if (first) onError('the newest list did not come, using the pinned version', first);
    } catch (e) { onError('the library is not available, using the copies shipped with the game', e); }
  }
  async function setup(assets) {
    if (!o.setup) return;
    let t = 0;
    try { await Promise.race([o.setup(assets), new Promise((_, no) => { t = setTimeout(() => no(new Error('setup took too long')), listMs); })]); }
    catch (e) { onError('setup failed, using the usual files', e); } finally { clearTimeout(t); }
  }

  /** Addresses in the library of the paths that it has; `report` names the ones it does not, once each. */
  const remote = (paths, report) => paths.filter(p => {
    if (own(files, p)) return true;
    if (report && loaded && !missing.has(p)) { missing.add(p); onError(`not in the library: ${p}`); }
    return false;
  }).map(p => `${base}o/${files[p]}`);

  const swapOf = path => byPath.get(path)?.to;
  /** usual path and the path to use instead (or none) for a code name or a path */
  function find(name) {
    const slot = own(slots, name);
    return slot ? [slot, byCode.get(name)?.path] : [name, swapOf(name)];
  }
  // the _mid / _far copy follows its model: swapped model -> the same copy of the new one, else the new one itself
  function follow(path, swapped) {
    const m = !swapped && path.match(/^(.+)_(mid|far)(\.[^./]*)$/);
    const other = m && !Object.values(slots).includes(path) && swapOf(m[1] + m[3]);
    return other ? [levelled(other, m[2]), other] : swapped ? [swapped] : [path];
  }

  const assets = {
    /** { ref, date } of the list in use; null before it came, or when only the shipped copies are used */
    get loaded() { return loaded; },
    /** Paths the library did not have */
    get missing() { return [...missing]; },
    /** Starts fetching (once). Resolves with this object when the list and setup are done or given up on. Never rejects. */
    open() { return opening ??= Promise.all([list(), setup(assets)]).then(() => { settled = true; return assets; }); },
    /** entries: { code: 'path' | { path | file, min, max, sockets } }. Naming the usual path again takes a swap back.
     *  `table` is the code -> usual path list these codes belong to (another one for sounds, say). */
    swap(entries, table = slots) {
      for (const [code, entry] of Object.entries(entries || {})) {
        const from = own(table, code), to = typeof entry === 'string' ? entry : entry?.path || entry?.file;
        if (!from || typeof to !== 'string' || !to) continue;
        const same = to === from;
        // a config lists every code: one left as usual must not undo another code's swap of the same file
        if (!same) byPath.set(from, { to, by: code }); else if (byPath.get(from)?.by === code) byPath.delete(from);
        if (table !== slots) continue;
        if (same) byCode.delete(code); else byCode.set(code, { path: to, shape: typeof entry === 'object' ? entry : {} });
      }
    },
    /** The file in use for a code name or a path */
    path(name) { const [usual, swapped] = find(name); return swapped || usual; },
    /** Size and mounts. What came with a swapped file follows it, as long as the library can give that file. */
    shape(name) {
      const s = byCode.get(name), use = s && (!settled || own(files, s.path)) ? s.shape : {}, out = {};
      for (const k of ['min', 'max', 'sockets']) { const v = use[k] ?? own(shapes, name)?.[k]; if (v !== undefined) out[k] = v; }
      return out;
    },
    /** Addresses, best first. level: 'mid' | 'far' asks for the simpler copy, then the model itself.
     *  first: needed before the first frame, so a library slower than firstMs is not waited for (if there is a copy). */
    async urls(name, { level, first = false } = {}) {
      const ready = assets.open(), [usual] = find(name), far = LEVELS.includes(level);
      const here = [far ? own(copies, levelled(usual, level)) : null, own(copies, usual)].filter(Boolean);
      if (first && here.length && !settled) {
        let t = 0;
        const late = await Promise.race([ready.then(() => false), new Promise(y => { t = setTimeout(() => y(true), firstMs); })]);
        clearTimeout(t);
        if (late) return here;
      } else await ready;
      const swapped = find(name)[1], out = [];
      if (far) {
        const path = levelled(usual, level);
        const tries = swapped ? [levelled(swapped, level), swapped] : own(slots, name) ? [path] : follow(path, swapOf(path));
        out.push(...remote(tries, false));
      }
      const tries = swapped ? [swapped, usual] : own(slots, name) ? [usual] : [...new Set([...follow(usual), usual])];
      out.push(...remote(tries, true), ...here);
      return [...new Set(out)];
    },
    /** The first address that works, through `read(arrayBuffer)`. An unreadable file counts as one that is not there. */
    async load(name, { read = data => data, ...how } = {}) {
      for (const url of await assets.urls(name, how)) {
        try { const r = await fetch(url); if (!r.ok) throw new Error(`status ${r.status}`); return await read(await r.arrayBuffer()); }
        catch (e) { onError(`failed to load ${url}`, e); }
      }
      throw new Error(`partmoor assets: nothing to load for ${name}`);
    },
    /** What a game started now would get, to compare with `loaded`. Rejects when the library cannot be reached. */
    async latest() {
      const { ref, date } = await json(o.newest ? 'v/main.json' : `v/${o.game}/version.json`, pinnedMs, 'no-store');
      return { ref, date };
    },
  };
  return assets;
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { createAssets });
P.parts.assets = '0.56.0';
})();
