/* partmoor 0.53.0 menu | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* The menu over a game: the picture behind goes dark and soft, a big title, one big button to go on, smaller ones under it, the picture
 * quality as a segmented switch, the keys for a computer, the rest behind 「更多」, two links at the very bottom. The game gives every
 * word, button, colour and link; hand it the game's createPause and createInput and they are held while the menu is up.
 * With `panels` a wide screen with a mouse gets three columns instead (where one is, what to do, the keys); phones never do.
 * DOM only. The layout follows its own size, not the window's, so a page that turns itself on a phone is laid out right too.
 * The look follows the menu of Abyssal Garden (MIT), see NOTICE. */

const MENU_DEFAULTS = {
  resumeLabel: '繼續', moreLabel: '更多', lessLabel: '收起',
  zIndex: 800,
  blur: 8,             // px of blur over the game behind, 0 for none (cheaper on a weak phone)
  escape: true,        // Esc closes it
  pauseReason: 'menu',
  colors: { accent: '#e8fbff', accentText: '#101418', text: '#fff', panel: 'rgba(20,22,26,.78)', shade: 'rgba(0,0,0,.6)' },
  panels: null,        // three columns on a wide screen with a mouse, see createMenu
};

// the words and sizes of `panels` that a game need not say
const PANELS = {
  minWidth: 960, minHeight: 560,
  nav: { title: '位置與導航', placesTitle: '常用地點', marks: ['北', '東', '南', '西'] },
  menu: { title: '操作與選單' },
  help: { title: '按鍵說明', buttons: { left: '左鍵', right: '右鍵', wheel: '滾輪', move: '移動' } },
};

