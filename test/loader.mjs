// The loader against a fake CDN: which version wins, and what happens when things are down.
import assert from 'node:assert/strict'; import { readFile } from 'node:fs/promises'; import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright'), src = await readFile(new URL('../loader.js', import.meta.url), 'utf8');
const A = 'a'.repeat(40), B = 'b'.repeat(40), PIN = 'c'.repeat(40), br = await chromium.launch({ args: ['--no-sandbox'] });
/** versions: object or null (offline); dead: versions, or version + part, that fail to load */
async function run({ versions, dead = [], opts = {} }) {
  const p = await br.newPage();
  await p.route('**/*', r => { const u = r.request().url(), v = /@([0-9a-f]{40})\//.exec(u)?.[1] || (u.includes('/local/') ? 'local' : null), part = /(\w+)\.js$/.exec(u)?.[1];
    if (u.endsWith('versions.json')) return versions ? r.fulfill({ json: versions, headers: { 'access-control-allow-origin': '*' } }) : r.abort();
    if (v) return dead.includes(v) || dead.includes(v + part) ? r.abort() : r.fulfill({ contentType: 'text/javascript', body: `(()=>{const P=globalThis.Partmoor??={parts:{}};P.parts.${part}='${v}'})()` });
    return r.fulfill({ contentType: 'text/html', body: '<!doctype html><head></head>' }); });
  await p.goto('https://game.test/'); await p.addScriptTag({ content: src });
  const v = await p.evaluate(o => loadPartmoor('g', o).then(x => [...new Set(Object.values(x.parts))].join('+') + ':' + Object.keys(x.parts).length, () => 'rejected'), { pin: PIN, local: '/local/', timeoutMs: 800, ...opts });
  await p.close(); return v.replace(/:4$/, '');
}
/** One page that loads several times, so what it remembers is kept. `net` says what is down now */
async function whole(device) {
  const ctx = await br.newContext(device), p = await ctx.newPage(), asked = [], net = { versions: null, dead: [], missing: [], odd: null, holdList: null };
  const code = (part, v) => `(()=>{const P=globalThis.Partmoor??={parts:{}};P.${part}From='${v}';P.parts.${part}='${v}'})();`, ok = { 'access-control-allow-origin': '*' };
  await p.route('**/*', async r => {
    const u = r.request().url();
    if (u.endsWith('versions.json')) { await net.holdList?.(); return net.versions ? r.fulfill({ json: net.versions, headers: ok }) : r.abort(); }
    if (u.includes('/combine/')) {
      const files = u.split('/combine/')[1].split(',').map(f => /@([0-9a-f]{40})\/dist\/(\w+)\.js$/.exec(f)), v = files[0][1]; asked.push(v);
      return net.dead.includes(v) ? r.abort() : r.fulfill({ contentType: 'text/javascript', headers: ok, body: files.filter(([, , part]) => !net.missing.includes(v + part)).map(([, , part]) => code(part, net.odd === v + part ? A : v)).join('\n') });
    }
    const local = /\/local\/(\w+)\.js$/.exec(u)?.[1];
    if (local) return net.dead.includes('local' + local) ? r.abort() : r.fulfill({ contentType: 'text/javascript', body: code(local, 'local') });
    assert.ok(!u.includes('/dist/'), 'one request for all parts, not one each: ' + u);
    return r.fulfill({ contentType: 'text/html', body: '<!doctype html><head></head>' });
  });
  await p.goto('https://game.test/'); await p.addScriptTag({ content: src });
  const load = (opts = {}, before = { parts: { people: 'bundled', input: 'bundled' }, inputFrom: 'bundled' }) => p.evaluate(async ({ o, before, refuse }) => {
    if (before) globalThis.Partmoor = structuredClone(before); else delete globalThis.Partmoor;
    const held = globalThis.Partmoor;
    try { const P = await loadPartmoor('g', { ...o, ...(refuse && { check: () => false }) }); return { got: P.parts, is: P === globalThis.Partmoor, same: P === held }; }
    catch { return { got: 'rejected', left: globalThis.Partmoor ?? null, same: globalThis.Partmoor === held }; }
  }, { o: { whole: true, pin: PIN, parts: ['input', 'stats'], timeoutMs: 800, ...opts, refuse: undefined }, before, refuse: opts.refuse });
  const both = v => ({ input: v, stats: v }), untouched = { parts: { people: 'bundled', input: 'bundled' }, inputFrom: 'bundled' };
  const reset = (o = {}) => { asked.length = 0; Object.assign(net, { versions: { default: B }, dead: [], missing: [], odd: null, holdList: null }, o); };

  reset(); assert.deepEqual(await load(), { got: both(B), is: true, same: false }); assert.deepEqual(asked, [B], 'one request');
  // next start: the remembered version is asked for before the list has answered
  reset(); let early; net.holdList = async () => { for (let i = 0; i < 100 && !asked.length; i++) await new Promise(y => setTimeout(y, 5)); early = asked.join(); };
  assert.deepEqual((await load()).got, both(B)); assert.equal(early, B); assert.deepEqual(asked, [B]);
  reset({ versions: null }); assert.deepEqual((await load()).got, both(B), 'list down: the last good one, not the pin');
  reset({ versions: { default: A } }); assert.deepEqual((await load()).got, both(A), 'the list still decides, back too');
  reset({ versions: { default: null } }); assert.deepEqual((await load()).got, both(PIN), 'a list that names nothing: the pin, not the remembered one');
  reset({ missing: [B + 'stats'] }); assert.deepEqual((await load()).got, both(PIN), 'one missing: the whole version is dropped');
  reset({ odd: B + 'stats' }); assert.deepEqual((await load()).got, both(PIN), 'one of another version: the whole of it is dropped');
  reset({ dead: [B, PIN] }); assert.deepEqual(await load(), { got: 'rejected', left: untouched, same: true }, 'bundled parts stay as they were');
  reset({ missing: [B + 'stats', PIN + 'stats'] }); assert.deepEqual(await load(), { got: 'rejected', left: untouched, same: true }, 'half a version is never shown');
  reset(); assert.deepEqual(await load({ refuse: true }), { got: 'rejected', left: untouched, same: true }, 'check() refused');
  reset({ dead: [B, PIN] }); assert.equal((await load({}, null)).left, null, 'no Partmoor before, none after');
  reset({ dead: [B, PIN] }); assert.deepEqual((await load({ local: '/local/' })).got, both('local'));
  reset({ dead: [B, PIN, 'localstats'] }); assert.deepEqual(await load({ local: '/local/' }), { got: 'rejected', left: untouched, same: true }, 'half a local folder is undone');
  reset(); assert.deepEqual(await load({ keep: true }), { got: { people: 'bundled', ...both(B) }, is: true, same: true }, 'keep');
  reset({ dead: [B, PIN] }); assert.deepEqual(await load({ keep: true, local: '/local/' }), { got: { people: 'bundled', ...both('local') }, is: true, same: true }, 'keep, local');
  reset({ missing: [B + 'stats', PIN + 'stats'] }); assert.deepEqual(await load({ keep: true }), { got: 'rejected', left: untouched, same: true }, 'keep, failed');
  await ctx.close();
}

