/* The white heads that roll down the front of a breaker, and spray: born where the water tumbles, and gone in half a second. All on the graphics card.
 * Ported from three-waterworks (https://github.com/voyager-so/three-waterworks, commit 30473b0bd1d15e9f3458701a5e11a9612d0ab1db, src/coast/roller.ts, src/coast/spray.ts): MIT License,
 * Copyright (c) 2026 three-waterworks contributors, full text in NOTICE and, in short, at the top of field.js. */
import { SURF_TIERS, TICK } from './numbers.js';
import { surfLip } from './field.js';

export function surfDrops(THREE, TSL, { renderer, field, pictures, tier, sun, sunColor, skyColor, amount }) {
  const { Fn, If, instancedArray, instanceIndex, uint, float, vec2, vec3, vec4, atomicAdd, atomicStore, positionGeometry, positionWorld, cameraPosition, cameraWorldMatrix, varying, texture, texture3D, uv, wgsl, wgslFn } = TSL;
  const T = SURF_TIERS[tier], { N, dx, corner, shift, time, baseX, baseZ } = field, group = new THREE.Group(), lip = surfLip(TSL), frame = uint(time.mul(60).round()), things = [];
  const f = v => { const s = String(+v.toPrecision(9)); return /[.e]/.test(s) ? s : s + '.'; };
  // the same buffer as a vertex may read it: toReadOnly() changes the node it is called on, and the compute shaders still write with the first one
  const seen = list => TSL.storage(list.value, 'vec4', list.value.count).toReadOnly();
  // places are kept as the game's [x, z] + shift, which stays true when the game moves its [0, 0]
  const slotAt = p => { const q = p.sub(shift).sub(corner).div(dx).round().clamp(0, N - 1), x = uint(q.x).add(baseX).mod(uint(N)), z = uint(q.y).add(baseZ).mod(uint(N)); return field.index(x, z); };
  const cellHere = () => { const s = field.slot.toVar(), l = field.cellOf(s).toVar(), last = uint(N - 1); return { l, inner: l.x.greaterThan(uint(0)).and(l.y.greaterThan(uint(0))).and(l.x.lessThan(last)).and(l.y.lessThan(last)), at: vec2(float(l.x), float(l.y)).mul(dx).add(corner).add(shift),
    w: field.index(s.x.add(last).mod(uint(N)), s.y), e: field.index(s.x.add(uint(1)).mod(uint(N)), s.y), n: field.index(s.x, s.y.add(last).mod(uint(N))), s: field.index(s.x, s.y.add(uint(1)).mod(uint(N))) }; };

  // ---- rolling heads: each tick owns a row, and a head keeps its place in it until it is gone
  const rows = T.lobeTicks, batch = T.lobes, many = rows * batch;
  const centres = instancedArray(many, 'vec4'), axes = instancedArray(many, 'vec4'), cursor = instancedArray(1, 'uint').toAtomic(), start = frame.mod(uint(rows)).mul(uint(batch));
  const shoulder = wgslFn(`fn surfHead(p:vec2f,t:f32,c:vec4f,a:vec4f,g:vec2f,amount:f32)->vec4f{
  let slope=length(g);
  let d=g/max(.001,slope);
  let push=dot(d,c.yz)/max(.02,c.x);
  let drop=min(.92,min(.79*slope,.97*c.x));
  let strength=smoothstep(.08,.52,a.w)*smoothstep(.36,1.38,push)*smoothstep(.08,.39,drop)*min(1.3,amount);
  let lip=surfLip(p,t);
  let radius=strength*(.061+.234*drop)*(.87+.32*lip.y+.23*lip.x)*${f(1 + (dx - .2) * 1.5)};
  let origin=p+d*(.099*push+1.11*radius);
  return vec4f(origin.x,c.x+c.w+radius*(.58+.37*lip.y),origin.y,radius);
}`, [lip]);
  const travel = wgslFn(`fn surfHeadGo(p:vec4f,axis:vec4f,c:vec4f,age:f32)->vec4f{
  let drag=smoothstep(.15,.92,age);
  let velocity=mix(axis.xy*axis.z,c.yz/max(.03,c.x),drag);
  let xz=p.xz+velocity/60.;
  let surface=c.w+c.x+p.w*(.8-1.04*drag);
  let y=p.y+clamp(surface-p.y,-.046,.028)*(.18+.69*drag);
  return vec4f(xz.x,y,xz.y,p.w);
}`);
  const clearHeads = Fn(() => { If(instanceIndex.equal(uint(0)), () => { atomicStore(cursor.element(uint(0)), uint(0)); }); centres.element(start.add(instanceIndex)).assign(vec4(0)); })().compute(batch).setName('Surf heads clear');
  const every = uint(tier === 'full' ? 9 : 7);
  const heads = field.buffers.map(([state, air]) => Fn(() => {
    const i = instanceIndex, a = air.element(i).toVar(), phase = i.mul(uint(747796405)).add(i.div(uint(N)).mul(uint(83))).mod(every);
    If(frame.mod(every).equal(phase).and(a.w.greaterThan(.22)), () => {
      const here = cellHere(), c = state.element(i).toVar(), high = j => { const v = state.element(j).toVar(); return v.x.add(v.w); };
      If(here.inner, () => {
        const g = vec2(high(here.w).sub(high(here.e)), high(here.n).sub(high(here.s))).mul(.5 / dx).toVar(), head = shoulder(here.at, time, c, a, g, amount).toVar();
        If(head.w.greaterThan(.056), () => {
          const j = atomicAdd(cursor.element(uint(0)), uint(1)).toVar();
          If(j.lessThan(uint(batch)), () => { const to = start.add(j); centres.element(to).assign(head); axes.element(to).assign(vec4(g.normalize(), c.yz.length().div(c.x.max(.01)).add(.94).min(4.6), time)); });
        });
      });
    });
  })().compute(N * N).setName('Surf heads'));
  const carried = field.buffers.map(([state]) => Fn(() => {
    const i = instanceIndex, p = centres.element(i).toVar(), axis = axes.element(i).toVar(), age = time.sub(axis.w).mul(60 / rows).toVar();
    If(p.w.greaterThan(0).and(age.greaterThan(0)), () => { centres.element(i).assign(travel(p, axis, state.element(slotAt(p.xz.sub(axis.xy.mul(age.oneMinus().mul(.4))))), age)); });
  })().compute(many).setName('Surf heads go'));

  const spin = wgsl(`fn surfSpin(p:vec3f,d:vec2f,age:f32)->vec3f{
  let a=age*2.57;
  let front=dot(p.xz,d);
  let offset=front*(cos(a)-1.)-p.y*sin(a);
  return p+vec3f(d.x*offset,front*sin(a)+p.y*(cos(a)-1.),d.y*offset);
}`);
  const tumble = wgslFn(`fn surfRoll(q:vec3f,centre:vec4f,dir:vec2f,age:f32,eye:vec3f,volume:texture_3d<f32>,smp:sampler)->vec3f{
  if(centre.w<=0.||age>=1.||age<0.){return vec3f(0.,-999.,0.);}
  let radius=centre.w*(1.-smoothstep(${tier === 'full' ? '22.,38.' : '14.,26.'},length(centre.xyz-eye)));
  let side=vec2f(dir.y,-dir.x)*q.x*1.29+dir*(q.z-.22*q.y*q.y);
  let shape=vec3f(side.x,q.y*(1.19-.57*age)-.24*age,side.y);
  let st=surfSpin(shape*radius,dir,age)+vec3f(centre.w*14.);
  let cloud=textureSampleLevel(volume,smp,st*1.19,0.);
  let scale=clamp(1.+1.21*(cloud.a-.5)+.89*(cloud.r-.5)+.47*(cloud.g-.5),.52,1.48);
  let fold=vec3f(dir.x,0.,dir.y)*(.36*q.y+.53*(cloud.g-.5));
  return centre.xyz+(shape*scale+fold)*radius;
}`, [spin]);
  const lit = wgslFn(`fn surfHeadLight(p:vec3f,q:vec3f,centre:vec4f,dir:vec2f,age:f32,eye:vec3f,sun:vec3f,key:vec3f,air:vec3f,volume:texture_3d<f32>,smp:sampler)->vec4f{
  let view=normalize(eye-p);
  let st=(surfSpin(p-centre.xyz,dir,age)+vec3f(centre.w*14.))*1.19;
  let beam=surfSpin(sun,dir,age);
  let a=textureSampleLevel(volume,smp,st,0.);
  let b=textureSampleLevel(volume,smp,st*3.47+.23*a.rga,0.);
  let grain=textureSampleLevel(volume,smp,st*9.18+.24*b.rgb,0.);
  let light=textureSampleLevel(volume,smp,st+.092*beam,0.);
  let depth=1.37*(a.a-.5)+1.21*(a.r-.5)+.74*(a.g-.5)+.98*(b.g-.5)+.79*(grain.g-.5);
  let face=normalize(q+1.33*(a.rgb-.5)+.87*(b.rgb-.5));
  let cavity=saturate(.52+2.48*(a.r-light.r)+.36*depth+.43*q.y);
  let incidence=saturate(.29+.73*dot(face,sun)+.42*face.y);
  let fill=air*mix(.22,1.1,smoothstep(-.68,.76,face.y));
  let sparkle=saturate(dot(-view,sun));
  let white=fill+key*(.08+1.19*incidence+.21*sparkle*sparkle);
  let edge=smoothstep(.19,.83,dot(q,view)+.44*depth+.39*(grain.r-.5));
  let life=smoothstep(0.,.14,age)*(1.-smoothstep(.48,1.,age));
  let alpha=life*edge*smoothstep(-.38,.24,depth+.17*q.y+.11*b.b);
  return vec4f(white*(.31+.83*cavity)*(.41+.72*b.r+.51*grain.b),alpha);
}`, [spin]);
  {
    const ball = new THREE.IcosahedronGeometry(1, T.lobeDetail), from = ball.attributes.position, known = new Map(), points = [], list = [], geometry = new THREE.InstancedBufferGeometry();
    for (let i = 0; i < from.count; i++) { const p = [from.getX(i), from.getY(i), from.getZ(i)], key = p.map(v => v.toFixed(5)).join(); if (!known.has(key)) { known.set(key, points.length / 3); points.push(...p); } list.push(known.get(key)); }
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points), 3)); geometry.setIndex(list); geometry.instanceCount = many; ball.dispose();
    const stored = seen(centres).element(instanceIndex), centre = vec4(stored.x.sub(shift.x), stored.y, stored.z.sub(shift.y), stored.w), axis = seen(axes).element(instanceIndex), dir = axis.xy, age = time.sub(axis.w).mul(60 / rows), q = positionGeometry, side = dir.yx.mul(vec2(1, -1)).mul(q.x).add(dir.mul(q.z));
    const volume = texture3D(pictures.billow), material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    material.positionNode = tumble(q, centre, dir, age, cameraPosition, volume, volume);
    const shade = lit(positionWorld, varying(vec3(side.x, q.y, side.y)), varying(centre), varying(dir), varying(age), cameraPosition, sun, sunColor, skyColor, volume, volume).toVar(); material.colorNode = shade.rgb; material.opacityNode = shade.w;
    const mesh = new THREE.Mesh(geometry, material); mesh.name = 'surf heads'; mesh.frustumCulled = false; mesh.renderOrder = 1; group.add(mesh); things.push(geometry, material);
  }

  // ---- spray: four pieces to a launch, one of them mist. What is kept is the launch; where a drop is now follows from it
  const life = 32, sprays = life * T.drops, born = instancedArray(sprays, 'vec4'), jets = instancedArray(sprays, 'vec4'), cursor2 = instancedArray(1, 'uint').toAtomic(), start2 = frame.mod(uint(life)).mul(uint(T.drops));
  const chance = wgsl(`fn surfChance(id:u32)->vec4f{
  var s=(vec4u(id)+vec4u(41u,83u,137u,293u))*747796405u+2891336453u;
  s=((s>>((s>>vec4u(28u))+4u))^s)*277803737u;
  return vec4f((s>>vec4u(22u))^s)/4294967296.;
}`);
  const launch = wgslFn(`fn surfJet(i:u32,p:vec2f,c:vec4f,a:vec4f,t:f32,amount:f32)->vec4f{
  let v=c.yz/max(c.x,.01);
  let split=surfLip(p,t).x;
  let crown=smoothstep(.025,.31,c.w+c.x);
  let f=smoothstep(.09,.76,a.w)*smoothstep(.079,.24,c.x)*crown*max(.22+.78*split,smoothstep(-.41,.04,c.w));
  let seed=surfChance(i+u32(t*60.)*105943u);
  if(seed.w>f*${f(.72 * Math.min(1, (dx / .2) ** 2 * T.drops / 128))}*amount){return vec4f(0.);}
  let slam=saturate(c.w+1.)*smoothstep(.35,1.24,c.x+c.w);
  let lift=(.77+1.49*f+1.09*slam)*(.65+.65*seed.z);
  let side=(seed.xy-.5)*1.48+v*(1.06+.61*seed.z);
  return vec4f(side.x,lift,side.y,f);
}`, [chance, lip]);
  const birth = wgslFn(`fn surfBirth(i:u32,p:vec2f,c:vec4f,t:f32)->vec4f{
  let jitter=surfChance(i+u32(t*60.)).xy-.5;
  let h=c.x+c.w;
  let lean=smoothstep(.12,.54,c.x)*smoothstep(.05,.53,h);
  let origin=p+jitter*${f(dx)}+.23*lean*c.yz/max(.01,c.x);
  return vec4f(origin.x,h+lean*(.16*h+.22),origin.y,t);
}`, [chance]);
  const clearSpray = Fn(() => { If(instanceIndex.equal(uint(0)), () => { atomicStore(cursor2.element(uint(0)), uint(0)); }); jets.element(start2.add(instanceIndex)).assign(vec4(0)); })().compute(T.drops).setName('Surf spray clear');
  const spray = field.buffers.map(([state, air]) => Fn(() => {
    const i = instanceIndex, a = air.element(i).toVar();
    If(a.w.greaterThan(.09), () => {
      const here = cellHere(), c = state.element(i).toVar(), jet = launch(i, here.at, c, a, time, amount).toVar();
      If(jet.w.greaterThan(.01), () => { const j = atomicAdd(cursor2.element(uint(0)), uint(1)).toVar(); If(j.lessThan(uint(T.drops)), () => { born.element(start2.add(j)).assign(birth(i, here.at, c, time)); jets.element(start2.add(j)).assign(jet); }); });
    });
  })().compute(N * N).setName('Surf spray'));
  const arc = wgslFn(`fn surfArc(p:vec3f,id:u32,birth:vec4f,jet:vec4f,shift:vec2f,t:f32,eye:vec3f,cam:mat4x4f)->vec4f{
  let dt=t-birth.w;
  if(dt>.53||dt<0.||jet.w==0.){return vec4f(0.,-999.,0.,0.);}
  let plume=(id%4u)==0u;
  let seed=surfChance(id+u32(birth.w*60.)*2371u);
  let speed=jet.xyz*(.69+.54*seed.y)+vec3f(seed.x-.5,0.,seed.z-.5)*1.86;
  let centre=birth.xyz-vec3f(shift.x,0.,shift.y)+speed*dt-vec3f(0.,4.905*dt*dt,0.);
  let fade=1.-smoothstep(.02,.44,birth.y-centre.y);
  let weight=smoothstep(0.,.047,dt)*(1.-smoothstep(.28,.53,dt))*fade*abs(jet.w)*smoothstep(.32,2.25,length(centre-eye));
  var q=p.xy;
  if(!plume){
    let v=speed-vec3f(0.,9.81*dt,0.);
    let motion=vec2f(dot(cam[0].xyz,v),dot(cam[1].xyz,v));
    q+=motion*dot(q,motion)*.115;
  }
  let drop=min(.004+.016*seed.w*seed.w,.0024*length(centre-eye));
  let scale=select(drop,.083+.17*seed.w+.28*dt,plume);
  return vec4f(centre+(cam[0].xyz*q.x+cam[1].xyz*q.y)*scale,weight*select(1.45,.05,plume));
}`, [chance]);
  {
    const quad = new THREE.PlaneGeometry(), geometry = new THREE.InstancedBufferGeometry(); geometry.setIndex(quad.index); geometry.setAttribute('position', quad.attributes.position); geometry.setAttribute('uv', quad.attributes.uv); geometry.instanceCount = sprays * 4;
    const id = instanceIndex.div(uint(4)), drop = arc(positionGeometry, instanceIndex, seen(born).element(id), seen(jets).element(id), shift, time, cameraPosition, cameraWorldMatrix).toVar(), material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    material.positionNode = drop.xyz; const forward = positionWorld.sub(cameraPosition).normalize().dot(sun).max(0);
    material.colorNode = sunColor.mul(forward.pow(6).mul(1.35).add(.75)).add(skyColor.mul(.7));
    material.opacityNode = varying(drop.w).mul(uv().sub(.5).length().mul(-2).add(1).max(0)).mul(texture(pictures.froth, uv().mul(.32)).r.mul(2)).clamp(0, 1);
    const mesh = new THREE.Mesh(geometry, material); mesh.name = 'surf spray'; mesh.frustumCulled = false; mesh.renderOrder = 2; group.add(mesh); things.push(geometry, material);
  }
  return {
    group,
    /** After each tick of the water */
    step() { if (!group.visible) return; const t = field.turn; renderer.compute([clearHeads, heads[t], carried[t], clearSpray, spray[t]]); },
    dispose() { group.removeFromParent(); for (const t of [...things, clearHeads, ...heads, ...carried, clearSpray, ...spray]) t.dispose(); for (const b of [centres, axes, cursor, born, jets, cursor2]) b.value.dispose?.(); },
  };
}
