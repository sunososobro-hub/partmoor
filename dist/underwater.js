/* partmoor 0.59.0 underwater | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Under-water sound made on the spot, no files: a dull rumble, the wash of the surface above, the rush of one's own swimming, bubbles,
 * and, each only when asked for, bells, a long drone and whales far off. Plays through the game's `sound`: its AudioContext, its volume
 * and mute, its first tap and its pause. Above water nothing runs: no source, no timer.
 *
 * Ported and rewritten from source/src/audio.js of https://github.com/Noniv/abyssal-garden (commit a596354eff400d458bc2aeb9bdf5e0a9734b2bcf):
 *
 * MIT License
 *
 * Copyright (c) 2026 Maksymilian Dendura
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE. */

const { clamp01 } = (() => {
// Small sums that several parts need. Not a part: no state, no three.js, no DOM, no imports. build.mjs copies what a part asks
// for into its dist/ file, where nothing else can see it. Two sums belong together here only if they give the very same bits.
// Not named like TSL nodes (smoothstep…): a part's `const { smoothstep } = TSL` would hide ours without a word.

/** x held between a and b; a NaN stays a NaN. */
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
/** x held between 0 and 1; a NaN stays a NaN. */
const clamp01 = x => Math.max(0, Math.min(1, x));
/** The smooth S between 0 and 1, for a t already known to lie there: nothing is held. */
const smoothCurve = t => t * t * (3 - 2 * t);
/** smoothCurve of x, held between 0 and 1 first. */
const smooth01 = x => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
/** 0 at a, 1 at b, smooth between and held outside; b below a runs the other way. */
const smoothBetween = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
return { clamp01 };
})();

const UNDERWATER_DEFAULTS = {
  volume: 1,           // 0 to 1: of all of this, on top of the volume of `sound`
  fadeIn: .6,          // seconds, going under
  fadeOut: .5,         // seconds, coming up
  surfaceReach: 30,    // metres: deeper than this the surface is no longer heard getting louder
  fullSpeed: 4,        // metres per second at which the rush of swimming is at its loudest
  bells: false,        // soft high notes now and then
  drone: false,        // a held chord
  whales: false,       // calls far off
  noiseSeconds: 7,
};

/** How loud each layer is at this depth (metres) and speed (m/s): {wash, rush, rushHz, stroke}. */
function underwaterMix(depth = 0, speed = 0, o = UNDERWATER_DEFAULTS) {
  const near = clamp01(1 - (depth || 0) / o.surfaceReach), k = clamp01((speed || 0) / o.fullSpeed);
  return { wash: .25 + .55 * near * near, rush: .5 * k ** 1.2, rushHz: 220 + 360 * k, stroke: .5 + .7 * k };
}

const BELL_NOTES = [0, 2, 5, 7, 9, 12, 14, 17, 19];   // D major pentatonic, in semitones above A4

/**
 * @param {object} opts  UNDERWATER_DEFAULTS, plus:
 *   sound     what createSound() returned (required)
 *   random    () -> 0..1, Math.random by default
 * @returns underwater
 *   update({under, depth, speed})   every frame: is the head under water, metres below the surface, swimming speed in m/s
 *   set({volume, bells, drone, whales, ...})   change any option while playing
 *   on                              true while anything of this is playing (also while it fades out)
 *   destroy()                       stops everything; the object does nothing afterwards
 * The game's own other sounds are its business: call sound.muffle() for them. This part is not touched by muffle.
 */
