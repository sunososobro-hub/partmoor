/* partmoor 0.50.0 stats | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Anonymous play counts, browser side. Pairs with server/stats.js. Sends no name, no IP, no browser fingerprint, no cookie;
 * the id lives for one page load. Two browser notes are kept, both per game: the day of the last visit, to tell new players from
 * returning ones, and a random device code, to tell how many devices the visits come from. No storage, no code.
 * Nothing waits for it, and any failure is swallowed: the game never depends on it. */

const STATS_DEFAULTS = {
  url: '/api/ev',
  flushMs: 30000,      // events and play time go out in one request this often (saves the free daily write quota)
  maxQueue: 40,        // events waiting to go out
  maxStepMs: 5000,     // longest single step counted as play time
  auto: false,         // true: the game says nothing and play time is the time somebody touches it; see below
  idleMs: 30000,       // auto: nobody touched anything for this long = not playing
  startMs: 10000,      // auto: this much play time counts as a round, unless the game sends its own 'start'
  steps: null,         // names of the places a visit goes through, the same list the server gets: step() takes no other
  stay: null,          // { from, to }: two step names; a page left after `from` without `to` says how long it was up (event 'stay')
  hosts: null,         // the addresses players come to; with it, and no dev of its own, everything else is test traffic (isTestTraffic)
};
const DAY = 864e5, OPT_OUT = 'nostats';

/** 0 first visit, 1 same day again, 2 next day, 3 within a week, 4 later. Days are the player's own calendar days. */
function returnBucket(lastDay, today) {
  if (!Number.isInteger(lastDay)) return 0;
  const d = today - lastDay;
  return d <= 0 ? 1 : d === 1 ? 2 : d < 7 ? 3 : 4;
}
/** How long, in ranges: the server keeps one sum for a name, and an average would hide who left at once */
function stayRange(ms) {
  return ms < 3000 ? '0-3s' : ms < 10000 ? '3-10s' : ms < 30000 ? '10-30s' : ms < 60000 ? '30-60s' : ms < 180000 ? '1-3m' : '3m+';
}
/** Not a player: any address but `hosts` (exact names, so previews and local builds), a driven or headless browser, or ?debug.
 *  `place` = { hostname, search, driven } stands in for the page's own */
function isTestTraffic(hosts, place = {}) {
  const driven = place.driven ?? (navigator.webdriver || /HeadlessChrome/.test(navigator.userAgent));
  return !hosts.includes(place.hostname ?? location.hostname) || !!driven || new URLSearchParams(place.search ?? location.search).has('debug');
}
const localDay = () => { const d = new Date(); return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / DAY); };

/**
 * @param {object} opts  STATS_DEFAULTS plus game (required, a-z 0-9 -), dev: true to keep test traffic apart
 * @returns {{event(name, label?, value?), step(name), watch(isOn?), playing(on), flush(), id}}
 *   With `auto` this is all a game needs: visits, play time, rounds and script errors (event 'error') are counted without any call. A game can
 *   still send its own 'start' and 'end', and its own playing(), which then replaces the guess.
 *   step(name) is told once a page however often it is called, sent at once with the ms since the page opened; true the first time.
 *   watch(isOn) counts play time only while somebody touched something in the last idleMs and isOn() says the game is on
 *   event('start') when a round begins and event('end', 'win') when it ends fill the played / finished columns of the report
 */
