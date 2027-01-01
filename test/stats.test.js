import test from 'node:test'; import assert from 'node:assert/strict';
import { collect, report, overview, sameKey } from '../server/stats.js'; import { fakeD1 } from './d1.js';
import { createStats, stayRange, isTestTraffic } from '../src/net/stats.js';
import { readFileSync } from 'node:fs';
const cfg = { games: ['g1', 'g2'], events: ['start', 'end', 'score'], labels: 3 }, id = n => n.toString(16).padStart(16, '0');
const post = (db, b, c = cfg) => collect(new Request('https://x/api/ev', { method: 'POST', body: typeof b === 'string' ? b : JSON.stringify(b) }), db, c);
const read = (db, qs, key = 'k') => report(new Request('https://x/api/stats?' + qs, { headers: key ? { authorization: 'Bearer ' + key } : {} }), db, 'k');
const open = { mob: 1, ref: 'www.threads.net', utm: '', lang: 'zh-TW', ret: 0 };

test('counts visits, rounds, time and events; games stay apart', async () => { const db = fakeD1();
  await post(db, { game: 'g1', id: id(1), act: 0, ev: [], open });
  await post(db, { game: 'g1', id: id(1), act: 60, ev: [['start', '', null], ['score', '', 10], ['score', '', 20], ['end', 'win', null]] });
  await post(db, { game: 'g1', id: id(1), act: 60, ev: [['start', '', null]] });
  await post(db, { game: 'g1', id: id(2), act: 0, ev: [], open: { ...open, mob: 0, ref: '', ret: 2 } });
  await post(db, { game: 'g2', id: id(1), act: 5, ev: [], open });
  await post(db, { game: 'g1', id: id(3), dev: 1, act: 5, ev: [], open });
  const r = await (await read(db, 'game=g1')).json();
  assert.deepEqual({ ...r.byDay[0], k: 0 }, { k: 0, visits: 2, played: 1, finished: 1, avgMinutesPlayed: 2 });
  assert.deepEqual(r.device.map(x => x.k).sort(), ['computer', 'phone']); assert.ok(r.source.some(x => x.k === 'www.threads.net') && r.source.some(x => x.k === 'direct'));
  assert.ok(r.returning.some(x => x.k === 'next day')); assert.deepEqual(r.events.find(e => e.name === 'score'), { name: 'score', label: '', n: 2, average: 15 });
  assert.equal((await (await read(db, 'game=g1&dev=1')).json()).byDay[0].visits, 1); });
test('junk is dropped quietly', async () => { const db = fakeD1(); await post(db, { game: 'g1', id: id(1), ev: [], open });
  for (const b of ['', 'null', '[]', '{', { game: 'nope', id: id(9), ev: [] }, { game: 'g1', id: "x'; DROP TABLE pm_visit;--", ev: [] }, 'x'.repeat(20000)]) assert.equal((await post(db, b)).status, 204);
  await post(db, { game: 'g1', id: id(2), act: 1e9, ev: [['evil', 'x'], null, 5, ['score', { a: 1 }, 'NaN']], open: 7 });
  assert.equal(db.raw('SELECT count(*) n FROM pm_visit')[0].n, 2); assert.deepEqual(db.raw('SELECT name,label,nv FROM pm_event'), [{ name: 'score', label: '', nv: 0 }]); assert.equal(db.raw(`SELECT act FROM pm_visit WHERE id='${id(2)}'`)[0].act, 600); });
test('made-up labels cannot flood the table', async () => { const db = fakeD1();
  await post(db, { game: 'g1', id: id(1), ev: Array.from({ length: 20 }, (_, i) => ['end', 'L' + i]) }); await post(db, { game: 'g1', id: id(1), ev: [['end', 'L0']] });
  const r = db.raw(`SELECT label,n FROM pm_event ORDER BY label`); assert.deepEqual(r, [{ label: '(other)', n: 17 }, { label: 'L0', n: 2 }, { label: 'L1', n: 1 }, { label: 'L2', n: 1 }]); });
test('report needs the key, in the header only', async () => { const db = fakeD1();
  assert.equal((await read(db, 'game=g1', null)).status, 401); assert.equal((await read(db, 'game=g1&key=k', 'wrong')).status, 401); assert.equal((await read(db, 'game=g1')).status, 200);
  assert.equal((await report(new Request('https://x/'), db, '')).status, 503); assert.ok(!await sameKey('', '')); });
