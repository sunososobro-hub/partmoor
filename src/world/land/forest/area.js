// forest: a wood in a given rectangle.
import { smoothBetween as smooth } from '../../../base/math.js';
import { FOREST_DEFAULTS, FOREST_KINDS } from './kinds.js';
import { hash } from './noise.js';
import { forestRules, forestLevels } from './rules.js';
import { assetList, forestMaterial, topOf } from './plants.js';

/**
 * @param {object} THREE  three/webgpu     @param {object} TSL  three/tsl
 * @param {object} o  FOREST_DEFAULTS plus
 *   area           [x0, z0, x1, z1] in metres
 *   assets         from loadForestPlants; or a list of them, one for each picture, see FOREST_SETS
 *   height(x, z)   height of the ground
 *   trees(x, z)    0..1, how much of the wood may stand here: 0 on a road, in a river, in a house
 *   plants(x, z)   the same for the undergrowth (default: like trees)
 *   edge(x, z)     0..1, open places in the sun such as a roadside: silvergrass, shrubs and flowers there, ferns and taro in the shade
 *   cedar(x, z, h), bamboo(x, z, h)   0..1; by default cedars come in from 500 m up and bamboo stays below 1,100 m
 *   mix(x, z, h), mixEdge             which big trees grow where, for somebody who knows: see forestRules. null there = cedar and bamboo as above
 *   sun            a DirectionalLight, followed every frame
 * @returns {{object, update(dt, camera), setAmount(0..1), uniforms, rules, coverMap(size), stats(), dispose()}}
 */
