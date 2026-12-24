// Just enough of Cloudflare D1 on top of node:sqlite to run the real SQL.
import { DatabaseSync } from 'node:sqlite';
export function fakeD1() { const db = new DatabaseSync(':memory:');
  const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), run: async () => exec(sql, a), all: async () => ({ results: exec(sql, a) }), sql, a });
  // ?1 style placeholders are named parameters to node:sqlite
  const exec = (sql, a) => { const used = new Set([...sql.matchAll(/\?(\d+)/g)].map(m => m[1])); return db.prepare(sql).all(Object.fromEntries([...used].map(i => ['?' + i, a[i - 1]]))).map(r => ({ ...r })); };
  return { prepare: sql => st(sql), async batch(l) { db.exec('BEGIN'); try { l.forEach(s => exec(s.sql, s.a)); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } }, raw: sql => exec(sql, []) }; }