test('no database: still 204', async () => assert.equal((await post(undefined, {})).status, 204));
test('overview: every game on one page, test traffic left out, key needed', async () => { const db = fakeD1(), c = { ...cfg, events: [...cfg.events, 'error'] };
  await post(db, { game: 'g1', id: id(1), act: 120, ev: [['start'], ['end', 'win']], open }, c); await post(db, { game: 'g1', id: id(2), ev: [['error', 'x is not defined']], open: { ...open, mob: 0, ret: 2 } }, c); await post(db, { game: 'g2', id: id(3), ev: [], open }, c); await post(db, { game: 'g2', id: id(4), dev: 1, ev: [], open }, c);
  const get = k => overview(new Request('https://x/?days=7', { headers: { authorization: 'Bearer ' + k } }), db, 'k'); assert.equal((await get('no')).status, 401);
  assert.deepEqual((await (await get('k')).json()).games, [{ game: 'g1', visits: 2, today: 2, played: 1, finished: 1, avgMinutesPlayed: 2, phone: 1, cameBack: 1, people: 0, errors: 1 }, { game: 'g2', visits: 1, today: 1, played: 0, finished: 0, avgMinutesPlayed: null, phone: 1, cameBack: 0, people: 0, errors: 0 }]); });
test('steps: the latest one of every visit is kept, whatever order the beacons come in', async () => { const db = fakeD1(), c = { ...cfg, events: [...cfg.events, 'step'], steps: ['load', 'home', 'in'] };
  await post(db, { game: 'g1', id: id(1), ev: [['step', 'load', 5]], open }, c);
  await post(db, { game: 'g1', id: id(1), ev: [['step', 'in', 900]] }, c); await post(db, { game: 'g1', id: id(1), ev: [['step', 'home', 100], ['step', 'made-up', 2000]] }, c);
  await post(db, { game: 'g1', id: id(2), ev: [['step', 'load', 4], ['step', 'home', 80]], open }, c);
  assert.deepEqual(db.raw('SELECT step FROM pm_last ORDER BY id').map(r => r.step), ['in', 'home']);
  assert.ok(!db.raw(`SELECT label FROM pm_event WHERE name='step'`).some(r => r.label === 'made-up')); });
test('no steps asked for: no extra table', async () => { const db = fakeD1(); await post(db, { game: 'g1', id: id(1), ev: [], open });
  assert.equal(db.raw(`SELECT count(*) n FROM sqlite_master WHERE name='pm_last'`)[0].n, 0); });

const U = n => 'd' + n.toString(16).padStart(15, '0');
test('device codes: how many people, how often, who came back, play time average and median', async () => { const db = fakeD1();
  const visit = (n, u, act, ret = 1) => post(db, { game: 'g1', id: id(n), u, act, ev: [], open: { ...open, ret } });
  await visit(1, U(1), 60, 0); await visit(2, U(1), 60, 2); await visit(3, U(1), 0); await visit(4, U(2), 300); await visit(5, U(3), 600); await visit(6, U(4), 0);
  await visit(7, undefined, 30); await visit(8, "x'; DROP TABLE pm_visit;--", 30); await post(db, { game: 'g1', id: id(9), u: U(9), dev: 1, act: 9, ev: [] });
  await post(db, { game: 'g1', id: id(4), act: 0, ev: [] });   // a later beacon without the code keeps it
  const r = (await (await read(db, 'game=g1')).json()).people;
  assert.deepEqual(r, { people: 4, visits: 6, visitsPerPerson: 1.5, moreThanOnce: 1, cameBack: 1, visitsWithoutCode: 2, played: 3, avgMinutes: 5.7, medianMinutes: 5, byVisits: [{ k: '1', people: 3 }, { k: '3-5', people: 1 }] }); });
test('nobody yet: zeros, no crash', async () => { const r = (await (await read(fakeD1(), 'game=g1')).json()).people;
  assert.deepEqual(r, { people: 0, visits: 0, visitsPerPerson: null, moreThanOnce: 0, cameBack: 0, visitsWithoutCode: 0, played: 0, avgMinutes: null, medianMinutes: null, byVisits: [] }); });
