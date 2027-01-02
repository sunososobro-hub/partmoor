// forest: the trees beyond the last pictures, one flat picture each that is turned to the camera, fewer the farther away; more of them on ridges.
import { FOREST_KINDS } from './kinds.js';
import { smoothBetween } from '../../../base/math.js';

/** Of `createForestAround`'s option `distant`. The trees are the same ones as near by, so none jumps: one after the other goes down into the drawn crowns */
export const FOREST_DISTANT = {
  to: 1600,            // metres: the farthest tree
  most: 16000,         // how many fit at once
  share: .75,          // how many of the big trees are left where the pictures end
  fewer: 2,            // how fast they get fewer: share * (from / distance) ** fewer
  ridge: .5,           // on a ridge so many more: + ridge * from / distance. They break the smooth line against the sky
  ridgeReach: 45,      // metres to both sides that are looked at to find one
  ridgeRise: [2, 7],   // so much higher than what lies around: from here on, full from there on
  chunk: 54,           // metres; what is behind the camera is skipped in squares this big
  buildMs: 1.5,        // time per frame for planting
  light: 1.5,          // times that of the nearer pictures: as bright as the drawn crowns they stand between
  again: 2,            // seconds after which ready() is asked again
};

/** Share of the trees at `d` metres; `ridge` 0..1 */
export const distantShare = (o, from, d, ridge = 0) => Math.min(1, o.share * (from / Math.max(from, d)) ** o.fewer + ridge * o.ridge * from / Math.max(from, d));
/** How far away a tree is seen that `rank` (0..1) others stand before */
export function distantEnd(o, from, rank, ridge) {
  if (distantShare(o, from, from, ridge) <= rank) return 0; if (distantShare(o, from, o.to, ridge) > rank) return o.to;
  let a = from, b = o.to; for (let i = 0; i < 9; i++) { const m = (a + b) / 2; if (distantShare(o, from, m, ridge) > rank) a = m; else b = m; } return a;
}
/** 0..1: does the land fall away to both sides of this place? */
export function ridgeAt(o, height, x, z) {
  const r = o.ridgeReach, h = height(x, z), side = (a, b) => h - Math.max(height(x + a, z + b), height(x - a, z - b)), q = r * .7071;
  return smoothBetween(o.ridgeRise[0], o.ridgeRise[1], Math.max(side(r, 0), side(0, r), side(q, q), side(q, -q)));
}

/** Leaves let light through by how light they are painted. A whole crown does not: against the sun a ridge would glow yellow. So they are painted dark, and `light` of each tree makes up for it */
const Dim = .3;
/** The picture of a tree from one side as four triangles, out of the crossed pictures of its last level. Its face looks along +z */
export function flatPlant(THREE, g) {
  const { position: P, uv: U, uv1: M, color: C } = g.attributes, I = g.index.array, own = new Set([I[0], I[1], I[2]]);
  for (let grown = true; grown;) { grown = false; for (let i = 0; i < I.length; i += 3) { const t = [I[i], I[i + 1], I[i + 2]]; if (t.some(c => own.has(c)) && !t.every(c => own.has(c))) { t.forEach(c => own.add(c)); grown = true; } } }   // the first picture of them
  const list = [...own], pick = (f, s) => list.reduce((a, b) => f(b) * s > f(a) * s ? b : a), X = i => P.getX(i), Y = i => P.getY(i), l = pick(X, -1), r = pick(X, 1), b = pick(Y, -1), t = pick(Y, 1), out = new THREE.BufferGeometry(), p = [], n = [], u = [], m = [], c = [];
  for (const [k, ny, nz] of [[0, .1, .7], [.5, .35, .7], [1, .8, .45]]) for (const [side, nx] of [[l, -.6], [r, .6]]) {
    p.push(X(side), Y(b) + (Y(t) - Y(b)) * k, 0); const w = 1 / Math.hypot(nx, ny, nz); n.push(nx * w, ny * w, nz * w);
    u.push(U.getX(side), U.getY(b) + (U.getY(t) - U.getY(b)) * k); m.push(M.getX(t), M.getY(t)); c.push(C.getX(t) * Dim, C.getY(t) * Dim, C.getZ(t) * Dim);
  }
  out.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4]); for (const [name, a, size] of [['position', p, 3], ['normal', n, 3], ['uv', u, 2], ['uv1', m, 2], ['color', c, 3]]) out.setAttribute(name, new THREE.BufferAttribute(new Float32Array(a), size)); return out;
}

