// forest: the crowns seen from far away, and the ground drawn with them.

/**
 * The crowns of a wood as they look from far away, for a ground material of your own; `createForestGround` is made with it.
 * @param {object} o  sun = a vec3 node that points to the sun;  size  6.2, metres from crown to crown
 *   soft  [.35, 1.1], pixels of how many crowns' width: from the first on single crowns are lost in the mean, from the second on there are none. Smaller = calmer far away
 *   hold  0..1, 0 = as it always was: a slope that lies with its back to the sun holds the light off its crowns too. Without it a whole hillside in its own shade sparkles where no shadow map reaches
 *   patchy  0..1: groups of trees of 20 and 60 metres, lighter and darker, stay where the single crowns are lost
 * @returns {{crowns(xz, normal, pixel), wave(p)}}  crowns: xz = vec2, metres; normal = of the land, in the world; pixel = metres one pixel covers, needed inside a branch
 *   -> {colour (linear), normal (world), lit 0..1 = how much sun gets there}. wave = smooth noise 0..1, one bump per unit
 */
export function forestCanopy(THREE, TSL, { sun, size = 6.2, soft: [clear, lost] = [.35, 1.1], hold = 0, patchy = 0 }) {
  const { Fn, vec2, vec3, vec4, float, mix, smoothstep } = TSL, k = 1 / size;
  const chance = Fn(([c]) => { const a = vec3(c.x, c.y, c.x).mul(vec3(.1031, .1030, .0973)).fract().toVar(); a.addAssign(a.dot(a.yzx.add(33.33))); return a.xxy.add(a.yzz).mul(a.zyx).fract(); });
  /** the highest crown over a point: x = height 0..1, yz = which way its surface leans, w = a number of its own */
  const crowns = Fn(([p]) => {
    const c = p.floor().toVar(), f = p.fract().toVar(), best = vec4(0, 0, 0, .5).toVar();
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const r = chance(c.add(vec2(i, j))).toVar(), d = vec2(i, j).add(r.xy.mul(.86).add(.07)).sub(f).toVar(), wide = r.z.mul(r.z).mul(.42).add(.62), h = r.z.mul(.42).add(.58).sub(d.dot(d).div(wide.mul(wide)).mul(.62)).toVar(); best.assign(h.greaterThan(best.x).select(vec4(h, d.negate().div(wide), r.x), best)); }
    return best;
  });
  const wave = Fn(([p]) => { const i = p.floor(), f = p.fract(), t = f.mul(f).mul(float(3).sub(f.mul(2))); return mix(mix(chance(i).x, chance(i.add(vec2(1, 0))).x, t.x), mix(chance(i.add(vec2(0, 1))).x, chance(i.add(vec2(1, 1))).x, t.x), t.y); });
  return { wave, crowns(xz, normal, pixel) {
    const q = xz.mul(k).toVar(), p = q.add(vec2(wave(q.mul(3.1)), wave(q.mul(3.1).add(37))).sub(.5).mul(.42)).toVar(), px = pixel ? pixel.mul(k) : q.dFdx().length().max(q.dFdy().length()), soft = smoothstep(clear, lost, px).toVar();
    const a = crowns(p).toVar(), b = crowns(p.mul(3.7).add(a.w.mul(17))).toVar(), h = a.x.add(b.x.sub(.55).mul(.30)).toVar(), flat = sun.xz.normalize(), rise = sun.y.div(sun.xz.length().max(.05));
    // is there a higher crown between here and the sun?
    let lit = float(1); for (const s of [.45, 1.0]) lit = lit.mul(float(1).sub(smoothstep(-.02, .22, crowns(p.add(flat.mul(s))).x.sub(h).sub(rise.mul(s * .62))).mul(.8)));
    const deep = smoothstep(.12, .80, h), patch = wave(xz.div(58)), warm = mix(vec3(1.12, 1.04, .76), vec3(.80, .97, .98), a.w.mul(.6).add(patch.mul(.4)));
    const c = vec3(.060, .087, .0245).mul(warm).mul(a.w.mul(7.7).fract().mul(.42).add(.80)).mul(deep.mul(.92).add(.22)).mul(b.x.mul(.95).add(.42));
    const groups = patchy ? mix(1, wave(xz.div(21).add(5)).mul(.6).add(wave(xz.div(63).add(41)).mul(.55)).add(.42), float(patchy)) : 1;
    const mean = vec3(.049, .071, .0205).mul(mix(vec3(1.10, 1.02, .85), vec3(.90, .98, 1.0), patch)), n = normal.mul(.9).add(vec3(a.y.add(b.y.mul(.7)), .25, a.z.add(b.z.mul(.7)))).normalize(), round = mix(n, normal, soft.mul(.8)).normalize().toVar();
    // no crown gets much more sun than its hillside does
    if (hold) { const hill = normal.dot(sun).max(0), over = round.dot(sun).sub(hill.mul(1.2).add(smoothstep(0, .25, hill).mul(.2))).max(0); round.assign(round.sub(sun.mul(over.mul(hold))).normalize()); }
    return { colour: mix(c, mean, soft).mul(groups).toVar(), normal: round, lit: mix(lit, .72, soft).toVar() };
  } };
}

