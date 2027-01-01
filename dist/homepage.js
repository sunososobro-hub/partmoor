/* partmoor 0.60.0 homepage | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* The home page of a game as a template: one layout (plain data, it can lie in a JSON file) says what is on it, in what order and in
 * which words; what is not in the layout is not on the page. The picture behind, the title at the top left, a line under it, the list of the
 * modes (createModeList, handed in), what lies under the list, and the corners. A mode names what it does by a code name, and the game hands
 * in what each code name does: adding, moving, renaming and hiding a mode changes the layout alone.
 * DOM only. It fills the box the game puts it in, on a computer and on a phone held either way. */

const HOME_PAGE_DEFAULTS = {
  colors: { accent: '#c8372d', accentText: '#fff', text: '#fff', tag: '#ffd27a', shade: 'rgba(0,0,0,.68)', panel: 'rgba(30,32,36,.86)', edge: '#888', badge: '#d9621e' },
  titleShape: .667,        // height of the title's box as a share of its width
  keyboard: true,          // false when the game hands its keys to key(e)
};

const CSS = `
.pm-home{--pm-w:var(--pm-vw,1vw);--pm-h:var(--pm-vh,1vh);--pm-in-t:var(--pm-safe-top,env(safe-area-inset-top,0px));--pm-in-r:var(--pm-safe-right,env(safe-area-inset-right,0px));
--pm-in-b:var(--pm-safe-bottom,env(safe-area-inset-bottom,0px));--pm-in-l:var(--pm-safe-left,env(safe-area-inset-left,0px));
--pm-sign:min(calc(32*var(--pm-w)),calc(52*var(--pm-h)));
--pm-sign-top:calc(max(8px,4*var(--pm-h)) + var(--pm-in-t));--pm-dark:clamp(230px,calc(26*var(--pm-w)),340px);
position:absolute;inset:0;overflow:hidden;-webkit-user-select:none;user-select:none}
.pm-home [hidden]{display:none}
.pm-home-art{position:absolute;inset:0}
.pm-home-art img{display:block;width:100%;height:100%;object-fit:cover;object-position:var(--pm-art-at,50% 50%)}
.pm-home-shade{position:absolute;inset:0;background:linear-gradient(90deg,var(--pm-shade) calc(3% + var(--pm-in-l) + var(--pm-dark)),
transparent calc(3% + var(--pm-in-l) + var(--pm-dark) + 16*var(--pm-w)))}
.pm-home-title{position:absolute;left:calc(3% + var(--pm-in-l));top:var(--pm-sign-top);width:var(--pm-sign);
height:calc(var(--pm-sign)*var(--pm-title-shape));pointer-events:none}
.pm-home-title .pm-home-slot{width:100%;height:100%}
.pm-home-title h1{margin:0;color:var(--pm-text);font-weight:900;font-size:calc(var(--pm-sign)*.2);line-height:1.15;text-shadow:0 0 3px #000,0 2px 6px #000}
.pm-home-column{position:absolute;top:0;bottom:0;left:calc(3% + var(--pm-in-l) - 8px);box-sizing:border-box;display:flex;flex-direction:column;align-items:flex-start;
width:calc(clamp(270px,calc(40*var(--pm-w)),440px) + 16px);
padding:calc(var(--pm-sign-top) + var(--pm-sign)*var(--pm-title-shape) + 1*var(--pm-h)) 8px calc(8px + var(--pm-in-b))}
.pm-home-line{margin:0 0 8px;padding-left:14px;color:var(--pm-text);font-size:16px;font-weight:bold;text-shadow:0 0 3px #000,0 2px 6px #000}
.pm-home-line.pm-home-upright{display:none}
.pm-home-modes{flex:1 1 0;width:100%;min-height:0}
.pm-home-modes .pm-modes{font-size:clamp(22px,calc(4.6*var(--pm-h)),40px)}
.pm-home-foot{display:flex;flex-direction:column;gap:2px}
.pm-home-corner{position:absolute;display:flex;flex-direction:column;gap:8px;pointer-events:none}
.pm-home-top-right{top:calc(10px + var(--pm-in-t));right:calc(10px + var(--pm-in-r));align-items:flex-end}
.pm-home-bottom-right{bottom:calc(4px + var(--pm-in-b));right:calc(10px + var(--pm-in-r));align-items:flex-end}
.pm-home-bottom{bottom:calc(4px + var(--pm-in-b));left:50%;transform:translateX(-50%);align-items:center}
.pm-home-corner a,.pm-home-corner .pm-home-slot{pointer-events:auto}
.pm-home-link{display:flex;align-items:center;box-sizing:border-box;min-height:44px;padding:0 16px;border:1px solid var(--pm-edge);border-radius:4px;background:var(--pm-panel);
color:var(--pm-text);font-size:15px;font-weight:bold;text-decoration:none;touch-action:manipulation}
.pm-home-link:hover,.pm-home-link:focus-visible{border-color:var(--pm-text)}
.pm-home-badge{display:flex;flex-direction:column;align-items:center;justify-content:center;box-sizing:border-box;min-width:34px;height:34px;border:2px solid #fff;border-radius:5px;
background:var(--pm-badge);color:#fff;font-size:12px;font-weight:900;line-height:1}
.pm-home-badge b{font-size:15px}
.pm-home-note{font-size:11px;white-space:nowrap;text-shadow:0 0 2px #000,0 0 4px #000,0 1px 6px #000}
@media (max-height:460px){
.pm-home{--pm-sign:min(calc(20*var(--pm-w)),calc(28*var(--pm-h)));--pm-sign-top:calc(2px + var(--pm-in-t))}
.pm-home-column{padding-top:calc(var(--pm-sign-top) + var(--pm-sign)*var(--pm-title-shape));padding-bottom:calc(2px + var(--pm-in-b))}
.pm-home-modes .pm-modes{gap:2px}
.pm-home-foot{flex-direction:row-reverse;align-items:center;justify-content:flex-end;gap:12px}
}
@media (orientation:portrait){
.pm-home{--pm-sign:min(calc(72*var(--pm-w)),calc(30*var(--pm-h)));--pm-sign-top:calc(2*var(--pm-h) + var(--pm-in-t))}
.pm-home-art{top:calc(22*var(--pm-h));bottom:auto;height:calc(50*var(--pm-h));
-webkit-mask-image:linear-gradient(transparent,#000 8%,#000 86%,transparent);mask-image:linear-gradient(transparent,#000 8%,#000 86%,transparent)}
.pm-home-art img{object-position:var(--pm-art-upright,var(--pm-art-at,50% 50%))}
.pm-home-shade{background:linear-gradient(transparent 36%,var(--pm-shade) 48%)}
.pm-home-column{width:min(340px,calc(96*var(--pm-w)));padding-bottom:calc(24px + var(--pm-in-b))}
.pm-home-modes{display:flex;flex:0 1 auto;flex-direction:column;margin-top:auto}
.pm-home-modes .pm-modes{flex:0 1 auto;height:auto;min-height:0;font-size:clamp(22px,calc(3.4*var(--pm-h)),34px)}
.pm-home-line,.pm-home-line.pm-home-upright{display:block;margin-top:auto}
.pm-home-line[hidden]{display:none}
.pm-home-line:not([hidden])+.pm-home-modes{margin-top:0}
}
`;
const CORNERS = ['top-right', 'bottom-right', 'bottom'];

