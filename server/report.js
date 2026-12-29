/* Problem reports, server side (Cloudflare Pages Functions or a Worker, with a D1 database). The table pm_report is created
 * on the first request. Nothing here reads it back to anybody: look at it with the database's own tools.
 * The IP is only counted in memory to slow a flood down and is never stored; no name or number of the player is stored.
 * What goes in is only what the game's clean() lets through. Lines older than keepDays are removed when the next report comes in
 * (there is no clock of its own: whoever reads the table should remove old lines too). */

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS pm_report(code TEXT PRIMARY KEY,game TEXT NOT NULL,at INTEGER NOT NULL,kind TEXT NOT NULL,data TEXT NOT NULL,note TEXT NOT NULL,shot TEXT NOT NULL DEFAULT \'\') WITHOUT ROWID',
  'CREATE INDEX IF NOT EXISTS pm_report_at ON pm_report(at)',
];
const ready = new WeakSet(), hits = new Map(); let span = 0;
async function ensure(db) {
  if (ready.has(db)) return;
  await db.batch(SCHEMA.map(s => db.prepare(s)));
  // a table made before pictures could be sent
  try { await db.prepare("ALTER TABLE pm_report ADD COLUMN shot TEXT NOT NULL DEFAULT ''").all(); } catch { /* it has the column */ }
  ready.add(db);
}
const JPEG = /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
// kept in memory for ten minutes and never stored
const busy = (ip, max) => { const s = Math.floor(Date.now() / 600000); if (s !== span) { span = s; hits.clear(); } const n = (hits.get(ip) || 0) + 1; hits.set(ip, n); return n > max; };
// without the letters and numbers that are read wrong on a phone
const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => LETTERS[b % LETTERS.length]).join('');

/**
 * POST {data, note, shot?} from src/report.js -> {code}. Anything else is refused: there is no way to read.
 * @param {object} cfg  {game, clean(data, note) => {data, note, kind} | null (required: the list of what may be stored),
 *   keepDays: 60, perTenMinutes: 5 (one address), perDay: 200 (all players), most: 2000 (lines kept), bytes: 8192,
 *   shotBytes: 0 (longest picture, as text; 0 = no pictures), mostShots: 500 (pictures kept)}
 */
export async function report(request, db, cfg) {
  const c = { keepDays: 60, perTenMinutes: 5, perDay: 200, most: 2000, bytes: 8192, shotBytes: 0, mostShots: 500, ...cfg };
  if (!db) return json({ error: 'off' }, 503);
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  const from = request.headers.get('origin'); if (from && from !== new URL(request.url).origin) return json({ error: 'origin' }, 403);
  if (busy(request.headers.get('cf-connecting-ip') || '', c.perTenMinutes)) return json({ error: 'slow' }, 429);
  if (Number(request.headers.get('content-length')) > c.bytes + c.shotBytes) return json({ error: 'big' }, 413);
  const raw = await request.text(); const size = new TextEncoder().encode(raw).length; if (size > c.bytes + c.shotBytes) return json({ error: 'big' }, 413);
  let b; try { b = JSON.parse(raw); } catch { return json({ error: 'json' }, 400); }
  const shot = b?.shot ?? '';
  if (typeof shot !== 'string' || size - shot.length > c.bytes || shot.length > c.shotBytes) return json({ error: 'big' }, 413);
  if (shot && !JPEG.test(shot)) return json({ error: 'shot' }, 400);
  const kept = c.clean(b?.data, b?.note); if (!kept) return json({ error: 'data' }, 400);
  await ensure(db);
  const now = Date.now();
  await db.prepare('DELETE FROM pm_report WHERE at<?1').bind(now - c.keepDays * 86400e3).all();
  const code = newCode();
  // counting and adding are one step, so two at the same moment cannot both take the last place
  const { results } = await db.prepare('INSERT INTO pm_report(code,game,at,kind,data,note,shot) SELECT ?1,?2,?3,?4,?5,?6,?10 WHERE (SELECT count(*) FROM pm_report WHERE game=?2 AND at>?7)<?8 AND (SELECT count(*) FROM pm_report WHERE game=?2)<?9 AND (?10=\'\' OR (SELECT count(*) FROM pm_report WHERE shot<>\'\')<?11) RETURNING code')
    .bind(code, c.game, now, String(kept.kind ?? '').slice(0, 300), JSON.stringify(kept.data), String(kept.note ?? ''), now - 86400e3, c.perDay, c.most, shot, c.mostShots).all();
  return results.length ? json({ code }) : json({ error: 'full' }, 429);
}
