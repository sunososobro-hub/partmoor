import test from 'node:test'; import assert from 'node:assert/strict'; import { createSender, createFollower } from '../src/net/follow.js';
/** Somebody walks a path for `sec` seconds; the other sees it `lag` ms later. -> messages a second, and how far off the picture is */
function run(path, { sec = 60, lag = 80, far = false, fps = 60 } = {}) {
  const s = createSender(), f = createFollower(), mail = [], off = []; let n = 0;
  for (let i = 0; i < sec * fps; i++) { const now = i * 1000 / fps, at = path(now / 1000), m = s.step(now, at, far); if (m) { n++; mail.push([now + lag, m]); } while (mail[0]?.[0] <= now) f.push(now, mail.shift()[1]); const p = f.step(now, 1 / fps); if (p && now > 1000) off.push(Math.hypot(p.x - at.x, p.z - at.z)); }
  return { rate: n / sec, n, mean: off.reduce((a, b) => a + b, 0) / off.length, max: Math.max(...off) };
}
test('standing still sends one message', () => assert.equal(run(() => ({ x: 3, z: 4, turn: 1 })).n, 1));
test('running straight: under one a second and close to the truth', () => { const r = run(t => ({ x: t * 5, z: 0, turn: 0 })); assert.ok(r.rate < 1, String(r.rate)); assert.ok(r.max < 1.5, String(r.max)); });
test('running in a zigzag: never over two a second besides stops, still believable', () => { const r = run(t => ({ x: t * 4, z: Math.sin(t * 1.5) * 4, turn: Math.cos(t * 1.5) })); assert.ok(r.rate <= 2.1, String(r.rate)); assert.ok(r.mean < 1, String(r.mean)); });
test('the same at 30 and 120 pictures a second', () => { for (const fps of [30, 120]) { const r = run(t => ({ x: t * 4, z: Math.sin(t * 1.5) * 4, turn: 0 }), { fps }); assert.ok(r.rate <= 2.1 && r.mean < 1, `${fps}: ${r.rate} ${r.mean}`); } });
test('a stop is told at once', () => { const r = run(t => ({ x: Math.min(t, 5) * 5, z: 0, turn: 0 }), { sec: 7 }), s = createSender(); assert.ok(r.max < 2.5, String(r.max)); let last = 0; for (let i = 0; i < 420; i++) if (s.step(i * 1000 / 60, { x: Math.min(i / 60, 5) * 5, z: 0, turn: 0 })) last = i / 60; assert.ok(last > 5 && last < 5.6, String(last)); });
test('far away: one in five seconds at most', () => assert.ok(run(t => ({ x: t * 5, z: 0, turn: 0 }), { far: true }).n <= 13));
test('a jump is a jump; junk is no place; without news he stops', () => { const f = createFollower(); assert.equal(f.step(0, .1), null); f.push(0, { x: 0, z: 0, turn: 0, vx: 5, vz: 0 }); f.step(0, .1); f.push(10, { x: NaN }); f.push(10, null); assert.ok(f.step(9000, 1).x < 10.1); assert.equal(f.step(9000, 1).speed, 0); f.push(9000, { x: 500, z: 0, turn: 0, vx: 0, vz: 0 }); assert.equal(f.step(9000, .01).x, 500); });
test('again() sends to somebody new', () => { const s = createSender(), at = { x: 0, z: 0, turn: 0 }; assert.ok(s.step(0, at)); assert.equal(s.step(16, at), null); s.again(); assert.ok(s.step(32, at)); });
