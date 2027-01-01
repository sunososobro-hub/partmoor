// For tests only, not a part: turns a page a quarter the way the contract of docs/control.md says (<html data-pm-turned>), so that parts
// can be tried turned before there is a part that turns a page. `demoTurn('left' | 'right' | null, shift)` on the page; load it at any time.
(() => {
  let now = null;   // {side, width, height, shift}: the upright page, and how far the picture is pushed up it
  const over = (to, name, fn) => { const had = Object.getOwnPropertyDescriptor(to, name); Object.defineProperty(to, name, { configurable: true, get() { return fn.call(this, () => had.get.call(this)); } }); return had.get; };
  const realW = over(window, 'innerWidth', real => now ? now.height : real()), realH = over(window, 'innerHeight', real => now ? now.width : real());
  const toPicture = (x, y) => now.side === 'left' ? [y + now.shift, now.width - x] : [now.height - now.shift - y, x];
  const rawX = {}, rawY = {};
  for (const [kind, names] of [[MouseEvent, [['clientX', 'clientY'], ['pageX', 'pageY'], ['x', 'y']]], [Touch, [['clientX', 'clientY'], ['pageX', 'pageY']]]]) {
    for (const [a, b] of names) {
      const key = kind.name + a;
      rawX[key] = Object.getOwnPropertyDescriptor(kind.prototype, a).get; rawY[key] = Object.getOwnPropertyDescriptor(kind.prototype, b).get;
      for (const [name, i] of [[a, 0], [b, 1]]) Object.defineProperty(kind.prototype, name, { configurable: true, get() { const x = rawX[key].call(this), y = rawY[key].call(this); return now ? toPicture(x, y)[i] : [x, y][i]; } });
    }
  }
  const rect = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function () {
    const r = rect.call(this); if (!now) return r;
    const [ax, ay] = toPicture(r.left, r.top), [bx, by] = toPicture(r.right, r.bottom);
    return new DOMRect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay));
  };
  window.demoTurn = (side, shift = 0) => {
    const root = document.documentElement, s = document.body.style, keep = now;
    now = null;
    now = side ? { side, shift, width: keep?.width ?? realW.call(window), height: keep?.height ?? realH.call(window) } : null;
    const safe = side === 'left' ? { left: 'top', right: 'bottom', top: 'right', bottom: 'left' } : { left: 'bottom', right: 'top', top: 'left', bottom: 'right' };
    for (const [mine, page] of Object.entries(safe)) root.style.setProperty('--pm-safe-' + mine, now ? `env(safe-area-inset-${page}, 0px)` : null);
    root.style.setProperty('--pm-vw', now ? now.height / 100 + 'px' : null);
    root.style.setProperty('--pm-turn-shift', now && shift ? shift + 'px' : null);
    root.style.overflow = now ? 'hidden' : '';
    Object.assign(s, now ? { width: now.height + 'px', height: now.width + 'px', margin: '0', transformOrigin: '0 0', transform: side === 'left' ? `matrix(0,1,-1,0,${now.width},${-shift})` : `matrix(0,-1,1,0,0,${now.height - shift})` }
      : { width: '', height: '', margin: '', transformOrigin: '', transform: '' });
    if (side) root.setAttribute('data-pm-turned', side); else root.removeAttribute('data-pm-turned');
    dispatchEvent(new Event('resize'));
  };
})();
