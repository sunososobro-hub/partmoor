/* partmoor 0.62.0 modelist | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* The mode list of a home page: one big word per mode, one under the other, the chosen one on a slanted block of colour with a line
 * under it. A mouse or up/down moves the block, Enter or a click goes in; a finger goes in at the first tap. Any number of modes:
 * the list scrolls by itself and keeps the chosen one in sight. Modes can lie in groups: a group is a row that opens and closes, one
 * group open at a time. Under the list a slot of the game's own, and the key caps for a computer.
 * DOM only. It fills the box the game puts it in; the title and the picture behind are the game's. */

const MODE_LIST_DEFAULTS = {
  colors: { accent: '#c8372d', accentText: '#fff', text: '#fff', tag: '#ffd27a' },
  hints: [['↑↓', '選擇'], ['Enter', '進入']],   // [[cap, what]] shown with a mouse, never to fingers; [] for none
  label: '模式',                                // what a screen reader calls the list
  selected: null,                               // id of the item chosen at first, the first one shown otherwise
  open: null,                                   // id of the group open at first; the one `selected` lies in, or the first, otherwise
  keyboard: true,                               // listens on the window itself; false when the game hands its keys to key(e)
};

const CSS = `
.pm-modes{display:flex;flex-direction:column;align-items:flex-start;gap:8px;box-sizing:border-box;min-width:0;min-height:0;width:100%;height:100%;
color:var(--pm-text);font:900 28px/1.15 system-ui,sans-serif;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
.pm-modes .pm-modes-list{display:flex;flex-direction:column;align-items:flex-start;gap:2px;flex:0 1 auto;min-height:0;width:100%;
overflow:hidden auto;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:thin;scroll-padding:2px 0}
.pm-modes .pm-mode{position:relative;isolation:isolate;flex:none;display:flex;align-items:center;justify-content:flex-start;gap:.5em;box-sizing:border-box;max-width:100%;
min-height:44px;margin:0;padding:.16em 1.1em .22em .55em;border:0;border-radius:0;background:none;color:var(--pm-text);font:inherit;letter-spacing:.08em;text-align:left;
text-shadow:0 0 3px #000,0 2px 6px #000;cursor:pointer;touch-action:manipulation}
.pm-modes .pm-mode[hidden]{display:none}
.pm-modes .pm-mode::before,.pm-modes .pm-mode::after{content:'';position:absolute;z-index:-1;left:0;right:0;opacity:0}
.pm-modes .pm-mode::before{top:0;bottom:5px;background:var(--pm-accent);clip-path:polygon(0 0,100% 0,calc(100% - .6em) 100%,0 100%)}
.pm-modes .pm-mode::after{bottom:0;height:3px;right:.6em;background:var(--pm-accent-text)}
.pm-modes .pm-mode[aria-current=true]{color:var(--pm-accent-text);text-shadow:none}
.pm-modes .pm-mode[aria-current=true]::before,.pm-modes .pm-mode[aria-current=true]::after{opacity:1}
.pm-modes .pm-mode:focus-visible{outline:2px solid var(--pm-text);outline-offset:-2px}
.pm-modes .pm-mode-label{white-space:nowrap}
.pm-modes .pm-mode-sub{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--pm-tag);font-size:max(13px,.46em);font-weight:700;letter-spacing:.05em}
.pm-modes .pm-mode[aria-current=true] .pm-mode-sub{color:var(--pm-accent-text)}
.pm-modes .pm-mode-in{margin-left:1em;font-size:.82em}
.pm-modes .pm-mode-mark{flex:none;width:0;height:0;border:.26em solid transparent;border-left:.36em solid currentColor;border-right:0}
.pm-modes .pm-mode[aria-expanded=true] .pm-mode-mark{transform:rotate(90deg)}
.pm-modes-foot{flex:none;box-sizing:border-box;margin-top:auto;max-width:100%;font-weight:400;font-size:14px;line-height:1.4}
.pm-modes-foot:empty{display:none}
.pm-modes-keys{flex:none;display:flex;flex-wrap:wrap;gap:4px 14px;font-weight:400;font-size:13px;line-height:1.4;text-shadow:0 0 3px #000,0 1px 4px #000}
.pm-modes-keys[hidden]{display:none}
.pm-modes-keys:first-child,.pm-modes-list+.pm-modes-keys{margin-top:auto}
.pm-modes-keys kbd{display:inline-block;min-width:24px;margin-right:6px;padding:0 6px;border-radius:5px;background:var(--pm-text);color:#111;font:700 12px/20px system-ui,sans-serif;text-align:center;text-shadow:none}
`;

