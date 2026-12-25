/* partmoor 0.7.0 stream | Apache-2.0 | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Lets the player in first and makes the world prettier afterwards. The game starts with small copies of its pictures (about 10 KB each) and
 * simple shapes; the big files follow in the background, most important first, a few at a time, and are put in one by one so no single frame
 * has to pay for all of them. A big file that never comes changes nothing: the small one stays.
 * three.js comes from the game (r128 and later). Small copies are made with tools/small.py. */

/** Loads and decodes a picture. Rejects when it is missing, broken or later than `ms`. */
function loadPicture(url, ms = 30000) {
  return new Promise((ok, no) => {
    const im = new Image(), t = setTimeout(() => { im.src = ''; no(new Error('too slow: ' + url)); }, ms), bad = () => { clearTimeout(t); no(new Error('picture: ' + url)); };
    im.crossOrigin = 'anonymous'; im.onerror = bad;
    im.onload = () => { clearTimeout(t); (im.decode ? im.decode() : Promise.resolve()).then(() => ok(im), bad); };
    im.src = url;
  });
}

/**
 * @param {object} o
 *   renderer    send each big picture to the graphics card when it arrives, not when it is first seen. May be set later: stream.renderer = r
 *   atOnce      big files downloading at the same time
 *   gapMs       rest between two changes, so the game never stops for several of them together
 *   smallMs     do not keep the player waiting longer than this for a small copy
 *   busy()      return true while the game must not be disturbed (a cut scene, a boss): changes wait, downloads go on
 *   onError(e)
 * @returns stream
 *   picture(texture, {small, full, order})   texture = the game's own THREE.Texture, returned as it is. small = address, or a promise from
 *                          loadPicture that was started early. full = address, or a list to try in turn, or a function giving either
 *                          (called only when it is needed, so the list of files may still be on its way)
 *   job(get, put, {order})  anything else, for example a model: get() downloads, put(result) changes the world
 *   ready()                 promise: every small copy added so far is in (or given up). Let the player in now; never rejects
 *   start({onProgress(done, total)})   promise {done, failed}: the big ones, lowest order first. Calling it again does what was added since
 */
function createStream({ renderer = null, atOnce = 3, gapMs = 60, smallMs = 8000, busy = () => false, onError = e => console.warn('partmoor stream:', e?.message || e) } = {}) {
  const small = [], queue = [], wait = ms => new Promise(r => setTimeout(r, ms));
  let turn = Promise.resolve(), nth = 0;
  // dispose first: newer three.js cannot put a picture of another size into the same storage
  const put = (t, im) => { t.dispose(); t.image = im; t.needsUpdate = true; if (api.renderer) api.renderer.initTexture(t); };
  const add = (get, set, order) => { queue.push({ get, set, order, n: nth++ }); };
  const api = {
    renderer,
    picture(texture, { small: s, full, order = 0 }) {
      let big = false;
      if (s) small.push(Promise.race([Promise.resolve(typeof s === 'string' ? loadPicture(s, smallMs) : s), wait(smallMs).then(() => { throw new Error('small copy is late'); })])
        .then(im => { if (!big) put(texture, im); }).catch(onError));
      if (full) add(async () => {
        const all = await (typeof full === 'function' ? full() : full); let last = new Error('no address');
        for (const u of [all].flat().filter(Boolean)) try { return await loadPicture(u); } catch (e) { last = e; }
        throw last;
      }, im => { big = true; put(texture, im); }, order);
      return texture;
    },
    job(get, set, { order = 0 } = {}) { add(get, set, order); },
    async ready() { await Promise.all(small); },
    async start({ onProgress } = {}) {
      const jobs = queue.splice(0).sort((a, b) => a.order - b.order || a.n - b.n), out = { done: 0, failed: 0 }; let next = 0;
      const one = async j => {
        try {
          const x = await j.get();
          // one change at a time, with a rest in between
          const mine = turn.then(async () => { while (busy()) await wait(200); await j.set(x); await wait(gapMs); }); turn = mine.catch(() => {}); await mine; out.done++;
        } catch (e) { out.failed++; onError(e); }
        onProgress?.(out.done + out.failed, jobs.length);
      };
      await Promise.all(Array.from({ length: Math.min(atOnce, jobs.length) }, async () => { while (next < jobs.length) await one(jobs[next++]); }));
      return out;
    },
  };
  return api;
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { loadPicture, createStream });
P.parts.stream = '0.7.0';
})();
