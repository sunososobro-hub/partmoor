// forest: the same wood without an end, around the camera in two draw calls.
import { FOREST_DEFAULTS, FOREST_KINDS } from './kinds.js';
import { hash } from './noise.js';
import { forestRules } from './rules.js';
import { assetList, forestMaterial, topOf } from './plants.js';
import { FOREST_DISTANT, createDistant, flatPlant, hasFlat } from './distant.js';

/** Triangles two by two: leaves and bark are made of four-cornered faces, so 4 corners do for what are 6 otherwise. A lonely triangle gets a second one without a surface */
function forestQuads(I) {
  const out = []; for (let i = 0; i < I.length; i += 3) {
    const a = [I[i], I[i + 1], I[i + 2]], b = i + 3 < I.length ? [I[i + 3], I[i + 4], I[i + 5]] : []; let quad;
    for (let u = 0; u < 3 && !quad; u++) for (let v = 0; v < b.length && !quad; v++) if (a[u] === b[v] && a[(u + 2) % 3] === b[(v + 1) % 3]) quad = [a[u], a[(u + 1) % 3], a[(u + 2) % 3], b[(v + 2) % 3]];
    if (quad) i += 3; out.push(...(quad || [a[0], a[1], a[2], a[2]]));
  } return out;
}
/** Copies of several plants, all with the same pictures, laid out in one picture of numbers, so that one draw call grows them all: every copy is cut into pieces of `size` faces and
 *  each piece is one instance. pieces[kind][level] = [first corner of a piece, ...] */
function forestSheet(THREE, TSL, plants, kinds, levels, size, eye, blend, sink, lean) {
  const W = 3 * 512, pieces = kinds.map(() => []), corners = []; let n = 0;
  kinds.forEach((kind, k) => { for (const level of levels) {
    const g = plants[kind][level]; if (!g) continue; const I = forestQuads(g.index.array), list = pieces[k][level] = []; for (let i = 0; i < I.length; i += size * 4) { list.push(n); corners.push([g, I, i]); n += size * 4; }
  } });
  const H = Math.ceil(n * 3 / W), data = new Float32Array(W * H * 4), v = new THREE.Vector4();
  corners.forEach(([g, I, from], c) => { const { position: P, normal: N, uv: U, uv1: M, color: C } = g.attributes; for (let i = 0; i < size * 4 && from + i < I.length; i++) {   // what is left over stays 0: a triangle without a surface
    const q = I[from + i], o = (c * size * 4 + i) * 12; v.fromBufferAttribute(C, q); const paint = Math.round(Math.min(1, v.x) * 255) + Math.round(Math.min(1, v.y) * 255) * 256 + Math.round(Math.min(1, v.z) * 255) * 65536;
    data.set([P.getX(q), P.getY(q), P.getZ(q), M.getX(q), N.getX(q), N.getY(q), N.getZ(q), M.getY(q), g.userData.plain ? -9 : U.getX(q), g.userData.plain ? 0 : U.getY(q), paint, 0], o);
  } });
  const sheet = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType); sheet.needsUpdate = true;
  const { attribute, textureLoad, ivec2, int, vec2, vec4, float, smoothstep, floor } = TSL, at = attribute('plantAt', 'vec4'), look = attribute('plantLook', 'vec4'), piece = attribute('plantPiece', 'vec4');   // piece: seen from, seen to, first corner, gone at (metres)
  const texel = int(piece.z).add(int(attribute('position', 'vec3').x)).mul(3).toVar(), read = i => textureLoad(sheet, ivec2(texel.add(i).mod(W), texel.add(i).div(W))).toVar(), a = read(0), b = read(1), c = read(2);
  const d = eye.distance(at.xyz).toVar(), t = m => smoothstep(m.mul(1 - blend), m.mul(1 + blend), d), down = piece.w.greaterThan(0).select(smoothstep(piece.w.mul(.82), piece.w, d).mul(sink), 0);
  const from = { position: a.xyz, normal: b.xyz, place: c.xy, move: vec2(a.w, b.w), colour: vec4(c.z.mod(256), floor(c.z.div(256)).mod(256), floor(c.z.div(65536)), 255).div(255), look, at: at.sub(vec4(0, down, 0, 0)), lean: lean ? attribute('plantLean', 'vec4').xy : null, show: vec2(t(piece.y), piece.x.greaterThan(0).select(t(piece.x), float(2))) };
  return { from, pieces, sheet };
}