const read = v => typeof v === 'function' ? v() : v;

/** The id `step` places from `id` among `ids`, round the ends; the first when `id` is not there. */
function nextMode(ids, id, step) {
  if (!ids.length) return null;
  const at = ids.indexOf(id);
  return ids[at < 0 ? 0 : ((at + step) % ids.length + ids.length) % ids.length];
}

/**
 * @param {object} opts  MODE_LIST_DEFAULTS plus:
 *   items     [item] or () => [item], in the order shown
 *             item: {id, label, sub (a few small words after it), hidden, stat (data-stat), data: {name: value}, onPick(item),
 *                    color (its block when chosen, instead of colors.accent)}
 *             group: {id, label, items: [item]}, and the rest of an item. Picking it opens it and closes the one that was open.
 *                    One level deep; ids are unique over all groups; a group with nothing to show is not shown
 *   parent    where it goes (document.body); it fills that box. Its font-size sets the size of the words
 *   footer    a node of the game's for the slot under the list (or fill `footer` of what comes back)
 *   onSelect(id)
 * @returns {{element, footer, selected, open, select(id), toggle(id), key(event), update(next), refresh(), destroy()}}
 */
function createModeList(opts = {}) {
  let o = { ...MODE_LIST_DEFAULTS, ...opts, colors: { ...MODE_LIST_DEFAULTS.colors, ...opts.colors } };
  const doc = o.document || document, win = doc.defaultView;
  const make = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const style = make('style', '', CSS), root = make('div', 'pm-modes'), list = make('div', 'pm-modes-list'), footer = make('div', 'pm-modes-foot'), keys = make('div', 'pm-modes-keys');
  list.setAttribute('role', 'group');
  if (o.footer) footer.append(o.footer);
  root.append(list, footer, keys);
  doc.head.append(style); (o.parent || doc.body).append(root);

  const rows = new Map();   // id -> {button, label, sub, mark, item, group (the id of its own), data}
  let chosen = o.selected, open = o.open, settled = false, fingers = !!win.matchMedia?.('(pointer:coarse)').matches;
  const shown = () => [...rows.keys()].filter(id => !rows.get(id).button.hidden);
  const isGroup = item => Array.isArray(item?.items);

  // inside the list only: scrollIntoView would move the page of the game as well
  function reveal(id = chosen) {
    const b = rows.get(id)?.button;
    if (!b || b.hidden) return;
    const top = b.offsetTop - list.offsetTop, bottom = top + b.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }
  function mark() { for (const [id, row] of rows) row.button.setAttribute('aria-current', String(id === chosen)); }
  function select(id) {
    const r = rows.get(id);
    if (id === chosen || !r || r.item.hidden) return;
    // one of a group that is closed: the group opens
    if (r.group != null && r.group !== open) { if (rows.get(r.group).item.hidden) return; open = r.group; fold(); }
    if (r.button.hidden) return;
    chosen = id; mark(); reveal(); o.onSelect?.(id);
  }
  /** Which rows are seen, and which way the marks point */
  function fold() {
    for (const [id, r] of rows) {
      const group = isGroup(r.item), own = rows.get(r.group);
      r.button.hidden = !!r.item.hidden || (group ? !r.item.items.some(i => i && !i.hidden) : !!own && (r.group !== open || !!own.item.hidden));
      if (group) r.button.setAttribute('aria-expanded', String(id === open)); else r.button.removeAttribute('aria-expanded');
    }
  }
  function toggle(id) {
    if (!isGroup(rows.get(id)?.item)) return;
    const from = rows.get(chosen);
    open = open === id ? null : id; fold();
    // what was chosen has been folded away: its group is chosen instead
    if (from?.button.hidden) { chosen = from.group; o.onSelect?.(chosen); }
    mark();
    // as much of the group as fits, its own row first of all
    if (open === id) reveal(rows.get(id).item.items.filter(i => i && !i.hidden).pop()?.id);
    reveal(id);
  }

  function row(id) {
    const button = make('button', 'pm-mode'), label = make('span', 'pm-mode-label'), sub = make('span', 'pm-mode-sub'), mark = make('span', 'pm-mode-mark'), r = { button, label, sub, mark, item: null, group: null, data: [] };
    button.type = 'button'; button.append(label, mark, sub);
    // only a mouse that moves: a row scrolled under a still mouse by the keys must not take the choice back
    button.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') select(id); });
    button.addEventListener('focus', () => select(id));
    button.addEventListener('click', () => { select(id); toggle(id); r.item.onPick?.(r.item); });
    return r;
  }

  // buttons are kept by id, so one being pressed is not swapped away under the finger
  function draw() {
    for (const [name, value] of Object.entries(o.colors)) root.style.setProperty('--pm-' + name.replace(/[A-Z]/g, c => '-' + c.toLowerCase()), value);
    list.setAttribute('aria-label', o.label);
    const flat = (read(o.items) || []).filter(Boolean).flatMap(item => isGroup(item) ? [[item], ...item.items.filter(Boolean).map(i => [i, item.id])] : [[item]]);
    const items = flat.map(([item]) => item), next = new Map(items.map(item => [item.id, rows.get(item.id) || row(item.id)]));
    for (const [id, r] of rows) if (!next.has(id)) r.button.remove();
    rows.clear();
    let at = list.firstChild;
    for (const [item, group = null] of flat) {
      const r = next.get(item.id), b = r.button;
      rows.set(item.id, r); r.item = item; r.group = group;
      b.classList.toggle('pm-mode-in', group != null); r.mark.hidden = !isGroup(item); r.mark.style.display = r.mark.hidden ? 'none' : '';
      if (item.color) b.style.setProperty('--pm-accent', item.color); else b.style.removeProperty('--pm-accent');
      r.label.textContent = item.label; r.sub.textContent = item.sub || ''; r.sub.hidden = !item.sub;
      if (item.stat) b.dataset.stat = item.stat; else delete b.dataset.stat;
      for (const name of r.data) b.removeAttribute('data-' + name);
      r.data = Object.keys(item.data || {});
      for (const name of r.data) b.setAttribute('data-' + name, item.data[name]);
      if (b === at) at = at.nextSibling; else list.insertBefore(b, at);
    }
    if (!settled && items.length) {
      settled = true;
      open ??= rows.get(chosen)?.group ?? items.find(isGroup)?.id ?? null;
    }
    fold();
    const ids = shown();
    // the chosen one went away or is hidden: back to the wanted one, or the first
    if (!ids.includes(chosen)) chosen = [rows.get(chosen)?.group, o.selected].find(id => ids.includes(id)) ?? ids[0] ?? null;
    mark();
    const hints = read(o.hints) || [];
    keys.hidden = fingers || !hints.length;
    keys.replaceChildren(...hints.map(([cap, what]) => { const s = make('span'); s.append(make('kbd', '', cap), what); return s; }));
    reveal();
  }

  /** Up and down move, Enter goes in. True when the key was the list's. */
  function key(e) {
    const t = e.target, own = list.contains(t), free = !t || t === doc.body || t === doc.documentElement;
    if (!(own || free) || e.altKey || e.ctrlKey || e.metaKey) return false;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      select(nextMode(shown(), chosen, e.key === 'ArrowUp' ? -1 : 1));
      rows.get(chosen)?.button.focus({ preventScroll: true });
      return true;
    }
    if (e.key !== 'Enter' || e.repeat || !chosen) return false;
    if (own) return true;   // the focused button is pressed by the browser
    e.preventDefault(); rows.get(chosen).button.click();
    return true;
  }
  const onKey = e => { if (root.isConnected && root.getClientRects().length) key(e); };
  if (o.keyboard) win.addEventListener('keydown', onKey);
  // a touch on a computer with a touch screen hides the key caps
  root.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' && !fingers) { fingers = true; keys.hidden = true; } }, { capture: true, passive: true });
  const watch = win.ResizeObserver ? new win.ResizeObserver(() => reveal()) : null;
  watch?.observe(list);
  draw();

  return {
    element: root,
    footer,
    get selected() { return chosen; },
    /** The id of the group that is open, or null. */
    get open() { return open; },
    select, toggle, key,
    /** Change any of the options; drawn again at once. */
    update(next) { o = { ...o, ...next, colors: { ...o.colors, ...next?.colors } }; draw(); },
    /** Something a label comes from has changed. */
    refresh: draw,
    destroy() { win.removeEventListener('keydown', onKey); watch?.disconnect(); root.remove(); style.remove(); },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { MODE_LIST_DEFAULTS, nextMode, createModeList });
P.parts.modelist = '0.62.0';
})();