/**
 * The ground of the wood, and the wood itself where it is too far away for trees: from there on the ground rises to the height of the crowns
 * and is drawn as crowns, one beside the other, each with its own light side, colour and shadow. No trees, no extra triangles.
 * Give the material to the terrain mesh (world coordinates, y up).
 * @param {object} o
 *   uniforms   of the forest (`forest.uniforms`), or your own {eye, sun}
 *   maps       {humus: {c, n}, moss: {c, n}}  repeating textures: earth with leaves, and moss
 *   cover      `forest.coverMap()`, with `area` = the forest's rectangle; outside it counts as wood everywhere
 *   wood       Fn(vec2 world xz) -> 0..1, instead: where there is wood (for hills with fields and villages)
 *   from       [280, 340] metres: where the crowns take over from the trees; end at levels[2] of the forest
 *   tall       9, metres the ground is raised there;  size  6.2, metres from crown to crown
 *   paint      Fn({colour, normal, xz}) -> {colour, normal}: roads, paths, fields on top of the ground near by
 */
export function createForestGround(THREE, TSL, opts) {
  const { Fn, texture, vec2, vec3, vec4, float, positionLocal, positionWorld, normalWorldGeometry, cameraViewMatrix, normalView, diffuseColor, mix, smoothstep, property } = TSL;
  const o = { from: [280, 340], tall: 9, size: 6.2, ...opts }, u = o.uniforms, m = new THREE.MeshLambertNodeMaterial(), sun = u.sun;
  const inside = Fn(([p]) => { const [x0, z0, x1, z1] = o.area || [0, 0, 0, 0], e = float(8); return smoothstep(float(x0), e.add(x0), p.x).mul(smoothstep(float(z0), e.add(z0), p.y)).mul(float(1).sub(smoothstep(float(x1).sub(e), float(x1), p.x))).mul(float(1).sub(smoothstep(float(z1).sub(e), float(z1), p.y))); });
  const cover = Fn(([p]) => { const [x0, z0, x1, z1] = o.area || [0, 0, 1, 1], here = o.cover ? texture(o.cover, p.sub(vec2(x0, z0)).div(vec2(x1 - x0, z1 - z0))).level(0).r : float(0), wood = o.wood ? o.wood(p) : float(1); return mix(wood, here, o.cover ? inside(p) : 0); });
  const far = Fn(([p, y]) => { const d = u.eye.distance(vec3(p.x, y, p.y)), t = smoothstep(float(o.from[0]), float(o.from[1]), d); return o.area ? mix(1, t, inside(p)) : t; });
  const raise = Fn(() => { const w = positionLocal; return far(w.xz, w.y).mul(smoothstep(.25, .7, cover(w.xz))).mul(o.tall); });
  m.positionNode = Fn(() => positionLocal.add(vec3(0, raise(), 0)))();

  const { wave, crowns: draw } = forestCanopy(THREE, TSL, { sun, size: o.size });
  const NORMAL = property('vec3', 'forestNormal'), SUNNY = property('float', 'forestSunny');

  const ground = xz => {                                  // humus with moss on it, both twice at different sizes so that nothing repeats
    const two = (t, s) => mix(texture(t, xz.mul(s)), texture(t, vec2(xz.y, xz.x.negate()).mul(s * .37).add(.31)), .42), a = wave(xz.mul(.11)).mul(.6).add(wave(xz.mul(.47)).mul(.4)), mossy = smoothstep(.40, .66, a), hc = two(o.maps.humus.c, .34), mc = two(o.maps.moss.c, .29), under = cover(xz);
    const c = mix(hc.rgb.mul(vec3(.62, .56, .46)), mc.rgb.mul(vec3(.52, .62, .50)), mossy), damp = mix(1, .62, under), n = mix(two(o.maps.humus.n, .34).xy, two(o.maps.moss.n, .29).xy, mossy).mul(2).sub(1);
    // too far off for ferns and shrubs: the ground takes their colour
    const away = smoothstep(26, 62, u.eye.distance(positionWorld)), green = vec3(.052, .078, .022).mul(wave(xz.mul(.9)).mul(.7).add(wave(xz.mul(.23)).mul(.6)).add(.25)).mul(mix(1, .55, under));
    return { colour: mix(c.mul(damp).mul(wave(xz.mul(.031)).mul(.35).add(.82)), green, away.mul(.88)), normal: normalWorldGeometry.add(vec3(n.x, 0, n.y.negate()).mul(.9)).normalize() };
  };
  m.colorNode = Fn(() => {
    const xz = positionWorld.xz, near = ground(xz), painted = o.paint ? o.paint({ ...near, xz }) : near, lift = far(xz, positionWorld.y).mul(smoothstep(.2, .6, cover(xz))).toVar(), top = draw(xz, normalWorldGeometry);
    SUNNY.assign(mix(1, top.lit, lift)); NORMAL.assign(mix(painted.normal, top.normal, lift).normalize()); return vec4(mix(painted.colour, top.colour, lift), 1);
  })();
  m.normalNode = Fn(() => cameraViewMatrix.mul(vec4(NORMAL, 0)).xyz.normalize())();
  class GroundLight extends THREE.PhongLightingModel { constructor() { super(false); } direct({ lightDirection, lightColor, reflectedLight }) { reflectedLight.directDiffuse.addAssign(lightColor.mul(normalView.dot(lightDirection).clamp()).mul(SUNNY).mul(diffuseColor.rgb).div(Math.PI)); } }
  m.setupLightingModel = () => new GroundLight(); return m;
}
