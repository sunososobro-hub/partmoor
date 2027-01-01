/* partmoor 0.60.0 caption | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Words over the picture: what somebody says, a hint, a warning. One line of code to show, stays long enough to read, does not run out while
 * the game is paused, and never takes a finger away from the game. Text is always plain text, so a player's own name is safe in it. */

const CAPTION_DEFAULTS = {
  bottom: 22,        // pixels above the safe edge of the screen
  width: 560,        // pixels at most; narrower on an upright phone
  perSecond: 7,      // letters read per second; other scripts than Chinese and Japanese count as a third of a letter
  shortest: 1.8, longest: 9,   // seconds
  waiting: 4,        // at most this many wait in line; the oldest of them is dropped
};

/** Seconds a text should stay. */
function readingTime(text, o = CAPTION_DEFAULTS) {
  let n = 0; for (const c of String(text)) n += /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af]/.test(c) ? 1 : 1 / 3;
  return Math.min(o.longest, Math.max(o.shortest, 1 + n / o.perSecond));
}

const CSS = `.pm-cap{position:fixed;left:50%;transform:translateX(-50%);z-index:30;box-sizing:border-box;width:max-content;pointer-events:none;user-select:none;-webkit-user-select:none;
padding:8px 14px;border-radius:6px;background:#000a;color:#fff;font:16px/1.45 system-ui,sans-serif;text-align:center;overflow-wrap:anywhere;opacity:0;transition:opacity .18s}
.pm-cap.on{opacity:1}.pm-cap b{color:#ffd76a;margin-right:.6em}.pm-cap b:empty{display:none}.pm-cap.warn{background:#8c1c13e6}.pm-cap.warn b{color:#fff}
@media (max-height:480px){.pm-cap{font-size:15px;padding:5px 12px}}@media (prefers-reduced-motion:reduce){.pm-cap{transition:none}}`;

/**
 * @param {object} opts  CAPTION_DEFAULTS, plus
 *   paused()   true: the time does not run
 *   parent     where to put it (default: the page)
 *   className  extra class for the game's own look; the styles above are plain .pm-cap rules
 * @returns caption
 *   say(text, {who, seconds, warn, wait, key})   shows it now. wait: true = after what is on the screen. key = only the first time this key is used
 *                                                -> true when it is shown or in line
 *   forget(key)    lets a key be used again; without a key, all of them (a new round)
 *   clear()        takes away what is shown and what waits
 *   element        for placeAction's `avoid`, so the action button moves out of the way
 *   text           what is on the screen now, '' for nothing
 */
function createCaption(opts = {}) {
  const o = { ...CAPTION_DEFAULTS, ...opts }, doc = o.document || document, used = new Set(), line = [];
  if (!doc.getElementById('pm-cap-css')) { const s = doc.createElement('style'); s.id = 'pm-cap-css'; s.textContent = CSS; doc.head.append(s); }
  const el = doc.createElement('div'), who = doc.createElement('b'), words = doc.createElement('span'); el.className = 'pm-cap'; el.append(who, words);
  if (o.className) el.classList.add(...o.className.split(/\s+/).filter(Boolean));
  el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
  el.style.bottom = `calc(${o.bottom}px + var(--pm-safe-bottom, env(safe-area-inset-bottom, 0px)))`; el.style.maxWidth = `min(${o.width}px, calc(100% - 32px - var(--pm-safe-left, env(safe-area-inset-left, 0px)) - var(--pm-safe-right, env(safe-area-inset-right, 0px))))`;
  (o.parent || doc.body).append(el);
  let now = null, left = 0, timer = 0, before = 0;
  function show(c) {
    now = c; left = c.seconds ?? readingTime((c.who || '') + c.text, o); who.textContent = c.who || ''; words.textContent = c.text;
    el.classList.toggle('warn', !!c.warn); el.classList.add('on'); before = performance.now(); if (!timer) timer = setInterval(tick, 100);
  }
  function next() { if (line.length) show(line.shift()); else { now = null; el.classList.remove('on'); clearInterval(timer); timer = 0; } }   // the words stay while it fades
  function tick() {
    const t = performance.now(), dt = Math.min(.5, (t - before) / 1000); before = t;     // a sleeping tab wakes up with a huge gap
    if (o.paused?.() || doc.hidden) return;
    if ((left -= dt) <= 0) next();
  }
  return {
    element: el,
    get text() { return now ? now.text : ''; },
    say(text, { who, seconds, warn = false, wait = false, key } = {}) {
      if (!text || key !== undefined && used.has(key)) return false;
      if (key !== undefined) used.add(key);
      const c = { text: String(text), who, seconds, warn };
      if (wait && now) { line.push(c); if (line.length > o.waiting) line.shift(); } else show(c);
      return true;
    },
    forget(key) { if (key === undefined) used.clear(); else used.delete(key); },
    clear() { line.length = 0; if (now) next(); },
    destroy() { clearInterval(timer); el.remove(); },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { CAPTION_DEFAULTS, readingTime, createCaption });
P.parts.caption = '0.60.0';
})();
