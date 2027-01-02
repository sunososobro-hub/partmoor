/* One still picture of a person, cut out with care: every strand of hair it can find, nothing of the room in the colours of the edge. For the photo that is
 * kept; what moves on the page is for `cutout`. It takes a second or more, in a worker, so the page goes on. Nothing is fetched before load(), every file is
 * checked against the hash written here, and no picture leaves the page. The finding is MODNet (Zhanghan Ke and others, Apache-2.0), run by ONNX Runtime Web
 * (Microsoft, MIT).
 *
 *   const portrait = Partmoor.createPortrait();
 *   if (!Partmoor.portraitTrouble()) portrait.load().catch(() => {});      // in the background, once the camera is on: about 14 MB on the way, the first time
 *   in the shutter:  const frame = grab(video), rough = cutout.picture;    // what the camera sees now, and a rough cut of the same moment as a guard
 *                    const person = await portrait.cut(frame, { guard: rough }).catch(() => rough);   // not there yet, too slow, out of memory: the rough one
 *                    figure.draw(g, w, h, cutout.dress(person));           // the same light on them as on the page
 *   portrait.release();
 */
const CDN = ['https://cdn.jsdelivr.net/npm/', 'https://unpkg.com/'];
/** Fixed versions. Your own copies: the same four with other `roots`. `bytes` is the file itself, on the way it is less */
export const PORTRAIT_FILES = {
  runtime: { roots: CDN, path: 'onnxruntime-web@1.22.0/dist/ort.wasm.min.mjs', bytes: 48259, hash: 'sha384-gnybD0DbcdbgochNJEKfs1JeM+0iPWzSESNavtMDLT/E34RAPtXngFE4AVdlcScw' },
  glue: { roots: CDN, path: 'onnxruntime-web@1.22.0/dist/ort-wasm-simd-threaded.mjs', bytes: 20856, hash: 'sha384-LXMGGJ76ujT3yGw+OWQZVB6vBmJ7lqTO957Fh6ov3385aw3EncleBNFfYFAl3vXW' },
  wasm: { roots: CDN, path: 'onnxruntime-web@1.22.0/dist/ort-wasm-simd-threaded.wasm', bytes: 11210254, hash: 'sha384-Eu/XUdOA62yl+TueG792KtrQlAGAMW3g10sY4G3LBYyYZUtM126Z4Gr3ljTlXUGG' },
  model: { roots: CDN, path: '@newbiecheng/no996-models-vision@0.2.0/models/portrait.onnx', bytes: 12984781, hash: 'sha384-RYJYlGztzT2Gd1qUlOhsxJfqRK6CT2GKFmE8yBkoy4AEae19S84pBZDo6lFbdm6o' },
};

export const PORTRAIT_DEFAULTS = {
  size: 448,          // px, the shorter side of what the model is given: more finds finer hair and takes longer (by its square)
  longest: 1280,      // px, the longer side of the picture that comes back; never more than the camera gave
  timeout: 5000,      // ms for one cut; after that the worker is stopped and cut() refuses until load() is called again
  memory: 4,          // GB: a device that says it has less is not asked to (many say nothing)
  sides: 0.07,        // as in `cutout`: a shoulder that goes out of the picture fades over this much of its width
  haze: 0.06,         // so little sure is nobody, and so little short of sure is all of them
};

/** Why this device had better not load it, as one word; '' while nothing speaks against it: 'missing' (no worker, no WebAssembly) | 'saving' (the person saves data) | 'memory' */
export function portraitTrouble({ memory = PORTRAIT_DEFAULTS.memory, env = globalThis } = {}) {
  const nav = env.navigator ?? {};
  if (typeof env.Worker !== 'function' || typeof env.WebAssembly !== 'object') return 'missing';
  if (nav.connection?.saveData) return 'saving';
  return nav.deviceMemory < memory ? 'memory' : '';
}

/**
 * How solid each pixel is and what colour the person has there, without the wall that shone through: written into `rgba`, w x h.
 * `matte` (0 to 1) is mw x mh. `guard`, bytes, gw x gh: a rough cut; well inside it nobody has holes, and what does not hang together with it is not the person.
 * All it needs is within it: the worker gets it as text.
 */
