// Did this change add something that burns the free quotas (docs/quota.md)? Run inside a game's git checkout, like reuse-check.mjs.
//   node quota-check.mjs --base origin/main [--body "text of the pull request"]
// Only what is new counts. The way out is one line with a reason, in the pull request or a commit message:   額度 poll：<why it is needed and what it costs>
import { pathToFileURL } from 'node:url'; import { isGame, readChange } from './reuse-check.mjs';

/** name -> [what it looks like, what to say] */
export const SIGNS = {
  poll: [/\bsetInterval\s*\([^;]{0,200}?\b(?:fetch|sendBeacon)\s*\(/g, '定時連線：改成有事才問，或拉長並在切到背景時停'],
  forever: [/(?:\bwhile\s*\(\s*(?:true|1)\s*\)|\bfor\s*\(\s*;\s*;\s*\))[^]{0,300}?\bfetch\s*\(/g, '沒有次數上限的重試：用 online，越等越久'],
  nocache: [/\bcache\s*:\s*['"](?:no-store|reload)['"]/g, '關掉快取：檔名帶版本就能一直快取'],
  put: [/\benv\s*\.\s*\w+\s*\.\s*put\s*\(/g, '寫 KV 或 R2：KV 一天只有 1,000 次，計數用 D1 並合併著寫'],
};
const CODE = /\.(m?js|ts|tsx|jsx|html)$/i, CRONS = /(^|\/)wrangler\.(toml|jsonc?)$/i, CRON = /["']\*(?:\/[1-9])?(?: \*){4}["']/g;
/** A door strangers can call that touches the database, a store or a room, with nothing that counts how often. partmoor's own servers count */
const DOOR = /\bexport\s+(?:async\s+)?(?:function|const)\s+onRequest\w*|\basync\s+fetch\s*\(\s*\w+\s*,\s*\w+/, TOUCHES = /\benv\s*\.\s*[A-Z]\w*/, COUNTS = /\bguard\s*\(|\bgate\s*:|\bbusy\s*\(|rate_?limit|partmoor[^'"\n]*(?:stats|board|report|guard)/i;
const isOpen = t => !!t && DOOR.test(t) && TOUCHES.test(t) && !COUNTS.test(t);
export const isRead = f => CRONS.test(f) || CODE.test(f) && isGame(f);
/** Names that were given a reason, at least four characters of it */
export function reasons(text) { const out = new Set(); for (const m of String(text || '').matchAll(/額度\s+([a-z]+)\s*[:：]\s*([^\s<].{3,})/gi)) out.add(m[1].toLowerCase()); return out; }

/** @param files [{path, before, after}] with the whole text, or null where the file did not exist  @returns [{name, what, where}] */
export function findNew(files) {
  const found = [], count = (t, sign) => (t?.match(sign) || []).length;
  const more = (name, sign, what, some) => { let sum = 0; const where = []; for (const f of some) { const d = count(f.after, sign) - count(f.before, sign); sum += d; if (d > 0) where.push(f.path); } if (sum > 0) found.push({ name, what, where }); };
  const code = files.filter(f => CODE.test(f.path) && isGame(f.path));
  for (const [name, [sign, what]] of Object.entries(SIGNS)) more(name, sign, what, code);
  more('cron', CRON, '排程密到十分鐘以內：一天上百次，拉長', files.filter(f => CRONS.test(f.path)));
  const doors = code.filter(f => isOpen(f.after) && !isOpen(f.before)).map(f => f.path); if (doors.length) found.push({ name: 'open', what: '公開接口沒有上限：前面加 server/guard.js', where: doors });
  return found;
}

function main() {
  const { files, said: words } = readChange(isRead), said = reasons(words), found = findNew(files), bad = found.filter(f => !said.has(f.name));
  for (const f of found) console.log(`${said.has(f.name) ? '有寫理由' : '✗ 沒寫理由'}  ${f.name}（${f.what}）：${f.where.slice(0, 5).join('、')}${f.where.length > 5 ? ` 等 ${f.where.length} 個` : ''}`);
  if (!bad.length) return console.log(found.length ? 'quota: ok' : 'quota: ok，沒有新的燒額度寫法');
  console.log(`\n檢查清單：https://github.com/sunososobro-hub/partmoor/blob/main/docs/quota.md\n真的需要，在 PR 內文加一行，寫為什麼、每位玩家大約花多少（改完內文會自動重跑）：\n${bad.map(f => `額度 ${f.name}：<為什麼需要、花多少>`).join('\n')}`); process.exit(1);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
