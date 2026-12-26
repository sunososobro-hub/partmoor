/* partmoor 0.15.0 wear | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Something that lies on a limb of a body with bones and bends with it: a bandage, a wound, an armband, a wrist watch's strap, a tattoo. A small sheet
 * of triangles is laid on the skin by looking from the middle of the limb outwards, so it fits every build and every level of detail, and it gets the
 * bone weights of the skin under it: draw it like the body, with its own picture. No three.js: numbers in, numbers out. For the bodies of `people`,
 * or any mesh in the same form ({position, normal, joints, weights (0..255), indices}, bones {name, parent, at}). Metres, at rest. */

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); }, less = (a, b) => a.map((x, i) => x - b[i]);

/**
 * @param {object} person  {mesh, bones} from people.make()
 * @param {object} o
 *   from, to   the bones at the two ends of the limb: 'Forearm.L', 'Grip.L'
 *   at         where the middle lies between them, 0..1
 *   long       metres along the limb
 *   around     metres around it; Infinity goes all the way round, the edges meet on the far side
 *   facing     [x, y, z] the side of the resting body its middle looks to: +z is the front
 *   lift       metres above the skin; the first and last row lie closer, so that the edge shows no gap
 *   picture    [u0, v0, u1, v1] its place on the picture: u goes around, v from `from` to `to`
 *   rows, columns   how fine
 * @returns {position, normal, uv, color (all 1), joints, weights (0..255), indices}, as the mesh of people.make()
 */
function wearOn({ mesh, bones }, { from, to, at = .5, long = .1, around = .1, facing = [0, 0, 1], lift = .0015, picture = [0, 0, 1, 1], rows = 8, columns = around === Infinity ? 24 : 10 } = {}) {
  const find = n => { const i = bones.findIndex(b => b.name === n); if (i < 0) throw new Error('wear: no bone ' + n); return i; };
  const first = find(from), last = find(to), limb = new Set([first, last, bones[first].parent]), start = bones[first].at, axis = less(bones[last].at, start), span = Math.hypot(...axis), down = unit(axis);
  const out = unit(less(facing, down.map(x => x * dot(facing, down)))), side = cross(out, down);
  // only the skin of this limb, near enough to matter
  const { position: P, normal: N, joints: J, weights: W, indices: I } = mesh, middle = at * span, near = [], point = i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  const mine = i => { let w = 0; for (let k = 0; k < 4; k++) if (limb.has(J[i * 4 + k])) w += W[i * 4 + k]; return w > 127; };
  for (let c = 0; c < I.length; c += 3) {
    const t = [I[c], I[c + 1], I[c + 2]]; if (!t.every(mine)) continue;
    const a = t.map(i => dot(less(point(i), start), down)); if (Math.max(...a) < middle - long / 2 - .01 || Math.min(...a) > middle + long / 2 + .01) continue;
    const A = point(t[0]); near.push({ t, A, u: less(point(t[1]), A), v: less(point(t[2]), A) });
  }
  if (!near.length) throw new Error(`wear: no skin between ${from} and ${to}`);

  /** the outermost skin that way; a limb is no thicker than 12 cm */
  function hit(origin, way) {
    let best = null, far = 0;
    for (const { t, A, u, v } of near) {
      const h = cross(way, v), d = dot(u, h); if (Math.abs(d) < 1e-12) continue;
      const s = less(origin, A), b = dot(s, h) / d; if (b < -1e-5 || b > 1 + 1e-5) continue;
      const q = cross(s, u), c = dot(way, q) / d; if (c < -1e-5 || b + c > 1 + 1e-5) continue;
      const r = dot(v, q) / d; if (r > far && r < .12) { far = r; best = { t, w: [1 - b - c, b, c], r }; }
    }
    return best;
  }

  const count = (rows + 1) * (columns + 1), n3 = () => new Float32Array(count * 3), o = { position: n3(), normal: n3(), uv: new Float32Array(count * 2), color: n3().fill(1), joints: new Uint8Array(count * 4), weights: new Uint8Array(count * 4), indices: new Uint32Array(rows * columns * 6) };
  const full = around === Infinity; let i = 0, e = 0, seen = null;
  for (let r = 0; r <= rows; r++) {
    const origin = start.map((x, k) => x + down[k] * (middle + (r / rows - .5) * long)), look = a => hit(origin, out.map((x, k) => x * Math.cos(a) + side[k] * Math.sin(a)));
    const thick = (look(0) ?? seen ?? { r: .04 }).r, up = r === 0 || r === rows ? lift * .25 : lift;
    for (let c = 0; c <= columns; c++, i++) {
      const a = full ? (c / columns - .5) * Math.PI * 2 : (c / columns - .5) * around / thick, way = out.map((x, k) => x * Math.cos(a) + side[k] * Math.sin(a)), h = seen = look(a) ?? seen; if (!h) throw new Error('wear: the limb is open there');
      const share = new Map(); let n = [0, 0, 0];
      h.t.forEach((v, k) => { for (let m = 0; m < 3; m++) n[m] += N[v * 3 + m] * h.w[k]; for (let m = 0; m < 4; m++) share.set(J[v * 4 + m], (share.get(J[v * 4 + m]) ?? 0) + Math.max(0, h.w[k]) * W[v * 4 + m]); });
      n = unit(n); o.position.set(origin.map((x, k) => x + way[k] * h.r + n[k] * up), i * 3); o.normal.set(n, i * 3);
      o.uv.set([picture[0] + (picture[2] - picture[0]) * c / columns, picture[1] + (picture[3] - picture[1]) * r / rows], i * 2);
      const most = [...share].sort((x, y) => y[1] - x[1]).slice(0, 4), sum = most.reduce((x, y) => x + y[1], 0); let rest = 255;
      most.forEach(([bone, w], k) => { o.joints[i * 4 + k] = bone; rest -= o.weights[i * 4 + k] = Math.floor(w / sum * 255); }); o.weights[i * 4] += rest;
      if (r < rows && c < columns) { o.indices.set([i, i + columns + 1, i + 1, i + 1, i + columns + 1, i + columns + 2], e); e += 6; }
    }
  }
  return o;
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { wearOn });
P.parts.wear = '0.15.0';
})();
