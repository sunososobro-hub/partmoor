/* partmoor 0.54.0 pictures | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Pictures opened and made smaller beside the game. In the page itself, decoding, shrinking and reading one back took the main thread of a
 * phone up to half a second. The worker is made from text, so this stays one plain file. No three.js.
 * Where a browser cannot do it (no Worker or OffscreenCanvas, a policy against blob: workers) read() gives null and open() does it in the page. */

/** The size a picture is kept in: no wider than `widest`, its shape stays */
function fitPicture(width, height, widest) {
  const scale = Math.min(1, widest / width);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Opens a picture and lets go of the full size at once when it is kept smaller. Must not call anything outside itself: it is also the worker's */
async function shrinkPicture(blob, options, widest) {
  const full = await createImageBitmap(blob, options), scale = Math.min(1, widest / full.width);
  const width = Math.max(1, Math.round(full.width * scale)), height = Math.max(1, Math.round(full.height * scale));
  if (width === full.width) return full;
  const small = await createImageBitmap(full, { ...options, resizeWidth: width, resizeHeight: height, resizeQuality: 'high' });
  full.close();
  return small;
}

const PICTURES_WORK = `
const canvases = new Map();
async function read({ url, size, flipped }) {
  const response = await fetch(url, { cache: 'force-cache' });   // the page has just loaded it, so it does not come over the network again
  if (!response.ok) throw new Error(response.status);
  const image = await createImageBitmap(await response.blob());
  if (!canvases.has(size)) canvases.set(size, new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true }));
  const c = canvases.get(size);
  c.setTransform(1, 0, 0, flipped ? -1 : 1, 0, flipped ? size : 0); c.clearRect(0, 0, size, size); c.drawImage(image, 0, 0, size, size); image.close();
  return c.getImageData(0, 0, size, size).data;
}
addEventListener('message', async ({ data }) => {
  const result = await (data.blob ? shrink(data.blob, data.options, data.widest) : read(data)).catch(() => null);
  postMessage({ id: data.id, result }, result ? [result.buffer || result] : []);
});`;

/** -> { read(url, size, flipped), open(blob, options, widest) }. One worker for both, started with the first job */
function createPictures() {
  const waiting = new Map();
  let worker = null, broken = false, count = 0;
  function giveUp() { broken = true; worker = null; for (const done of waiting.values()) done(null); waiting.clear(); }
  function helper() {
    if (worker || broken) return worker;
    try {
      if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') throw new Error('no worker');
      const url = URL.createObjectURL(new Blob([`const shrink = ${shrinkPicture.toString()};${PICTURES_WORK}`], { type: 'text/javascript' }));
      worker = new Worker(url);
      worker.addEventListener('error', giveUp);
      worker.addEventListener('message', ({ data }) => { waiting.get(data.id)?.(data.result); waiting.delete(data.id); });
    } catch { broken = true; worker = null; }
    return worker;
  }
  const ask = job => new Promise(done => { const w = helper(); if (!w) return done(null); const id = ++count; waiting.set(id, done); w.postMessage({ ...job, id }); });
  return {
    /** The RGBA pixels of a picture in size × size. null when it cannot be done beside the game: then the page has to */
    read(url, size, flipped = false) {
      let full = url;   // a worker made from text has no address of its own to start from
      try { full = new URL(url, globalThis.location?.href).href; } catch { /* left as it is */ }
      return ask({ url: full, size, flipped });
    },
    /** A bitmap no wider than `widest` (Infinity = as it is, opened in the page: browsers do that beside the game anyway) */
    async open(blob, options = {}, widest = Infinity) {
      return (Number.isFinite(widest) ? await ask({ blob, options, widest }) : null) ?? shrinkPicture(blob, options, widest);
    },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { fitPicture, shrinkPicture, createPictures });
P.parts.pictures = '0.54.0';
})();
