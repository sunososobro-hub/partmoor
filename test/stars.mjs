// Render the original and opt-in sky on the same camera and terrain.
// STAR_DEM=/path/to/terrarium-10-906-404.png STAR_COMPARE=/path/to/output node test/stars.mjs
// Optional DEM is the Mt Fuji tile used by the game's Terrarium elevation service.
// CI needs no network: it uses a flat test surface instead.
import http from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import assert from 'node:assert/strict';
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), { chromium } = req('playwright');
const root = new URL('../', import.meta.url);
let three = process.env.THREE_NEW;
if (!three) try { three = path.dirname(path.dirname(req.resolve('three-new/webgpu'))); } catch { /* optional */ }
if (!three || !existsSync(path.join(three, 'build/three.tsl.js'))) { console.log('stars: skipped, three.js r188+ not installed'); process.exit(0); }
const dem = process.env.STAR_DEM && await readFile(process.env.STAR_DEM);
const page = `<!doctype html><script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js"}}</script><script type="module">
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import {createOutdoorLight} from '/src/outdoor.js';
try {
const gl = location.search === '?gl';
const R = new THREE.WebGPURenderer({ forceWebGL: gl, antialias: true });
await R.init();
const scene = new THREE.Scene(), sun = new THREE.DirectionalLight();
const legacy = createOutdoorLight(THREE, TSL, {sun});
const natural = createOutdoorLight(THREE, TSL, {naturalStars:true});
const noStars = createOutdoorLight(THREE, TSL, {stars:0, naturalStars:true});
scene.add(sun, sun.target, legacy.fill);
scene.fogNode = legacy.airNode; legacy.filmColor(R);
const camera = new THREE.PerspectiveCamera(50, 1, 1, 50000);
if (${!!dem}) {
  // Terrarium RGB: elevation = red*256 + green + blue/256 - 32768.
  // True tile 10/906/404, north-up, centered around the camera-to-summit corridor.
  const bitmap = await createImageBitmap(await (await fetch('/dem.png')).blob());
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const ctx = cv.getContext('2d'); ctx.drawImage(bitmap,0,0);
  const px = ctx.getImageData(0,0,256,256).data;
  const scale = 40075016.686*Math.cos(35.4*Math.PI/180)/1024;
  const grid = 127;
  const geo = new THREE.PlaneGeometry(scale, scale, grid, grid).rotateX(-Math.PI/2);
  const p=geo.attributes.position, cols = [];
  for(let i=0;i<p.count;i++){
    const x=Math.round(i%(grid+1)*255/grid), y=Math.round(Math.floor(i/(grid+1))*255/grid), at=(y*256+x)*4;
    const h=px[at]*256+px[at+1]+px[at+2]/256-32768;
    p.setY(i,h);
    const c=new THREE.Color('#40583c').lerp(new THREE.Color('#68665d'), Math.max(0,Math.min(1,(h-1700)/1300))).lerp(new THREE.Color('#dadfe4'),Math.max(0,Math.min(1,(h-2650)/460)));
    cols.push(c.r,c.g,c.b);
  }
  geo.setAttribute('color',new THREE.Float32BufferAttribute(cols,3)); geo.computeVertexNormals();
  scene.add(new THREE.Mesh(geo,new THREE.MeshStandardNodeMaterial({vertexColors:true,roughness:1})));
  const at=(lat,lon,h)=>new THREE.Vector3(((lon+180)/360*1024-906-.5)*scale,h,((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*1024-404-.5)*scale);
  camera.position.copy(at(35.459,138.7274,2400));
  camera.lookAt(at(35.3606,138.7274,2200));
} else {
  const mat = new THREE.MeshStandardNodeMaterial({color:'#536746',roughness:1});
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(20000,20000).rotateX(-Math.PI/2),mat));
  camera.position.set(0,30,20); camera.lookAt(0,60,-500);
}
camera.updateMatrixWorld();
const rt = new THREE.RenderTarget(1,1,{type:THREE.UnsignedByteType});
const lights = [legacy,natural,noStars];
function weather(el,clouds=0) {
  const e = el*Math.PI/180, v = new THREE.Vector3(Math.cos(e)*.6,Math.sin(e),Math.cos(e)*.8);
  for(const light of lights) light.apply({toSun:v,clouds,mist:0});
  // Fixed clear air for a controlled stars-only comparison.
  legacy.uniforms.air.value=0;
  sun.position.copy(legacy.toLight).multiplyScalar(2000);
}
async function frame(i) {
  scene.backgroundNode=lights[i].skyNode; R.info.reset(); R.render(scene,camera);
  return {calls:R.info.render.drawCalls, triangles:R.info.render.triangles, textures:R.info.memory.textures};
}
const next = ()=>new Promise(requestAnimationFrame);
async function shot(i,w,h) {
  await next(); await frame(i); await next(); const counts=await frame(i);
  const d=await R.readRenderTargetPixelsAsync(rt,0,0,w,h), stride=d.length/h, pixels=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++){const row=R.backend.isWebGPUBackend?y:h-1-y;pixels.set(d.slice(row*stride,row*stride+w*4),y*w*4);}
  return {pixels,counts};
}
const delta=(a,b,i)=>Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
const stats=(a,b,w,h)=>{let seen=0,bright=0,max=0,sum=0;for(let i=0;i<a.length;i+=4){const d=delta(a,b,i);seen+=d>3;bright+=d>48;max=Math.max(max,d);sum+=d;}return {seen,bright,max,mean:sum/(w*h)};};
window.compare=async(w,h,samples)=>{
 R.setSize(w,h); rt.setSize(w,h); camera.aspect=w/h; camera.fov=w<h?68:50;camera.updateProjectionMatrix();R.setOutputRenderTarget(rt);
 weather(-25); const a=await shot(0,w,h),b=await shot(1,w,h),z=await shot(2,w,h);
 const on={before:stats(a.pixels,z.pixels,w,h),after:stats(b.pixels,z.pixels,w,h)};
 // Lower fifth must stay unchanged (terrain in all sizes).
 const ground=stats(a.pixels.slice(Math.floor(h*.8)*w*4),b.pixels.slice(Math.floor(h*.8)*w*4),w,Math.ceil(h*.2));
 weather(35);const day=stats((await shot(0,w,h)).pixels,(await shot(1,w,h)).pixels,w,h);
 weather(-25,1);const overcast=stats((await shot(0,w,h)).pixels,(await shot(1,w,h)).pixels,w,h);
 weather(-25);const again=stats(b.pixels,(await shot(1,w,h)).pixels,w,h);
 // Warm and alternate both modes. This includes software renderer and readback overhead.
 const times=[[],[]];
 for(let n=0;n<samples;n++)for(let j=0;j<2;j++){const i=(n+j)%2;await next();const t=performance.now();await frame(i);await R.readRenderTargetPixelsAsync(rt,0,0,1,1);times[i].push(performance.now()-t);}
 const median=a=>[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)];
 const cv=document.createElement('canvas');cv.width=w*2;cv.height=h+30;const ctx=cv.getContext('2d');ctx.fillStyle='#181b22';ctx.fillRect(0,0,cv.width,30);ctx.fillStyle='white';ctx.font='bold 14px sans-serif';ctx.fillText('BEFORE | original stars',8,20);ctx.fillText('AFTER | natural stars',w+8,20);
 ctx.putImageData(new ImageData(a.pixels,w,h),0,30);ctx.putImageData(new ImageData(b.pixels,w,h),w,30);
 R.setOutputRenderTarget(null);
 return {backend:R.backend.isWebGPUBackend?'WebGPU':'WebGL2',on,ground,day,overcast,again,before:a.counts,after:b.counts,medianMs:times.map(median),png:cv.toDataURL('image/png').split(',')[1]};
};
window.ready=true;
} catch(e) {window.error=e.stack||String(e);}
</script>`;
const srv=http.createServer(async(q,s)=>{const u=q.url.split('?')[0];if(u==='/')return s.writeHead(200,{'content-type':'text/html'}).end(page);if(u==='/dem.png'&&dem)return s.writeHead(200,{'content-type':'image/png'}).end(dem);try { const f=await readFile(u.startsWith('/three/')?path.join(three,u.slice(7)):new URL('.'+u,root)); s.writeHead(200,{'content-type':'text/javascript'}).end(f); } catch {s.writeHead(404).end();}}).listen(0);
await new Promise(r=>srv.on('listening',r));
const br=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox','--enable-unsafe-webgpu','--use-webgpu-adapter=swiftshader','--enable-features=Vulkan','--use-vulkan=swiftshader','--use-angle=vulkan','--disable-vulkan-surface','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const out=process.env.STAR_COMPARE, reports=[];
if(out)await mkdir(out,{recursive:true});
try {
 for(const mode of process.env.STAR_GL_ONLY?['?gl']:process.env.STAR_GPU_ONLY?['']:['', '?gl']){
  const p=await br.newPage(), errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('404')){errors.push(m.text().slice(0,500));console.error(m.text().slice(0,500));}});
  await p.goto('http://127.0.0.1:'+srv.address().port+'/'+mode);await p.waitForFunction('window.ready||window.error'); const error=await p.evaluate('window.error');assert.ok(!error,error);
  for(const [view,w,h] of (process.env.STAR_DESKTOP_ONLY?[['desktop',960,540]]:[['desktop',out?960:480,out?540:270],['portrait',360,640],['landscape',640,360]])){
   const {png,...r}=await p.evaluate(([w,h,n])=>window.compare(w,h,n),[w,h,Number(process.env.STAR_SAMPLES)||(out?7:3)]);const report={view,w,h,...r};console.log(JSON.stringify(report));reports.push(report);
   if(out){await writeFile(path.join(out,r.backend+'-'+view+'.png'),Buffer.from(png,'base64'));await writeFile(path.join(out,'metrics.json'),JSON.stringify(reports,null,2));}
   assert.ok(!errors.length,errors.join('\n')); if(mode)assert.equal(r.backend,'WebGL2');
   assert.ok(r.on.before.seen>0 && r.on.after.seen>0,'both skies have visible stars');
   assert.ok(r.on.after.max<r.on.before.max && r.on.after.bright<r.on.before.bright,'fewer brilliant white pixels');
   assert.ok(r.day.max<=2 && r.overcast.max<=2 && r.ground.max<=2 && r.again.max<=2,'unchanged daylight/overcast/ground, deterministic');
   assert.deepEqual(r.before,r.after,'same draws, geometry and textures');
  }
  await p.close();
 }
} finally {await br.close();srv.close();}