export function finishPortrait({ rgba, w, h, matte, mw, mh, guard = null, gw = 0, gh = 0, sides = 0, haze = 0 }) {
  const n = mw * mh, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  // mean over (2r + 1) squared, the edge repeated; twice is close to a soft round one
  const blur = (from, r, cols = mw, rows = mh) => {
    const across = new Float32Array(from.length), out = new Float32Array(from.length), k = 1 / (2 * r + 1);
    for (let y = 0; y < rows; y++) { const o = y * cols; let s = 0; for (let j = -r; j <= r; j++) s += from[o + clamp(j, 0, cols - 1)]; for (let x = 0; x < cols; x++) { across[o + x] = s * k; s += from[o + Math.min(cols - 1, x + r + 1)] - from[o + Math.max(0, x - r)]; } }
    for (let x = 0; x < cols; x++) { let s = 0; for (let j = -r; j <= r; j++) s += across[clamp(j, 0, rows - 1) * cols + x]; for (let y = 0; y < rows; y++) { out[y * cols + x] = s * k; s += across[Math.min(rows - 1, y + r + 1) * cols + x] - across[Math.max(0, y - r) * cols + x]; } }
    return out;
  };
  const solid = new Float32Array(n), span = 1 / (1 - 2 * haze);
  for (let i = 0; i < n; i++) solid[i] = clamp((matte[i] - haze) * span, 0, 1);
  if (guard) {
    const rough = new Float32Array(n); for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) rough[y * mw + x] = guard[Math.min(gh - 1, ((y + 0.5) * gh / mh) | 0) * gw + Math.min(gw - 1, ((x + 0.5) * gw / mw) | 0)] / 255;
    const wide = blur(blur(rough, Math.round(mw * 0.03)), Math.round(mw * 0.03));
    for (let i = 0; i < n; i++) if (wide[i] > 0.97) solid[i] = Math.max(solid[i], Math.min(1, (wide[i] - 0.97) / 0.02));
    // what hangs together with the rough cut stays, an arm it did not see too; a thing by itself elsewhere in the room goes
    const kept = new Uint8Array(n), way = new Int32Array(n); let end = 0; const reach = i => { if (!kept[i] && solid[i] > 0.03) { kept[i] = 1; way[end++] = i; } };
    for (let i = 0; i < n; i++) if (wide[i] > 0.6) reach(i);
    for (let at = 0; at < end; at++) { const i = way[at], x = i % mw; if (x) reach(i - 1); if (x < mw - 1) reach(i + 1); if (i >= mw) reach(i - mw); if (i < n - mw) reach(i + mw); }
    if (end) for (let i = 0; i < n; i++) if (!kept[i]) solid[i] = 0;
  }
  // the small picture, and from it the colours near every place: of the person alone, and of the room alone
  const small = [0, 1, 2].map(() => new Float32Array(n)), count = new Float32Array(n);
  for (let y = 0; y < h; y++) { const o = Math.min(mh - 1, (y * mh / h) | 0) * mw; for (let x = 0; x < w; x++) { const i = o + Math.min(mw - 1, (x * mw / w) | 0), p = (y * w + x) * 4; count[i]++; for (let k = 0; k < 3; k++) small[k][i] += rgba[p + k]; } }
  for (let i = 0; i < n; i++) if (count[i]) for (let k = 0; k < 3; k++) small[k][i] /= count[i];
  const near = (weight, r) => { const all = blur(blur(weight, r), r); return small.map(c => { const s = new Float32Array(n); for (let i = 0; i < n; i++) s[i] = c[i] * weight[i]; const t = blur(blur(s, r), r); for (let i = 0; i < n; i++) t[i] = all[i] > 1e-4 ? t[i] / all[i] : -1; return t; }); };
  // only what is surely the one or the other lends its colour
  const sure = new Float32Array(n), away = new Float32Array(n); for (let i = 0; i < n; i++) { sure[i] = solid[i] > 0.9 ? 1 : solid[i] ** 4 * 0.02; away[i] = solid[i] < 0.1 ? 1 : (1 - solid[i]) ** 4 * 0.02; }
  const r = Math.max(1, Math.round(mw * 0.006)), person = near(sure, r), personFar = near(sure, r * 6), room = near(away, r), roomFar = near(away, r * 6);
  for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) { if (person[k][i] < 0) person[k][i] = personFar[k][i] < 0 ? small[k][i] : personFar[k][i]; if (room[k][i] < 0) room[k][i] = roomFar[k][i] < 0 ? small[k][i] : roomFar[k][i]; }
  const edge = sides * w;
  for (let y = 0; y < h; y++) {
    const v = clamp((y + 0.5) * mh / h - 0.5, 0, mh - 1), y0 = Math.min(mh - 1, v | 0), y1 = Math.min(mh - 1, y0 + 1), fy = v - y0;
    for (let x = 0; x < w; x++) {
      const u = clamp((x + 0.5) * mw / w - 0.5, 0, mw - 1), x0 = Math.min(mw - 1, u | 0), x1 = Math.min(mw - 1, x0 + 1), fx = u - x0, a = y0 * mw + x0, b = y0 * mw + x1, c = y1 * mw + x0, d = y1 * mw + x1;
      const mix = f => (f[a] * (1 - fx) + f[b] * fx) * (1 - fy) + (f[c] * (1 - fx) + f[d] * fx) * fy, p = (y * w + x) * 4; let t = mix(solid);
      if (t <= 0) { rgba[p] = rgba[p + 1] = rgba[p + 2] = rgba[p + 3] = 0; continue; }
      if (t < 1) for (let k = 0; k < 3; k++) { const f = mix(person[k]); rgba[p + k] = clamp(Math.round(f + t * (rgba[p + k] - t * f - (1 - t) * mix(room[k]))), 0, 255); }
      const s = Math.min(x + 0.5, w - x - 0.5) / edge; if (s < 1) t *= s * s * (3 - 2 * s);
      rgba[p + 3] = Math.round(t * 255);
    }
  }
  return rgba;
}

