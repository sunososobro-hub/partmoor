/* High scores, server side (Cloudflare Pages Functions or a Worker, with a D1 database). Tables are created on the first request;
 * several games can share one database. Every player has one line: his best.
 * What it stops: made-up numbers, sending the same round twice, and times shorter than the round really took. What it cannot stop: somebody who
 * rewrites the game itself. The score comes from the player's own machine, so do not hang prizes on it. */

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS pm_run(id TEXT PRIMARY KEY,game TEXT NOT NULL,t0 INTEGER NOT NULL) WITHOUT ROWID',
  'CREATE INDEX IF NOT EXISTS pm_run_age ON pm_run(t0)',
  'CREATE TABLE IF NOT EXISTS pm_best(game TEXT NOT NULL,player TEXT NOT NULL,name TEXT NOT NULL,score REAL NOT NULL,extra TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(game,player)) WITHOUT ROWID',
  'CREATE INDEX IF NOT EXISTS pm_best_score ON pm_best(game,score,at)',
  'CREATE TABLE IF NOT EXISTS pm_held(id TEXT PRIMARY KEY,player TEXT NOT NULL) WITHOUT ROWID',
];
const ready = new WeakSet(), hits = new Map(), counted = new WeakMap(); let minute = 0;
// counting a list reads every line of it. A short one is counted each time, a long one once a minute
const COUNT_ALWAYS = 500, COUNT_MS = 60000;
async function total(db, game) {
  const known = counted.get(db)?.get(game); if (known && Date.now() - known.at < COUNT_MS) return known.n;
  const { n } = (await db.prepare('SELECT count(*) n FROM pm_best WHERE game=?1').bind(game).all()).results[0];
  if (n > COUNT_ALWAYS) { if (!counted.has(db)) counted.set(db, new Map()); counted.get(db).set(game, { n, at: Date.now() }); } return n;
}
async function ensure(db) { if (!ready.has(db)) { await db.batch(SCHEMA.map(s => db.prepare(s))); ready.add(db); } }
const json = (o, status = 200, age = 0) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': age ? `public, max-age=${age}` : 'no-store', 'x-robots-tag': 'noindex' } });
// kept in memory for a minute and never stored
const busy = (ip, max) => { const m = Math.floor(Date.now() / 60000); if (m !== minute) { minute = m; hits.clear(); } const n = (hits.get(ip) || 0) + 1; hits.set(ip, n); return n > max; };
/** One line of plain letters: no control or invisible characters, no line breaks. */
export const cleanName = (s, max = 10) => [...String(s ?? '').normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/gu, ' ').trim()].slice(0, max).join('');

/**
 * GET ?game=        -> {top: [{name, score, extra}], total}
 * POST {do: 'run' | 'score' | 'name', ...} from src/board.js
 * @param {object} cfg  {games: {'my-game': {
 *   best: 'high' | 'low'
 *   range: [least, most]   scores outside are refused
 *   seconds: score => n    at least this many seconds must have passed since the round began. For a race against time: score => score / 1000
 *   again: true            a round may be sent more than once while it goes on ({keep: true}), by one player only
 *   }}, top: 20, nameLength: 10, perMinute: 30, keepHours: 6, allowName: name => boolean}
 */
