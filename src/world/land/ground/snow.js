// ground: snow as a surface. How much lies where is the game's (or a map library's) to say, 0..1; here is only what it looks like.
//   snowNodes(TSL, look)                     colour, roughness and normal of the snow at a place, and how it shines at a light. Inside Fn()
//   addSnowLight(THREE, TSL, material, o)    makes a standard node material shine like that in every light it gets, shadows included
// The wind pattern and the light are rewritten in TSL from snowflow_demo, MIT, Copyright (c) 2026 Maksymilian Dendura (see NOTICE);
// the colours and the large drifts come from the snow of Mount Fuji in tin-apocalypse. No textures, no extra draw calls.
import { groundNodes } from './nodes.js';

/** What is used when nothing is said. Any number may be a uniform or a node, except quality, drift, windFrom and north. */
export const SNOW_LOOK = {
  quality: 'high',                                    // 'low' (phones): colour, blue shade and roughness, nothing finer than the drifts
  fresh: [.83, .87, .94], packed: [.6, .68, .82],     // loose snow, and blown hard. In the colour space the caller mixes in; these are linear
  roughness: .62, packedRoughness: .5,
  drift: [23, 41], tone: .6,                          // the large drifts: metres across and along the wind; their share of the tone, the rest is input.hollow
  windFrom: 270, north: [0, -1],                      // where the wind comes FROM, degrees, 0 north, clockwise; which way north is in the game's [x, z]
  relief: 1, ridge: 2.3,                              // how deep the wind has carved, 0 smooth; length of a ridge in metres
  ragged: 0, raggedSize: 1.6,                         // breaks an amount between 0 and 1 up into patches, 0..1; metres
  soft: .5,                                           // how far light creeps round an edge into the shade
  shade: [.84, .94, 1.08],                            // colour of the light from all around: what a shadow is lit by
  deep: [.55, .72, 1],                                // colour of light that came through snow: red goes first
  through: .5,                                        // how much shines through towards the eye when looking into the sun
  sparkle: 1,                                         // the single crystals
};

// functions with a name may be in a shader only once
const snowKits = new WeakMap();
function snowNoise(TSL, groundHash) {
  if (snowKits.has(groundHash)) return snowKits.get(groundHash);
  const { Fn, vec2, vec3, floor, fract } = TSL;
  const lean = (i, f) => { const h = groundHash(i).toVar(); return vec2(h, fract(h.mul(157.31))).mul(2.6).sub(1.3).toVar(); };
  /** x: about -1..1, yz: how it changes along p. Exact, so a normal needs no second look */
  const snowWave = Fn(([p]) => {
    const i = floor(p).toVar(), f = fract(p).toVar(), u = f.mul(f).mul(f).mul(f.mul(f.mul(6).sub(15)).add(10)).toVar(), du = f.mul(f).mul(30).mul(f.mul(f.sub(2)).add(1));
    const a = lean(i), b = lean(i.add(vec2(1, 0))), c = lean(i.add(vec2(0, 1))), d = lean(i.add(vec2(1, 1)));
    const va = a.dot(f).toVar(), vb = b.dot(f.sub(vec2(1, 0))).toVar(), vc = c.dot(f.sub(vec2(0, 1))).toVar(), vd = d.dot(f.sub(vec2(1, 1))).toVar();
    const k = va.sub(vb).sub(vc).add(vd).toVar(), uxy = u.x.mul(u.y);
    const slope = a.add(b.sub(a).mul(u.x)).add(c.sub(a).mul(u.y)).add(a.sub(b).sub(c).add(d).mul(uxy)).add(du.mul(vec2(u.y, u.x).mul(k).add(vec2(vb.sub(va), vc.sub(va)))));
    return vec3(va.add(vb.sub(va).mul(u.x)).add(vc.sub(va).mul(u.y)).add(k.mul(uxy)), slope);
  }).setLayout({ name: 'snowWave', type: 'vec3', inputs: [{ name: 'p', type: 'vec2' }] });
  snowKits.set(groundHash, snowWave); return snowWave;
}

