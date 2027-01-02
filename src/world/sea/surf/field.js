/* The water of a square of beach, worked out cell by cell on the graphics card: how deep it stands and where it runs (shallow water equations, finite volumes), what air is in it and how
 * wet it leaves the ground. The square goes with the player: see slotOf() and nextStrip() in numbers.js.
 *
 * The flux between two cells, the step, the foam that is carried along, the wet sand and the level at the water's edge are ported from three-waterworks
 * (https://github.com/voyager-so/three-waterworks, commit 30473b0bd1d15e9f3458701a5e11a9612d0ab1db, src/coast/field.ts, src/coast/front.ts, src/coast/swash.ts, src/river-surface.ts,
 * src/wetness.ts). Changed: the square moves, the waves that come in are those of `seawaves`, one or two steps in a tick, and the result goes into textures.
 * MIT License, Copyright (c) 2026 three-waterworks contributors (full text in NOTICE).
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without
 * restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
 * Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
 * Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR
 * PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
 * ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE. */
import { DEEP, SURF, SURF_TIERS, TICK, nextStrip, slotOf } from './numbers.js';

/** Compute shaders, and textures they can write that a vertex can read: WebGPU, three.js r183 or newer (the same as the whole sea of `seawaves`) */
export const canRunSurf = (THREE, TSL, renderer) => !!(renderer?.backend?.isWebGPUBackend && parseInt(THREE.REVISION) >= 183 && THREE.StorageTexture && TSL.instancedArray && TSL.wgslFn);

/** Where waves tip over does not run along the crest at one go: 0..1, and a smaller unevenness. Shared with drops.js */
export const surfLip = TSL => TSL.wgsl(`
fn surfLip(p:vec2f,t:f32)->vec2f{
  let a=sin(dot(p,vec2f(1.24,-.65))+1.87*t);
  let b=sin(dot(p,vec2f(-.84,1.57))-4.79*t+1.1);
  let c=sin(dot(p,vec2f(3.43,1.52))-5.4*t+a);
  let fine=sin(dot(p,vec2f(-8.7,3.13))-9.2*t+b*2.);
  return vec2f(smoothstep(-.46,1.01,a+.56*b+.31*c),.46*a+.35*b+.24*c+.13*fine);
}`);

