/* Cuts a person out of a camera picture, on the device: the game goes behind them. Every step gives a canvas with the person alone and a soft edge.
 * The finding is MediaPipe's Selfie Segmentation (Google, Apache-2.0), the official npm package at one fixed version. Nothing of it is fetched
 * before load(); every file is checked against the hash written here, so what sees the camera is the file that was looked at. No picture leaves the page.
 *
 *   const cutout = Partmoor.createCutout();
 *   await cutout.load();                                   // in the press that opens the camera: about 2.1 MB on the way
 *   every frame:  cutout.step(video, performance.now());   // as often as `caps` allows, steps down by itself where that is too much
 *                 if (cutout.ready) figure.draw(g, w, h, cutout.picture);
 *   cutout.look = { bright: 1.1, smooth: 0.3, tint: [1, 0.94, 0.88] };   // lighter or darker, softer skin (0 to 1), the light of the place; in every picture from then on
 *   cutout.stop();      // picture forgotten, model kept for the next time
 *   cutout.release();   // everything given back
 *
 * The edge: how sure the model is becomes how solid the person is (soft between `low` and `high`), blurred a little. The colours of the edge are
 * taken from further inside the person: what the camera saw there is half the room behind, and would stand round them as a pale or dark rim.
 */
export const CUTOUT_FILES = {
  version: '0.1.1675465747',
  roots: ['https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation@0.1.1675465747/', 'https://unpkg.com/@mediapipe/selfie_segmentation@0.1.1675465747/'],
  hashes: {
    'selfie_segmentation.js': 'sha384-J/3LshwuX+2viPOY3En4QiZvdvlffDhZYH5MsMuLGdwcoGcYSA7EV1jXFsys0gIb',
    'selfie_segmentation.binarypb': 'sha384-BFwb8DuJ1f176o9tEFTyIB3+QHSLjQxG9oYt+S04EhwMNV9yGzZl0tG5yS2j68oh',
    'selfie_segmentation.tflite': 'sha384-QTt0Xx5FhJzqvOea2yx22m7Nq2MHX93UxKcXyItRs/bt5wR4Te/c3KWLlo2IkvJr',
    'selfie_segmentation_solution_simd_wasm_bin.js': 'sha384-xIX6ryHo3rUlj65NPL4chQmGdxre0lhQgbLxuiFPLdIWo8fTRQJlj7GIGXti54Q3',
    'selfie_segmentation_solution_simd_wasm_bin.wasm': 'sha384-cceBeRPjr7qYiOjqqsQ0LszvtPcMLLd5WK+KrqJIC/7/e3AMb9+ISw0AU1sFGnVP',
    'selfie_segmentation_solution_wasm_bin.js': 'sha384-vCokyqNes9sZdEbsmv1tuNsUsrbLFZCLWgRAq6NKTNVPBpHAj0HbKFdc1cT5NcSW',
    'selfie_segmentation_solution_wasm_bin.wasm': 'sha384-Zu5Kh7e3gHmKeo1qktdo1iyMS67Iqigue89LNW8HhId7xW5YHH6LgmYGxny4XbFh',
  },
};

export const CUTOUT_DEFAULTS = {
  // one number for each level, the best first
  input: [256, 192, 160],        // px wide: what the model is given
  output: [640, 480, 320],       // px wide: the picture of the person
  caps: [30, 24, 20],            // times a second at most
  feather: [2, 1, 1],            // px of the input the edge is blurred by
  low: 0.3, high: 0.7,           // less sure than `low` is not the person, surer than `high` is
  core: 0.9, inset: [3, 2, 2],   // the colours are the person's own from so solid on, and so many px of the input further in
  sides: 0.07,                   // a shoulder that goes out of the camera's picture fades over this much of its width, and is not cut off straight
  slow: 20, patience: 3,         // fewer times a second than this for so many seconds: one level down
};

/** How sure (0 to 255, one a pixel) -> how solid (0 to 1): a soft step from low to high, then a blur of r px */
export function softEdge(sure, w, h, { low = 0.3, high = 0.7, blur = 0, out = new Float32Array(w * h), spare = new Float32Array(w * h) } = {}) {
  const n = w * h, k = 1 / (high - low);
  for (let i = 0; i < n; i++) { const t = Math.max(0, Math.min(1, (sure[i] / 255 - low) * k)); out[i] = t * t * (3 - 2 * t); }
  return blur > 0 ? blurred(out, w, h, blur, out, spare) : out;
}
function blurred(from, w, h, r, out, spare) {
  const d = 2 * r + 1;
  for (let y = 0; y < h; y++) for (let x = 0, o = y * w; x < w; x++) { let s = 0; for (let j = -r; j <= r; j++) s += from[o + Math.max(0, Math.min(w - 1, x + j))]; spare[o + x] = s / d; }
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) { let s = 0; for (let j = -r; j <= r; j++) s += spare[Math.max(0, Math.min(h - 1, y + j)) * w + x]; out[y * w + x] = s / d; }
  return out;
}