/**
 * @param {object} TSL  three/tsl
 * @param {object} look  what differs from SNOW_LOOK
 * @param {object} noises  { groundHash, groundNoise } of the set the shader already has; left out, groundNodes(TSL)
 * @returns {object}
 *   surface({ at, amount, pixel, normal, hollow })  -> { amount, color, roughness, normal }, to be mixed over the ground by `amount`.
 *       at: metres in the ground plane, x and z. amount: 0..1. pixel: metres one pixel covers there; what is finer fades out instead of flickering.
 *       normal: of the land, world space, y up (left out: flat). hollow: 0..1, how sheltered (left out: .5)
 *   shine({ at, pixel, normal, toSun, toEye, axis })  -> { body, spark }, for one light. Radiance = its colour * (albedo * body + spark).
 *       body comes on top of plain Lambert light. Vectors in one space, unit length; axis: the world's x in that space (left out: world space)
 */
export function snowNodes(TSL, look = {}, { groundHash, groundNoise } = groundNodes(TSL)) {
  const { float, vec2, vec3, If, mix, smoothstep, floor, fract } = TSL, o = { ...SNOW_LOOK, ...look }, high = o.quality !== 'low';
  const three = v => Array.isArray(v) ? vec3(...v) : vec3(v), fade = (from, to, pixel) => smoothstep(from, to, pixel).oneMinus();
  const turned = (Number(o.windFrom) + 180) * Math.PI / 180, far = Math.hypot(...o.north) || 1, n = o.north.map(v => v / far), c = Math.cos(turned), s = Math.sin(turned);
  const way = [n[0] * c - n[1] * s, n[1] * c + n[0] * s];   // where it blows to. East is to the right of north, seen from above

  const surface = ({ at, amount = 1, pixel = 0, normal = vec3(0, 1, 0), hollow = .5 }) => {
    const wide = float(pixel).toVar(), covered = float(amount).toVar();
    const wind = vec2(at.x.mul(way[1]).sub(at.y.mul(way[0])), at.x.mul(way[0]).add(at.y.mul(way[1]))).toVar();   // across it, along it
    if (o.ragged !== 0) {
      const size = float(o.raggedSize), finer = float(.5).sub(groundNoise(at.div(size.mul(.17)).add(23))).mul(.35).mul(fade(size.mul(.05), size.mul(.14), wide));
      const patch = covered.add(groundNoise(at.div(size).add(71)).sub(.5).add(finer).mul(covered.min(covered.oneMinus())).mul(4)).clamp(0, 1);
      covered.assign(mix(covered, smoothstep(.36, .64, patch), fade(size.mul(.3), size.mul(.8), wide).mul(o.ragged)));
    }
    const small = Math.min(...o.drift), drift = mix(.5, groundNoise(wind.div(vec2(...o.drift)).add(5)), fade(small * .3, small * .8, wide));
    const tone = drift.mul(o.tone).add(float(hollow).mul(float(1).sub(o.tone))).toVar(), slope = vec2(0).toVar();
    if (high) {
      const snowWave = snowNoise(TSL, groundHash), size = float(o.ridge);
      // what is finer than a pixel is not worked out at all
      If(covered.greaterThan(0).and(wide.lessThan(size.mul(.35))), () => {
        // the wind veers a little from place to place and carves longer or shorter: one direction everywhere looks like corduroy
        // the places are pushed aside, never turned or stretched about the origin: a kilometre from it the ridges would be finer than a pixel
        const aside = groundNoise(at.div(37).add(31)).sub(.5).mul(20).add(groundNoise(at.div(26).add(7)).sub(.5).mul(9)), thin = 2.8;
        const scour = smoothstep(.3, .65, groundNoise(at.div(19).add(53))).mul(.8).add(.2).toVar();
        const w = vec2(wind.x.add(aside), wind.y).toVar(), carved = vec2(0).toVar();
        // ridges along the wind, sharp on top: three sizes, each turned against the one before and only where that one stands high
        const held = float(1).toVar();
        for (let i = 0, big = 1, a = .5; i < 3; i++, big *= 2.11, a *= .52) {
          const length = size.div(big), width = length.div(thin), seen = fade(width.mul(.15), width.mul(.45), wide), ct = Math.cos(i * .717), st = Math.sin(i * .717);
          If(wide.lessThan(width.mul(.45)), () => {
            const q = vec2(w.x.mul(thin), w.y).mul(big).div(size).toVar(), v = snowWave(vec2(q.x.mul(ct).sub(q.y.mul(st)), q.x.mul(st).add(q.y.mul(ct))).add(i * 17)).toVar();
            const up = v.x.abs().oneMinus().toVar(), d = vec2(v.y.mul(ct).add(v.z.mul(st)), v.z.mul(ct).sub(v.y.mul(st))).mul(up.mul(-2).mul(v.x.sign())).mul(vec2(thin, 1)).mul(big).div(size);
            const much = held.mul(a).mul(seen).mul(scour).toVar(); carved.addAssign(d.mul(much).mul(.125));
            tone.addAssign(up.mul(up).sub(.55).mul(much).mul(.7)); held.assign(mix(1, up.mul(up), .65));
          });
        }
        // ripples across the wind, most where it has not carved
        If(wide.lessThan(.066), () => {
          const v = snowWave(vec2(w.x.div(.42), w.y.div(.145))).toVar(); carved.addAssign(vec2(v.y.div(.42), v.z.div(.145)).mul(.011).mul(scour.mul(-.8).add(1.25)).mul(fade(.022, .066, wide)));
        });
        // grains
        for (const [size, depth] of [[.115, .004], [.027, .0011]]) If(wide.lessThan(size * .45), () => {
          const v = snowWave(w.div(size).add(size * 1e4)).toVar(), seen = fade(size * .15, size * .45, wide); carved.addAssign(v.yz.mul(depth / size).mul(seen)); tone.addAssign(v.x.mul(seen).mul(.12));
        });
        carved.mulAssign(float(o.relief).mul(covered));
        // from the wind to the map
        slope.assign(vec2(carved.x.mul(way[1]).add(carved.y.mul(way[0])), carved.y.mul(way[1]).sub(carved.x.mul(way[0]))));
      });
    }
    const loose = tone.clamp(0, 1).toVar(), land = vec3(normal).toVar(), up = land.y.max(0);
    return {
      amount: covered, color: mix(three(o.packed), three(o.fresh), loose).toVar(), roughness: mix(float(o.packedRoughness), float(o.roughness), loose),
      normal: high ? vec3(land.x.sub(slope.x.mul(up)), land.y, land.z.sub(slope.y.mul(up))).normalize().toVar() : land,
    };
  };

  const shine = ({ at, pixel = 0, normal, toSun, toEye, axis = vec3(1, 0, 0) }) => {
    const facing = normal.dot(toSun).toVar(), soft = float(o.soft), deep = three(o.deep), spark = float(0).toVar();
    // light goes in and comes out some way further: round the edge it is still light, and bluer
    const body = deep.mul(facing.add(soft).div(soft.add(1)).clamp(0, 1).pow(soft.add(1)).sub(facing.max(0)).max(0)).div(Math.PI).toVar();
    if (!high) return { body, spark };
    body.addAssign(deep.mul(toEye.dot(toSun.add(normal.mul(.28)).normalize().negate()).clamp(0, 1).pow(6)).mul(o.through));
    // one crystal to a cell, leaning its own way; it stays where it is, and shows when it happens to throw the sun at the eye
    const across = normal.dot(toEye).clamp(0, 1).oneMinus().pow(3), lit = smoothstep(.02, .35, facing).mul(smoothstep(.55, .95, facing).mul(-.55).add(1)), open = across.mul(lit).mul(o.sparkle).toVar();
    If(open.greaterThan(.002).and(float(pixel).lessThan(.0925)), () => {
      const half = toEye.add(toSun).normalize().toVar(), side = axis.cross(normal).normalize().toVar(), ahead = side.cross(normal);
      for (const [cell, edge, much, move] of [[.052, 400, 6, 0], [.185, 700, 8, 53]]) {
        const p = at.add(move).div(cell).toVar(), id = floor(p).toVar(), h = groundHash(id).toVar(), r = h2 => fract(h.mul(h2));
        // never drawn smaller than a pixel: wider and fainter instead, then gone
        const wide = float(pixel).div(cell).mul(.6).max(.17).toVar(), off = p.sub(id).sub(.5).sub(vec2(h, r(61.7)).sub(.5).mul(.6)).length().div(wide);
        const turn = r(977.3).mul(Math.PI * 2).toVar(), lean = r(4099.1).mul(.26).add(.04);
        const face = normal.add(side.mul(turn.cos()).add(ahead.mul(turn.sin())).mul(lean)).normalize();
        spark.addAssign(off.mul(off).oneMinus().clamp(0, 1).mul(face.dot(half).clamp(0, 1).pow(edge)).mul(float(.17).div(wide).pow(2)).mul(fade(cell * .25, cell * .5, float(pixel))).mul(much));
      }
      spark.mulAssign(open);
    });
    return { body, spark };
  };
  return { surface, shine };
}

