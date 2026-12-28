// Real Chromium: compare the legacy and optional sun glint at the same camera, time and resolution.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const three = await readFile(process.env.THREE_MIN || createRequire(import.meta.url).resolve('three/build/three.min.js'), 'utf8');
const water = await readFile(new URL('../dist/water.js', import.meta.url), 'utf8');
const br = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  for (const [name, W, H] of [['desktop', 960, 540], ['portrait', 390, 844], ['landscape', 844, 390]]) {
    const page = await br.newPage({ viewport: {width: W * 2, height: H + 44} });
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await page.setContent('<style>body{margin:0;background:#1d2125;color:white;font:18px system-ui}main{display:flex}section{display:flex;flex-direction:column}b{height:44px;box-sizing:border-box;padding:10px 16px}canvas{display:block}</style><main></main>');
    await page.addScriptTag({ content: three }); await page.addScriptTag({ content: water });
    const report = await page.evaluate(({W,H}) => {
      const T = THREE, sunDir = new T.Vector3(0,.20,-1).normalize(), scenes = [];
      // Identical lightweight reference scene; no game assets or extra render passes.
      const build = enabled => {
        const r = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
        r.setSize(W,H); r.setPixelRatio(1); r.outputEncoding = T.sRGBEncoding; r.toneMapping = T.ACESFilmicToneMapping;
        const scene = new T.Scene(); scene.background = new T.Color('#b0a69a'); scene.fog = new T.Fog('#b0a69a', 65, 160);
        const camera = new T.PerspectiveCamera(55,W/H,.1,220); camera.position.set(0,3.8,12); camera.lookAt(0,1.8,-16);
        const add = (g,c,x,y,z) => { const m=new T.Mesh(g,new T.MeshLambertMaterial({color:c})); m.position.set(x,y,z); scene.add(m); return m; };
        const sun=new T.DirectionalLight('#ffdfb2',1.3); sun.position.copy(sunDir).multiplyScalar(50);
        scene.add(sun,new T.HemisphereLight('#d4d9e0','#403a2e', .85));
        const sky = new T.Mesh(new T.SphereGeometry(1.7,24,12), new T.MeshBasicMaterial({color:'#fff3d6', fog:false}));
        sky.position.copy(camera.position).addScaledVector(sunDir,95); scene.add(sky);
        add(new T.BoxGeometry(130,2,28),'#52604b',0,-.9,-63);
        for(let i=0;i<11;i++){ const m=add(new T.DodecahedronGeometry(1,0),i%2?'#4c5b50':'#5b6559',(i-5)*12,2,-70-i%3*7); m.scale.set(10,5+i%4*1.5,8); }
        for(let i=0;i<8;i++){const x=(i%2?1:-1)*(6+i*.9), z=6-i*4;const rock=add(new T.DodecahedronGeometry(.65+i*.09,0),'#716b60',x,.15,z);rock.scale.set(1.3,.7,1);}
        const w = Partmoor.createWater(T,{size:[90,90], at:[0,0,-27],sky:'#b0a69a',hill:'#52604b',bank:.09,deep:'#244c4d',shallow:'#556a55',waves:1.3, ...(enabled?{sunGlint:{direction:sunDir.toArray(),color:'#ffdfa1',strength:1.1,gloss:220}}:{})});
        scene.add(w.object);w.update(4);
        const section=document.createElement('section'), label=document.createElement('b');label.textContent=enabled?'AFTER | directional sunlight':'BEFORE | sky reflection only';section.append(label,r.domElement);document.querySelector('main').append(section);
        const draw=()=>r.render(scene,camera), gl=r.getContext(), pixels=()=>{const a=new Uint8Array(W*H*4);gl.readPixels(0,0,W,H,gl.RGBA,gl.UNSIGNED_BYTE,a);return a;};
        const counts=()=>({calls:r.info.render.calls,triangles:r.info.render.triangles,textures:r.info.memory.textures});
        const sync=()=>{gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4))};
        return {w,draw,pixels,counts,sync,camera};
      };
      const a=build(false), b=build(true); scenes.push(a,b);
      for(let j=0;j<3;j++)for(const s of scenes){s.draw();s.sync();}
      const before=a.pixels(), after=b.pixels(), base=a.counts(), enhanced=b.counts();
      const diff=(x,y)=>{let changed=0,total=0;for(let i=0;i<x.length;i+=4){const d=Math.abs(x[i]-y[i])+Math.abs(x[i+1]-y[i+1])+Math.abs(x[i+2]-y[i+2]);changed+=d>18;total+=d;}return {changed,mean:total/(W*H*3)};};
      const u=b.w.uniforms; u.uSunDir.value.y=-.4;u.uSunDir.value.normalize();b.draw();const night=diff(before,b.pixels());
      u.uSunDir.value.copy(sunDir);u.uSunStrength.value=0;b.draw();const off=diff(before,b.pixels());
      u.uSunStrength.value=1.1;b.draw();
      const samples=[[],[]];
      for(let j=0;j<20;j++)for(let k=0;k<2;k++){const i=(j+k)%2,s=scenes[i],t=performance.now();s.draw();s.sync();samples[i].push(performance.now()-t);}
      const quantile=(v,p)=>[...v].sort((a,b)=>a-b)[Math.floor((v.length-1)*p)];
      return {base,enhanced,change:diff(before,after),night,off,legacyHasGlint:!!a.w.uniforms.uSunDir,medianMs:samples.map(v=>quantile(v,.5)),p95Ms:samples.map(v=>quantile(v,.95))};
    },{W,H});
    assert.deepEqual(errs,[]);
    assert.deepEqual(report.base,report.enhanced,'same draw calls, triangles and GPU textures');
    assert.equal(report.legacyHasGlint,false);
    assert.ok(report.change.changed>W*H*.005, JSON.stringify(report));
    assert.equal(report.night.mean,0,'no sun reflection below horizon');
    assert.equal(report.off.mean,0,'zero strength matches legacy');
    // Generous software-renderer smoke guard; real-phone p95/FPS is a separate acceptance gate.
    // Fixed additive slack avoids failing on timer precision and runner scheduling.
    assert.ok(report.medianMs[1] <= report.medianMs[0]*1.25+2, 'large frame-time regression: '+JSON.stringify(report));
    console.log(name, JSON.stringify(report));
    if(process.env.SHOTS){await mkdir(process.env.SHOTS,{recursive:true});await page.screenshot({path:process.env.SHOTS+'/partmoor-water-'+name+'.png'});}
    await page.close();
  }
} finally { await br.close(); }