/**
 * The same wood without an end: it grows around the camera wherever it goes, in two draw calls (near plants, far pictures), however many kinds there are.
 * Plants with other pictures (see FOREST_SETS) stand in the same wood, one between the other, with two draw calls more, and only while some of them are in view.
 * For open worlds. The same place grows the same plants as in `createForest`.
 * @param {object} o  as for createForest, without `area`, and
 *   assets                  from loadForestPlants; or a list of them, one for each picture
 *   ready(x0, z0, x1, z1)   whether the land of this square is known: false = not yet, anything else = plant it. When the answer changes later the square is planted again
 *   origin                  [x, z] of the scene's 0, 0 in the coordinates of height(), trees() ...: keeps numbers small far from there. Move it with setOrigin
 *   around                  metres in every direction that are drawn though they are not in view, for their shadows
 *   most                    [near, far]: pieces of plants that fit at once
 *   rules                   your own {big, young, under}(x0, z0, x1, z1) instead of forestRules, for example `bankRules().plants`; young and under may be left out
 *   lean                    true: a plant of the rules may say sx, sz = how much the ground rises per metre towards x and z, and its foot follows the slope
 *   solid                   true: things with one picture for near and far, such as stones: one draw call. `most` = [pieces]
 *   coverage                false: leaves are cut out with a hard edge. Needed where the alpha of the picture means something else, as with `outdoor`'s airNode: there plants would be seen through
 *   distant                 true or any of FOREST_DISTANT: beyond the last pictures the same trees go on as one flat picture each (4 triangles), fewer the farther away and more on ridges:
 *                           one more draw call, no more shaders. height(x, z), trees(x, z) -> 0..1 and ready(...) in it stand in for those of the near wood, for land that is drawn more coarsely far away
 *   again                   seconds after which ready() is asked again;  buildMs = time per frame for planting, more when four in a row take very long anyway (drawing without a graphics card)
 * @returns {{object, near, far, distant (a mesh or null), groups, uniforms, rules, update(dt, camera), setOrigin(x, z), setAmount(0..1), within(metres), add(assets, prepare), busy, stats(), dispose()}}
 *   groups = [{near, far, distant, within}], one for each picture; near, far, distant and within of the wood itself are those of the first
 *   add(assets, prepare) = plants that arrive later, when the wood has come to where they grow: the squares are planted again one by one, none is empty meanwhile. prepare(object) may make the shaders
 *                 of the new meshes first, for example with `warmup`; nothing changes until its promise is done. -> a promise of the new groups. Kinds of `mix` that have not come are left out
 *   uniforms.clear.value = metres: nearer to the camera than that no plant is drawn (its shadow is). For a camera behind a person: a little less than the way to them; 0 = off
 *   within(m) = {near, far}: how many instances of the two meshes throw a shadow and stand nearer than that. They are the first ones in the buffers, so a shadow map needs only those
 */
