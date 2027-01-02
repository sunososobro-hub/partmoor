/* The home page of a game as a template: one layout (plain data, it can lie in a JSON file) says what is on it, in what order and in
 * which words; what is not in the layout is not on the page. The picture behind, the title at the top left, a line under it, the list of the
 * modes (createModeList, handed in), what lies under the list, and the corners. A mode names what it does by a code name, and the game hands
 * in what each code name does: adding, moving, renaming and hiding a mode changes the layout alone.
 * DOM only. It fills the box the game puts it in, on a computer and on a phone held either way. */

export const HOME_PAGE_DEFAULTS = {
  colors: { accent: '#c8372d', accentText: '#fff', text: '#fff', tag: '#ffd27a', shade: 'rgba(0,0,0,.68)', panel: 'rgba(30,32,36,.86)', edge: '#888', badge: '#d9621e' },
  titleShape: .667,        // height of the title's box as a share of its width
  keyboard: true,          // false when the game hands its keys to key(e)
  fade: .25,               // seconds another picture takes to come up; at once for somebody who asked the system for less motion
};

const CSS = `
.pm-home{--pm-w:var(--pm-vw,1vw);--pm-h:var(--pm-vh,1vh);--pm-in-t:var(--pm-safe-top,env(safe-area-inset-top,0px));--pm-in-r:var(--pm-safe-right,env(safe-area-inset-right,0px));
--pm-in-b:var(--pm-safe-bottom,env(safe-area-inset-bottom,0px));--pm-in-l:var(--pm-safe-left,env(safe-area-inset-left,0px));
--pm-sign:min(calc(32*var(--pm-w)),calc(52*var(--pm-h)));
--pm-sign-top:calc(max(8px,4*var(--pm-h)) + var(--pm-in-t));--pm-dark:clamp(230px,calc(26*var(--pm-w)),340px);
position:absolute;inset:0;overflow:hidden;-webkit-user-select:none;user-select:none}
.pm-home [hidden]{display:none}
.pm-home-art{position:absolute;inset:0}
.pm-home-art img{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:cover;object-position:var(--pm-art-at,50% 50%)}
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
export function homeModes(modes, actions = {}) {
  return (modes || []).filter(Boolean).flatMap(mode => {
    if (Array.isArray(mode.items)) return [{ ...mode, items: homeModes(mode.items, actions) }];
    const name = mode.action ?? mode.id, known = Object.prototype.hasOwnProperty.call(actions, name) ? actions[name] : null;
    if (!known) { if (!mode.hidden) console.warn(`home page: nothing is called "${name}", so it is not shown`); return []; }
    const does = typeof known === 'function' ? { onPick: known } : known;
    return [{ ...mode, sub: does.sub ?? mode.sub, hidden: !!(mode.hidden || does.hidden), onPick: does.onPick }];
  });
}

/**
 * The picture behind the page while the row `id` is the chosen one: its own, or else that of its group, or else that of the page.
 * @param {object[]} modes  as in the layout, each of them, group or not, perhaps with a `background` of its own
 * @param {object} page     the `background` of the layout
 * @returns {object|'keep'|null}  a background; 'keep' when the row says that whatever is there stays; null for none
 */
export function homePicture(modes, page, id) {
  const own = b => b === 'keep' || b?.image?.length ? b : null;
  for (const mode of (modes || []).filter(Boolean)) {
    const row = mode.id === id ? mode : Array.isArray(mode.items) ? mode.items.find(i => i && i.id === id) : null;
    if (row) return own(row.background) ?? own(mode.background) ?? own(page);
  }
  return own(page);
}

/**
 * @param {object} opts  HOME_PAGE_DEFAULTS plus:
 *   parent    where it goes (document.body); it fills that box, which has a position
 *   list      Partmoor.createModeList, when the layout has modes
 *   layout    {background: {image (an address, or several: the next is tried when one cannot be had), at, upright (object-position, held
 *             either way)}, title, tagline: text or {text, only: 'upright'},
 *             modes (see homeModes), selected, open, hints (see createModeList), foot: [piece], corners: {'top-right' | 'bottom-right' | 'bottom': [piece]},
 *             colors, titleShape}
 *             a mode and a group may have a `background` like that of the page: it lies behind while that row is the chosen one (see homePicture).
 *             background: 'keep' leaves the picture that is there. One comes up once it is loaded, the one before stays until then; the pictures
 *             of rows that are shown are fetched ahead, when the first one is there and the page has nothing to do
 *             title: text, or a piece. piece: {text} small words; {text, href, stat} a button that leads there; {badge: ['12', '+'], label} a small
 *             sign, big from its second part on; {node: name} a box the game fills (see slot)
 *   actions   what the modes do, see homeModes
 * @returns {{element, modes, slot(name), key(event), update({layout, actions}), destroy()}}   modes: what createModeList gave, null without modes
 */
export function createHomePage(opts = {}) {
  let o = { ...HOME_PAGE_DEFAULTS, ...opts };
  const doc = o.document || document, win = doc.defaultView;
  const make = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const style = make('style', '', CSS), root = make('div', 'pm-home'), art = make('div', 'pm-home-art'), shade = make('div', 'pm-home-shade');
  const title = make('div', 'pm-home-title'), column = make('div', 'pm-home-column'), line = make('p', 'pm-home-line'), box = make('div', 'pm-home-modes'), foot = make('div', 'pm-home-foot');
  const corners = Object.fromEntries(CORNERS.map(at => [at, make('div', `pm-home-corner pm-home-${at}`)]));
  column.append(line, box);
  root.append(art, shade, title, column, ...Object.values(corners));
  doc.head.append(style); (o.parent || doc.body).append(root);

  const slots = new Map(), drawn = new Map();   // name -> the game's box; box -> what lies in it, as text
  let modes = null;

  const loads = new Map();   // addresses, as text -> the promise of that picture, null when it cannot be had; kept, so that it comes up at once the next time
  const tried = new Set();   // of those fetched ahead
  let image = picture(), shown = null, wanted = null;   // image: the newest on the page; shown, wanted: {key, back, page}
  let rows = [], first = false, ahead = false, gone = false;   // rows: what homeModes gave; first: a picture has come up; ahead: one is being fetched ahead
  image.hidden = true; art.append(image);
  function picture() { const e = make('img'); e.alt = ''; e.draggable = false; return e; }
  /** Loads the first of the addresses that can be had into `into`. True when one came */
  async function load(into, addresses) {
    for (const address of addresses) {
      if (await new Promise(done => { into.onload = () => done(true); into.onerror = () => done(false); if (into.getAttribute('src') !== address) into.src = address; else if (into.complete) done(into.naturalWidth > 0); })) return true;
    }
    return false;
  }
  const textOf = back => [].concat(back.image).join('\n');
  function fetched(back) {
    const key = textOf(back);
    if (!loads.has(key)) {
      const e = picture();
      loads.set(key, load(e, [].concat(back.image)).then(ok => { if (!ok) loads.delete(key); return ok ? e : null; }));
    }
    return loads.get(key);
  }
  // that of the page is placed by the page itself
  function aim(e, { back, page }) {
    for (const [name, at] of [['--pm-art-at', back.at ?? '50% 50%'], ['--pm-art-upright', back.upright ?? back.at ?? '50% 50%']]) if (page) e.style.removeProperty(name); else e.style.setProperty(name, at);
  }
  /** Puts the picture of the chosen row behind the page */
  function paint() {
    const l = o.layout || {}, own = homePicture([], l.background), back = homePicture(l.modes, l.background, modes && l.modes ? modes.selected : null);
    if (back === 'keep' && wanted && !wanted.page) return;
    const use = back === 'keep' ? own : back, next = use && { key: JSON.stringify([use.image, use.at, use.upright]), back: use, page: use === l.background };
    if (next?.key === wanted?.key) return;
    wanted = next;
    if (!next) { shown = null; image.hidden = true; art.replaceChildren(image); return; }
    if (next.key === shown?.key) return;
    // the first one, or the page's own changed by the game: straight in, and seen while it comes
    if (!shown || shown.page && next.page) {
      shown = next; image.hidden = false; aim(image, next);
      load(image, [].concat(use.image)).then(ok => { if (ok) { loads.set(textOf(use), Promise.resolve(image.cloneNode())); first = true; soon(); } });
      return;
    }
    fetched(use).then(async there => {
      if (!there) return;
      const e = there.cloneNode(); aim(e, next);
      await e.decode?.().catch(() => {});
      if (gone || wanted !== next) return;   // another row was chosen meanwhile
      art.append(e); image = e; shown = next; first = true; soon();
      // those under it go only when it is all there, so that nothing dark shines through
      const clear = () => { while (art.firstChild !== e && e.parentNode === art) art.firstChild.remove(); };
      if (o.fade > 0 && e.animate && !win.matchMedia?.('(prefers-reduced-motion:reduce)').matches) e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: o.fade * 1000, easing: 'ease-out' }).onfinish = clear; else clear();
    });
  }
  /** The pictures of the other rows that are shown, one after the other, each when the page has nothing else to do */
  function soon() {
    if (!first || ahead || gone) return;
    const seen = list => list.filter(m => !m.hidden).flatMap(m => [m.background, ...seen(m.items || [])]);
    const back = seen(rows).find(b => b?.image?.length && !tried.has(textOf(b)));
    if (!back) return;
    ahead = true; tried.add(textOf(back));
    const go = async () => { if (!gone) await fetched(back); ahead = false; soon(); };
    if (win.requestIdleCallback) win.requestIdleCallback(go); else win.setTimeout(go, 200);
  }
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
    title.hidden = !l.title;
    if (typeof l.title === 'string') { if (drawn.get(title) !== l.title) { drawn.set(title, l.title); title.replaceChildren(make('h1', '', l.title)); } } else if (l.title) fill(title, [l.title]);
    const words = typeof l.tagline === 'string' ? { text: l.tagline } : l.tagline;
    line.hidden = !words?.text; line.textContent = words?.text ?? ''; line.classList.toggle('pm-home-upright', words?.only === 'upright');
    column.hidden = !l.modes && !words?.text && !l.foot?.length; shade.hidden = column.hidden; box.hidden = !l.modes;
    rows = l.modes ? homeModes(l.modes, o.actions) : [];
    if (l.modes) {
      const now = { items: rows, selected: l.selected ?? null, colors: { accent: colors.accent, accentText: colors.accentText, text: colors.text, tag: colors.tag }, ...(l.hints && { hints: l.hints }) };
      if (modes) modes.update(now); else {
        if (typeof o.list !== 'function') throw new Error('createHomePage: hand in list (Partmoor.createModeList of `modelist`)');
        modes = o.list({ ...now, document: doc, parent: box, open: l.open ?? null, keyboard: o.keyboard, onSelect: paint });
      }
    }
    paint(); soon();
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
    destroy() { gone = true; modes?.destroy(); root.remove(); style.remove(); },
  };
}
