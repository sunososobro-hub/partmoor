/* Where each piece of a strike is: worked out from the strike itself in every picture, so nothing has to be carried along.
 * Ported from three-waterworks (https://github.com/voyager-so/three-waterworks, commit 30473b0bd1d15e9f3458701a5e11a9612d0ab1db, src/impact-plumes.ts, src/spray-cloud.ts). Changed: the places are
 * walls, slopes and blocks the game names and not steps found in a river bed; the spray stays in front of a face until it is over its top; what comes down on land is gone; the wind is the game's;
 * some of the water runs down the face.
 * MIT License, Copyright (c) 2026 three-waterworks contributors (full text in NOTICE).
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without
 * restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
 * Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
 * Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR
 * PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
 * ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE. */
import { LIFE, RATE } from './numbers.js';

const f = v => { const s = String(+v.toPrecision(9)); return /[.e]/.test(s) ? s : s + '.'; };

/** How hard a place is hit right now. c: the cell at the foot of the face, feed: one 1.2 m further out (depth, depth x speed along x and z, ground), churn: water tumbling there, away: from the face
 *  over the water, way: where the waves go. -> (height of the water, strength 0..1.26, speed along the face, speed squared x depth). Water that runs past the face, or away from it, does not count.
 *  In front of a wall a wave that has not broken stands still: what came in and what is thrown back cancel out. So the speed it came in with is also read from how high the water stands, while it rises */
export const strikeOf = TSL => TSL.wgslFn(`fn sprayStrike(c:vec4f,feed:vec4f,churn:f32,away:vec2f,top:f32,way:vec2f)->vec4f{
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
}`);

const flight = TSL => TSL.wgsl(`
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
}`);

/** One piece. id: which, for good; k: its number in the strike; h: the strike (time, height of the water, strength, speed along the face); a: the place (x, z, away from the face); b: top, slope,
 *  rough, thick; c: since when the slot holds this place, metres to the next one. -> centre, speed, (radius, how much water it is, wind it feels packed in 32 bits: see landOf). A radius below 0 is a thread
 *  that hangs down a face, and the last number how long it is */
export const pathOf = TSL => TSL.wgslFn(`fn sprayPath(id:u32,k:u32,h:vec4f,a:vec4f,b:vec4f,c:vec2f,shift:vec2f,t:f32,wind:vec2f,coarse:f32,high:f32)->mat3x3f{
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
}`, [flight(TSL)]);

/** The same piece over this water and ground: gone if it would be in the ground or under the water. water: the cell there (depth, two more, height of the ground) */
export const landOf = TSL => TSL.wgslFn(`fn sprayLand(f:mat3x3f,water:vec4f,amount:f32)->f32{
  let level=water.w+water.x;
  return f[2].y*amount*select(0.,smoothstep(-.02,.1,f[0].y-water.w),f[0].y>water.w)*smoothstep(-.35,-.05,f[0].y-level);
}`);
/** The wind of a piece, or how long the thread is */
export const airOf = TSL => TSL.wgslFn('fn sprayAir(f:mat3x3f)->vec2f{if(f[2].x<0.){return vec2f(f[2].z,0.);}return unpack2x16float(bitcast<u32>(f[2].z));}');
