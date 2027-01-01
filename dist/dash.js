/* partmoor 0.61.0 dash | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* The small panel in a corner: kills, damage, health, time, money. The part decides where it sits, that it stays clear of the notch, how it
 * folds on a phone, and that the page is only touched when a value changed. The game decides which lines there are and how each one looks. */

const DASH_DEFAULTS = {
  side: 'left',      // or 'right'
  x: 12, y: 12,      // pixels from the safe edge of the screen
  edge: 'top',       // or 'bottom': y counts from there
  every: 100,        // milliseconds between two looks at the lines that are functions
  layout: 'auto',    // 'column', 'row', or 'auto': a row on a screen that is wide but low, as a phone held sideways
};

// written out one by one: a game that rewrites env() when it packs its code cannot see a name put together at run time
const SAFE = {
  top: 'var(--pm-safe-top, env(safe-area-inset-top, 0px))',
  right: 'var(--pm-safe-right, env(safe-area-inset-right, 0px))',
  bottom: 'var(--pm-safe-bottom, env(safe-area-inset-bottom, 0px))',
  left: 'var(--pm-safe-left, env(safe-area-inset-left, 0px))',
};

/** 1234.6 -> '1,235'; text stays as it is; nothing for null, undefined and NaN. */
function dashText(v) {
  if (typeof v === 'number') return Number.isNaN(v) ? '' : Number.isFinite(v) ? String(Math.round(v) || 0).replace(/\B(?=(\d{3})+$)/g, ',') : '∞';
  return v === null || v === undefined ? '' : String(v);
}

const CSS = `.pm-dash{position:fixed;z-index:20;box-sizing:border-box;display:flex;flex-direction:column;gap:3px;width:max-content;pointer-events:none;user-select:none;-webkit-user-select:none;
padding:8px 12px;border-radius:6px;background:var(--pm-dash-back,#0009);color:var(--pm-dash-text,#fff);font:14px/1.35 system-ui,sans-serif;font-variant-numeric:tabular-nums}
.pm-dash[hidden],.pm-dash [hidden]{display:none}.pm-dash-line.press{pointer-events:auto;cursor:pointer;touch-action:manipulation}.pm-dash-line>kbd{grid-column:2;grid-row:1;justify-self:end;margin-left:8px;padding:0 6px;border:1px solid #fff6;border-radius:4px;font:600 12px/1.4 system-ui,sans-serif}.pm-dash-line.hinted{grid-template-columns:1fr auto}.pm-dash-line.hinted>i:empty+b{grid-column:1}.pm-dash-line{display:grid;grid-template-columns:auto 1fr;column-gap:10px;align-items:baseline}
.pm-dash-line>i{font-style:normal;opacity:.75}.pm-dash-line>b{text-align:right;overflow-wrap:anywhere}.pm-dash-line>i:empty{display:none}.pm-dash-line>i:empty+b{grid-column:1/-1;text-align:left}
.pm-dash-line>u{grid-column:1/-1;height:5px;border-radius:3px;background:#fff3;overflow:hidden;text-decoration:none}.pm-dash-line>u>s{display:block;height:100%;border-radius:3px;background:var(--pm-dash-bar,#ffd76a);transform-origin:0 50%}
.pm-dash-line.warn>b{color:var(--pm-dash-warn,#ff8a7a)}.pm-dash-line.warn>u>s{background:var(--pm-dash-warn,#ff8a7a)}
.pm-dash.row{flex-flow:row wrap;gap:2px 14px;padding:5px 10px;font-size:13px}.pm-dash.row .pm-dash-line{column-gap:6px}@media (max-width:480px){.pm-dash{font-size:13px;padding:6px 10px}}`;

/**
 * @param {object} opts  DASH_DEFAULTS, plus
 *   items      the lines, from top to bottom. Each is
 *     { key      name for set()
 *       label    words in front of the value; leave it out for a line that is only a value
 *       value    a start value, or a function that is asked again by update()
 *       unit     behind the value: 'm', '%'
 *       max      number or function: also draws a bar from 0 to max
 *       warn     (value, max) => true paints the line in the warning colour
 *       text     value => string, instead of dashText
 *       draw     (box, value, max) => void: the game fills the line by itself, whenever the value changed. label, unit, text and the bar are not used
 *       press    () => void: the line is a button
 *       hint     the name of the key that does the same, shown at the end of the line
 *       hidden   true to start without it }
 *   parent     where to put it (default: the page)
 *   className  extra class for the game's own look. Colours alone: the CSS variables --pm-dash-back -text -bar -warn
 * @returns dash
 *   set(key, value) or set({ key: value, ... })   an unknown key is an error, so a typing mistake shows
 *   update(ms)     call it every frame when some values are functions; without ms it looks at once
 *   show(key, on)  one line; add(item, before) and remove(key) change the list while playing
 *   place({ side, x, y, edge })   somewhere else, for instance next to a menu button
 *   hidden         true takes the whole panel away
 *   element        for placeAction's `avoid`
 */