/**
 * The modes of a layout with what they do put in, for createModeList.
 * @param {object[]} modes   [{id, label, sub, color, stat, hidden, action}] in the order shown, or groups {id, label, items: [the same]}
 * @param {object} actions   code name -> what it does, or {onPick, hidden, sub}: what only the running game knows. `hidden` of either side hides;
 *                           `sub` of the game replaces that of the layout unless it is left out. The code name is `action`, or else `id`
 * A mode with a code name the game does not know is left out, and the console says so.
 */
function homeModes(modes, actions = {}) {
  return (modes || []).filter(Boolean).flatMap(mode => {
    if (Array.isArray(mode.items)) return [{ ...mode, items: homeModes(mode.items, actions) }];
    const name = mode.action ?? mode.id, known = Object.prototype.hasOwnProperty.call(actions, name) ? actions[name] : null;
    if (!known) { if (!mode.hidden) console.warn(`home page: nothing is called "${name}", so it is not shown`); return []; }
    const does = typeof known === 'function' ? { onPick: known } : known;
    return [{ ...mode, sub: does.sub ?? mode.sub, hidden: !!(mode.hidden || does.hidden), onPick: does.onPick }];
  });
}

/**
 * @param {object} opts  HOME_PAGE_DEFAULTS plus:
 *   parent    where it goes (document.body); it fills that box, which has a position
 *   list      Partmoor.createModeList, when the layout has modes
 *   layout    {background: {image (an address), at, upright (object-position, held either way)}, title, tagline: text or {text, only: 'upright'},
 *             modes (see homeModes), selected, open, hints (see createModeList), foot: [piece], corners: {'top-right' | 'bottom-right' | 'bottom': [piece]},
 *             colors, titleShape}
 *             title: text, or a piece. piece: {text} small words; {text, href, stat} a button that leads there; {badge: ['12', '+'], label} a small
 *             sign, big from its second part on; {node: name} a box the game fills (see slot)
 *   actions   what the modes do, see homeModes
 * @returns {{element, modes, slot(name), key(event), update({layout, actions}), destroy()}}   modes: what createModeList gave, null without modes
 */
