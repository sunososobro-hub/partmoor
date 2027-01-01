/* partmoor 0.59.0 sound | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Sound that works on phones and in 3D: woken by the first tap, near and far, left and right, one volume knob, files or made on the spot.
 * Far sounds arrive late and dull, the way real ones do. Nothing here can stop the game: no sound card, no file, no tap yet = silence.
 * Files are optional. Pair with `pause`: createPause({ audio: () => sound.context }). */

const SOUND_DEFAULTS = {
  volume: .8,
  near: 6,            // metres: at this distance a sound is half as loud
  range: 220,         // metres: not played beyond
  speed: 343,         // metres per second, 0 = everything arrives at once
  maxPerSecond: 24,   // a thousand arrows must not become a thousand sounds
  noiseSeconds: 3,
};

/** How one sound at `p` is heard by `ear` {x, y, z, fx, fz} (fx, fz = where the ear looks): {gain, pan, delay, cutoff}, or null when out of range. */
function hear(ear, p, o = SOUND_DEFAULTS) {
  const dx = p.x - ear.x, dy = (p.y ?? ear.y ?? 0) - (ear.y ?? 0), dz = p.z - ear.z, d = Math.hypot(dx, dy, dz);
  if (!(d <= o.range)) return null;
  const flat = Math.hypot(dx, dz), f = Math.hypot(ear.fx, ear.fz) || 1, side = flat ? (dz * ear.fx - dx * ear.fz) / (flat * f) : 0;
  const edge = Math.min(1, (o.range - d) / (o.range * .2));   // fades out instead of being cut at the border
  return { gain: edge / (1 + (d / o.near) ** 2) ** .75, pan: side * Math.min(1, flat / 3) * .85, delay: o.speed ? d / o.speed : 0, cutoff: Math.max(500, 20000 / (1 + d / 25)) };
}

/** Lets `max` through each second. */
function createLimiter(max) { let t = -1e9, n = 0; return now => { if (now - t >= 1) { t = now; n = 0; } return ++n <= max; }; }

/**
 * @param {object} opts  SOUND_DEFAULTS, plus Context to replace the browser's AudioContext in tests
 * @returns sound
 *   start()                       call from every tap or key press that starts or continues the game (phones demand a tap)
 *   setEar({x, y, z, fx, fz})     every frame, or setEar(camera) with a three.js camera
 *   load(table, urlOf)            table = {name: {files: [..], volume, loop, group, near, range}}; urlOf(file) -> address. Resolves to the names that arrived
 *                                 near and range (metres): how far this sound carries, wherever it is played or looped
 *   play(name, {at, volume, rate, pitch})   at = {x, y, z}; without it the sound is right here. pitch .1 = up to 10% higher or lower each time
 *   loop(name, {at, volume})      -> {set({at, volume}, seconds), stop(seconds)}
 *   noise({...}) / tone({...})    made on the spot, see below
 *   hum({type, frequency, q, volume})   endless filtered noise (wind, rain, river) -> the same handle as loop()
 *   muffle(0..1)                  1 = under water; what is plugged into `direct` stays clear
 *   setGroup(group, 0..1)         a volume knob of its own for the sounds whose table entry (or add) says `group`; from the next play on
 *   add(name, buffers, {volume, group, near, range})  sounds the game has already unpacked itself; replaces what was there
 *   out                           the node everything goes through, for a game's own nodes (null before the first tap)
 *   play, noise and tone also take `near` and `range` for one sound: a gate being rammed carries further than a footstep
 */
