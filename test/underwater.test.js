// Under-water sound without a browser: what is made, what is stopped, and that nothing is left. How it sounds is measured in underwater.mjs.
import test from 'node:test'; import assert from 'node:assert/strict';
import { createUnderwater, underwaterMix, UNDERWATER_DEFAULTS } from '../src/av/underwater.js'; import { createSound } from '../src/av/sound.js';

/** An AudioContext that only remembers: which nodes are still plugged in, which sources still play, and how many were ever made. */
function fake() {
  const nodes = [];
  const param = () => ({ value: 0, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} });
  const node = kind => { const n = { kind, to: [], started: false, stopAt: null, onended: null, gain: param(), frequency: param(), Q: param(), pan: param(), playbackRate: param(), threshold: param(), ratio: param(),
    connect(d) { this.to.push(d); return d; }, disconnect() { this.to = []; }, start() { this.started = true; }, stop(t = 0) { this.stopAt = t; } }; nodes.push(n); return n; };
  class Context {
    state = 'running'; sampleRate = 100; currentTime = 0; destination = {};
    createGain = () => node('gain'); createBiquadFilter = () => node('filter'); createDynamicsCompressor = () => node('squash'); createStereoPanner = () => node('pan'); createConvolver = () => node('echo');
    createOscillator = () => node('osc'); createBufferSource = () => node('source');
    createBuffer(c, n) { const d = Array.from({ length: c }, () => new Float32Array(n)); return { getChannelData: i => d[i] }; }
    resume() { this.state = 'running'; } suspend() { this.state = 'suspended'; } close() { this.state = 'closed'; }
  }
  /** Nodes of this part that are still connected (the ones `sound` made for itself come first and stay). */
  const plugged = from => nodes.slice(from).filter(n => n.to.length);
  return { Context, nodes, plugged };
}
function setup(t, opts) {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const f = fake(), sound = createSound({ Context: f.Context }), water = createUnderwater({ sound, ...opts });
  // like the real one, a source that has been told to stop says so once the clock is past that time
  const ends = () => { for (const n of f.nodes) if (n.stopAt !== null && !n.over && n.stopAt <= sound.context.currentTime) { n.over = true; n.onended?.(); } };
  return { f, sound, water, run(seconds) { for (let i = 0; i < seconds * 10; i++) { if (sound.context?.state === 'running') { sound.context.currentTime += .1; ends(); } t.mock.timers.tick(100); } } };
}
const made = (f, kind, from) => f.nodes.slice(from).filter(n => n.kind === kind);

test('underwater: nearer the surface the wash is louder, faster swimming rushes more', () => {
  assert.ok(underwaterMix(0).wash > underwaterMix(5).wash && underwaterMix(5).wash > underwaterMix(30).wash); assert.equal(underwaterMix(30).wash, underwaterMix(500).wash);
  assert.ok(underwaterMix(3, 0, { ...UNDERWATER_DEFAULTS, surfaceReach: 6 }).wash < underwaterMix(3).wash, 'the game says how far the surface carries');
  assert.equal(underwaterMix(1, 0).rush, 0); assert.ok(underwaterMix(1, 1).rush > 0 && underwaterMix(1, 2).rush > underwaterMix(1, 1).rush); assert.equal(underwaterMix(1, 4).rush, underwaterMix(1, 99).rush);
  for (const v of Object.values(underwaterMix(NaN, NaN))) assert.ok(Number.isFinite(v));
  for (const k of ['bells', 'drone', 'whales']) assert.equal(UNDERWATER_DEFAULTS[k], false, k + ' is off until asked for');
});

test('underwater: before the first tap nothing happens and nothing breaks; it starts by itself after it', t => {
  const { f, sound, water, run } = setup(t);
  water.update({ under: true, depth: 2, speed: 1 }); run(3); assert.equal(water.on, false); assert.equal(f.nodes.length, 0, 'no AudioContext of its own');
  sound.start(); const from = f.nodes.length; water.update({ under: true }); assert.equal(water.on, true); assert.ok(made(f, 'source', from).length === 2 && made(f, 'source', from).every(n => n.started));
  createUnderwater({}).update({ under: true });
});