function createDash(opts = {}) {
  const o = { ...DASH_DEFAULTS, ...opts }, doc = o.document || document, lines = new Map();
  if (!doc.getElementById('pm-dash-css')) { const s = doc.createElement('style'); s.id = 'pm-dash-css'; s.textContent = CSS; doc.head.append(s); }
  const el = doc.createElement('div'); el.className = 'pm-dash'; if (o.className) el.classList.add(...o.className.split(/\s+/).filter(Boolean));
  const low = o.layout === 'auto' ? matchMedia('(max-height:480px) and (orientation:landscape)') : null, fold = () => el.classList.toggle('row', low ? low.matches : o.layout === 'row');
  let last = -Infinity;
  function place({ side = o.side, x = o.x, y = o.y, edge = o.edge } = {}) {
    Object.assign(o, { side, x, y, edge }); const end = edge === 'bottom' ? 'bottom' : 'top'; const near = side === 'right' ? 'right' : 'left', far = near === 'left' ? 'right' : 'left';
    el.style[far] = 'auto'; el.style[near] = `calc(${x}px + ${SAFE[near]})`; el.style.top = el.style.bottom = ''; el.style[end] = `calc(${y}px + ${SAFE[end]})`;
    el.style.maxWidth = `calc(100% - ${x + 12}px - ${SAFE.left} - ${SAFE.right})`;
  }
  function paint(l, value, max) {
    if (l.drawn && Object.is(value, l.value) && Object.is(max, l.max)) return;
    Object.assign(l, { value, max, drawn: true });
    const { item } = l; l.box.classList.toggle('warn', !!item.warn?.(value, max));
    if (item.draw) return void item.draw(l.box, value, max);
    const t = (item.text || dashText)(value), words = t === '' ? '' : t + (item.unit || '');
    if (words !== l.words) l.b.textContent = l.words = words;
    if (l.bar) { const k = Math.max(0, Math.min(1, value / max)) || 0; l.bar.style.transform = `scaleX(${k})`; }
  }
  const ask = v => typeof v === 'function' ? v() : v, look = l => paint(l, l.live ? l.item.value() : l.value, ask(l.item.max));
  const need = key => { const l = lines.get(key); if (!l) throw new Error(`dash: no line called ${key}`); return l; };
  function add(item, before) {
    if (!item?.key || lines.has(item.key)) throw new Error(`dash: ${item?.key ? 'two lines called ' + item.key : 'a line needs a key'}`);
    const next = before === undefined ? null : need(before).box, box = doc.createElement('div'), l = { item, box, live: typeof item.value === 'function', value: item.value, words: '' };
    box.className = 'pm-dash-line'; box.dataset.key = item.key; box.hidden = !!item.hidden;
    if (!item.draw) {
      const i = doc.createElement('i'); l.b = doc.createElement('b'); i.textContent = item.label || ''; box.append(i, l.b);
      if (item.max !== undefined) { const u = doc.createElement('u'); l.bar = doc.createElement('s'); u.append(l.bar); box.append(u); }
    }
    if (item.hint) { const k = doc.createElement('kbd'); k.textContent = item.hint; box.classList.add('hinted'); box.append(k); }
    if (item.press) {   // not `click` alone: phones send none for a second finger
      box.classList.add('press'); box.setAttribute('role', 'button');
      box.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); });
      box.addEventListener('pointerup', e => { e.stopPropagation(); item.press(); });
    }
    el.insertBefore(box, next); lines.set(item.key, l); look(l);
  }
  function setOne(key, value) { const l = need(key); l.live = false; paint(l, value, ask(l.item.max)); }
  low?.addEventListener('change', fold); fold(); place(); for (const i of o.items || []) add(i); (o.parent || doc.body).append(el);
  return {
    element: el, add, place,
    set(key, value) { if (typeof key === 'object') for (const [k, v] of Object.entries(key)) setOne(k, v); else setOne(key, value); },
    get: key => need(key).value,
    update(ms) { if (ms !== undefined) { if (ms - last < o.every && ms >= last) return; last = ms; } if (el.hidden) return; for (const l of lines.values()) if (!l.box.hidden) look(l); },
    show(key, on = true) { const l = need(key); if (l.box.hidden === !on) return; l.box.hidden = !on; if (on) look(l); },
    remove(key) { need(key).box.remove(); lines.delete(key); },
    get hidden() { return el.hidden; }, set hidden(v) { if (el.hidden !== !!v) el.hidden = !!v; },
    destroy() { low?.removeEventListener('change', fold); el.remove(); lines.clear(); },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { DASH_DEFAULTS, dashText, createDash });
P.parts.dash = '0.61.0';
})();
