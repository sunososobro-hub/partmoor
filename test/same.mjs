// What the built parts give, written down, so that a change that only tidies the inside can show it changed nothing:
// the names each dist/<part>.js hangs on Partmoor, and a hash of the exact bits some of them work out from fixed inputs.
// test/same.test.js compares with test/same.json. A new public name, or numbers that are meant to differ: node test/same.mjs --write
import { createHash } from 'node:crypto'; import { readdirSync, readFileSync, writeFileSync } from 'node:fs'; import { pathToFileURL } from 'node:url';
globalThis.window ??= new EventTarget();
const root = new URL('../', import.meta.url);

/** Runs dist/<part>.js the way a page does and returns what it hung on Partmoor. */
export function load(part) {
  const page = Object.create(globalThis); page.Partmoor = undefined;
  new Function('globalThis', readFileSync(new URL(`dist/${part}.js`, root), 'utf8'))(page);
  return page.Partmoor;
}
export const builtParts = () => readdirSync(new URL('dist/', root)).filter(f => f.endsWith('.js')).map(f => f.slice(0, -3)).sort();
export const namesOf = part => Object.keys(load(part)).filter(k => k !== 'parts').sort();

function hash(value) {
  const h = createHash('sha256'), bytes = Buffer.alloc(8);
  const feed = v => {
    if (typeof v === 'number') { if (Number.isNaN(v)) h.update('NaN'); else { bytes.writeDoubleLE(v); h.update(bytes); } }
    else if (ArrayBuffer.isView(v)) { h.update(v.constructor.name + v.length); h.update(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)); }
    else if (Array.isArray(v)) { h.update('['); v.forEach(feed); h.update(']'); }
    else if (v && typeof v === 'object') { h.update('{'); for (const k of Object.keys(v).sort()) { h.update(k); feed(v[k]); } h.update('}'); }
    else h.update(String(v));
  };
  feed(value); return h.digest('hex').slice(0, 24);
}
const steps = (from, to, by) => Array.from({ length: Math.floor((to - from) / by) + 1 }, (_, i) => from + i * by);
// heights of the sun: a fine sweep and every edge the parts name, with a hair to each side
const SUN = [...steps(-30, 70, .37), ...[-14, -12, -10, -9, -8, -7, -4, -2.5, -2, -1.5, -1, 0, .5, 1, 2, 3, 8, 11, 15, 26, 30].flatMap(e => [e - 1e-9, e, e + 1e-9])];

// ---- just enough of three.js
class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  copy(v) { return this.set(v.x, v.y, v.z); }
  clone() { return new Vector3(this.x, this.y, this.z); }
  length() { return Math.hypot(this.x, this.y, this.z); }
  normalize() { const l = this.length() || 1; return this.set(this.x / l, this.y / l, this.z / l); }
  addScaledVector(v, k) { return this.set(this.x + v.x * k, this.y + v.y * k, this.z + v.z * k); }
}
class Color {
  constructor(v) { this.r = this.g = this.b = 0; if (typeof v === 'string') { const s = v.length === 4 ? [...v.slice(1)].map(c => c + c).join('') : v.slice(1); [this.r, this.g, this.b] = [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16) / 255); } }
  setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; return this; }
  copy(c) { return this.setRGB(c.r, c.g, c.b); }
  lerp(c, k) { return this.setRGB(this.r + (c.r - this.r) * k, this.g + (c.g - this.g) * k, this.b + (c.b - this.b) * k); }
}
const rgb = c => [c.r, c.g, c.b], xyz = v => [v.x, v.y, v.z];
const sunAt = el => new Vector3(Math.cos(el * Math.PI / 180) * .6, Math.sin(el * Math.PI / 180), Math.cos(el * Math.PI / 180) * .8);
/** stands for any shader node: whatever is asked of it gives another one */
const node = () => { const kept = new Map(); return new Proxy(function () {}, {
  get: (t, k) => k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : k === 'prototype' ? t.prototype : kept.has(k) ? kept.get(k) : (kept.set(k, node()), kept.get(k)),
  set: (t, k, v) => (kept.set(k, v), true), apply: () => node(), construct: () => node() }); };