/** Fetches the files, each from the first address whose file has the right hash -> what the model is started with */
async function fetchModel({ roots, hashes }) {
  const simd = WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
  const names = Object.keys(hashes).filter(n => !n.includes('_wasm_bin.') || n.includes('_simd_') === simd), urls = {};
  const get = async name => {
    let last;
    for (const root of roots) try {
      const r = await fetch(root + name, { integrity: hashes[name], credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
      const type = name.endsWith('.js') ? 'text/javascript' : name.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream';
      urls[name] = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type })); return;
    } catch (e) { last = e; }
    throw last;
  };
  const drop = () => { for (const u of Object.values(urls)) URL.revokeObjectURL(u); };
  const all = await Promise.allSettled(names.map(get)), bad = all.find(a => a.status === 'rejected');
  if (bad) { drop(); throw bad.reason; }
  return { urls, drop };
}

const runScript = src => new Promise((done, fail) => { const s = document.createElement('script'); s.src = src; s.onload = () => { s.remove(); done(); }; s.onerror = () => { s.remove(); fail(new Error('cutout: script')); }; document.head.append(s); });

/** The real thing: {find(canvas) -> Promise<something drawImage takes, its alpha is how sure>, close()} */
async function startModel(files) {
  const { urls, drop } = await fetchModel(files);
  try {
    if (!globalThis.SelfieSegmentation) await runScript(urls['selfie_segmentation.js']);
    const seg = new globalThis.SelfieSegmentation({ locateFile: name => urls[name] ?? name }); let mask = null;
    seg.setOptions({ modelSelection: 0, selfieMode: false }); seg.onResults(r => { mask = r.segmentationMask; });
    await seg.initialize();
    // the first look takes the longest, and only after it every file has been read
    const c = document.createElement('canvas'); c.width = c.height = 64; c.getContext('2d').fillRect(0, 0, 64, 64); await seg.send({ image: c });
    return { find: async canvas => { mask = null; await seg.send({ image: canvas }); return mask; }, close: () => seg.close() };
  } finally { drop(); }
}

/**
 * @param {object} options   CUTOUT_DEFAULTS, and: level (0 the best, to begin with), files (CUTOUT_FILES, or your own copy of them),
 *   loader() -> Promise<{find(canvas), close()}>: another way to find the person
 */
