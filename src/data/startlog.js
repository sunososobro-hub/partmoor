/* How far the last start got. A phone closes a page that uses too much memory without a word and loads it again: no error, no event.
 * The only trace is what was written down before. So this writes down every step, and the next start can tell "closed by the player" from
 * "cut off", count the bad starts in a row, and begin with a lighter picture. Stays on this device; nothing is sent.
 * Never throws: where the browser blocks storage, `last` is null and every start is like the first. */

export const STARTLOG_DEFAULTS = {
  lastingSeconds: 120,        // whoever has played this long got in: the count starts again
  safeAfter: 2,               // bad starts in a row before `safe`
  forgetMs: 24 * 3600e3,      // bad starts of long ago say nothing about today
  writeMs: 5000,              // of play, between two notes
  noteLength: 160,            // of an error
};

const isStart = v => !!v && typeof v === 'object' && typeof v.step === 'string' && Number.isFinite(v.seconds) && Number.isFinite(v.fails) && Number.isFinite(v.at);

/** Bad starts in a row up to and with this one. */
export function countFails(last, now, forgetMs = STARTLOG_DEFAULTS.forgetMs) {
  const age = last ? now - last.at : Infinity;
  return age >= 0 && age < forgetMs ? last.fails + (last.open ? 1 : 0) : 0;
}

/**
 * Make it first thing, before anything big is loaded.
 * @param {string} game  the record is kept as "game-start"
 * @param {object} opts  STARTLOG_DEFAULTS, plus
 *   safe      true or false: the player or the address has decided; leave it out to let the count decide
 *   mayBeSafe false on devices that never need it (a computer, say)
 *   storage   something like localStorage, or null
 * @returns log
 *   last             what the start before left: {step, seconds, open, fails, safe, about, note, at}, or null. open: it was cut off
 *   fails            bad starts in a row before this one
 *   safe             begin with the light picture. It stays so, start after start, until forget() or a day without playing
 *   seconds, note    of this start
 *   reach(step, about)  this far now; about = a few words the game wants to find again, such as the way it draws
 *   play(seconds)    once per frame of the game
 *   fail(error, how) this start went wrong and the page knows it (the graphics card was taken away). Then reload or ask the player.
 *                    how {safe: true}: before lastingSeconds, have the next start be `safe` at once, without waiting for safeAfter
 *   noteError(error) uncaught errors are noted by themselves
 *   forget()         back to the usual picture; then reload
 */
export function createStartLog(game, opts = {}) {
  if (!game) throw new Error('createStartLog needs the name of the game');
  const o = { ...STARTLOG_DEFAULTS, ...opts }, key = `${game}-start`, page = typeof document !== 'undefined', off = [];
  const box = o.storage !== undefined ? o.storage : (() => { try { return globalThis.localStorage || null; } catch { return null; } })();
  const last = (() => { try { const v = JSON.parse(box.getItem(key)); return isStart(v) ? v : null; } catch { return null; } })();
  const fails = countFails(last, Date.now(), o.forgetMs), fresh = !!last && Date.now() - last.at < o.forgetMs;
  const safe = o.safe ?? (o.mayBeSafe !== false && (fails >= o.safeAfter || (fresh && !!last.safe)));
  const now = { step: 'load', seconds: 0, open: false, fails, safe, about: '', note: '', at: 0 };
  let lasted = false, gone = false, failed = false, written = 0;

  function write() {
    now.open = !lasted && !gone && !failed && (!page || document.visibilityState === 'visible'); now.at = Date.now();
    try { box?.setItem(key, JSON.stringify(now)); } catch { /* full or blocked: the next start knows nothing */ }
  }
  function noteError(error) { const text = String(error?.message ?? error).slice(0, o.noteLength); if (text !== now.note) { now.note = text; write(); } }
  if (page) {
    const on = (t, k, f) => { t.addEventListener(k, f); off.push(() => t.removeEventListener(k, f)); };
    on(document, 'visibilitychange', write);          // closed while nobody looks is nothing special
    on(window, 'pagehide', () => { gone = true; write(); });
    on(window, 'pageshow', () => { gone = false; write(); });
    on(window, 'error', e => noteError(e.message)); on(window, 'unhandledrejection', e => noteError(e.reason));
  }
  write();
  return {
    last, fails, safe,
    get seconds() { return now.seconds; }, get note() { return now.note; },
    reach(step, about = now.about) { if (step !== now.step || about !== now.about) { now.step = String(step); now.about = String(about); write(); } },
    play(seconds) {
      now.seconds += Math.min(1, Math.max(0, seconds || 0));   // a page that comes back from behind has one very long frame
      if (!lasted && now.seconds >= o.lastingSeconds) { lasted = true; if (!failed) now.fails = 0; write(); }
      else if ((now.seconds - written) * 1000 >= o.writeMs) { written = now.seconds; write(); }
    },
    noteError,
    fail(error, how) {
      if (!failed) { failed = true; now.fails++; }                       // counted here, not again by the next start
      if (how?.safe && !lasted && o.safe === undefined && o.mayBeSafe !== false) now.safe = true;
      if (error !== undefined) noteError(error); write();
    },
    forget() { failed = true; now.fails = 0; now.safe = false; write(); },
    destroy() { off.forEach(f => f()); },
  };
}
