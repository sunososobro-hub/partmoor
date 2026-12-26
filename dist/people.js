/* partmoor 0.10.0 people | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Different Taiwanese people from a number: face (38 sliders), age, weight, height, skin, hair and clothes. The same number gives the same person on
 * every device, so a town has no two alike and nothing is downloaded per person. No three.js: the answer is plain number arrays, for any renderer.
 * Data from the model library (meshmoor), styles/taiwan/realistic/characters/people/: male.bin, female.bin and one picture for everybody, people.webp.
 * A body is one mesh: multiply the picture by the vertex colour, throw away pixels under alpha .45, draw both sides. 15 bones, named like the
 * library's motions (people_clips.glb). Metres at 1.70 tall, +y up, facing +z; scale by `tall`. */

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

/** Who number `seed` is. `sex` 'male' | 'female' fixes it. */
function describe(seed, sex) {
  const random = chance(seed), bell = () => { let s = 0; for (let i = 0; i < 6; i++) s += random(); return (s - 3) * 1.414; }, pick = list => list[Math.floor(random() * list.length)];
  const coin = random() < .5; sex ??= coin ? 'female' : 'male';
  const old = random() < .22, p = { seed, sex, old };
  p.age = old ? .72 + .28 * random() : Math.min(.68, Math.pow(random(), 1.4) * .75);
  p.weight = Math.max(-1, Math.min(1, .35 * bell()));
  p.sliders = Array.from({ length: 38 }, () => [bell(), bell() * .1]);
  const [low, high] = TALL[sex];
  p.tall = (low + (high - low) * Math.max(0, Math.min(1, .5 + .25 * bell())) - (p.age > .7 ? .03 : 0)) / BASE_HEIGHT;
  const tone = random(), skin = SKIN[SKIN_ODDS.findIndex(x => tone < x)];
  p.skin = skin.map(x => x * (1 + .02 * bell()));
  p.hair = pick(sex === 'male' ? (p.age > .6 ? ['crop', 'part', 'thin', 'thin'] : ['crop', 'part', 'crop', 'part', 'perm']) : (p.age > .6 ? ['perm', 'perm', 'tied', 'crop'] : ['bob', 'long', 'tied', 'long', 'bob']));
  p.hairKind = random();
  const grey = 1 + random(), dye = rgb(HAIR[random() < .92 ? 0 : 1]);
  p.hairColor = (old ? [.62, .6, .58] : p.age > .55 ? [.35 * grey, .33 * grey, .32 * grey] : dye).map(x => Math.min(1.5, x * 1.35));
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

function meshOf(data, p, level) {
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
  }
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
 * @returns people.make(seed, {level, sex}) -> {sex, tall, mesh: {position, normal, uv, color, joints, weights (0..255), indices}, bones}
 *   level 0 near (about 10k triangles), 1 middle, 2 far
 */
function createPeople({ male, female }) {
  const files = { male: unpack(male), female: unpack(female) };
  return {
    make(seed, { level = 1, sex } = {}) {
      const p = describe(seed, sex), data = files[p.sex];
      return { sex: p.sex, tall: p.tall, mesh: meshOf(data, p, level), bones: bonesOf(data, p) };
    },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { createPeople });
P.parts.people = '0.10.0';
})();
