// Verify vertex terrain relief on both render backends, with no extra draw or texture.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import assert from 'node:assert/strict';
const req=createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), {chromium}=req('playwright');
let three=process.env.THREE_NEW;
if (!three) try {three=path.dirname(path.dirname(req.resolve('three-new/webgpu')));} catch {}
if (!three || !existsSync(path.join(three,'build/three.tsl.js'))) {console.log('relief: three.js r188+ not installed');process.exit(0);}
const root=new URL('../',import.meta.url);
const html=`<!doctype html><script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js"}}</script><script type="module">
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import {groundRelief} from '/src/ground.js';
const {uniform,float,vec4,varying}=TSL;
try {
 const renderer=new THREE.WebGPURenderer({forceWebGL:location.search==='?gl',antialias:false});
 await renderer.init();
 const slope=uniform(new THREE.Vector2()),sun=uniform(new THREE.Vector3()),height=uniform(100),distance=uniform(100);
 const profile={heightRange:[20,50],distanceRange:[20,50],daylightRange:[0,.25],contrast:.8,maxShade:.35,maxLight:.22};
 const before=new THREE.NodeMaterial(),after=new THREE.NodeMaterial();
 before.fragmentNode=vec4(.5,.5,.5,1);
 const gain=varying(groundRelief(TSL,{slope,sun,height,distance},profile));
 after.fragmentNode=vec4(gain.mul(.5),gain.mul(.5),gain.mul(.5),1);
 const scene=new THREE.Scene(),plane=new THREE.Mesh(new THREE.PlaneGeometry(2,2),before);
 plane.frustumCulled=false;scene.add(plane);
 const camera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
 const target=new THREE.RenderTarget(1,1,{type:THREE.FloatType,depthBuffer:false});
 const tests=[
  {name:'flat',s:[0,0],sun:[.6,.8,0],expected:1},
  {name:'facing',s:[-1,0],sun:[.6,.8,0],expected:1.22},
  {name:'away',s:[1,0],sun:[.6,.8,0],expected:.65},
  {name:'moderate',s:[.25,0],sun:[.6,.8,0],expected:.88},
  {name:'noon',s:[1,0],sun:[0,1,0],expected:1},
  {name:'night',s:[1,0],sun:[.6,-.8,0],expected:1},
  {name:'low',s:[1,0],sun:[.6,.8,0],height:20,expected:1},
  {name:'near',s:[1,0],sun:[.6,.8,0],distance:20,expected:1},
  {name:'fade',s:[1,0],sun:[.6,.8,0],distance:35,expected:.825},
  {name:'rotated',s:[0,1],sun:[0,.8,.6],expected:.65}
 ];
 const cases=[];
 for(const [w,h] of [[320,180],[180,320],[256,144]]) {
  renderer.setSize(w,h);target.setSize(w,h);
  const draw=async m=>{
    plane.material=m;renderer.setRenderTarget(target);renderer.info.reset();renderer.render(scene,camera);
    const counts=[renderer.info.render.drawCalls,renderer.info.render.triangles,renderer.info.memory.textures];
    renderer.setRenderTarget(null);
    const px=await renderer.readRenderTargetPixelsAsync(target,0,0,w,h);return {value:px[0],counts};
  };
  const a=await draw(before);await draw(after);
  for(const t of tests){
    slope.value.set(...t.s);sun.value.set(...t.sun);height.value=t.height??100;distance.value=t.distance??100;
    const b=await draw(after);
    cases.push({w,h,name:t.name,expected:t.expected,actual:b.value/a.value,counts:[a.counts,b.counts]});
  }
 }
 window.out={webgpu:!!renderer.backend.isWebGPUBackend,cases};
}catch(e){window.out={error:e.stack||String(e)};}
</script>`;
const server=http.createServer(async(q,s)=>{const u=q.url.split('?')[0];if(u==='/')return s.writeHead(200,{'content-type':'text/html'}).end(html);
 try{const f=await readFile(u.startsWith('/three/')?path.join(three,u.slice(7)):new URL('.'+u,root));s.writeHead(200,{'content-type':'text/javascript'}).end(f);}catch{s.writeHead(404).end();}
}).listen(0);
await new Promise(r=>server.on('listening',r));
const browser=await chromium.launch({executablePath:process.env.CHROME||undefined,args:['--no-sandbox','--enable-unsafe-webgpu','--use-webgpu-adapter=swiftshader','--enable-features=Vulkan','--use-vulkan=swiftshader','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
try{for(const mode of ['','?gl']){
 const p=await browser.newPage(),bad=[];p.on('pageerror',e=>bad.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/404|powerPreference|GPU stall|Instance dropped in popErrorScope/.test(m.text()))bad.push(m.text().slice(0,600));});
 await p.goto('http://127.0.0.1:'+server.address().port+'/'+mode);await p.waitForFunction('window.out',null,{timeout:120000});const out=await p.evaluate('window.out');await p.close();
 assert.ok(!out.error&&!bad.length,(out.error||'')+bad.join('\n'));if(mode)assert.equal(out.webgpu,false);
 for(const c of out.cases){assert.ok(Math.abs(c.actual-c.expected)<1e-5,JSON.stringify(c));assert.deepEqual(c.counts[0],c.counts[1],JSON.stringify(c));}
 console.log('relief',out.webgpu?'WebGPU':'WebGL2',out.cases.length,'passed',JSON.stringify(out.cases[0].counts));
}}finally{await browser.close();server.close();}
