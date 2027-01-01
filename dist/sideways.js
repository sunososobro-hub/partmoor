/* partmoor 0.55.0 sideways | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* A phone shows the game sideways even where the page stays upright (portrait lock, a browser inside another app): the
 * element that holds the game (<body>) is laid on its side, and the size of the window, where a finger is, element boxes
 * and the conditions of styles are given out as the turned picture has them, to everybody who asks. The contract the
 * parts read (<html data-pm-turned>, --pm- variables) is in docs/control.md. Importing does nothing: createSideways()
 * puts it in, once for the whole page, and only on a phone. Call it before anything else reads the size of the window.
 *
 * Ported from 屍戰鬼島 (https://github.com/sunososobro-hub/tin-apocalypse: src/app/sideways/, src/lib/game/turn.ts and
 * sideways.ts). MIT License
 * Copyright (c) 2020-2023 StrandedKitty
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 * documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
 * rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
 * persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and
 * this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS
 * PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
 * MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
 * HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
 * ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE. */

const SIDEWAYS_DEFAULTS = {
  hold: 'landscape',     // how the page that is up wants to be seen: 'landscape' turns an upright phone's page, 'portrait' leaves it
  target: null,          // the element that is laid on its side, everything of the game inside it. null: document.body
  sideKey: 'pm-side',    // localStorage name for the side the player chose with turnRound(); null: not kept
  followHand: true,      // which way the phone lies picks the side (only where the browser tells without asking)
  hint: '把手機打橫',     // said once when the picture is turned; false: nothing
  hintMs: 1900,
  hintClass: '',         // a class of the game's own on the hint; its rules win over the built-in look
  tapToEnter: false,     // true: any tap that is not on a link goes full screen and locks sideways, until leave()
  phoneSide: 600,        // a finger device whose screen's short side is under this is a phone, CSS px
  keyboardGap: 12,       // left free between the keyboard and what is typed into, px
  sliderThumb: 16,       // how wide the knob of a range input is: its middle never reaches the ends
};

// ---- the sums, no page needed. A Turn is the upright page in CSS px, which side, and how far the picture is pushed up it:
// {width, height, side: 'left' | 'right', shift}. 'left': the left edge of the picture is at the top of the page.

/** A point of the page -> the same point of the picture. */
function toPicture({ width, height, side, shift = 0 }, x, y) {
  return side === 'left' ? [y + shift, width - x] : [height - shift - y, x];
}

/** A point of the picture -> where it lies on the page. */
function toPage({ width, height, side, shift = 0 }, x, y) {
  return side === 'left' ? [width - y, x - shift] : [y, height - shift - x];
}

/** A way moved instead of a point. */
function toPictureMove({ side }, dx, dy) {
  return side === 'left' ? [dy, -dx] : [-dy, dx];
}

/** The CSS transform that puts the picture on the page, with its origin at the upper left corner. */
function turnMatrix({ width, height, side, shift = 0 }) {
  return side === 'left' ? `matrix(0,1,-1,0,${width},${-shift})` : `matrix(0,-1,1,0,0,${height - shift})`;
}

/** Only a page higher than wide is turned. The keyboard takes height and never width: while somebody types and the width
 *  stays, everything stays as it is. before: {width, isTurned} or null. */
function isTurnNeeded(now, before, isTyping) {
  return isTyping && before && before.width === now.width ? before.isTurned : now.height > now.width;
}

/** Width and height, portrait and landscape change places in the condition of a style. */
function swapMedia(condition) {
  const other = { width: 'height', height: 'width', portrait: 'landscape', landscape: 'portrait' };
  return condition.replace(/\b(width|height|portrait|landscape)\b/g, word => other[word]);
}

/** Whether a condition asks for the shape of the page at all. */
function isAboutShape(condition) {
  return /\b(width|height|orientation)\b/.test(condition);
}

/** Which way round a phone is held, from what pulls it down (m/s²: x to its right, y to its top). Null until it is sure:
 *  more than `lying` across it, `readings` times in a row. */
