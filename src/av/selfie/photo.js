/* A picture taken in a game: the drawn frame, a figure over it that can be moved with fingers (a person cut out by `cutout`, a sticker),
 * small lines in the corner, and the file to keep or share. All of it stays in the page: nothing is sent anywhere. Needs no three.js.
 *
 *   // in the same task that drew the frame, or the canvas is empty:
 *   const canvas = Partmoor.composePhoto(renderer.domElement, { layers: [(g, w, h) => figure.draw(g, w, h, person)], lines: ['綠島', 'example.com'] });
 *   const file = await Partmoor.photoFile(canvas, 'photo.png');
 *   await Partmoor.shareIt({ files: [file] });  Partmoor.savePhoto(file);      // shareIt is the part `share`
 *
 *   cutout.look = Partmoor.sceneTone(renderer.domElement);      // now and then, in such a task too: the light of the place on the person
 *   const figure = Partmoor.createFigure();  figure.place(innerWidth, innerHeight, 3 / 4);
 *   const unbind = figure.bind(window, { active: () => live, size: () => [innerWidth, innerHeight], onChange: redraw });
 */
const clamp = (v, a, b) => Math.max(a, Math.min(b, Number.isFinite(+v) ? +v : a));

export const FIGURE_DEFAULTS = {
  width: 0.84,       // of the picture's width at scale 1: a face is about 40% of what a front camera sees, so a third of the picture
  height: 0.62,      // and never more than this of its height
  x: 0.64,           // where its middle stands at first, 0 to 1; its lower edge is on that of the picture
  min: 0.4, max: 2.2, wheel: 0.001,
  mirror: true,      // as in a mirror, which is how everybody knows a selfie
};

/** A figure in a picture of any size. Its own shape is always kept. x, y: its middle, 0 to 1 */
export function createFigure(options = {}) {
  const o = { ...FIGURE_DEFAULTS, ...options }, at = { x: o.x, y: 1, scale: 1, mirror: o.mirror };
  let shape = 1, held = null, mouse = null;
  const box = (w, h, aspect = shape) => { const wide = Math.min(w * o.width, h * o.height * aspect) * at.scale, high = wide / aspect; return { x: at.x * w - wide / 2, y: at.y * h - high / 2, w: wide, h: high }; };
  const api = {
    at, box,
    get shape() { return shape; }, set shape(v) { if (v > 0) shape = v; },
    place(w, h, aspect = shape) { api.shape = aspect; at.scale = 1; at.x = o.x; at.y = clamp(1 - box(w, h).h / (2 * h), 0, 1); return at; },
    move(dx, dy) { at.x = clamp(at.x + dx, 0, 1); at.y = clamp(at.y + dy, 0, 1); return at; },
    scaleTo(s) { at.scale = clamp(s, o.min, o.max); return at; },
    hit(x, y, w, h) { const b = box(w, h); return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h; },
    draw(g, w, h, picture) {
      if (!picture?.width) return; const b = box(w, h, picture.width / picture.height);
      g.save(); if (at.mirror) { g.translate(b.x + b.w, b.y); g.scale(-1, 1); g.drawImage(picture, 0, 0, b.w, b.h); } else g.drawImage(picture, b.x, b.y, b.w, b.h); g.restore();
    },
    /** One finger on it moves it, two make it bigger; mouse and wheel too. Whatever begins beside it is left to the game. -> undo */
    bind(element, { active = () => true, size = () => [innerWidth, innerHeight], onChange = () => {} } = {}) {
      const far = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), own = e => { e.stopPropagation(); if (e.cancelable) e.preventDefault(); };
      const isOn = e => active() && !e.target?.closest?.('button,input,a,label,select,textarea,[data-pm-keep]');
      const hold = t => { held = { id: t.identifier, x: t.clientX, y: t.clientY, far: 0, scale: at.scale }; };
      const on = {
        touchstart(e) {
          if (!held) { const t = e.changedTouches[0]; if (!isOn(e) || !api.hit(t.clientX, t.clientY, ...size())) return; hold(t); }
          if (e.touches.length >= 2) { held.far = far(e.touches[0], e.touches[1]); held.scale = at.scale; }
          own(e);
        },
        touchmove(e) {
          if (!held) return; own(e); const T = e.touches, [w, h] = size();
          if (T.length >= 2 && held.far > 0) api.scaleTo(held.scale * far(T[0], T[1]) / held.far);
          else { const t = [...T].find(x => x.identifier === held.id); if (!t) return; api.move((t.clientX - held.x) / w, (t.clientY - held.y) / h); held.x = t.clientX; held.y = t.clientY; }
          onChange();
        },
        touchend(e) { if (!held) return; e.stopPropagation(); if (e.touches.length) hold([...e.touches].find(t => t.identifier === held.id) ?? e.touches[0]); else held = null; },
        mousedown(e) { if (!isOn(e) || !api.hit(e.clientX, e.clientY, ...size())) return; mouse = { x: e.clientX, y: e.clientY }; own(e); },
        mousemove(e) { if (!mouse) return; const [w, h] = size(); e.stopPropagation(); api.move((e.clientX - mouse.x) / w, (e.clientY - mouse.y) / h); mouse = { x: e.clientX, y: e.clientY }; onChange(); },
        mouseup(e) { if (mouse) { mouse = null; e.stopPropagation(); } },
        wheel(e) { if (!isOn(e) || !api.hit(e.clientX, e.clientY, ...size())) return; api.scaleTo(at.scale * (1 - e.deltaY * o.wheel)); own(e); onChange(); },
      };
      on.touchcancel = on.touchend;
      for (const [name, f] of Object.entries(on)) element.addEventListener(name, f, { capture: true, passive: false });
      return () => { held = mouse = null; for (const [name, f] of Object.entries(on)) element.removeEventListener(name, f, { capture: true }); };
    },
  };
  return api;
}