test('a table from before the column gets it, old rows stay', async () => { const db = fakeD1();
  db.raw('CREATE TABLE pm_visit(game TEXT NOT NULL,id TEXT NOT NULL,day TEXT NOT NULL,t0 INTEGER,t1 INTEGER,dev INTEGER,mob INTEGER,cc TEXT,ref TEXT,utm TEXT,lang TEXT,ret INTEGER,act INTEGER DEFAULT 0,rounds INTEGER DEFAULT 0,done INTEGER DEFAULT 0,PRIMARY KEY(game,id)) WITHOUT ROWID');
  db.raw(`INSERT INTO pm_visit(game,id,day,act) VALUES('g1','${id(1)}','2000-01-01',7)`);
  await post(db, { game: 'g1', id: id(2), u: U(2), ev: [], open });
  assert.deepEqual(db.raw('SELECT act,u FROM pm_visit ORDER BY id'), [{ act: 7, u: null }, { act: 0, u: U(2) }]);
  const again = { ...db };   // a second server instance on the same database: the column is already there
  await post(again, { game: 'g1', id: id(3), u: U(2), ev: [], open }); assert.equal(db.raw('SELECT count(*) n FROM pm_visit')[0].n, 3); });

// the browser side, with just enough of a page around it
async function sent(storage, search = '') {
  const keys = ['document', 'location', 'localStorage', 'matchMedia', 'navigator', 'addEventListener', 'removeEventListener'];
  const old = keys.map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  const put = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  put('document', { referrer: '', hidden: false, addEventListener() {}, removeEventListener() {} });
  put('location', { protocol: 'https:', hostname: 'game.example', search }); put('localStorage', storage);
  put('matchMedia', () => ({ matches: false })); put('addEventListener', () => {}); put('removeEventListener', () => {});
  const blobs = [], out = []; put('navigator', { language: 'zh-TW', sendBeacon: (_, blob) => (blobs.push(blob), true) });
  try { createStats({ game: 'g1' }).destroy?.(); for (const b of blobs) out.push(JSON.parse(await b.text())); }
  finally { for (const [k, d] of old) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
  return out;
}
const memory = (m = new Map()) => ({ getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)) });
test('the browser keeps one device code; ids still change with every page', async () => { const s = memory();
  const [a] = await sent(s), [b] = await sent(s); assert.match(a.u, /^[0-9a-f]{16}$/); assert.equal(a.u, b.u); assert.notEqual(a.id, b.id); assert.notEqual(a.u, a.id); });
test('no storage: no code, still counted; opted out: nothing at all', async () => {
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } }, full = { getItem: () => null, setItem() { throw new Error('full'); } };
  for (const s of [blocked, full]) { const [a] = await sent(s); assert.ok(a.id && !('u' in a)); }
  const s = memory(); assert.deepEqual(await sent(s, '?nostats=1'), []); assert.equal(s.getItem('stats-g1-device'), null); });

