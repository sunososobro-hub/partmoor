/* partmoor 0.59.0 boardview | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* The screen of a high score list: asks for a name after a round, shows the rank and the best players. It only draws:
 * sending and fetching is createBoard's job (board.js), and this part is handed that object and the answers it gives.
 * Names are typed by strangers, so everything goes on the page as text (textContent), never as HTML.
 * A phone's keyboard covers the page from below: the box keeps to what is still visible (visualViewport).
 * In a page turned a quarter (<html data-pm-turned>, docs/control.md) the page's bottom is a side of the picture, and the box keeps off that side. */

const BOARD_VIEW_DEFAULTS = {
  maxLength: 10,             // letters of a name, counted as the server counts them (nameLength)
  top: 10,                   // lines of the list shown
  slot: 'partmoor-name',     // where this browser remembers the last name
  text: {
    title: '排行榜', sending: '送出中…', loading: '讀取中…', rank: rank => `你排第 ${rank} 名`, total: n => `共 ${n} 人`,
    ask: '要留名字嗎？不留就是匿名', hint: '最多 10 個字', keep: '留名字', skip: '跳過', close: '關閉', anonymous: '匿名', best: '最好成績：',
    offline: '連不上排行榜', refused: '這個名字不能用，換一個', unsent: '名字沒送到，再按一次或跳過', empty: '還沒有人上榜',
  },
};

// colours: the game sets the --pm-board-* variables on any element above the box (:root will do)
const CSS = `
.pm-board{position:fixed;z-index:var(--pm-board-z,60);left:0;top:0;width:100%;height:100%;display:flex;align-items:center;justify-content:center;box-sizing:border-box;
padding:max(8px,var(--pm-safe-top,env(safe-area-inset-top,0px))) max(8px,var(--pm-safe-right,env(safe-area-inset-right,0px))) max(8px,var(--pm-safe-bottom,env(safe-area-inset-bottom,0px))) max(8px,var(--pm-safe-left,env(safe-area-inset-left,0px)));
background:var(--pm-board-shade,rgba(0,0,0,.6));color:var(--pm-board-text,#f3ead8);font:600 16px/1.45 system-ui,sans-serif;text-align:center;touch-action:pan-y}
.pm-board form{display:flex;flex-direction:column;gap:8px;width:min(360px,100%);max-height:100%;overflow:auto;overscroll-behavior:contain;box-sizing:border-box;margin:0;padding:12px 14px;
border-radius:14px;border:2px solid var(--pm-board-line,var(--pm-board-text,#f3ead8));background:var(--pm-board-bg,#1c1410)}
.pm-board form>*{flex:none}
.pm-board p{margin:0}
.pm-board .pm-board-rank{font-size:21px;font-weight:700;color:var(--pm-board-accent,#ff6a55)}
.pm-board .pm-board-small{font-size:13px;font-weight:400}
.pm-board .pm-board-leave{position:sticky;bottom:0;background:var(--pm-board-bg,#1c1410)}
.pm-board .pm-board-row{display:flex;gap:8px}
.pm-board input{flex:1;min-width:0;min-height:44px;box-sizing:border-box;margin:0;padding:0 10px;border-radius:10px;border:1px solid var(--pm-board-line,var(--pm-board-text,#f3ead8));
background:var(--pm-board-field,#000);color:var(--pm-board-field-text,#fff);font:600 17px system-ui,sans-serif}
.pm-board button{min-height:44px;margin:0;padding:0 14px;border-radius:10px;border:2px solid var(--pm-board-line,var(--pm-board-text,#f3ead8));background:transparent;color:inherit;
font:700 15px system-ui,sans-serif;cursor:pointer;touch-action:manipulation}
.pm-board button[type=submit]{background:var(--pm-board-accent,#a3301f);color:var(--pm-board-accent-text,#fff)}
.pm-board button:disabled{opacity:.5}
.pm-board ol{flex:0 1 auto;min-height:88px;overflow:auto;overscroll-behavior:contain;margin:0;padding:0;list-style:none;text-align:left}
.pm-board li{display:flex;gap:8px;padding:3px 6px;border-radius:6px}
.pm-board li.me{background:var(--pm-board-mine,rgba(255,255,255,.16))}
.pm-board li i{flex:none;min-width:2.2em;font-style:normal;text-align:right}
.pm-board li span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;unicode-bidi:isolate}
.pm-board li b{flex:none;font-weight:600}
.pm-board [hidden]{display:none}
.pm-board.typing ol,.pm-board.typing .pm-board-head{display:none}
`;

const cut = (s, n) => [...s].slice(0, n).join('');