export const PHOTO_DEFAULTS = {
  lines: [],                          // small, in the lower right corner, the last one lowest
  size: 0.022, least: 14,             // their height: of the picture's width, and at least so many px
  pad: 0.9, second: 0.85,             // the gap to the edge and the size of the lines above, both of that height
  color: 'rgba(255,248,230,.92)', shadow: 'rgba(0,0,0,.65)', blur: 4, font: 'sans-serif', weight: 600,
  back: '#10100c',                    // under the frame: a canvas that lets the page through stays dark
};

/** source: a canvas drawn in this very task. layers: functions (g, width, height), drawn in order. -> a canvas of the same size, or null */
export function composePhoto(source, { layers = [], ...options } = {}) {
  const o = { ...PHOTO_DEFAULTS, ...options }, w = source?.width | 0, h = source?.height | 0; if (w < 2 || h < 2) return null;
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d'); if (!g) return null;
  g.fillStyle = o.back; g.fillRect(0, 0, w, h); g.drawImage(source, 0, 0, w, h);
  for (const layer of layers) { g.save(); layer(g, w, h); g.restore(); }
  const px = Math.max(o.least, Math.round(w * o.size)), pad = Math.round(px * o.pad);
  g.textAlign = 'right'; g.textBaseline = 'bottom'; g.shadowColor = o.shadow; g.shadowBlur = o.blur; g.fillStyle = o.color;
  let y = h - pad;
  [...o.lines].filter(Boolean).reverse().forEach((line, i) => {
    const size = i ? Math.max(o.least, Math.round(px * o.second)) : px;
    g.font = `${o.weight} ${size}px ${o.font}`; g.fillText(String(line), w - pad, y, w - 2 * pad); y -= size + Math.round(pad / 2);
  });
  return canvas;
}

/** Is there anything in it? A canvas read too late is one flat colour: of a few hundred points, do any two differ by more than `by`? */
export function isBlank(canvas, by = 6) {
  const small = document.createElement('canvas'); small.width = small.height = 16;
  const g = small.getContext('2d', { willReadFrequently: true }); g.drawImage(canvas, 0, 0, 16, 16);
  const d = g.getImageData(0, 0, 16, 16).data; let low = 255, high = 0;
  for (let i = 0; i < d.length; i += 4) { const v = (d[i] + d[i + 1] + d[i + 2]) / 3; low = Math.min(low, v); high = Math.max(high, v); }
  return high - low <= by;
}

/** The light of a place, from its drawn frame, for who is put in front of it: {bright, tint}, what `cutout` takes as its look.
 *  strength 0 leaves everything as it is, 1 goes all the way: a dusk then darkens and reddens a face as much as the hills */
export function sceneTone(source, { strength = 0.35, middle = 0.45, least = 0.7, most = 1.1 } = {}) {
  const small = document.createElement('canvas'); small.width = small.height = 16;
  const g = small.getContext('2d', { willReadFrequently: true }); g.drawImage(source, 0, 0, 16, 16);
  const d = g.getImageData(0, 0, 16, 16).data, sum = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += d[i + k] / 255 / 256;
  const light = 0.2126 * sum[0] + 0.7152 * sum[1] + 0.0722 * sum[2]; if (light < 0.004) return { bright: 1, tint: [1, 1, 1] };
  const tint = sum.map(v => (v / light) ** strength), top = Math.max(...tint);
  return { bright: clamp((light / middle) ** strength, least, most), tint: tint.map(v => v / top) };
}

export function photoFile(canvas, name = 'photo.png', type = 'image/png', quality = 0.92) {
  return new Promise((done, fail) => canvas.toBlob(b => b ? done(new File([b], name, { type })) : fail(new Error('photo: empty')), type, quality));
}

/** Puts the file among the downloads. Call it in the press itself */
export function savePhoto(file) {
  const url = URL.createObjectURL(file), a = document.createElement('a'); a.href = url; a.download = file.name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}
