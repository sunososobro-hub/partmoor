/* Movement and look for first-person games: touch stick + drag to look, mouse look with pointer lock, held keys.
 * The stick itself is nipplejs (MIT). This wraps it with what went wrong in real games: the swipe-back edge, letting go when the
 * tab hides or a menu opens, a second finger for looking, mouse clicks passing through, and one `move` for stick and keys.
 * Read `input.move` every frame; turn the camera in onLook(dx, dy). */
import { create as createStick } from '../../vendor/nipplejs.mjs';

export const INPUT_DEFAULTS = {
  leftFrac: 0.45,      // left share of the element that starts the stick; the rest turns the view
  edgePx: 20,          // touches this close to the left screen edge belong to the phone's swipe-back gesture
                       // (a page turned a quarter, data-pm-turned: to the page's left and right edges, the picture's top and bottom)
  radiusPx: 50,        // finger travel for full speed
  deadZone: 0.08,      // stick travel (0..1) that still counts as standing still
  touchLook: 0.005,    // radians per pixel dragged
  mouseLook: 0.0023,   // radians per pixel of mouse travel
  pointerLock: true,   // lock the mouse on click
  keyboard: true,      // false if the game reads the keys itself
  drawStick: true,     // show the stick under the thumb
  stickColor: '#fff',  // ring and knob
  tapMs: 350,          // a finger that is up again this soon...
  tapPx: 14,           // ...and this close to where it came down is a tap, not a swipe
};

const MOVE_KEYS = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
const typing = t => !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''));

/** Stick offset -> {x, y, amount}: length capped at 1, dead zone removed without a jump. */
export function stickVector(dx, dy, radius, deadZone = 0) {
  const d = Math.hypot(dx, dy), raw = Math.min(1, d / radius);
  if (!d || raw <= deadZone) return { x: 0, y: 0, amount: 0 };
  const amount = (raw - deadZone) / (1 - deadZone);
  return { x: dx / d * amount, y: dy / d * amount, amount };
}

/**
 * @param {HTMLElement} el  the canvas or a full-screen layer over it (buttons go above it)
 * @param {object} opts  INPUT_DEFAULTS plus onLook(dx, dy), onUnlock(), onTouch(), onTap(x, y)
 *   onLook gets radians: positive dx = finger or mouse moved right, positive dy = moved down
 *   onUnlock fires when the player leaves pointer lock (Esc): open your pause menu there
 *   onTouch fires once, on the first real touch: switch your hints and buttons there
 *   onTap gets page pixels: a short tap with a finger anywhere on the picture, the stick's half included. Not a swipe, not a button, not the mouse
 */
