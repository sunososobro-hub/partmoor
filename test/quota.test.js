// The lid on the server, the way back to playing alone, and the check that finds new ways to burn the quota.
import test from 'node:test'; import assert from 'node:assert/strict'; import { execFileSync } from 'node:child_process'; import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { fakeD1 } from './d1.js'; import { guard } from '../server/guard.js'; import { board } from '../server/board.js'; import { collect } from '../server/stats.js'; import { createOnline } from '../src/net/online.js'; import { createBoard } from '../src/net/board.js'; import { findNew, reasons } from '../scripts/quota-check.mjs';
let ip = 0; const from = a => new Request('https://g.test/api', { headers: { 'cf-connecting-ip': a ?? `ip${ip++}` } });

test('one address is slowed down, the others are not', async () => {
  const db = fakeD1(), c = { game: 'a', perMinute: 3 }; for (let i = 0; i < 3; i++) assert.equal(await guard(from('x'), db, c), null);
  const no = await guard(from('x'), db, c); assert.equal(no.status, 429); assert.equal((await no.json()).error, 'slow'); assert.ok(Number(no.headers.get('retry-after')) <= 60); assert.equal(await guard(from('y'), db, c), null);
});
test('the day has an end: full, with the time it opens again, and the database is left alone', async () => {
  const db = fakeD1(), c = { game: 'b', perDay: 20, every: 5 }; let let_in = 0, no; for (let i = 0; i < 40; i++) { const r = await guard(from(), db, c); if (r) no ??= r; else let_in++; }
  assert.equal(let_in, 20); const said = await no.json(); assert.equal(said.error, 'full'); assert.equal(said.until % 864e5, 0); assert.ok(said.until > Date.now() && said.until <= Date.now() + 864e5);
  let asked = 0; const watched = { prepare: s => { asked++; return db.prepare(s); } }; await guard(from(), watched, c); const first = asked; for (let i = 0; i < 9; i++) assert.equal((await guard(from(), watched, c)).status, 429); assert.equal(asked, first, 'a copy that knows the day is over asks nothing');
  assert.equal(await guard(from(), db, { ...c, game: 'other' }), null, 'games do not mix');
});
test('few rows are written, and copies of the Worker hear of each other', async () => {
  const db = fakeD1(); let writes = 0; const copy = () => ({ prepare: s => { if (s.startsWith('INSERT')) writes++; return db.prepare(s); } }), one = copy(), two = copy(), c = { game: 'c', perDay: 100, every: 25 };
  for (let i = 0; i < 90; i++) assert.equal(await guard(from(), one, c), null); assert.ok(writes <= 5, String(writes)); let more = 0; while (!await guard(from(), two, c)) more++; assert.ok(more <= 40, String(more));
});
test('a database in trouble does not stop the game, and is not asked each time', async () => {
  let asked = 0; const db = { prepare() { asked++; throw new Error('daily limit'); } }; for (let i = 0; i < 200; i++) assert.equal(await guard(from(), db, { game: 'd', every: 10 }), null); assert.equal(asked, 1);
  let n = 0; while (!await guard(from(), db, { game: 'd', every: 10, perDay: 300 })) n++; assert.equal(n, 100, 'it still counts for itself'); assert.equal(await guard(from(), null, { game: 'e' }), null);
});
test('old days are cleared away and no address is stored', async () => {
  const db = fakeD1(); await guard(from('192.0.2.7'), db, { game: 'f' }); db.raw("INSERT INTO pm_day VALUES('f/api','2020-01-01',5)"); await guard(from('192.0.2.7'), { prepare: s => db.prepare(s) }, { game: 'f', what: 'other' });
  db.raw("UPDATE pm_day SET day='2020-01-02' WHERE day>'2020-01-01' AND name='f/api'"); await guard(from('192.0.2.7'), { prepare: s => db.prepare(s) }, { game: 'f' }); assert.deepEqual(db.raw("SELECT n FROM pm_day WHERE name='f/api'"), [{ n: 1 }]); assert.ok(!JSON.stringify(db.raw('SELECT * FROM pm_day')).includes('192.0.2'));
});

