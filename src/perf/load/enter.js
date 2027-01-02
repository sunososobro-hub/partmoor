/* From the home page into the game: several downloads told as one number, the cover that stays up until the scene is there, and what the
 * next load of the page is to do. How all of it looks is the game's: the cover can be the screen of createLoading or any element. */

/**
 * Several things on their way, told as one number. It reaches 1 only when every one of them has.
 * @param {object} weights  {name: how much of the whole it is}, any numbers: {textures: 3, engine: 3, people: 4}
 * @returns {{report(name, share = 1), value: number, waiting: string[], listen(f): function}}
 *   report   how far one is, 0 to 1; it may go back. `waiting` are the names that are not at 1 yet
 *   listen   f(value) now and at every change; gives back what stops it
 */
export function createProgress(weights) {
  const names = Object.keys(weights), weight = n => (weights[n] > 0 && weights[n] < Infinity ? +weights[n] : 0);
  const all = names.reduce((s, n) => s + weight(n), 0), got = new Map(names.map(n => [n, 0])), heard = new Set(), odd = new Set();
  const waiting = () => names.filter(n => got.get(n) < 1);
  // a small one still missing is not rounded away
  const value = () => (waiting().length ? Math.min(.999, names.reduce((s, n) => s + weight(n) * got.get(n), 0) / all || 0) : 1);
  return {
    report(name, share = 1) {
      if (!got.has(name)) { if (!odd.has(name)) console.warn(`createProgress: nobody waits for "${name}"`); odd.add(name); return; }
      const was = value(); got.set(name, Math.min(1, Math.max(0, +share || 0)));
      const is = value(); if (is !== was) for (const f of [...heard]) f(is);
    },
    get value() { return value(); },
    get waiting() { return waiting(); },
    listen(f) { heard.add(f); f(value()); return () => { heard.delete(f); }; },
  };
}

const TYPES = ['keydown', 'keypress', 'pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'mousedown', 'mousemove', 'mouseup', 'click', 'dblclick', 'auxclick',
  'contextmenu', 'touchstart', 'touchmove', 'touchend', 'touchcancel', 'wheel'];
const TAIL = { mouse: 50, finger: 400 };   // ms: a browser sends the click this long after the release, at most

/** Nothing pressed while this is on reaches the page; what is inside `element` still gets its own. What was pressed before is let go as usual */
function holdInput(win, element) {
  const held = new Map(), inner = new WeakSet();   // held: pointerId -> what was pressed while the cover was up, until its click is over
  let on = true;
  const find = f => [...held.values()].find(f);
  const hear = e => {
    const { type } = e;
    if (type === 'pointerdown') {
      for (const [id, p] of held) if (p.up || id === e.pointerId) held.delete(id);
      if (on) held.set(e.pointerId, { target: e.target, mouse: e.pointerType === 'mouse', up: false });
    }
    const mine = type.startsWith('pointer') ? held.get(e.pointerId) : type.startsWith('touch') ? find(p => !p.mouse && p.target === e.target)
      : /^key|^wheel/.test(type) ? null : find(p => p.mouse || p.up || p.target === e.target);
    if (mine && /^pointer(up|cancel)$/.test(type)) { mine.up = true; setTimeout(() => { if (held.get(e.pointerId) === mine) held.delete(e.pointerId); tidy(); }, mine.mouse ? TAIL.mouse : TAIL.finger); }
    if (on ? !mine && /(up|end|cancel)$/.test(type) : !mine) return;
    if (on && element && e.target?.nodeType && element.contains(e.target)) { inner.add(e); return; }
    e.stopImmediatePropagation();
    if (type === 'click') e.preventDefault();   // a link behind the cover
  };
  const stop = e => { if (inner.has(e)) e.stopPropagation(); };
  for (const t of TYPES) { win.addEventListener(t, hear, { capture: true, passive: t !== 'click' }); element?.addEventListener(t, stop, { passive: true }); }
  function tidy() {
    if (on || held.size) return;
    for (const t of TYPES) { win.removeEventListener(t, hear, { capture: true }); element?.removeEventListener(t, stop); }
  }
  // a button or a line to type in behind the cover would go on taking keys
  const focus = win.document?.activeElement; if (focus && focus !== win.document.body && !element?.contains(focus)) focus.blur?.();
  return () => { on = false; tidy(); };
}

