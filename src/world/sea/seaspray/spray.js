/* createSeaSpray: water thrown up where the waves of `surf` strike walls, slopes, blocks and rocks. */
import { LIFE, RATE, SEA_SPRAY, SEA_SPRAY_TIERS, SLOTS, siteSlots, spraySites, strikes } from './numbers.js';
import { airOf, landOf, pathOf, strikeOf } from './flight.js';
import { sprayCloud } from './cloud.js';

/**
 * @param {object} THREE three/webgpu, r183 or newer
 * @param {object} TSL   three/tsl
 * @param {object} options  any of SEA_SPRAY, and
 *   renderer   the renderer, initialised
 *   surf       what createSurf() (surf) gave. Its `ground` must know the walls and rocks too: that is what the water runs against
 *   walls, blocks   what water flies up at, see place() below
 *   tier       'auto': that of the surf, so 'phone' where the surf is 'phone'. 'full', 'phone', or 'light' = nothing at all. What it became is in .tier
 */
export function createSeaSpray(THREE, TSL, { renderer = null, surf, walls = [], blocks = [], tier = 'auto', ...options } = {}) {
  const o = { ...SEA_SPRAY, ...options }, can = !!(surf?.probe && renderer?.backend?.isWebGPUBackend && THREE.IndirectStorageBufferAttribute), wanted = tier === 'auto' ? surf?.tier ?? 'light' : tier, is = can && SEA_SPRAY_TIERS[wanted] ? wanted : 'light';
  if (is === 'light' && (tier !== 'auto' && tier !== 'light')) console.warn(`partmoor seaspray: no '${tier}' here (the surf of createSurf, and with it WebGPU, is needed), nothing flies up`);
  const group = new THREE.Group(); group.name = 'seaspray';
  if (is === 'light') return { tier: is, object: group, get settings() { return { ...o }; }, set() { return this; }, place() { return this; }, setOrigin() {}, update() {}, takeHits: () => [], hit: 0, active: false, pieces: async () => [], dispose() {} };
  const T = SEA_SPRAY_TIERS[is], N = T.sites, all = N * SLOTS, { probe } = surf, { Fn, If, instancedArray, instanceIndex, storage, uniform, uint, float, vec2, vec4, atomicAdd, atomicLoad, atomicStore } = TSL;
  const sites = new THREE.StorageBufferAttribute(new Float32Array(N * 12), 4), siteNode = storage(sites, 'vec4', N * 3).toReadOnly(), site = (i, k) => siteNode.element(i.mul(uint(3)).add(uint(k)));
  const events = instancedArray(all, 'vec4'), list = instancedArray(T.most, 'uint'), most = T.most * T.each, bodies = instancedArray(most * 3, 'vec4'), count = instancedArray(2, 'uint').toAtomic(), peaks = instancedArray(N, 'vec4'), read = (b, type, n) => storage(b.value, type, n).toReadOnly();
  const indirect = new THREE.IndirectStorageBufferAttribute(new Uint32Array([6, 0, 0, 0, 0]), 1), args = storage(indirect, 'uint', 5);
  const time = uniform(0), shift = uniform(new THREE.Vector2()), wind = uniform(new THREE.Vector2()), gentle = uniform(o.gentle), amount = uniform(o.amount), high = uniform(o.height), split = uniform(new THREE.Vector3());
  const sun = uniform(new THREE.Vector3()), sunColor = uniform(new THREE.Vector3()), skyColor = uniform(new THREE.Vector3());

  // ---- strikes: each place looks at the water at its foot. What it sees goes into the slot of this twelfth of a second, the first strong enough
  const strike = strikeOf(TSL), seedOf = TSL.wgslFn(`fn sprayDice(i:u32,t:f32)->f32{return fract(sin(f32(i%977u)*12.9898+floor(t*${RATE}.)*78.233)*43758.5453);}`), was = read(count, 'uint', 2), alive = () => was.element(uint(0));
  const looks = [0, 1].map(turn => Fn(() => {
    const i = instanceIndex, a = site(i, 0).toVar(), b = site(i, 1).toVar(), c = site(i, 2).toVar(), slot = i.mul(uint(SLOTS)).add(uint(time.mul(RATE)).mod(uint(SLOTS))), old = events.element(slot).toVar(), now = vec4(0).toVar();
    If(c.y.greaterThan(0), () => {
      const near = probe.read(a.xy.add(a.zw.mul(probe.cell * .8 + .1)), turn), feed = probe.read(a.xy.add(a.zw.mul(probe.cell * .8 + 1.3)), turn);
      now.assign(strike(near.water, feed.water, near.air.w, a.zw, b.x, probe.way));
    });
    const top = peaks.element(i).toVar(); peaks.element(i).assign(vec4(now.x, now.y, now.w, 0).mul(now.y.greaterThan(top.y).select(1, 0)).add(top.mul(now.y.greaterThan(top.y).select(0, 1))));
    If(old.z.lessThanEqual(0).or(old.x.mul(RATE).floor().notEqual(time.mul(RATE).floor())), () => {
      // the more is in the air already, the fewer new ones get up: never more than `most`
      const room = float(alive()).div(T.most).sub(.7).div(.3).oneMinus();
      events.element(slot).assign(now.y.greaterThan(gentle).and(amount.greaterThan(0)).and(seedOf(i, time).lessThan(room)).select(vec4(time, now.x, now.y, now.z), vec4(0)));
    });
  })().compute(N).setName('Sea spray strikes'));
  // What comes down again leaves foam on the water of the surf, which carries it off and lets it fade: at once at the foot of the face, and further and further out while the strike falls back.
  // A shader of its own, for none may read and write the same water
  const seen = read(events, 'vec4', all), fallen = TSL.wgslFn(`fn sprayFallen(i:u32,h:vec4f,a:vec4f,born:f32,cell:f32,t:f32)->vec3f{
  let age=t-h.x;
  if(h.z<=0.||age<0.||age>${(LIFE - .5).toFixed(2)}||h.x<born){return vec3f(0.);}
  let r=fract(sin(vec3f(f32(i%1009u),f32(i%619u),floor(t*30.)%997.)*mat3x3f(12.99,78.23,37.72,39.35,11.14,83.16,73.16,52.24,9.15))*43758.5453);
  let out=cell*.8+.1+(.35+r.x*(.7+(1.+1.5*h.z)*age));
  let p=a.xy+a.zw*out*step(.25,r.z)+a.zw*(cell*.8+.1)*(1.-step(.25,r.z))+vec2f(a.w,-a.z)*((r.y-.5)*1.6+h.w*.3*age);
  return vec3f(p,min(.97,(.75+.7*h.z)*(1.-.17*age)));
}`), whites = [0, 1].map(turn => Fn(() => {
    const i = instanceIndex, at = i.div(uint(SLOTS)), c = site(at, 2), drop = fallen(i, seen.element(i), site(at, 0), c.x, float(probe.cell), time).toVar(); If(drop.z.greaterThan(0), () => { probe.whiten(drop.xy, turn, drop.z.mul(amount.min(1))); });
  })().compute(all).setName('Sea spray foam'));
  const begin = Fn(() => { for (const k of [0, 1]) atomicStore(count.element(uint(k)), uint(0)); })().compute(1).setName('Sea spray count');
  const gather = Fn(() => {
    const h = seen.element(instanceIndex).toVar(), age = time.sub(h.x);
    If(h.z.greaterThan(0).and(age.greaterThanEqual(0)).and(age.lessThan(LIFE)).and(h.x.greaterThanEqual(site(instanceIndex.div(uint(SLOTS)), 2).x)), () => {
      const j = atomicAdd(count.element(uint(0)), uint(1)).toVar(); If(j.lessThan(uint(T.most)), () => { list.element(j).assign(instanceIndex); });
    });
  })().compute(all).setName('Sea spray gather');
  const forget = Fn(() => { peaks.element(instanceIndex).assign(vec4(0)); })().compute(N).setName('Sea spray peaks');

  // ---- pieces: each is worked out once, and only those that are somewhere to be seen are kept and drawn
  const fly = Fn(() => {
    const k = instanceIndex.mod(uint(T.each)).toVar(), n = instanceIndex.div(uint(T.each)).toVar();
    If(n.lessThan(atomicLoad(count.element(uint(0))).min(uint(T.most))), () => {
      const event = read(list, 'uint', T.most).element(n).toVar(), id = event.mul(uint(48)).add(k).toVar(), at = event.div(uint(SLOTS)).toVar(), a = site(at, 0).toVar(), h = seen.element(event).toVar();
      const f = pathOf(TSL)({ id, k, h, a, b: site(at, 1), c: site(at, 2).xy, shift, t: time, wind, coarse: float(T.coarse), high }).toVar();
      // What would be in the ground, or under the water, is not there: other walls, the land behind, a quay with water on the other side. Close to its own face a piece asks one cell
      // further out: the cell it is in may be half wall. The face itself is kept clear in flight.js
      const where = TSL.wgslFn('fn sprayAt(f:mat3x3f,a:vec4f,cell:f32)->vec2f{let p=f[0].xz;return p+a.zw*cell*(1.-step(1.5*cell,abs(dot(p-a.xy,a.zw))));}')(f, a, float(probe.cell));
      const water = landOf(TSL)(f, probe.read(where, 0).water, amount.mul(T.dense)).toVar();
      If(water.greaterThan(1e-4), () => {
        const j = atomicAdd(count.element(uint(1)), uint(1)).mul(uint(3)).toVar();
        bodies.element(j).assign(vec4(f.element(0), f.element(2).x)); bodies.element(j.add(uint(1))).assign(vec4(f.element(1), water)); bodies.element(j.add(uint(2))).assign(vec4(airOf(TSL)(f), float(id.mod(uint(65521))), 0));
      });
    });
  })().compute(most).setName('Sea spray pieces');
  const finish = Fn(() => { args.element(uint(1)).assign(atomicLoad(count.element(uint(1)))); })().compute(1).setName('Sea spray count out');
  const body = read(bodies, 'vec4', most * 3), cloud = sprayCloud(THREE, TSL, { piece: [0, 1, 2].map(k => body.element(instanceIndex.mul(uint(3)).add(uint(k)))), indirect, split, sun, sunColor, skyColor, scale: T.scale }); group.add(cloud.mesh);

  // ---- the processor's side
  let places = [], ox = 0, oz = 0, pinX = null, pinZ = 0, seconds = 0, asking = false, since = 0, chosen = -9, told = 0, lively = -9, drawn = false, disposed = false; const kept = siteSlots(N), hits = strikes(), eye = new THREE.Vector3(), data = sites.array;
  // places are kept as they were when the first ones came; the game's [0, 0] may have moved since
  const write = i => { const p = kept.slots[i]; data.set(p ? [p.x + pinX - ox, p.z + pinZ - oz, p.nx, p.nz, p.top, p.slope, p.rough, p.thick] : new Array(8).fill(0), i * 12); };
  // the last metres of the surf's square are led by the sea around it, walls or not: a strike there would be none
  const choose = (x, y, z) => {
    const [mx, mz] = probe.middle, reach = probe.radius - 6, far = o.far;
    const changed = kept.choose(places, p => { const gx = p.x + pinX - ox, gz = p.z + pinZ - oz; if (Math.hypot(gx - mx, gz - mz) > reach) return Infinity; const d = Math.hypot(gx - x, y - p.top, gz - z); return d > far ? Infinity : d; });
    for (const i of changed) { write(i); data[i * 12 + 8] = seconds; data[i * 12 + 9] = kept.slots[i] ? T.every : 0; } if (changed.length) sites.needsUpdate = true;
  };
  const ask = () => {
    asking = true; const held = [...kept.slots];
    renderer.getArrayBufferAsync(peaks.value).then(buffer => {
      asking = false; if (disposed) return; const v = new Float32Array(buffer), found = []; let most = 0, n = 0;
      for (let i = 0; i < N; i++) { const power = v[i * 4 + 1]; most = Math.max(most, power); const p = held[i]; if (p && p === kept.slots[i] && power > o.gentle) { n++; found.push({ x: p.x + pinX - ox, y: v[i * 4], z: p.z + pinZ - oz, power: Math.min(1, power), force: v[i * 4 + 2] }); } }
      if (most > .02) lively = seconds; told++; spray.hit = n; hits.report(found, seconds, o.height);
    }, () => { asking = false; });
    renderer.compute(forget);
  };
  const spray = {
    tier: is,
    /** Put it into the scene. Only for the camera given to update(): keep it out of mirrors and shadow cameras with layers */
    object: group,
    /** how many places were being struck when the card was last asked */
    hit: 0,
    get settings() { return { ...o }; },
    /** Is anything being drawn? In a calm nothing is, and then it costs next to nothing */
    get active() { return cloud.mesh.visible; },
    /** What water flies up at, all of it, in the game's [x, z] as it is now; again whenever a piece of the map comes or goes. There may be thousands of metres: only the nearest count.
     *  walls:  [{ line: [[x, z], …], top, flip, closed, slope, rough, thick }], `line` is where the face meets the still water, the sea on the right of someone who walks along it
     *  blocks: [{ x, z, radius, top, rough }], rocks and concrete blocks */
    place(next) { if (pinX === null) { pinX = ox; pinZ = oz; } places = spraySites(next, T.every).map(p => { if (ox === pinX && oz === pinZ) return p; const x = p.x + ox - pinX, z = p.z + oz - pinZ; return { ...p, x, z, key: [x, z, ...p.key.split(',').slice(2)].map((v, i) => i < 2 ? Math.round(v * 50) : v).join() }; }); chosen = -9; return spray; },
    /** Any of SEA_SPRAY but north. windSpeed and windFrom may come straight from the weather; what is not a number is passed over */
    set(next) {
      for (const k of ['amount', 'height', 'gentle', 'windSpeed', 'windFrom', 'far']) if (Number.isFinite(next[k])) o[k] = next[k];
      for (const [k, v] of [['sun', sun], ['sunColor', sunColor], ['skyColor', skyColor]]) { if (next[k]) o[k] = [...next[k]]; v.value.set(...o[k]); if (k === 'sun') v.value.normalize(); }
      amount.value = Math.max(0, o.amount); high.value = Math.max(0, o.height); gentle.value = Math.max(.01, o.gentle);
      // a few metres over the water the wind is about two thirds of what it is at ten
      const l = Math.hypot(...o.north) || 1, n = o.north.map(v => v / l), turn = (o.windFrom + 180) * Math.PI / 180, s = Math.max(0, o.windSpeed) * .66; wind.value.set((n[0] * Math.cos(turn) - n[1] * Math.sin(turn)) * s, (n[1] * Math.cos(turn) + n[0] * Math.sin(turn)) * s); return spray;
    },
    /** For a map whose [0, 0] moves: the same as for the sea and the surf, and right after them */
    setOrigin(x, z) { if (x === ox && z === oz) return; hits.shift(ox - x, oz - z); ox = x; oz = z; if (pinX === null) { pinX = ox; pinZ = oz; return; } shift.value.set(ox - pinX, oz - pinZ); for (let i = 0; i < N; i++) if (kept.slots[i]) write(i); sites.needsUpdate = true; },
    /** Once per picture, after surf.update() and after the camera has its place, before drawing. width, height: the size in pixels of what the scene is drawn into, where that is not the canvas */
    update(dt, camera, { width = 0, height = 0 } = {}) {
      if (disposed) return; dt = Math.min(.1, Math.max(0, dt)); seconds += dt; since += dt;
      if (seconds > 3600) { seconds -= 3600; lively -= 3600; chosen = -9; for (let i = 0; i < N; i++) data[i * 12 + 8] = 0; sites.needsUpdate = true; }
      time.value = seconds; camera.updateMatrixWorld(); eye.setFromMatrixPosition(camera.matrixWorld);
      if (seconds - chosen > .25 || chosen > seconds) { chosen = seconds; choose(eye.x, eye.y, eye.z); }
      const any = kept.slots.some(Boolean); if (!any && seconds - lively > LIFE + .5 && told > 2) { cloud.mesh.visible = false; return; }
      if (dt > 0) { renderer.compute(looks[probe.turn]); renderer.compute(whites[probe.turn]); if (!asking && since > .12) { since = 0; ask(); } }
      // the picture is put together only while something may be in the air, and in the first moments, so that its shaders are there when the first wave comes
      cloud.mesh.visible = o.amount > 0 && (told < 3 || seconds - lively < LIFE + .5); if (!cloud.mesh.visible) return;
      renderer.compute([begin, gather, fly, finish]); drawn = true;
      const [mx, mz] = probe.middle; let sx = 0, sz = 0, n = 0; for (const p of kept.slots) if (p) { sx += p.x; sz += p.z; n++; } split.value.set(n ? sx / n + pinX - ox : mx, 1, n ? sz / n + pinZ - oz : mz);
      cloud.draw(renderer, camera, width, height);
    },
    /** Waves that struck since the last call, a few pictures late: [{ x, y, z, power: 0..1, height: about how many metres it goes up, force: kN on a metre of wall, loud: 0..1 }]. A wave that runs along a wall is
     *  told again every 6 metres */
    takeHits() { return hits.take(); },
    /** For tests: where everything in the air is right now, [x, y, z, how much water] one after another. Slow: it waits for the card */
    async pieces() {
      if (!drawn || !cloud.mesh.visible) return []; const [n, list] = await Promise.all([renderer.getArrayBufferAsync(count.value), renderer.getArrayBufferAsync(bodies.value)]), v = new Float32Array(list);
      return Array.from({ length: Math.min(most, new Uint32Array(n)[1]) }, (_, i) => [v[i * 12], v[i * 12 + 1], v[i * 12 + 2], v[i * 12 + 7]]);
    },
    dispose() { disposed = true; cloud.dispose(); group.removeFromParent(); for (const c of [...looks, ...whites, begin, gather, fly, finish, forget]) c.dispose(); for (const b of [events, list, count, peaks, bodies]) b.value.dispose?.(); sites.dispose?.(); indirect.dispose?.(); },
  };
  return spray.set({}).place({ walls, blocks });
}
