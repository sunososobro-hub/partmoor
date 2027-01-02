/* How the pieces look together: how much water lies behind each pixel is added up in a small picture of its own, in front of and behind a depth, and lit from that in one go.
 * Ported from three-waterworks (https://github.com/voyager-so/three-waterworks, commit 30473b0bd1d15e9f3458701a5e11a9612d0ab1db, src/spray-cloud.ts, src/detail/texture-data.ts): MIT License,
 * Copyright (c) 2026 three-waterworks contributors, full text in NOTICE and, in short, at the top of flight.js. */

/** A block of noise that repeats: red broad billows with finer ones, green finer, blue ridges, alpha the broadest */
export function strandData(n = 48) {
  let seed = 8537; const chance = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296, out = new Uint8Array(n ** 3 * 4);
  const fields = [3, 6, 12, 24, 40].map(m => {
    const cells = Float32Array.from({ length: m ** 3 }, chance), to = new Float32Array(n ** 3), lo = [], hi = [], w = []; for (let i = 0; i < n; i++) { const p = i * m / n, t = p % 1; lo.push(Math.floor(p)); hi.push((Math.floor(p) + 1) % m); w.push(t * t * (3 - 2 * t)); }
    let k = 0; for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let v = 0; for (let c = 0; c < 8; c++) v += cells[((c & 4 ? hi[z] : lo[z]) * m + (c & 2 ? hi[y] : lo[y])) * m + (c & 1 ? hi[x] : lo[x])] * (c & 4 ? w[z] : 1 - w[z]) * (c & 2 ? w[y] : 1 - w[y]) * (c & 1 ? w[x] : 1 - w[x]); to[k++] = v; }
    return to;
  }), [a, b, c, d, e] = fields;
  for (let i = 0; i < n ** 3; i++) out.set([255 * (.56 * b[i] + .27 * c[i] + .12 * d[i] + .05 * e[i]), 255 * (.49 * c[i] + .31 * d[i] + .2 * e[i]), 255 * (1 - Math.abs(2 * (.62 * d[i] + .38 * e[i]) - 1)), 255 * (.7 * a[i] + .3 * b[i])], 4 * i);
  return out;
}

