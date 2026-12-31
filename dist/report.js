/* partmoor 0.36.0 report | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* "Something went wrong" button, browser side. Pairs with server/report.js. Nothing is sent by itself: the game calls send()
 * when the player presses its button. No name, no number that stands for the player: only what the game hands over.
 * send() never throws; the game keeps its own way out (copy the record) for when it answers with an error. */

/**
 * @param {object} o  {url: '/api/report', timeoutMs: 8000, perDay: 5, slot: 'partmoor-report'}
 *   perDay  most reports one browser sends in 24 hours (only the times are kept, in this browser)
 *   send(data, note, shot): shot is an optional data:image/jpeg;base64 picture of the game (the server must allow it: shotBytes)
 * @returns {{send(data, note, shot): Promise<{code: string} | {error: 'slow'|'full'|'big'|'off'}>}}
 *   code is the short number to show the player. slow = this browser or address sent too many, full = the server takes no more today,
 *   off = it cannot be reached or there is no database
 */
function createReport({ url = '/api/report', timeoutMs = 8000, perDay = 5, slot = 'partmoor-report' } = {}) {
  let sent = [];
  const recent = () => {
    try { const kept = JSON.parse(localStorage.getItem(slot)); if (Array.isArray(kept)) sent = kept; } catch { /* blocked: this visit only */ }
    return sent = sent.filter(at => Date.now() - at < 86400e3);
  };
  return {
    async send(data, note = '', shot = '') {
      if (recent().length >= perDay) return { error: 'slow' };
      try {
        const r = await fetch(url, { method: 'POST', body: JSON.stringify({ data, note, ...(shot ? { shot } : {}) }), credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(timeoutMs) });
        const answer = await r.json().catch(() => null);
        if (r.ok && typeof answer?.code === 'string') {
          sent = [...recent(), Date.now()];
          try { localStorage.setItem(slot, JSON.stringify(sent)); } catch { /* blocked */ }
          return { code: answer.code };
        }
        return { error: ['slow', 'full', 'big'].includes(answer?.error) ? answer.error : 'off' };
      } catch { return { error: 'off' }; }
    },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { createReport });
P.parts.report = '0.36.0';
})();
