/* partmoor 0.101.0 surf | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
/* with work of others, MIT: Copyright (c) 2026 three-waterworks contributors. Full text: NOTICE in that repository */
(()=>{'use strict';const SURF={drySeconds:13,soak:1,foam:1,drops:1,clearness:2.4,fade:10,hitForce:.12,sun:[-.35,.5,-.8],sunColor:[1,.96,.9],skyColor:[.5,.62,.7],};const SURF_TIERS={full:{cell:.2,cells:321,steps:2,lobes:48,lobeTicks:20,lobeDetail:2,drops:128,read:1300},phone:{cell:.4,cells:161,steps:1,lobes:12,lobeTicks:20,lobeDetail:1,drops:20,read:650},};const TICK=1/60;const LONGEST=.1;const DEEP=3.2;const mod=(v,n)=>v-Math.floor(v/n)*n;const slotOf=(cell,cells)=>mod(cell,cells);function nextStrip(corner,want,cells,most){const d=[want[0]-corner[0],want[1]-corner[1]];if(!d[0]&&!d[1])return null;if(Math.abs(d[0])>=cells/2||Math.abs(d[1])>=cells/2)return{far:true};const axis=Math.abs(d[0])>=Math.abs(d[1])?0:1,count=Math.min(most,Math.abs(d[axis])),next=[...corner];next[axis]+=Math.sign(d[axis])*count;return{corner:next,axis,first:d[axis]>0?corner[axis]+cells:next[axis],count};}
const forceOf=(depth,speed)=>depth*speed*speed;const loudOf=force=>1-Math.exp(-force/1.5);function hitList({near=7,quiet=.7}={}){let live=[],fresh=[];return{report(reports,now){live=live.filter(h=>now-h.last<quiet);for(const r of[...reports].sort((a,b)=>b.force-a.force)){const known=live.find(h=>Math.hypot(h.x-r.x,h.z-r.z)<near);if(known){if(known.last!==now){known.x=r.x;known.z=r.z;}known.last=now;continue;}
live.push({x:r.x,z:r.z,last:now});fresh.push({x:r.x,z:r.z,force:r.force,loud:loudOf(r.force)});}},take(){const got=fresh;fresh=[];return got;},shift(dx,dz){for(const h of[...live,...fresh]){h.x+=dx;h.z+=dz;}},};}
const canRunSurf=(THREE,TSL,renderer)=>!!(renderer?.backend?.isWebGPUBackend&&parseInt(THREE.REVISION)>=183&&THREE.StorageTexture&&TSL.instancedArray&&TSL.wgslFn);const surfLip=TSL=>TSL.wgsl(`
fn surfLip(p:vec2f,t:f32)->vec2f{
  let a=sin(dot(p,vec2f(1.24,-.65))+1.87*t);
  let b=sin(dot(p,vec2f(-.84,1.57))-4.79*t+1.1);
  let c=sin(dot(p,vec2f(3.43,1.52))-5.4*t+a);
  let fine=sin(dot(p,vec2f(-8.7,3.13))-9.2*t+b*2.);
  return vec2f(smoothstep(-.46,1.01,a+.56*b+.31*c),.46*a+.35*b+.24*c+.13*fine);
}`);function surfField(THREE,TSL,{renderer,sea,ground,tier,options}){const{Fn,If,instancedArray,attributeArray,instanceIndex,uniform,uvec2,uint,float,vec2,vec3,vec4,select,max,smoothstep,textureStore,atomicMax,atomicStore,wgsl,wgslFn}=TSL;const T=SURF_TIERS[tier],N=T.cells,dx=T.cell,all=N*N,dt=TICK/T.steps,ratio=dt/dx,half=(N-1)/2*dx,f=v=>{const s=String(+v.toPrecision(9));return/[.e]/.test(s)?s:s+'.';};const state=instancedArray(all,'vec4'),state2=instancedArray(all,'vec4'),air=instancedArray(all,'vec4'),air2=instancedArray(all,'vec4'),wet=instancedArray(all,'float');const baseX=uniform(0,'uint'),baseZ=uniform(0,'uint'),corner=uniform(new THREE.Vector2()),shift=uniform(new THREE.Vector2()),way=uniform(new THREE.Vector2(0,1)),time=uniform(0),soak=uniform(options.soak),passed=uniform(0);const slot=uvec2(instanceIndex.mod(uint(N)),instanceIndex.div(uint(N))),cellOf=s=>uvec2(s.x.add(uint(N)).sub(baseX).mod(uint(N)),s.y.add(uint(N)).sub(baseZ).mod(uint(N))),index=(x,z)=>z.mul(uint(N)).add(x);const around=()=>{const i=instanceIndex,s=slot.toVar(),l=cellOf(s).toVar(),last=uint(N-1);const west=select(l.x.greaterThan(uint(0)),s.x.add(last).mod(uint(N)),s.x).toVar(),east=select(l.x.lessThan(last),s.x.add(uint(1)).mod(uint(N)),s.x).toVar(),north=select(l.y.greaterThan(uint(0)),s.y.add(last).mod(uint(N)),s.y).toVar(),south=select(l.y.lessThan(last),s.y.add(uint(1)).mod(uint(N)),s.y).toVar();return{i,l,w:index(west,s.y),e:index(east,s.y),n:index(s.x,north),s:index(s.x,south),ne:index(east,north),sw:index(west,south),at:vec2(float(l.x),float(l.y)).mul(dx).add(corner)};};const flow=wgsl(`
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
}`);const solve=wgslFn(`fn surfStep(weight:f32,wave:f32,way:vec2f,soaks:f32,c:vec4f,w:vec4f,e:vec4f,n:vec4f,s:vec4f)->vec4f{
  let depth=-c.w;
  var q=vec3f(0.);
  if(weight<1.){
    let out=surfFlux(c,w,vec2f(-1.,0.))+surfFlux(c,e,vec2f(1.,0.))+surfFlux(c,n,vec2f(0.,-1.))+surfFlux(c,s,vec2f(0.,1.));
    q=c.xyz-${f(ratio)}*out;
    let drag=1.+${f(.0066*dt)}*length(q.yz)/pow(max(q.x,.002),2.3333);
    q=vec3f(q.x,q.yz/drag);
    let open=soaks*smoothstep(.006,.19,c.w)*(1.-smoothstep(.31,.62,q.x));
    let sunk=min(1.,open*${f(.097*dt)}/max(.001,q.x));
    let friction=${f(.372*dt)}*open*length(q.yz)/max(.024,q.x);
    q=vec3f(q.x,q.yz/(1.+friction))*(1.-sunk);
  }
  if(weight>0.){
    let h=max(0.,depth+wave);
    q=mix(q,vec3f(h,select(vec2f(0.),depth*wave*way*sqrt(9.81/${f(DEEP)}),h>.01)),weight*weight);
  }
  let h=clamp(q.x,0.,5.5);
  let scale=min(1.,4.4*h/max(.0001,length(q.yz)));
  return vec4f(h,q.yz*select(0.,scale,h>.002),c.w);
}`,[flow]);const carry=wgslFn(`fn surfAir(c:vec4f,w:vec4f,e:vec4f,n:vec4f,s:vec4f,a:vec4f,x:vec4f,z:vec4f,otherX:vec2f,otherZ:vec2f)->vec4f{
  let v=surfFlow(c);
  let ratio=abs(v)*${f(ratio)};
  let old=a+ratio.x*(x-a)+ratio.y*(z-a);
  let strain=(surfFlow(w).x-surfFlow(e).x+surfFlow(n).y-surfFlow(s).y)*${f(.5/dx)}*${f(Math.sqrt(dx/.2))};
  let speed=length(v);
  let froude=speed*inverseSqrt(9.81*max(.08,c.x));
  let bore=smoothstep(.55,2.7,strain)*smoothstep(.14,.53,froude);
  let wall=max(max(w.w,e.w),max(n.w,s.w))-c.w;
  let impact=smoothstep(.23,.84,wall)*smoothstep(.38,1.4,speed)*smoothstep(.1,2.,strain);
  let source=max(bore,impact)*smoothstep(.012,.074,c.x);
  let roller=max(old.w*${f(.977**(dt*120))},source);
  let live=smoothstep(.001,.009,c.x);
  let wake=max(old.x*${f(.9974**(dt*120))},a.x*${f(.995**(dt*120))});
  let uphill=dot(v,vec2f(e.w-w.w,s.w-n.w))*${f(.5/dx)};
  let rim=smoothstep(.018,.14,uphill)*(1.-smoothstep(.03,.089,c.x));
  let bubbles=mix(a.x*${f(.992**(dt*120))},mix(wake,1.,min(1.,max(roller*.14,rim*.054)*${f(dt*120)})),live);
  let loaded=smoothstep(.008,.12,bubbles)*live;
  let relax=.2*smoothstep(${f(.5*dx)},${f(2*dx)},max(length(x.yz-otherX),length(z.yz-otherZ)));
  let spread=x.yz+otherX+z.yz+otherZ-4.*a.yz;
  let drift=(old.yz+v*${f(dt)}+relax*spread)*mix(.988,${f(.9985**(dt*120))},loaded);
  return vec4f(bubbles,drift,roller*live);
}`,[flow]);const cut=c=>vec4(c.xyz,c.w.max(-DEEP));const step=(from,to,old,next,name)=>Fn(()=>{const a=around(),raw=from.element(a.i).toVar(),c=cut(raw).toVar(),cells=[c,...[a.w,a.e,a.n,a.s].map(i=>cut(from.element(i)).toVar())],depth=c.w.negate().toVar();const off=vec2(float(a.l.x),float(a.l.y)).mul(dx).sub(half).abs().toVar(),edge=smoothstep(half-6,half,off.x.max(off.y)).mul(smoothstep(.2,2,depth)),weight=edge.max(smoothstep(1.95,DEEP-.01,depth)).toVar(),wave=float(0).toVar();If(weight.greaterThan(0),()=>{wave.assign(sea.offsetAt({at:a.at,waterDepth:raw.w.negate().max(DEEP),spacing:dx}).y);});const done=solve(weight,wave,way,soak,...cells).toVar();to.element(a.i).assign(vec4(done.xyz,raw.w));const right=c.y.greaterThan(0),down=c.z.greaterThan(0);next.element(a.i).assign(carry(...cells,old.element(a.i),old.element(select(right,a.w,a.e)),old.element(select(down,a.n,a.s)),old.element(select(right,a.e,a.w)).yz,old.element(select(down,a.s,a.n)).yz));})().compute(all).setName(name);const steps=[step(state,state2,air,air2,'Surf there'),step(state2,state,air2,air,'Surf back')];let turn=0;const most=Math.max(1,Math.floor(T.read/N)),heights=new Float32Array(most*N),strip=attributeArray(heights,'float').toReadOnly(),stripFirst=uniform(0,'uint'),stripCount=uniform(0,'uint'),stripAxis=uniform(0,'uint'),stripKeep=uniform(0);const lay=(state,air,name)=>Fn(()=>{const along=instanceIndex.mod(uint(N)),row=instanceIndex.div(uint(N)).toVar();If(row.lessThan(stripCount),()=>{const across=stripFirst.add(row).toVar(),l=select(stripAxis.equal(uint(0)),uvec2(across,along),uvec2(along,across)).toVar(),i=index(l.x.add(baseX).mod(uint(N)),l.y.add(baseZ).mod(uint(N))).toVar();const high=strip.element(instanceIndex).toVar(),old=state.element(i).toVar(),still=high.max(-DEEP).negate().toVar(),at=vec2(float(l.x),float(l.y)).mul(dx).add(corner);If(stripKeep.greaterThan(.5),()=>{state.element(i).assign(vec4(old.x.add(old.w.max(-DEEP)).add(still).max(0),old.yz,high));})
.Else(()=>{const wave=float(0).toVar();If(still.greaterThan(0),()=>{wave.assign(sea.offsetAt({at,waterDepth:high.negate(),spacing:dx}).y);});state.element(i).assign(vec4(still.max(0).add(wave).max(0),0,0,high));air.element(i).assign(vec4(0));wet.element(i).assign(0);});});})().compute(most*N).setName(name);const lays=[lay(state,air,'Surf ground'),lay(state2,air2,'Surf ground 2')];const made=name=>{const t=new THREE.StorageTexture(N,N);t.name=name;t.type=THREE.HalfFloatType;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=t.minFilter=THREE.LinearFilter;t.generateMipmaps=false;return t;};const moved=made('surfMoved'),look=made('surfLook'),rest=made('surfRest');const level=wgslFn(`fn surfLevel(c:vec4f,w:vec4f,e:vec4f,n:vec4f,s:vec4f,ne:vec4f,sw:vec4f)->vec4f{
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
  var slope=${f(.5/dx)}*vec2f(surface.y-surface.x,surface.w-surface.z);
  let cliff=smoothstep(.34,.87,length(vec2f(e.w-w.w,s.w-n.w))*${f(.5/dx)});
  let low=smoothstep(vec4f(.024),vec4f(.135),neighbour)*smoothstep(vec4f(0.),vec4f(.14),vec4f(c.w)-bed);
  let sum=dot(low,vec4f(1.));
  let blend=cliff*smoothstep(.02,.5,sum)*(1.-smoothstep(.025,.21,c.x));
  stage=mix(stage,min(stage,dot(levels,low)/max(.001,sum)+.007),blend);
  slope*=1.-blend;
  return vec4f(stage,slope,stage-c.w);
}`);const lean=wgslFn(`fn surfLean(p:vec2f,s:vec4f,c:vec4f,a:vec4f,bank:f32,t:f32)->vec3f{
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
}`,[surfLip(TSL)]);const dry=wgslFn(`fn surfWet(old:f32,depth:f32,age:f32)->f32{
  let left=max(0.,sqrt(old)-age);
  return max(left*left,smoothstep(.018,.05,depth));
}`);const FIELDS=8,PLACE=18,hits=instancedArray(FIELDS*FIELDS,'uint').toAtomic(),SCALE=400;const clear=Fn(()=>{atomicStore(hits.element(instanceIndex),uint(0));})().compute(FIELDS*FIELDS).setName('Surf hits clear');const publish=(state,air)=>Fn(()=>{const a=around(),raw=state.element(a.i).toVar(),c=cut(raw).toVar(),[w,e,n,s,ne,sw]=[a.w,a.e,a.n,a.s,a.ne,a.sw].map(i=>cut(state.element(i)).toVar()),foam=air.element(a.i).toVar(),film=wet.element(a.i);const surface=level(c,w,e,n,s,ne,sw).toVar(),bank=e.w.sub(w.w).abs().max(s.w.sub(n.w).abs()).div(2*dx).toVar(),at=a.at.add(shift).toVar(),to=slot;const place=lean(at,surface,c,foam,bank,time).toVar(),wetNow=dry(film,c.x,passed).toVar(),share=smoothstep(1.95,DEEP-.01,raw.w.negate()).oneMinus();film.assign(wetNow);textureStore(moved,to,vec4(place,surface.w)).toWriteOnly();textureStore(look,to,vec4(surface.yz,foam.x,foam.w)).toWriteOnly();textureStore(rest,to,vec4(foam.yz,wetNow,share)).toWriteOnly();const speed=c.yz.length().div(c.x.max(.02)),force=c.x.mul(speed).mul(speed).mul(smoothstep(.3,.6,foam.w)).mul(smoothstep(-.65,-.3,c.w)).toVar();If(force.greaterThan(.02),()=>{const field=a.l.y.mul(uint(FIELDS)).div(uint(N)).mul(uint(FIELDS)).add(a.l.x.mul(uint(FIELDS)).div(uint(N)));atomicMax(hits.element(field),uint(force.mul(SCALE).min(2**(32-PLACE)-1)).mul(uint(2**PLACE)).add(index(a.l.x,a.l.y)));});})().compute(all).setName('Surf pictures');const publishes=[publish(state,air),publish(state2,air2)];let first=null,ox=0,oz=0,pinX=0,pinZ=0,readRow=-1,asking=false,sinceHits=0,disposed=false;const cellAt=(x,z)=>[Math.round((x+ox)/dx)-(N-1)/2,Math.round((z+oz)/dx)-(N-1)/2];const settle=()=>{corner.value.set(first[0]*dx-ox,first[1]*dx-oz);shift.value.set(ox-pinX,oz-pinZ);baseX.value=slotOf(first[0],N);baseZ.value=slotOf(first[1],N);};const read=(axis,from,count,keep)=>{for(let r=0;r<count;r++)for(let a=0;a<N;a++){const cx=first[0]+(axis?a:from+r),cz=first[1]+(axis?from+r:a),h=ground(cx*dx-ox,cz*dx-oz);heights[r*N+a]=Number.isFinite(h)?h:-40;}
field.changed=true;strip.value.needsUpdate=true;stripAxis.value=axis;stripFirst.value=from;stripCount.value=count;stripKeep.value=keep?1:0;renderer.compute(lays[turn]);};const seen=[[state,air],[state2,air2]].map(pair=>pair.map(b=>TSL.storage(b.value,'vec4',all).toReadOnly()));const field={read(at,turn){const q=vec2(at).sub(corner).div(dx).round().clamp(0,N-1),i=index(uint(q.x).add(baseX).mod(uint(N)),uint(q.y).add(baseZ).mod(uint(N)));return{water:seen[turn][0].element(i),air:seen[turn][1].element(i)};},whiten(at,turn,much){const q=vec2(at).sub(corner).div(dx).round().clamp(0,N-1),cell=[air,air2][turn].element(index(uint(q.x).add(baseX).mod(uint(N)),uint(q.y).add(baseZ).mod(uint(N)))),was=cell.toVar();cell.assign(vec4(was.x.max(much),was.yzw));},N,dx,half,corner,shift,way,time,soak,tick:0,baseX,baseZ,moved,look,rest,slot,cellOf,index,get state(){return turn?state2:state;},buffers:[[state,air],[state2,air2]],get turn(){return turn;},get known(){return readRow<0||field.keep?1:readRow/N;},setOrigin(x,z){if(x===ox&&z===oz)return;if(!first){pinX=x;pinZ=z;}ox=x;oz=z;if(first)settle();},follow(x,z,whole=false){const want=cellAt(x,z);let fresh=false;if(!first){first=want;pinX=Math.round(ox);pinZ=Math.round(oz);settle();for(let r=0;r<N;r+=most)read(1,r,Math.min(most,N-r),false);return true;}
const go=nextStrip(first,want,N,most);if(go?.far){first=want;settle();readRow=0;field.keep=false;fresh=true;}
else if(go&&readRow<0){first=go.corner;settle();read(go.axis,go.first-first[go.axis],go.count,false);}
if(readRow>=0)do{const count=Math.min(most,N-readRow);read(1,readRow,count,field.keep);readRow+=count;if(readRow>=N){readRow=-1;field.keep=false;}}while(whole&&readRow>=0);return fresh;},keep:false,changed:false,reread(){if(first&&readRow<0){field.keep=true;readRow=0;}},step(extra){for(let i=0;i<T.steps;i++){renderer.compute(steps[turn]);turn=1-turn;}
field.tick++;time.value=field.tick*TICK%3600;extra?.();},publish(seconds){field.changed=false;passed.value=Math.min(1,seconds/options.drySeconds);renderer.compute(publishes[turn]);},askHits(dt,report){sinceHits+=dt;if(asking||sinceHits<.12||disposed)return;sinceHits=0;asking=true;const at=[...first];renderer.getArrayBufferAsync(hits.value).then(buffer=>{asking=false;if(disposed)return;const list=[];for(const v of new Uint32Array(buffer)){const force=(v>>>PLACE)/SCALE,i=v&(2**PLACE-1);if(force>0)list.push({x:(at[0]+i%N)*dx-ox,z:(at[1]+Math.floor(i/N))*dx-oz,force});}
report(list);},()=>{asking=false;});renderer.compute(clear);},dispose(){disposed=true;for(const k of[...steps,...lays,...publishes,clear])k.dispose();for(const t of[moved,look,rest])t.dispose();for(const b of[state,state2,air,air2,wet,strip,hits])b.value.dispose?.();},};return field;}
const chanceFrom=seed=>()=>(seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296;function frothData(n=256){const field=new Float32Array(n*n*4),chance=chanceFrom(7321);const scatter=(count,radius,weight)=>{for(let i=0;i<count;i++){const x=chance()*n,y=chance()*n,r=radius*(.35+.65*chance()),a=(chance()-.5)*weight,b=(chance()-.5)*weight;for(let v=Math.ceil(y-r);v<=y+r;v++)for(let u=Math.ceil(x-r);u<=x+r;u++){const d=((u-x)**2+(v-y)**2)/(r*r);if(d>=1)continue;const j=4*((v&(n-1))*n+(u&(n-1)));if(weight){const k=(1-d)**2;field[j]+=a*k;field[j+1]+=b*k;}else{field[j+2]=Math.max(field[j+2],1-d*d);field[j+3]=Math.max(field[j+3],1-Math.abs(d-.65)*3);}}}};scatter(160,32,.58);scatter(640,16,.38);scatter(2560,8,.26);scatter(10240,4,.18);scatter(1800,5,0);const bytes=new Uint8ClampedArray(field.length);for(let i=0;i<field.length;i++)bytes[i]=255*(field[i]+(i%4<2?.5:0));return new Uint8Array(bytes.buffer);}
function holesData(size=512){const data=new Uint8ClampedArray(size*size*4),chance=chanceFrom(3977),part=(size/1024)**2,index=(x,y)=>4*((y&(size-1))*size+(x&(size-1)));const layer=(channel,count,radius)=>{for(let i=0;i<count*part;i++){const x=chance()*size,y=chance()*size,r=radius*(.48+.52*chance());if(data[index(Math.floor(x),Math.floor(y))+channel]>54)continue;const height=162+93*chance();for(let j=Math.ceil(y-r);j<=y+r;j++)for(let k=Math.ceil(x-r);k<=x+r;k++){const d=((j-y)**2+(k-x)**2)/(r*r);if(d>=1)continue;const p=index(k,j)+channel;data[p]=Math.max(data[p],height*(1-d*d));if(channel===2)data[p+1]=Math.max(data[p+1],255*(1-Math.abs(d-.74)*4));}}};for(const row of[[0,88,94],[0,308,46],[0,890,24],[1,2400,19],[1,8700,10],[1,24000,5],[2,18500,6],[2,85000,3],[2,140000,1.7]])layer(...row);return new Uint8Array(data.buffer);}
function billowData(n=48){const noise=new Uint8Array(n**3*4),chance=chanceFrom(8537);const octave=m=>{const cells=Float32Array.from({length:m**3},chance),out=new Float32Array(n**3),lo=new Uint16Array(n),hi=new Uint16Array(n),weight=new Float32Array(n);for(let i=0;i<n;i++){const p=i*m/n,t=p%1;lo[i]=Math.floor(p);hi[i]=(lo[i]+1)%m;weight[i]=t*t*(3-2*t);}
let at=0;for(let z=0;z<n;z++)for(let y=0;y<n;y++){const a=(lo[z]*m+lo[y])*m,b=(lo[z]*m+hi[y])*m,c=(hi[z]*m+lo[y])*m,d=(hi[z]*m+hi[y])*m,u=weight[y],v=weight[z];for(let x=0;x<n;x++){const i=lo[x],j=hi[x],t=weight[x],s=1-t;const top=(cells[a+i]*s+cells[a+j]*t)*(1-u)+(cells[b+i]*s+cells[b+j]*t)*u,bottom=(cells[c+i]*s+cells[c+j]*t)*(1-u)+(cells[d+i]*s+cells[d+j]*t)*u;out[at++]=top+(bottom-top)*v;}}
return out;};const[a,b,c,d,e]=[3,6,12,24,40].map(octave);for(let i=0;i<n**3;i++)noise.set([255*(.56*b[i]+.27*c[i]+.12*d[i]+.05*e[i]),255*(.49*c[i]+.31*d[i]+.2*e[i]),255*(1-Math.abs(2*(.62*d[i]+.38*e[i])-1)),255*(.7*a[i]+.3*b[i])],4*i);return noise;}
function surfPictures(THREE,sharp=4){const flat=(data,size,anisotropy)=>{const t=new THREE.DataTexture(data,size,size);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.generateMipmaps=true;t.anisotropy=anisotropy;t.needsUpdate=true;return t;};const billow=new THREE.Data3DTexture(billowData(),48,48,48);billow.wrapS=billow.wrapT=billow.wrapR=THREE.RepeatWrapping;billow.minFilter=billow.magFilter=THREE.LinearFilter;billow.needsUpdate=true;const made={froth:flat(frothData(),256,Math.min(2,sharp)),holes:flat(holesData(),512,sharp),billow};return{...made,dispose(){for(const t of Object.values(made))t.dispose();}};}
function surfWater(THREE,TSL,{field,sea,pictures,share,middle,sun,foamAmount,fade,clearness=2.4}){const{Fn,If,float,vec2,vec3,vec4,mix,smoothstep,texture,varyingProperty,positionWorld,cameraPosition,fwidth,wgslFn}=TSL;const{N,dx,half,corner,shift,way,time,moved,look,rest}=field,reach=half-1.2;const spot=at=>at.sub(corner).div(dx).add(vec2(float(field.baseX),float(field.baseZ))).add(.5).div(N);const read=(picture,uv)=>texture(picture,uv).level(0);const near=at=>smoothstep(reach-fade,reach,at.sub(middle).length()).oneMinus().mul(share);const lather=wgslFn(`fn surfFoam(label0:vec2f,a:vec4f,h:f32,pitch:f32,sun:vec2f,way:vec2f,froth:texture_2d<f32>,smp:sampler,cells:texture_2d<f32>,linear:sampler)->vec2f{
  let parcel=label0-a.yz;
  let label=parcel-.16*way*dot(way,parcel);
  let dx=dpdx(label);
  let dy=dpdy(label);
  let pixel=max(length(dx),length(dy));
  let lip=smoothstep(.003,.011,h)*(1.-smoothstep(.012,.026,h))*smoothstep(.016,.19,a.x);
  let surge=max(pitch,smoothstep(.24,.85,a.w));
  let load=a.x;
  if(load+surge+lip<.004){return vec2f(0.,1.);}
  let island=textureSampleGrad(froth,smp,.128*label,.128*dx,.128*dy).rg-.5;
  let eddy=textureSampleGrad(froth,smp,.51*label+.065*island,.51*dx,.51*dy).rg-.5;
  let clump=textureSampleGrad(froth,smp,.27*label.yx+.11*eddy,.27*dx.yx,.27*dy.yx).rg-.5;
  let q=(label+.046*island+.009*eddy)*.404;
  let holes=textureSampleGrad(cells,linear,q,.292*dx,.292*dy);
  let turn=mat2x2f(.8,.6,-.6,.8)*.786;
  let beads=textureSampleGrad(cells,linear,turn*(label+.03*clump),.69*turn*dx,.69*turn*dy);
  let voids=dot(holes.rg,vec2f(.48,.28))+dot(beads.rg,vec2f(.21,.1));
  let pore=.56-holes.b+.82*(holes.a-.21);
  let rim=.55-beads.b+.79*(beads.a-.23);
  let film=smoothstep(.027,.19,h);
  let wake=(1.24*load+1.1*load*(clump.x+island.y))*mix(.5,1.,film);
  let noise=.81*island.x+.49*eddy.y+.24*pore+.17*rim;
  let height=max(wake+.52*surge*film,.99*lip)+noise-voids-.27;
  // Foam thins out towards its edge and lets the water through there: first between the bubbles, then altogether. Where a wave has just broken it is thick right to the edge
  let firm=smoothstep(.3,.85,surge);
  let loose=1.-firm;
  let aa=.022+min(.27,3.8*pixel);
  if(height<-.16*loose-aa){return vec2f(0.,1.);}
  let body=smoothstep(-.16*loose-aa,.42*loose+aa,height);
  let lacy=1.-loose*(1.-body)*saturate(.28-.85*pore-.95*rim);
  let thin=mix(.61+.33*pore+.26*rim,1.,film)*lacy;
  let cover=thin*body*smoothstep(.021,.175,load+surge+lip)*smoothstep(.002,.012,h);
  let up=textureSampleGrad(cells,linear,q+.0056*sun,.354*dx,.354*dy);
  let relief=dot(up.rg-holes.rg,vec2f(.47,.28))+.56*pore+.53*rim+.46*eddy.x+.6*clump.y;
  let shelter=saturate(.67*(holes.r-up.r));
  return vec2f(saturate(cover),clamp(1.1-.08*loose+(.62+.23*loose)*relief+.34*clamp(height,-.34,.27)-.3*shelter,.5,1.5));
}`);const residue=wgslFn(`fn surfResidue(p:vec2f,left:f32,froth:texture_2d<f32>,smp:sampler,cells:texture_2d<f32>,linear:sampler)->f32{
  let dx=dpdx(p);
  let dy=dpdy(p);
  if(left<.02){return 0.;}
  let one=mat2x2f(.921,.39,-.39,.921)*.071;
  let two=mat2x2f(.545,-.839,.839,.545)*.293;
  let three=mat2x2f(.259,.966,-.966,.259)*.467;
  let broad=textureSampleGrad(froth,smp,one*p,one*dx,one*dy).rg-.5;
  let mid=textureSampleGrad(froth,smp,two*p+.9*broad,two*dx,two*dy).rg-.5;
  let holes=textureSampleGrad(cells,linear,three*p+.7*broad+.12*mid,three*dx,three*dy);
  let pixel=max(length(dx),length(dy));
  let high=left*1.15+1.3*broad.x+1.1*mid.y-.62*holes.r-.5*holes.g+.3*(holes.a-holes.b)-.14;
  return smoothstep(-.06,.55+min(.3,4.*pixel),high)*smoothstep(.02,.3,left);
}`);const glass=wgslFn(`fn surfGlow(slope:vec2f,a:f32,h:f32,high:f32,lip:f32,toEye:vec3f,sun:vec3f)->f32{
  let steep=smoothstep(.16,.62,length(slope))*smoothstep(.18,.55,h);
  let back=saturate(dot(-normalize(toEye),sun));
  let crown=smoothstep(-.38,.88,high+.19*lip);
  return steep*crown*(.37+.68*back*back)*(1.-.5*smoothstep(.5,.9,a));
}`);const waves=({at,waterDepth,shore,spacing=.5})=>{const out=sea.waves({at,waterDepth,shore,spacing}),place=varyingProperty('vec2','surfPlace'),bed=varyingProperty('float','surfBed');const offset=Fn(()=>{const p=vec2(at).toVar(),uv=spot(p).toVar(),m=read(moved,uv).toVar(),s=near(p).mul(read(rest,uv).w).toVar(),o=vec3(0).toVar(),deep=waterDepth===undefined||waterDepth===Infinity?float(30):float(waterDepth).toVar();If(s.lessThan(.999),()=>{o.assign(out.offset);});place.assign(p);bed.assign(deep.add(o.y));return mix(o,m.xyz,s);})();const first=Fn(()=>{const uv=spot(place).toVar(),l=read(look,uv).toVar(),r=read(rest,uv).toVar(),m=read(moved,uv).toVar(),s=near(place).mul(r.w).toVar();const depth=mix(bed,m.w,near(place).mul(smoothstep(0,.2,r.w))).toVar(),pitch=smoothstep(.13,.56,l.xy.length()).mul(smoothstep(.08,.54,l.w)).toVar();const got=lather(place.add(shift),vec4(l.z.mul(foamAmount),r.xy,l.w.mul(foamAmount)),m.w.max(0),pitch.mul(foamAmount),sun.xz,way,texture(pictures.froth),texture(pictures.froth),texture(pictures.holes),texture(pictures.holes)).toVar();return TSL.mat3(vec3(mix(out.slope,l.xy,s),depth),vec3(out.foam.mul(s.oneMinus()),got.x.mul(s),got.y),vec3(mix(out.roughness,.1,s),glass(l.xy,l.w,m.w,positionWorld.y,0,cameraPosition.sub(positionWorld),sun).mul(s),s));})().toVar();const a=first.element(0),b=first.element(1),c=first.element(2),depth=a.z,open=c.z.oneMinus();return{...(out.film&&{film:out.film.mul(open),crest:out.crest.mul(open),blow:out.blow}),offset,slope:a.xy,normal:vec3(a.x.negate(),1,a.y.negate()).normalize(),foam:b.x,roughness:c.x,lather:b.yz,glow:c.y,depth,share:c.z,edge:smoothstep(.002,fwidth(depth).min(.02).add(.006),depth),through:depth.max(0).mul(-clearness).div(cameraPosition.sub(positionWorld).normalize().y.mul(.75).add(.25).max(.25)).exp(),};};const ground=at=>{const p=vec2(at),got=Fn(()=>{const uv=spot(p).toVar(),r=read(rest,uv).toVar(),m=read(moved,uv).w.toVar(),l=read(look,uv).toVar(),s=near(p).toVar(),depth=m.max(0),bare=smoothstep(.002,.025,depth).oneMinus();return vec4(r.z.mul(s),smoothstep(.45,1,r.z).mul(bare).mul(s),l.z.mul(bare).mul(s),depth.mul(s));})().toVar();return{wet:got.x,film:got.y,bubbles:got.z,depth:got.w,get lace(){return residue(p.add(shift),got.z,texture(pictures.froth),texture(pictures.froth),texture(pictures.holes),texture(pictures.holes));}};};return{waves,ground,time};}
function surfDrops(THREE,TSL,{renderer,field,pictures,tier,sun,sunColor,skyColor,amount}){const{Fn,If,instancedArray,instanceIndex,uint,float,vec2,vec3,vec4,atomicAdd,atomicStore,positionGeometry,positionWorld,cameraPosition,cameraWorldMatrix,varying,texture,texture3D,uv,wgsl,wgslFn}=TSL;const T=SURF_TIERS[tier],{N,dx,corner,shift,time,baseX,baseZ}=field,group=new THREE.Group(),lip=surfLip(TSL),frame=uint(time.mul(60).round()),things=[];const f=v=>{const s=String(+v.toPrecision(9));return/[.e]/.test(s)?s:s+'.';};const seen=list=>TSL.storage(list.value,'vec4',list.value.count).toReadOnly();const slotAt=p=>{const q=p.sub(shift).sub(corner).div(dx).round().clamp(0,N-1),x=uint(q.x).add(baseX).mod(uint(N)),z=uint(q.y).add(baseZ).mod(uint(N));return field.index(x,z);};const cellHere=()=>{const s=field.slot.toVar(),l=field.cellOf(s).toVar(),last=uint(N-1);return{l,inner:l.x.greaterThan(uint(0)).and(l.y.greaterThan(uint(0))).and(l.x.lessThan(last)).and(l.y.lessThan(last)),at:vec2(float(l.x),float(l.y)).mul(dx).add(corner).add(shift),w:field.index(s.x.add(last).mod(uint(N)),s.y),e:field.index(s.x.add(uint(1)).mod(uint(N)),s.y),n:field.index(s.x,s.y.add(last).mod(uint(N))),s:field.index(s.x,s.y.add(uint(1)).mod(uint(N)))};};const rows=T.lobeTicks,batch=T.lobes,many=rows*batch;const centres=instancedArray(many,'vec4'),axes=instancedArray(many,'vec4'),cursor=instancedArray(1,'uint').toAtomic(),start=frame.mod(uint(rows)).mul(uint(batch));const shoulder=wgslFn(`fn surfHead(p:vec2f,t:f32,c:vec4f,a:vec4f,g:vec2f,amount:f32)->vec4f{
  let slope=length(g);
  let d=g/max(.001,slope);
  let push=dot(d,c.yz)/max(.02,c.x);
  let drop=min(.92,min(.79*slope,.97*c.x));
  let strength=smoothstep(.08,.52,a.w)*smoothstep(.36,1.38,push)*smoothstep(.08,.39,drop)*min(1.3,amount);
  let lip=surfLip(p,t);
  let radius=strength*(.061+.234*drop)*(.87+.32*lip.y+.23*lip.x)*${f(1+(dx-.2)*1.5)};
  let origin=p+d*(.099*push+1.11*radius);
  return vec4f(origin.x,c.x+c.w+radius*(.58+.37*lip.y),origin.y,radius);
}`,[lip]);const travel=wgslFn(`fn surfHeadGo(p:vec4f,axis:vec4f,c:vec4f,age:f32)->vec4f{
  let drag=smoothstep(.15,.92,age);
  let velocity=mix(axis.xy*axis.z,c.yz/max(.03,c.x),drag);
  let xz=p.xz+velocity/60.;
  let surface=c.w+c.x+p.w*(.8-1.04*drag);
  let y=p.y+clamp(surface-p.y,-.046,.028)*(.18+.69*drag);
  return vec4f(xz.x,y,xz.y,p.w);
}`);const clearHeads=Fn(()=>{If(instanceIndex.equal(uint(0)),()=>{atomicStore(cursor.element(uint(0)),uint(0));});centres.element(start.add(instanceIndex)).assign(vec4(0));})().compute(batch).setName('Surf heads clear');const every=uint(tier==='full'?9:7);const heads=field.buffers.map(([state,air])=>Fn(()=>{const i=instanceIndex,a=air.element(i).toVar(),phase=i.mul(uint(747796405)).add(i.div(uint(N)).mul(uint(83))).mod(every);If(frame.mod(every).equal(phase).and(a.w.greaterThan(.22)),()=>{const here=cellHere(),c=state.element(i).toVar(),high=j=>{const v=state.element(j).toVar();return v.x.add(v.w);};If(here.inner,()=>{const g=vec2(high(here.w).sub(high(here.e)),high(here.n).sub(high(here.s))).mul(.5/dx).toVar(),head=shoulder(here.at,time,c,a,g,amount).toVar();If(head.w.greaterThan(.056),()=>{const j=atomicAdd(cursor.element(uint(0)),uint(1)).toVar();If(j.lessThan(uint(batch)),()=>{const to=start.add(j);centres.element(to).assign(head);axes.element(to).assign(vec4(g.normalize(),c.yz.length().div(c.x.max(.01)).add(.94).min(4.6),time));});});});});})().compute(N*N).setName('Surf heads'));const carried=field.buffers.map(([state])=>Fn(()=>{const i=instanceIndex,p=centres.element(i).toVar(),axis=axes.element(i).toVar(),age=time.sub(axis.w).mul(60/rows).toVar();If(p.w.greaterThan(0).and(age.greaterThan(0)),()=>{centres.element(i).assign(travel(p,axis,state.element(slotAt(p.xz.sub(axis.xy.mul(age.oneMinus().mul(.4))))),age));});})().compute(many).setName('Surf heads go'));const spin=wgsl(`fn surfSpin(p:vec3f,d:vec2f,age:f32)->vec3f{
  let a=age*2.57;
  let front=dot(p.xz,d);
  let offset=front*(cos(a)-1.)-p.y*sin(a);
  return p+vec3f(d.x*offset,front*sin(a)+p.y*(cos(a)-1.),d.y*offset);
}`);const tumble=wgslFn(`fn surfRoll(q:vec3f,centre:vec4f,dir:vec2f,age:f32,eye:vec3f,volume:texture_3d<f32>,smp:sampler)->vec3f{
  if(centre.w<=0.||age>=1.||age<0.){return vec3f(0.,-999.,0.);}
  let radius=centre.w*(1.-smoothstep(${tier==='full'?'22.,38.':'14.,26.'},length(centre.xyz-eye)));
  let side=vec2f(dir.y,-dir.x)*q.x*1.29+dir*(q.z-.22*q.y*q.y);
  let shape=vec3f(side.x,q.y*(1.19-.57*age)-.24*age,side.y);
  let st=surfSpin(shape*radius,dir,age)+vec3f(centre.w*14.);
  let cloud=textureSampleLevel(volume,smp,st*1.19,0.);
  let scale=clamp(1.+1.21*(cloud.a-.5)+.89*(cloud.r-.5)+.47*(cloud.g-.5),.52,1.48);
  let fold=vec3f(dir.x,0.,dir.y)*(.36*q.y+.53*(cloud.g-.5));
  return centre.xyz+(shape*scale+fold)*radius;
}`,[spin]);const lit=wgslFn(`fn surfHeadLight(p:vec3f,q:vec3f,centre:vec4f,dir:vec2f,age:f32,eye:vec3f,sun:vec3f,key:vec3f,air:vec3f,volume:texture_3d<f32>,smp:sampler)->vec4f{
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
}`,[spin]);{const ball=new THREE.IcosahedronGeometry(1,T.lobeDetail),from=ball.attributes.position,known=new Map(),points=[],list=[],geometry=new THREE.InstancedBufferGeometry();for(let i=0;i<from.count;i++){const p=[from.getX(i),from.getY(i),from.getZ(i)],key=p.map(v=>v.toFixed(5)).join();if(!known.has(key)){known.set(key,points.length/3);points.push(...p);}list.push(known.get(key));}
geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(points),3));geometry.setIndex(list);geometry.instanceCount=many;ball.dispose();const stored=seen(centres).element(instanceIndex),centre=vec4(stored.x.sub(shift.x),stored.y,stored.z.sub(shift.y),stored.w),axis=seen(axes).element(instanceIndex),dir=axis.xy,age=time.sub(axis.w).mul(60/rows),q=positionGeometry,side=dir.yx.mul(vec2(1,-1)).mul(q.x).add(dir.mul(q.z));const volume=texture3D(pictures.billow),material=new THREE.MeshBasicNodeMaterial({transparent:true,depthWrite:false});material.positionNode=tumble(q,centre,dir,age,cameraPosition,volume,volume);const shade=lit(positionWorld,varying(vec3(side.x,q.y,side.y)),varying(centre),varying(dir),varying(age),cameraPosition,sun,sunColor,skyColor,volume,volume).toVar();material.colorNode=shade.rgb;material.opacityNode=shade.w;const mesh=new THREE.Mesh(geometry,material);mesh.name='surf heads';mesh.frustumCulled=false;mesh.renderOrder=1;group.add(mesh);things.push(geometry,material);}
const life=32,sprays=life*T.drops,born=instancedArray(sprays,'vec4'),jets=instancedArray(sprays,'vec4'),cursor2=instancedArray(1,'uint').toAtomic(),start2=frame.mod(uint(life)).mul(uint(T.drops));const chance=wgsl(`fn surfChance(id:u32)->vec4f{
  var s=(vec4u(id)+vec4u(41u,83u,137u,293u))*747796405u+2891336453u;
  s=((s>>((s>>vec4u(28u))+4u))^s)*277803737u;
  return vec4f((s>>vec4u(22u))^s)/4294967296.;
}`);const launch=wgslFn(`fn surfJet(i:u32,p:vec2f,c:vec4f,a:vec4f,t:f32,amount:f32)->vec4f{
  let v=c.yz/max(c.x,.01);
  let split=surfLip(p,t).x;
  let crown=smoothstep(.025,.31,c.w+c.x);
  let f=smoothstep(.09,.76,a.w)*smoothstep(.079,.24,c.x)*crown*max(.22+.78*split,smoothstep(-.41,.04,c.w));
  let seed=surfChance(i+u32(t*60.)*105943u);
  if(seed.w>f*${f(.72*Math.min(1,(dx/.2)**2*T.drops/128))}*amount){return vec4f(0.);}
  let slam=saturate(c.w+1.)*smoothstep(.35,1.24,c.x+c.w);
  let lift=(.77+1.49*f+1.09*slam)*(.65+.65*seed.z);
  let side=(seed.xy-.5)*1.48+v*(1.06+.61*seed.z);
  return vec4f(side.x,lift,side.y,f);
}`,[chance,lip]);const birth=wgslFn(`fn surfBirth(i:u32,p:vec2f,c:vec4f,t:f32)->vec4f{
  let jitter=surfChance(i+u32(t*60.)).xy-.5;
  let h=c.x+c.w;
  let lean=smoothstep(.12,.54,c.x)*smoothstep(.05,.53,h);
  let origin=p+jitter*${f(dx)}+.23*lean*c.yz/max(.01,c.x);
  return vec4f(origin.x,h+lean*(.16*h+.22),origin.y,t);
}`,[chance]);const clearSpray=Fn(()=>{If(instanceIndex.equal(uint(0)),()=>{atomicStore(cursor2.element(uint(0)),uint(0));});jets.element(start2.add(instanceIndex)).assign(vec4(0));})().compute(T.drops).setName('Surf spray clear');const spray=field.buffers.map(([state,air])=>Fn(()=>{const i=instanceIndex,a=air.element(i).toVar();If(a.w.greaterThan(.09),()=>{const here=cellHere(),c=state.element(i).toVar(),jet=launch(i,here.at,c,a,time,amount).toVar();If(jet.w.greaterThan(.01),()=>{const j=atomicAdd(cursor2.element(uint(0)),uint(1)).toVar();If(j.lessThan(uint(T.drops)),()=>{born.element(start2.add(j)).assign(birth(i,here.at,c,time));jets.element(start2.add(j)).assign(jet);});});});})().compute(N*N).setName('Surf spray'));const arc=wgslFn(`fn surfArc(p:vec3f,id:u32,birth:vec4f,jet:vec4f,shift:vec2f,t:f32,eye:vec3f,cam:mat4x4f)->vec4f{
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
}`,[chance]);{const quad=new THREE.PlaneGeometry(),geometry=new THREE.InstancedBufferGeometry();geometry.setIndex(quad.index);geometry.setAttribute('position',quad.attributes.position);geometry.setAttribute('uv',quad.attributes.uv);geometry.instanceCount=sprays*4;const id=instanceIndex.div(uint(4)),drop=arc(positionGeometry,instanceIndex,seen(born).element(id),seen(jets).element(id),shift,time,cameraPosition,cameraWorldMatrix).toVar(),material=new THREE.MeshBasicNodeMaterial({transparent:true,depthWrite:false});material.positionNode=drop.xyz;const forward=positionWorld.sub(cameraPosition).normalize().dot(sun).max(0);material.colorNode=sunColor.mul(forward.pow(6).mul(1.35).add(.75)).add(skyColor.mul(.7));material.opacityNode=varying(drop.w).mul(uv().sub(.5).length().mul(-2).add(1).max(0)).mul(texture(pictures.froth,uv().mul(.32)).r.mul(2)).clamp(0,1);const mesh=new THREE.Mesh(geometry,material);mesh.name='surf spray';mesh.frustumCulled=false;mesh.renderOrder=2;group.add(mesh);things.push(geometry,material);}
return{group,step(){if(!group.visible)return;const t=field.turn;renderer.compute([clearHeads,heads[t],carried[t],clearSpray,spray[t]]);},dispose(){group.removeFromParent();for(const t of[...things,clearHeads,...heads,...carried,clearSpray,...spray])t.dispose();for(const b of[centres,axes,cursor,born,jets,cursor2])b.value.dispose?.();},};}
function createSurf(THREE,TSL,{renderer=null,sea,ground,tier='auto',...options}={}){const o={...SURF,...options},can=canRunSurf(THREE,TSL,renderer)&&!!sea?.offsetAt,wanted=tier==='auto'?'full':tier,is=can&&SURF_TIERS[wanted]?wanted:'light';if(tier!=='auto'&&tier!==is)console.warn(`partmoor surf: no '${tier}' here (WebGPU, three.js r183 or newer and the sea of createSeaWaves are needed), the sea goes on without breakers`);const{uniform,vec3,vec2,float}=TSL,group=new THREE.Group();group.name='surf';if(is==='light')return{tier:is,object:group,seconds:0,ready:0,settings:o,set(){return this;},setOrigin(){},update(){},groundChanged(){},takeHits:()=>[],dispose(){},waves(place){const w=sea.waves(place),deep=place.waterDepth===undefined||place.waterDepth===Infinity?float(30):float(place.waterDepth).toVarying();return{...w,lather:vec2(0,1),glow:float(0),depth:deep,share:float(0),edge:TSL.smoothstep(0,.05,deep),through:deep.max(0).mul(-o.clearness).exp()};},ground:()=>({wet:float(0),film:float(0),bubbles:float(0),depth:float(0),lace:float(0)}),};const field=surfField(THREE,TSL,{renderer,sea,ground,tier:is,options:o}),pictures=surfPictures(THREE,is==='phone'?1:4),hits=hitList();const sun=uniform(new THREE.Vector3(...o.sun).normalize()),sunColor=uniform(new THREE.Vector3(...o.sunColor)),skyColor=uniform(new THREE.Vector3(...o.skyColor)),foamAmount=uniform(o.foam),drops=uniform(o.drops),share=uniform(0),middle=uniform(new THREE.Vector2());const water=surfWater(THREE,TSL,{field,sea,pictures,share,middle,sun,foamAmount,fade:o.fade,clearness:o.clearness}),flying=surfDrops(THREE,TSL,{renderer,field,pictures,tier:is,sun,sunColor,skyColor,amount:drops});group.add(flying.group);let left=0,seconds=0,ready=0,ox=0,oz=0;const surf={tier:is,object:group,get seconds(){return seconds;},get ready(){return ready;},set(next){for(const k of['foam','drops','soak','drySeconds','hitForce'])if(Number.isFinite(next[k]))o[k]=next[k];for(const[k,v]of[['sun',sun],['sunColor',sunColor],['skyColor',skyColor]])if(next[k]){o[k]=[...next[k]];v.value.set(...next[k]);if(k==='sun')v.value.normalize();}
foamAmount.value=o.foam;drops.value=o.drops;flying.group.visible=o.drops>0;field.soak.value=o.soak;return surf;},get settings(){return{...o};},setOrigin(x,z){if(x===ox&&z===oz)return;hits.shift(ox-x,oz-z);ox=x;oz=z;field.setOrigin(x,z);},update(dt,x=0,z=0,whole=false){if(field.follow(x,z,whole))ready=0;field.way.value.set(...sea.way);middle.value.set(x,z);dt=Math.min(LONGEST,Math.max(0,dt));left+=dt;seconds+=dt;let ran=0;while(left+1e-9>=TICK){field.step(flying.step);left-=TICK;ran+=TICK;}
if(field.known<1)ready=0;else ready=Math.min(1,ready+dt);share.value=ready*ready*(3-2*ready);if(ran>0||field.changed)field.publish(ran);if(ran>0)field.askHits(ran,list=>hits.report(list.filter(h=>h.force>=o.hitForce),seconds));},groundChanged(){field.reread();},takeHits(){return hits.take();},waves:water.waves,ground:water.ground,probe:{get turn(){return field.turn;},cell:field.dx,radius:field.half-1.2,get middle(){return[middle.value.x,middle.value.y];},read:field.read,whiten:field.whiten,way:field.way},dispose(){flying.dispose();field.dispose();pictures.dispose();group.removeFromParent();},};return surf.set({});}
function surfSheet({tier='full',rim=48,far=4000}={}){const{cell,cells}=SURF_TIERS[tier]??SURF_TIERS.phone,half=(cells-1)/2,n=cells+2*rim,line=Float32Array.from({length:n},(_,i)=>{const d=i-(n-1)/2,over=Math.max(0,Math.abs(d)-half);return Math.sign(d)*(Math.min(Math.abs(d),half)*cell+over*cell+(far-half*cell-rim*cell)*(over/rim)**4);});const position=new Float32Array(n*n*3),spacing=new Float32Array(n*n),index=new Uint32Array((n-1)*(n-1)*6),wide=i=>Math.max(line[Math.min(n-1,i+1)]-line[i],line[i]-line[Math.max(0,i-1)]);let k=0;for(let z=0;z<n;z++)for(let x=0;x<n;x++){const i=z*n+x;position[i*3]=line[x];position[i*3+2]=line[z];spacing[i]=Math.max(wide(x),wide(z));if(x<n-1&&z<n-1){index.set([i,i+n,i+1,i+1,i+n,i+n+1],k);k+=6;}}
return{position,spacing,index};}
function surfSheetAt(x,z,{tier='full',origin=[0,0]}={}){const{cell}=SURF_TIERS[tier]??SURF_TIERS.phone;return[Math.round((x+origin[0])/cell)*cell-origin[0],Math.round((z+origin[1])/cell)*cell-origin[1]];}
const P=globalThis.Partmoor??={parts:{}};Object.assign(P,{SURF,createSurf,surfSheet,surfSheetAt});P.parts.surf='0.101.0';})();
