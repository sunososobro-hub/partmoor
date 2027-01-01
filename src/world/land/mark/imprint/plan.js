// imprint: what to draw next. Sums only, so the tests can run it without a graphics card.

/** How much is remembered: side of the square in metres, and of its picture. Two pictures of 8 bytes a spot: 17 MB, 4 MB, none */
export const IMPRINT_QUALITY = { high: { size: 40, texels: 1024 }, low: { size: 20, texels: 512 }, off: { size: 0, texels: 0 } };
/** Numbers to start from. A game hands in its own, at most four kinds of ground at a time */
export const IMPRINT_SURFACES = {
  snow: {
    depth: .14,     // metres pressed down by a stamp of press 1
    most: .45,      // never deeper than this
    rise: .3,       // pushed up beside it, as a share of the depth
    packed: .8,     // how hard a stamp of press 1 packs it, 0..1
    heal: 900,      // seconds after which half of the depth is left
    soften: .05,    // metres by which edges have blurred in that time
    rough: 1,       // how ragged the edge is, 0 = clean
  },
  sand: { depth: .045, most: .2, rise: .5, packed: .5, heal: 180, soften: .07, rough: .6 },
  mud: { depth: .07, most: .25, rise: .45, packed: .4, heal: 2400, soften: .02, rough: .5 },
};

export const KINDS = 4;     // in one picture
export const STAMPS = 32;   // in one pass
const WAITING = 256;                   // stamps kept for the next pass; then the oldest go
const LEVEL = .004, LOOSE = .02;       // metres and share at which healing has come to an end, so a mark goes away for good
const STEP = .015;                     // healed in steps of this share of `heal`: a smaller one is lost in the rounding of a half float
const SLACK = .03;                     // the square follows once the player is this share of it away from its middle
const mod = (a, n) => ((a % n) + n) % n;

/** Half-float pictures, two of them */
export const bytesOf = texels => texels * texels * 16;