/**
 * Snow in every light the material gets (sun, moon, a lamp), each with its own shadow: no sparkle where no light falls. Before the first frame.
 * material: MeshStandardNodeMaterial or MeshPhysicalNodeMaterial, three.js r180 or newer. Its colour, normal and roughness stay as they are.
 * amount: how much of the surface is snow. at, pixel: as for surface(). All nodes that are ready once colorNode has run (TSL's property()).
 * The rest is a look, see SNOW_LOOK. Gives the material back.
 */
export function addSnowLight(THREE, TSL, material, { amount = 1, at, pixel = 0, noises, ...look } = {}) {
  const make = material.setupLightingModel;
  if (typeof THREE.PhysicalLightingModel !== 'function' || typeof make !== 'function') { console.warn('snow: not for this three.js or material, its light was left as it was'); return material; }
  const { float, vec3, vec4, If, smoothstep, normalView, positionViewDirection, positionWorld, diffuseColor, cameraViewMatrix } = TSL, o = { ...SNOW_LOOK, ...look };
  material.setupLightingModel = function (builder) {
    const model = make.call(this, builder), { direct, indirectDiffuse } = model, { shine } = snowNodes(TSL, look, noises), much = float(amount);
    model.direct = function (light, b) {
      direct.call(this, light, b);
      const { lightDirection, lightColor, reflectedLight } = light, axis = cameraViewMatrix.mul(vec4(1, 0, 0, 0)).xyz;
      const shineOn = () => {
        const { body, spark } = shine({ at: at ?? positionWorld.xz, pixel, normal: normalView, toSun: lightDirection, toEye: positionViewDirection, axis });
        reflectedLight.directDiffuse.addAssign(lightColor.mul(diffuseColor.rgb).mul(body).mul(much));
        if (o.quality !== 'low') reflectedLight.directSpecular.addAssign(lightColor.mul(spark).mul(smoothstep(.5, .9, much)));
      };
      // ground that may have snow mostly has none, and there are many lights
      if (typeof amount === 'number') shineOn(); else If(much.greaterThan(0), shineOn);
    };
    model.indirectDiffuse = function (b) {
      indirectDiffuse.call(this, b);
      const { irradiance, reflectedLight } = b.context, shade = Array.isArray(o.shade) ? vec3(...o.shade) : vec3(o.shade);
      reflectedLight.indirectDiffuse.addAssign(irradiance.mul(diffuseColor.rgb).mul(shade.sub(1)).mul(much).div(Math.PI));
    };
    return model;
  };
  return material;
}