// ---- the cases, one for every part whose inside has been moved
const CASES = {
  light() {
    const P = load('light'), seen = [];
    for (const opts of [{}, { night: [3, -7], moonFade: [-3, -9], sunOff: -1 }]) {
      const scene = { background: Object.assign(new Color(), { isColor: true }), fog: { color: new Color(), near: 0, far: 0 } }, renderer = {};
      const sun = { color: new Color(), position: new Vector3(), target: { position: new Vector3() } }, hemi = { color: new Color(), groundColor: new Color() };
      const day = P.createDaylight({ Color, Vector3, ShaderMaterial: class { constructor(o) { Object.assign(this, o); } } }, { renderer, scene, sun, hemi, ...opts }), U = day.sky.uniforms;
      for (const el of SUN) for (const boost of [0, 1]) {
        day.apply(el, sunAt(el), { boost });
        seen.push([day.night, U.uGlowK.value, U.uDisc.value, U.uMoonK.value, U.uStar.value, rgb(U.uGlow.value), sun.intensity, xyz(sun.position), hemi.intensity, renderer.toneMappingExposure, scene.fog.near, scene.fog.far]);
      }
    }
    return seen;
  },
  outdoor() {
    const P = load('outdoor'), seen = [];
    for (const el of SUN) for (const o of [{}, { clouds: .6, mist: 2 }, { clouds: 1, nightFill: 2.2 }, { moonFrom: [-2, -13] }]) seen.push(P.outdoorMoment(el, o));
    let clouds;
    const known = { DataTexture: class { constructor(data) { clouds = data; } }, Color, Vector3, Light: class {}, AnalyticLightNode: class {} };
    const THREE = new Proxy(known, { get: (t, k) => k in t ? t[k] : node() });
    const TSL = new Proxy({ uniform: value => ({ value, setGroup() { return this; } }) }, { get: (t, k) => k in t ? t[k] : (t[k] = node()) });
    known.Light.registerNode = () => {};
    const sun = { color: new Color() }, light = P.createOutdoorLight(THREE, TSL, { sun, cloudLayer: {} }), U = light.uniforms;
    seen.push(clouds);
    for (const el of SUN) for (const cover of [0, .7]) {
      light.apply({ toSun: sunAt(el), clouds: cover });
      seen.push([rgb(U.disc.value), rgb(U.moonDisc.value), U.beams.value, U.stars.value, rgb(sun.color), xyz(light.toLight)]);
    }
    return seen;
  },
  forest() {
    const P = load('forest'), height = (x, z) => 700 + x * 2.1 - z * 1.3, edge = (x, z) => Math.abs(z - 40) / 9, seen = [];
    for (const opts of [{}, { seed: 7, height, edge, trees: (x, z) => z < 100 ? 1 : .4 }]) {
      const r = P.forestRules(opts); seen.push(r.big(-60, -60, 180, 180), r.young(0, 0, 90, 90), r.under(0, 0, 60, 60));
      for (let x = 0; x < 120; x += 3.7) seen.push(r.thick(x, x * .6 - 20));
    }
    const bank = P.bankRules({ seed: 3, edge, height, dry: x => x / 60, stony: () => 1.4 });
    for (const set of [bank.plants, bank.stones]) for (const k of Object.keys(set).sort()) if (typeof set[k] === 'function') seen.push(k, set[k](0, 0, 70, 90));
    for (const d of steps(0, 340, .9)) seen.push(P.forestLevels(d, [30, 85, 400]));
    return seen;
  },
  people() {
    const P = load('people'), count = 2400, position = new Float32Array(count * 3), normal = new Float32Array(count * 3), color = new Float32Array(count * 3).fill(.5), joints = new Uint8Array(count * 4), weights = new Uint8Array(count * 4);
    for (let i = 0; i < count; i++) {   // points on an egg around a head, from under the neck to the crown
      const y = i / count * 1.15 - .1, a = i * 2.399963, r = .1 * Math.sqrt(Math.max(.05, 1 - (y - .5) ** 2 * 2.5));
      position.set([r * Math.sin(a), 1.46 + .25 * y, .03 + r * 1.2 * Math.cos(a)], i * 3); normal.set([Math.sin(a), .1, Math.cos(a)], i * 3); joints[i * 4] = 2; weights[i * 4] = 255;
    }
    const mesh = { position, normal, color, joints, weights };
    return steps(1, 40, 1).map(seed => { const out = P.reface(mesh, P.faceOf(seed), { neck: 1.46, top: 1.71, skin: [[0, 1600]], hair: [[1600, count]] }); return [out.position, out.normal, out.color]; });
  },
  ground() {
    const P = load('ground'), profile = { heightRange: [10, 30], raggedHeight: 6, slopeRange: [.2, .7], distanceRange: [5, 40], usageRange: [.3, .8], patchSize: [13, 17], patchOffset: 3.5 };
    return steps(0, 4000, 1).map(i => P.groundAlpineShare({ at: [i * 1.73 - 900, i * .61 - 400], height: i % 53, slope: (i % 17) / 16, distance: i % 61, usage: (i % 23) / 22 }, profile));
  },
  water() { const P = load('water'); return [P.waveNoise(64, 1), P.waveNoise(128, 5)]; },
  engine() {
    const P = load('engine'), seen = []; let a = { rpm: 0, gear: 0, shift: 0 }, b = 0;
    for (let i = 0; i < 900; i++) {
      const frame = { speed: Math.sin(i / 70) * 34, throttle: Math.sin(i / 23) * 1.6, handbrake: i % 90 < 9 };
      a = P.stepGearedEngine(a, frame, 20, 1 / 60); b = P.stepCvtEngine(b?.rpm ?? b, frame, 20, 1 / 60); seen.push(a, b);
    }
    return seen;
  },
  motion() {
    const P = load('motion'), motion = P.createMotion({ motions: P.readMotions(motionFile()), styles: { someone: { still: ['Stand'], moves: ['Walk', 'Run'] } } }), body = motion.body(BONES), men = [1, 2, 3].map(seed => motion.person(body, { seed })), seen = [];
    men[2].slopeZ = .25; men[2].carry = { L: 0, R: 1 };
    for (let i = 0; i < 600; i++) {
      men.forEach((m, k) => { m.z += (i > 60 && i < 420 ? .012 * (k + 1) * (1 + i / 300) : 0); if (i === 200) m.turn = 2.5; });
      if (i === 300) men[0].play('Fall', { hold: true, fade: .3 }); if (i === 450) men[0].stop(.2);
      motion.update(men, i % 11 ? 1 / 60 : .03, men[0]);
      if (i % 4 === 0) seen.push(men.map(m => [m.bones.slice(), m.speed]));
    }
    return seen;
  },
  ragdoll() {
    const P = load('ragdoll'), seen = [];
    for (let seed = 1; seed <= 6; seed++) {
      const dolls = P.createRagdolls({ ground: (x, z) => .15 * x + .05 * z }), man = dolls.stand(RIG, { turn: seed }), doll = dolls.fall(man, { push: { x: seed - 3, y: 1.5, z: 4 + seed }, height: .3 * seed, spin: seed - 3 });
      for (let i = 0; i < 900 && doll.state !== 'lying'; i++) { dolls.update(1 / 60); if (i % 10 === 0) seen.push(man.bones.slice()); }
      seen.push(doll.state, doll.rise({ seconds: 2 }));
      for (let i = 0; i < 160; i++) { dolls.update(1 / 60); if (i % 3 === 0) seen.push(man.bones.slice(), man.x, man.y, man.z); }
    }
    return seen;
  },
};