export function createCutout(options = {}) {
  const o = { ...CUTOUT_DEFAULTS, files: CUTOUT_FILES, ...options }, last = o.input.length - 1;
  const paper = (w, h, read) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return [c, c.getContext('2d', read ? { willReadFrequently: true } : undefined)]; };
  let model = null, loading = null, level = Math.max(0, Math.min(last, o.level ?? 0)), size = '', at = 0, rate = 0, slow = 0, busy = false, ready = false, turn = 0;
  let input, inputG, frame, frameG, soft, softG, look = { bright: 1, smooth: 0, tint: null }, read, readG, mask, maskG, maskData, core, coreG, coreData, picture, pictureG, inner, innerG, smear, smearG, solid, deep, spare, sure;
  const fit = (vw, vh, w = o.input[level]) => {
    const key = `${vw}x${vh}@${level}:${w}`; if (key === size) return; size = key;
    const h = Math.max(1, Math.round(w * vh / vw)), pw = o.output[level], ph = Math.max(1, Math.round(pw * vh / vw));
    [input, inputG] = paper(w, h); [read, readG] = paper(w, h, true); [mask, maskG] = paper(w, h); [core, coreG] = paper(w, h); maskData = maskG.createImageData(w, h); coreData = coreG.createImageData(w, h);
    [picture, pictureG] = paper(pw, ph); [frame, frameG] = paper(pw, ph); [inner, innerG] = paper(pw, ph); [smear, smearG] = paper(pw / 16, ph / 16); [soft, softG] = paper(pw / 4, ph / 4);
    solid = new Float32Array(w * h); deep = new Float32Array(w * h); spare = new Float32Array(w * h); sure = new Uint8ClampedArray(w * h); ready = false;
  };
  /** source is w x h; `found` its mask, drawn or as bytes */
  const cut = (source, found) => {
    const w = input.width, h = input.height, pw = picture.width, ph = picture.height;
    if (found.length === w * h) sure.set(found);
    else { readG.globalCompositeOperation = 'copy'; readG.drawImage(found, 0, 0, w, h); const d = readG.getImageData(0, 0, w, h).data; for (let i = 0; i < sure.length; i++) sure[i] = d[i * 4 + 3]; }
    softEdge(sure, w, h, { low: o.low, high: o.high, blur: o.feather[level], out: solid, spare });
    blurred(solid, w, h, o.inset[level], deep, spare);
    for (let x = 0, n = o.sides * w; x < n; x++) { const t = (x + 0.5) / n, k = t * t * (3 - 2 * t); for (let y = 0; y < h; y++) { solid[y * w + x] *= k; solid[y * w + w - 1 - x] *= k; } }
    for (let i = 0, k = 1 / (1 - o.core); i < solid.length; i++) { maskData.data[i * 4 + 3] = Math.round(solid[i] * 255); coreData.data[i * 4 + 3] = Math.round(Math.max(0, (deep[i] - o.core) * k) * 255); }
    maskG.putImageData(maskData, 0, 0); coreG.putImageData(coreData, 0, 0);
    // the person without their edge, and the same spread outwards
    innerG.globalCompositeOperation = 'copy'; innerG.drawImage(source, 0, 0, pw, ph); innerG.globalCompositeOperation = 'destination-in'; innerG.drawImage(core, 0, 0, pw, ph);
    smearG.globalCompositeOperation = 'copy'; smearG.drawImage(inner, 0, 0, smear.width, smear.height);
    const g = pictureG; g.globalCompositeOperation = 'copy'; g.drawImage(inner, 0, 0);
    g.globalCompositeOperation = 'destination-over'; const s = pw / smear.width;
    for (const r of [0, s * 0.5, s, s * 1.5]) for (const [x, y] of r ? [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]] : [[0, 0]]) g.drawImage(smear, x * r, y * r, pw, ph);
    // where nothing of the person is near, what the camera saw: a thin strand of hair
    g.drawImage(source, 0, 0, pw, ph);
    // all of it is solid here, so these sums are those of the colours alone
    if (look.smooth > 0) { softG.drawImage(picture, 0, 0, soft.width, soft.height); g.globalCompositeOperation = 'source-over'; g.globalAlpha = Math.min(1, look.smooth) * 0.5; g.drawImage(soft, 0, 0, pw, ph); g.globalAlpha = 1; }
    const bright = look.bright ?? 1, tint = (look.tint ?? [1, 1, 1]).map(v => Math.round(Math.max(0, Math.min(1, v * Math.min(1, bright))) * 255));
    if (bright > 1) { frameG.globalCompositeOperation = 'copy'; frameG.drawImage(picture, 0, 0); frameG.globalCompositeOperation = 'source-over'; g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.min(1, bright - 1); g.drawImage(frame, 0, 0); g.globalAlpha = 1; }
    if (tint.some(v => v < 255)) { g.globalCompositeOperation = 'multiply'; g.fillStyle = `rgb(${tint})`; g.fillRect(0, 0, pw, ph); }
    g.globalCompositeOperation = 'destination-in'; g.drawImage(mask, 0, 0, pw, ph); g.globalCompositeOperation = 'source-over';
    ready = true;
  };
  const pace = ms => {
    const now = 1000 / ms; rate = rate ? rate + (now - rate) * 0.15 : now;
    if (rate < o.slow && level < last) { slow += ms / 1000; if (slow >= o.patience) { level++; slow = rate = 0; } } else slow = 0;
  };
  const api = {
    get picture() { return ready ? picture : null; }, get ready() { return ready; }, get loaded() { return !!model; }, get level() { return level; }, get rate() { return rate; },
    get look() { return look; }, set look(v) { look = { ...look, ...v }; },
    load() {
      const mine = turn;
      return loading ??= Promise.resolve().then(() => o.loader ? o.loader() : startModel(o.files))
        .then(m => { if (mine !== turn) { m.close?.(); throw new Error('cutout: released'); } model = m; }).catch(e => { if (mine === turn) loading = null; throw e; });
    },
    /** source: a playing <video> or a canvas. -> Promise<true> when there is a new picture */
    async step(source, now = performance.now()) {
      const vw = source.videoWidth || source.width, vh = source.videoHeight || source.height;
      if (!model || busy || !vw || !vh || source.readyState < 2 || now - at < 1000 / o.caps[level] - 2) return false;
      const gap = at ? now - at : 0, mine = turn; at = now; busy = true;
      try {
        fit(vw, vh);
        // kept: by the time the mask is there the camera has gone on, and the edge would lag behind a person who moves
        frameG.drawImage(source, 0, 0, frame.width, frame.height); inputG.drawImage(source, 0, 0, input.width, input.height);
        const found = await model.find(input); if (!found || mine !== turn || !model) return false;
        cut(frame, found); if (gap && gap < 2000) pace(gap); return true;
      } finally { busy = false; }
    },
    /** From plain data, without the model: a picture and how sure, one byte a pixel, `width` x `height` of them */
    cutWith(source, found, width, height) { fit(width, height, width); cut(source, found); return picture; },
    stop() { turn++; ready = false; at = rate = slow = 0; size = ''; if (loading && !model) loading = null; },
    release() { const m = model; api.stop(); model = loading = null; try { Promise.resolve(m?.close?.()).catch(() => {}); } catch { /* closed already */ } },
  };
  return api;
}
