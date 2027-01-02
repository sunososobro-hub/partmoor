// Sums of the selfie parts: refusals in words, the turn of a phone, where a figure stands, the edge. The page is in test/selfie.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import { cameraTrouble, readRefusal, isInsideApp } from '../src/av/selfie/frontcam.js';
import { softEdge, CUTOUT_FILES } from '../src/av/selfie/cutout.js';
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
