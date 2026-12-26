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
  console.log('loader: ok');
} finally { await br.close(); }