/** All of the worker. It is told {start: the files} once, then {cut: ...} for each picture, and answers {ready} | {done} | {error} */
const WORKER = `let session, ort;
const start = async ({ runtime, glue, wasm, model }) => {
  const urls = [runtime, glue, wasm].map((f, i) => URL.createObjectURL(new Blob([f], { type: i < 2 ? 'text/javascript' : 'application/wasm' })));
  try {
    ort = await import(urls[0]);
    Object.assign(ort.env.wasm, { numThreads: 1, wasmPaths: { mjs: urls[1], wasm: urls[2] } });
    session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] });
  } finally { urls.forEach(URL.revokeObjectURL); }
};
const cut = async ({ input, ...job }) => {
  const n = job.mw * job.mh, x = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) x[k * n + i] = input[i * 4 + k] / 127.5 - 1;
  const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, job.mh, job.mw]) });
  return finish({ ...job, matte: out[session.outputNames[0]].data });
};
// a fault that nobody caught would leave the page waiting
onunhandledrejection = e => { e.preventDefault(); postMessage({ error: String(e.reason?.message ?? e.reason) }); };
onmessage = async ({ data }) => {
  try { if (data.start) { await start(data.start); postMessage({ ready: true }); } else { const done = await cut(data.cut); postMessage({ done }, [done.buffer]); } }
  catch (e) { postMessage({ error: String(e?.message ?? e) }); }
};`;

async function fetchFile({ roots, path, hash }, signal) {
  let last;
  for (const root of roots) try {
    const r = await fetch(root + path, { integrity: hash, credentials: 'omit', referrerPolicy: 'no-referrer', signal }); if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
    return await r.arrayBuffer();
  } catch (e) { last = e; if (signal?.aborted) break; }
  throw last;
}

/**
 * @param {object} options   PORTRAIT_DEFAULTS, and: files (PORTRAIT_FILES, or your own copies),
 *   loader(signal) -> Promise<{ cut(job) -> Promise<rgba>, close() }>: another way to do it; the job is what finishPortrait takes, with `input` (rgba, mw x mh) in the place of `matte`
 * Refusals are errors with a `why`: 'early' (not loaded) | 'busy' | 'slow' | 'released' | 'failed'
 */
