/* For games that want new versions without a new deploy. Copy this file into the game. It asks this repository which version the game
 * should use, then loads the parts from the CDN, so moving a game to a newer version is a change in versions.json here.
 *
 *   const P = await loadPartmoor('my-game', { parts: ['input', 'quality'], pin: '<40-character commit>', local: './partmoor/' });
 *
 * Order: versions.json (the game's own line, else "default") -> pin -> local folder. All parts always come from the same version.
 * keep: true is for a game that also bundles other parts: only the parts asked for are forgotten between attempts, the rest of
 * globalThis.Partmoor stays. A game that imports this file instead of using a script tag finds globalThis.loadPartmoor.
 * Rejects only if every one of them fails.
 *
 * whole: true is the careful way, for a game that has its parts bundled as well (docs/tools.md):
 *   - the version that worked last time is fetched at once, while versions.json is still on its way (it is used only if the list still
 *     says so, or cannot be read);
 *   - all parts come in one request (the CDN's combine address);
 *   - they are put together aside and shown to the game only once all are there, of one version, and check(P), if given, says yes.
 *     When everything fails, the bundled parts are all still there, as they were.
 * The local folder is the exception to "aside": plain tags (a file on disk cannot be fetched), so while it loads Partmoor holds only
 * what is arriving. Await loadPartmoor before using Partmoor. */
async function loadPartmoor(game, opts = {}) {
  const repo = 'sunososobro-hub/partmoor', sha = v => typeof v === 'string' && /^[0-9a-f]{40}$/.test(v);
  const o = { parts: ['input', 'pause', 'quality', 'stats'], pin: null, local: null, timeoutMs: 2500, keep: false, whole: false, check: null,
    versions: `https://raw.githubusercontent.com/${repo}/main/versions.json`, cdn: `https://cdn.jsdelivr.net/gh/${repo}@`, ...opts };
  const script = src => new Promise((ok, bad) => {
    const s = document.createElement('script');
    const end = e => { clearTimeout(timer); s.onload = s.onerror = null; s.remove(); e ? bad(e) : ok(s); };
    const timer = setTimeout(() => end(new Error('timeout: ' + src)), o.timeoutMs * 2);
    s.onload = () => end(); s.onerror = () => end(new Error('failed: ' + src)); s.src = src; document.head.append(s);
  });
  // whole: fetched as text, run with an empty Partmoor of its own, handed back. Nothing else sees it until publish()
  const NOTE = `partmoor-last:${game}:${o.pin || ''}`;
  let saved = null; if (o.whole) { try { const v = localStorage.getItem(NOTE); if (sha(v)) saved = v; } catch { /* no storage */ } }
  const text = async (url, signal) => { const r = await fetch(url, { signal, cache: 'force-cache' }); if (!r.ok) throw new Error(`HTTP ${r.status}: ${url}`); return r.text(); };
  const fetchAll = async version => {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), o.timeoutMs * 2), gh = /^(.*\/)(gh\/.*@)$/.exec(o.cdn);
    try {
      return gh ? [await text(gh[1] + 'combine/' + o.parts.map(p => `${gh[2]}${version}/dist/${p}.js`).join(','), stop.signal)]
        : await Promise.all(o.parts.map(p => text(`${o.cdn}${version}/dist/${p}.js`, stop.signal)));
    } finally { clearTimeout(timer); stop.abort(); }
  };
  const aside = async sources => {
    const url = URL.createObjectURL(new Blob([['(() => { const had = \'Partmoor\' in globalThis, old = globalThis.Partmoor; try { globalThis.Partmoor = { parts: {} };',
      ...sources, ';document.currentScript.partmoor = globalThis.Partmoor; } finally { if (had) globalThis.Partmoor = old; else delete globalThis.Partmoor; } })();'].join('\n')], { type: 'text/javascript' }));
    try { return (await script(url)).partmoor; } finally { URL.revokeObjectURL(url); }
  };
  const publish = P => {
    const old = globalThis.Partmoor;
    if (!o.keep || !old) return (globalThis.Partmoor = P);
    const { parts, ...names } = P; Object.assign(old, names); Object.assign(old.parts ??= {}, parts); return old;
  };
  const early = saved && fetchAll(saved).catch(() => null);
  let wanted = null, listed = false;
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), o.timeoutMs);
  try { const r = await fetch(o.versions, { signal: stop.signal, ...(o.whole && { cache: 'no-cache' }) }); if (r.ok) { const v = await r.json(); wanted = Object.hasOwn(v, game) ? v[game] : v.default; listed = true; } } catch { /* use the pin */ }
  clearTimeout(timer);
  const versions = [...new Set([listed ? wanted : saved, o.pin].filter(sha))];
  let last = new Error('partmoor: no version to load');
  if (o.whole) {
    for (const version of versions) {
      try {
        const sources = version === saved ? await early : await fetchAll(version);
        if (!sources) throw new Error('no answer for ' + version);
        const P = await aside(sources);
        if (!P || !o.parts.every(p => P.parts[p]) || new Set(Object.values(P.parts)).size !== 1 || (o.check && !o.check(P))) throw new Error('incomplete or refused: ' + version);
        try { localStorage.setItem(NOTE, version); } catch { /* no storage */ }
        return publish(P);
      } catch (e) { last = e; console.warn('partmoor:', e.message); }
    }
    // the shipped folder: plain script tags (it may be a file on disk, which cannot be fetched), undone if any is missing
    if (o.local) {
      const old = globalThis.Partmoor;
      globalThis.Partmoor = o.keep && old ? { ...old, parts: { ...old.parts } } : { parts: {} };
      for (const p of o.parts) delete globalThis.Partmoor.parts[p];
      try {
        const done = await Promise.allSettled(o.parts.map(p => script(`${o.local}${p}.js`)));   // all of them, before anything is undone
        const P = globalThis.Partmoor;
        if (!done.every(d => d.status === 'fulfilled') || !o.parts.every(p => P.parts[p])) throw new Error('incomplete: ' + o.local);
        globalThis.Partmoor = old; return publish(P);
      } catch (e) { globalThis.Partmoor = old; last = e; console.warn('partmoor:', e.message); }
    }
    throw last;
  }
  const from = versions.map(v => o.cdn + v + '/dist/');
  if (o.local) from.push(o.local);
  for (const dir of from) {
    if (!o.keep) delete globalThis.Partmoor;   // never mix parts of two versions
    else for (const p of o.parts) delete globalThis.Partmoor?.parts[p];
    try {
      await Promise.all(o.parts.map(p => script(`${dir}${p}.js`)));
      const P = globalThis.Partmoor;
      if (!P || !o.parts.every(p => P.parts[p])) throw new Error('incomplete: ' + dir);
      return P;
    } catch (e) { last = e; console.warn('partmoor:', e.message); }
  }
  throw last;
}
globalThis.loadPartmoor = loadPartmoor;
