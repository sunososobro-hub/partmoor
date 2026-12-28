// Small engine-rendered visual comparison, not a game map. Usage:
// TERRAIN_COMPARE=./shots node test/terrain-compare.mjs
import http from 'node:http';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), {chromium} = req('playwright');
const root = new URL('../', import.meta.url), three = process.env.THREE_NEW || path.dirname(path.dirname(req.resolve('three-new/webgpu')));
const page = `<!doctype html><script type="importmap">{"imports":{"three":"\/three/build/three.webgpu.js","three/webgpu":"\/three/build/three.webgpu.js","three/tsl":"\/three/build/three.tsl.js"}}</script><script type="module">
import * as THREE from 'three/webgpu'; import * as TSL from 'three/tsl';
import { createOutdoorLight } from '/src/outdoor.js'; import { groundNodes } from '/src/ground.js';
try {
const { Fn, positionWorld, normalWorld, vec3, float, smoothstep, mix, uniform } = TSL;
const { groundNoise, groundPlace, groundSnow } = groundNodes(TSL);
const R = new THREE.WebGPURenderer({forceWebGL: location.search==='?gl', antialias:true}); await R.init();
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(54,1,.5,20000), sun = new THREE.DirectionalLight();
const light = createOutdoorLight(THREE, TSL, { sun }); scene.add(light.fill,sun,sun.target);
scene.backgroundNode=light.skyNode; scene.fogNode=light.airNode; light.filmColor(R);
const geo=new THREE.PlaneGeometry(6800,6800,250,250).rotateX(-Math.PI/2);
const pts=geo.attributes.position;
const hill=(x,z,cx,cz,sx,sz,h)=>h*Math.exp(-(((x-cx)/sx)**2+((z-cz)/sz)**2));
for (let i=0;i<pts.count;i++) {
 const x=pts.getX(i),z=pts.getZ(i)-2300,r=Math.hypot(x*.88,z+1850),a=Math.atan2(z+1850,x);
 const flank=Math.max(0,1-r/1450), rib=(Math.sin(a*9+.8)+.55*Math.cos(a*17-2))*Math.sin(Math.PI*flank)*28;
 const cone=960*flank**1.38+rib;
 const base=hill(x,z,-1520,-2250,850,1100,180)+hill(x,z,1640,-2100,900,1200,150);
 const terrain=8*Math.sin(x*.011)*Math.sin(z*.008)+2.5*Math.sin(x*.041+z*.021)*Math.cos(z*.037);
 pts.setXYZ(i,x,Math.max(0,cone+base+terrain),z);
}
geo.computeVertexNormals();
const mode=uniform(0).setGroup(TSL.renderGroup); // 0: hard ragged reference, 1: soft patchy snow
const material=new THREE.MeshStandardNodeMaterial({roughness:1});
material.colorNode=Fn(()=>{
 const place=groundPlace(positionWorld.xz.toVar()), {at,pixel}=place, height=positionWorld.y;
 const slope=normalWorld.xz.length().div(normalWorld.y.max(.05)).toVar();
 const texture=groundNoise(at.div(17)).mul(.6).add(groundNoise(at.div(3.7)).mul(.4)).toVar();
 const rock=vec3(.20,.18,.15).mul(texture.mul(.55).add(.72));
 const grass=mix(vec3(.052,.085,.023),vec3(.105,.135,.045),groundNoise(at.div(35))).mul(texture.mul(.7).add(.65));
 const ground=mix(grass,rock,smoothstep(.65,1.25,slope)).toVar();
 const line=560, edge=120;
 const rugged=groundNoise(at.div(115)).sub(.5).mul(.9).add(groundNoise(at.div(23)).sub(.5).mul(.5));
 const hard=smoothstep(-.18,.18,height.sub(line).div(edge).add(rugged)).mul(smoothstep(.9,1.6,slope).mul(.75).oneMinus());
 const soft=groundSnow(at,height,slope,pixel,line,edge,115,23,.65,1.45,.75);
 const snow=mix(vec3(.57,.64,.72),vec3(.86,.89,.92),texture);
 return mix(ground,snow,mix(hard,soft,mode));
})();
scene.add(new THREE.Mesh(geo,material));
const rt=new THREE.RenderTarget(1,1,{type:THREE.UnsignedByteType}), V=new THREE.Vector3();
camera.position.set(0,37,520); camera.lookAt(0,295,-1850);
const shot=async(w,h,el,after,nightFill)=>{
 R.setSize(w,h); rt.setSize(w,h); camera.aspect=w/h; camera.fov=h>w?65:52; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
 mode.value=after?1:0; const e=el*Math.PI/180; light.apply({toSun:V.set(-.55*Math.cos(e),Math.sin(e),.835*Math.cos(e)),nightFill});
 sun.position.copy(light.toLight).multiplyScalar(2000);
 R.setOutputRenderTarget(rt); for(let n=0;n<2;n++){await new Promise(requestAnimationFrame); R.render(scene,camera);}
 const d=await R.readRenderTargetPixelsAsync(rt,0,0,w,h), stride=d.length/h, px=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++){const row=R.backend.isWebGPUBackend?y:h-1-y;px.set(d.slice(row*stride,row*stride+w*4),y*w*4);}
 R.setOutputRenderTarget(null); return px;
};
window.compare=async(w,h)=>{
 const before=await shot(w,h,28,false,1), snow=await shot(w,h,28,true,1), dark=await shot(w,h,-25,true,1), lit=await shot(w,h,-25,true,1.8);
 const cvs=document.createElement('canvas'); cvs.width=w*2;cvs.height=h*2+56;const ctx=cvs.getContext('2d');
 ctx.fillStyle='#15191d';ctx.fillRect(0,0,cvs.width,cvs.height);ctx.fillStyle='#fff';ctx.font='bold 15px sans-serif';
 const labels=['SNOW | hard-edge reference','SNOW | soft elevation + slope','NIGHT | default fill','NIGHT | 1.8x shadow fill'];
 [before,snow,dark,lit].forEach((p,i)=>{const x=(i%2)*w,y=Math.floor(i/2)*(h+28);ctx.fillText(labels[i],x+8,y+19);ctx.putImageData(new ImageData(p,w,h),x,y+28);});
 const lum=(p,x,y)=>{const i=(x+y*w)*4;return p[i]*.2126+p[i+1]*.7152+p[i+2]*.0722;};
 const region=(p,y0,y1)=>{let n=0,sum=0;for(let y=Math.floor(h*y0);y<Math.floor(h*y1);y++)for(let x=0;x<w;x++){sum+=lum(p,x,y);n++;}return sum/n;};
 return {png:cvs.toDataURL('image/png').split(',')[1], backend:R.backend.isWebGPUBackend?'WebGPU':'WebGL2',groundBefore:region(dark,.82,1),groundAfter:region(lit,.82,1),skyBefore:region(dark,0,.10),skyAfter:region(lit,0,.10)};
}; window.ready=true;
} catch(e){window.error=e.stack||String(e);}
</script>`;
const srv=http.createServer(async(q,s)=>{const u=q.url.split('?')[0];if(u==='/')return s.writeHead(200,{'content-type':'text/html'}).end(page);try{const f=await readFile(u.startsWith('/three/')?path.join(three,u.slice(7)):new URL('.'+u,root));s.writeHead(200,{'content-type':'text/javascript'}).end(f);}catch{s.writeHead(404).end();}}).listen(0);await new Promise(r=>srv.on('listening',r));
const br=await chromium.launch({args:['--no-sandbox','--enable-unsafe-webgpu','--use-webgpu-adapter=swiftshader','--enable-features=Vulkan','--use-vulkan=swiftshader','--use-angle=vulkan','--disable-vulkan-surface','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const dir=process.env.TERRAIN_COMPARE||'./shots';await mkdir(dir,{recursive:true});
try { for(const suffix of ['', '?gl']) { const p=await br.newPage();p.on('pageerror',e=>console.error(e));p.on('console',msg=>{if(msg.type()==='error')console.error(msg.text());});
 await p.goto('http://localhost:'+srv.address().port+'/'+suffix);await p.waitForFunction('window.ready||window.error');const err=await p.evaluate('window.error');if(err)throw Error(err);
 for(const [name,w,h] of [['landscape',640,360],['portrait',360,640],['desktop',640,400]]){
 const {png,...metrics}=await p.evaluate(([w,h])=>window.compare(w,h),[w,h]);console.log(name,metrics);await writeFile(path.join(dir,metrics.backend+'-'+name+'.png'),Buffer.from(png,'base64'));}
 await p.close();} } finally {await br.close();srv.close();}
