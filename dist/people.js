/* partmoor 0.32.0 people | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Different Taiwanese people from a number: face (38 sliders), age, weight, height, skin, hair and clothes. The same number gives the same person on
 * every device, so a town has no two alike and nothing is downloaded per person. No three.js: the answer is plain number arrays, for any renderer.
 * Data from the model library (meshmoor), styles/taiwan/realistic/characters/people/: male.bin, female.bin and one picture for everybody, people.webp.
 * A body is one mesh: multiply the picture by the vertex colour, throw away pixels under alpha .45, draw both sides. 15 bones, named like the
 * library's motions (people_clips.glb). Metres at 1.70 tall, +y up, facing +z; scale by `tall`. */
const { smoothBetween: ease } = (() => {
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
return { smoothBetween };
})();

const Q = 1e-5;                                   // metres per step of the packed offsets
const ATLAS = [2048, 1024], CELL = 512, HAIR_AT = [1536, 0, 512, 128];      // px: faces on the left, the first of four hair strips
const CLOTHS = { plain: [1792, 512], stripe: [1920, 512], check: [1792, 768], floral: [1920, 768] }, CLOTH_PX = [128, 256];
const SKIN = [[1.12, 1.09, 1.06], [1.06, 1.03, 1], [1, .97, .93], [.92, .87, .81], [.82, .76, .69]], SKIN_ODDS = [.18, .48, .75, .92, 1];
const TOPS = [0xe9e6de, 0x2c3644, 0x8a2f2f, 0x2f5a45, 0x33343a, 0x86a3ba, 0xb59046, 0x5a4468, 0xc9b8a0, 0x6d7f5a, 0xb9697a, 0x4d6fa0];
const LEGS = [0x23262e, 0x2f4260, 0x4d463c, 0x3a3a3e, 0x6b6250, 0x4a5568], SHOES = [0x2a2826, 0xd8d6d0, 0x4a3527], HAIR = [0x2a1e18, 0x4a2e1e];
const TALL = { male: [1.63, 1.80], female: [1.51, 1.66] }, BASE_HEIGHT = 1.70;
const BONES = ['Root', 'Chest', 'Head', 'Thigh.L', 'Shin.L', 'Foot.L', 'UpperArm.L', 'Forearm.L', 'Grip.L', 'Thigh.R', 'Shin.R', 'Foot.R', 'UpperArm.R', 'Forearm.R', 'Grip.R'];
const PARENT = [-1, 0, 1, 0, 3, 4, 1, 6, 7, 0, 9, 10, 1, 12, 13];

function unpack(buffer) {
  const length = new DataView(buffer).getUint32(0, true), file = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length)));
  const kinds = { f: Float32Array, h: Int16Array, H: Uint16Array, B: Uint8Array }, read = a => new kinds[a[2]](buffer, 4 + length + a[0], a[1]);
  file.master = read(file.master); file.shape = file.shape.map(read); file.sl = file.sl.map(s => s.map(read));
  for (const part of Object.values(file.parts)) for (const key in part) if (key !== 'grid' && Array.isArray(part[key])) part[key] = key === 'D' ? part[key].map(read) : read(part[key]);
  return file;
}

function chance(seed) {
  let s = (seed + 1) * 2654435761;
  return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

const rgb = h => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];

const AGES = { young: [0, .28], middle: [.34, .34], old: [.72, .28] };       // age band -> where `p.age` starts and how far it goes
// the `jacket` outfit: what somebody who expects trouble puts on
const COATS = [0x5c6846, 0x3d4654, 0x6e5238, 0x44463f, 0x7a3b32, 0x2f4a5c, 0x8a8170], CARGO = [0x3f4436, 0x2f4260, 0x544a3a, 0x2b2c31, 0x6b604a], BOOTS = [0x3a2e24, 0x26262a, 0x5b5348];