function createSideFinder({ lying = 6, readings = 12 } = {}) {
  let side = null, count = 0;
  return (x, y) => {
    const now = Math.abs(x) > lying && Math.abs(x) > Math.abs(y) * 1.5 ? (x > 0 ? 'left' : 'right') : null;
    count = now === side ? count + 1 : 1;
    side = now;
    return count >= readings ? side : null;
  };
}

// ---- the page

// one page, one of these: two copies of partmoor must not both put their own sizes over the browser's
const ONCE = Symbol.for('partmoor.sideways');
const SETTLE = [120, 400, 1000];   // some phones tell the old size right after a turn: looked at again after these, ms
const SLOP = 6, GLIDE = 0.95;      // the finger's way before it scrolls; what is left of a flick after a sixtieth of a second

// no pointer events, no look: `:where` weighs nothing, so any rule of the game wins
const CSS = `:where(.pm-turn-hint){position:fixed;left:50%;top:50%;z-index:1100;display:flex;flex-direction:column;align-items:center;gap:16px;
padding:22px 26px;border-radius:12px;background:rgba(20,22,26,.88);color:#e6ded0;font:18px/1.4 system-ui,sans-serif;letter-spacing:2px;white-space:nowrap;
transform:translate(-50%,-50%) rotate(-90deg);animation:pm-turn-leave .3s 1.6s both}
.pm-turn-hint{pointer-events:none}
:where(html[data-pm-turned=right] .pm-turn-hint){transform:translate(-50%,-50%) rotate(90deg)}
:where(.pm-turn-hint)>i{width:48px;height:86px;box-sizing:border-box;border:4px solid currentColor;border-radius:10px;animation:pm-turn-phone 1s .3s ease-in-out both}
:where(html[data-pm-turned=right] .pm-turn-hint)>i{animation-name:pm-turn-phone-right}
@keyframes pm-turn-phone{to{transform:rotate(-90deg)}}@keyframes pm-turn-phone-right{to{transform:rotate(90deg)}}@keyframes pm-turn-leave{to{opacity:0}}
@media (prefers-reduced-motion:reduce){:where(.pm-turn-hint)>i{animation:none;transform:rotate(-90deg)}}
html[data-pm-turned] input[type=range]{touch-action:pan-x pan-y}`;

const VIEW_UNITS = ['', 'd', 's', 'l'];
const SAFE = { left: { left: 'top', right: 'bottom', top: 'right', bottom: 'left' }, right: { left: 'bottom', right: 'top', top: 'left', bottom: 'right' } };

// Put together here and not written out whole: a game that swaps the notch for its own variables as it packs its code
// (a turn-loader) must leave these alone, or a variable would end up naming itself
const inset = edge => `${'env'}(safe-area-inset-${edge}, 0px)`;

/** A computer or a tablet: the same shape, and nothing happens. */
function still() {
  const nothing = () => {};
  return {
    phone: false, turned: null, side: 'left', held: 'landscape', installed: false, fullscreenMissing: false, fullscreenRefused: false,
    hold: nothing, turnRound: nothing, enter: async () => ({ full: false, locked: false }), start: async () => ({ full: false, locked: false }), leave: async () => {},
    onBeforeTurn: () => nothing, onTurn: () => nothing, destroy: nothing,
  };
}

/**
 * @param {object} opts  SIDEWAYS_DEFAULTS plus
 *   onBeforeTurn(next, before)  the picture is about to be turned, turned back or turned round ('left', 'right' or null).
 *                               Fingers that are down are let go right after this (they get pointercancel)
 *   onTurn(next, before)        it is done: sizes, points and styles are the new ones. `resize` has been sent on window
 * A second call gives the first one's controller back; its options are not looked at.
 * @returns {{phone, turned, side, held, installed, fullscreenMissing, fullscreenRefused, hold, turnRound, enter, start,
 *            leave, onBeforeTurn, onTurn, destroy}}
 */