export function createForestAround(THREE, TSL, opts) {
  const o = { ...FOREST_DEFAULTS, around: 40, most: [26000, 26000], coverage: true, again: 1, buildMs: 3, ...opts }, kinds = [], tops = [], rules = o.rules || {}, object = new THREE.Group(), W = Math.hypot(...o.wind) || 1, B = o.blend, height = o.height || (() => 0), ready = o.ready || (() => true);
  const uniforms = { time: TSL.uniform(0), eye: TSL.uniform(new THREE.Vector3()), sun: TSL.uniform(new THREE.Vector3(.4, .8, .4)), wind: TSL.uniform(new THREE.Vector2(o.wind[0] / W, o.wind[1] / W)), sway: TSL.uniform(o.sway), glow: TSL.uniform(1), clear: TSL.uniform(0) };
  const end = o.levels[2] * (1 + B), F = 12, order = new Map(), S = o.lean ? 16 : 12, none = () => [], farSet = o.solid ? 0 : 1;
  const beyond = o.distant && !o.solid && !o.rules ? { ...FOREST_DISTANT, ...o.distant } : null, farRules = beyond && (beyond.height || beyond.trees) ? {} : rules;
  const frame = (most, quads) => {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: quads * 12 }, (_, i) => i % 3 ? 0 : i / 3), 3)); g.setIndex(Array.from({ length: quads * 6 }, (_, i) => (i / 6 | 0) * 4 + [0, 1, 2, 0, 2, 3][i % 6]));
    const all = new THREE.InstancedInterleavedBuffer(new Float32Array(most * S), S); all.setUsage(THREE.DynamicDrawUsage); ['plantAt', 'plantLook', 'plantPiece', ...(o.lean ? ['plantLean'] : [])].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(all, 4, i * 4))); g.instanceCount = 0; return { g, all };
  };
  const origin = new THREE.Vector2(...(o.origin || [0, 0]));
  const distant = beyond && createDistant(THREE, { o: beyond, order, uniforms, origin, height: beyond.height || height, ready: beyond.ready || ready, geometry: most => frame(most, 2), rules: farRules, fresh: !!o.spacings, far: { stride: S, from: end, blend: B } });
  const groups = [], home = [];   // home[kind] = the group it is drawn with
  /** The plants of one picture: a mesh of near ones and one of far ones */
  function makeGroup({ plants, maps }) {
    const own = Object.keys(plants).filter(k => !order.has(k)), grown = beyond ? Object.fromEntries(own.map(k => [k, hasFlat(k) ? [...plants[k], flatPlant(THREE, plants[k][2])] : plants[k]])) : plants, group = { own, tops: own.map(k => topOf(plants[k])) };
    group.sets = (o.solid ? [[[0, 1, 2], 32, maps.near || maps.far, null]] : [[[0, 1], 32, maps.near, maps.normal], [beyond ? [2, 3] : [2], 26, maps.far, null]]).map(([levels, size, map, normalMap], far) => {
      const { from, pieces, sheet } = forestSheet(THREE, TSL, grown, own, levels, size, uniforms.eye, B, o.sink, o.lean), material = forestMaterial(THREE, TSL, uniforms, { map, normalMap, far: !!far, from, coverage: o.coverage }), { g, all } = frame(o.most[far], size);
      const mesh = new THREE.Mesh(g, material); mesh.name = far ? 'forestFar' : 'forestNear'; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.castShadow = !far || o.farShadow; mesh.receiveShadow = true; mesh.visible = false; return { mesh, g, all, pieces, sheet, size, side: far, n: 0 };
    });
    group.beyond = beyond && distant.make(group.sets[1].mesh.material); group.meshes = [...group.sets.map(t => t.mesh), ...(beyond ? [group.beyond.mesh] : [])];
    return group;
  }
  /** From now on it is drawn */
  function join(group) {
    const index = groups.length, { sets, own } = group; if (beyond) distant.join(group.beyond, own.map((_, i) => [kinds.length + i, sets[1].pieces[i][3]?.[0]]));
    own.forEach((k, i) => { order.set(k, kinds.length); kinds.push(k); home.push({ sets, i }); tops.push(group.tops[i]); }); object.add(...group.meshes);
    groups.push({ sets, near: sets[0].mesh, far: sets[farSet].mesh, distant: beyond ? group.beyond.mesh : null, within: m => within(index, m) });
  }
  function makeRules() { if (o.rules) return; Object.assign(rules, forestRules({ ...o, kinds: [...kinds] })); if (farRules !== rules) Object.assign(farRules, forestRules({ ...o, kinds: [...kinds], height: beyond.height || height, trees: beyond.trees || o.trees })); }
  for (const a of assetList(o.assets)) join(makeGroup(a)); makeRules();
  /** One kind of squares: the trees, or what grows under them */
  function layer(size, reach, tall, grow, levels) {
    const R = Math.ceil(reach / size) + 1, spots = []; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const d = Math.hypot(i, j) * size; if (d < reach + size) spots.push([i, j, d]); } spots.sort((a, b) => a[2] - b[2]);
    return { size, reach, tall, grow, levels, spots, squares: new Map(), next: 0, X: NaN, Z: NaN, asked: 0 };
  }
  const layers = [layer(o.chunk, end * 1.25, Math.max(27, ...tops), (...r) => [...(rules.big || none)(...r), ...(rules.young || none)(...r)], o.levels), layer(o.underChunk, o.underLevels[2] * (1 + B), 3, (...r) => (rules.under || none)(...r), o.underLevels)], keyOf = (i, j) => (i + 8388608) * 16777216 + j + 8388608;
  const eye = uniforms.eye.value, frustum = new THREE.Frustum(), M = new THREE.Matrix4(), box = new THREE.Box3(), dir = new THREE.Vector3(), ahead = new THREE.Vector3(), was = { eye: new THREE.Vector3(Infinity, 0, 0), ahead: new THREE.Vector3(), lens: '' }; let amount = 1, dirty = true, clock = 0, began = performance.now(), marks = [];
  const frames = [];   // how long the last four took: one long one alone must not make the next one long too
  const Step = 1.5, Turn = .03, Slack = 14;   // chosen again after so many metres or radians; until then this much more than the view is drawn
  function plant(l, i, j, x, z, state) {
    const s = l.size; if (l === layers[0]) rules.forget?.(x, z, x + s, z + s); const list = l.grow(x, z, x + s, z + s).filter(p => order.has(p.kind)), data = new Float32Array(list.length * F); let lo = Infinity, hi = -Infinity; list.forEach((p, n) => { lo = Math.min(lo, p.y); hi = Math.max(hi, p.y + (l === layers[0] ? tops[order.get(p.kind)] : l.tall) * p.scale); data.set([p.x - x, p.y, p.z - z, p.scale, p.yaw, p.stretch, p.hue, p.bright, order.get(p.kind), hash(Math.round(p.x * 100), Math.round(p.z * 100), 7), p.sx || 0, p.sz || 0], n * F); });
    l.squares.set(keyOf(i, j), { i, j, x, z, data, lo: list.length ? lo - 1 : 0, hi: list.length ? hi : 0, state }); if (list.length) dirty = true;
  }
  function work(l, now, stop) {
    const x = eye.x + origin.x, z = eye.z + origin.y, X = Math.floor(x / l.size), Z = Math.floor(z / l.size);
    if (X !== l.X || Z !== l.Z) { l.X = X; l.Z = Z; l.next = 0; const far = l.reach + l.size * 4; for (const [k, q] of l.squares) if (Math.hypot(q.x - x, q.z - z) > far) l.squares.delete(k); dirty = true; }
    if (l.next >= l.spots.length && now - l.asked > o.again) { l.next = 0; }
    if (l.next === 0) l.asked = now;
    for (; l.next < l.spots.length; l.next++) {
      const [a, b, d] = l.spots[l.next], i = X + a, j = Z + b, q = l.squares.get(keyOf(i, j)), px = i * l.size, pz = j * l.size, state = ready(px, pz, px + l.size, pz + l.size); if (state === false || state == null || (q && q.state === state)) continue;
      if (!q && Math.hypot(d, Math.max(0, Math.abs(eye.y - height(px + l.size / 2, pz + l.size / 2)) - l.tall)) > l.reach + l.size) continue;   // high up in the air there is nothing to plant
      plant(l, i, j, px, pz, state); if (performance.now() > stop) { l.next++; return; }
    }
  }
  let gone = false; const drop = ({ sets }) => { for (const s of sets) { s.g.dispose(); s.sheet.dispose(); s.mesh.material.dispose(); } };
  const used = [0, 0];   // of `most`, by all groups together
  function put({ sets, i: kind }, level, a, p, x, y, z, from, to, gone) {
    const set = sets[level < 2 ? 0 : farSet], A = set.all.array; for (const first of set.pieces[kind][level]) { if (used[set.side] >= o.most[set.side]) return; used[set.side]++; let w = set.n++ * S; A[w++] = x; A[w++] = y; A[w++] = z; for (let i = 3; i < 8; i++) A[w++] = a[p + i]; A[w++] = from; A[w++] = to; A[w++] = first; A[w++] = gone; if (o.lean) { A[w++] = a[p + 10]; A[w] = a[p + 11]; } }
  }
  /** How many of each group stand nearer than that */
  function mark(far) { marks.push(far); for (const { sets } of groups) marks.push(sets[0].n, sets[farSet].n); }
  function within(g, m) { const w = 1 + groups.length * 2; let i = 0; while (i < marks.length - w && marks[i + w] <= m) i += w; return { near: marks[i + 1 + g * 2] || 0, far: marks[i + 2 + g * 2] || 0 }; }
  /** @param only the levels to choose now: what stands first in the buffers is what throws shadows */
  function choose(l, only) {
    const trees = l === layers[0], L = l.levels, sx = Math.max(-60, Math.min(60, -uniforms.sun.value.x / Math.max(.05, uniforms.sun.value.y) * l.tall)), sz = Math.max(-60, Math.min(60, -uniforms.sun.value.z / Math.max(.05, uniforms.sun.value.y) * l.tall));
    for (const [i, j, far] of l.spots) {
      const q = l.squares.get(keyOf(l.X + i, l.Z + j)); if (!q || !q.data.length) continue; const x0 = q.x - origin.x, z0 = q.z - origin.y, a = q.data, m = trees ? 6 : 2;
      if (trees) { box.min.set(x0 - m + Math.min(0, sx), q.lo - 20, z0 - m + Math.min(0, sz)); box.max.set(x0 + l.size + m + Math.max(0, sx), q.hi, z0 + l.size + m + Math.max(0, sz)); } else { box.min.set(x0 - m, q.lo, z0 - m); box.max.set(x0 + l.size + m, q.hi, z0 + l.size + m); }
      if (!frustum.intersectsBox(box) && (!trees || box.distanceToPoint(eye) > o.around)) continue;
      for (let p = 0; p < a.length; p += F) {
        if (a[p + 9] >= amount) continue; const x = a[p] + x0, y = a[p + 1], z = a[p + 2] + z0, k = trees ? Math.max(.6, Math.min(1.25, a[p + 3])) : 1, d = Math.hypot(x - eye.x, y - eye.y, z - eye.z), last = L[2] * (1 + B) * k; if (d - Step > last) continue;
        for (const level of only) { const from = level ? L[level - 1] * k : 0, to = level < 2 ? L[level] * k : trees && o.sink ? 1e6 : L[2] * k; if (d + Step < from * (1 - B) || d - Step > to * (1 + B)) continue; put(home[a[p + 8]], level, a, p, x, y, z, from, to, level === 2 && trees && o.sink ? last : 0); }
      }
      if (trees) mark(far - l.size);
    }
  }
  return {
    object, uniforms, rules, groups, near: groups[0].near, far: groups[0].far, distant: groups[0].distant, get busy() { return layers.some(l => l.next < l.spots.length) || !!distant?.busy; },
    update(dt, camera) {
      uniforms.time.value = (uniforms.time.value + dt) % 3600; clock += dt; camera.updateMatrixWorld(); eye.setFromMatrixPosition(camera.matrixWorld);
      if (o.sun) uniforms.sun.value.copy(dir.subVectors(o.sun.position, o.sun.target.position).normalize());
      const now = performance.now(); frames.push(now - began); if (frames.length > 4) frames.shift(); began = now;
      const took = frames.length < 4 ? 0 : Math.min(...frames), stop = now + (took > 250 ? took / 4 : o.buildMs); for (const l of layers) work(l, clock, stop); distant?.update(clock, camera, took > 250 ? took / 8 : 0, amount);
      const lens = camera.projectionMatrix.elements.slice(0, 6).join(); camera.getWorldDirection(ahead); if (!dirty && lens === was.lens && eye.distanceTo(was.eye) < Step && ahead.distanceTo(was.ahead) < Turn) return; dirty = false; was.lens = lens; was.eye.copy(eye); was.ahead.copy(ahead);
      M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(M, camera.coordinateSystem, camera.reversedDepth); for (const p of frustum.planes) p.constant += Slack;
      used.fill(0); for (const { sets } of groups) for (const s of sets) s.n = 0; marks = []; choose(layers[1], [0]); choose(layers[0], [0, 1, 2]); mark(1e9); choose(layers[1], [1, 2]);
      for (const { sets } of groups) for (const s of sets) { s.g.instanceCount = s.n; s.mesh.visible = s.n > 0; if (s.n) { s.all.clearUpdateRanges(); s.all.addUpdateRange(0, s.n * S); s.all.needsUpdate = true; } }
    },
    /** The scene's 0, 0 is now here. Nothing is planted again */
    setOrigin(x, z) { if (x === origin.x && z === origin.y) return; origin.set(x, z); dirty = true; was.eye.x = Infinity; distant?.touch(); },
    /** for weak machines, see `quality`: a share of the plants is left out, always the same ones first */
    setAmount(k) { amount = Math.max(0, Math.min(1, k)); dirty = true; distant?.touch(); },
    within: m => within(0, m),
    async add(assets, prepare) {
      const more = assetList(assets).filter(a => Object.keys(a.plants).some(k => !order.has(k))).map(makeGroup), holder = new THREE.Group(); if (!more.length) return []; holder.add(...more.flatMap(m => m.meshes));
      if (prepare) { for (const m of holder.children) { m.visible = true; m.geometry.instanceCount = 1; } await prepare(holder); } const from = groups.length; if (gone) { more.forEach(drop); return []; } more.forEach(join); makeRules(); marks = []; layers[0].tall = Math.max(27, ...tops);
      for (const l of layers) { l.next = 0; for (const q of l.squares.values()) q.state = NaN; } distant?.again(); dirty = true; return groups.slice(from);
    },
    /** what the last update put on the screen (without shadows) */
    stats() { let triangles = 0, calls = 0, trees = 0; const pieces = [0, 0].slice(0, farSet + 1); for (const { sets } of groups) for (const s of sets) if (s.n) { calls++; pieces[s.side] += s.n; triangles += s.n * s.size * 2; } for (const q of layers[0].squares.values()) trees += q.data.length / F; const beyond = distant ? distant.count : 0; if (beyond) { calls += distant.calls; triangles += beyond * 4; } return { triangles, calls, pieces, trees, distant: beyond }; },
    dispose() { gone = true; distant?.dispose(); groups.forEach(drop); object.removeFromParent(); },
  };
}