const answer = (status, body = {}, headers = {}) => async () => new Response(JSON.stringify(body), { status, headers });
test('online: a full server is left alone until it opens, also after a reload', async () => {
  const kept = new Map(), was = globalThis.localStorage, seen = []; globalThis.localStorage = { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
  try { const o = createOnline({ on: (up, why) => seen.push([up, why]) }), until = Date.now() + 3600e3; assert.equal((await o.ask(answer(200))).status, 200); assert.equal(await o.ask(answer(429, { error: 'full', until })), null); assert.ok(Math.abs(o.until - until) < 50); assert.ok(!o.isOnline); assert.deepEqual(seen, [[false, 'full']]);
    let asked = 0; const count = async () => { asked++; return new Response('{}'); }; assert.equal(await o.ask(count), null); const again = createOnline(); assert.equal(await again.ask(count), null); assert.equal(asked, 0); assert.equal(again.why, 'full'); } finally { globalThis.localStorage = was; }
});
test('online: no answer means longer and longer waits; a refusal is an answer', async () => {
  const seen = [], o = createOnline({ slot: '', waitMs: [1000, 5000], on: up => seen.push(up) }), real = Date.now; let now = real(); Date.now = () => now;
  try { const down = async () => { throw new Error('offline'); }; assert.equal(await o.ask(down), null); assert.equal(o.until - now, 1000); now += 1001; assert.equal(await o.ask(answer(503)), null); assert.equal(o.until - now, 5000); now += 5001; await o.ask(down); assert.equal(o.until - now, 5000); now += 5001; assert.equal((await o.ask(answer(409))).status, 409); assert.deepEqual(seen, [false, true]); await o.ask(down); assert.equal(o.until - now, 1000, 'an answer starts the waits again');
    now += 1001; await o.ask(answer(429, { error: 'full', until: now + 9e9 })); assert.equal(o.until - now, 86400000, 'never longer than a day'); } finally { Date.now = real; }
});
test('the list of scores goes quiet with it, and the game goes on', async () => {
  const was = [globalThis.fetch, globalThis.localStorage]; let asked = 0; globalThis.localStorage = undefined; globalThis.fetch = async () => { asked++; return new Response('{"error":"full"}', { status: 429 }); };
  try { const b = createBoard({ game: 'pts', online: createOnline() }); assert.equal(await b.start(), false); assert.equal(await b.send(5), null); assert.equal(await b.top(), null); assert.equal(asked, 1); } finally { [globalThis.fetch, globalThis.localStorage] = was; }
});

test('a new round costs the same however many are kept, and what ran out is cleared', async () => {
  const db = fakeD1(), c = { games: { pts: { best: 'high', range: [0, 100], again: true } }, perMinute: 1e6 }, post = b => board(new Request('https://g.test/b', { method: 'POST', body: JSON.stringify({ game: 'pts', ...b }) }), db, c).then(r => r.json()), P = 'a'.repeat(32);
  const old = (await post({ do: 'run' })).run, live = (await post({ do: 'run' })).run, ended = (await post({ do: 'run' })).run; for (const run of [old, live]) await post({ do: 'score', run, player: P, score: 1, keep: true }); await post({ do: 'score', run: ended, player: P, score: 2 });
  db.raw(`UPDATE pm_run SET t0=t0-${7 * 3600e3} WHERE id='${old}'`); await post({ do: 'run' }); assert.deepEqual(db.raw('SELECT id FROM pm_held'), [{ id: live }]);
  const sql = []; await board(new Request('https://g.test/b', { method: 'POST', body: '{"game":"pts","do":"run"}' }), { prepare: s => { sql.push(s); return db.prepare(s); }, batch: l => db.batch(l) }, c);
  for (const s of sql.filter(x => x.startsWith('DELETE'))) for (const step of db.raw('EXPLAIN QUERY PLAN ' + s.replaceAll('?1', '1'))) assert.ok(!/^SCAN/.test(step.detail), `${s}: ${step.detail}`);
});
test('counts: a flood from one address is dropped, the others are kept', async () => {
  const db = fakeD1(), send = (id, a) => collect(new Request('https://g.test/ev', { method: 'POST', headers: { 'cf-connecting-ip': a }, body: JSON.stringify({ game: 'g', id: id.toString(16).padStart(16, '0'), ev: [] }) }), db, { games: ['g'], events: [], perMinute: 5 });
  for (let i = 0; i < 20; i++) assert.equal((await send(i, 'flood')).status, 204); await send(99, 'player'); assert.equal(db.raw('SELECT count(*) n FROM pm_visit')[0].n, 6);
});

const find = (after, before = null, p = 'src/game.js') => findNew([{ path: p, before, after }]).map(f => f.name);
test('the check finds what burns the quota', () => {
  assert.deepEqual(find("setInterval(() => fetch('/api/top'), 5000)"), ['poll']); assert.deepEqual(find('setInterval(draw, 100); fetch("/a")'), []); assert.deepEqual(find("while (true) { try { await fetch(u); break } catch {} }"), ['forever']); assert.deepEqual(find("fetch(u, { cache: 'no-store' })"), ['nocache']);
  assert.deepEqual(find("new Response(b, { headers: { 'cache-control': 'no-store' } })"), []); assert.deepEqual(find("fetch(u, { cache: 'no-store' })", "fetch(u, { cache: 'no-store' })"), [], 'what was there is not new');
  const door = 'export async function onRequest({ request, env }) { return env.DB.prepare(q).run(); }'; assert.deepEqual(find(door, null, 'functions/api/a.js'), ['open']); assert.deepEqual(find("import { guard } from './guard.js'; " + door.replace('return', 'const no = await guard(request, env.DB, c); if (no) return no; return'), null, 'functions/api/a.js'), []);
  assert.deepEqual(find("export default { async fetch(req, env) { await env.KV.put('n', 1); } }", null, 'worker.js'), ['put', 'open']); assert.deepEqual(find('crons = ["* * * * *"]', null, 'wrangler.toml'), ['cron']); assert.deepEqual(find('crons = ["*/15 * * * *"]', null, 'wrangler.toml'), []); assert.deepEqual(find("setInterval(() => fetch(u), 9)", null, 'tools/x.mjs'), []);
  assert.deepEqual([...reasons('額度 poll：每位玩家一小時 12 次\n額度 put：<為什麼>')], ['poll']);
});
test('the check, as it runs on a pull request', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'quota-')), git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.test', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }), check = body => { try { return [0, execFileSync('node', [fileURLToPath(new URL('../scripts/quota-check.mjs', import.meta.url)), '--base', 'main', '--body', body], { cwd: dir, encoding: 'utf8', env: { ...process.env, GITHUB_EVENT_PATH: '' } })]; } catch (e) { return [e.status, e.stdout]; } };
  git('init', '-q', '-b', 'main'); mkdirSync(path.join(dir, 'src')); writeFileSync(path.join(dir, 'src/a.js'), 'let a = 1;\n'); git('add', '.'); git('commit', '-qm', 'one'); git('checkout', '-qb', 'more'); assert.equal(check('')[0], 0);
  writeFileSync(path.join(dir, 'src/a.js'), "setInterval(() => fetch('/x'), 1000);\n"); git('commit', '-qam', 'two'); const [code, said] = check(''); assert.equal(code, 1); assert.match(said, /額度 poll/); assert.equal(check('額度 poll：一小時一次，只有房主')[0], 0);
});