const CSS = `
.pm-menu{position:fixed;inset:0;box-sizing:border-box;overflow:hidden auto;overscroll-behavior:contain;touch-action:pan-y;display:flex;
background:var(--pm-shade);color:var(--pm-text);font:600 16px/1.4 system-ui,sans-serif;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;
padding:var(--pm-safe-top, env(safe-area-inset-top, 0px)) var(--pm-safe-right, env(safe-area-inset-right, 0px)) var(--pm-safe-bottom, env(safe-area-inset-bottom, 0px)) var(--pm-safe-left, env(safe-area-inset-left, 0px))}
.pm-menu[hidden],.pm-menu [hidden]{display:none!important}
.pm-menu *{box-sizing:border-box}
.pm-box{margin:auto;width:100%;max-width:380px;padding:16px;display:flex;flex-direction:column;gap:12px}
.pm-col{display:flex;flex-direction:column;gap:12px;min-width:0}
.pm-menu.pm-wide .pm-box{max-width:720px;flex-direction:row;align-items:flex-start;gap:20px}
.pm-menu.pm-wide .pm-col{flex:1 1 0}
.pm-title{margin:0;text-align:center;font-size:40px;line-height:1.15;font-weight:900;letter-spacing:.08em;text-shadow:0 2px 14px rgba(0,0,0,.8);overflow-wrap:anywhere}
.pm-sub{margin:-6px 0 0;text-align:center;font-weight:400;font-size:14px;opacity:.8}
.pm-menu button,.pm-menu a.pm-item,.pm-menu a.pm-link{flex:none;display:flex;align-items:center;justify-content:center;gap:8px;min-width:0;min-height:48px;margin:0;padding:6px 14px;
border:1px solid rgba(255,255,255,.18);border-radius:10px;background:var(--pm-panel);color:var(--pm-text);font:inherit;text-align:center;text-decoration:none;cursor:pointer;touch-action:manipulation}
.pm-menu button:hover,.pm-menu a.pm-item:hover,.pm-menu a.pm-link:hover{border-color:var(--pm-text)}
.pm-menu :focus-visible{outline:3px solid var(--pm-text);outline-offset:2px}
.pm-menu button.pm-resume{min-height:64px;border:0;background:var(--pm-accent);color:var(--pm-accent-text);font-size:24px;font-weight:900;letter-spacing:.2em;box-shadow:inset 0 -3px rgba(0,0,0,.2),0 4px 16px rgba(0,0,0,.5)}
.pm-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.pm-grid:empty{display:none}
.pm-grid>.pm-node,.pm-grid>.pm-item:last-child:nth-child(odd){grid-column:1/-1}
.pm-node{min-width:0;border-radius:10px;background:var(--pm-panel)}
.pm-seg{display:flex;flex-wrap:wrap;align-items:center;gap:4px;padding:4px;border-radius:12px;background:var(--pm-panel)}
.pm-seg>span{padding:0 8px;font-size:14px;opacity:.8}
.pm-menu .pm-seg button{flex:1 0 auto;min-height:40px;padding:4px 8px;border:0;background:none}
.pm-menu .pm-seg button[aria-checked=true]{background:var(--pm-accent);color:var(--pm-accent-text)}
.pm-keys{display:flex;flex-wrap:wrap;justify-content:center;gap:6px 14px;margin:0;padding:10px;border-radius:10px;background:var(--pm-panel);font-weight:400;font-size:13px}
.pm-keys kbd{display:inline-block;min-width:24px;margin-right:6px;padding:0 6px;border-radius:5px;background:var(--pm-accent);color:var(--pm-accent-text);font:700 12px/20px system-ui,sans-serif;text-align:center;box-shadow:inset 0 -2px rgba(0,0,0,.25)}
.pm-menu.pm-touch .pm-keys{display:none}
.pm-bottom{border-top:1px solid rgba(255,255,255,.25);padding-top:8px}
.pm-links{display:flex;justify-content:center;gap:10px}
.pm-menu a.pm-link{flex:1 1 0;max-width:180px;min-height:44px;font-size:14px}
.pm-menu a.pm-link svg{width:18px;height:18px;fill:currentColor}
.pm-menu.pm-desk .pm-box{max-width:1180px;padding:20px 24px;gap:14px}
.pm-desk .pm-head,.pm-desk .pm-foot{display:flex;flex-direction:column;gap:8px}
.pm-desk .pm-cols{display:flex;justify-content:center;align-items:stretch;gap:16px}
.pm-desk .pm-panel{flex:1 1 0;max-width:380px;min-width:0;display:flex;flex-direction:column;gap:8px;padding:14px;border:1px solid rgba(255,255,255,.14);border-radius:14px;background:var(--pm-panel)}
.pm-desk .pm-panel:only-child{flex-basis:380px}
.pm-menu h3{display:flex;align-items:center;gap:8px;margin:0;font-size:13px;letter-spacing:.2em;font-weight:700}
.pm-menu h3::before{content:'';width:4px;height:14px;border-radius:2px;background:var(--pm-accent)}
.pm-menu.pm-desk button,.pm-menu.pm-desk a.pm-item{min-height:44px}
.pm-menu.pm-desk button.pm-resume{min-height:60px;font-size:22px}
.pm-menu.pm-desk button.pm-resume kbd{padding:0 8px;border:1px solid currentColor;border-radius:5px;font:700 12px/20px system-ui,sans-serif;letter-spacing:0;opacity:.85}
.pm-menu.pm-desk .pm-foot .pm-links a.pm-link{min-height:36px}
.pm-desk .pm-foot{flex-direction:row;flex-wrap:wrap;align-items:center;justify-content:space-between;border-top:1px solid rgba(255,255,255,.2);padding-top:12px}
.pm-desk .pm-foot .pm-seg{flex:1 1 420px;max-width:640px}
.pm-desk .pm-foot .pm-links{flex:0 1 auto;margin-left:auto}
.pm-menu .pm-seg>span.pm-now{margin-left:4px}
.pm-menu.pm-desk .pm-keys{display:flex;flex-direction:column;flex-wrap:nowrap;justify-content:flex-start;gap:6px;padding:0;background:none;font-size:14px}
.pm-desk .pm-keys>span{display:flex;align-items:center;gap:8px}
.pm-desk .pm-keys kbd{min-width:52px;margin:0}
.pm-desk .pm-keys svg{flex:none;width:52px;height:26px}
.pm-compass{display:flex;flex-direction:column;align-items:center;gap:4px;font-size:14px}
.pm-dial{position:relative;width:92px;height:92px;border:2px solid rgba(255,255,255,.35);border-radius:50%}
.pm-dial::after{content:'';position:absolute;left:50%;top:50%;margin:-26px 0 0 -7px;border:7px solid transparent;border-top:0;border-bottom:26px solid var(--pm-accent)}
.pm-rose{position:absolute;inset:0}
.pm-rose span{position:absolute;inset:3px 0 0;text-align:center;font-size:12px;transform-origin:50% calc(50% - 1.5px);pointer-events:none}
.pm-rose i{display:inline-block;font-style:normal;line-height:1}
`;