try {
  const v = { default: A, g: B };
  assert.equal(await run({ versions: v }), B, "the game's own line wins"); assert.equal(await run({ versions: { default: A } }), A, 'else default');
  assert.equal(await run({ versions: null }), PIN, 'offline: pin'); assert.equal(await run({ versions: { default: 'main' } }), PIN, 'only full commits are accepted');
  assert.equal(await run({ versions: v, dead: [B] }), PIN); assert.equal(await run({ versions: v, dead: [B, PIN] }), 'local'); assert.equal(await run({ versions: v, dead: [B, PIN, 'local'] }), 'rejected');
  assert.equal(await run({ versions: v, dead: [B + 'stats'] }), PIN, 'never a mix of two versions'); assert.equal(await run({ versions: v, opts: { parts: ['input'] } }), B + ':1', 'only what the game asks for');
  const p = await br.newPage();
  await p.route('**/*', r => r.request().url().endsWith('outdoor.js')
    ? (r.request().url().includes('/local/') ? r.fulfill({ contentType: 'text/javascript', body: "globalThis.Partmoor.parts.outdoor='local'" }) : r.abort())
    : r.fulfill({ contentType: 'text/html', body: '<!doctype html><head></head>' }));
  await p.goto('https://game.test/'); await p.addScriptTag({ content: src });
  const kept = await p.evaluate(o => { globalThis.Partmoor = { parts: { people: 'bundled', outdoor: 'stale' } }; return loadPartmoor('g', o).then(x => x.parts); }, { parts: ['outdoor'], keep: true, pin: PIN, local: '/local/', timeoutMs: 800 });
  assert.deepEqual(kept, { people: 'bundled', outdoor: 'local' }, 'keep: other parts stay, a stale one does not count'); await p.close();
  await p.close();

  // whole: true, on a computer and a phone both ways
  for (const device of [{ viewport: { width: 1280, height: 720 } }, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true }]) await whole(device);
  console.log('loader: ok');
} finally { await br.close(); }
