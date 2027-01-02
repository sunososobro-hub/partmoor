// Sums of the selfie parts: refusals in words, the turn of a phone, where a figure stands, the edge. The page is in test/selfie.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import { cameraTrouble, readRefusal, isInsideApp } from '../src/av/selfie/frontcam.js';
import { softEdge, trimMask, lookTables, CUTOUT_FILES, CUTOUT_DEFAULTS } from '../src/av/selfie/cutout.js';
import { PORTRAIT_FILES, portraitTrouble, finishPortrait } from '../src/av/selfie/portrait.js';
import { createFigure } from '../src/av/selfie/photo.js';
import { createPhoneTurn, glassDirection } from '../src/av/selfie/phoneturn.js';
const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`), RAD = Math.PI / 180;

test('why there is no camera', () => {
  assert.equal(cameraTrouble({ navigator: { mediaDevices: { getUserMedia() {} } }, secure: true }), '');
  assert.equal(cameraTrouble({ navigator: {}, secure: false }), 'insecure'); assert.equal(cameraTrouble({ navigator: { mediaDevices: {} }, secure: true }), 'missing');
  const e = name => ({ name });
  assert.equal(readRefusal(e('NotAllowedError')), 'denied'); assert.equal(readRefusal(e('NotAllowedError'), { framed: true }), 'framed'); assert.equal(readRefusal(e('NotAllowedError'), { inside: true }), 'inside');
  assert.equal(readRefusal(e('NotFoundError'), { inside: true }), 'none'); assert.equal(readRefusal(e('NotReadableError')), 'busy'); assert.equal(readRefusal(null), 'failed');
});
test('browsers inside other apps', () => {
  for (const a of ['Mozilla/5.0 (iPhone) Safari Line/14.1.0', 'Mozilla/5.0 Instagram 300.0', 'Mozilla/5.0 (iPhone) Barcelona 312.0', 'Mozilla/5.0 [FBAN/FBIOS;FBAV/440.0]', 'Mozilla/5.0 (Linux; Android 14; wv) Chrome/120']) assert.ok(isInsideApp(a), a);
  for (const a of ['Mozilla/5.0 (iPhone) Version/17.0 Mobile Safari/604.1', 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120 Mobile Safari/537.36', 'Mozilla/5.0 (Windows) OnlineShop']) assert.ok(!isInsideApp(a), a);
});
test('every file of the model has a fixed version and a hash', () => {
  for (const r of CUTOUT_FILES.roots) assert.ok(r.startsWith('https://') && r.includes('@' + CUTOUT_FILES.version + '/') && !/latest/.test(r), r);
  for (const [f, h] of Object.entries(CUTOUT_FILES.hashes)) assert.match(h, /^sha384-[A-Za-z0-9+/]{64}$/, f); assert.equal(Object.keys(CUTOUT_FILES.hashes).length, 7);
});
test('the edge: nothing of the room, all of the person, soft in between', () => {
  const w = 12, h = 4, sure = Uint8Array.from({ length: w * h }, (_, i) => i % w < 6 ? 30 : 250), e = softEdge(sure, w, h, { blur: 1 });
  near(e[0], 0); near(e[w - 1], 1); assert.ok(e[5] > 0 && e[5] < 1 && e[6] > e[5]); near(softEdge(Uint8Array.of(127.5), 1, 1)[0], 0.5, 0.02);
});
test('a figure keeps its shape, stands on the lower edge, and stays within reach', () => {
  for (const shape of [3 / 4, 4 / 3, 9 / 16]) for (const [W, H] of [[390, 760], [844, 390], [1280, 720]]) {
    const f = createFigure(); f.place(W, H, shape); const b = f.box(W, H);
    near(b.w / b.h, shape); near(b.y + b.h, H, 0.01); assert.ok(f.at.x > 0.5 && f.at.mirror && b.h <= H * 0.62 + 0.01); assert.ok(f.hit(b.x + 2, b.y + 2, W, H) && !f.hit(b.x - 2, b.y + 2, W, H));
    f.move(9, -9); assert.deepEqual([f.at.x, f.at.y], [1, 0]); f.scaleTo(99); assert.equal(f.at.scale, 2.2); f.scaleTo(0); assert.equal(f.at.scale, 0.4);
  }
});
test('the phone turns the view, smoothed, and not by noise', async () => {
  const t = createPhoneTurn(), run = n => { let r; for (let i = 0; i < n; i++) r = t.step(1 / 60); return r; };
  t.feed({ alpha: 40, beta: 85, gamma: 0 }); near(run(5).yaw, 0);
  t.feed({ alpha: 10, beta: 85, gamma: 0 }); const early = run(4).yaw; assert.ok(early > 0.02 && early < 24 * RAD, 'eases in'); near(run(200).yaw, 30 * RAD, 2 * RAD);    // alpha falls as the phone turns clockwise
  t.feed({ alpha: 70, beta: 85, gamma: 0 }); near(run(200).yaw, -30 * RAD, 2 * RAD);
  t.feed({ alpha: 70.05, beta: 85.05, gamma: 0 }); near(run(200).yaw, -30 * RAD, 2 * RAD);
  t.feed({ alpha: 40, beta: 75, gamma: 0 }); near(run(200).pitch, 10 * RAD, RAD); t.feed({ alpha: 40, beta: 20, gamma: 0 }); near(run(200).pitch, 20 * RAD, 1e-3); t.feed({ alpha: 40, beta: 150, gamma: 0 }); near(run(200).pitch, -20 * RAD, 1e-3);
  assert.equal(t.feed({ alpha: null, beta: null, gamma: null }), false); assert.equal(t.feed(null), false);
  const [a, b] = [glassDirection(40, 0, 90), glassDirection(10, 0, 90)]; near(Math.atan2(Math.sin(b.heading - a.heading), Math.cos(b.heading - a.heading)), 30 * RAD);   // on its side: the same turn
});
test('an iPhone is asked in the press; refused, it is asked again', async () => {
  let asked = 0, answer = 'denied'; const heard = new Set(), keep = [globalThis.DeviceOrientationEvent, globalThis.addEventListener, globalThis.removeEventListener];
  globalThis.DeviceOrientationEvent = { requestPermission: () => { asked++; return Promise.resolve(answer); } }; globalThis.addEventListener = (n, f) => heard.add(f); globalThis.removeEventListener = (n, f) => heard.delete(f);
  try {
    const t = createPhoneTurn(); t.ask(); assert.equal(asked, 1, 'before any await'); await t.ask(); await 0; t.stop(); assert.equal(heard.size, 0);
    answer = 'granted'; t.ask(); assert.equal(asked, 2); t.start(); await new Promise(r => setTimeout(r)); assert.ok(t.listening && heard.size === 1); t.stop(); assert.ok(!t.listening && heard.size === 0); assert.equal(t.step(1).yaw, 0);
  } finally { [globalThis.DeviceOrientationEvent, globalThis.addEventListener, globalThis.removeEventListener] = keep; }
});
test('the careful one: fixed versions with a hash each, and not on every device', () => {
  for (const [name, { roots, path, hash, bytes }] of Object.entries(PORTRAIT_FILES)) { assert.match(path, /^(@[\w-]+\/)?[\w-]+@\d+\.\d+\.\d+\//, name); assert.match(hash, /^sha384-[A-Za-z0-9+/]{64}$/, name); assert.ok(bytes > 1000 && roots.every(r => r.startsWith('https://')), name); }
  const env = (navigator, more) => ({ env: { navigator, Worker: class {}, WebAssembly, ...more } });
  assert.equal(portraitTrouble(env({})), '', 'an iPhone says nothing of its memory'); assert.equal(portraitTrouble(env({ deviceMemory: 8, connection: { saveData: false } })), '');
  assert.equal(portraitTrouble(env({ connection: { saveData: true } })), 'saving'); assert.equal(portraitTrouble(env({ deviceMemory: 2 })), 'memory'); assert.equal(portraitTrouble({ ...env({ deviceMemory: 2 }), memory: 1 }), '');
  assert.equal(portraitTrouble(env({}, { Worker: undefined })), 'missing'); assert.equal(portraitTrouble(env({}, { WebAssembly: undefined })), 'missing');
});
// somebody dark red in front of a white wall (135 to 235 away from them), the camera twice as fine as the matte; the edge column is half of each
const posed = ({ hole = false, stray = false } = {}) => {
  const mw = 64, mh = 48, w = 128, h = 96, matte = new Float32Array(mw * mh), rgba = new Uint8ClampedArray(w * h * 4), guard = new Uint8Array(mw * mh), at = (x, y) => x > 20 && x < 44 && y > 12 ? 1 : (x === 20 || x === 44) && y > 12 ? 0.5 : 0;
  for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) { const i = y * mw + x; matte[i] = at(x, y); guard[i] = x > 16 && x < 48 && y > 8 ? 255 : 0; if (hole && Math.hypot(x - 32, y - 34) < 4) matte[i] = 0; if (stray && x > 55 && y < 8) matte[i] = 1; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const t = at(x >> 1, y >> 1), p = (y * w + x) * 4; [120, 20, 20].forEach((v, k) => { rgba[p + k] = v * t + 255 * (1 - t); }); rgba[p + 3] = 255; }
  return { rgba, w, h, matte, mw, mh, guard, gw: mw, gh: mh, haze: 0.06 };
};
test('the careful edge has the colour of the person and nothing of the wall', () => {
  const job = posed(), d = finishPortrait(job); let soft = 0;
  for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; if (a > 0.02) for (const [k, v] of [120, 20, 20].entries()) assert.ok(a * Math.abs(d[i + k] - v) < 20, `${d.slice(i, i + 4)}`); if (a > 0.1 && a < 0.9) soft++; }
  assert.ok(soft > 50); assert.deepEqual([...d.slice(0, 4)], [0, 0, 0, 0]); assert.equal(d[(60 * 128 + 64) * 4 + 3], 255);
});
test('no hole in the middle of somebody, and a thing elsewhere in the room goes', () => {
  const alpha = (d, x, y) => d[(y * 128 + x) * 4 + 3];
  assert.equal(alpha(finishPortrait(posed({ hole: true })), 64, 68), 255); assert.equal(alpha(finishPortrait({ ...posed({ hole: true }), guard: null }), 64, 68), 0);
  assert.equal(alpha(finishPortrait(posed({ stray: true })), 120, 6), 0); assert.equal(alpha(finishPortrait({ ...posed({ stray: true }), guard: null }), 120, 6), 255);
  const wide = finishPortrait({ ...posed(), sides: 0.3 }); assert.ok(alpha(wide, 50, 60) === 255 && alpha(wide, 64, 60) === 255);
});
test('the worker gets it as text: it needs nothing from outside itself', () => {
  const alone = new Function(`'use strict'; return (${finishPortrait});`)(); assert.deepEqual(alone(posed({ hole: true })), finishPortrait(posed({ hole: true })));
});
test('a rough mask moves to the edge of the picture, and stays where the picture has none', () => {
  const w = 40, h = 20, light = Float32Array.from({ length: w * h }, (_, i) => i % w < 20 ? 0.9 : 0.1), mask = Float32Array.from({ length: w * h }, (_, i) => i % w < 17 ? 0 : 1), out = trimMask(mask, light, w, h, { r: 4 }), row = 10 * w;
  assert.ok(out[row + 20] > 0.95 && out[row + 20] - out[row + 19] > 0.3 && out[row + 15] < 0.4, [...out.slice(row + 15, row + 23)].map(v => v.toFixed(2)).join()); near(out[row + 2], 0, 1e-2); near(out[row + 37], 1, 1e-2);
  const flat = trimMask(mask, new Float32Array(w * h).fill(0.5), w, h, { r: 2 }); assert.ok(flat[row + 10] < 0.01 && flat[row + 25] > 0.99 && flat[row + 16] < flat[row + 18]);
  assert.equal(CUTOUT_DEFAULTS.trim, 0, 'who does not ask for it keeps the edge they had');
});
test('light skin gets its shape back, and brighter never means flat white', () => {
  const same = lookTables()[0]; for (const v of [0, 100, 255]) assert.equal(same[v], v); assert.deepEqual(lookTables({ calm: 1 }, 0)[0], same, 'somebody well lit is left alone');
  const calm = lookTables({ calm: 1 }, 1)[0]; assert.ok(calm[255] < 232 && calm[255] - calm[225] > 30, 'the light parts are further apart than they were'); for (let i = 1; i < 256; i++) assert.ok(calm[i] >= calm[i - 1]);
  const old = lookTables({ bright: 1.4 })[0], now = lookTables({ bright: 1.4, calm: 1 })[0]; assert.equal(old[200], 255); assert.ok(now[200] > 200 && now[254] < 255 && now[225] > now[200]);
  const [r, , b] = lookTables({ bright: 0.5, tint: [1, 1, 0.5] }); assert.deepEqual([r[200], b[200]], [100, 50]);
});
