/* partmoor 0.59.0 spots | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* A table of where the buttons of a phone are: the boxes it makes, whether any two lie on one another, which of what can be done
 * now gets the one place beside the main button, and a run that goes on by itself after the stick is pushed far and let go.
 * The game owns the table: which buttons there are, where they stand, which run lock numbers feel right. Nothing here draws or
 * presses a button (that is the game's CSS and `press` of `buttons`), and the stick stays the one of `input`.
 * Numbers and pointer events only. Comes from the game 鐵皮末日 (MIT). */

const RUNLOCK_DEFAULTS = {
  radius: 50,      // the stick's radius in pixels: give it what input's radiusPx is
  far: 2.1,        // let go at least this many radii ahead of where the thumb came down
  aside: 0.5,      // and no further sideways than this share of the way ahead
};

const held = (x, min, max) => Math.min(max, Math.max(min, x));

/**
 * The box of one spot, in pixels of an area `width` × `height` (the screen inside the notch and the home bar).
 * @param {object} spot
 *   x, y    its middle, as shares of the width and the height
 *   size    its height, as a share of the height, held between `min` and `max` pixels
 *   aspect  width over height; 1
 *   wide    at least this share of the width wide: a button with words of any length
 *   anchor  'right' or 'left': x is the middle of that edge instead, and the button grows away from it
 */
function spotBox({ x, y, size, min = 0, max = Infinity, aspect = 1, wide = 0, anchor }, width, height) {
  const tall = held(size * height, min, max), across = Math.max(tall * aspect, wide * width);
  const left = x * width - (anchor === 'right' ? across : anchor === 'left' ? 0 : across / 2), top = y * height - tall / 2;
  return { left, top, right: left + across, bottom: top + tall, width: across, height: tall };
}

/** Every box of a table { name: spot }. `left` and `top` move them all: where the safe area starts on the page. */
function layoutBoxes(table, width, height, { left = 0, top = 0 } = {}) {
  return Object.fromEntries(Object.entries(table).map(([name, spot]) => {
    const b = spotBox(spot, width, height);
    return [name, { left: b.left + left, top: b.top + top, right: b.right + left, bottom: b.bottom + top, width: b.width, height: b.height }];
  }));
}

/**
 * Which boxes lie on one another: [[name, name], …]. Boxes that only touch do not count.
 * @param {object} boxes  what layoutBoxes made, or any { name: {left, top, right, bottom} }
 * @param {object} opts
 *   gap     they must also be this many pixels apart
 *   groups  lists of names that can be on the screen together, e.g. [['stick','fire','near'], ['stick','rise','dive']].
 *           Only two of one list are compared. Without it every two are.
 */
function findOverlaps(boxes, { gap = 0, groups } = {}) {
  const names = Object.keys(boxes), out = [];
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
    const a = names[i], b = names[j], p = boxes[a], q = boxes[b];
    if (groups && !groups.some(g => g.includes(a) && g.includes(b))) continue;
    if (p.left < q.right + gap && p.right > q.left - gap && p.top < q.bottom + gap && p.bottom > q.top - gap) out.push([a, b]);
  }
  return out;
}

/** The names whose box reaches out of an area `width` × `height`. */
function findOutside(boxes, width, height) {
  return Object.keys(boxes).filter(n => { const b = boxes[n]; return b.left < 0 || b.top < 0 || b.right > width || b.bottom > height; });
}

/** Which of what can be done now stands beside the main button: the first of `order` that is shown, or null. */
function pickBeside(shown, order) {
  return order.find(key => shown.includes(key)) ?? null;
}

/** Whether a thumb let go here, `dx` right and `dy` down (pixels) from where it came down, locks the run. */
function locksRun(dx, dy, radius, { far = RUNLOCK_DEFAULTS.far, aside = RUNLOCK_DEFAULTS.aside } = {}) {
  return radius > 0 && -dy >= radius * far && Math.abs(dx) <= -dy * aside;
}

/**
 * The run lock on top of `createInput`, which stays as it is: read `run.move` in place of `input.move`.
 * It ends with the next thumb on the stick, a walking key, input.enabled = false, the page losing focus, or release().
 * @param {object} input  what createInput returned (anything with `move`, and `enabled` if it can be switched off)
 * @param {object} opts  RUNLOCK_DEFAULTS plus:
 *   zone      where the stick's thumb comes down: an element, or a selector; input's own stick area, '.pm-stick'
 *   onChange  (locked, armed): armed = the thumb is far enough that letting go would lock; draw your hint
 * @returns { move, locked, armed, release(), destroy() }
 */
function createRunLock(input, opts = {}) {
  const o = { ...RUNLOCK_DEFAULTS, zone: '.pm-stick', ...opts };
  const doc = o.document || (typeof o.zone === 'object' && o.zone.ownerDocument) || document, win = doc.defaultView;
  let thumb = null, locked = false, armed = false;
  const set = (l, a) => { if (l === locked && a === armed) return; locked = l; armed = a; o.onChange?.(l, a); };
  const onStick = t => typeof o.zone === 'string' ? !!t?.closest?.(o.zone) : o.zone === t || o.zone.contains(t);
  const far = e => input.enabled !== false && locksRun(e.clientX - thumb.x, e.clientY - thumb.y, o.radius, o);
  const down = e => {
    if (thumb || e.pointerType === 'mouse' || input.enabled === false || !onStick(e.target)) return;   // a second finger there looks around
    thumb = { id: e.pointerId, x: e.clientX, y: e.clientY }; set(false, false);
  };
  const move = e => { if (thumb && e.pointerId === thumb.id) set(false, far(e)); };
  const up = e => { if (!thumb || e.pointerId !== thumb.id) return; const go = far(e); thumb = null; set(go, false); };
  const cancel = e => { if (!thumb || e.pointerId !== thumb.id) return; thumb = null; set(false, false); };
  const release = () => { thumb = null; set(false, false); };
  const away = () => { if (doc.visibilityState === 'hidden') release(); };
  // on the window and first: the stick takes the finger for itself further down
  const heard = [[win, 'pointerdown', down], [win, 'pointermove', move], [win, 'pointerup', up], [win, 'pointercancel', cancel], [win, 'blur', release], [doc, 'visibilitychange', away]];
  for (const [t, k, f] of heard) t.addEventListener(k, f, { capture: true });
  return {
    /** As input.move: {x: right, y: forward, amount}. Locked and nobody steering: straight ahead at full speed. */
    get move() {
      if (locked && input.enabled === false) set(false, false);
      const m = input.move;
      if (!locked) return m;
      if (m.amount > 0) { set(false, false); return m; }
      return { x: 0, y: 1, amount: 1 };
    },
    get locked() { if (locked && input.enabled === false) set(false, false); return locked; },
    get armed() { return armed; },
    release,
    destroy() { release(); for (const [t, k, f] of heard) t.removeEventListener(k, f, { capture: true }); },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { RUNLOCK_DEFAULTS, spotBox, layoutBoxes, findOverlaps, findOutside, pickBeside, locksRun, createRunLock });
P.parts.spots = '0.59.0';
})();