/**
 * @param {object} o  BOARD_VIEW_DEFAULTS plus:
 *   board       what createBoard() gives; only rename() and top() are asked here
 *   format      (score, extra) => string, how the game writes a score
 *   allow       name => boolean, the game's own check before a name is sent
 *   parent, className, document, store (localStorage)
 * @returns {{show(score, sent, extra), list(), close(), name, element}}
 *   show(score, sent, extra)   sent: the promise board.send() gave; extra: this round's, handed to format. Resolves when the box is closed, with {name, answer}
 *                       (name: what was kept, or null if skipped; answer: the last one from the server, or null)
 *   list()              only the best players, from board.top(). Resolves when closed
 *   name                the name kept last time, '' for none: pass it to board.send(score, {name}) if wanted
 */
function createBoardView(o = {}) {
  const c = { ...BOARD_VIEW_DEFAULTS, ...o, text: { ...BOARD_VIEW_DEFAULTS.text, ...o.text } }, t = c.text;
  const doc = c.document || document, win = doc.defaultView, format = c.format || String;
  const store = () => c.store || win.localStorage;
  const remembered = () => { try { return cut(store().getItem(c.slot) || '', c.maxLength); } catch { return ''; } };
  let open = null;   // {root, close}

  const make = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  function build(heading) {
    open?.close();
    if (!doc.getElementById('pm-board-css')) { const s = make('style', '', CSS); s.id = 'pm-board-css'; doc.head.append(s); }
    const root = make('div', 'pm-board'), form = make('form'), head = make('p', 'pm-board-head', heading), rank = make('p', 'pm-board-head pm-board-rank'), mine = make('p', 'pm-board-head'),
      status = make('p'), ask = make('p', 'pm-board-head pm-board-small', t.ask), row = make('div', 'pm-board-row'), input = make('input'), keep = make('button', '', t.keep),
      list = make('ol'), total = make('p', 'pm-board-small'), skip = make('button', 'pm-board-leave', t.skip);
    if (c.className) root.classList.add(...c.className.split(/\s+/).filter(Boolean));
    root.setAttribute('role', 'dialog'); root.dataset.pmKeyboard = '';   // it keeps clear of the keyboard itself: a turned page does not push it
    root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', heading);
    status.setAttribute('role', 'status');
    input.placeholder = t.hint; input.setAttribute('aria-label', t.ask); input.autocomplete = 'nickname'; input.enterKeyHint = 'done';
    keep.type = 'submit'; keep.dataset.stat = 'board-name'; skip.type = 'button'; skip.dataset.stat = 'board-skip';
    row.append(input, keep); row.hidden = ask.hidden = rank.hidden = mine.hidden = list.hidden = total.hidden = true;
    // the name comes before the list: what the keyboard covers is the bottom
    form.append(head, rank, mine, status, ask, row, list, total, skip); root.append(form);

    const view = win.visualViewport;
    // turned a quarter: visualViewport still speaks of the upright page, whose height runs along the picture's width
    const turned = () => { const side = doc.documentElement.getAttribute('data-pm-turned'); return side === 'left' || side === 'right' ? side : null; };
    const across = side => {
      const page = win.innerWidth, shift = parseFloat(doc.documentElement.style.getPropertyValue('--pm-turn-shift')) || 0;
      const from = side === 'left' ? view.offsetTop + shift : page - shift - view.offsetTop - view.height;
      const left = Math.max(0, Math.min(page, from));
      return [left, Math.max(0, Math.min(page, from + view.height) - left)];
    };
    const fit = () => {
      if (!view) return;
      const side = turned();
      if (side) { const [left, width] = across(side); Object.assign(root.style, { left: left + 'px', top: '', width: width + 'px', height: '' }); }
      else { root.style.left = view.offsetLeft + 'px'; root.style.top = view.offsetTop + 'px'; root.style.width = view.width + 'px'; root.style.height = view.height + 'px'; }
      // very little left (a phone on its side with the keyboard out): only the name and the buttons stay
      root.classList.toggle('typing', doc.activeElement === input && (side ? win.innerHeight : view.height) < 360);
      if (doc.activeElement === input) form.scrollTop += row.getBoundingClientRect().top - form.getBoundingClientRect().top - 8;
    };
    view?.addEventListener('resize', fit); view?.addEventListener('scroll', fit);
    // turning the picture on or off need not change anything of visualViewport: the window is told (docs/control.md)
    let was = !!turned();
    const again = () => { const now = !!turned(); if (now || was) fit(); was = now; };
    win.addEventListener('resize', again);
    input.addEventListener('focus', fit);
    // a tap on a button takes the focus away first: wait, so the button does not move from under the finger
    input.addEventListener('blur', () => win.setTimeout(fit, 250));

    let done;
    const closed = new Promise(resolve => { done = resolve; });
    const me = {
      root, closed, answer: null, name: null,
      close() {
        if (!root.isConnected) return;
        view?.removeEventListener('resize', fit); view?.removeEventListener('scroll', fit); win.removeEventListener('resize', again);
        root.remove(); if (open === me) open = null; done({ name: me.name, answer: me.answer });
      },
    };
    // the keys and fingers of the game hear nothing done here
    for (const type of ['keydown', 'mousedown', 'pointerdown', 'touchstart']) root.addEventListener(type, e => e.stopPropagation(), { passive: true });
    root.addEventListener('keydown', e => {
      if (e.isComposing || e.keyCode === 229) return;   // Enter and Esc belong to the input method while a word is being put together
      if (e.key === 'Escape') me.close();
    });
    const trim = e => { if (!e.isComposing && [...input.value].length > c.maxLength) input.value = cut(input.value, c.maxLength); };
    input.addEventListener('input', trim); input.addEventListener('compositionend', () => trim({}));
    input.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.isComposing || e.keyCode === 229)) e.preventDefault(); });
    skip.addEventListener('click', () => me.close());

    (c.parent || doc.body).append(root); fit();
    doc.exitPointerLock?.();
    open = me;
    return { me, form, rank, mine, status, ask, row, input, keep, list, total, skip };
  }

  function lines(ui, data, own = -1) {
    const rows = (data.top || []).slice(0, c.top).map((r, i) => [i + 1, r, i === own]);
    if (own >= rows.length && data.me) rows.push([own + 1, data.me, true]);   // below what is shown
    ui.list.replaceChildren(...rows.map(([place, r, mine]) => {
      const li = make('li', mine ? 'me' : '');
      li.append(make('i', '', String(place)), make('span', '', r.name || t.anonymous), make('b', '', format(r.score, r.extra)));
      return li;
    }));
    ui.list.hidden = !rows.length;
    ui.total.hidden = !data.total; ui.total.textContent = data.total ? t.total(data.total) : '';
    ui.status.textContent = rows.length ? '' : t.empty; ui.status.hidden = !!rows.length;
  }

  return {
    get name() { return remembered(); },
    get element() { return open?.root ?? null; },
    close() { open?.close(); },

    list() {
      const ui = build(t.title), me = ui.me;
      ui.skip.textContent = t.close; ui.status.textContent = t.loading;
      Promise.resolve(c.board.top()).catch(() => null).then(data => {
        if (open !== me) return;
        if (data) { me.answer = data; lines(ui, data); } else ui.status.textContent = t.offline;
      });
      return me.closed;
    },

    show(score, sent, extra) {
      const ui = build(t.title), me = ui.me;
      ui.mine.textContent = format(score, extra); ui.mine.hidden = false; ui.status.textContent = t.sending;
      const place = answer => {
        me.answer = answer;
        ui.rank.textContent = t.rank(answer.rank); ui.rank.hidden = false;
        const better = answer.me && answer.me.score !== score;   // the list keeps everybody's best, which need not be this round
        ui.mine.textContent = format(score, extra) + (better ? `（${t.best}${format(answer.me.score, answer.me.extra)}）` : '');
        lines(ui, answer, answer.rank - 1);
      };
      const say = text => { ui.status.textContent = text; ui.status.hidden = false; };
      Promise.resolve(sent).catch(() => null).then(answer => {
        if (open !== me) return;
        if (!answer) { say(t.offline); ui.skip.textContent = t.close; return; }
        place(answer);
        ui.input.value = remembered() || answer.me?.name || '';
        ui.ask.hidden = ui.row.hidden = false;
      });
      ui.form.addEventListener('submit', e => {
        e.preventDefault();
        if (ui.row.hidden || ui.keep.disabled) return;
        const name = cut(ui.input.value.trim(), c.maxLength).trim();
        if (!name) return me.close();
        if (c.allow && !c.allow(name)) return say(t.refused);
        ui.keep.disabled = true;
        Promise.resolve(c.board.rename(name)).catch(() => null).then(answer => {
          if (!answer) { ui.keep.disabled = false; if (open === me) say(t.unsent); return; }
          try { store().setItem(c.slot, name); } catch { /* asked again next time */ }
          me.name = name;
          if (open !== me) return;
          ui.input.blur(); ui.ask.hidden = ui.row.hidden = true; ui.skip.textContent = t.close; me.root.classList.remove('typing');
          place(answer);
        });
      });
      return me.closed;
    },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { BOARD_VIEW_DEFAULTS, createBoardView });
P.parts.boardview = '0.59.0';
})();
