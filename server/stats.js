/* Anonymous play counts, server side (Cloudflare Pages Functions or a Worker, with a D1 database).
 * Tables are created on the first request. Several games can share one database: every row carries the game's name.
 * Never reads or stores the IP. The country is the two-letter code Cloudflare already provides. */

export const LIMITS = { perMinute: 120, body: 16384, events: 60, text: 60, actPerPost: 600, days: 90 };
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS pm_visit(game TEXT NOT NULL,id TEXT NOT NULL,day TEXT NOT NULL,t0 INTEGER,t1 INTEGER,dev INTEGER,mob INTEGER,cc TEXT,ref TEXT,utm TEXT,lang TEXT,ret INTEGER,
   act INTEGER DEFAULT 0,rounds INTEGER DEFAULT 0,done INTEGER DEFAULT 0,u TEXT,PRIMARY KEY(game,id)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS pm_event(game TEXT NOT NULL,day TEXT NOT NULL,dev INTEGER NOT NULL,name TEXT NOT NULL,label TEXT NOT NULL,n INTEGER NOT NULL,total REAL NOT NULL,nv INTEGER NOT NULL,PRIMARY KEY(game,day,dev,name,label)) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS pm_visit_day ON pm_visit(game,day)`,
];
// only for games that pass `steps`: how far each visit got
const STEPS = `CREATE TABLE IF NOT EXISTS pm_last(game TEXT NOT NULL,id TEXT NOT NULL,step TEXT NOT NULL,at REAL NOT NULL,PRIMARY KEY(game,id)) WITHOUT ROWID`;
const ready = new WeakSet(), stepsReady = new WeakSet();
// columns added after the table first existed: added to an old table in place, its rows stay (NULL there)
const ADDED = ['ALTER TABLE pm_visit ADD COLUMN u TEXT'];
async function ensure(db) {
  if (ready.has(db)) return;
  await db.batch(SCHEMA.map(s => db.prepare(s)));
  for (const sql of ADDED) try { await db.prepare(sql).run(); } catch (e) { if (!/duplicate column/i.test(String(e?.message))) throw e; }
  ready.add(db);
}

// how often one address may send, kept in memory for a minute and never stored. Phones share addresses, and a player sends a few times a minute
const hits = new Map(); let minute = 0;
const busy = (ip, max) => { const m = Math.floor(Date.now() / 60000); if (m !== minute || hits.size > 20000) { minute = m; hits.clear(); } const n = (hits.get(ip) || 0) + 1; hits.set(ip, n); return n > max; };

const text = v => typeof v === 'string' ? v.slice(0, LIMITS.text) : '';
const int = (v, lo, hi) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : lo;
const done = () => new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });

/** Same time whatever the first wrong character is, so the key cannot be guessed letter by letter. */
export async function sameKey(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const h = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

/**
 * POST from src/stats.js. Always answers 204: the game must not notice a broken counter.
 * @param {{games: string[], events: string[], labels?: number, perMinute?: number}} cfg  accepted game and event names; everything else is dropped,
 *   so a stranger cannot fill the table with made-up names. labels = most different labels kept per event and day.
 *   steps = names of the places a visit goes through (optional). The game calls event('step', name, performance.now()) on reaching
 *   one ('step' must be in events too); the table pm_last then holds the latest step of every visit, which is where it was left.
 */
export async function collect(request, db, cfg) {
  try {
    if (!db || request.method !== 'POST') return done();
    if (Number(request.headers.get('content-length')) > LIMITS.body) return done();
    if (busy(request.headers.get('cf-connecting-ip') || '', cfg.perMinute ?? LIMITS.perMinute)) return done();
    const raw = await request.text();
    if (raw.length > LIMITS.body) return done();
    const b = JSON.parse(raw);
    if (!b || !cfg.games.includes(b.game) || !/^[0-9a-f]{16}$/.test(b.id || '')) return done();
    await ensure(db);
    const now = Date.now(), day = new Date(now).toISOString().slice(0, 10), dev = b.dev ? 1 : 0;
    const act = int(b.act, 0, LIMITS.actPerPost), tally = new Map();
    let rounds = 0, ended = 0, last = null;
    for (const e of Array.isArray(b.ev) ? b.ev.slice(0, LIMITS.events) : []) {
      if (!Array.isArray(e) || !cfg.events.includes(e[0])) continue;
      if (e[0] === 'start') rounds++;
      if (e[0] === 'end') ended++;
      if (e[0] === 'step' && cfg.steps) {
        if (!cfg.steps.includes(e[1])) continue;
        const at = Number.isFinite(e[2]) ? e[2] : 0;
        if (!last || at >= last.at) last = { step: e[1], at };
      }
      const label = text(e[1]), k = e[0] + '\n' + label, t = tally.get(k) || { name: e[0], label, n: 0, total: 0, nv: 0 };
      t.n++; if (Number.isFinite(e[2])) { t.total += e[2]; t.nv++; } tally.set(k, t);
    }
    const p = b.open && typeof b.open === 'object' ? b.open : null, cc = text(request.cf?.country) || null;
    const u = typeof b.u === 'string' && /^[0-9a-f]{16}$/.test(b.u) ? b.u : null;   // random device code, see src/stats.js
    const batch = [db.prepare(`INSERT INTO pm_visit(game,id,day,t0,t1,dev,mob,cc,ref,utm,lang,ret,act,rounds,done,u) VALUES(?1,?2,?3,?4,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15)
      ON CONFLICT(game,id) DO UPDATE SET t1=?4,act=act+?12,rounds=rounds+?13,done=done+?14,mob=coalesce(mob,?6),ref=coalesce(ref,?8),utm=coalesce(utm,?9),lang=coalesce(lang,?10),ret=coalesce(ret,?11),u=coalesce(u,?15)`)
      .bind(b.game, b.id, day, now, dev, p ? (p.mob ? 1 : 0) : null, cc, p ? text(p.ref) : null, p ? text(p.utm) : null, p ? text(p.lang) : null, p ? int(p.ret, 0, 4) : null, act, rounds, ended, u)];
    // counted per day, not stored one by one: a busy day costs the same rows as a quiet one
    const maxLabels = cfg.labels ?? 50;
    for (const t of tally.values()) batch.push(db.prepare(`INSERT INTO pm_event(game,day,dev,name,label,n,total,nv)
      SELECT ?1,?2,?3,?4,CASE WHEN EXISTS(SELECT 1 FROM pm_event WHERE game=?1 AND day=?2 AND dev=?3 AND name=?4 AND label=?5)
        OR (SELECT count(*) FROM pm_event WHERE game=?1 AND day=?2 AND dev=?3 AND name=?4)<?9 THEN ?5 ELSE '(other)' END,?6,?7,?8 WHERE true
      ON CONFLICT(game,day,dev,name,label) DO UPDATE SET n=n+?6,total=total+?7,nv=nv+?8`)
      .bind(b.game, day, dev, t.name, t.label, t.n, t.total, t.nv, maxLabels));
    if (last) {
      if (!stepsReady.has(db)) { await db.prepare(STEPS).run(); stepsReady.add(db); }
      // beacons can arrive out of order: an earlier step never replaces a later one
      batch.push(db.prepare(`INSERT INTO pm_last(game,id,step,at) VALUES(?1,?2,?3,?4) ON CONFLICT(game,id) DO UPDATE SET step=?3,at=?4 WHERE ?4>=at`).bind(b.game, b.id, last.step, last.at));
    }
    await db.batch(batch);
  } catch { /* dropped on purpose */ }
  return done();
}

/**
 * GET ?game=<name>&days=14&dev=0 with the header "Authorization: Bearer <key>". The key is never accepted in the address,
 * where it would end up in logs and browser history.
 */
export async function report(request, db, key) {
  if (!db || !key) return json({ error: 'not configured' }, 503);
  if (!await sameKey((request.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''), key)) return json({ error: 'unauthorized' }, 401);
  await ensure(db);
  const u = new URL(request.url), game = u.searchParams.get('game') || '', dev = u.searchParams.get('dev') === '1' ? 1 : 0;
  const days = int(Number(u.searchParams.get('days') || 14), 1, LIMITS.days), from = new Date(Date.now() - (days - 1) * 864e5).toISOString().slice(0, 10);
  const all = (sql) => db.prepare(sql).bind(game, from, dev).all().then(r => r.results), W = 'game=?1 AND day>=?2 AND dev=?3';
  const cols = `count(*) visits,sum(rounds>0) played,sum(done>0) finished,round(avg(CASE WHEN rounds>0 THEN act END)/60.0,1) avgMinutesPlayed`;
  const by = (k) => all(`SELECT ${k} k,${cols} FROM pm_visit WHERE ${W} GROUP BY 1 ORDER BY visits DESC LIMIT 20`);
  // per device, over the days asked for. Visits without a code (old pages, storage blocked) are only counted, never guessed.
  const per = `WITH d AS (SELECT u,count(*) n,max(ret>=2) back,sum(act) a FROM pm_visit WHERE ${W} AND u IS NOT NULL GROUP BY u)`;
  const [[people], [played], times, byDay, device, returning, source, campaign, country, events] = await Promise.all([
    all(`${per} SELECT count(*) people,coalesce(sum(n),0) visits,round(avg(n),2) visitsPerPerson,coalesce(sum(n>1),0) moreThanOnce,coalesce(sum(back),0) cameBack,
      (SELECT count(*) FROM pm_visit WHERE ${W} AND u IS NULL) visitsWithoutCode FROM d`),
    all(`${per},r AS (SELECT a,row_number() OVER (ORDER BY a) i,count(*) OVER () c FROM d WHERE a>0)
      SELECT count(*) played,round(avg(a)/60.0,1) avgMinutes,round((SELECT avg(a) FROM r WHERE i IN ((c+1)/2,(c+2)/2))/60.0,1) medianMinutes FROM r`),
    all(`${per} SELECT CASE WHEN n=1 THEN '1' WHEN n=2 THEN '2' WHEN n<=5 THEN '3-5' ELSE '6+' END k,count(*) people FROM d GROUP BY 1 ORDER BY min(n)`),
    all(`SELECT day k,${cols} FROM pm_visit WHERE ${W} GROUP BY day ORDER BY day DESC`),
    by(`CASE mob WHEN 1 THEN 'phone' WHEN 0 THEN 'computer' ELSE 'unknown' END`),
    by(`CASE ret WHEN 0 THEN 'new' WHEN 1 THEN 'same day' WHEN 2 THEN 'next day' WHEN 3 THEN 'within a week' WHEN 4 THEN 'later' ELSE 'unknown' END`),
    by(`coalesce(nullif(ref,''),'direct')`), by(`coalesce(nullif(utm,''),'none')`), by(`coalesce(cc,'unknown')`),
    all(`SELECT name,label,sum(n) n,CASE WHEN sum(nv)>0 THEN round(sum(total)/sum(nv),2) END average FROM pm_event WHERE ${W} GROUP BY name,label ORDER BY name,n DESC LIMIT 300`),
  ]);
  return json({ game, from, days, dev, people: { ...people, ...played, byVisits: times }, byDay, device, returning, source, campaign, country, events });
}

/** GET ?days=14: every game in the database on one page, most visited first. Same key as report(). */
export async function overview(request, db, key) {
  if (!db || !key) return json({ error: 'not configured' }, 503);
  if (!await sameKey((request.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''), key)) return json({ error: 'unauthorized' }, 401);
  await ensure(db);
  const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10), days = int(Number(new URL(request.url).searchParams.get('days') || 14), 1, LIMITS.days);
  const all = (sql, ...a) => db.prepare(sql).bind(...a).all().then(r => r.results);
  const [games, errors] = await Promise.all([
    all(`SELECT game,count(*) visits,sum(day=?2) today,sum(rounds>0) played,sum(done>0) finished,round(avg(CASE WHEN rounds>0 THEN act END)/60.0,1) avgMinutesPlayed,sum(mob=1) phone,sum(ret>=2) cameBack,count(DISTINCT u) people
      FROM pm_visit WHERE day>=?1 AND dev=0 GROUP BY game ORDER BY visits DESC LIMIT 100`, day(days - 1), day(0)),
    all(`SELECT game,sum(n) n FROM pm_event WHERE day>=?1 AND dev=0 AND name='error' GROUP BY game`, day(days - 1)),
  ]);
  for (const g of games) g.errors = errors.find(e => e.game === g.game)?.n || 0;
  return json({ days, games });
}
