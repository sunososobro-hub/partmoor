// Compare old-style inline mountain shading to the reusable API on both WebGPURenderer backends.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import assert from 'node:assert/strict';
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), { chromium } = req('playwright');
const root = new URL('../', import.meta.url);
let three = process.env.THREE_NEW;
if (!three) try { three = path.dirname(path.dirname(req.resolve('three-new/webgpu'))); } catch {}
if (!three || !existsSync(path.join(three,'build/three.tsl.js'))) { console.log('alpine: three.js r188+ not installed'); process.exit(0); }
const page = `<!doctype html><script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js"}}</script><script type="module">
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import {groundAlpine, groundNodes} from '/src/ground.js';
const {Fn, If, float, vec2, vec3, vec4, uv, mix, smoothstep, uniform} = TSL;
try {
const renderer=new THREE.WebGPURenderer({forceWebGL:location.search==='?gl',antialias:false});
await renderer.init();
const {groundNoise}=groundNodes(TSL);
const profile={heightRange:[500,1500],raggedHeight:200,slopeRange:[.2,.8],distanceRange:[100,300],usageRange:[0,.2],
  patchSize:[100,200],patchOffset:3,bounds:[-400,-600,400,600],gentleColors:[[.2,.3,.4],[.4,.5,.6]],
  steepColors:[[.1,.1,.1],[.3,.3,.3]],brightnessRange:[.7,1.3],brightnessMix:.5};
const enabled=uniform(1);
const inputs=()=>{const p=uv().toVar();return {at:p.mul(vec2(1000,1400)).sub(vec2(500,700)),height:p.y.mul(1700),
  slope:p.x,distance:p.x.mul(500),usage:smoothstep(.8,.99,p.x).mul(.3),coarse:p.y.mul(1.6),enabled};};
// Independent inline form with the same generic test parameters; no game coordinates or palette.
function inline(i, noise) {
  const amount=float(0).toVar(),color=vec3(0).toVar();
  If(i.enabled.greaterThan(0).and(i.height.greaterThan(200)).and(i.distance.greaterThan(100)).and(i.usage.lessThan(.2)),()=>{
    const a=i.at.toVar();
    If(a.x.greaterThan(-400).and(a.x.lessThan(400)).and(a.y.greaterThan(-600)).and(a.y.lessThan(600)),()=>{
      const p=noise(a.div(vec2(100,200)).add(3)).toVar(), steep=smoothstep(.2,.8,i.slope).toVar();
      amount.assign(smoothstep(500,1500,i.height.add(p.sub(.5).mul(200)).add(steep.mul(200)))
        .mul(smoothstep(100,300,i.distance)).mul(smoothstep(0,.2,i.usage).oneMinus()));
      color.assign(mix(mix(vec3(.2,.3,.4),vec3(.4,.5,.6),p),mix(vec3(.1,.1,.1),vec3(.3,.3,.3),p),steep)
        .mul(mix(1,i.coarse.clamp(.7,1.3),.5)));
    });
  }); return {amount,color};
}
const otherNoise=p=>p.x.mul(.31).fract();
const materials=[];
for(const noise of [groundNoise,otherNoise]) for(const before of [true,false]) {
  const m=new THREE.NodeMaterial();m.depthTest=m.depthWrite=false;m.blending=THREE.NoBlending;
  m.fragmentNode=Fn(()=>{const i=inputs(),v=before?inline(i,noise):
    noise===groundNoise?groundAlpine(TSL,i,profile):groundAlpine(TSL,i,profile,noise);return vec4(v.color,v.amount);})();
  materials.push(m);
}
const scene=new THREE.Scene(),mesh=new THREE.Mesh(new THREE.PlaneGeometry(2,2),materials[0]);
mesh.frustumCulled=false;scene.add(mesh);const camera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
const target=new THREE.RenderTarget(1,1,{type:THREE.FloatType,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,depthBuffer:false});
const cases=[];
for (const [w,h] of [[320,180],[180,320],[256,144]]) {
 renderer.setSize(w,h);target.setSize(w,h);
 const frame=async m=>{
   mesh.material=m;renderer.setRenderTarget(target);renderer.info.reset();renderer.render(scene,camera);
   const counts={calls:renderer.info.render.drawCalls,triangles:renderer.info.render.triangles,textures:renderer.info.memory.textures};renderer.setRenderTarget(null);
   const d=await renderer.readRenderTargetPixelsAsync(target,0,0,w,h),stride=d.length/h;
   const out=new Float32Array(w*h*4);for(let y=0;y<h;y++)out.set(d.subarray(y*stride,y*stride+w*4),y*w*4);
   return {data:out,...counts};
 };
 for(const on of [1,0]) {enabled.value=on;for(let j=0;j<materials.length;j+=2){
   await frame(materials[j]);await frame(materials[j+1]);
   const a=await frame(materials[j]),b=await frame(materials[j+1]);
   let worst=0,changed=0,covered=0,zero=0;
   for(let k=0;k<a.data.length;k++){const d=Math.abs(a.data[k]-b.data[k]);if(!Number.isFinite(d))throw Error('nonfinite material');
     worst=Math.max(worst,d);changed+=d>0;if(k%4===3){covered+=b.data[k]>.001;zero+=b.data[k]===0;}}
   cases.push({w,h,on,custom:j===2,worst,changed,covered,zero,counts:[[a.calls,a.triangles,a.textures],[b.calls,b.triangles,b.textures]]});
 }}
}
window.out={webgpu:!!renderer.backend.isWebGPUBackend,cases};
} catch(e){window.out={error:e.stack||String(e)};}
</script>`;
const server=http.createServer(async(q,s)=>{const u=q.url.split('?')[0];if(u==='/')return s.writeHead(200,{'content-type':'text/html'}).end(page);
 try {const f=await readFile(u.startsWith('/three/')?path.join(three,u.slice(7)):new URL('.'+u,root));s.writeHead(200,{'content-type':'text/javascript'}).end(f);}catch{s.writeHead(404).end();}}).listen(0);
await new Promise(r=>server.on('listening',r));
const executablePath=process.env.CHROME || undefined;
const browser=await chromium.launch({executablePath,args:['--no-sandbox','--enable-unsafe-webgpu','--use-webgpu-adapter=swiftshader','--enable-features=Vulkan','--use-vulkan=swiftshader','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
try {for(const mode of ['','?gl']){
  const p=await browser.newPage(),bad=[];p.on('pageerror',e=>bad.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/404|powerPreference|GPU stall|Instance dropped in popErrorScope/.test(m.text()))bad.push(m.text().slice(0,600));});
  await p.goto('http://127.0.0.1:'+server.address().port+'/'+mode);await p.waitForFunction('window.out',null,{timeout:120000});const out=await p.evaluate('window.out');await p.close();
  assert.ok(!out.error&&!bad.length,(out.error||'')+bad.join('\n'));if(mode)assert.equal(out.webgpu,false);
  for(const c of out.cases){assert.ok(c.worst<=1e-6,JSON.stringify(c));assert.deepEqual(c.counts[0],c.counts[1],JSON.stringify(c));assert.ok(c.zero>0);if(c.on)assert.ok(c.covered>0);else assert.equal(c.covered,0);}
  console.log('alpine',out.webgpu?'WebGPU':'WebGL2',JSON.stringify(out.cases));
}}finally{await browser.close();server.close();}