/** Cells of 4 numbers: depth (m), depth x speed along x and z (m2/s), height of the ground (m, 0 = still water) */
export function surfField(THREE, TSL, { renderer, sea, ground, tier, options }) {
  const { Fn, If, instancedArray, attributeArray, instanceIndex, uniform, uvec2, uint, float, vec2, vec3, vec4, select, max, smoothstep, textureStore, atomicMax, atomicStore, wgsl, wgslFn } = TSL;
  const T = SURF_TIERS[tier], N = T.cells, dx = T.cell, all = N * N, dt = TICK / T.steps, ratio = dt / dx, half = (N - 1) / 2 * dx, f = v => { const s = String(+v.toPrecision(9)); return /[.e]/.test(s) ? s : s + '.'; };
  const state = instancedArray(all, 'vec4'), state2 = instancedArray(all, 'vec4'), air = instancedArray(all, 'vec4'), air2 = instancedArray(all, 'vec4'), wet = instancedArray(all, 'float');

  // Where the square lies. base: the slot of its first cell. corner: that cell in the game's [x, z]
  const baseX = uniform(0, 'uint'), baseZ = uniform(0, 'uint'), corner = uniform(new THREE.Vector2()), shift = uniform(new THREE.Vector2()), way = uniform(new THREE.Vector2(0, 1)), time = uniform(0), soak = uniform(options.soak), passed = uniform(0);
  const slot = uvec2(instanceIndex.mod(uint(N)), instanceIndex.div(uint(N))), cellOf = s => uvec2(s.x.add(uint(N)).sub(baseX).mod(uint(N)), s.y.add(uint(N)).sub(baseZ).mod(uint(N))), index = (x, z) => z.mul(uint(N)).add(x);
  // A cell and its neighbours. At the rim of the square a cell is its own neighbour
  const around = () => {
    const i = instanceIndex, s = slot.toVar(), l = cellOf(s).toVar(), last = uint(N - 1);
    const west = select(l.x.greaterThan(uint(0)), s.x.add(last).mod(uint(N)), s.x).toVar(), east = select(l.x.lessThan(last), s.x.add(uint(1)).mod(uint(N)), s.x).toVar(), north = select(l.y.greaterThan(uint(0)), s.y.add(last).mod(uint(N)), s.y).toVar(), south = select(l.y.lessThan(last), s.y.add(uint(1)).mod(uint(N)), s.y).toVar();
    return { i, l, w: index(west, s.y), e: index(east, s.y), n: index(s.x, north), s: index(s.x, south), ne: index(east, north), sw: index(west, south), at: vec2(float(l.x), float(l.y)).mul(dx).add(corner) };
  };

  const flow = wgsl(`
fn surfFlow(c:vec4f)->vec2f{return c.yz/max(.002,c.x);}
fn surfFlux(c:vec4f,b:vec4f,n:vec2f)->vec3f{
  let u=surfFlow(c);
  let v=surfFlow(b);
  let left=max(0.,c.x+min(0.,c.w-b.w));
  let right=max(0.,b.x+min(0.,b.w-c.w));
  let a=dot(u,n);
  let d=dot(v,n);
  let r=max(abs(a)+sqrt(9.81*left),abs(d)+sqrt(9.81*right));
  return vec3f(1.,u)*(.5*left*(a+r))+vec3f(1.,v)*(.5*right*(d-r))+vec3f(0.,n*(2.4525*(right*right-left*left)));
}`);
  const solve = wgslFn(`fn surfStep(weight:f32,wave:f32,way:vec2f,soaks:f32,c:vec4f,w:vec4f,e:vec4f,n:vec4f,s:vec4f)->vec4f{
  let depth=-c.w;
  var q=vec3f(0.);
  if(weight<1.){
    let out=surfFlux(c,w,vec2f(-1.,0.))+surfFlux(c,e,vec2f(1.,0.))+surfFlux(c,n,vec2f(0.,-1.))+surfFlux(c,s,vec2f(0.,1.));
    q=c.xyz-${f(ratio)}*out;
    let drag=1.+${f(.0066 * dt)}*length(q.yz)/pow(max(q.x,.002),2.3333);
    q=vec3f(q.x,q.yz/drag);
    let open=soaks*smoothstep(.006,.19,c.w)*(1.-smoothstep(.31,.62,q.x));
    let sunk=min(1.,open*${f(.097 * dt)}/max(.001,q.x));
    let friction=${f(.372 * dt)}*open*length(q.yz)/max(.024,q.x);
    q=vec3f(q.x,q.yz/(1.+friction))*(1.-sunk);
  }
  if(weight>0.){
    let h=max(0.,depth+wave);
    q=mix(q,vec3f(h,select(vec2f(0.),depth*wave*way*sqrt(9.81/${f(DEEP)}),h>.01)),weight*weight);
  }
  let h=clamp(q.x,0.,5.5);
  let scale=min(1.,4.4*h/max(.0001,length(q.yz)));
  return vec4f(h,q.yz*select(0.,scale,h>.002),c.w);
}`, [flow]);
  // x: how much of the water is white, yz: how far the foam has come from where its pattern belongs, w: water tumbling right now
  const carry = wgslFn(`fn surfAir(c:vec4f,w:vec4f,e:vec4f,n:vec4f,s:vec4f,a:vec4f,x:vec4f,z:vec4f,otherX:vec2f,otherZ:vec2f)->vec4f{
  let v=surfFlow(c);
  let ratio=abs(v)*${f(ratio)};
  let old=a+ratio.x*(x-a)+ratio.y*(z-a);
  let strain=(surfFlow(w).x-surfFlow(e).x+surfFlow(n).y-surfFlow(s).y)*${f(.5 / dx)}*${f(Math.sqrt(dx / .2))};
  let speed=length(v);
  let froude=speed*inverseSqrt(9.81*max(.08,c.x));
  let bore=smoothstep(.55,2.7,strain)*smoothstep(.14,.53,froude);
  let wall=max(max(w.w,e.w),max(n.w,s.w))-c.w;
  let impact=smoothstep(.23,.84,wall)*smoothstep(.38,1.4,speed)*smoothstep(.1,2.,strain);
  let source=max(bore,impact)*smoothstep(.012,.074,c.x);
  let roller=max(old.w*${f(.977 ** (dt * 120))},source);
  let live=smoothstep(.001,.009,c.x);
  let wake=max(old.x*${f(.9974 ** (dt * 120))},a.x*${f(.995 ** (dt * 120))});
  let uphill=dot(v,vec2f(e.w-w.w,s.w-n.w))*${f(.5 / dx)};
  let rim=smoothstep(.018,.14,uphill)*(1.-smoothstep(.03,.089,c.x));
  let bubbles=mix(a.x*${f(.992 ** (dt * 120))},mix(wake,1.,min(1.,max(roller*.14,rim*.054)*${f(dt * 120)})),live);
  let loaded=smoothstep(.008,.12,bubbles)*live;
  let relax=.2*smoothstep(${f(.5 * dx)},${f(2 * dx)},max(length(x.yz-otherX),length(z.yz-otherZ)));
  let spread=x.yz+otherX+z.yz+otherZ-4.*a.yz;
  let drift=(old.yz+v*${f(dt)}+relax*spread)*mix(.988,${f(.9985 ** (dt * 120))},loaded);
  return vec4f(bubbles,drift,roller*live);
}`, [flow]);
  // The ground is cut off at DEEP below the still water, for the speed of the waves there; the cell keeps what it really is
  const cut = c => vec4(c.xyz, c.w.max(-DEEP));
  const step = (from, to, old, next, name) => Fn(() => {
    const a = around(), raw = from.element(a.i).toVar(), c = cut(raw).toVar(), cells = [c, ...[a.w, a.e, a.n, a.s].map(i => cut(from.element(i)).toVar())], depth = c.w.negate().toVar();
    const off = vec2(float(a.l.x), float(a.l.y)).mul(dx).sub(half).abs().toVar(), edge = smoothstep(half - 6, half, off.x.max(off.y)).mul(smoothstep(.2, 2, depth)), weight = edge.max(smoothstep(1.95, DEEP - .01, depth)).toVar(), wave = float(0).toVar();
    // where the two meet the waves are as high as where they come in: the sea's own, lower with every step to the shore, would hold back those that break
    If(weight.greaterThan(0), () => { wave.assign(sea.offsetAt({ at: a.at, waterDepth: raw.w.negate().max(DEEP), spacing: dx }).y); });
    const done = solve(weight, wave, way, soak, ...cells).toVar(); to.element(a.i).assign(vec4(done.xyz, raw.w));
    const right = c.y.greaterThan(0), down = c.z.greaterThan(0);
    next.element(a.i).assign(carry(...cells, old.element(a.i), old.element(select(right, a.w, a.e)), old.element(select(down, a.n, a.s)), old.element(select(right, a.e, a.w)).yz, old.element(select(down, a.s, a.n)).yz));
  })().compute(all).setName(name);
  const steps = [step(state, state2, air, air2, 'Surf there'), step(state2, state, air2, air, 'Surf back')];
  let turn = 0;

  // ---- new ground: a strip of cells, `most` rows at a time
  const most = Math.max(1, Math.floor(T.read / N)), heights = new Float32Array(most * N), strip = attributeArray(heights, 'float').toReadOnly(), stripFirst = uniform(0, 'uint'), stripCount = uniform(0, 'uint'), stripAxis = uniform(0, 'uint'), stripKeep = uniform(0);
  const lay = (state, air, name) => Fn(() => {
    const along = instanceIndex.mod(uint(N)), row = instanceIndex.div(uint(N)).toVar();
    If(row.lessThan(stripCount), () => {
      const across = stripFirst.add(row).toVar(), l = select(stripAxis.equal(uint(0)), uvec2(across, along), uvec2(along, across)).toVar(), i = index(l.x.add(baseX).mod(uint(N)), l.y.add(baseZ).mod(uint(N))).toVar();
      const high = strip.element(instanceIndex).toVar(), old = state.element(i).toVar(), still = high.max(-DEEP).negate().toVar(), at = vec2(float(l.x), float(l.y)).mul(dx).add(corner);
      If(stripKeep.greaterThan(.5), () => { state.element(i).assign(vec4(old.x.add(old.w.max(-DEEP)).add(still).max(0), old.yz, high)); })
        .Else(() => {
          const wave = float(0).toVar(); If(still.greaterThan(0), () => { wave.assign(sea.offsetAt({ at, waterDepth: high.negate(), spacing: dx }).y); });
          state.element(i).assign(vec4(still.max(0).add(wave).max(0), 0, 0, high)); air.element(i).assign(vec4(0)); wet.element(i).assign(0);
        });
    });
  })().compute(most * N).setName(name);
  const lays = [lay(state, air, 'Surf ground'), lay(state2, air2, 'Surf ground 2')];

  // ---- what the materials read: three pictures that repeat, one texel to a cell, so that the card smooths between cells
  const made = name => { const t = new THREE.StorageTexture(N, N); t.name = name; t.type = THREE.HalfFloatType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; return t; };
  const moved = made('surfMoved'), look = made('surfLook'), rest = made('surfRest');
  const level = wgslFn(`fn surfLevel(c:vec4f,w:vec4f,e:vec4f,n:vec4f,s:vec4f,ne:vec4f,sw:vec4f)->vec4f{
  let h=c.x+c.w;
  let neighbour=vec4f(w.x,e.x,n.x,s.x);
  let bed=vec4f(w.w,e.w,n.w,s.w);
  let levels=bed+neighbour;
  let adjacent=smoothstep(vec4f(0.),vec4f(.036),neighbour);
  let diagonal=smoothstep(vec2f(0.),vec2f(.036),vec2f(ne.x,sw.x))*.70710678;
  let weight=dot(adjacent,vec4f(1.))+dot(diagonal,vec2f(1.));
  let total=dot(levels,adjacent)+dot(vec2f(ne.w+ne.x,sw.w+sw.x),diagonal);
  let edge=min(h,(total+h*max(0.,.35-weight))/max(.35,weight));
  var stage=mix(edge,h,smoothstep(0.,.018,c.x));
  let surface=mix(vec4f(stage),levels,smoothstep(vec4f(.018),vec4f(.065),neighbour));
  var slope=${f(.5 / dx)}*vec2f(surface.y-surface.x,surface.w-surface.z);
  let cliff=smoothstep(.34,.87,length(vec2f(e.w-w.w,s.w-n.w))*${f(.5 / dx)});
  let low=smoothstep(vec4f(.024),vec4f(.135),neighbour)*smoothstep(vec4f(0.),vec4f(.14),vec4f(c.w)-bed);
  let sum=dot(low,vec4f(1.));
  let blend=cliff*smoothstep(.02,.5,sum)*(1.-smoothstep(.025,.21,c.x));
  stage=mix(stage,min(stage,dot(levels,low)/max(.001,sum)+.007),blend);
  slope*=1.-blend;
  return vec4f(stage,slope,stage-c.w);
}`);
  const lean = wgslFn(`fn surfLean(p:vec2f,s:vec4f,c:vec4f,a:vec4f,bank:f32,t:f32)->vec3f{
  let fade=1.-smoothstep(.48,1.3,bank);
  let u=c.yz/max(.01,c.x);
  let weight=smoothstep(.18,.65,s.w)*smoothstep(.04,.51,s.x);
  let lip=surfLip(p,t);
  let jump=weight*smoothstep(.06,.46,a.w)*smoothstep(.15,.62,length(s.yz))*fade;
  let advect=u*(.06*weight*fade+jump*(.09+.097*lip.x));
  let sheet=a.x*smoothstep(.012,.056,s.w)*(1.-smoothstep(.21,.46,s.w));
  let moving=smoothstep(.12,.86,length(c.yz)/max(.012,c.x));
  let rim=smoothstep(.003,.016,s.w)*(1.-smoothstep(.021,.074,s.w));
  let mat=smoothstep(.012,.063,s.w)*(1.-smoothstep(.085,.28,s.w));
  let lift=weight*.11*s.x+jump*(.19+.18*lip.y)+.009*sheet+.018*rim*max(moving,smoothstep(.02,.46,a.x))+.012*mat*a.x;
  return vec3f(advect.x,s.x+lift,advect.y);
}`, [surfLip(TSL)]);
  const dry = wgslFn(`fn surfWet(old:f32,depth:f32,age:f32)->f32{
  let left=max(0.,sqrt(old)-age);
  return max(left*left,smoothstep(.018,.05,depth));
}`);
  // ---- where a wave hits the shore: the hardest cell of each of 8 x 8 fields, its force in the upper bits
  const FIELDS = 8, PLACE = 18, hits = instancedArray(FIELDS * FIELDS, 'uint').toAtomic(), SCALE = 400;
  const clear = Fn(() => { atomicStore(hits.element(instanceIndex), uint(0)); })().compute(FIELDS * FIELDS).setName('Surf hits clear');
  const publish = (state, air) => Fn(() => {
    const a = around(), raw = state.element(a.i).toVar(), c = cut(raw).toVar(), [w, e, n, s, ne, sw] = [a.w, a.e, a.n, a.s, a.ne, a.sw].map(i => cut(state.element(i)).toVar()), foam = air.element(a.i).toVar(), film = wet.element(a.i);
    const surface = level(c, w, e, n, s, ne, sw).toVar(), bank = e.w.sub(w.w).abs().max(s.w.sub(n.w).abs()).div(2 * dx).toVar(), at = a.at.add(shift).toVar(), to = slot;
    const place = lean(at, surface, c, foam, bank, time).toVar(), wetNow = dry(film, c.x, passed).toVar(), share = smoothstep(1.95, DEEP - .01, raw.w.negate()).oneMinus();
    film.assign(wetNow);
    textureStore(moved, to, vec4(place, surface.w)).toWriteOnly(); textureStore(look, to, vec4(surface.yz, foam.x, foam.w)).toWriteOnly(); textureStore(rest, to, vec4(foam.yz, wetNow, share)).toWriteOnly();
    const speed = c.yz.length().div(c.x.max(.02)), force = c.x.mul(speed).mul(speed).mul(smoothstep(.3, .6, foam.w)).mul(smoothstep(-.65, -.3, c.w)).toVar();
    If(force.greaterThan(.02), () => {
      const field = a.l.y.mul(uint(FIELDS)).div(uint(N)).mul(uint(FIELDS)).add(a.l.x.mul(uint(FIELDS)).div(uint(N)));
      atomicMax(hits.element(field), uint(force.mul(SCALE).min(2 ** (32 - PLACE) - 1)).mul(uint(2 ** PLACE)).add(index(a.l.x, a.l.y)));
    });
  })().compute(all).setName('Surf pictures');
  const publishes = [publish(state, air), publish(state2, air2)];

  // ---- the processor's side
  let first = null, ox = 0, oz = 0, pinX = 0, pinZ = 0, readRow = -1, asking = false, sinceHits = 0, disposed = false;
  const cellAt = (x, z) => [Math.round((x + ox) / dx) - (N - 1) / 2, Math.round((z + oz) / dx) - (N - 1) / 2];
  const settle = () => { corner.value.set(first[0] * dx - ox, first[1] * dx - oz); shift.value.set(ox - pinX, oz - pinZ); baseX.value = slotOf(first[0], N); baseZ.value = slotOf(first[1], N); };
  const read = (axis, from, count, keep) => {
    for (let r = 0; r < count; r++) for (let a = 0; a < N; a++) { const cx = first[0] + (axis ? a : from + r), cz = first[1] + (axis ? from + r : a), h = ground(cx * dx - ox, cz * dx - oz); heights[r * N + a] = Number.isFinite(h) ? h : -40; }
    field.changed = true; strip.value.needsUpdate = true; stripAxis.value = axis; stripFirst.value = from; stripCount.value = count; stripKeep.value = keep ? 1 : 0; renderer.compute(lays[turn]);
  };
  // the same buffers as others may read them: toReadOnly() changes the node it is called on, and the shaders here still write with the first one
  const seen = [[state, air], [state2, air2]].map(pair => pair.map(b => TSL.storage(b.value, 'vec4', all).toReadOnly()));
  const field = {
    read(at, turn) {
      const q = vec2(at).sub(corner).div(dx).round().clamp(0, N - 1), i = index(uint(q.x).add(baseX).mod(uint(N)), uint(q.y).add(baseZ).mod(uint(N)));
      return { water: seen[turn][0].element(i), air: seen[turn][1].element(i) };
    },
    whiten(at, turn, much) {
      const q = vec2(at).sub(corner).div(dx).round().clamp(0, N - 1), cell = [air, air2][turn].element(index(uint(q.x).add(baseX).mod(uint(N)), uint(q.y).add(baseZ).mod(uint(N)))), was = cell.toVar();
      cell.assign(vec4(was.x.max(much), was.yzw));
    },
    N, dx, half, corner, shift, way, time, soak, tick: 0, baseX, baseZ, moved, look, rest, slot, cellOf, index,
    get state() { return turn ? state2 : state; },
    /** both of them, for shaders that are made once: what stands in it is that of the last full pair of steps */
    buffers: [[state, air], [state2, air2]], get turn() { return turn; },
    /** 0..1: how much of the square has been read since it was laid somewhere new */
    get known() { return readRow < 0 || field.keep ? 1 : readRow / N; },
    setOrigin(x, z) { if (x === ox && z === oz) return; if (!first) { pinX = x; pinZ = z; } ox = x; oz = z; if (first) settle(); },
    /** Before the steps: brings the square nearer to where it should lie. Returns true if it starts anew somewhere else */
    follow(x, z, whole = false) {
      const want = cellAt(x, z); let fresh = false;
      if (!first) { first = want; pinX = Math.round(ox); pinZ = Math.round(oz); settle(); for (let r = 0; r < N; r += most) read(1, r, Math.min(most, N - r), false); return true; }
      const go = nextStrip(first, want, N, most);
      if (go?.far) { first = want; settle(); readRow = 0; field.keep = false; fresh = true; }
      else if (go && readRow < 0) { first = go.corner; settle(); read(go.axis, go.first - first[go.axis], go.count, false); }
      if (readRow >= 0) do { const count = Math.min(most, N - readRow); read(1, readRow, count, field.keep); readRow += count; if (readRow >= N) { readRow = -1; field.keep = false; } } while (whole && readRow >= 0);
      return fresh;
    },
    keep: false,
    /** Ground was read since the last publish(): also a frame in which no time goes by has to show it */
    changed: false,
    /** The ground is not what it was: read it again, a few rows in each update, and leave the water on it */
    reread() { if (first && readRow < 0) { field.keep = true; readRow = 0; } },
    step(extra) {
      for (let i = 0; i < T.steps; i++) { renderer.compute(steps[turn]); turn = 1 - turn; }
      field.tick++; time.value = field.tick * TICK % 3600; extra?.();
    },
    publish(seconds) { field.changed = false; passed.value = Math.min(1, seconds / options.drySeconds); renderer.compute(publishes[turn]); },
    /** Asks the card for the hits, never more than one question at a time. report([{ x, z, force }]) comes a few frames later */
    askHits(dt, report) {
      sinceHits += dt; if (asking || sinceHits < .12 || disposed) return; sinceHits = 0; asking = true;
      const at = [...first];
      renderer.getArrayBufferAsync(hits.value).then(buffer => {
        asking = false; if (disposed) return;
        const list = []; for (const v of new Uint32Array(buffer)) { const force = (v >>> PLACE) / SCALE, i = v & (2 ** PLACE - 1); if (force > 0) list.push({ x: (at[0] + i % N) * dx - ox, z: (at[1] + Math.floor(i / N)) * dx - oz, force }); }
        report(list);
      }, () => { asking = false; });
      renderer.compute(clear);
    },
    dispose() { disposed = true; for (const k of [...steps, ...lays, ...publishes, clear]) k.dispose(); for (const t of [moved, look, rest]) t.dispose(); for (const b of [state, state2, air, air2, wet, strip, hits]) b.value.dispose?.(); },
  };
  return field;
}