function createHomePage(opts = {}) {
  let o = { ...HOME_PAGE_DEFAULTS, ...opts };
  const doc = o.document || document;
  const make = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const style = make('style', '', CSS), root = make('div', 'pm-home'), art = make('div', 'pm-home-art'), image = make('img'), shade = make('div', 'pm-home-shade');
  const title = make('div', 'pm-home-title'), column = make('div', 'pm-home-column'), line = make('p', 'pm-home-line'), box = make('div', 'pm-home-modes'), foot = make('div', 'pm-home-foot');
  const corners = Object.fromEntries(CORNERS.map(at => [at, make('div', `pm-home-corner pm-home-${at}`)]));
  image.alt = ''; image.draggable = false; art.append(image); column.append(line, box);
  root.append(art, shade, title, column, ...Object.values(corners));
  doc.head.append(style); (o.parent || doc.body).append(root);

  const slots = new Map(), drawn = new Map();   // name -> the game's box; box -> what lies in it, as text
  let modes = null;
  /** The box of {node: name}: the same one for as long as the page is there, so what the game put in stays */
  function slot(name) {
    if (!slots.has(name)) slots.set(name, make('div', 'pm-home-slot'));
    return slots.get(name);
  }
  function piece(p) {
    if (p.node) return slot(p.node);
    if (p.badge) {
      const [first, ...rest] = [].concat(p.badge), e = make('span', 'pm-home-badge', first);
      if (rest.length) e.append(make('b', '', rest.join('')));
      if (p.label) { e.setAttribute('role', 'img'); e.setAttribute('aria-label', p.label); }
      return e;
    }
    const e = make(p.href ? 'a' : 'span', p.href ? 'pm-home-link' : 'pm-home-note', p.text);
    if (p.href) e.href = p.href;
    if (p.stat) e.dataset.stat = p.stat;
    return e;
  }
  // drawn again only when it changed: a link being pressed is not swapped away under the finger
  function fill(into, pieces) {
    const list = (pieces || []).filter(Boolean), now = JSON.stringify(list);
    into.hidden = !list.length;
    if (drawn.get(into) === now) return;
    drawn.set(into, now); into.replaceChildren(...list.map(piece));
  }

  function draw() {
    const l = o.layout || {}, colors = { ...HOME_PAGE_DEFAULTS.colors, ...o.colors, ...l.colors }, back = l.background;
    for (const name of ['text', 'shade', 'panel', 'edge', 'badge']) root.style.setProperty('--pm-' + name, colors[name]);
    root.style.setProperty('--pm-title-shape', l.titleShape ?? o.titleShape);
    for (const [name, at] of [['--pm-art-at', back?.at], ['--pm-art-upright', back?.upright]]) if (at) root.style.setProperty(name, at); else root.style.removeProperty(name);
    image.hidden = !back?.image;
    if (back?.image && image.getAttribute('src') !== back.image) image.src = back.image;
    title.hidden = !l.title;
    if (typeof l.title === 'string') { if (drawn.get(title) !== l.title) { drawn.set(title, l.title); title.replaceChildren(make('h1', '', l.title)); } } else if (l.title) fill(title, [l.title]);
    const words = typeof l.tagline === 'string' ? { text: l.tagline } : l.tagline;
    line.hidden = !words?.text; line.textContent = words?.text ?? ''; line.classList.toggle('pm-home-upright', words?.only === 'upright');
    column.hidden = !l.modes && !words?.text && !l.foot?.length; shade.hidden = column.hidden; box.hidden = !l.modes;
    if (l.modes) {
      const now = { items: homeModes(l.modes, o.actions), selected: l.selected ?? null, colors: { accent: colors.accent, accentText: colors.accentText, text: colors.text, tag: colors.tag }, ...(l.hints && { hints: l.hints }) };
      if (modes) modes.update(now); else {
        if (typeof o.list !== 'function') throw new Error('createHomePage: hand in list (Partmoor.createModeList of `modelist`)');
        modes = o.list({ ...now, document: doc, parent: box, open: l.open ?? null, keyboard: o.keyboard });
      }
    }
    fill(foot, l.foot);
    const under = modes && l.modes ? modes.footer : column;
    if (foot.parentNode !== under) under.append(foot);
    for (const at of CORNERS) fill(corners[at], l.corners?.[at]);
  }
  draw();

  return {
    element: root,
    get modes() { return modes; },
    slot,
    /** Up, down and Enter, when the game holds the keys itself (keyboard: false). True when the key was the list's. */
    key: e => !!modes && !box.hidden && modes.key(e),
    /** Change the layout or the actions; drawn again at once. */
    update(next) { o = { ...o, ...next }; draw(); },
    destroy() { modes?.destroy(); root.remove(); style.remove(); },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { HOME_PAGE_DEFAULTS, homeModes, createHomePage });
P.parts.homepage = '0.60.0';
})();