export async function board(request, db, cfg) {
  const c = { top: 20, nameLength: 10, perMinute: 30, keepHours: 6, ...cfg }, u = new URL(request.url), own = k => typeof k === 'string' && Object.hasOwn(c.games, k) ? c.games[k] : null;
  if (!db) return json({ error: 'off' }, 503);
  if (request.method === 'GET') { const g = u.searchParams.get('game'), r = own(g); if (!r) return json({ error: 'game' }, 404); await ensure(db); return json(await top(db, g, r, c.top), 200, 10); }
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  const from = request.headers.get('origin'); if (from && from !== u.origin) return json({ error: 'origin' }, 403);
  if (busy(request.headers.get('cf-connecting-ip') || '', c.perMinute)) return json({ error: 'slow' }, 429);
  const raw = await request.text(); if (raw.length > 1024) return json({ error: 'big' }, 413);
  let b; try { b = JSON.parse(raw); } catch { return json({ error: 'json' }, 400); }
  const rule = own(b?.game), now = Date.now(); if (!rule) return json({ error: 'game' }, 404);
  await ensure(db);
  if (b.do === 'run') {
    const id = crypto.randomUUID();
    const old = now - c.keepHours * 3600e3;   // only what has run out is looked at: going through everything kept made each new round dearer than the last
    await db.batch([db.prepare('DELETE FROM pm_held WHERE id IN (SELECT id FROM pm_run WHERE t0<?1)').bind(old), db.prepare('DELETE FROM pm_run WHERE t0<?1').bind(old), db.prepare('INSERT INTO pm_run(id,game,t0) VALUES(?1,?2,?3)').bind(id, b.game, now)]); return json({ run: id });
  }
  if (!/^[0-9a-f]{32}$/.test(b.player || '')) return json({ error: 'player' }, 400);
  let name = cleanName(b.name, c.nameLength); if (name && c.allowName && !c.allowName(name)) return json({ error: 'name' }, 400);
  if (b.do === 'name') {
    if (!name) return json({ error: 'name' }, 400);
    const { results } = await db.prepare('UPDATE pm_best SET name=?1 WHERE game=?2 AND player=?3 RETURNING player').bind(name, b.game, b.player).all(); return results.length ? json(await mine(db, b.game, b.player, rule, c.top)) : json({ error: 'none' }, 404);
  }
  if (b.do !== 'score') return json({ error: 'do' }, 400);
  const score = b.score, extra = JSON.stringify(b.extra ?? null); if (!Number.isFinite(score) || score < rule.range[0] || score > rule.range[1] || extra.length > 200) return json({ error: 'score' }, 400);
  // taking the round's number away and reading it are one step, so the same round cannot be sent twice at the same moment
  const id = String(b.run || ''), keep = b.keep === true && rule.again === true;
  const run = (await db.prepare(keep ? 'SELECT t0 FROM pm_run WHERE id=?1 AND game=?2' : 'DELETE FROM pm_run WHERE id=?1 AND game=?2 RETURNING t0').bind(id, b.game).all()).results[0];
  if (!run || now - run.t0 + 3000 < (rule.seconds?.(score) || 0) * 1000) return json({ error: 'run' }, 409);
  if (rule.again) {   // a round that may be sent again belongs to whoever sent it first
    await db.prepare('INSERT OR IGNORE INTO pm_held(id,player) VALUES(?1,?2)').bind(id, b.player).run();
    if ((await db.prepare('SELECT player FROM pm_held WHERE id=?1').bind(id).all()).results[0].player !== b.player) return json({ error: 'run' }, 409);
    if (!keep) await db.prepare('DELETE FROM pm_held WHERE id=?1').bind(id).run();   // its round is gone
  }
  const better = rule.best === 'low' ? 'excluded.score<pm_best.score' : 'excluded.score>pm_best.score';
  await db.prepare(`INSERT INTO pm_best(game,player,name,score,extra,at) VALUES(?1,?2,?3,?4,?5,?6) ON CONFLICT(game,player) DO UPDATE SET name=CASE WHEN excluded.name='' THEN pm_best.name ELSE excluded.name END,
    extra=CASE WHEN ${better} THEN excluded.extra ELSE pm_best.extra END,at=CASE WHEN ${better} THEN excluded.at ELSE pm_best.at END,score=CASE WHEN ${better} THEN excluded.score ELSE pm_best.score END`).bind(b.game, b.player, name, score, extra, now).run();
  return json(await mine(db, b.game, b.player, rule, c.top));
}
const line = r => ({ name: r.name, score: r.score, extra: JSON.parse(r.extra) });
async function top(db, game, rule, n) {
  const way = rule.best === 'low' ? 'ASC' : 'DESC', a = await db.prepare(`SELECT name,score,extra FROM pm_best WHERE game=?1 ORDER BY score ${way},at LIMIT ?2`).bind(game, n).all();
  return { top: a.results.map(line), total: await total(db, game) };
}
async function mine(db, game, player, rule, n) {
  const me = (await db.prepare('SELECT name,score,extra,at FROM pm_best WHERE game=?1 AND player=?2').bind(game, player).all()).results[0], than = rule.best === 'low' ? '<' : '>';
  const r = (await db.prepare(`SELECT count(*) n FROM pm_best WHERE game=?1 AND (score${than}?2 OR (score=?2 AND at<?3))`).bind(game, me.score, me.at).all()).results[0].n;
  return { rank: r + 1, me: line(me), ...await top(db, game, rule, n) };
}