export function createInput(el, opts = {}) {
  const o = { ...INPUT_DEFAULTS, ...opts }, doc = el.ownerDocument, win = doc.defaultView;
  const keys = new Set(), off = [];
  let enabled = true, touched = false, look = null, vec = { x: 0, y: 0, amount: 0 }, walking = false, drag = false, locked = false, nipple = null;
  const on = (t, k, f, a) => { t.addEventListener(k, f, a); off.push(() => t.removeEventListener(k, f, a)); };

  const oldAction = el.style.touchAction;
  el.style.touchAction = 'none';   // without this the browser scrolls and cancels the finger

  // The stick lives in its own invisible strip over the left part of `el`, starting after the swipe-back edge.
  const zone = doc.createElement('div');
  zone.style.cssText = 'position:fixed;touch-action:none;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;z-index:' + win.getComputedStyle(el).zIndex;
  zone.className = 'pm-stick';
  // a ring and a smaller knob: the library's own look is one pale disc where the thumb's position cannot be seen
  const css = doc.createElement('style');
  css.textContent = `.pm-stick .back,.pm-stick .front{box-sizing:border-box;opacity:1!important}.pm-stick .back{background:#1c242040!important;border:2px solid ${o.stickColor}!important}.pm-stick .front{background:${o.stickColor}!important;transform:scale(.8)}.pm-stick .joystick{opacity:.65!important}`;
  doc.head.append(css); el.after(zone);
  // <html data-pm-turned> (docs/control.md): the picture is drawn turned a quarter inside an upright page, and points, boxes and
  // innerHeight speak of the picture. The edges the phone's gestures start from are still the page's: the picture's top and bottom.
  const turned = () => /^(left|right)$/.test(doc.documentElement.getAttribute('data-pm-turned'));
  function place() {
    const b = el.getBoundingClientRect(), t = turned(), left = t ? b.left : Math.max(b.left, o.edgePx), right = b.left + b.width * o.leftFrac;
    const top = t ? Math.max(b.top, o.edgePx) : b.top, height = t ? Math.max(0, Math.min(b.bottom, win.innerHeight - o.edgePx) - top) : b.height;
    Object.assign(zone.style, { left: left + 'px', top: top + 'px', width: Math.max(0, right - left) + 'px', height: height + 'px' });
  }
  function endStick() { walking = false; vec = { x: 0, y: 0, amount: 0 }; }
  function newStick() {
    nipple?.destroy(); endStick();
    nipple = createStick({ zone, mode: 'dynamic', size: o.radiusPx * 2, color: o.stickColor, fadeTime: 100, dataOnly: !o.drawStick });
    nipple.on('start', () => { walking = true; });
    nipple.on('move', e => { if (walking) vec = stickVector(e.data.vector.x, e.data.vector.y, 1, o.deadZone); });
    nipple.on('end', endStick);
  }
  /** Let go of everything. Runs by itself on blur, on hide and when disabled, so nobody keeps walking. */
  function reset() { keys.clear(); if (walking) newStick(); look = null; drag = false; taps.clear(); }

  function down(e) {
    if (!enabled) return;
    if (e.pointerType === 'mouse') {   // a pen counts as a finger
      if (e.button !== 0) return;
      drag = true;
      if (o.pointerLock && !locked) lock();
      return;
    }
    if (!touched) { touched = true; o.onTouch?.(); }
    const inEdge = turned() ? e.clientY < o.edgePx || e.clientY > win.innerHeight - o.edgePx : e.clientX < o.edgePx;
    if (look || inEdge) return;
    look = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the finger is already gone */ }
  }
  on(el, 'pointerdown', down);
  // Runs before the stick sees the event: only a first finger is for walking; a mouse or a second finger is handled as usual.
  on(zone, 'pointerdown', e => {
    if (e.pointerType !== 'mouse' && !walking) { if (!touched) { touched = true; o.onTouch?.(); } return; }
    e.stopImmediatePropagation(); down(e);
  }, true);
  place(); newStick(); on(win, 'resize', place);
  on(win, 'pointermove', e => {
    if (!look || e.pointerId !== look.id) return;
    const dx = e.clientX - look.x, dy = e.clientY - look.y;
    look.x = e.clientX; look.y = e.clientY;
    if (dx || dy) o.onLook?.(dx * o.touchLook, dy * o.touchLook);
  });
  const up = e => { if (look && e.pointerId === look.id) look = null; if (e.pointerType === 'mouse') drag = false; };
  on(win, 'pointerup', up); on(win, 'pointercancel', up);
  // Taps are read from touch events on the window, before the stick or the picture take the finger. Every finger counts by itself, so
  // a tap still arrives while the other thumb walks.
  const taps = new Map();
  if (o.onTap) {
    on(win, 'touchstart', e => { if (enabled && (e.target === el || zone.contains(e.target))) for (const t of e.changedTouches) taps.set(t.identifier, { at: win.performance.now(), x: t.clientX, y: t.clientY }); }, { passive: true, capture: true });
    on(win, 'touchend', e => {
      for (const t of e.changedTouches) {
        const s = taps.get(t.identifier); taps.delete(t.identifier);
        if (s && win.performance.now() - s.at < o.tapMs && Math.hypot(t.clientX - s.x, t.clientY - s.y) < o.tapPx) o.onTap(t.clientX, t.clientY);
      }
    }, { passive: true, capture: true });
    on(win, 'touchcancel', e => { for (const t of e.changedTouches) taps.delete(t.identifier); }, { passive: true, capture: true });
  }
  on(win, 'mousemove', e => { if (enabled && (locked || drag)) o.onLook?.(e.movementX * o.mouseLook, e.movementY * o.mouseLook); });

  function lock() { try { el.requestPointerLock?.()?.catch?.(() => {}); } catch { /* not allowed here: dragging still works */ } }
  function unlock() { if (doc.pointerLockElement === el) doc.exitPointerLock(); }
  on(doc, 'pointerlockchange', () => {
    const now = doc.pointerLockElement === el, left = locked && !now;
    locked = now;
    if (left) { drag = false; if (enabled) o.onUnlock?.(); }
  });

  if (o.keyboard) {
    on(win, 'keydown', e => {
      if (!enabled || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      keys.add(e.code);
      if (/^Arrow|^Space$/.test(e.code)) e.preventDefault();
    });
    on(win, 'keyup', e => keys.delete(e.code));
  }
  on(win, 'blur', reset);
  on(doc, 'visibilitychange', () => { if (doc.hidden) reset(); });

  return {
    /** {x: right, y: forward, amount: 0..1}. Stick and keys together, never faster than 1. */
    get move() {
      let x = vec.x, y = vec.y;
      for (const k of keys) if (MOVE_KEYS[k]) { x += MOVE_KEYS[k][0]; y += MOVE_KEYS[k][1]; }
      const d = Math.hypot(x, y);
      if (d > 1) { x /= d; y /= d; }
      return { x, y, amount: Math.min(1, d) };
    },
    held: code => keys.has(code),
    get isTouch() { return touched; },
    get isLocked() { return locked; },
    get enabled() { return enabled; },
    /** Turn off in menus. Turning off lets go of everything and frees the mouse without calling onUnlock. */
    set enabled(v) { enabled = !!v; zone.style.display = enabled ? 'block' : 'none'; if (enabled) place(); else { reset(); unlock(); } },
    lock, unlock, reset,
    destroy() { enabled = false; reset(); unlock(); off.forEach(f => f()); nipple.destroy(); zone.remove(); css.remove(); el.style.touchAction = oldAction; },
  };
}