// one page: what a game does with it, and what leaves it
async function funnel(opts, use) {
  const keys = ['document', 'location', 'localStorage', 'matchMedia', 'navigator', 'addEventListener', 'removeEventListener', 'performance', 'setInterval', 'clearInterval'];
  const old = keys.map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  const put = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  const heard = {}, on = (n, f) => (heard[n] ??= new Set()).add(f), off = (n, f) => heard[n]?.delete(f), blobs = [], ticks = []; let now = 0;
  const document = { referrer: '', hidden: false, addEventListener: on, removeEventListener: off };
  put('document', document); put('location', { protocol: 'https:', hostname: 'game.example', search: '' }); put('localStorage', memory());
  put('matchMedia', () => ({ matches: true })); put('addEventListener', on); put('removeEventListener', off);
  put('performance', { now: () => now }); put('setInterval', f => ticks.push(f)); put('clearInterval', () => {});
  put('navigator', { language: 'zh-TW', userAgent: 'Mozilla/5.0', sendBeacon: (_, b) => (blobs.push(b), true) });
  const fire = n => [...heard[n] ?? []].forEach(f => f({}));
  const page = {
    wait(s) { for (let i = 0; i < s; i++) { now += 1000; ticks.forEach(f => f()); } },
    touch: () => fire('pointerdown'), hide(h = true) { document.hidden = h; fire('visibilitychange'); }, close: () => fire('pagehide'),
  };
  try { const s = createStats({ game: 'g1', ...opts }); use(s, page); s.destroy(); const out = []; for (const b of blobs) out.push(JSON.parse(await b.text())); return out; }
  finally { for (const [k, d] of old) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
}
const STEPS = ['load', 'home', 'press', 'in', 'end'], events = out => out.flatMap(b => b.ev), stay = { from: 'home', to: 'press' };
test('a step is sent once a page, at once, and only a name on the list', async () => {
  const out = await funnel({ steps: STEPS }, (s, p) => { p.wait(2); assert.equal(s.step('load'), true); assert.equal(s.step('load'), false); assert.equal(s.step('made_up'), false); p.wait(1); s.step('home'); });
  assert.deepEqual(events(out), [['step', 'load', 2000], ['step', 'home', 3000]]); assert.equal(out.filter(b => b.ev.length).length, 2); });
test('the home page left without pressing start tells how long, once; not after start, not before home', async () => {
  const left = await funnel({ steps: STEPS, stay }, (s, p) => { s.step('home'); p.wait(12); p.hide(); p.hide(false); p.wait(5); p.close(); });
  assert.deepEqual(events(left).filter(e => e[0] === 'stay'), [['stay', '10-30s', 12000]]);
  for (const use of [(s, p) => { s.step('home'); s.step('press'); p.close(); }, (s, p) => { s.step('load'); p.close(); }]) assert.ok(!events(await funnel({ steps: STEPS, stay }, use)).some(e => e[0] === 'stay'));
  assert.deepEqual([0, 3000, 10000, 30000, 60000, 180000].map(stayRange), ['0-3s', '3-10s', '10-30s', '30-60s', '1-3m', '3m+']); });
test('watch: only time with a hand on it and the game on is play time; playing() takes over again', async () => {
  const act = async use => (await funnel({ flushMs: 1e9 }, use)).reduce((a, b) => a + b.act, 0);
  assert.equal(await act((s, p) => { s.watch(); p.wait(20); }), 0, 'never touched');
  assert.equal(await act((s, p) => { s.watch(); p.touch(); p.wait(100); }), 29, 'stops 30 s after the last touch');
  assert.equal(await act((s, p) => { let on = false; s.watch(() => on); p.touch(); p.wait(5); on = true; p.wait(5); }), 5);
  assert.equal(await act((s, p) => { s.watch(() => { throw new Error('x'); }); p.touch(); p.wait(5); }), 0);
  assert.equal(await act((s, p) => { s.watch(() => false); s.playing(true); p.wait(7); }), 7); });
test('test traffic: other addresses, driven browsers and ?debug; the game\'s own dev wins', async () => {
  const is = (hostname, search = '', driven = false) => isTestTraffic(['game.example'], { hostname, search, driven });
  assert.deepEqual([is('game.example'), is('abc.game.example'), is('localhost'), is('game.example', '?debug'), is('game.example', '', true)], [false, true, true, true, true]);
  const dev = async o => (await funnel(o, () => {}))[0].dev;
  assert.equal(await dev({ hosts: ['game.example'] }), 0); assert.equal(await dev({ hosts: ['other.example'] }), 1); assert.equal(await dev({ hosts: ['other.example'], dev: false }), 0); assert.equal(await dev({}), 0); });
test('the queries in docs/net.md run on what the server keeps', async () => { const db = fakeD1(), c = { games: ['my-game'], events: ['step', 'stay'], steps: STEPS };
  await post(db, { game: 'my-game', id: id(1), ev: [['step', 'load', 1000], ['step', 'home', 3000], ['stay', '3-10s', 5000]], open }, c);
  await post(db, { game: 'my-game', id: id(2), ev: [['step', 'load', 3000], ['step', 'home', 5000], ['step', 'press', 9000]], open }, c);
  const queries = [...readFileSync(new URL('../docs/net.md', import.meta.url), 'utf8').matchAll(/```sql\n([\s\S]*?)```/g)].map(m => db.raw(m[1].trim().replace(/;$/, '')));
  assert.equal(queries.length, 3); const [last, secs, stayed] = queries;
  assert.deepEqual(last.map(r => [r.最後一步, r.全部]).sort(), [['home', 1], ['press', 1]]);
  assert.deepEqual(secs.map(r => [r.步驟, r.次數, r.開頁後平均秒, r.比上一步多幾秒]), [['load', 2, 2, null], ['home', 2, 4, 2], ['press', 1, 9, 5], ['in', 0, null, null], ['end', 0, null, null]]);
  assert.deepEqual(stayed, [{ 停留: '3-10s', 次數: 1, 平均秒: 5 }]); });
