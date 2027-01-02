/* partmoor 0.102.0 seaspray | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
/* with work of others, MIT: Copyright (c) 2026 three-waterworks contributors. Full text: NOTICE in that repository */
(()=>{'use strict';const SEA_SPRAY={amount:1,height:1,gentle:.18,windSpeed:7,windFrom:0,north:[0,-1],sun:[-.35,.5,-.8],sunColor:[.86,.93,1],skyColor:[.105,.168,.205],far:46,};const SEA_SPRAY_TIERS={full:{sites:256,every:.4,each:48,most:4800,scale:.75,coarse:1.4,dense:.5},phone:{sites:96,every:.8,each:24,most:1000,scale:.5,coarse:3.2,dense:.8},};const SLOTS=48;const RATE=12;const LIFE=3.7;const number=(v,or)=>Number.isFinite(v)?v:or;function spraySites({walls=[],blocks=[]},every){const out=[],add=(x,z,nx,nz,top,slope,rough,thick)=>out.push({x,z,nx,nz,top,slope:Math.max(0,slope),rough:Math.min(1,Math.max(0,rough)),thick,key:[x,z,nx,nz,top,slope,rough,thick].map(v=>Math.round(v*50)).join()});for(const w of walls){const line=(w.line??[]).filter(p=>Number.isFinite(p?.[0])&&Number.isFinite(p?.[1])),ends=w.closed&&line.length>2?[...line,line[0]]:line;for(let k=1;k<ends.length;k++){const[ax,az]=ends[k-1],[bx,bz]=ends[k],long=Math.hypot(bx-ax,bz-az);if(long<1e-6)continue;const side=w.flip?-1:1,nx=-(bz-az)/long*side,nz=(bx-ax)/long*side,count=Math.max(1,Math.round(long/every));for(let j=0;j<count;j++){const t=(j+.5)/count;add(ax+(bx-ax)*t,az+(bz-az)*t,nx,nz,number(w.top,2),number(w.slope,0),number(w.rough,0),number(w.thick,1e4));}}}
for(const b of blocks){const r=number(b.radius,1);if(!(r>0)||!Number.isFinite(b.x)||!Number.isFinite(b.z))continue;const count=Math.max(4,Math.round(2*Math.PI*r/every));for(let j=0;j<count;j++){const a=(j+.5)/count*2*Math.PI,nx=Math.cos(a),nz=Math.sin(a);add(b.x+nx*r,b.z+nz*r,nx,nz,number(b.top,1),0,number(b.rough,.7),2*r);}}
return out;}
function siteSlots(size){const slots=new Array(size).fill(null),where=new Map();return{slots,choose(places,distance){const list=[];for(const p of places){const d=distance(p);if(d<Infinity)list.push([d,p]);}
if(list.length>size){list.sort((a,b)=>a[0]-b[0]);list.length=size;}
const want=new Map(list.map(([,p])=>[p.key,p])),changed=new Set(),free=[];for(let i=0;i<size;i++){const p=slots[i];if(p&&!want.has(p.key)){slots[i]=null;where.delete(p.key);changed.add(i);}if(!slots[i])free.push(i);}
for(const[key,p]of want)if(!where.has(key)){const i=free.shift();slots[i]=p;where.set(key,i);changed.add(i);}
return[...changed];},};}
const reachOf=v=>v*v/19.62;const heightOf=(power,height=1)=>reachOf((3.2+10.6*power)*.9*Math.sqrt(Math.max(0,height)));const loudOf=power=>Math.min(1,Math.max(0,(power-.1)/.9))**.7;function strikes({near=6,quiet=.6,wait=.3}={}){let live=[],fresh=[];const tell=h=>{h.told=true;fresh.push({x:h.x,y:h.y,z:h.z,power:h.power,force:h.force,height:heightOf(h.power,h.high),loud:loudOf(h.power)});};return{report(reports,now,high=1){for(const r of[...reports].sort((a,b)=>b.power-a.power)){const h=live.find(h=>Math.hypot(h.x-r.x,h.z-r.z)<near);if(!h){live.push({...r,high,since:now,last:now,grew:now,told:false});continue;}
h.last=now;if(!h.told&&r.power>h.power){Object.assign(h,{x:r.x,y:r.y,z:r.z,power:r.power,force:r.force,grew:now});}}
for(const h of live)if(!h.told&&(h.grew<now||now-h.since>=wait))tell(h);live=live.filter(h=>now-h.last<quiet);},take(){const got=fresh;fresh=[];return got;},shift(dx,dz){for(const h of[...live,...fresh]){h.x+=dx;h.z+=dz;}},};}
const f=v=>{const s=String(+v.toPrecision(9));return/[.e]/.test(s)?s:s+'.';};const strikeOf=TSL=>TSL.wgslFn(`fn sprayStrike(c:vec4f,feed:vec4f,churn:f32,away:vec2f,top:f32,way:vec2f)->vec4f{
  let stage=c.w+c.x;
  let incoming=-dot(feed.yz,away)/max(.06,feed.x);
  let toe=-dot(c.yz,away)/max(.06,c.x);
  let head=max(0.,stage-feed.x-feed.w);
  let facing=saturate(-dot(way,away)*1.15);
  let rising=smoothstep(.06,.42,incoming);
  let swell=.9*facing*rising*(incoming+max(0.,stage)*sqrt(9.81/max(.9,-c.w)));
  let load=max(max(max(toe,incoming),sqrt(19.62*head)*saturate(churn)),swell);
  let wet=smoothstep(.055,.33,c.x)*smoothstep(.05,.52,max(c.x,feed.x));
  let jet=smoothstep(1.7,2.8,stage)*smoothstep(1.56,3.24,load);
  let under=smoothstep(-1.1,.3,top-stage);
  let power=wet*under*smoothstep(.95,3.9,load)*(.88+.12*saturate(churn))*(1.+.26*jet);
  let along=dot(feed.yz,vec2f(away.y,-away.x))/max(.06,feed.x);
  return vec4f(stage,power,clamp(along,-4.,4.),max(0.,load)*max(0.,load)*min(c.x,2.));
}`);const flight=TSL=>TSL.wgsl(`
fn spraySeed(i:u32)->vec4f{
  var a=i*vec4u(747796405u,2246822519u,1274126177u,3266489917u)+2891336453u;
  a=(a^(a>>vec4u(16u)))*2246822519u;
  return vec4f(a^(a>>vec4u(13u)))*(1./4294967296.);
}
fn sprayFlight(p:vec3f,v:vec3f,t:f32,k:f32,wind:vec3f)->mat2x3f{
  let terminal=wind-vec3f(0.,9.81/k,0.);
  let decay=exp(-k*t);
  return mat2x3f(p+v*t+(terminal-v)*(t-(1.-decay)/k),mix(terminal,v,decay));
}
fn sprayApex(y:f32,v:f32,k:f32)->f32{
  if(v<=0.){return y;}
  let t=log(1.+k*v/9.81)/k;
  return y+v*t+(-9.81/k-v)*(t-(1.-exp(-k*t))/k);
}`);const pathOf=TSL=>TSL.wgslFn(`fn sprayPath(id:u32,k:u32,h:vec4f,a:vec4f,b:vec4f,c:vec2f,shift:vec2f,t:f32,wind:vec2f,coarse:f32,high:f32)->mat3x3f{
  let elapsed=t-h.x;
  if(h.z<=0.||elapsed<0.||elapsed>=${f(LIFE)}||h.x<c.x){return mat3x3f();}
  let p=a.xy+shift;
  let away=a.zw;
  let tangent=vec2f(away.y,-away.x);
  let stamp=u32(h.x*60.)*937u;
  let r=spraySeed(id+stamp);
  // pieces next to each other leave the same eddy, and keep its speed until the small drops peel away
  let group=spraySeed(id/8u+stamp+371u);
  let age=elapsed-(.74*group.y+.26*r.z)/${f(RATE)};
  if(age<=0.){return mat3x3f();}
  let rough=b.z;
  let s=dot(p,tangent);
  let lane=dot(p,vec2f(1.31,1.67))+.98*h.x;
  let fold=sin(lane+sin(2.2*p.y-2.53*h.x));
  let fan=sin(2.3*p.y-1.82*p.x+2.1*h.x);
  let core=smoothstep(-.83,.63,.76*fold+.43*fan);
  let part=k%8u;
  if(part==7u&&b.y<1.5&&rough<.5){
    // water that runs down the face again, in threads, from as high as the sheet wetted it
    let upTo=min(b.x-.04,h.y+(.5+4.2*h.z)*(.35+.65*group.x));
    let go=age-.5-1.1*group.z-.35*r.x;
    if(go<=0.){return mat3x3f();}
    let y=upTo-.7*go-1.5*go*go;
    let low=smoothstep(h.y-1.1,h.y-.6,y);
    let line=s+(group.w-.5)*c.y*1.1+.05*sin(3.*y+9.*group.x)+.035*(r.y-.5);
    let xz=a.xy+tangent*(line-s)+away*(.05+.04*r.w)-away*b.y*clamp(y-h.y,0.,max(0.,b.x-h.y));
    // here it runs together into a sheet, there a few threads, and next to nothing between
    let much=smoothstep(-.9,1.5,sin(1.7*line+2.*sin(.9*line)+.13*h.x)+.8*sin(4.3*line+1.+sin(2.1*line)));
    if(r.w*.9>much+.12){return mat3x3f();}
    let broad=much*much*smoothstep(.35,1.,group.y);
    let size=(.005+.013*r.z*r.z*r.z+.075*broad)*sqrt(sqrt(coarse));
    let long=(.35+1.5*group.x*group.x+.5*r.y)*(1.+.7*broad);
    return mat3x3f(vec3f(xz.x,y,xz.y),vec3f(0.,-.7-3.*go,0.),vec3f(-size,(.15+1.3*r.y*r.y)*mix(1.,.34,broad)*mix(.35,1.,much)*low*smoothstep(0.,.12,go)*(1.-smoothstep(.9,1.7,go)),long));
  }
  let thick=part==2u;
  let mist=part==0u||part==6u;
  let drop=!thick&&!mist;
  let breakup=select(.16,.62,drop)+.3*rough;
  let swing=1.+.17*sin(.9*s+.246*h.x-1.86+.5*sin(.31*s));
  let lift=(3.2+10.6*h.z)*(.71+.24*core+.09*fan)*swing*sqrt(high)*(1.-.3*rough*group.w)/sqrt(1.+.5*b.y*b.y);
  // the wave thrown back leaves a slower skirt at the foot of the face
  let skirt=group.x<.31;
  let speed=select(1.,.46,skirt)*lift*(.76+.37*group.x+breakup*(r.y-.5)*.41);
  let spread=1.02*fold+.38*h.w+(2.37+2.2*rough)*(group.z-.5)+breakup*3.4*(r.x-.5);
  let outward=(1.01+1.18*h.z)*(.74+.31*fan)+(2.12+1.6*rough)*(group.w-.5)+breakup*2.9*(r.w-.5);
  let kick=tangent*spread+away*outward;
  let v=vec3f(kick.x,speed,kick.y);
  let start=a.xy+tangent*(r.x-.5)*c.y*1.1+away*(.05+.2*r.w);
  let origin=vec3f(start.x,h.y-.09+.19*r.y,start.y);
  let gust=wind*(1.+.22*fold)+vec2f(-wind.y,wind.x)*.2*fan;
  let air=vec3f(gust.x,0.,gust.y);
  // the rising water takes up air only once the sheet has been drawn out: from there on the small drops fly by themselves
  let separate=min(age,.04+r.y*r.y*1.51);
  let parent=sprayFlight(origin,v,separate,.245,air);
  let dt=age-separate;
  let drag=select(select(.19+.16*group.z,.42+1.17*r.z,drop),1.24+1.41*r.z,mist);
  let fine=.003+.009*r.w*r.w*r.w;
  let opening=smoothstep(.19,1.13,age);
  let veil=(.19+.22*age+.12*dt)*(.5+1.01*r.x);
  let ligament=mix(.163,.015,smoothstep(.12,.86+.64*r.z,age))*(.46+.96*group.z);
  let radius=select(select(fine*min(coarse,2.),veil*sqrt(coarse),mist),ligament*pow(coarse,.36),thick);
  let density=select(4.7,(.174-.112*opening)/(1.+dt*dt*2.52),mist);
  let fade=smoothstep(0.,.061,age)*(1.-smoothstep(2.43,3.58,age));
  var mass=select(density,1.34,thick)*fade*h.z*(.59+.63*core)*select(1.,1.68,skirt)*(1.-.35*rough);
  var q=sprayFlight(parent[0],parent[1],dt,drag,air);
  // The face: what has not been over its top stays in front of it, whatever the wind; what has been may drift over land, and is gone where it comes down
  let y=q[0].y;
  let rising=q[1].y>0.;
  let apex=select(sprayApex(origin.y,v.y,.245),sprayApex(parent[0].y,parent[1].y,drag),parent[1].y>0.);
  let over=smoothstep(0.,1.3,select(apex,y,rising)-b.x);
  var d=dot(q[0].xz-a.xy,away);
  let side=dot(q[0].xz-a.xy,tangent);
  let near=.04+.1*r.w;
  if(d<near){
    d=mix(near,d,over);
    if(d<0.&&d>-b.w){mass*=smoothstep(.02,.35,y-b.x);}
  }
  let back=b.y*clamp(y-h.y,0.,max(0.,b.x-h.y));
  let xz=a.xy+tangent*side+away*(d-back);
  // the air the column has taken along shields its middle
  let exposure=mix(.21+.27*r.z,1.,smoothstep(.33,1.62,age+.43*dt));
  return mat3x3f(vec3f(xz.x,y,xz.y),q[1],vec3f(radius,mass,bitcast<f32>(pack2x16float(exposure*air.xz))));
}`,[flight(TSL)]);const landOf=TSL=>TSL.wgslFn(`fn sprayLand(f:mat3x3f,water:vec4f,amount:f32)->f32{
  let level=water.w+water.x;
  return f[2].y*amount*select(0.,smoothstep(-.02,.1,f[0].y-water.w),f[0].y>water.w)*smoothstep(-.35,-.05,f[0].y-level);
}`);const airOf=TSL=>TSL.wgslFn('fn sprayAir(f:mat3x3f)->vec2f{if(f[2].x<0.){return vec2f(f[2].z,0.);}return unpack2x16float(bitcast<u32>(f[2].z));}');function strandData(n=48){let seed=8537;const chance=()=>(seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296,out=new Uint8Array(n**3*4);const fields=[3,6,12,24,40].map(m=>{const cells=Float32Array.from({length:m**3},chance),to=new Float32Array(n**3),lo=[],hi=[],w=[];for(let i=0;i<n;i++){const p=i*m/n,t=p%1;lo.push(Math.floor(p));hi.push((Math.floor(p)+1)%m);w.push(t*t*(3-2*t));}
let k=0;for(let z=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++){let v=0;for(let c=0;c<8;c++)v+=cells[((c&4?hi[z]:lo[z])*m+(c&2?hi[y]:lo[y]))*m+(c&1?hi[x]:lo[x])]*(c&4?w[z]:1-w[z])*(c&2?w[y]:1-w[y])*(c&1?w[x]:1-w[x]);to[k++]=v;}
return to;}),[a,b,c,d,e]=fields;for(let i=0;i<n**3;i++)out.set([255*(.56*b[i]+.27*c[i]+.12*d[i]+.05*e[i]),255*(.49*c[i]+.31*d[i]+.2*e[i]),255*(1-Math.abs(2*(.62*d[i]+.38*e[i])-1)),255*(.7*a[i]+.3*b[i])],4*i);return out;}
function sprayCloud(THREE,TSL,{piece,indirect,split,sun,sunColor,skyColor,scale}){const{vec3,vec4,float,wgsl,wgslFn,varying,positionGeometry,texture,texture3D,uniform,cameraViewMatrix,cameraWorldMatrix,cameraProjectionMatrix,cameraNear,cameraFar,screenSize,screenUV}=TSL;const project=wgslFn(`fn sprayFootprint(c:vec4f,w:vec4f,more:vec4f,q:vec2f,cam:mat4x4f,projection:mat4x4f,size:vec2f)->mat3x3f{
  let f=mat3x3f(c.xyz,w.xyz,vec3f(c.w,w.w,more.x));
  let delta=f[0]-cam[3].xyz;
  let z=-dot(cam[2].xyz,delta);
  if(f[2].y<=0.||z<=.12){return mat3x3f();}
  let v=f[1]-delta*(dot(f[1],cam[2].xyz)*projection[2].w/z);
  let speed=vec2f(dot(v,cam[0].xyz),dot(v,cam[1].xyz));
  let pixel=2.*mix(1.,z,-projection[2].w)/(size.y*projection[1].y);
  if(f[2].x<0.){
    // a thread of water on a face: as long as it goes in an eighth of a second
    let wide=sqrt(f[2].x*f[2].x+.3*pixel*pixel);
    let long=(.16+.17*length(f[1]))*f[2].z;
    let down=vec2f(cam[0].y,cam[1].y);
    let way=normalize(select(vec2f(0.,1.),-down,dot(down,down)>.0001));
    let to=wide*q.x*vec2f(way.y,-way.x)+long*max(.05,length(down))*q.y*way;
    return mat3x3f(f[0]+cam[0].xyz*to.x+cam[1].xyz*to.y,vec3f(f[2].y*-f[2].x/wide,z,9.),vec3f(0.));
  }
  let r=min(f[2].x,z*.09);
  // a small drop draws the way it goes while the shutter is open; a larger piece is pulled long by the air it flies through
  let air=vec3f(more.x,0.,more.y);
  let shear=v-air+delta*(dot(air,cam[2].xyz)*projection[2].w/z);
  let slip=vec2f(dot(shear,cam[0].xyz),dot(shear,cam[1].xyz));
  let clump=smoothstep(.009,.043,r);
  let direction=mix(speed,slip,clump);
  let axis=normalize(select(vec2f(0.,1.),direction,dot(direction,direction)>.00001));
  let veil=smoothstep(.07,.35,r);
  let strain=clump*smoothstep(.1,7.,length(slip));
  let radius=sqrt(r*r*(1.-.56*strain)+.53*pixel*pixel);
  let trail=.00833*dot(axis,speed);
  let lengthwise=r*(1.+mix(1.45,.56,veil)*strain+.16*clump);
  let span=sqrt(lengthwise*lengthwise+.53*pixel*pixel+trail*trail);
  let local=radius*q.x*vec2f(axis.y,-axis.x)+span*q.y*axis;
  let point=f[0]+cam[0].xyz*local.x+cam[1].xyz*local.y;
  let tau=f[2].y*smoothstep(.12,.66,z)*r*r/(radius*span);
  return mat3x3f(point,vec3f(tau,z,r/pixel),vec3f(0.));
}`);const corner=wgslFn('fn sprayCorner(s:mat3x3f)->vec3f{return s[0];}'),rest=wgslFn('fn sprayRest(s:mat3x3f)->vec3f{return s[1];}');const strands=wgslFn(`fn sprayStrands(q:vec2f,a:vec3f,seed:f32,noise:texture_3d<f32>,smp:sampler)->f32{
  let d=dot(q,q);
  if(d>=1.){return 0.;}
  let u=1.-d;
  let resolved=smoothstep(.97,3.6,a.z);
  var profile=u*u;
  if(resolved>0.){
    let origin=fract(seed*vec3f(.618034,.31791,.70821));
    let fold=textureSampleLevel(noise,smp,origin+vec3f(q*vec2f(.33,.29),0.),0.);
    let tip=.5+.5*q.y;
    let bend=(fold.a+fold.r-1.)*(.47+.94*tip);
    let x=q.x+bend;
    let grain=textureSampleLevel(noise,smp,origin+vec3f(x*.64,q.y*.32,fold.r*.27),0.);
    let ridge=3.2*(grain.r-.5)+2.2*(grain.g-.5)+1.8*(fold.g-.5);
    let ribbon=min(4.,exp2(1.55*ridge-.46));
    let width=.57+.38*tip;
    let arm=abs(x)-tip*tip*(.36+.25*fold.b);
    let threads=exp2(-6.*arm*arm/(width*width));
    let split=smoothstep(-.07,.41,grain.b-.49*tip);
    let fray=mix(.12,1.,split)*(.36+1.35*threads);
    profile=mix(profile,u*(1.03-.78*tip)*fray*ribbon,resolved);
  }
  return a.x*profile;
}`);const partition=wgslFn(`fn sprayPartition(tau:f32,z:f32,pivot:f32)->vec4f{
  let fraction=smoothstep(-.62,.62,z-pivot);
  let mass=tau*vec2f(1.-fraction,fraction);
  return vec4f(mass.x,mass.x*z,mass.y,mass.y*z);
}`);const light=wgslFn(`fn sprayLayers(st:vec2f,field:texture_2d<f32>,smp:sampler,solid:f32,projection:mat4x4f,sun:vec3f,key:vec3f,sky:vec3f)->vec4f{
  let a=textureSampleLevel(field,smp,st,0.);
  if(a.x+a.z<.0003){return vec4f(0.);}
  let xy=(st-.5)*vec2f(2.,-2.)/vec2f(projection[0].x,projection[1].y);
  let ray=normalize(vec3f(xy,-1.));
  let texel=1./vec2f(textureDimensions(field));
  let dir=(sun.xy+xy*sun.z)*vec2f(1.,-1.);
  let stepUV=texel*dir*inverseSqrt(.045+dot(dir,dir));
  let optical=a.xz;
  let z=a.yw/max(vec2f(.00001),optical);
  let softness=clamp(z*.024,vec2f(.052),vec2f(1.2));
  let visible=smoothstep(-softness,softness*.6,solid-z);
  let left=textureSampleLevel(field,smp,st+stepUV,0.).xz;
  let right=textureSampleLevel(field,smp,st-stepUV,0.).xz;
  let side=vec2f(-stepUV.y,stepUV.x);
  let around=left+right+textureSampleLevel(field,smp,st+side,0.).xz+textureSampleLevel(field,smp,st-side,0.).xz;
  let peak=(optical-.25*around)/(optical+.054);
  let tau=optical*clamp(1.+1.11*peak,vec2f(.52),vec2f(1.71))*visible;
  var shadow=vec2f(0.);
  for(var i=0;i<4;i++){
    let d=textureSampleLevel(field,smp,st+stepUV*(1.6*exp2(1.27*f32(i))),0.);
    let dz=abs(z-d.yw/max(d.xz,vec2f(.00001)));
    shadow+=log(1.+d.xz)*exp(-dz/max(vec2f(.41),.11*z));
  }
  let facing=clamp((right-left)/(.53+right+left),vec2f(-1.),vec2f(1.));
  let forward=pow(saturate(dot(ray,sun)),5.);
  let trans=exp(-.41*shadow-.061*min(tau,vec2f(9.)));
  let glint=max(peak,vec2f(0.))*exp(-.94*tau);
  let light=(.099+1.31*trans)*(1.+.84*facing+.84*glint);
  let alpha=1.-exp(-tau);
  let weights=vec2f(alpha.x,alpha.y*(1.-alpha.x));
  let total=weights.x+weights.y;
  let value=dot(weights,light)/max(.00001,total);
  return vec4f(sky+key*(1.41+2.61*forward)*value,total);
}`);const noise=new THREE.Data3DTexture(strandData(),48,48,48);noise.wrapS=noise.wrapT=noise.wrapR=THREE.RepeatWrapping;noise.minFilter=noise.magFilter=THREE.LinearFilter;noise.needsUpdate=true;const field=new THREE.RenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:false}),scene=new THREE.Scene(),size=new THREE.Vector2(),clear=new THREE.Color(),quad=new THREE.PlaneGeometry(2,2);const geometry=new THREE.InstancedBufferGeometry();geometry.setIndex(quad.index);geometry.setAttribute('position',quad.attributes.position);geometry.setIndirect(indirect);const pieces=new THREE.MeshBasicNodeMaterial({transparent:true,depthWrite:false,depthTest:false,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,fog:false});const q=positionGeometry.xy,s=project({c:piece[0],w:piece[1],more:piece[2],q,cam:cameraWorldMatrix,projection:cameraProjectionMatrix,size:screenSize});pieces.positionNode=corner(s);const data=varying(rest(s)),volume=texture3D(noise),flat=varying(float(piece[2].z)).setInterpolation('flat');pieces.fragmentNode=partition(strands(varying(q),data,flat,volume,volume),data.y,cameraViewMatrix.mul(vec4(split,1)).z.negate());const many=new THREE.Mesh(geometry,pieces);many.frustumCulled=false;scene.add(many);const image=texture(field.texture),depth=TSL.viewportDepthTexture(),solid=TSL.linearDepth(depth).mul(cameraFar.sub(cameraNear)).add(cameraNear),own=uniform(1);const material=new THREE.MeshBasicNodeMaterial({transparent:true,depthWrite:false,depthTest:false,fog:false});material.name='sea spray';const lit=light({st:screenUV,field:image,smp:image,solid,projection:cameraProjectionMatrix,sun:cameraViewMatrix.mul(vec4(sun,0)).xyz,key:vec3(sunColor),sky:vec3(skyColor)});material.vertexNode=vec4(positionGeometry.xy,0,1);material.colorNode=lit.rgb;material.opacityNode=lit.a.mul(own);let samples=0,drawnFor=null;const key=material.customProgramCacheKey.bind(material);material.customProgramCacheKey=()=>key()+'-samples-'+samples;const mesh=new THREE.Mesh(quad.clone(),material);mesh.name='sea spray';mesh.frustumCulled=false;mesh.renderOrder=6;mesh.onBeforeRender=(r,_,camera)=>{own.value=camera===drawnFor?1:0;if(samples!==r.currentSamples){samples=r.currentSamples;material.needsUpdate=true;}};return{mesh,many,draw(renderer,camera,width,height){const target=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel(),mrt=renderer.getMRT(),auto=renderer.autoClear,autoColor=renderer.autoClearColor,alpha=renderer.getClearAlpha();renderer.getClearColor(clear);if(!(width>0)){if(target)size.set(target.width,target.height);else renderer.getDrawingBufferSize(size);}else size.set(width,height);field.setSize(Math.max(1,Math.ceil(size.x*scale)),Math.max(1,Math.ceil(size.y*scale)));drawnFor=camera;try{renderer.autoClear=renderer.autoClearColor=true;renderer.setClearColor(0,0);renderer.setMRT(null);renderer.setRenderTarget(field);renderer.render(scene,camera);}
finally{renderer.setRenderTarget(target,face,level);renderer.setMRT(mrt);renderer.autoClear=auto;renderer.autoClearColor=autoColor;renderer.setClearColor(clear,alpha);}},dispose(){mesh.removeFromParent();for(const t of[field,noise,geometry,quad,mesh.geometry,pieces,material])t.dispose();depth.dispose?.();},};}
function createSeaSpray(THREE,TSL,{renderer=null,surf,walls=[],blocks=[],tier='auto',...options}={}){const o={...SEA_SPRAY,...options},can=!!(surf?.probe&&renderer?.backend?.isWebGPUBackend&&THREE.IndirectStorageBufferAttribute),wanted=tier==='auto'?surf?.tier??'light':tier,is=can&&SEA_SPRAY_TIERS[wanted]?wanted:'light';if(is==='light'&&(tier!=='auto'&&tier!=='light'))console.warn(`partmoor seaspray: no '${tier}' here (the surf of createSurf, and with it WebGPU, is needed), nothing flies up`);const group=new THREE.Group();group.name='seaspray';if(is==='light')return{tier:is,object:group,get settings(){return{...o};},set(){return this;},place(){return this;},setOrigin(){},update(){},takeHits:()=>[],hit:0,active:false,pieces:async()=>[],dispose(){}};const T=SEA_SPRAY_TIERS[is],N=T.sites,all=N*SLOTS,{probe}=surf,{Fn,If,instancedArray,instanceIndex,storage,uniform,uint,float,vec2,vec4,atomicAdd,atomicLoad,atomicStore}=TSL;const sites=new THREE.StorageBufferAttribute(new Float32Array(N*12),4),siteNode=storage(sites,'vec4',N*3).toReadOnly(),site=(i,k)=>siteNode.element(i.mul(uint(3)).add(uint(k)));const events=instancedArray(all,'vec4'),list=instancedArray(T.most,'uint'),most=T.most*T.each,bodies=instancedArray(most*3,'vec4'),count=instancedArray(2,'uint').toAtomic(),peaks=instancedArray(N,'vec4'),read=(b,type,n)=>storage(b.value,type,n).toReadOnly();const indirect=new THREE.IndirectStorageBufferAttribute(new Uint32Array([6,0,0,0,0]),1),args=storage(indirect,'uint',5);const time=uniform(0),shift=uniform(new THREE.Vector2()),wind=uniform(new THREE.Vector2()),gentle=uniform(o.gentle),amount=uniform(o.amount),high=uniform(o.height),split=uniform(new THREE.Vector3());const sun=uniform(new THREE.Vector3()),sunColor=uniform(new THREE.Vector3()),skyColor=uniform(new THREE.Vector3());const strike=strikeOf(TSL),seedOf=TSL.wgslFn(`fn sprayDice(i:u32,t:f32)->f32{return fract(sin(f32(i%977u)*12.9898+floor(t*${RATE}.)*78.233)*43758.5453);}`),was=read(count,'uint',2),alive=()=>was.element(uint(0));const looks=[0,1].map(turn=>Fn(()=>{const i=instanceIndex,a=site(i,0).toVar(),b=site(i,1).toVar(),c=site(i,2).toVar(),slot=i.mul(uint(SLOTS)).add(uint(time.mul(RATE)).mod(uint(SLOTS))),old=events.element(slot).toVar(),now=vec4(0).toVar();If(c.y.greaterThan(0),()=>{const near=probe.read(a.xy.add(a.zw.mul(probe.cell*.8+.1)),turn),feed=probe.read(a.xy.add(a.zw.mul(probe.cell*.8+1.3)),turn);now.assign(strike(near.water,feed.water,near.air.w,a.zw,b.x,probe.way));});const top=peaks.element(i).toVar();peaks.element(i).assign(vec4(now.x,now.y,now.w,0).mul(now.y.greaterThan(top.y).select(1,0)).add(top.mul(now.y.greaterThan(top.y).select(0,1))));If(old.z.lessThanEqual(0).or(old.x.mul(RATE).floor().notEqual(time.mul(RATE).floor())),()=>{const room=float(alive()).div(T.most).sub(.7).div(.3).oneMinus();events.element(slot).assign(now.y.greaterThan(gentle).and(amount.greaterThan(0)).and(seedOf(i,time).lessThan(room)).select(vec4(time,now.x,now.y,now.z),vec4(0)));});})().compute(N).setName('Sea spray strikes'));const seen=read(events,'vec4',all),fallen=TSL.wgslFn(`fn sprayFallen(i:u32,h:vec4f,a:vec4f,born:f32,cell:f32,t:f32)->vec3f{
  let age=t-h.x;
  if(h.z<=0.||age<0.||age>${(LIFE-.5).toFixed(2)}||h.x<born){return vec3f(0.);}
  let r=fract(sin(vec3f(f32(i%1009u),f32(i%619u),floor(t*30.)%997.)*mat3x3f(12.99,78.23,37.72,39.35,11.14,83.16,73.16,52.24,9.15))*43758.5453);
  let out=cell*.8+.1+(.35+r.x*(.7+(1.+1.5*h.z)*age));
  let p=a.xy+a.zw*out*step(.25,r.z)+a.zw*(cell*.8+.1)*(1.-step(.25,r.z))+vec2f(a.w,-a.z)*((r.y-.5)*1.6+h.w*.3*age);
  return vec3f(p,min(.97,(.75+.7*h.z)*(1.-.17*age)));
}`),whites=[0,1].map(turn=>Fn(()=>{const i=instanceIndex,at=i.div(uint(SLOTS)),c=site(at,2),drop=fallen(i,seen.element(i),site(at,0),c.x,float(probe.cell),time).toVar();If(drop.z.greaterThan(0),()=>{probe.whiten(drop.xy,turn,drop.z.mul(amount.min(1)));});})().compute(all).setName('Sea spray foam'));const begin=Fn(()=>{for(const k of[0,1])atomicStore(count.element(uint(k)),uint(0));})().compute(1).setName('Sea spray count');const gather=Fn(()=>{const h=seen.element(instanceIndex).toVar(),age=time.sub(h.x);If(h.z.greaterThan(0).and(age.greaterThanEqual(0)).and(age.lessThan(LIFE)).and(h.x.greaterThanEqual(site(instanceIndex.div(uint(SLOTS)),2).x)),()=>{const j=atomicAdd(count.element(uint(0)),uint(1)).toVar();If(j.lessThan(uint(T.most)),()=>{list.element(j).assign(instanceIndex);});});})().compute(all).setName('Sea spray gather');const forget=Fn(()=>{peaks.element(instanceIndex).assign(vec4(0));})().compute(N).setName('Sea spray peaks');const fly=Fn(()=>{const k=instanceIndex.mod(uint(T.each)).toVar(),n=instanceIndex.div(uint(T.each)).toVar();If(n.lessThan(atomicLoad(count.element(uint(0))).min(uint(T.most))),()=>{const event=read(list,'uint',T.most).element(n).toVar(),id=event.mul(uint(48)).add(k).toVar(),at=event.div(uint(SLOTS)).toVar(),a=site(at,0).toVar(),h=seen.element(event).toVar();const f=pathOf(TSL)({id,k,h,a,b:site(at,1),c:site(at,2).xy,shift,t:time,wind,coarse:float(T.coarse),high}).toVar();const where=TSL.wgslFn('fn sprayAt(f:mat3x3f,a:vec4f,cell:f32)->vec2f{let p=f[0].xz;return p+a.zw*cell*(1.-step(1.5*cell,abs(dot(p-a.xy,a.zw))));}')(f,a,float(probe.cell));const water=landOf(TSL)(f,probe.read(where,0).water,amount.mul(T.dense)).toVar();If(water.greaterThan(1e-4),()=>{const j=atomicAdd(count.element(uint(1)),uint(1)).mul(uint(3)).toVar();bodies.element(j).assign(vec4(f.element(0),f.element(2).x));bodies.element(j.add(uint(1))).assign(vec4(f.element(1),water));bodies.element(j.add(uint(2))).assign(vec4(airOf(TSL)(f),float(id.mod(uint(65521))),0));});});})().compute(most).setName('Sea spray pieces');const finish=Fn(()=>{args.element(uint(1)).assign(atomicLoad(count.element(uint(1))));})().compute(1).setName('Sea spray count out');const body=read(bodies,'vec4',most*3),cloud=sprayCloud(THREE,TSL,{piece:[0,1,2].map(k=>body.element(instanceIndex.mul(uint(3)).add(uint(k)))),indirect,split,sun,sunColor,skyColor,scale:T.scale});group.add(cloud.mesh);let places=[],ox=0,oz=0,pinX=null,pinZ=0,seconds=0,asking=false,since=0,chosen=-9,told=0,lively=-9,drawn=false,disposed=false;const kept=siteSlots(N),hits=strikes(),eye=new THREE.Vector3(),data=sites.array;const write=i=>{const p=kept.slots[i];data.set(p?[p.x+pinX-ox,p.z+pinZ-oz,p.nx,p.nz,p.top,p.slope,p.rough,p.thick]:new Array(8).fill(0),i*12);};const choose=(x,y,z)=>{const[mx,mz]=probe.middle,reach=probe.radius-6,far=o.far;const changed=kept.choose(places,p=>{const gx=p.x+pinX-ox,gz=p.z+pinZ-oz;if(Math.hypot(gx-mx,gz-mz)>reach)return Infinity;const d=Math.hypot(gx-x,y-p.top,gz-z);return d>far?Infinity:d;});for(const i of changed){write(i);data[i*12+8]=seconds;data[i*12+9]=kept.slots[i]?T.every:0;}if(changed.length)sites.needsUpdate=true;};const ask=()=>{asking=true;const held=[...kept.slots];renderer.getArrayBufferAsync(peaks.value).then(buffer=>{asking=false;if(disposed)return;const v=new Float32Array(buffer),found=[];let most=0,n=0;for(let i=0;i<N;i++){const power=v[i*4+1];most=Math.max(most,power);const p=held[i];if(p&&p===kept.slots[i]&&power>o.gentle){n++;found.push({x:p.x+pinX-ox,y:v[i*4],z:p.z+pinZ-oz,power:Math.min(1,power),force:v[i*4+2]});}}
if(most>.02)lively=seconds;told++;spray.hit=n;hits.report(found,seconds,o.height);},()=>{asking=false;});renderer.compute(forget);};const spray={tier:is,object:group,hit:0,get settings(){return{...o};},get active(){return cloud.mesh.visible;},place(next){if(pinX===null){pinX=ox;pinZ=oz;}places=spraySites(next,T.every).map(p=>{if(ox===pinX&&oz===pinZ)return p;const x=p.x+ox-pinX,z=p.z+oz-pinZ;return{...p,x,z,key:[x,z,...p.key.split(',').slice(2)].map((v,i)=>i<2?Math.round(v*50):v).join()};});chosen=-9;return spray;},set(next){for(const k of['amount','height','gentle','windSpeed','windFrom','far'])if(Number.isFinite(next[k]))o[k]=next[k];for(const[k,v]of[['sun',sun],['sunColor',sunColor],['skyColor',skyColor]]){if(next[k])o[k]=[...next[k]];v.value.set(...o[k]);if(k==='sun')v.value.normalize();}
amount.value=Math.max(0,o.amount);high.value=Math.max(0,o.height);gentle.value=Math.max(.01,o.gentle);const l=Math.hypot(...o.north)||1,n=o.north.map(v=>v/l),turn=(o.windFrom+180)*Math.PI/180,s=Math.max(0,o.windSpeed)*.66;wind.value.set((n[0]*Math.cos(turn)-n[1]*Math.sin(turn))*s,(n[1]*Math.cos(turn)+n[0]*Math.sin(turn))*s);return spray;},setOrigin(x,z){if(x===ox&&z===oz)return;hits.shift(ox-x,oz-z);ox=x;oz=z;if(pinX===null){pinX=ox;pinZ=oz;return;}shift.value.set(ox-pinX,oz-pinZ);for(let i=0;i<N;i++)if(kept.slots[i])write(i);sites.needsUpdate=true;},update(dt,camera,{width=0,height=0}={}){if(disposed)return;dt=Math.min(.1,Math.max(0,dt));seconds+=dt;since+=dt;if(seconds>3600){seconds-=3600;lively-=3600;chosen=-9;for(let i=0;i<N;i++)data[i*12+8]=0;sites.needsUpdate=true;}
time.value=seconds;camera.updateMatrixWorld();eye.setFromMatrixPosition(camera.matrixWorld);if(seconds-chosen>.25||chosen>seconds){chosen=seconds;choose(eye.x,eye.y,eye.z);}
const any=kept.slots.some(Boolean);if(!any&&seconds-lively>LIFE+.5&&told>2){cloud.mesh.visible=false;return;}
if(dt>0){renderer.compute(looks[probe.turn]);renderer.compute(whites[probe.turn]);if(!asking&&since>.12){since=0;ask();}}
cloud.mesh.visible=o.amount>0&&(told<3||seconds-lively<LIFE+.5);if(!cloud.mesh.visible)return;renderer.compute([begin,gather,fly,finish]);drawn=true;const[mx,mz]=probe.middle;let sx=0,sz=0,n=0;for(const p of kept.slots)if(p){sx+=p.x;sz+=p.z;n++;}split.value.set(n?sx/n+pinX-ox:mx,1,n?sz/n+pinZ-oz:mz);cloud.draw(renderer,camera,width,height);},takeHits(){return hits.take();},async pieces(){if(!drawn||!cloud.mesh.visible)return[];const[n,list]=await Promise.all([renderer.getArrayBufferAsync(count.value),renderer.getArrayBufferAsync(bodies.value)]),v=new Float32Array(list);return Array.from({length:Math.min(most,new Uint32Array(n)[1])},(_,i)=>[v[i*12],v[i*12+1],v[i*12+2],v[i*12+7]]);},dispose(){disposed=true;cloud.dispose();group.removeFromParent();for(const c of[...looks,...whites,begin,gather,fly,finish,forget])c.dispose();for(const b of[events,list,count,peaks,bodies])b.value.dispose?.();sites.dispose?.();indirect.dispose?.();},};return spray.set({}).place({walls,blocks});}
const P=globalThis.Partmoor??={parts:{}};Object.assign(P,{SEA_SPRAY,createSeaSpray});P.parts.seaspray='0.102.0';})();
