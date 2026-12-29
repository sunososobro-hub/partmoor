import test from 'node:test';
import assert from 'node:assert/strict';
import { report } from '../server/report.js';
import { createReport } from '../src/net/report.js';
import { fakeD1 } from './d1.js';

const cfg = { game: 'g', perTenMinutes: 1000, clean: (data, note) => (data && typeof data.v === 'string' ? { data: { v: data.v }, note: String(note ?? '').slice(0, 5), kind: data.v } : null) };
const post = (db, body, more = {}, headers = {}) => report(new Request('https://t.test/api/report', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers }), db, { ...cfg, ...more });

test('only what clean lets through is kept, under a short number', async () => {
  const db = fakeD1();
  const r = await post(db, { data: { v: '1', name: 'somebody' }, note: 'abcdefgh' });
  assert.equal(r.status, 200);
  assert.match((await r.json()).code, /^[2-9A-Z]{6}$/);
  const [row] = db.raw('SELECT * FROM pm_report');
  assert.deepEqual([row.data, row.note, row.kind], ['{"v":"1"}', 'abcde', '1']);
});

test('no reading, no other site, no big body, no database', async () => {
  const db = fakeD1();
  assert.equal((await report(new Request('https://t.test/api/report'), db, cfg)).status, 405);
  assert.equal((await post(db, { data: { v: '1' } }, {}, { origin: 'https://else.test' })).status, 403);
  assert.equal((await post(db, { data: { v: 'x'.repeat(9000) } })).status, 413);
  assert.equal((await post(db, 'not json')).status, 400);
  assert.equal((await post(db, { data: {} })).status, 400);
  assert.equal((await post(null, { data: { v: '1' } })).status, 503);
});

test('limits: one address, all players in a day, all lines; old lines go', async () => {
  const db = fakeD1(), one = { data: { v: '1' } }, ip = { 'cf-connecting-ip': '192.0.2.7' };
  assert.equal((await post(db, one, { perTenMinutes: 1 }, ip)).status, 200);
  assert.equal((await post(db, one, { perTenMinutes: 1 }, ip)).status, 429);
  assert.equal((await post(db, one, { perDay: 1 })).status, 429);
  assert.equal((await post(db, one, { most: 1 })).status, 429);
  db.raw(`UPDATE pm_report SET at=at-${61 * 86400e3}`);
  assert.equal((await post(db, one, { most: 1 })).status, 200);
  assert.equal(db.raw('SELECT count(*) n FROM pm_report')[0].n, 1);
  assert.ok(!JSON.stringify(db.raw('SELECT * FROM pm_report')).includes('192.0.2.7'));
});

test('browser side: the number, the day limit, and errors instead of throwing', async () => {
  const kept = new Map(), bodies = [];
  globalThis.localStorage = { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
  globalThis.fetch = async (url, o) => { bodies.push(JSON.parse(o.body)); return new Response('{"code":"AB23CD"}'); };
  const list = createReport({ perDay: 1 });
  assert.deepEqual(await list.send({ v: '1' }, 'hi'), { code: 'AB23CD' });
  assert.deepEqual(bodies[0], { data: { v: '1' }, note: 'hi' });
  assert.deepEqual(await list.send({ v: '1' }), { error: 'slow' });
  assert.equal(bodies.length, 1);
  kept.clear();
  globalThis.fetch = async () => new Response('{"error":"full"}', { status: 429 });
  assert.deepEqual(await createReport().send({}), { error: 'full' });
  globalThis.fetch = async () => { throw new Error('offline'); };
  assert.deepEqual(await createReport().send({}), { error: 'off' });
});

test('a picture: only a small JPEG, only where the game allows it, into an older table too', async () => {
  const db = fakeD1(), shot = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(20000), one = { data: { v: '1' }, shot };
  db.raw('CREATE TABLE pm_report(code TEXT PRIMARY KEY,game TEXT NOT NULL,at INTEGER NOT NULL,kind TEXT NOT NULL,data TEXT NOT NULL,note TEXT NOT NULL) WITHOUT ROWID');
  assert.equal((await post(db, one)).status, 413);
  const more = { shotBytes: 30000, mostShots: 1 };
  assert.equal((await post(db, { data: { v: '1' }, shot: 'data:text/html;base64,AAAA' }, more)).status, 400);
  assert.equal((await post(db, { ...one, data: { v: 'x'.repeat(9000) } }, more)).status, 413);
  assert.equal((await post(db, one, more)).status, 200);
  assert.equal(db.raw('SELECT shot FROM pm_report')[0].shot, shot);
  assert.equal((await post(db, one, more)).status, 429);
  assert.equal((await post(db, { data: { v: '1' } }, more)).status, 200);
});