export function createForest(THREE, TSL, opts) {
  const o = { ...FOREST_DEFAULTS, ...opts }, [x0, z0, x1, z1] = o.area, packs = assetList(o.assets), plants = Object.assign({}, ...packs.map(a => a.plants)), rules = forestRules({ ...o, kinds: Object.keys(plants) }), object = new THREE.Group(), W = Math.hypot(...o.wind) || 1;
  const uniforms = { time: TSL.uniform(0), eye: TSL.uniform(new THREE.Vector3()), sun: TSL.uniform(new THREE.Vector3(.4, .8, .4)), wind: TSL.uniform(new THREE.Vector2(o.wind[0] / W, o.wind[1] / W)), sway: TSL.uniform(o.sway), glow: TSL.uniform(1) };
  const mats = packs.map(({ maps }) => ({ near: forestMaterial(THREE, TSL, uniforms, { map: maps.near, normalMap: maps.normal }), far: forestMaterial(THREE, TSL, uniforms, { map: maps.far, far: true }) })), plain = forestMaterial(THREE, TSL, uniforms, {});
  // plants are kept as plain numbers, square by square: x, y, z, scale, yaw, stretch, hue, bright, kind, order
  const kinds = Object.keys(plants), F = 10, order = new Map(kinds.map((k, i) => [k, i])), tops = Object.fromEntries(kinds.map(k => [k, topOf(plants[k])]));
  const flat = list => { const a = new Float32Array(list.length * F); list.forEach((p, i) => a.set([p.x, p.y, p.z, p.scale, p.yaw, p.stretch, p.hue, p.bright, order.get(p.kind), hash(Math.round(p.x * 100), Math.round(p.z * 100), 7)], i * F)); return a; };
  const chunks = [], count = new Array(kinds.length).fill(0); let total = 0;
  for (let z = z0; z < z1; z += o.chunk) for (let x = x0; x < x1; x += o.chunk) {
    const r = [x, z, Math.min(x1, x + o.chunk), Math.min(z1, z + o.chunk)], list = [...rules.big(...r), ...rules.young(...r)]; if (!list.length) continue;
    let lo = Infinity, hi = -Infinity; for (const p of list) { lo = Math.min(lo, p.y); hi = Math.max(hi, p.y + tops[p.kind] * p.scale); count[order.get(p.kind)]++; } total += list.length;
    chunks.push({ data: flat(list), box: new THREE.Box3(new THREE.Vector3(r[0] - 6, lo - 1, r[1] - 6), new THREE.Vector3(r[2] + 6, hi, r[3] + 6)) });
  }
  const underMax = Math.ceil(Math.PI * (o.underLevels[2] * (1 + o.blend) + o.underChunk) ** 2 / o.under ** 2), around = 30;   // metres round the camera where trees are drawn even behind it: their shadows may fall into the picture
  const sets = kinds.map((kind, k) => plants[kind].map((g, level) => { const paint = mats[packs.findIndex(a => a.plants[kind] === plants[kind])];
    const small = FOREST_KINDS[kind] === 'under', max = Math.max(1, small ? Math.ceil(underMax * .6) : count[k]), b = new THREE.InstancedBufferGeometry(); for (const n of ['position', 'normal', 'uv', 'uv1', 'color']) if (g.attributes[n]) b.setAttribute(n, g.attributes[n]); b.setIndex(g.index); b.instanceCount = 0;
    const put = (n, size) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size); a.setUsage(THREE.DynamicDrawUsage); b.setAttribute(n, a); return a; }, at = put('plantAt', 4), look = put('plantLook', 4), show = put('plantShow', 2);
    const mesh = new THREE.Mesh(b, g.userData.plain ? plain : level === 2 ? paint.far : paint.near); mesh.name = kind + ['', '_mid', '_far'][level]; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.castShadow = small ? level === 0 : level < 2 || o.farShadow; mesh.receiveShadow = true; mesh.visible = false; object.add(mesh);
    return { mesh, b, at, look, show, max, n: 0, tris: g.index.count / 3 };
  }));
  const under = new Map(), frustum = new THREE.Frustum(), M = new THREE.Matrix4(), last = new THREE.Matrix4(), eye = uniforms.eye.value, box = new THREE.Box3(), dir = new THREE.Vector3(); let todo = [], cx = Infinity, cz = Infinity, near = [], amount = 1, dirty = true;
  function place(a, levels) {
    for (let p = 0; p < a.length; p += F) {
      if (a[p + 9] >= amount) continue; const d = Math.hypot(a[p] - eye.x, a[p + 1] - eye.y, a[p + 2] - eye.z) * (levels === o.levels ? 1 / Math.max(.6, Math.min(1.25, a[p + 3])) : 1), end = levels[2] * (1 + o.blend); if (d > end) continue;
      const gone = o.sink && levels === o.levels ? smooth(end * .82, end, d) : 0;
      for (const [level, from, to] of forestLevels(d, o.sink && levels === o.levels ? [levels[0], levels[1], end * 2] : levels, o.blend)) {
        const s = sets[a[p + 8]][level]; if (s.n >= s.max) continue; const i = s.n++; s.at.array.set(a.subarray(p, p + 4), i * 4); s.at.array[i * 4 + 1] -= gone * o.sink; s.look.array.set(a.subarray(p + 4, p + 8), i * 4); s.show.array[i * 2] = from; s.show.array[i * 2 + 1] = to >= 1 ? 2 : to;
      }
    }
  }
  return {
    object, uniforms, rules, count: total, get busy() { return todo.length > 0; },
    update(dt, camera) {
      uniforms.time.value = (uniforms.time.value + dt) % 3600; camera.updateMatrixWorld(); eye.setFromMatrixPosition(camera.matrixWorld);
      if (o.sun) { uniforms.sun.value.copy(dir.subVectors(o.sun.position, o.sun.target.position).normalize()); }
      const c = o.underChunk, X = Math.floor(eye.x / c), Z = Math.floor(eye.z / c);
      if (X !== cx || Z !== cz) {
        cx = X; cz = Z; near = []; const R = Math.ceil(o.underLevels[2] * (1 + o.blend) / c); for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const ax = (X + i) * c, az = (Z + j) * c; if (ax < x1 && ax + c > x0 && az < z1 && az + c > z0 && Math.hypot(i, j) <= R + .7) near.push([Math.hypot(i, j), `${X + i},${Z + j}`]); }
        near.sort((a, b) => a[0] - b[0]); near = near.map(n => n[1]); const keep = new Set(near); for (const k of under.keys()) if (!keep.has(k)) under.delete(k); todo = near.filter(k => !under.has(k)); dirty = true;
      }
      const t0 = performance.now(); while (todo.length) { const k = todo.shift(), [i, j] = k.split(',').map(Number), l = rules.under(Math.max(x0, i * c), Math.max(z0, j * c), Math.min(x1, i * c + c), Math.min(z1, j * c + c)); let lo = Infinity, hi = -Infinity; for (const p of l) { lo = Math.min(lo, p.y); hi = Math.max(hi, p.y + 3); } under.set(k, l.length ? { data: flat(l), box: new THREE.Box3(new THREE.Vector3(i * c - 2, lo - 1, j * c - 2), new THREE.Vector3(i * c + c + 2, hi, j * c + c + 2)) } : { data: new Float32Array(0), box: new THREE.Box3() }); dirty = true; if (performance.now() - t0 > o.buildMs) break; }
      M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); if (!dirty && M.equals(last)) return; last.copy(M); dirty = false;
      frustum.setFromProjectionMatrix(M, camera.coordinateSystem, camera.reversedDepth); for (const s of sets) for (const l of s) l.n = 0;
      // trees just outside the picture still throw their shadow into it
      const seen = q => frustum.intersectsBox(q.box) || (box.copy(q.box).distanceToPoint(eye) < around);
      for (const q of chunks) if (seen(q)) place(q.data, o.levels);
      for (const k of near) { const q = under.get(k); if (q && q.data.length && frustum.intersectsBox(q.box)) place(q.data, o.underLevels); }
      for (const s of sets) for (const l of s) { l.b.instanceCount = l.n; l.mesh.visible = l.n > 0; if (l.n) for (const a of [l.at, l.look, l.show]) { a.clearUpdateRanges(); a.addUpdateRange(0, l.n * a.itemSize); a.needsUpdate = true; } }
    },
    /** for weak machines, see `quality`: a share of the plants is left out, always the same ones first */
    setAmount(k) { amount = Math.max(0, Math.min(1, k)); dirty = true; },
    /** the wood from above, for the ground under it: red = how much is covered by crowns. size x size, over the whole area */
    coverMap(size = 256) {
      const a = new Float32Array(size * size), w = x1 - x0, d = z1 - z0; for (const q of chunks) for (let p = 0; p < q.data.length; p += F) { const small = FOREST_KINDS[kinds[q.data[p + 8]]] !== 'big', r = (small ? 1.4 : 4.6) * q.data[p + 3], cx = (q.data[p] - x0) / w * size, cy = (q.data[p + 2] - z0) / d * size, R = r / w * size * 1.25; for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(size - 1, cy + R); y++) for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(size - 1, cx + R); x++) a[y * size + x] += .85 * (1 - smooth(.35, 1, Math.hypot(x + .5 - cx, y + .5 - cy) / R)); }
      const b = new Uint8Array(size * size * 4); for (let i = 0; i < a.length; i++) { b[i * 4] = 255 * (1 - Math.exp(-1.6 * a[i])); b[i * 4 + 3] = 255; } const t = new THREE.DataTexture(b, size, size); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
    },
    /** what the last update put on the screen (without shadows) */
    stats() { let triangles = 0, calls = 0, shown = 0; const by = {}; for (const s of sets) for (const l of s) if (l.n) { triangles += l.n * l.tris; calls++; shown += l.n; by[l.mesh.name] = l.n; } return { triangles, calls, shown, trees: total, by }; },
    dispose() { for (const s of sets) for (const l of s) l.b.dispose(); for (const m of [plain, ...mats.flatMap(Object.values)]) m.dispose(); object.removeFromParent(); },
  };
}