/**
 * One more draw call (for each picture) with the material of the far pictures, so no shader of its own.
 * @param {object} far  {stride, from = metres where the pictures end, blend};  order = Map of name -> number of a kind;  fresh: kinds may have changed since a place was last looked at
 *   make(material) gives a mesh; join(it, [[kind, its first corner in the sheet], ...]) and it is drawn
 */
export function createDistant(THREE, { o, far, order, rules, height, ready, uniforms, origin, geometry, fresh }) {
  const S = far.stride, F = 11, size = o.chunk, squares = new Map(), spots = [], from = far.from, eye = uniforms.eye.value, R = Math.ceil(o.to / size) + 1;
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const d = Math.max(0, Math.hypot(Math.max(0, Math.abs(i) - 1), Math.max(0, Math.abs(j) - 1)) * size), away = Math.hypot(Math.abs(i) + 1, Math.abs(j) + 1) * size; if (d < o.to && away > from * .6) spots.push([i, j, d]); } spots.sort((a, b) => a[2] - b[2]);
  const parts = [], home = [], first = [];   // home[kind] = the part it is drawn with
  function make(material) {
    const { g, all } = geometry(o.most), mesh = new THREE.Mesh(g, material); mesh.name = 'forestDistant'; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.castShadow = false; mesh.receiveShadow = true; mesh.visible = false; return { g, all, mesh, n: 0 };
  }
  function join(part, kinds) { for (const [k, corner] of kinds) { home[k] = part; first[k] = corner; } parts.push(part); }
  const keyOf = (i, j) => (i + 8388608) * 16777216 + j + 8388608, steps = [1, .6, .36, .22, 1 / 9, 0], look = new THREE.Vector3(), was = { x: Infinity, y: 0, z: 0, look: new THREE.Vector3(), lens: 0 };
  let next = 0, X = NaN, Z = NaN, asked = -1e9, dirty = true, n = 0;
  /** Of the trees of a square those that are seen from `d` metres or farther */
  function plant(i, j, d, state) {
    const x = i * size, z = j * size, top = distantShare(o, from, d, 1), out = []; if (fresh) rules.forget?.(x, z, x + size, z + size);
    for (const p of rules.sparse(x, z, x + size, z + size, top, q => { q.end = distantEnd(o, from, q.rank, 0) || 0; if (q.end < o.to && distantShare(o, from, from, 1) > q.rank) { const ridge = ridgeAt(o, height, q.x, q.z); if (ridge > 0) q.end = distantEnd(o, from, q.rank, ridge); } return q.end > d; })) if (order.has(p.kind) && first[order.get(p.kind)] != null) out.push(p.x - x, p.y, p.z - z, p.scale, 0, p.stretch, p.hue, p.bright, order.get(p.kind), p.end, p.chance);
    squares.set(keyOf(i, j), { i, j, x, z, d, state, data: Float32Array.from(out) }); if (out.length) dirty = true;
  }
  function work(now, stop) {
    const x = Math.floor((eye.x + origin.x) / size), z = Math.floor((eye.z + origin.y) / size);
    if (x !== X || z !== Z) { X = x; Z = z; next = 0; for (const [k, q] of squares) if (Math.hypot(q.i - x, q.j - z) > R + 2) squares.delete(k); dirty = true; }
    if (next >= spots.length) { if (now - asked < o.again) return; next = 0; }
    if (next === 0) asked = now;
    for (; next < spots.length; next++) {
      const [a, b, near] = spots[next], i = X + a, j = Z + b, px = i * size, pz = j * size, q = squares.get(keyOf(i, j)), least = Math.max(from * .8, near), step = steps.findIndex(s => s < distantShare(o, from, least, 1)), state = ready(px, pz, px + size, pz + size);
      if (state === false || state == null || (q && q.state === state && q.step <= step)) continue;
      // a little more than is needed now: coming nearer does not plant it again at once
      plant(i, j, Math.max(from * .8, near * .75), state); squares.get(keyOf(i, j)).step = step; if (performance.now() > stop) { next++; return; }
    }
  }
  function choose(camera, amount) {
    const e = camera.projectionMatrix.elements, wide = Math.atan(Math.hypot(1 / e[0], 1 / e[5])) + .3, cos = wide > 3 ? -1 : Math.cos(Math.min(Math.PI, wide)); n = 0; for (const p of parts) p.n = 0;
    for (const [i, j] of spots) {
      const q = squares.get(keyOf(X + i, Z + j)); if (!q || !q.data.length) continue; const a = q.data, x0 = q.x - origin.x, z0 = q.z - origin.y, cx = x0 + size / 2 - eye.x, cz = z0 + size / 2 - eye.z, cy = a[1] - eye.y, l = Math.hypot(cx, cy, cz);
      if (l > size * 4 && (cx * look.x + cy * look.y + cz * look.z) / l < cos) continue;
      for (let p = 0; p < a.length; p += F) {
        if (a[p + 10] >= amount) continue; const x = a[p] + x0, y = a[p + 1], z = a[p + 2] + z0, dx = eye.x - x, dz = eye.z - z, dy = eye.y - y, d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d > a[p + 9] + 8) continue; const k = Math.max(.6, Math.min(1.25, a[p + 3])), start = from * k * .9;
        if (d < start * (1 - far.blend) - 8) continue; if (n >= o.most) return; n++; const part = home[a[p + 8]], A = part.all.array; let w = part.n++ * S;
        A[w++] = x; A[w++] = y; A[w++] = z; A[w++] = a[p + 3]; A[w++] = Math.atan2(dx, dz); A[w++] = a[p + 5]; A[w++] = a[p + 6]; A[w++] = a[p + 7] * o.light / Dim; A[w++] = start; A[w++] = 1e6; A[w++] = first[a[p + 8]]; A[w] = a[p + 9];
      }
    }
  }
  return {
    make, join, get count() { return n; }, get calls() { return parts.filter(p => p.n).length; }, get busy() { return next < spots.length; }, get trees() { let s = 0; for (const q of squares.values()) s += q.data.length / F; return s; }, touch() { dirty = true; was.x = Infinity; },
    /** Other trees may grow now: every square is planted again, the old one stays until then */
    again() { next = 0; for (const q of squares.values()) q.state = NaN; },
    update(clock, camera, ms, amount) {
      work(clock, performance.now() + Math.max(ms, o.buildMs)); camera.getWorldDirection(look);
      const lens = camera.projectionMatrix.elements[0] + camera.projectionMatrix.elements[5] * 7, moved = Math.hypot(eye.x - was.x, eye.y - was.y, eye.z - was.z);
      if (lens === was.lens && moved < 8 && look.distanceTo(was.look) < .2 && !(dirty && (clock - was.clock > .5 || next >= spots.length))) return;
      dirty = false; was.lens = lens; was.clock = clock; was.x = eye.x; was.y = eye.y; was.z = eye.z; was.look.copy(look); choose(camera, amount);
      for (const { g, all, mesh, n } of parts) { g.instanceCount = n; mesh.visible = n > 0; if (n) { all.clearUpdateRanges(); all.addUpdateRange(0, n * S); all.needsUpdate = true; } }
    },
    dispose() { for (const { g } of parts) g.dispose(); },
  };
}
/** Which kinds have a flat picture */
export const hasFlat = kind => FOREST_KINDS[kind] === 'big';