function createSound(opts = {}) {
  const o = { ...SOUND_DEFAULTS, ...opts }, ear = { x: 0, y: 0, z: 0, fx: 0, fz: -1 }, bank = new Map(), groups = new Map(), allow = createLimiter(o.maxPerSecond);
  let ac = null, master, clear, mask, noiseBuffer, volume = o.volume, muted = false, dull = 0, waiting = [];
  const now = () => ac.currentTime, ready = () => ac && ac.state !== 'closed';
  const level = () => (muted ? 0 : volume) * (1 - .4 * dull);
  const direct = () => (muted ? 0 : volume);   // muffle does not touch it
  const glide = (p, v, s = .05) => p.setTargetAtTime(v, now(), Math.max(.001, s));

  function open() {
    const Context = o.Context || globalThis.AudioContext || globalThis.webkitAudioContext; if (!Context) return false;
    try { ac = new Context(); } catch { ac = null; return false; }
    const squash = ac.createDynamicsCompressor(); squash.threshold.value = -16; squash.ratio.value = 6;   // many at once must not crackle
    master = ac.createGain(); master.gain.value = level(); mask = ac.createBiquadFilter(); mask.type = 'lowpass'; mask.frequency.value = 20000 * .009 ** dull;   // muffle() may have been called before the first tap
    master.connect(mask); mask.connect(squash); squash.connect(ac.destination);
    clear = ac.createGain(); clear.gain.value = direct(); clear.connect(squash);
    noiseBuffer = ac.createBuffer(1, Math.round(ac.sampleRate * o.noiseSeconds), ac.sampleRate); const d = noiseBuffer.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = ac.createBufferSource(); s.buffer = ac.createBuffer(1, 1, 22050); s.connect(ac.destination); s.start();   // iPhone: something has to play during the tap itself
    return true;
  }

  /** source -> loudness -> dullness -> left/right -> master. Returns the gain to shape, or null when nobody would hear it. */
  function route(source, at, law = o) {
    const h = at ? hear(ear, at, law) : { gain: 1, pan: 0, delay: 0, cutoff: 20000 }; if (!h) return null;
    const shape = ac.createGain(), place = ac.createGain(), far = ac.createBiquadFilter(), pan = ac.createStereoPanner?.();
    far.type = 'lowpass'; far.frequency.value = h.cutoff; place.gain.value = h.gain;
    source.connect(shape); shape.connect(place); place.connect(far);
    if (pan) { pan.pan.value = h.pan; far.connect(pan); pan.connect(master); } else far.connect(master);
    const nodes = [source, shape, place, far, pan];
    return { shape, h, move(p, s) { const n = hear(ear, p, law); glide(place.gain, n ? n.gain : 0, s); if (n) { glide(far.frequency, n.cutoff, s); if (pan) glide(pan.pan, n.pan, s); } }, off() { for (const n of nodes) n?.disconnect(); } };
  }
  function handle(source, r, at, v) {
    let place = at; const out = { stopped: false,
      set({ at, volume } = {}, seconds = .1) { if (out.stopped) return; if (at) place = at; if (place) r.move(place, seconds); if (volume !== undefined) glide(r.shape.gain, volume, seconds); },
      stop(seconds = .2) { if (out.stopped) return; out.stopped = true; glide(r.shape.gain, 0, seconds / 4); source.onended = () => r.off(); source.stop(now() + seconds); } };
    r.shape.gain.value = 0; glide(r.shape.gain, v, .05); return out;
  }
  const lawOf = (near, range) => near || range ? { ...o, near: near || o.near, range: range || o.range } : o;
  const SILENT = { stopped: true, set() {}, stop() {} };
  // a loop has to be routed even when it starts out of earshot: it may come closer
  const endless = (source, at, v, law) => { const r = route(source, null, law); if (at) r.move(at, .001); source.loop = true; source.start(); return handle(source, r, at, v); };

  const sound = {
    get context() { return ac; },
    get out() { return master || null; },
    /** Like `out`, but muffle() leaves it alone: what is heard from inside, such as the engine of the car one sits in. */
    get direct() { return clear || null; },
    get on() { return !!ac && ac.state === 'running'; },
    get names() { return [...bank.keys()]; },
    start() { if (!ac && !open()) return false; if (ac.state !== 'running') ac.resume?.()?.catch?.(() => {}); for (const f of waiting.splice(0)) f(); return true; },
    setEar(e) {
      if (e.isCamera) { const m = e.matrixWorld.elements; ear.x = m[12]; ear.y = m[13]; ear.z = m[14]; ear.fx = -m[8]; ear.fz = -m[10]; if (Math.hypot(ear.fx, ear.fz) < 1e-3) { ear.fx = m[4]; ear.fz = m[6]; } } else Object.assign(ear, e);
    },
    setVolume(v) { volume = Math.max(0, Math.min(1, v)); if (ready()) glide(master.gain, level()); if (ready()) glide(clear.gain, direct()); },
    setGroup(group, v) { groups.set(group, Math.max(0, Math.min(1, v))); },
    mute(on = true) { muted = !!on; if (ready()) { glide(master.gain, level()); glide(clear.gain, direct()); } },
    muffle(k) { k = Math.max(0, Math.min(1, k)); if (Math.abs(k - dull) < .01 && k !== 0 && k !== 1 || k === dull) return; dull = k; if (ready()) { glide(mask.frequency, 20000 * .009 ** k); glide(master.gain, level()); } },

    /** May be called before the first tap: the files are fetched now and unpacked as soon as sound is allowed. */
    async load(table, urlOf = f => f) {
      const files = Object.entries(table).flatMap(([name, e]) => (e.files || [e.file]).filter(Boolean).map(f => ({ name, e, f })));
      const raw = await Promise.all(files.map(async x => { try { const r = await fetch(urlOf(x.f)); if (!r.ok) throw new Error(r.status); return { ...x, data: await r.arrayBuffer() }; } catch (err) { console.warn(`sound: ${x.f} did not load (${err.message})`); return null; } }));
      if (!ready()) await new Promise(ok => waiting.push(ok));
      await Promise.all(raw.filter(Boolean).map(async x => { try { const b = await ac.decodeAudioData(x.data); if (!bank.has(x.name)) bank.set(x.name, { list: [], volume: x.e.volume ?? 1, group: x.e.group, near: x.e.near, range: x.e.range, last: -1 }); bank.get(x.name).list.push(b); } catch { console.warn(`sound: ${x.f} is not a sound file`); } }));
      return [...bank.keys()];
    },
    add(name, buffers, { volume = 1, group, near, range } = {}) { const list = [].concat(buffers).filter(Boolean); if (list.length) bank.set(name, { list, volume, group, near, range, last: -1 }); return list.length > 0; },
    has: name => bank.has(name),
    /** true when it was really started */
    play(name, { at = null, volume = 1, rate = 1, pitch = 0, near, range } = {}) {
      const e = bank.get(name), law = lawOf(near ?? e?.near, range ?? e?.range); if (!ready() || !e || at && !hear(ear, at, law) || !allow(now())) return false;
      let i = Math.floor(Math.random() * e.list.length); if (e.list.length > 1 && i === e.last) i = (i + 1) % e.list.length; e.last = i;   // never the same take twice in a row
      const s = ac.createBufferSource(), r = route(s, at, law); s.buffer = e.list[i]; s.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * pitch);
      r.shape.gain.value = e.volume * volume * (groups.get(e.group) ?? 1); s.onended = () => r.off(); s.start(now() + r.h.delay); return true;
    },
    loop(name, { at = null, volume = 1 } = {}) {
      const e = bank.get(name); if (!ready() || !e) return SILENT;
      const s = ac.createBufferSource(); s.buffer = e.list[0]; return endless(s, at, e.volume * volume * (groups.get(e.group) ?? 1), lawOf(e.near, e.range));
    },
    hum({ type = 'lowpass', frequency = 400, q = .7, volume = .05, at = null } = {}) {
      if (!ready()) return SILENT;
      const s = ac.createBufferSource(), f = ac.createBiquadFilter(); s.buffer = noiseBuffer; f.type = type; f.frequency.value = frequency; f.Q.value = q; s.connect(f);
      const r = route(f, null); if (at) r.move(at, .001); s.loop = true; s.start(); return handle(s, r, at, volume);
    },
    /** A burst of noise sliding from one pitch to another: steps, splashes, shots, wind gusts, breaking wood. */
    noise({ at = null, volume = .5, seconds = .3, attack = .002, from = 3000, to = 300, type = 'lowpass', q = .7, after = 0, near, range } = {}) {
      const law = lawOf(near, range); if (!ready() || at && !hear(ear, at, law) || !allow(now())) return false;
      const s = ac.createBufferSource(), f = ac.createBiquadFilter(), r = (s.connect(f), route(f, at, law)), t = now() + after + r.h.delay, g = r.shape.gain;
      s.buffer = noiseBuffer; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + seconds);
      g.setValueAtTime(.0001, t); g.exponentialRampToValueAtTime(Math.max(.0001, volume), t + attack); g.exponentialRampToValueAtTime(.0001, t + attack + seconds);
      s.onended = () => { s.disconnect(); r.off(); }; s.start(t, Math.random() * (o.noiseSeconds - .1)); s.stop(t + attack + seconds + .02); return true;
    },
    /** A note sliding from one pitch to another: drums (120 to 40), beeps, bells. */
    tone({ at = null, volume = .4, seconds = .3, attack = .003, from = 440, to = from, type = 'sine', after = 0, near, range } = {}) {
      const law = lawOf(near, range); if (!ready() || at && !hear(ear, at, law) || !allow(now())) return false;
      const s = ac.createOscillator(), r = route(s, at, law), t = now() + after + r.h.delay, g = r.shape.gain;
      s.type = type; s.frequency.setValueAtTime(from, t); s.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + seconds);
      g.setValueAtTime(.0001, t); g.exponentialRampToValueAtTime(Math.max(.0001, volume), t + attack); g.exponentialRampToValueAtTime(.0001, t + attack + seconds);
      s.onended = () => r.off(); s.start(t); s.stop(t + attack + seconds + .02); return true;
    },
  };
  return sound;
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { SOUND_DEFAULTS, hear, createLimiter, createSound });
P.parts.sound = '0.59.0';
})();