export const ENTER_COVER_DEFAULTS = {
  settleMs: 1200,     // ready without a break for this long before the cover goes: a game asks for more while it builds
  stuckMs: 30000,     // nothing more has come for this long while idle() is true: something will never come
  mostMs: 180000,     // it goes after this long whatever happens
  tickMs: 100,        // looks by itself this often, also when the game's own loop stands still; 0: only when the game calls update()
};

/**
 * Put up when a game is chosen, one for every time. Keys and fingers do not go through it. A page nobody looks at does not use up the time.
 * @param {object} opts  ENTER_COVER_DEFAULTS plus:
 *   share()     how far it is, 0 to 1: `() => progress.value`, or the game's own count of what stands around the player
 *   element     what covers the screen, so that a button on it still works
 *   idle()      false while something is still being built or fetched; then it is slow, not stuck
 *   onShare(share)   further than ever before: move the bar
 *   onLift({why, seconds, share})   take the picture away. why: 'ready', 'stuck', 'late' (mostMs) or what lift() was given
 * @returns {{update(): boolean, lift(why = 'asked'), covered: boolean, share: number, why: string|null, seconds: number}}
 */
export function createEnterCover(opts) {
  const o = { ...ENTER_COVER_DEFAULTS, ...opts }, win = o.window || globalThis, doc = win.document, now = o.now || (() => performance.now());
  const said = new Set();
  /** What goes wrong in the game must not leave the player behind the cover */
  const ask = (name, other, ...a) => { try { return o[name] ? o[name](...a) : other; } catch (e) { if (!said.has(name)) console.warn(`createEnterCover: ${name}`, e); said.add(name); return other; } };
  const began = now(); let last = began, away = 0, hidden = !!doc?.hidden, share = 0, still = 0, ready = null, why = null, took = null;
  const spent = at => at - began - away;

  function update() {
    if (why) return false;
    const at = now(), real = Math.max(0, at - last), step = Math.min(real, 250);   // one long frame is no proof that nothing comes, or that all is calm
    last = at;
    if (hidden) away += real;
    hidden = !!doc?.hidden;
    if (hidden) return true;
    const is = Math.min(1, Math.max(0, +ask('share', 0) || 0));
    ready = is < 1 ? null : ready === null ? 0 : ready + step;
    if (is > share) { share = is; still = 0; ask('onShare', null, is); } else if (is < 1 && ask('idle', true)) still += step;
    if (ready !== null && ready >= o.settleMs) lift('ready'); else if (still >= o.stuckMs) lift('stuck'); else if (spent(at) >= o.mostMs) lift('late');
    return !why;
  }
  function lift(reason = 'asked') {
    if (why) return;
    why = reason; took = spent(now()) / 1000; clearInterval(timer); doc?.removeEventListener('visibilitychange', update); release();
    ask('onLift', null, { why, seconds: took, share });
  }
  const release = holdInput(win, o.element), timer = o.tickMs > 0 ? setInterval(update, o.tickMs) : null;
  doc?.addEventListener('visibilitychange', update);
  return { update, lift, get covered() { return !why; }, get share() { return share; }, get why() { return why; }, get seconds() { return took ?? spent(now()) / 1000; } };
}

/**
 * What the next load of this page is to do, such as going straight into a new game after location.reload(). Heard once, in this tab only.
 * @param {string} key     a name of the game's own
 * @param {object} opts    storage: something like sessionStorage
 * @returns {{set(what): boolean, take()}}
 *   set    anything JSON can hold; false when the browser keeps nothing: the next load shows the home page then
 *   take   what was set, and it is forgotten; null for the home page as usual
 */
export function createNextStart(key, { storage } = {}) {
  if (!key) throw new Error('createNextStart needs a name');
  const box = () => (storage !== undefined ? storage : globalThis.sessionStorage);   // only looking at it can throw
  const forget = () => { try { box().removeItem(key); } catch { /* blocked */ } };
  return {
    set(what) {
      forget();   // what was asked for before must not come instead
      try { const text = JSON.stringify(what); if (text === undefined || text === 'null') return false; box().setItem(key, text); return box().getItem(key) === text; } catch { return false; }
    },
    take() {
      // one that cannot be forgotten would come back at every load
      try { const text = box().getItem(key); box().removeItem(key); return text === null || box().getItem(key) !== null ? null : JSON.parse(text); } catch { return null; }
    },
  };
}
