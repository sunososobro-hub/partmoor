/* What a material needs of the surf: where the water stands, which way it leans, its foam, the light that comes through a crest, and the wet sand it leaves.
 * The foam's holes are ported from three-waterworks (https://github.com/voyager-so/three-waterworks, commit 30473b0bd1d15e9f3458701a5e11a9612d0ab1db, src/coast/whitewater.ts), without
 * the carried patches of the original, and the light in a crest from src/coast/shade.ts: MIT License, Copyright (c) 2026 three-waterworks contributors, full text in NOTICE and, in short,
 * at the top of field.js. */

export function surfWater(THREE, TSL, { field, sea, pictures, share, middle, sun, foamAmount, fade, clearness = 2.4 }) {
  const { Fn, If, float, vec2, vec3, vec4, mix, smoothstep, texture, varyingProperty, positionWorld, cameraPosition, fwidth, wgslFn } = TSL;
  const { N, dx, half, corner, shift, way, time, moved, look, rest } = field, reach = half - 1.2;
  // the square's first cell lies in some slot; the pictures go round
  const spot = at => at.sub(corner).div(dx).add(vec2(float(field.baseX), float(field.baseZ))).add(.5).div(N);
  const read = (picture, uv) => texture(picture, uv).level(0);
  /** 1 in the middle of the square, 0 towards its rim. It goes with the player smoothly, not from cell to cell */
  const near = at => smoothstep(reach - fade, reach, at.sub(middle).length()).oneMinus().mul(share);

  const lather = wgslFn(`fn surfFoam(label0:vec2f,a:vec4f,h:f32,pitch:f32,sun:vec2f,way:vec2f,froth:texture_2d<f32>,smp:sampler,cells:texture_2d<f32>,linear:sampler)->vec2f{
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
}`);
  // What lies on the sand. Three layers, each turned and of a size that does not go into the others, and the broad one pushes the finer ones about: no row of the same patches
  const residue = wgslFn(`fn surfResidue(p:vec2f,left:f32,froth:texture_2d<f32>,smp:sampler,cells:texture_2d<f32>,linear:sampler)->f32{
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
}`);
  const glass = wgslFn(`fn surfGlow(slope:vec2f,a:f32,h:f32,high:f32,lip:f32,toEye:vec3f,sun:vec3f)->f32{
  let steep=smoothstep(.16,.62,length(slope))*smoothstep(.18,.55,h);
  let back=saturate(dot(-normalize(toEye),sun));
  let crown=smoothstep(-.38,.88,high+.19*lip);
  return steep*crown*(.37+.68*back*back)*(1.-.5*smoothstep(.5,.9,a));
}`);

  /** As the waves() of `seawaves`, and the same place, waterDepth, shore and spacing: what lies outside the square is that sea */
  const waves = ({ at, waterDepth, shore, spacing = .5 }) => {
    const out = sea.waves({ at, waterDepth, shore, spacing }), place = varyingProperty('vec2', 'surfPlace'), bed = varyingProperty('float', 'surfBed');
    const offset = Fn(() => {
      const p = vec2(at).toVar(), uv = spot(p).toVar(), m = read(moved, uv).toVar(), s = near(p).mul(read(rest, uv).w).toVar(), o = vec3(0).toVar(), deep = waterDepth === undefined || waterDepth === Infinity ? float(30) : float(waterDepth).toVar();
      // where only the surf counts the waves of the sea need not be added up
      If(s.lessThan(.999), () => { o.assign(out.offset); });
      place.assign(p); bed.assign(deep.add(o.y)); return mix(o, m.xyz, s);
    })();
    // one Fn for a pixel, and its results picked from it
    const first = Fn(() => {
      const uv = spot(place).toVar(), l = read(look, uv).toVar(), r = read(rest, uv).toVar(), m = read(moved, uv).toVar(), s = near(place).mul(r.w).toVar();
      const depth = mix(bed, m.w, near(place).mul(smoothstep(0, .2, r.w))).toVar(), pitch = smoothstep(.13, .56, l.xy.length()).mul(smoothstep(.08, .54, l.w)).toVar();
      const got = lather(place.add(shift), vec4(l.z.mul(foamAmount), r.xy, l.w.mul(foamAmount)), m.w.max(0), pitch.mul(foamAmount), sun.xz, way, texture(pictures.froth), texture(pictures.froth), texture(pictures.holes), texture(pictures.holes)).toVar();
      return TSL.mat3(vec3(mix(out.slope, l.xy, s), depth), vec3(out.foam.mul(s.oneMinus()), got.x.mul(s), got.y), vec3(mix(out.roughness, .1, s), glass(l.xy, l.w, m.w, positionWorld.y, 0, cameraPosition.sub(positionWorld), sun).mul(s), s));
    })().toVar();
    const a = first.element(0), b = first.element(1), c = first.element(2), depth = a.z, open = c.z.oneMinus();
    return {
      // the look of the open sea ends where the surf begins, which has foam and light of its own
      ...(out.film && { film: out.film.mul(open), crest: out.crest.mul(open), blow: out.blow }),
      offset, slope: a.xy, normal: vec3(a.x.negate(), 1, a.y.negate()).normalize(), foam: b.x, roughness: c.x,
      lather: b.yz, glow: c.y, depth, share: c.z,
      // the film at the water's edge ends softly, over no less than a pixel
      edge: smoothstep(.002, fwidth(depth).min(.02).add(.006), depth),
      // 0..1: how much of the bed is seen through the water, longer ways through it on a slanting look
      through: depth.max(0).mul(-clearness).div(cameraPosition.sub(positionWorld).normalize().y.mul(.75).add(.25).max(.25)).exp(),
    };
  };
  /** For the material of the beach. wet: 0..1, film: 0..1 a layer of water so thin that it only shines, bubbles: 0..1 foam left lying, depth: metres of water over it,
   *  lace: 0..1 the same foam as it is to be drawn: patches with holes in them that do not repeat from metre to metre. It is only worked out where it is used, and only in a fragment */
  const ground = at => {
    const p = vec2(at), got = Fn(() => {
      const uv = spot(p).toVar(), r = read(rest, uv).toVar(), m = read(moved, uv).w.toVar(), l = read(look, uv).toVar(), s = near(p).toVar(), depth = m.max(0), bare = smoothstep(.002, .025, depth).oneMinus();
      return vec4(r.z.mul(s), smoothstep(.45, 1, r.z).mul(bare).mul(s), l.z.mul(bare).mul(s), depth.mul(s));
    })().toVar();
    return { wet: got.x, film: got.y, bubbles: got.z, depth: got.w, get lace() { return residue(p.add(shift), got.z, texture(pictures.froth), texture(pictures.froth), texture(pictures.holes), texture(pictures.holes)); } };
  };
  return { waves, ground, time };
}
