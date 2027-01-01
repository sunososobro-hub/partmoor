/* partmoor 0.60.0 online | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Is the server there for us? Browser side. Everything that asks a server goes through ask(): when the server says the day is used up
 * (server/guard.js), or does not answer, nothing more is asked for a while and the game goes on alone. Without this every player who meets a
 * server in trouble keeps asking, and makes it worse. Nothing asks by itself here: no polling, no hidden retries. */

const ONLINE_DEFAULTS = {
  waitMs: [5000, 20000, 60000, 300000],   // after the first, second ... failure in a row nothing is asked for so long; the last one stays
  mostMs: 86400000,                       // no longer than this, whatever the server says
  slot: 'partmoor-online',                // where 'closed until' is kept, so that a reload does not ask again. '' = nowhere
};

/**
 * @param {object} o  ONLINE_DEFAULTS plus on(isOnline, why): called when it changes. why: 'full' the day is used up, 'slow' asked too often, 'down' no answer
 * @returns {{ask(send), isOnline, until, why}}
 *   ask(send)  send = () => fetch(...). The answer, or null: offline, play on alone. Never throws. A refusal that is about the question itself
 *              (400, 403, 404, 409 ...) is an answer
 *   isOnline   false = do not offer online play now; until = when it is worth asking again (ms)
 */
function createOnline(opts = {}) {
  const o = { ...ONLINE_DEFAULTS, ...opts }, store = () => { try { return globalThis.localStorage; } catch { return null; } };
  let until = 0, why = '', failed = 0, told = true;
  const tell = () => { const now = Date.now() >= until; if (now !== told) { told = now; o.on?.(now, now ? '' : why); } };
  function close(ms, because, keep) {
    const end = Date.now() + Math.min(o.mostMs, Math.max(1000, ms)); if (end <= until) return;   // several answers at once: the longest counts
    until = end; why = because; if (keep && o.slot) try { store()?.setItem(o.slot, String(until)); } catch { /* blocked: this page only */ } tell();
  }
  try { const kept = Number(o.slot && store()?.getItem(o.slot)); if (kept > Date.now()) close(kept - Date.now(), 'full', false); } catch { /* blocked */ }
  const down = () => close(o.waitMs[Math.min(failed++, o.waitMs.length - 1)], 'down', false);
  return {
    get isOnline() { return Date.now() >= until; }, get until() { return until; }, get why() { return Date.now() >= until ? '' : why; },
    async ask(send) {
      if (Date.now() < until) return null;
      let r; try { r = await send(); } catch { down(); return null; }
      if (r.status === 429) {
        const said = await r.clone().json().catch(() => null), full = said?.error === 'full', wait = Number(r.headers.get('retry-after')) * 1000;
        close(full && said.until > Date.now() ? said.until - Date.now() : wait > 0 ? wait : 60000, full ? 'full' : 'slow', full); return null;
      }
      if (r.status >= 500) { down(); return null; }
      failed = 0; tell(); return r;
    },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { ONLINE_DEFAULTS, createOnline });
P.parts.online = '0.60.0';
})();