function createUnderwater(opts = {}) {
  const o = { ...UNDERWATER_DEFAULTS, ...opts }, rnd = opts.random || Math.random, between = (a, b) => a + rnd() * (b - a);
  let under = false, depth = 0, speed = 0, g = null, timer = null, ending = null, gone = false, noiseOf = null, noise = null, echo = null;
  const sound = opts.sound;

  const loudness = () => clamp01(o.volume) * .6;   // above 1 the peaks would clip
  /** A stereo buffer that lasts as long as the context does: making it takes a moment, so it is made once. */
  function buffer(ac, seconds, fill) {
    const n = Math.round(ac.sampleRate * seconds), b = ac.createBuffer(2, n, ac.sampleRate);
    for (let c = 0; c < 2; c++) fill(b.getChannelData(c), n, ac.sampleRate);
    return b;
  }
  // brown noise whose end runs into its start
  const brown = (d, n) => { const over = Math.min(4096, n); for (let i = 0, b = 0; i < n + over; i++) { b = (b + .02 * (rnd() * 2 - 1)) / 1.02; if (i < n) d[i] = b * 3.5; else { const k = (i - n) / over; d[i - n] = d[i - n] * k + b * 3.5 * (1 - k); } } };
  // the echo of a large space: noise that dies away and gets darker
  const tail = (d, n, sr) => { for (let i = 0, b = 0; i < n; i++) { const t = i / sr; b += (rnd() * 2 - 1 - b) * (.04 + .5 * Math.exp(-t * 2)); d[i] = b * (1 - Math.exp(-t * 30)) * Math.exp(-t * 1.5) * (1 - i / n); } };

  const gain = (ac, v, to) => { const n = ac.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
  const filter = (ac, type, frequency, q, to) => { const n = ac.createBiquadFilter(); n.type = type; n.frequency.value = frequency; n.Q.value = q; n.connect(to); return n; };
  const wave = (ac, frequency, to, type = 'sine') => { const n = ac.createOscillator(); n.type = type; n.frequency.value = frequency; n.connect(to); n.start(); return n; };

  /** Where the fade stands now. Worked out here, because not every browser tells the value of a ramping knob. */
  function level(t) { const f = g.fade; return f.from + (f.to - f.from) * clamp01((t - f.at) / f.seconds); }
  function fade(to, seconds) {
    const t = g.ac.currentTime, p = g.out.gain, from = level(t), s = Math.max(.01, seconds);
    p.cancelScheduledValues(t); p.setValueAtTime(from, t); p.linearRampToValueAtTime(to, t + s);
    g.fade = { from, to, at: t, seconds: s };
  }

  function build(ac, into) {
    if (noiseOf !== ac) { noiseOf = ac; noise = buffer(ac, o.noiseSeconds, brown); echo = null; }
    const out = gain(ac, 0, null), size = gain(ac, loudness(), into), all = [out, size], sources = [], voices = new Set();
    out.connect(size);
    const keep = (...n) => { all.push(...n); return n[0]; };
    const osc = (f, to) => { const n = wave(ac, f, to); sources.push(n); return keep(n); };
    const swell = (f, amount, knob) => { const d = keep(gain(ac, amount, null)); d.connect(knob); return [osc(f, d), d]; };
    const loop = (rate, ...to) => { const s = ac.createBufferSource(); s.buffer = noise; s.loop = true; s.playbackRate.value = rate; for (const n of to) s.connect(n); s.start(0, rnd() * (o.noiseSeconds - .1)); sources.push(s); return keep(s); };
    const mix = underwaterMix(depth, speed, o);
    // rumble
    const rum = keep(gain(ac, .34, out)); loop(1, keep(filter(ac, 'lowpass', 150, .7, rum))); swell(.07, .11, rum.gain); swell(.113, .08, rum.gain);
    // surface wash and the rush of swimming: the same noise at another speed, so the two loops never line up
    const wash = keep(gain(ac, mix.wash, out)), waves = keep(gain(ac, 1, wash)), washF = keep(filter(ac, 'bandpass', 420, .5, waves));
    const rush = keep(gain(ac, mix.rush, out)), rushF = keep(filter(ac, 'bandpass', mix.rushHz, .9, rush));
    loop(.63, washF, rushF); swell(.09, .3, waves.gain); swell(.151, .25, waves.gain);
    // one stroke after another: the rush rises and falls, faster when swimming faster
    const [beat, depthOfBeat] = swell(mix.stroke, mix.rush * .6, rush.gain);
    return { ac, into, out, size, all, sources, voices, wash, rush, rushF, beat, depthOfBeat, wet: null, pad: null, keep, osc, fade: { from: 0, to: 0, at: 0, seconds: 1 }, next: { bubble: ac.currentTime + .4, bell: ac.currentTime + 4, whale: ac.currentTime + 8 }, told: '' };
  }

  /** The echo and the drone are only made when something asks for them: the echo is the costly part on a phone. */
  function extras() {
    const { ac } = g, need = o.bells || o.drone || o.whales;
    if (need && !g.wet) {
      echo ||= buffer(ac, 5, tail);
      const c = ac.createConvolver(); c.buffer = echo; c.connect(g.out); g.wet = g.keep(c);
    }
    if (o.drone && !g.pad) {
      const pad = gain(ac, 0, g.out), send = gain(ac, 1.5, g.wet), own = [pad, send]; pad.connect(send);
      [73.42, 110, 164.81, 246.94, 369.99].forEach((f, i) => { const n = gain(ac, .022 - i * .003, pad); own.push(n, wave(ac, f, n), wave(ac, f + between(.03, .11), n)); });
      pad.gain.setTargetAtTime(1, ac.currentTime, 1); g.pad = { pad, own, stopping: 0 };
    } else if (!o.drone && g.pad) {
      const { pad, own } = g.pad; g.pad = null; pad.gain.setTargetAtTime(0, ac.currentTime, .2);
      for (const n of own) if (n.stop) n.stop(ac.currentTime + 1.5); else g.keep(n);
      own.find(n => n.stop).onended = () => { for (const n of own) n.disconnect(); };
    }
  }

  /** One note: the pitch slides from f0 to f1, the level rises to `loud` and dies away. It takes itself apart when done. */
  function note(t, f0, f1, seconds, loud, attack, send, type = 'sine') {
    const { ac } = g, env = gain(ac, 0, null), pan = ac.createStereoPanner?.(), s = ac.createOscillator(), nodes = [s, env];
    s.type = type; s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(f1, t + seconds); s.connect(env);
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(loud, t + attack); env.gain.setTargetAtTime(0, t + attack, (seconds - attack) / 6);
    let last = env;
    if (pan) { pan.pan.value = between(-.7, .7); env.connect(pan); nodes.push(pan); last = pan; }
    last.connect(g.out);
    if (g.wet) { const w = gain(ac, send, g.wet); last.connect(w); nodes.push(w); }
    const voice = { s, off() { for (const n of nodes) n.disconnect(); } }; g.voices.add(voice); const home = g.voices;
    s.onended = () => { voice.off(); home.delete(voice); };
    s.start(t); s.stop(t + seconds + .05);
  }

  /** Ten times a second while under water: follow depth and speed, and set off what comes now and then. */
  function tick() {
    if (!g || g.ac.state !== 'running') return;   // paused: the clock of the context stands still, nothing may pile up
    const { ac, next } = g, now = ac.currentTime, t = now + .05, mix = underwaterMix(depth, speed, o), told = `${mix.wash.toFixed(3)} ${mix.rushHz.toFixed(0)} ${mix.stroke.toFixed(2)} ${o.volume}`;
    if (told !== g.told) {
      g.told = told;
      g.wash.gain.setTargetAtTime(mix.wash, t, .5); g.rush.gain.setTargetAtTime(mix.rush, t, .3); g.rushF.frequency.setTargetAtTime(mix.rushHz, t, .3);
      g.beat.frequency.setTargetAtTime(mix.stroke, t, .3); g.depthOfBeat.gain.setTargetAtTime(mix.rush * .6, t, .3); g.size.gain.setTargetAtTime(loudness(), t, .1);
    }
    extras();
    if (t > next.bubble) {   // a burst of one to six: short rising blips, the smaller the higher and shorter
      let at = t;
      for (let n = 1 + rnd() * rnd() * 6 | 0; n--;) { const f = between(380, 1300); note(at, f, f * between(1.4, 2.2), .05 + 40 / f, between(.03, .08), .006, .12); at += between(.07, .2); }
      next.bubble = at + between(.5, 5);
    }
    if (o.bells && t > next.bell) { const f = 440 * 2 ** (BELL_NOTES[rnd() * BELL_NOTES.length | 0] / 12); note(t, f, f, 5, between(.02, .04), .03, 1.2); next.bell = t + between(2.5, 9); }
    if (o.whales && t > next.whale) {   // a phrase of two or three slow slides
      let at = t;
      for (let n = 2 + rnd() * 2 | 0; n--;) { const f = between(170, 380), d = between(1.6, 3.2); note(at, f, f * between(.6, 1.7), d, .08, d * .4, 2, 'triangle'); at += d * .8; }
      next.whale = at + between(20, 50);
    }
  }

  const stopTimer = () => { if (timer !== null) { clearInterval(timer); timer = null; } };
  /** Takes the whole graph apart, now. */
  function drop() {
    stopTimer(); if (ending !== null) { clearTimeout(ending); ending = null; }
    if (!g) return;
    const { sources, all, voices, pad } = g; g = null;
    for (const v of voices) { v.s.onended = null; try { v.s.stop(); } catch { /* already over */ } v.off(); }
    voices.clear();
    for (const s of [...sources, ...(pad?.own.filter(n => n.stop) || [])]) try { s.stop(); } catch { /* already over */ }
    for (const n of [...all, ...(pad?.own || [])]) n.disconnect();
  }

  function apply() {
    const ac = sound?.context, into = sound?.direct || sound?.out;   // nothing before the first tap
    if (!ac || !into || ac.state === 'closed') return drop();
    if (under) {
      if (ending !== null) { clearTimeout(ending); ending = null; }
      if (g && g.ac !== ac) drop();
      if (!g) { g = build(ac, into); extras(); }
      if (g.fade.to !== 1) fade(1, o.fadeIn);
      if (timer === null) timer = setInterval(tick, 100);
    } else if (g && ending === null) {
      stopTimer(); fade(0, o.fadeOut);
      ending = setTimeout(() => { ending = null; drop(); }, o.fadeOut * 1000 + 60);
    }
  }

  return {
    get on() { return !!g; },
    update({ under: u = under, depth: d = depth, speed: s = speed } = {}) { if (gone) return; under = !!u; depth = d; speed = s; try { apply(); } catch (e) { console.warn(`underwater: ${e.message}`); drop(); gone = true; } },
    set(changes = {}) { Object.assign(o, changes); },
    destroy() {
      if (gone) return; gone = true; noiseOf = noise = echo = null;
      // heard right now: a very short fade first, or it clicks
      if (g && g.ac.state === 'running') { stopTimer(); if (ending !== null) clearTimeout(ending); fade(0, .03); ending = setTimeout(() => { ending = null; drop(); }, 60); } else drop();
    },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { UNDERWATER_DEFAULTS, underwaterMix, createUnderwater });
P.parts.underwater = '0.59.0';
})();