export function createPortrait(options = {}) {
  const o = { ...PORTRAIT_DEFAULTS, files: PORTRAIT_FILES, ...options }, refuse = (why, cause) => Object.assign(new Error(`portrait: ${cause?.message ?? why}`), { why });
  let engine = null, loading = null, stopping = null, turn = 0, busy = false, took = 0;
  const startWorker = async signal => {
    const names = Object.keys(o.files), files = Object.fromEntries((await Promise.all(names.map(k => fetchFile(o.files[k], signal)))).map((f, i) => [names[i], f]));
    const url = URL.createObjectURL(new Blob([`const finish = (${finishPortrait});\n${WORKER}`], { type: 'text/javascript' })), worker = new Worker(url); let waiting = null;
    const ask = (message, give) => new Promise((done, fail) => { waiting = { done, fail }; worker.postMessage(message, give); });
    const close = () => { worker.terminate(); URL.revokeObjectURL(url); waiting?.fail(refuse('released')); waiting = null; };
    worker.onmessage = ({ data }) => { const w = waiting; waiting = null; if (data.error !== undefined) w?.fail(refuse('failed', { message: data.error })); else w?.done(data.done); };
    worker.onerror = worker.onmessageerror = e => { const w = waiting; waiting = null; w?.fail(refuse('failed', e)); };
    signal.addEventListener('abort', close, { once: true });
    try { await ask({ start: files }, Object.values(files)); } catch (e) { close(); throw e; }
    return { cut: job => ask({ cut: job }, [job.rgba.buffer, job.input.buffer]), close };
  };
  const read = (source, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(source, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
  const drop = () => { const e = engine; turn++; engine = loading = null; stopping?.abort(); stopping = null; try { e?.close?.(); } catch { /* gone already */ } };
  return {
    get loaded() { return !!engine; }, get busy() { return busy; },
    /** ms the last cut took */
    get took() { return took; },
    load() {
      if (loading) return loading; const mine = turn, stop = stopping = new AbortController();
      const all = Promise.resolve().then(() => o.loader ? o.loader(stop.signal) : startWorker(stop.signal)).then(e => { if (mine !== turn) { e.close?.(); throw refuse('released'); } engine = e; })
        .catch(e => { if (mine === turn) loading = null; throw mine === turn ? e.why ? e : refuse('failed', e) : refuse('released'); });
      return loading = all;
    },
    /** source: a canvas or a playing <video>. guard: a canvas with a rough cut of the same picture. -> a new canvas with the person alone */
    async cut(source, { guard = null, timeout = o.timeout } = {}) {
      if (!engine) throw refuse('early'); if (busy) throw refuse('busy');
      const vw = source.videoWidth || source.width, vh = source.videoHeight || source.height; if (!vw || !vh) throw refuse('early');
      const began = performance.now(), mine = turn, less = Math.min(1, o.longest / Math.max(vw, vh)), w = Math.max(1, Math.round(vw * less)), h = Math.max(1, Math.round(vh * less));
      // the model wants sides that 32 goes into
      const fit = o.size / Math.min(vw, vh), step = v => Math.max(32, Math.round(v * fit / 32) * 32), mw = step(vw), mh = step(vh); let timer; busy = true;
      try {
        const job = { rgba: read(source, w, h), w, h, input: read(source, mw, mh), mw, mh, sides: o.sides, haze: o.haze };
        if (guard?.width) { const d = read(guard, guard.width, guard.height); job.guard = new Uint8Array(d.length / 4); for (let i = 0; i < job.guard.length; i++) job.guard[i] = d[i * 4 + 3]; job.gw = guard.width; job.gh = guard.height; }
        const late = new Promise((_, fail) => { timer = setTimeout(() => fail(refuse('slow')), timeout); }), rgba = await Promise.race([engine.cut(job), late]);
        if (mine !== turn) throw refuse('released');
        const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; canvas.getContext('2d').putImageData(new ImageData(rgba, w, h), 0, 0); took = performance.now() - began; return canvas;
      } catch (e) {
        // what is stuck or broken is not asked a second time; its memory goes back
        if (mine === turn) drop(); throw e.why ? e : refuse('failed', e);
      } finally { clearTimeout(timer); busy = false; }
    },
    release: drop,
  };
}
