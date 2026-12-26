/* For games that want new versions without a new deploy. Copy this file into the game. It asks this repository which version the game
 * should use, then loads the parts from the CDN, so moving a game to a newer version is a change in versions.json here.
 *
 *   const P = await loadPartmoor('my-game', { parts: ['input', 'quality'], pin: '<40-character commit>', local: './partmoor/' });
 *
 * Order: versions.json (the game's own line, else "default") -> pin -> local folder. All parts always come from the same version.
 * keep: true is for a game that also bundles other parts: only the parts asked for are forgotten between attempts, the rest of
 * globalThis.Partmoor stays. A game that imports this file instead of using a script tag finds globalThis.loadPartmoor.
 * Rejects only if every one of them fails. */
async function loadPartmoor(game, opts = {}) {
  const repo = 'sunososobro-hub/partmoor', sha = v => typeof v === 'string' && /^[0-9a-f]{40}$/.test(v);
  const o = { parts: ['input', 'pause', 'quality', 'stats'], pin: null, local: null, timeoutMs: 2500, keep: false,
    versions: `https://raw.githubusercontent.com/${repo}/main/versions.json`, cdn: `https://cdn.jsdelivr.net/gh/${repo}@`, ...opts };
  const script = src => new Promise((ok, bad) => {
    const s = document.createElement('script');
    const end = e => { clearTimeout(timer); s.onload = s.onerror = null; s.remove(); e ? bad(e) : ok(); };
    const timer = setTimeout(() => end(new Error('timeout: ' + src)), o.timeoutMs * 2);
    s.onload = () => end(); s.onerror = () => end(new Error('failed: ' + src)); s.src = src; document.head.append(s);
  });
  let wanted = null;
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), o.timeoutMs);
  try { const r = await fetch(o.versions, { signal: stop.signal }); if (r.ok) { const v = await r.json(); wanted = Object.hasOwn(v, game) ? v[game] : v.default; } } catch { /* use the pin */ }
  clearTimeout(timer);
  const from = [...new Set([wanted, o.pin].filter(sha))].map(v => o.cdn + v + '/dist/');
  if (o.local) from.push(o.local);
  let last = new Error('partmoor: no version to load');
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