const ICONS = {   // 16x16 paths, a link says icon: 'github' or 'heart'
  github: 'M8 0c4.42 0 8 3.58 8 8a8.01 8.01 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82a7.4 7.4 0 0 0-4 0c-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A8 8 0 0 1 0 8c0-4.42 3.58-8 8-8z',
  heart: 'M8 14.5 2 8.6C.3 6.9.3 4.2 2 2.6s4.3-1.5 6 .6c1.7-2.1 4.3-2.2 6-.6s1.7 4.3 0 6z',
};

const typing = t => !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''));
const read = v => typeof v === 'function' ? v() : v;

/**
 * @param {object} opts  MENU_DEFAULTS plus:
 *   title, subtitle      text
 *   items                [item] or () => [item]: the buttons under 「繼續」
 *   more                 [item] or () => [item]: behind 「更多」
 *   bottom               [item] or () => [item]: behind 「更多」 too, under all of `more`
 *   quality              null, or {label, options: [{value, label}], value: () => now, pick(value)},
 *                        or {label, quality: createQuality(...), levels: ['best', ...], auto: 'auto'}
 *   keys                 [[cap, what]] or a function: shown with a mouse, never to fingers
 *   links                [{label, href, icon, stat}] at the very bottom; one without href is left out
 *   colors, blur, zIndex, escape, parent
 *   pause                createPause(): holds pauseReason while the menu is up
 *   input                createInput(): switched off while the menu is up
 *   onOpen(), onClose()
 *   panels               null, or three columns on a screen at least minWidth x minHeight (960x560) with a mouse:
 *     nav: {title, compass: () => degrees or {heading, text}, marks: [N, E, S, W], items, places, placesTitle}
 *     menu: {title}      「繼續」, items, and `more` + `bottom` shown until 「收起」
 *     help: {title, mouse: [['left'|'right'|'wheel'|'move', what]] or a function, buttons: {left: name}}
 *                        under the keys. Quality and links go along the bottom; quality.applied: () => the level in use
 * items, more, bottom, nav.items and nav.places may be functions: each is called with {desk}
 * item: {label, onClick(item), href, key (a key cap for a computer), pressed, keep (true: the menu stays), stat, data: {name: value},
 *   node (your own element instead of a button: a search box, say), hidden}
 */
