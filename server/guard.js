/* A lid on what a public address may cost, server side (Cloudflare Pages Functions or a Worker, with a D1 database). Put it in front of
 * anything a stranger can call: so many requests a minute from one address, so many a day from everybody. When the day is used up it answers
 * 'full' with the time it opens again, without touching the database, and src/net/online.js makes the game go on alone until then.
 * Online rooms have a gate of their own (server/gate.js). The free quotas are shared by everything in the account: one game that is hammered must not take the others down with it.
 *
 *   import { guard } from './partmoor-guard.js';
 *   const no = await guard(request, env.DB, { game: 'my-game', perDay: 5000 }); if (no) return no;
 *
 * What it costs: one written row for every `every` requests, not one each. So the day's limit is not exact: each running copy of the Worker
 * may let up to `every` more through before it hears about the others. What it cannot do: the call itself still counts as a request of the
 * Worker; only a rate limiting rule in front of it (Cloudflare → Security) stops that.
 * No address is ever stored; it is counted in memory for a minute. */

export const GUARD_DEFAULTS = {
  perMinute: 60,       // one address. Phones of one company share addresses, so not too low
  perDay: 20000,       // everybody together, days in UTC like Cloudflare's own free quotas
  every: 50,           // requests between two looks at the shared count
  addresses: 20000,    // most addresses remembered at once: a flood of them must not fill the memory
};
const TABLE = 'CREATE TABLE IF NOT EXISTS pm_day(name TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL,PRIMARY KEY(name,day)) WITHOUT ROWID';
const DAY = 864e5, KEEP_DAYS = 14, REST_MS = 60000, ready = new WeakSet(), days = new WeakMap(), hits = new Map(); let minute = 0;

const refuse = (error, seconds, more = {}) => new Response(JSON.stringify({ error, ...more }), { status: 429, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'retry-after': String(Math.max(1, Math.ceil(seconds))) } });

/** Adds what this copy has let through to the shared count and learns the total. */
async function tell(db, s, name, day, now) {
  const mine = s.waiting; s.waiting = 0;
  try {
    if (!ready.has(db)) { await db.prepare(TABLE).run(); ready.add(db); }
    const { n } = (await db.prepare('INSERT INTO pm_day(name,day,n) VALUES(?1,?2,?3) ON CONFLICT(name,day) DO UPDATE SET n=n+?3 RETURNING n').bind(name, day, mine).all()).results[0];
    s.total = Math.max(s.total, n);
    if (n === mine) await db.prepare('DELETE FROM pm_day WHERE name=?1 AND day<?2').bind(name, new Date(now - KEEP_DAYS * DAY).toISOString().slice(0, 10)).run();   // the first of the day tidies up
  } catch { s.total += mine; s.rest = now + REST_MS; }   // the database is out or used up itself: count alone and leave it in peace for a while
}

/**
 * @param {object} db   D1 database. Without one each copy of the Worker counts for itself
 * @param {object} cfg  GUARD_DEFAULTS plus game (required) and what: a name for this address, for limits of its own ('api')
 * @returns {Promise<Response|null>} null = go on. Otherwise send this: 429 with {error: 'slow'} or {error: 'full', until: ms}
 */
export async function guard(request, db, cfg) {
  const c = { what: 'api', ...GUARD_DEFAULTS, ...cfg }, now = Date.now(), m = Math.floor(now / 60000), day = new Date(now).toISOString().slice(0, 10), name = `${c.game}/${c.what}`;
  if (!c.game) throw new Error('guard: game is missing');
  const until = (Math.floor(now / DAY) + 1) * DAY, full = () => refuse('full', (until - now) / 1000, { until });
  const at = db || hits; if (!days.has(at)) days.set(at, new Map());
  let s = days.get(at).get(name); if (!s || s.day !== day) days.get(at).set(name, s = { day, total: 0, waiting: 0, rest: 0, first: null });
  if (s.total + s.waiting >= c.perDay) { if (db && s.waiting && now >= s.rest) await tell(db, s, name, day, now); return full(); }   // the last ones are told too, once
  if (m !== minute || hits.size > c.addresses) { minute = m; hits.clear(); }
  const who = `${name} ${request.headers.get('cf-connecting-ip') || ''}`, n = (hits.get(who) || 0) + 1; hits.set(who, n);
  if (n > c.perMinute) return refuse('slow', 60 - (now / 1000) % 60);
  s.waiting++;
  if (!db) return null;
  // a copy that has just started does not know what the others have let through: it asks first, once
  if (!s.first) await (s.first = tell(db, s, name, day, now)); else { await s.first; if (s.waiting >= c.every && now >= s.rest) await tell(db, s, name, day, now); }
  return s.total + s.waiting > c.perDay ? full() : null;
}