/** @returns {object} stamp(s), step(dt, x, z) -> null or what to draw, and the state the shader needs */
export function createPlan({ size, texels, surfaces, origin = [0, 0] }) {
  const texel = size / texels, zero = [...origin], names = Object.keys(surfaces), kinds = names.map(n => ({ ...IMPRINT_SURFACES.snow, ...surfaces[n] }));
  if (!names.length || names.length > KINDS) throw new Error(`imprint: 1 to ${KINDS} surfaces`);
  const live = kinds.map(() => 0), owed = kinds.map(() => 0);
  let waiting = [], middle = null, dropped = 0;   // middle: of the picture as drawn, in whole texels of the map; null = nothing in it
  const number = (v, other) => Number.isFinite(v) ? v : other;

  const stamp = (s = {}) => {
    const kind = s.surface === undefined ? 0 : names.indexOf(s.surface);
    if (kind < 0) throw new Error(`imprint: no surface "${s.surface}"`);
    const k = kinds[kind], press = number(s.press, 1), depth = Math.min(k.most, number(s.depth, k.depth * press));
    if (!Number.isFinite(s.x) || !Number.isFinite(s.z) || !(press > 0) || !(depth > 0)) return false;
    const r = Math.max(texel * .75, number(s.width, .1) / 2), x = s.x + zero[0], z = s.z + zero[1];
    let a = [x, z], b = [x, z];
    if (s.from) { a = [s.from[0] + zero[0], s.from[1] + zero[1]]; if (!a.every(Number.isFinite)) return false; } else {
      const half = Math.max(0, number(s.length, 0) / 2 - r), yaw = number(s.yaw, 0), dx = Math.sin(yaw) * half, dz = Math.cos(yaw) * half;
      a = [x - dx, z - dz]; b = [x + dx, z + dz];
    }
    waiting.push({ kind, a, b, on: !!s.from, r, depth, rise: number(s.rise, depth * k.rise), packed: Math.min(1, number(s.packed, k.packed * Math.min(1.25, press))), rough: number(s.rough, k.rough) });
    if (waiting.length > WAITING) { waiting.shift(); dropped++; }
    return true;
  };

  /** dt seconds later, with the player at x, z of the scene */
  const step = (dt, x, z) => {
    const at = [Math.round((x + zero[0]) / texel), Math.round((z + zero[1]) / texel)];
    for (let k = 0; k < kinds.length; k++) if (live[k] > 0) { live[k] -= dt; owed[k] += dt; }
    if (middle && !live.some(t => t > 0)) middle = null;
    if (middle && at.some((v, i) => Math.abs(v - middle[i]) >= texels)) middle = null;   // jumped: nothing of the old square is in the new one
    if (!middle) { live.fill(0); owed.fill(0); }
    // a stamp that reaches over the edge is left out: half a foot would show later, when the player comes nearer
    const mine = [], later = [], reach = s => s.r + 3 * Math.max(.3 * s.r, texel);
    for (const s of waiting) {
      if (mine.length === STAMPS) { later.push(s); continue; }
      if ([s.a, s.b].every(p => p.every((v, i) => Math.abs(v - at[i] * texel) + reach(s) <= size / 2))) mine.push(s); else dropped++;
    }
    waiting = later;
    const due = kinds.map((k, i) => live[i] > 0 && owed[i] >= Math.max(.05, k.heal * STEP));
    const far = middle && at.some((v, i) => Math.abs(v - middle[i]) > texels * SLACK);
    if (!mine.length && !due.includes(true) && !far) return null;
    const fresh = !middle, shift = fresh ? [0, 0] : [at[0] - middle[0], at[1] - middle[1]];
    const heal = kinds.map((k, i) => {
      if (!due[i]) return [0, 0, 0, 0];
      const t = owed[i] / Math.max(.01, k.heal), gone = share => 1 - 2 ** (-t / share); owed[i] = 0;
      // loose snow beside the hole goes first, packed ground stays longest. Blurring: s metres in the time `heal`, as diffusion on this grid
      return [gone(1), gone(.6), gone(1.5), Math.min(.2, t * k.soften ** 2 / (2 * texel * texel))];
    });
    // what is there may have been pressed by another kind: count from the deepest of them all
    const most = Math.max(...kinds.map(k => k.most), ...mine.map(s => Math.max(s.depth, s.rise)));
    for (const s of mine) live[s.kind] = Math.max(live[s.kind], kinds[s.kind].heal * 1.05 * Math.max(Math.log2(most / LEVEL + 1), 1.5 * Math.log2(1 / LOOSE + 1)));
    middle = at;
    const box = [0, 0, 0, 0];
    if (mine.length) for (const i of [0, 1]) { box[i] = Math.min(...mine.map(s => Math.min(s.a[i], s.b[i]) - reach(s))) - at[i] * texel; box[i + 2] = Math.max(...mine.map(s => Math.max(s.a[i], s.b[i]) + reach(s))) - at[i] * texel; }
    return {
      fresh, shift, heal, box, base: at.map(v => mod(v, texels)),
      stamps: mine.map(s => ({ ...s, a: s.a.map((v, i) => v - at[i] * texel), b: s.b.map((v, i) => v - at[i] * texel) })),
    };
  };

  return {
    texel, kinds, stamp, step, level: LEVEL, loose: LOOSE,
    get empty() { return middle === null; }, get waiting() { return waiting.length; }, get dropped() { return dropped; },
    /** where the picture lies under the scene, 0..size */
    get offset() { return zero.map(v => mod(v, size)); },
    setOrigin(x, z) { zero[0] = x; zero[1] = z; },
    setSurface(name, numbers) { const k = names.indexOf(name); if (k < 0) throw new Error(`imprint: no surface "${name}"`); Object.assign(kinds[k], numbers); },
    clear() { middle = null; waiting = []; live.fill(0); owed.fill(0); },
  };
}