test('underwater: into the direct way, so muffle() does not swallow it', t => {
  const { f, sound, water } = setup(t); sound.start(); sound.muffle(1); water.update({ under: true });
  assert.ok(f.nodes.some(n => n.to.includes(sound.direct)) && !f.nodes.slice(f.nodes.indexOf(sound.direct) + 1).some(n => n.to.includes(sound.out)));
});

test('underwater: going under and coming up; above water no source and no timer is left', t => {
  const { f, sound, water, run } = setup(t); sound.start(); const from = f.nodes.length;
  water.update({ under: false }); run(1); assert.equal(f.nodes.length, from, 'nothing is made above water');
  water.update({ under: true, depth: 3 }); run(8); assert.ok(made(f, 'osc', from).length > 5, 'bubbles came');
  water.update({ under: false }); assert.equal(water.on, true, 'still fading'); const before = f.nodes.length; run(1);
  assert.equal(water.on, false); assert.deepEqual(f.plugged(from), []); assert.ok(made(f, 'source', from).every(n => n.stopAt !== null)); run(20); assert.equal(f.nodes.length, before, 'no timer makes anything any more');
});

test('underwater: bobbing at the surface keeps one set of sources', t => {
  const { f, sound, water, run } = setup(t); sound.start(); const from = f.nodes.length;
  for (let i = 0; i < 40; i++) { water.update({ under: i % 2 === 0 }); run(.1); }
  water.update({ under: true }); assert.equal(made(f, 'source', from).length, 2); run(2); assert.equal(water.on, true, 'the fade out that was called off does not stop it');
});

test('underwater: pause makes nothing pile up, and it goes on afterwards', t => {
  const { f, sound, water, run } = setup(t); sound.start(); water.update({ under: true }); run(3);
  sound.context.suspend(); const n = f.nodes.length; run(60); assert.equal(f.nodes.length, n); sound.context.resume(); run(12); assert.ok(f.nodes.length > n);
});

test('underwater: bells, drone and whales only when asked, and the echo with them', t => {
  const { f, sound, water, run } = setup(t); sound.start(); const from = f.nodes.length; water.update({ under: true }); run(30);
  assert.equal(made(f, 'echo', from).length, 0); assert.equal(made(f, 'osc', from).filter(n => n.type === 'triangle').length, 0);
  water.set({ whales: true, bells: true, drone: true }); run(60); assert.equal(made(f, 'echo', from).length, 1); assert.ok(made(f, 'osc', from).some(n => n.type === 'triangle'));
  const held = () => made(f, 'osc', from).filter(n => n.stopAt === null && [73.42, 110, 164.81, 246.94, 369.99].includes(n.frequency.value));
  assert.equal(held().length, 5); water.set({ drone: false }); run(1); assert.equal(held().length, 0, 'the drone stops when switched off'); water.set({ drone: true }); run(1); assert.equal(held().length, 5);
  water.destroy(); run(1); assert.deepEqual(f.plugged(from), []); assert.deepEqual(made(f, 'osc', from).filter(n => n.stopAt === null), []);
});

test('underwater: made and thrown away again and again, nothing stays', t => {
  const { f, sound, run } = setup(t); sound.start(); const from = f.nodes.length;
  for (let i = 0; i < 10; i++) { const w = createUnderwater({ sound, drone: true }); w.update({ under: true }); run(i % 3); if (i % 2) w.update({ under: false }); w.destroy(); w.destroy(); w.update({ under: true }); run(1); assert.equal(w.on, false); }
  assert.deepEqual(f.plugged(from), []); const n = f.nodes.length; run(30); assert.equal(f.nodes.length, n);
  assert.deepEqual(made(f, 'osc', from).concat(made(f, 'source', from)).filter(s => s.stopAt === null), []);
});