/** piece: three vec4, nodes a vertex may read: centre and radius; speed and how much water it is; the wind it feels (or how long a thread is) and a number of its own. indirect: how many are drawn; split: a place, the spray in front of it and the spray behind it are kept apart */
export function sprayCloud(THREE, TSL, { piece, indirect, split, sun, sunColor, skyColor, scale }) {
  const { vec3, vec4, float, wgsl, wgslFn, varying, positionGeometry, texture, texture3D, uniform, cameraViewMatrix, cameraWorldMatrix, cameraProjectionMatrix, cameraNear, cameraFar, screenSize, screenUV } = TSL;
  const project = wgslFn(`fn sprayFootprint(c:vec4f,w:vec4f,more:vec4f,q:vec2f,cam:mat4x4f,projection:mat4x4f,size:vec2f)->mat3x3f{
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
}`);
  const corner = wgslFn('fn sprayCorner(s:mat3x3f)->vec3f{return s[0];}'), rest = wgslFn('fn sprayRest(s:mat3x3f)->vec3f{return s[1];}');
  // across its way a piece splits into several threads, which are one at the root and fray towards the tip
  const strands = wgslFn(`fn sprayStrands(q:vec2f,a:vec3f,seed:f32,noise:texture_3d<f32>,smp:sampler)->f32{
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
}`);
  const partition = wgslFn(`fn sprayPartition(tau:f32,z:f32,pivot:f32)->vec4f{
  let fraction=smoothstep(-.62,.62,z-pivot);
  let mass=tau*vec2f(1.-fraction,fraction);
  return vec4f(mass.x,mass.x*z,mass.y,mass.y*z);
}`);
  const light = wgslFn(`fn sprayLayers(st:vec2f,field:texture_2d<f32>,smp:sampler,solid:f32,projection:mat4x4f,sun:vec3f,key:vec3f,sky:vec3f)->vec4f{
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
}`);
  const noise = new THREE.Data3DTexture(strandData(), 48, 48, 48); noise.wrapS = noise.wrapT = noise.wrapR = THREE.RepeatWrapping; noise.minFilter = noise.magFilter = THREE.LinearFilter; noise.needsUpdate = true;
  const field = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }), scene = new THREE.Scene(), size = new THREE.Vector2(), clear = new THREE.Color(), quad = new THREE.PlaneGeometry(2, 2);
  const geometry = new THREE.InstancedBufferGeometry(); geometry.setIndex(quad.index); geometry.setAttribute('position', quad.attributes.position); geometry.setIndirect(indirect);
  const pieces = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, fog: false });
  const q = positionGeometry.xy, s = project({ c: piece[0], w: piece[1], more: piece[2], q, cam: cameraWorldMatrix, projection: cameraProjectionMatrix, size: screenSize }); pieces.positionNode = corner(s);
  const data = varying(rest(s)), volume = texture3D(noise), flat = varying(float(piece[2].z)).setInterpolation('flat');
  pieces.fragmentNode = partition(strands(varying(q), data, flat, volume, volume), data.y, cameraViewMatrix.mul(vec4(split, 1)).z.negate());
  const many = new THREE.Mesh(geometry, pieces); many.frustumCulled = false; scene.add(many);

  const image = texture(field.texture), depth = TSL.viewportDepthTexture(), solid = TSL.linearDepth(depth).mul(cameraFar.sub(cameraNear)).add(cameraNear), own = uniform(1);
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false }); material.name = 'sea spray';
  const lit = light({ st: screenUV, field: image, smp: image, solid, projection: cameraProjectionMatrix, sun: cameraViewMatrix.mul(vec4(sun, 0)).xyz, key: vec3(sunColor), sky: vec3(skyColor) });
  material.vertexNode = vec4(positionGeometry.xy, 0, 1); material.colorNode = lit.rgb; material.opacityNode = lit.a.mul(own);
  // the depth is bound another way with another number of samples: a program for each
  let samples = 0, drawnFor = null; const key = material.customProgramCacheKey.bind(material); material.customProgramCacheKey = () => key() + '-samples-' + samples;
  const mesh = new THREE.Mesh(quad.clone(), material); mesh.name = 'sea spray'; mesh.frustumCulled = false; mesh.renderOrder = 6;
  mesh.onBeforeRender = (r, _, camera) => { own.value = camera === drawnFor ? 1 : 0; if (samples !== r.currentSamples) { samples = r.currentSamples; material.needsUpdate = true; } };
  return {
    mesh, many,
    draw(renderer, camera, width, height) {
      const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), level = renderer.getActiveMipmapLevel(), mrt = renderer.getMRT(), auto = renderer.autoClear, autoColor = renderer.autoClearColor, alpha = renderer.getClearAlpha(); renderer.getClearColor(clear);
      if (!(width > 0)) { if (target) size.set(target.width, target.height); else renderer.getDrawingBufferSize(size); } else size.set(width, height);
      field.setSize(Math.max(1, Math.ceil(size.x * scale)), Math.max(1, Math.ceil(size.y * scale))); drawnFor = camera;
      try { renderer.autoClear = renderer.autoClearColor = true; renderer.setClearColor(0, 0); renderer.setMRT(null); renderer.setRenderTarget(field); renderer.render(scene, camera); }
      finally { renderer.setRenderTarget(target, face, level); renderer.setMRT(mrt); renderer.autoClear = auto; renderer.autoClearColor = autoColor; renderer.setClearColor(clear, alpha); }
    },
    dispose() { mesh.removeFromParent(); for (const t of [field, noise, geometry, quad, mesh.geometry, pieces, material]) t.dispose(); depth.dispose?.(); },
  };
}
