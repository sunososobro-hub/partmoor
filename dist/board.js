/* partmoor 0.34.0 board | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* High scores, browser side. Pairs with server/board.js. No account: a random number kept in this browser stands for the player.
 * Every call answers null instead of throwing when the server cannot be reached: the game goes on without a list. */

/**
 * @param {object} o  {game, url: '/api/board', timeoutMs: 8000, online}   online: what createOnline() gives (online.js), optional: nothing is asked while it is offline
 * @returns {{start(), send(score, {name, extra, keep}), rename(name), top(), round(), resume(id)}}
 *   start()  when a round begins   send()  when it ends -> {rank, me, top: [{name, score, extra}], total}, or null
 *   round()  the number of the round under way (to save with a saved game), or null; resume(id) takes it up again in a later visit
 *   keep     the round goes on after this score and will be sent again (the server must allow it: again: true)
 *   The list goes on the page as text (textContent), never as HTML: names are typed by strangers.
 */
function createBoard({ game, url = '/api/board', timeoutMs = 8000, online = null }) {
  const slot = 'partmoor-player'; let player = '', run = null;
  try { player = localStorage.getItem(slot) || ''; } catch { /* blocked */ }
  if (!/^[0-9a-f]{32}$/.test(player)) { player = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join(''); try { localStorage.setItem(slot, player); } catch { /* a new player each visit */ } }
  async function ask(body) {
    try { const go = () => fetch(body ? url : `${url}?game=${encodeURIComponent(game)}`, { ...(body ? { method: 'POST', body: JSON.stringify({ game, ...body }) } : {}), signal: AbortSignal.timeout(timeoutMs) }), r = online ? await online.ask(go) : await go(); if (!r) return null; if (!r.ok) throw new Error(`${r.status} ${await r.text()}`); return await r.json(); }
    catch (e) { console.warn('board:', e.message); return null; }
  }
  return {
    start() { run = ask({ do: 'run' }); return run.then(r => !!r); },
    async send(score, { name = '', extra = null, keep = false } = {}) { const mine = run; if (!keep) run = null; const r = await mine; return r ? ask({ do: 'score', run: r.run, player, score, name, extra, ...(keep ? { keep: true } : {}) }) : null; },   // one round, one score (keep: more to come)
    round: () => Promise.resolve(run).then(r => r?.run ?? null),
    resume(id) { run = id ? Promise.resolve({ run: String(id) }) : null; },
    rename: name => ask({ do: 'name', player, name }),
    top: () => ask(null),
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { createBoard });
P.parts.board = '0.34.0';
})();