function createStats(opts) {
  const o = { ...STATS_DEFAULTS, ...opts }, none = { id: null, event() {}, step: () => false, watch() {}, playing() {}, flush() {}, destroy() {} };
  if (!/^[a-z0-9-]{1,32}$/.test(o.game || '')) throw new Error('createStats: game must be a-z 0-9 - (up to 32)');
  if (typeof document === 'undefined' || !/^https?:$/.test(location.protocol)) return none;
  const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* blocked */ } };
  const q = new URLSearchParams(location.search);
  if (q.get(OPT_OUT) === '1') set(OPT_OUT, '1');
  if (q.get(OPT_OUT) === '0') set(OPT_OUT, '0');
  if (get(OPT_OUT) === '1') return none;

  const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');
  const dev = o.dev ?? (o.hosts ? isTestTraffic(o.hosts) : /^(localhost|127\.|\[::1\]|.*\.local$)/.test(location.hostname));
  const today = localDay(), key = `stats-${o.game}-day`, prev = get(key), ret = returnBucket(prev === null ? null : Number(prev), today);
  set(key, String(today));
  // read back: a browser that will not keep it sends none, rather than a new "person" every time
  const HEX16 = /^[0-9a-f]{16}$/, hex = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');
  const deviceKey = `stats-${o.game}-device`;
  if (!HEX16.test(get(deviceKey) || '')) set(deviceKey, hex());
  const kept = get(deviceKey), device = HEX16.test(kept || '') ? kept : null;
  let ref = '';
  try { const h = new URL(document.referrer).hostname; if (h !== location.hostname) ref = h; } catch { /* typed in or hidden */ }

  let queue = [], active = 0, playing = false, last = 0, opened = false, guess = !!o.auto, touched = -Infinity, sum = 0, started = false, errors = 0, judge = null, fromAt = null, stayTold = false;
  const reached = new Set();
  const count = () => {
    const t = performance.now(); if (guess) playing = t - touched < o.idleMs;
    if (judge) try { playing = t - touched < o.idleMs && !!judge(); } catch { playing = false; }
    if (playing && !document.hidden) { const step = Math.min(o.maxStepMs, t - last); active += step; sum += step; } last = t;
    if (o.auto && !started && sum >= o.startMs) { started = true; queue.push(['start', 'auto', null]); }
  };
  function flush() {
    count();
    const secs = Math.floor(active / 1000);
    if (opened && !queue.length && !secs) return;
    active -= secs * 1000;
    const body = { v: 1, game: o.game, id, dev: dev ? 1 : 0, act: secs, ev: queue };
    if (device) body.u = device;
    if (!opened) body.open = { mob: matchMedia('(pointer:coarse)').matches ? 1 : 0, ref, utm: (q.get('utm_source') || '').slice(0, 60), lang: (navigator.language || '').slice(0, 12), ret };
    opened = true; queue = [];
    try {
      const s = JSON.stringify(body);
      // text/plain: a beacon with a JSON type needs a permission round trip and is dropped by some browsers
      if (!navigator.sendBeacon?.(o.url, new Blob([s], { type: 'text/plain' }))) fetch(o.url, { method: 'POST', body: s, keepalive: true, mode: 'no-cors' }).catch(() => {});
    } catch { /* never the game's problem */ }
  }
  const beat = setInterval(count, 1000), send = setInterval(flush, o.flushMs);
  const add = (name, label, value) => {
    if (!/^[a-z0-9_]{1,24}$/.test(name)) return;
    if (name === 'start') started = true;
    if (queue.length >= o.maxQueue) flush();
    queue.push([name, String(label).slice(0, 60), Number.isFinite(value) ? value : null]);
  };
  // the page is put away or closed
  const leave = () => {
    if (o.stay && !stayTold && fromAt !== null && !reached.has(o.stay.to)) {
      stayTold = true; const ms = Math.round(performance.now() - fromAt); add('stay', stayRange(ms), ms);
    }
    flush();
  };
  const hide = () => { if (document.hidden) leave(); else last = performance.now(); };
  document.addEventListener('visibilitychange', hide); addEventListener('pagehide', leave);
  const HANDS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchmove'], hand = () => { touched = performance.now(); }, quiet = { capture: true, passive: true };
  const broke = e => { const m = e.message || e.reason?.message; if (m && m !== 'Script error.' && errors++ < 3) queue.push(['error', String(m).slice(0, 60), null]); };
  if (o.auto) { for (const h of HANDS) addEventListener(h, hand, quiet); addEventListener('error', broke); addEventListener('unhandledrejection', broke); }
  flush();
  return {
    id,
    event(name, label = '', value = null) { add(name, label, value); },
    step(name) {
      if (reached.has(name) || (o.steps && !o.steps.includes(name))) return false;
      reached.add(name);
      if (name === o.stay?.from) fromAt = performance.now();
      add('step', name, Math.round(performance.now())); flush();   // at once: a phone may close the page without a word
      return true;
    },
    watch(isOn = () => true) {
      count(); guess = false; judge = isOn;
      for (const h of HANDS) addEventListener(h, hand, quiet);
    },
    /** true while a round is running, false in menus and pauses. Only this time counts as play time. */
    playing(on) { count(); guess = false; judge = null; playing = !!on; },
    flush,
    destroy() { flush(); clearInterval(beat); clearInterval(send); document.removeEventListener('visibilitychange', hide); removeEventListener('pagehide', leave); for (const h of HANDS) removeEventListener(h, hand, quiet); removeEventListener('error', broke); removeEventListener('unhandledrejection', broke); },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { STATS_DEFAULTS, returnBucket, stayRange, isTestTraffic, createStats });
P.parts.stats = '0.50.0';
})();