// ---- a small body and a few motions made here, so this runs without the model library
const RIG = [['Root', -1, 0, 0, 0], ['Chest', 0, 0, 1.068, -.033], ['Head', 1, 0, 1.471, 0]];
for (const [s, x] of [['L', -1], ['R', 1]]) { const n = RIG.length; RIG.push([`Thigh.${s}`, 0, .116 * x, .884, -.016], [`Shin.${s}`, n, .14 * x, .508, .016], [`Foot.${s}`, n + 1, .145 * x, .067, -.012], [`UpperArm.${s}`, 1, .168 * x, 1.333, -.005], [`Forearm.${s}`, n + 3, .217 * x, 1.102, -.009], [`Grip.${s}`, n + 4, .255 * x, .88, .004]); }
RIG.forEach(([name, parent, ...at], i) => { RIG[i] = { name, parent, at }; });
const BONES = RIG.map(b => ({ ...b, position: b.parent < 0 ? b.at : b.at.map((v, k) => v - RIG[b.parent].at[k]) }));
function motionFile() {
  const parts = [], views = [], accessors = [], add = (list, type, size) => { const b = Buffer.from(Float32Array.from(list).buffer); views.push({ buffer: 0, byteOffset: parts.reduce((n, p) => n + p.length, 0), byteLength: b.length }); parts.push(b); accessors.push({ bufferView: views.length - 1, componentType: 5126, count: list.length / size, type }); return accessors.length - 1; };
  const pitch = a => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
  const animations = [['Stand', 2, 0], ['Walk', 1, 0], ['Run', .7, 0], ['Fall', 1, 1]].map(([name, seconds, down]) => {
    const n = 32, time = add(Array.from({ length: n + 1 }, (_, i) => i / n * seconds), 'SCALAR', 1), samplers = [], channels = [];
    const track = (bone, f) => { samplers.push({ input: time, output: add(Array.from({ length: n + 1 }, (_, i) => pitch(f(i / n))).flat(), 'VEC4', 4) }); channels.push({ sampler: samplers.length - 1, target: { node: RIG.findIndex(b => b.name === bone), path: 'rotation' } }); };
    if (down) track('Root', t => -1.5 * t);
    if (name === 'Walk' || name === 'Run') for (const [s, o] of [['L', 0], ['R', .5]]) {
      const reach = name === 'Run' ? .7 : .4, w = t => (t + o) % 1;
      track('Thigh.' + s, t => { const p = w(t); return p < .55 ? -reach + p / .55 * 2 * reach : reach - (p - .55) / .45 * 2 * reach; }); track('Shin.' + s, t => { const p = w(t); return p < .55 ? .05 : .05 + Math.sin((p - .55) / .45 * Math.PI) * 1.1; });
    }
    return { name, samplers, channels };
  });
  let text = JSON.stringify({ nodes: RIG.map(b => ({ name: b.name })), animations, accessors, bufferViews: views }); while (text.length % 4) text += ' ';
  const head = Buffer.alloc(20), bin = Buffer.concat(parts), next = Buffer.alloc(8); head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + bin.length, 8); head.writeUInt32LE(text.length, 12); head.write('JSON', 16); next.writeUInt32LE(bin.length, 0); next.write('BIN\0', 4);
  const all = Buffer.concat([head, Buffer.from(text), next, bin]); return all.buffer.slice(all.byteOffset, all.byteOffset + all.length);
}

export const CHECKED = Object.keys(CASES);
export const numbersOf = part => hash(CASES[part]());

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  if (!process.argv.includes('--write')) { console.error('usage: node test/same.mjs --write'); process.exit(1); }
  const PARTS = builtParts(), names = Object.fromEntries(PARTS.map(p => [p, namesOf(p).join(' ')])), numbers = Object.fromEntries(CHECKED.map(p => [p, numbersOf(p)]));
  writeFileSync(new URL('test/same.json', root), JSON.stringify({ names, numbers }, null, 2) + '\n');
  console.log(`test/same.json: ${PARTS.length} parts, numbers of ${CHECKED.length}`);
}