function createMenu(opts = {}) {
  let o = { ...MENU_DEFAULTS, ...opts, colors: { ...MENU_DEFAULTS.colors, ...opts.colors } };
  const doc = o.document || document, win = doc.defaultView;
  const make = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const style = make('style', '', CSS), root = make('div', 'pm-menu'), box = make('div', 'pm-box'), left = make('div', 'pm-col'), right = make('div', 'pm-col');
  root.hidden = true; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.tabIndex = -1;
  const title = make('h2', 'pm-title'), sub = make('p', 'pm-sub'), resume = make('button', 'pm-resume'), seg = make('div', 'pm-seg'), keys = make('p', 'pm-keys');
  const items = make('div', 'pm-grid'), moreButton = make('button', 'pm-more'), more = make('div', 'pm-grid pm-rest'), bottom = make('div', 'pm-grid pm-bottom'), links = make('div', 'pm-links');
  resume.type = moreButton.type = 'button';
  // the parts of `panels`, outside the page until the screen is wide enough
  const head = make('div', 'pm-head'), cols = make('div', 'pm-cols'), foot = make('div', 'pm-foot');
  const navPanel = make('section', 'pm-panel pm-nav'), menuPanel = make('section', 'pm-panel pm-actions'), helpPanel = make('section', 'pm-panel pm-help');
  const navHead = make('h3'), menuHead = make('h3'), helpHead = make('h3'), placesHead = make('h3');
  const compass = make('div', 'pm-compass'), navItems = make('div', 'pm-grid'), places = make('div', 'pm-grid pm-places');
  let desk = false, folded = false;
  function arrange() {
    const held = root.contains(doc.activeElement) ? doc.activeElement : null;
    if (desk) {
      head.append(title, sub);
      navPanel.append(navHead, compass, navItems, placesHead, places);
      menuPanel.append(menuHead, resume, items, moreButton, more, bottom);
      helpPanel.append(helpHead, keys);
      cols.append(navPanel, menuPanel, helpPanel); foot.append(seg, links); box.replaceChildren(head, cols, foot);
    } else {
      left.append(title, sub, resume, seg, keys); right.append(items, moreButton, more, bottom, links); box.replaceChildren(left, right);
      navItems.replaceChildren(); places.replaceChildren();
    }
    held?.focus?.({ preventScroll: true });
  }
  arrange(); root.append(box);
  doc.head.append(style); (o.parent || doc.body).append(root);

  const coarse = !!win.matchMedia?.('(pointer:coarse)').matches;
  let open = false, unfolded = false, inputWas = true, fingers = coarse;
  /** True when the screen went between the plain menu and `panels`, which needs it drawn anew. */
  const shape = () => {
    const p = o.panels, w = root.clientWidth, h = root.clientHeight;
    // a touch on a computer with a touch screen hides the key caps, but leaves the columns where they are
    const next = !!p && !coarse && w >= (p.minWidth ?? PANELS.minWidth) && h >= (p.minHeight ?? PANELS.minHeight);
    root.classList.toggle('pm-wide', !next && w >= 480 && h < 600 && w > h);
    root.classList.toggle('pm-desk', next);
    root.classList.toggle('pm-touch', fingers);
    if (next === desk) return false;
    desk = next; arrange();
    return true;
  };
  const watch = win.ResizeObserver ? new win.ResizeObserver(() => { if (shape() && open) draw(); }) : null;
  watch?.observe(root);

  function entry(item) {
    if (item.node) { const wrap = make('div', 'pm-node'); wrap.append(item.node); return wrap; }
    const e = make(item.href ? 'a' : 'button', 'pm-item', item.label);
    if (item.href) { e.href = item.href; e.target = '_blank'; e.rel = 'noopener noreferrer'; } else e.type = 'button';
    if (item.key && !fingers) e.append(make('kbd', '', item.key));
    if (item.pressed !== undefined) e.setAttribute('aria-pressed', String(!!read(item.pressed)));
    if (item.stat) e.dataset.stat = item.stat;
    for (const [name, value] of Object.entries(item.data || {})) e.setAttribute('data-' + name, value);
    e.addEventListener('click', () => { if (!item.keep) close(); item.onClick?.(item); if (item.keep && open) draw(); });
    return e;
  }
  // a list made by a function is told which layout it is for
  const fill = (el, list) => el.replaceChildren(...((typeof list === 'function' ? list({ desk }) : list) || []).filter(i => i && !i.hidden).map(entry));

  // the mouse seen from above, the button meant filled in
  function mouse(which) {
    const ns = 'http://www.w3.org/2000/svg', svg = doc.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 20 26'); svg.setAttribute('aria-hidden', 'true');
    const fills = { left: 'M10 2C5 2 3 5 3 10h7z', right: 'M10 2c5 0 7 3 7 8h-7z', wheel: 'M8.5 4h3v6h-3z' };
    for (const [d, filled] of [['M10 2c5 0 7 3 7 9v5c0 5-3 8-7 8s-7-3-7-8v-5c0-6 2-9 7-9zM3 10h14M10 2v8', false], [fills[which], true]]) {
      if (!d) continue;
      const path = doc.createElementNS(ns, 'path');
      path.setAttribute('d', d); path.setAttribute('fill', filled ? 'var(--pm-accent)' : 'none'); path.setAttribute('stroke', 'currentColor'); path.setAttribute('stroke-width', '1.2');
      svg.append(path);
    }
    return svg;
  }

  /** The columns of `panels`: their titles, the compass, the places, the mouse. */
  function columns() {
    const p = o.panels, nav = { ...PANELS.nav, ...p.nav }, help = { ...PANELS.help, ...p.help };
    navHead.textContent = nav.title; menuHead.textContent = p.menu?.title || PANELS.menu.title; helpHead.textContent = help.title;
    const way = read(nav.compass), heading = typeof way === 'object' ? way?.heading : way;
    compass.hidden = !Number.isFinite(heading);
    if (!compass.hidden) {
      const dial = make('div', 'pm-dial'), rose = make('div', 'pm-rose');
      rose.style.transform = `rotate(${-heading}deg)`;
      rose.append(...nav.marks.map((mark, i) => {
        const s = make('span'), letter = make('i', '', mark);
        s.style.transform = `rotate(${i * 90}deg)`; letter.style.transform = `rotate(${heading - i * 90}deg)`;   // placed round the dial, read upright
        s.append(letter); return s;
      }));
      dial.append(rose);
      compass.replaceChildren(dial, make('span', '', way?.text ?? ''));
    }
    fill(navItems, nav.items); fill(places, nav.places);
    placesHead.textContent = nav.placesTitle; placesHead.hidden = places.hidden = !places.childElementCount;
    navPanel.hidden = compass.hidden && !navItems.childElementCount && !places.childElementCount;
    const names = { ...PANELS.help.buttons, ...help.buttons };
    for (const [button, what] of read(help.mouse) || []) {
      const s = make('span'), cap = mouse(button);
      cap.setAttribute('aria-hidden', 'true');
      s.append(cap, make('b', '', names[button] || button), what); keys.append(s);
    }
    keys.hidden = !keys.childElementCount; helpPanel.hidden = keys.hidden;
  }

  // what the game has in use now, said beside the quality switch of `panels`: "auto" alone does not tell
  function applied() {
    seg.querySelector('.pm-now')?.remove();
    const q = o.quality;
    if (!q || !desk) return;
    const now = q.quality ? q.levels[q.quality.level] : read(q.applied);
    if (now) seg.append(make('span', 'pm-now', (q.appliedLabel || '目前套用：') + now));
  }

  function segments() {
    const q = o.quality;
    seg.hidden = !q;
    if (!q) return;
    const own = q.quality;   // a createQuality() of the game: its levels, and "auto" first
    const options = own ? [{ value: 'auto', label: q.auto || '自動' }, ...q.levels.map((label, value) => ({ value, label }))] : read(q.options);
    const now = own ? (own.auto ? 'auto' : own.level) : read(q.value);
    seg.setAttribute('role', 'radiogroup'); seg.setAttribute('aria-label', q.label || '畫質');
    seg.replaceChildren(make('span', '', q.label || '畫質'), ...options.map(({ value, label }) => {
      const b = make('button', '', label);
      b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(String(value) === String(now))); b.dataset.value = value;
      if (q.stat) b.dataset.stat = q.stat;
      b.addEventListener('click', () => {
        if (own) value === 'auto' ? own.resumeAuto() : own.force(value); else q.pick(value);
        for (const other of seg.querySelectorAll('button')) other.setAttribute('aria-checked', String(other === b));
        applied();
      });
      return b;
    }));
  }

  function draw() {
    const held = root.contains(doc.activeElement) ? doc.activeElement.textContent : null;
    for (const [name, value] of Object.entries(o.colors)) root.style.setProperty('--pm-' + name.replace(/[A-Z]/g, c => '-' + c.toLowerCase()), value);
    root.style.zIndex = o.zIndex;
    root.style.backdropFilter = root.style.webkitBackdropFilter = o.blur ? `blur(${o.blur}px)` : '';
    title.textContent = read(o.title) || ''; title.hidden = !title.textContent; root.setAttribute('aria-label', title.textContent || o.resumeLabel);
    sub.textContent = read(o.subtitle) || ''; sub.hidden = !sub.textContent;
    shape();
    resume.textContent = o.resumeLabel;
    if (desk && o.escape) resume.append(make('kbd', '', 'Esc'));
    if (o.resumeStat) resume.dataset.stat = o.resumeStat;
    segments(); applied();
    const caps = read(o.keys) || [];
    keys.hidden = !caps.length;
    keys.replaceChildren(...caps.map(([cap, what]) => { const s = make('span'); s.append(make('kbd', '', cap), what); return s; }));
    fill(items, o.items); fill(more, o.more); fill(bottom, o.bottom);
    if (desk) columns();
    const rest = more.childElementCount + bottom.childElementCount;
    const shows = desk ? !folded : unfolded;   // the columns have room: everything shows until folded
    moreButton.hidden = !rest; more.hidden = bottom.hidden = !shows || !rest;
    if (!bottom.childElementCount) bottom.hidden = true;
    moreButton.textContent = shows ? o.lessLabel : o.moreLabel; moreButton.setAttribute('aria-expanded', String(shows));
    if (o.moreStat) moreButton.dataset.stat = o.moreStat;
    const shown = (read(o.links) || []).filter(l => l && l.href);
    links.hidden = !shown.length;
    links.replaceChildren(...shown.map(l => {
      const a = make('a', 'pm-link');
      a.href = l.href; a.target = '_blank'; a.rel = 'noopener noreferrer';
      if (l.stat) a.dataset.stat = l.stat;
      if (ICONS[l.icon]) {
        const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
        svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('aria-hidden', 'true'); path.setAttribute('d', ICONS[l.icon]); svg.append(path); a.append(svg);
      }
      a.append(l.label);
      return a;
    }));
    // a button drawn anew keeps the keyboard where it was
    if (held !== null && !root.contains(doc.activeElement)) ([...root.querySelectorAll('button,a')].find(e => e.textContent === held) || root).focus?.({ preventScroll: true });
  }

  // the keys of the game do nothing while the menu is up; a field inside the menu is typed in as usual
  function key(e) {
    const inside = root.contains(e.target);
    if (e.key === 'Escape' && o.escape && !typing(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); close(); }
    else if (!inside) e.stopImmediatePropagation();
  }
  const inner = e => e.stopPropagation();
  for (const type of ['keydown', 'pointerdown', 'touchstart', 'mousedown', 'wheel']) root.addEventListener(type, inner, { passive: true });
  root.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' && !fingers) { fingers = true; shape(); } }, { capture: true, passive: true });

  function show() {
    if (open) return;
    open = true; unfolded = folded = false; root.hidden = false; root.scrollTop = 0;
    if (doc.pointerLockElement) doc.exitPointerLock?.();
    o.pause?.add(o.pauseReason);
    if (o.input) { inputWas = o.input.enabled; o.input.enabled = false; }
    win.addEventListener('keydown', key, true);
    draw();
    (fingers ? root : resume).focus({ preventScroll: true });
    o.onOpen?.();
  }
  function close() {
    if (!open) return;
    open = false;
    if (root.contains(doc.activeElement)) doc.activeElement.blur();   // or Space would press it again, unseen
    root.hidden = true;
    win.removeEventListener('keydown', key, true);
    o.pause?.remove(o.pauseReason);
    if (o.input) o.input.enabled = inputWas;
    o.onClose?.();
  }
  resume.addEventListener('click', close);
  moreButton.addEventListener('click', () => { if (desk) folded = !folded; else unfolded = !unfolded; draw(); });

  return {
    element: root,
    get isOpen() { return open; },
    open: show, close,
    toggle() { open ? close() : show(); },
    /** Change any of the options; drawn again at once if the menu is up. */
    update(next) { o = { ...o, ...next, colors: { ...o.colors, ...next?.colors } }; if (open) draw(); },
    /** Something a label comes from has changed. */
    refresh() { if (open) draw(); },
    destroy() { close(); watch?.disconnect(); root.remove(); style.remove(); },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { MENU_DEFAULTS, createMenu });
P.parts.menu = '0.53.0';
})();