/** Who number `seed` is. `sex` 'male' | 'female' fixes it, `age` 'young' | 'middle' | 'old' keeps them in that band. */
function describe(seed, sex, age) {
  const random = chance(seed), bell = () => { let s = 0; for (let i = 0; i < 6; i++) s += random(); return (s - 3) * 1.414; }, pick = list => list[Math.floor(random() * list.length)];
  const coin = random() < .5; sex ??= coin ? 'female' : 'male';
  const old = random() < .22, p = { seed, sex, old };
  const drawn = random(), band = AGES[age];                                  // one draw either way: the rest of the person stays
  if (band) p.old = age === 'old';
  p.age = band ? band[0] + band[1] * drawn : old ? .72 + .28 * drawn : Math.min(.68, Math.pow(drawn, 1.4) * .75);
  p.weight = Math.max(-1, Math.min(1, .35 * bell()));
  p.sliders = Array.from({ length: 38 }, () => [bell(), bell() * .1]);
  const [low, high] = TALL[sex];
  p.tall = (low + (high - low) * Math.max(0, Math.min(1, .5 + .25 * bell())) - (p.age > .7 ? .03 : 0)) / BASE_HEIGHT;
  const tone = random(), skin = SKIN[SKIN_ODDS.findIndex(x => tone < x)];
  p.skin = skin.map(x => x * (1 + .02 * bell()));
  p.hair = pick(sex === 'male' ? (p.age > .6 ? ['crop', 'part', 'thin', 'thin'] : ['crop', 'part', 'crop', 'part', 'perm']) : (p.age > .6 ? ['perm', 'perm', 'tied', 'crop'] : ['bob', 'long', 'tied', 'long', 'bob']));
  p.hairKind = random();
  const grey = 1 + random(), dye = rgb(HAIR[random() < .92 ? 0 : 1]);
  p.hairColor = (p.old ? [.62, .6, .58] : p.age > .55 ? [.35 * grey, .33 * grey, .32 * grey] : dye).map(x => Math.min(1.5, x * 1.35));
  p.top = rgb(pick(TOPS)); p.legs = rgb(pick(LEGS)); p.shoes = rgb(pick(SHOES));
  const look = random();
  p.cloth = sex === 'female' && look < .3 ? 'floral' : look < .42 ? 'stripe' : look < .54 && sex === 'male' ? 'check' : 'plain';
  return p;
}

/** where every master point of this person's head is */
function headOf(data, p) {
  const n = data.master.length, m = new Float32Array(data.master), shape = data.shape;
  const weights = [p.age * Q, Math.max(0, p.weight) * Q, Math.max(0, -p.weight) * Q];
  for (let i = 0; i < n; i++) m[i] += shape[0][i] * weights[0] + shape[1][i] * weights[1] + shape[2][i] * weights[2];
  data.sliders.forEach(([spread, centre], k) => {
    const v = Math.max(-1, Math.min(1, centre + data.spread * spread * p.sliders[k][0])), [index, delta] = data.sl[k * 2 + (v > 0 ? 1 : 0)], q = Math.abs(v) * Q, side = p.sliders[k][1] * q;
    for (let i = 0; i < index.length; i++) {
      const j = index[i] * 3, u = m[j] > 0 ? q + side : q - side;
      m[j] += delta[i * 3] * u; m[j + 1] += delta[i * 3 + 1] * u; m[j + 2] += delta[i * 3 + 2] * u;
    }
  });
  return m;
}

/** a part that follows the head: each of its points is a mix of three master points */
function follow(q, m) {
  const n = q.i.length / 3, p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const j = q.i[i * 3 + k] * 3, w = q.w[i * 3 + k] / 255; p[i * 3] += m[j] * w; p[i * 3 + 1] += m[j + 1] * w; p[i * 3 + 2] += m[j + 2] * w; }
  if (q.off) for (let i = 0; i < p.length; i++) p[i] += q.off[i] * Q;
  return p;
}