function createSideways(opts = {}) {
  const win = window, doc = document;
  if (win[ONCE]) return win[ONCE];
  const o = { ...SIDEWAYS_DEFAULTS, ...opts };
  const screen = win.screen;
  // decided once: a computer never becomes a phone
  if (!(win.matchMedia('(pointer:coarse)').matches && Math.min(screen.width, screen.height) < o.phoneSide)) return still();

  const root = doc.documentElement, target = o.target || doc.body;
  const off = [], on = (t, k, f, a) => { t.addEventListener(k, f, a); off.push(() => t.removeEventListener(k, f, a)); };
  const before = new Set(), after = new Set(), media = new Set();
  if (o.onBeforeTurn) before.add(o.onBeforeTurn);
  if (o.onTurn) after.add(o.onTurn);

  let turn = null;     // the Turn, or null while nothing is turned
  let page = null;     // the upright page as last looked at: {width, height, isTurned}
  let held = o.hold === 'portrait' ? 'portrait' : 'landscape';
  let side = 'left', chosen = false, left = false, gone = false, timers = [];
  try {
    const kept = o.sideKey && win.localStorage.getItem(o.sideKey);
    if (kept === 'left' || kept === 'right') { side = kept; chosen = true; }
  } catch { /* not allowed: the usual side */ }

  // ---- sizes and points

  const restore = [];
  /** Puts `wrap(the browser's own getter)` over a property, and remembers how to take it away again. */
  function over(object, name, wrap) {
    const own = Object.getOwnPropertyDescriptor(object, name);
    if (!own?.get) return null;
    const get = wrap(own.get);
    Object.defineProperty(object, name, { ...own, configurable: true, get });
    // somebody may have put his own on top since: then ours stays, and passes through once nothing is turned
    restore.push(() => { if (Object.getOwnPropertyDescriptor(object, name)?.get === get) Object.defineProperty(object, name, own); });
    return own.get;
  }
  /** The same for a function. */
  function replace(object, name, wrap) {
    const own = object[name], mine = wrap(own);
    object[name] = mine;
    restore.push(() => { if (object[name] === mine) object[name] = own; });
    return own;
  }

  const sizeOf = (name, fallback) => {
    const own = Object.getOwnPropertyDescriptor(win, name);
    if (own?.get) return () => own.get.call(win);
    return () => root[fallback];
  };
  const pageWidth = sizeOf('innerWidth', 'clientWidth'), pageHeight = sizeOf('innerHeight', 'clientHeight');
  const pageRect = win.Element.prototype.getBoundingClientRect;

  function giveOut() {
    over(win, 'innerWidth', get => function () { return turn ? turn.height : get.call(this); });
    over(win, 'innerHeight', get => function () { return turn ? turn.width : get.call(this); });
    const points = (type, x, y, convert) => {
      if (!type) return;
      const own = name => Object.getOwnPropertyDescriptor(type.prototype, name)?.get, getX = own(x), getY = own(y);
      if (!getX || !getY) return;
      over(type.prototype, x, get => function () { return turn ? convert(turn, get.call(this), getY.call(this))[0] : get.call(this); });
      over(type.prototype, y, get => function () { return turn ? convert(turn, getX.call(this), get.call(this))[1] : get.call(this); });
    };
    for (const type of [win.MouseEvent, win.PointerEvent, win.Touch]) {
      // nothing scrolls the turned page, so page points and client points are the same
      points(type, 'clientX', 'clientY', toPicture);
      points(type, 'pageX', 'pageY', toPicture);
      points(type, 'x', 'y', toPicture);
      points(type, 'movementX', 'movementY', toPictureMove);
    }
    replace(win.Element.prototype, 'getBoundingClientRect', own => function getBoundingClientRect() {
      const box = own.call(this);
      if (!turn) return box;
      const [x0, y0] = toPicture(turn, box.left, box.top), [x1, y1] = toPicture(turn, box.right, box.bottom);
      return new win.DOMRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
    });
    const ownMatch = win.matchMedia;
    replace(win, 'matchMedia', () => function matchMedia(condition) {
      const plain = ownMatch.call(win, condition);
      return isAboutShape(String(condition)) ? matchPicture(plain, ownMatch.call(win, swapMedia(String(condition)))) : plain;
    });
  }

  /** One answer out of two: the page's own, and the one for when it is turned. Kept track of only while somebody listens. */
  function matchPicture(upright, turnedOne) {
    const events = new win.EventTarget(), read = () => (turn ? turnedOne : upright).matches, listening = new Set();
    let last = false, onchange = null;
    const tell = () => {
      if (read() === last) return;
      last = !last;
      events.dispatchEvent(Object.assign(new win.Event('change'), { matches: last, media: upright.media }));
    };
    const watch = () => {
      const wanted = listening.size > 0 || !!onchange, watched = media.has(tell);
      if (wanted === watched) return;
      last = read();
      media[wanted ? 'add' : 'delete'](tell);
      for (const list of [upright, turnedOne]) list[wanted ? 'addEventListener' : 'removeEventListener']?.('change', tell);
    };
    const add = events.addEventListener.bind(events), remove = events.removeEventListener.bind(events);
    add('change', event => onchange?.call(events, event));
    return Object.defineProperties(events, {
      matches: { get: read, enumerable: true },
      media: { value: upright.media, enumerable: true },
      onchange: { get: () => onchange, set: f => { onchange = typeof f === 'function' ? f : null; watch(); } },
      addEventListener: { value: (type, f, a) => { add(type, f, a); if (type === 'change' && f) { listening.add(f); watch(); } } },
      removeEventListener: { value: (type, f, a) => { remove(type, f, a); if (type === 'change') { listening.delete(f); watch(); } } },
      addListener: { value: f => events.addEventListener('change', f) },
      removeListener: { value: f => events.removeEventListener('change', f) },
    });
  }

  // ---- styles, the element, the variables

  const swapped = new Map();   // rule -> [as written, swapped]
  function turnRules(rules, seen) {
    for (const rule of rules) {
      const list = rule.media;
      if (list && (swapped.has(rule) || isAboutShape(list.mediaText))) {
        if (!swapped.has(rule)) swapped.set(rule, [list.mediaText, swapMedia(list.mediaText)]);
        seen.add(rule);
        const text = swapped.get(rule)[turn ? 1 : 0];
        if (list.mediaText !== text) list.mediaText = text;
      }
      if (rule.cssRules) turnRules(rule.cssRules, seen);
    }
  }
  function turnStyles() {
    if (!turn && !swapped.size) return;
    const seen = new Set();
    for (const sheet of doc.styleSheets) {
      // from another site (a font): it may not be read, and has nothing of the game's
      try { turnRules(sheet.cssRules, seen); } catch { /* not ours */ }
    }
    for (const rule of swapped.keys()) if (!seen.has(rule) && !rule.parentStyleSheet?.ownerNode?.isConnected) swapped.delete(rule);
  }

  // written out side by side, not as `margin`: a game may have set only one of them, and that one must come back
  const STYLES = ['position', 'left', 'top', 'right', 'bottom', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'width', 'height', 'min-width', 'min-height', 'max-width', 'max-height', 'box-sizing', 'transform-origin', 'transform'];
  let kept = null;   // what the game had written in the styles that are written over
  function write(style, values) { for (const [name, value] of Object.entries(values)) style.setProperty(name, value); }
  function lay() {
    const vars = { '--pm-turn-shift': turn?.shift ? turn.shift + 'px' : null, '--pm-pan-y': turn ? 'pan-x pan-y' : null };
    for (const [mine, theirs] of Object.entries(SAFE[turn?.side ?? 'left'])) vars[`--pm-safe-${mine}`] = turn ? inset(theirs) : null;
    for (const d of VIEW_UNITS) {
      vars[`--pm-${d}vw`] = turn ? turn.height / 100 + 'px' : null;
      vars[`--pm-${d}vh`] = turn ? turn.width / 100 + 'px' : null;
    }
    for (const [name, value] of Object.entries(vars)) { if (value === null) root.style.removeProperty(name); else root.style.setProperty(name, value); }
    if (turn) {
      if (!kept) {
        kept = [[target.style, STYLES], [root.style, ['overflow-x', 'overflow-y', 'overscroll-behavior-x', 'overscroll-behavior-y']]].map(([style, names]) => [style, names.map(n => [n, style.getPropertyValue(n), style.getPropertyPriority(n)])]);
        write(root.style, { overflow: 'hidden', 'overscroll-behavior': 'none' });
      }
      write(target.style, {
        position: 'fixed', left: '0px', top: '0px', right: 'auto', bottom: 'auto', margin: '0px', width: turn.height + 'px', height: turn.width + 'px',
        'min-width': '0px', 'min-height': '0px', 'max-width': 'none', 'max-height': 'none', 'box-sizing': 'border-box', 'transform-origin': '0 0', transform: turnMatrix(turn),
      });
      root.setAttribute('data-pm-turned', turn.side);
    } else if (kept) {
      for (const [style, list] of kept) for (const [name, value, priority] of list) { if (value) style.setProperty(name, value, priority); else style.removeProperty(name); }
      kept = null;
      root.removeAttribute('data-pm-turned');
    }
  }

  // ---- the keyboard

  const typed = () => {
    const e = doc.activeElement;
    return e && (e.isContentEditable || e.tagName === 'TEXTAREA' || e.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'color', 'image'].includes(e.type)) ? e : null;
  };
  /** The keyboard belongs to the page, so it comes from the side of the picture: what is typed into is pushed clear of it. */
  function clearKeyboard() {
    if (!turn) return;
    const view = win.visualViewport, e = typed();
    let shift = 0;
    // what is in [data-pm-keyboard] keeps off the keyboard by itself
    if (view && e && !e.closest('[data-pm-keyboard]')) {
      const box = pageRect.call(e);
      shift = Math.max(0, Math.round(box.bottom + turn.shift + o.keyboardGap - view.offsetTop - view.height));   // where it would be without the push
    }
    if (shift === turn.shift) return;
    turn = { ...turn, shift };
    lay();
    win.dispatchEvent(new win.Event('resize'));
  }

  // ---- fingers that are down while the picture is turned: their points would jump, so they are let go

  const fingers = new Map();   // pointerId -> {target, type, primary}
  on(win, 'pointerdown', e => { if (e.isTrusted && e.pointerType !== 'mouse') fingers.set(e.pointerId, { target: e.target, pointerType: e.pointerType, isPrimary: e.isPrimary }); }, true);
  for (const name of ['pointerup', 'pointercancel']) on(win, name, e => { fingers.delete(e.pointerId); }, true);
  let slide = null, drag = null, glide = 0;
  function letGo() {
    slide = null; drag = null; win.cancelAnimationFrame(glide);
    for (const [pointerId, { target: at, ...rest }] of [...fingers]) {
      fingers.delete(pointerId);
      (at.isConnected ? at : doc).dispatchEvent(new win.PointerEvent('pointercancel', { bubbles: true, composed: true, pointerId, ...rest }));
    }
  }

  // ---- looking at the page again

  const removeHint = () => { for (const e of doc.querySelectorAll('[data-pm-turn-hint]')) e.remove(); };
  let hintTimer = 0;
  function showHint() {
    if (!o.hint) return;
    removeHint();
    const hint = doc.createElement('div');
    hint.className = ('pm-turn-hint ' + o.hintClass).trim();
    hint.dataset.pmTurnHint = '';
    hint.append(doc.createElement('i'), o.hint);
    target.append(hint);
    win.clearTimeout(hintTimer);
    hintTimer = win.setTimeout(removeHint, o.hintMs);
  }

  /** @param told whether everybody else hears of the new size from the browser too */
  function look(told, forced = false) {
    if (gone) return;
    const now = { width: pageWidth(), height: pageHeight() }, typing = !!typed(), first = !page;
    const isTurned = isTurnNeeded(now, page, typing);
    // while typing the page only loses what the keyboard takes: the game is not drawn anew for that, whatever else changes
    if (page && typing && now.width === page.width) now.height = page.height;
    if (!forced && page && now.width === page.width && now.height === page.height && (turn?.side ?? side) === side) { clearKeyboard(); return; }
    page = { ...now, isTurned };
    const next = isTurned && held === 'landscape' ? { ...now, side, shift: 0 } : null;
    const was = turn?.side ?? null, is = next?.side ?? null;
    if (was !== is) { for (const f of before) f(is, was); letGo(); if (!next) removeHint(); }
    const moved = !!(turn || next);
    turn = next;
    lay();
    turnStyles();
    for (const tell of media) tell();
    // whoever listened for `resize` before this was made heard the browser's own before it was turned: told again
    if (moved || (!told && !first)) win.dispatchEvent(new win.Event('resize'));
    clearKeyboard();
    if (was !== is) for (const f of after) f(is, was);
  }

  function setSide(value) {
    if (value === side) return;
    side = value;
    look(false);
  }

  // ---- full screen and lock, for where the browser allows it

  const ask = () => root.requestFullscreen || root.webkitRequestFullscreen;
  const isFull = () => !!(doc.fullscreenElement ?? doc.webkitFullscreenElement);
  const installed = () => win.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
  /** Has to be called while a tap is being handled, or the browser refuses. Never rejects. */
  async function goSideways() {
    let full = false;
    try {
      if (ask()) { if (!isFull()) await ask().call(root, { navigationUI: 'hide' }); full = true; }
    } catch { /* refused */ }
    let locked = false;
    // tried without the full screen too: a page opened from the home screen may lock all the same
    try { if (screen.orientation?.lock) { await screen.orientation.lock('landscape'); locked = true; } } catch { /* not here */ }
    return { full, locked };
  }

  // ---- sliders and lists: along them is across the page, which browsers do not agree on. The finger moves them here

  function moveSliders() {
    const value = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value');
    on(doc, 'touchstart', ({ changedTouches, target: at }) => {
      const t = changedTouches[0];
      if (turn && !slide && at.type === 'range' && !at.disabled) slide = { slider: at, id: t.identifier, x: t.clientX, y: t.clientY, on: false };
    }, { capture: true, passive: true });
    on(doc, 'touchmove', e => {
      const t = slide && [...e.changedTouches].find(c => c.identifier === slide.id);
      if (!t) return;
      const { slider, x, y } = slide;
      // across it the panel scrolls, as ever
      slide.on ||= Math.abs(t.clientX - x) >= Math.abs(t.clientY - y);
      if (!slide.on) { slide = null; return; }
      if (e.cancelable) e.preventDefault();
      const { left: from, width } = slider.getBoundingClientRect();
      const share = Math.min(1, Math.max(0, (t.clientX - from - o.sliderThumb / 2) / (width - o.sliderThumb)));
      const min = Number(slider.min || 0), max = Number(slider.max || 100), had = slider.value;
      value.set.call(slider, String(min + share * (max - min)));
      if (slider.value !== had) slider.dispatchEvent(new win.Event('input', { bubbles: true }));
    }, { capture: true, passive: false });
    const end = ({ changedTouches }) => {
      if (!slide || ![...changedTouches].some(c => c.identifier === slide.id)) return;
      if (slide.on) slide.slider.dispatchEvent(new win.Event('change', { bubbles: true }));
      slide = null;
    };
    on(doc, 'touchend', end, true);
    on(doc, 'touchcancel', end, true);
  }

  /** The nearest around what is touched that has more than it shows. */
  const scrollerOf = at => {
    for (let e = at; e && e !== target && e !== doc.body && e !== root; e = e.parentElement) {
      if (e.scrollHeight > e.clientHeight && /auto|scroll/.test(win.getComputedStyle(e).overflowY)) return e;
    }
    return null;
  };
  function moveScrollers() {
    on(doc, 'touchstart', ({ changedTouches, target: at, timeStamp }) => {
      win.cancelAnimationFrame(glide);
      const t = changedTouches[0], box = turn && !drag ? scrollerOf(at) : null;
      if (box) drag = { box, id: t.identifier, x: t.clientX, y: t.clientY, last: t.clientY, at: timeStamp, speed: 0, on: false };
    }, { capture: true, passive: true });
    on(doc, 'touchmove', e => {
      const t = drag && [...e.changedTouches].find(c => c.identifier === drag.id);
      if (!t) return;
      const { clientX, clientY } = t;
      if (!drag.on) {
        const across = Math.abs(clientX - drag.x), along = Math.abs(clientY - drag.y);
        // across a slider it is the slider's
        if (e.target.type === 'range' && across >= along && across > 0) { drag = null; return; }
        drag.on = along >= SLOP;
      }
      // from the first move on, or the browser starts to scroll its own way
      if (e.cancelable) e.preventDefault();
      if (!drag.on) return;
      const way = drag.last - clientY;
      drag.box.scrollTop += way;
      drag.speed = way / Math.max(1, e.timeStamp - drag.at);
      drag.last = clientY;
      drag.at = e.timeStamp;
    }, { capture: true, passive: false });
    const end = ({ changedTouches, timeStamp }) => {
      if (!drag || ![...changedTouches].some(c => c.identifier === drag.id)) return;
      const { box, on: moving, at } = drag;
      // px in a sixtieth of a second; a finger that rested first flicks nothing
      let speed = moving && timeStamp - at < 80 ? drag.speed * 16 : 0, top = box.scrollTop;
      drag = null;
      let set = box.scrollTop;
      const step = () => {
        // the game moved the list itself (another tab of it, say): the flick gives way
        if (Math.abs(box.scrollTop - set) > 1) return;
        top += speed;
        box.scrollTop = top;
        set = box.scrollTop;
        speed *= GLIDE;
        if (Math.abs(speed) > 0.5 && Math.abs(set - top) < 1) glide = win.requestAnimationFrame(step);
      };
      if (speed) glide = win.requestAnimationFrame(step);
    };
    on(doc, 'touchend', end, true);
    on(doc, 'touchcancel', end, true);
  }

  /** Laid on the other side the picture would stand on its head. Only where the phone tells without being asked: listening
   *  never asks anything. Safari has requestPermission and stays silent without it (and counts the other way round), so it is
   *  left alone; Chrome has had requestPermission too since 151, and is listened to all the same. */
  function followHand() {
    const motion = win.DeviceMotionEvent;
    if (!o.followHand || !motion || (motion.requestPermission && !win.navigator.userAgentData)) return;
    const findSide = createSideFinder();
    on(win, 'devicemotion', ({ accelerationIncludingGravity: pull }) => {
      if (turn && !chosen && pull && pull.x !== null) setSide(findSide(pull.x, pull.y) ?? side);
    });
  }

  // ---- in it goes

  const style = doc.createElement('style');
  style.textContent = CSS;
  doc.head.append(style);
  giveOut();

  const again = told => {
    look(told);
    timers.forEach(win.clearTimeout.bind(win));
    timers = SETTLE.map(ms => win.setTimeout(() => look(false), ms));
  };
  on(win, 'resize', e => { if (e.isTrusted) again(true); });
  on(win, 'orientationchange', () => again(false));
  if (win.visualViewport) { on(win.visualViewport, 'resize', clearKeyboard); on(win.visualViewport, 'scroll', clearKeyboard); }
  on(doc, 'focusin', clearKeyboard);
  on(doc, 'focusout', () => win.setTimeout(() => {
    if (gone || typed() || !turn) return;
    // an iPhone has scrolled the page to what was typed into
    win.scrollTo(0, 0);
    again(false);
  }));
  // styles that come later
  const watcher = new win.MutationObserver(turnStyles);
  watcher.observe(doc.head, { childList: true, subtree: true });
  on(doc.head, 'load', turnStyles, true);
  moveSliders();
  moveScrollers();
  followHand();
  // pointerup: the browser counts a finger as a tap when it is lifted, not when it lands
  if (o.tapToEnter) on(win, 'pointerup', e => {
    if (held === 'landscape' && !left && !installed() && ask() && !isFull() && !e.target.closest?.('a')) goSideways();
  }, true);

  const api = {
    /** Whether this is a phone. Nothing else happens anywhere else. */
    phone: true,
    /** 'left', 'right', or null while the picture is not turned. */
    get turned() { return turn?.side ?? null; },
    /** The side it is turned to when it is. */
    get side() { return side; },
    get held() { return held; },
    /** Opened from the phone's home screen, or in the full screen: no address bar to get rid of. */
    get installed() { return installed(); },
    /** Whether a button into the full screen is worth showing. */
    get fullscreenMissing() { return !installed() && !!ask() && !isFull(); },
    /** A browser with no full screen for pages (Safari on an iPhone) that still shows its bar. */
    get fullscreenRefused() { return !ask() && !installed(); },
    /** The page that is up is to be seen 'portrait' (as the phone is held) or 'landscape'. No page names here: the game says. */
    hold(way) {
      if (gone || (way !== 'portrait' && way !== 'landscape') || way === held) return;
      held = way;
      if (way === 'portrait') {
        removeHint();
        // locked before: given back, or the phone stays sideways
        try { screen.orientation?.unlock?.(); } catch { /* no lock here */ }
      }
      look(false, true);
      if (way === 'landscape' && turn) showHint();
    },
    /** The player turns the picture round, and it stays so in this browser. */
    turnRound() {
      if (gone) return;
      chosen = true;
      setSide(side === 'left' ? 'right' : 'left');
      try { if (o.sideKey) win.localStorage.setItem(o.sideKey, side); } catch { /* it holds until the page is closed */ }
    },
    /** For a button that says full screen: full screen and locked sideways, where the browser allows it. Call during the tap.
     *  Resolves {full, locked}. */
    enter() { left = false; return goSideways(); },
    /** The same for a button that starts playing: does nothing after the player has left with leave(). */
    start() { return left ? Promise.resolve({ full: false, locked: false }) : goSideways(); },
    /** Out of the full screen; tapToEnter does not pull the player back in. */
    async leave() {
      left = true;
      try { await (doc.exitFullscreen ? doc.exitFullscreen() : doc.webkitExitFullscreen?.()); } catch { /* already out */ }
    },
    /** Told before the picture is turned, turned back or turned round: f(next, before). Returns a function that stops it. */
    onBeforeTurn(f) { before.add(f); return () => before.delete(f); },
    /** Told after: f(next, before). Returns a function that stops it. */
    onTurn(f) { after.add(f); return () => after.delete(f); },
    /** Takes everything back. For tests and for leaving the game: do not swap one for another in the middle of play. */
    destroy() {
      if (gone) return;
      const was = turn?.side ?? null;
      letGo();
      turn = null; gone = true;
      lay(); turnStyles();
      for (const tell of media) tell();
      off.forEach(f => f());
      watcher.disconnect();
      timers.forEach(win.clearTimeout.bind(win));
      win.clearTimeout(hintTimer);
      removeHint();
      style.remove();
      restore.reverse().forEach(f => f());
      delete win[ONCE];
      if (was) win.dispatchEvent(new win.Event('resize'));
    },
  };
  win[ONCE] = api;

  look(false);
  if (turn) showHint();
  return api;
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { SIDEWAYS_DEFAULTS, toPicture, toPage, toPictureMove, turnMatrix, isTurnNeeded, swapMedia, isAboutShape, createSideFinder, createSideways });
P.parts.sideways = '0.55.0';
})();