function normalsOf(p, triangles, weld) {
  const n = new Float32Array(p.length), at = weld ? i => weld[i] * 3 : i => i * 3;
  for (let i = 0; i < triangles.length; i += 3) {
    const a = at(triangles[i]), b = at(triangles[i + 1]), c = at(triangles[i + 2]);
    const x1 = p[b] - p[a], y1 = p[b + 1] - p[a + 1], z1 = p[b + 2] - p[a + 2], x2 = p[c] - p[a], y2 = p[c + 1] - p[a + 1], z2 = p[c + 2] - p[a + 2];
    const x = y1 * z2 - z1 * y2, y = z1 * x2 - x1 * z2, z = x1 * y2 - y1 * x2;
    for (const j of [a, b, c]) { n[j] += x; n[j + 1] += y; n[j + 2] += z; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  if (weld) for (let i = 0; i < weld.length; i++) { const j = weld[i] * 3; n[i * 3] = n[j]; n[i * 3 + 1] = n[j + 1]; n[i * 3 + 2] = n[j + 2]; }
  return n;
}

/** hair: layers of strands round a grid on the scalp */
function hairOf(q, m) {
  const [across, down, layers] = q.grid, root = follow(q, m), n = across * down, total = n * layers;
  const out = { p: new Float32Array(total * 3), n: new Float32Array(total * 3), uv: new Float32Array(total * 2), shade: new Float32Array(total), t: [], ji: new Uint8Array(total * 4), jw: new Uint8Array(total * 4) };
  const [hx, hy, hw, hh] = HAIR_AT, weld = new Uint16Array(n), grid = [];
  for (let i = 0; i < n; i++) weld[i] = i % across === across - 1 ? i - across + 1 : i < across ? 0 : i;
  for (let y = 0; y < down - 1; y++) for (let x = 0; x < across - 1; x++) { const a = y * across + x; grid.push(a, a + across, a + 1, a + 1, a + across, a + across + 1); }
  for (let k = 0; k < layers; k++) {
    const a = layers > 1 ? k / (layers - 1) : .8, lift = (.12 + .88 * Math.pow(a, .8)) * Q, strip = layers > 1 ? Math.round(a * 3) : 0, o = k * n, layer = out.p.subarray(o * 3, (o + n) * 3);
    for (let i = 0; i < n * 3; i++) layer[i] = root[i] + q.oh[i] * lift + q.o[i] * Q;
    out.n.set(normalsOf(layer, grid, weld), o * 3);
    for (let i = 0; i < n; i++) { out.uv[(o + i) * 2] = (hx + 2 + q.uv[i * 2] * (hw - 4)) / ATLAS[0]; out.uv[(o + i) * 2 + 1] = (hy + strip * hh + 2 + q.uv[i * 2 + 1] * (hh - 4)) / ATLAS[1]; out.shade[o + i] = .55 + .45 * a; }
    out.ji.set(q.ji, o * 4); out.jw.set(q.jw, o * 4);
    for (const t of grid) out.t.push(t + o);
  }
  return out;
}

/** The part of a piece where `value` (one number per point) is not negative, cut cleanly along the line where it is zero */
function clip(a, value) {
  const count = a.p.length / 3, shade = i => a.shade ? (a.shade instanceof Uint8Array ? a.shade[i] / 200 : a.shade[i]) : 1;
  const out = { p: [], n: [], uv: [], t: [], ji: [], jw: [], shade: [] }, kept = new Map();
  const point = (i, j, f) => {                                                // on the way from point i to point j
    const key = f === 0 ? i : count + Math.min(i, j) * count + Math.max(i, j);
    let at = kept.get(key);
    if (at !== undefined) return at;
    at = out.p.length / 3; kept.set(key, at);
    for (let k = 0; k < 3; k++) { out.p.push(a.p[i * 3 + k] * (1 - f) + a.p[j * 3 + k] * f); out.n.push(a.n[i * 3 + k] * (1 - f) + a.n[j * 3 + k] * f); }
    for (let k = 0; k < 2; k++) out.uv.push(a.uv[i * 2 + k] * (1 - f) + a.uv[j * 2 + k] * f);
    const near = f < .5 ? i : j;
    for (let k = 0; k < 4; k++) { out.ji.push(a.ji[near * 4 + k]); out.jw.push(a.jw[near * 4 + k]); }
    out.shade.push(shade(i) * (1 - f) + shade(j) * f);
    return at;
  };
  for (let c = 0; c < a.t.length; c += 3) {
    const tri = [a.t[c], a.t[c + 1], a.t[c + 2]], polygon = [];
    for (let e = 0; e < 3; e++) {
      const i = tri[e], j = tri[(e + 1) % 3];
      if (value[i] >= 0) polygon.push(point(i, i, 0));
      if ((value[i] >= 0) !== (value[j] >= 0)) polygon.push(point(i, j, value[i] / (value[i] - value[j])));
    }
    for (let k = 2; k < polygon.length; k++) out.t.push(polygon[0], polygon[k - 1], polygon[k]);
  }
  return { p: Float32Array.from(out.p), n: Float32Array.from(out.n), uv: Float32Array.from(out.uv), t: out.t, ji: Uint8Array.from(out.ji), jw: Uint8Array.from(out.jw), shade: Float32Array.from(out.shade), colour: a.colour };
}

/** every point `by` metres out along its normal */
const swell = (a, by) => ({ ...a, p: a.p.map((x, i) => x + a.n[i] * by) });
const each = (a, f) => Float32Array.from({ length: a.p.length / 3 }, (_, i) => f(a.p[i * 3], a.p[i * 3 + 1], a.p[i * 3 + 2], i));

/** Plain cloth for a piece that has no picture of its own */
const plainCloth = a => { const [cx, cy] = CLOTHS.plain; return { ...a, uv: a.uv.map((_, i) => i % 2 ? (cy + 40 + (a.p[(i >> 1) * 3 + 1] * 260 % 150 + 150) % 150) / ATLAS[1] : (cx + 30 + (a.p[(i >> 1) * 3] * 260 % 60 + 60) % 60) / ATLAS[0]) }; };
/** how much each point of the arms belongs to the hand: the two grip bones, 8 and 14 */
const handShare = arms => each(arms, (x, y, z, i) => { let w = 0; for (let k = 0; k < 4; k++) if (arms.ji[i * 4 + k] % 6 === 2) w += arms.jw[i * 4 + k]; return w / 255; });

/** Long sleeves in the colour of the shirt, down to the wrist; of the arms only the hands are left */
function sleeved(pieces, p) {
  const { arms, ...rest } = pieces, hand = handShare(arms), loose = { ...arms, p: arms.p.map((x, i) => x + arms.n[i] * (.007 - .0045 * Math.max(0, Math.min(1, (arms.p[i - i % 3 + 1] - .92) / .22)))) };
  const cuffs = swell(arms, .0095), end = hand.map(w => .4 - w), band = clip(cuffs, end);
  return [...Object.values(rest), clip(arms, hand.map(w => w - .3)), { ...plainCloth(clip(loose, end)), colour: p.top }, { ...plainCloth(clip(band, each(band, (x, y) => .885 - y))), colour: p.top.map(x => x * .72) }];
}

/** An open jacket with long sleeves over the T-shirt, a belt and soles: made from the body's own pieces, nothing more to download */
function dress(pieces, p) {
  const random = chance(p.seed * 7 + 3), pick = list => list[Math.floor(random() * list.length)];
  const coat = rgb(pick(COATS)), trousers = rgb(pick(CARGO)), boots = rgb(pick(BOOTS)), dim = (c, f) => c.map(x => x * f);
  const { shirt, legs, shoes, arms } = pieces, cloth = plainCloth;
  const opening = y => .034 + Math.max(0, y - 1.18) * .2;
  const open = each(shirt, (x, y, z) => Math.max(Math.abs(x) - opening(y), -z));            // the back is whole
  const jacket = { ...cloth(clip(swell(shirt, .012), open)), colour: coat };
  const front = swell(shirt, .016);
  const trim = { ...clip(clip(front, each(shirt, (x, y, z) => Math.min(Math.abs(x) - opening(y), z))), each(clip(front, each(shirt, (x, y, z) => Math.min(Math.abs(x) - opening(y), z))), (x, y) => opening(y) + .014 - Math.abs(x))), colour: dim(coat, .55) };
  const hand = handShare(arms);
  // fuller towards the shoulder, so that it runs into the jacket's short upper sleeve without a step
  const loose = { ...arms, p: arms.p.map((x, i) => x + arms.n[i] * (.012 + .016 * Math.max(0, Math.min(1, (arms.p[i - i % 3 + 1] - .92) / .22)))) };
  const sleeves = { ...cloth(clip(loose, hand.map(w => .45 - w))), colour: coat };
  const cuffs = swell(arms, .015), cuffHand = hand.map(w => .45 - w), band = clip(cuffs, cuffHand);
  const cuff = { ...cloth(clip(band, each(band, (x, y) => .885 - y))), colour: dim(coat, .6) };
  const waist = each(legs, (x, y) => y - .875);
  return [shirt, { ...legs, colour: trousers }, { ...shoes, colour: boots }, arms, jacket, trim, sleeves, cuff,
    { ...clip(swell(legs, .006), waist), colour: [.16, .13, .11] }, { ...clip(swell(shoes, .005), each(shoes, (x, y) => .022 - y)), colour: [.78, .76, .7] }];
}

function meshOf(data, p, level, outfit, sleeves) {
  const pieces = [], head = headOf(data, p), age = p.age < .32 ? 0 : p.age < .7 ? 1 : 2, row = p.sex === 'male' ? 0 : 1;
  const add = (q, at, uv, colour) => pieces.push({ p: at, n: normalsOf(at, q.t, q.weld), uv, t: q.t, ji: q.ji, jw: q.jw, colour, shade: q.c });
  let q = data.parts['head' + level];
  const face = new Float32Array(q.uv.length);
  for (let i = 0; i < face.length; i += 2) { face[i] = (age * CELL + 1 + Math.min(1, q.uv[i]) * (CELL - 2)) / ATLAS[0]; face[i + 1] = (row * CELL + 1 + Math.min(1, Math.max(0, q.uv[i + 1])) * (CELL - 2)) / ATLAS[1]; }
  add(q, follow(q, head), face, p.skin);
  if ((q = data.parts['eyes' + level])) add(q, follow(q, head), q.uv, [1, 1, 1]);
  const styles = data.hair.filter(h => h.startsWith(p.hair)), style = styles.length ? styles[Math.floor(p.hairKind * styles.length)] : data.hair[0];
  pieces.push({ ...hairOf(data.parts[`hair_${style}_${level}`], head), colour: p.hairColor });
  if (p.hair === 'tied' && (q = data.parts['bun' + level])) add(q, follow(q, head), q.uv, p.hairColor);
  const worn = {};
  for (const kind of ['shirt', 'legs', 'shoes', 'arms']) {
    q = data.parts[kind + level];
    const at = new Float32Array(q.P), weights = [p.age * Q, Math.max(0, p.weight) * Q, Math.max(0, -p.weight) * Q];
    q.D.forEach((delta, j) => { const f = weights[j]; if (f) for (let i = 0; i < at.length; i++) at[i] += delta[i] * f; });
    let uv = q.uv;
    if (kind !== 'arms') {
      const cloth = CLOTHS[kind === 'shirt' ? p.cloth : 'plain'];
      uv = new Float32Array(q.uv.length);
      for (let i = 0; i < uv.length; i += 2) { uv[i] = (cloth[0] + 2 + q.uv[i] * (CLOTH_PX[0] - 4)) / ATLAS[0]; uv[i + 1] = (cloth[1] + 2 + q.uv[i + 1] * (CLOTH_PX[1] - 4)) / ATLAS[1]; }
    }
    add(q, at, uv, kind === 'arms' ? p.skin.map((x, i) => x * data.arm[age][i] / .8) : kind === 'shirt' ? p.top : p[kind]);
    worn[kind] = pieces.pop();
  }
  pieces.push(...(outfit === 'jacket' ? dress(worn, p) : sleeves ? sleeved(worn, p) : Object.values(worn)));
  let vertices = 0, corners = 0;
  for (const a of pieces) { vertices += a.p.length / 3; corners += a.t.length; }
  const mesh = { position: new Float32Array(vertices * 3), normal: new Float32Array(vertices * 3), uv: new Float32Array(vertices * 2), color: new Float32Array(vertices * 3), joints: new Uint8Array(vertices * 4), weights: new Uint8Array(vertices * 4), indices: new Uint32Array(corners) };
  let v = 0, c = 0;
  for (const a of pieces) {
    const n = a.p.length / 3, bytes = a.shade instanceof Uint8Array;
    mesh.position.set(a.p, v * 3); mesh.normal.set(a.n, v * 3); mesh.uv.set(a.uv, v * 2); mesh.joints.set(a.ji, v * 4); mesh.weights.set(a.jw, v * 4);
    for (let i = 0; i < n; i++) { const s = a.shade ? (bytes ? a.shade[i] / 200 : a.shade[i]) : 1; for (let k = 0; k < 3; k++) mesh.color[(v + i) * 3 + k] = a.colour[k] * s; }
    for (let i = 0; i < a.t.length; i++) mesh.indices[c + i] = a.t[i] + v;
    v += n; c += a.t.length;
  }
  return mesh;
}

/** joints of the rest pose; `position` is measured from the parent */
function bonesOf(data, p) {
  const weights = [p.age, Math.max(0, p.weight), Math.max(0, -p.weight)];
  const at = data.J[0].map((joint, i) => joint.map((x, c) => x + weights.reduce((sum, f, k) => sum + f * (data.J[k + 1][i][c] - x), 0)));
  return BONES.map((name, i) => ({ name, parent: PARENT[i], at: at[i], position: PARENT[i] < 0 ? at[i] : at[i].map((x, c) => x - at[PARENT[i]][c]) }));
}

/**
 * @param {object} o  male, female: the two .bin files as ArrayBuffer
 * @returns people.make(seed, {level, sex, age, outfit, sleeves}) -> {sex, age (0..1), weight (-1..1), tall, mesh: {position, normal, uv, color, joints, weights (0..255), indices}, bones}
 *   level 0 near (about 10k triangles), 1 middle, 2 far
 *   age 'young' | 'middle' | 'old' keeps the person in that band; outfit 'jacket' puts an open jacket, long sleeves, cargo trousers and soled shoes on them
 *   sleeves true: long sleeves instead of short ones, everything else as it was
 */
function createPeople({ male, female }) {
  const files = { male: unpack(male), female: unpack(female) };
  return {
    make(seed, { level = 1, sex, age, outfit, sleeves } = {}) {
      const p = describe(seed, sex, age), data = files[p.sex];
      return { sex: p.sex, age: p.age, weight: p.weight, tall: p.tall, mesh: meshOf(data, p, level, outfit, sleeves), bones: bonesOf(data, p) };
    },
  };
}

/* Another face on a head that is already made (a model of the game's own, or one of the people above): the same number is the same face. The head
 * is bent by one smooth field, so whatever lies there (skin, eyes, hair, beard, a mask) goes along and nothing tears or pokes through. Nothing is
 * downloaded; the picture and the bones stay. */

/** 0..1, spread evenly over seeds that lie near each other: 0, 1, 2 and 3 are not allowed to look alike by chance */
const spread = (seed, step, from) => { const x = from + seed * step; return x - Math.floor(x); };

/**
 * Who number `seed` looks like. Every value but `skin`, `hair` is -1..1 (`bald`, `shaven`: 0..1), 0 = as the model was made.
 * width: of the head; length: of the face; jaw; cheeks: gaunt to full; nose, noseWide; eyes: apart; brow; mouth: wide; ears: standing out;
 * skin, hair: what their colours are multiplied by, [r, g, b]; bald: hair gone from the top; shaven: beard and moustache gone
 */
function faceOf(seed) {
  const random = chance(seed), around = () => random() * 2 - 1, wide = (step, from) => spread(seed, step, from) * 2 - 1;
  const tone = spread(seed, .7548776662, .15), grey = spread(seed, .5698402910, .55);
  const light = 1.22 - .54 * tone;
  return {
    seed,
    width: wide(.6180339887, .25), length: wide(.4142135624, .35), jaw: wide(.7320508076, .05), cheeks: wide(.2360679775, .3),
    nose: around(), noseWide: around(), eyes: around(), brow: around(), mouth: around(), ears: around(),
    skin: [light, light * (.96 + .04 * (1 - tone)), light * (.93 + .07 * (1 - tone))],
    // black, then more and more of it white: the picture of hair is dark and warm, so blue is raised most
    hair: grey < .4 ? [.45, .43, .42] : [1 + (grey - .4) * 3.6, 1 + (grey - .4) * 4.2, 1 + (grey - .4) * 5],
    bald: spread(seed, .4655712319, .2) > .62 ? 1 : 0,
    shaven: spread(seed, .3247179572, .7) > .5 ? 1 : 0,
  };
}

const bump = (dx, dy, dz, wx, wy, wz) => Math.exp(-((dx / wx) ** 2 + (dy / wy) ** 2 + (dz / wz) ** 2));

/**
 * Where the point (x, y, z) of a head goes. In units of the head: y from the neck (0) to the crown (1), x and z alike, z from the middle of the
 * skull. A face looks to +z, eyes at .45, the tip of the nose at .27, the mouth at .17, the chin at .05
 */
function bend(x, y, z, f, out) {
  let px = x * (1 + .08 * f.width), py = y, pz = z;
  px += x * .11 * f.jaw * bump(0, y - .08, 0, 1, .28, 1);
  py += (y - .45) * .17 * f.length * (1 - ease(.36, .52, y));                      // under the eyes: a longer or shorter face
  for (const side of [-1, 1]) {
    const cheek = .022 * f.cheeks * bump(x - side * .22, y - .25, z - .3, .18, .2, .26);
    px += side * cheek; pz += cheek * .6;
    px += side * .016 * f.eyes * bump(x - side * .12, y - .45, z - .38, .09, .07, .16);
    pz += .024 * f.brow * bump(x - side * .12, y - .53, z - .42, .11, .05, .14);
    px += side * .055 * Math.max(-.3, f.ears) * ease(.34, .43, side * x) * bump(0, y - .42, z + .1, 1, .16, .17);
  }
  const nose = bump(x, y - .28, z - .5, .1, .11, .14);
  px += x * .48 * f.noseWide * nose; pz += .042 * f.nose * nose; py -= .032 * f.nose * nose;
  px += x * .28 * f.mouth * bump(x, y - .17, z - .42, .2, .07, .16);
  out[0] = px; out[1] = py; out[2] = pz;
}

/**
 * A copy of `mesh` (positions, normals, colours as from people.make(), metres, facing +z) with the face `face` (faceOf(seed)).
 * @param {object} o  neck: height of the Head bone at rest; top: of the crown (taken from the points when not given: give it for every level and
 *   every piece alike). head: [[from, to], …] the points to bend; default: those that mostly follow the bone `bone` (2, Head).
 *   skin, hair: [[from, to], …] the points whose colour is skin, or hair and beard; z: of the middle of the skull
 */
function reface(mesh, face, { neck, top, z: middle = .03, head, bone = 2, skin = [], hair = [] } = {}) {
  const { position, normal, joints, weights } = mesh, count = position.length / 3;
  const color = mesh.color?.slice(), out = position.slice(), turned = normal?.slice();
  const inside = new Uint8Array(count), hairy = new Uint8Array(count);
  if (head) for (const [from, to] of head) inside.fill(1, from, to);
  else for (let i = 0; i < count; i++) for (let k = 0; k < 4; k++) if (joints[i * 4 + k] === bone && weights[i * 4 + k] > 127) inside[i] = 1;
  for (const [from, to] of hair) hairy.fill(1, from, to);
  if (top === undefined) { top = neck; for (let i = 0; i < count; i++) if (inside[i]) top = Math.max(top, position[i * 3 + 1]); }
  const unit = top - neck;
  if (!(unit > 0)) throw new Error('reface: `neck` must be the height of the Head bone, under the head');
  const here = [0, 0, 0], at = [0, 0, 0], step = 1e-3, J = new Float64Array(9);
  // the neck stays where the collar is: nothing moves at the bone and everything does a little above it
  const bent = (x, y, z, to) => {
    bend(x, y, z, face, to);
    const m = ease(-.04, .12, y);
    to[0] = x + (to[0] - x) * m; to[1] = y + (to[1] - y) * m; to[2] = z + (to[2] - z) * m;
  };
  for (let i = 0; i < count; i++) {
    if (!inside[i]) continue;
    let x = position[i * 3] / unit, y = (position[i * 3 + 1] - neck) / unit, z = (position[i * 3 + 2] - middle) / unit;
    if (hairy[i]) {
      // hair that goes is drawn in under the skin: the top of the skull, or the face under the nose
      const gone = Math.max(face.bald * ease(.7, .82, y), face.shaven * (1 - ease(.24, .32, y)) * ease(.12, .24, z));
      if (gone > 0) { const cy = y > .5 ? .55 : .25, k = 1 - .16 * gone; x *= k; y = cy + (y - cy) * k; z *= k; }
    }
    bent(x, y, z, here);
    out[i * 3] = here[0] * unit; out[i * 3 + 1] = here[1] * unit + neck; out[i * 3 + 2] = here[2] * unit + middle;
    if (!turned) continue;
    // the normal turns with the surface: by the inverse transpose of how the field stretches here (seams keep their split normals)
    for (let k = 0; k < 3; k++) {
      bent(x + (k === 0 ? step : 0), y + (k === 1 ? step : 0), z + (k === 2 ? step : 0), at);
      for (let r = 0; r < 3; r++) J[r * 3 + k] = (at[r] - here[r]) / step;
    }
    const [a, b, c, d, e, f, g, h, l] = J, nx = normal[i * 3], ny = normal[i * 3 + 1], nz = normal[i * 3 + 2];
    const tx = (e * l - f * h) * nx + (f * g - d * l) * ny + (d * h - e * g) * nz;
    const ty = (c * h - b * l) * nx + (a * l - c * g) * ny + (b * g - a * h) * nz;
    const tz = (b * f - c * e) * nx + (c * d - a * f) * ny + (a * e - b * d) * nz;
    const size = Math.hypot(tx, ty, tz) || 1;
    turned[i * 3] = tx / size; turned[i * 3 + 1] = ty / size; turned[i * 3 + 2] = tz / size;
  }
  if (color) for (const [ranges, factor] of [[skin, face.skin], [hair, face.hair]])
    for (const [from, to] of ranges) for (let i = from * 3; i < to * 3; i++) color[i] *= factor[i % 3];
  return { ...mesh, position: out, ...(turned && { normal: turned }), ...(color && { color }) };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { createPeople, faceOf, reface });
P.parts.people = '0.32.0';
})();
