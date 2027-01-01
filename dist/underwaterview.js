/* partmoor 0.54.0 underwaterview | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* The eye under water: red goes first and everything far or deep turns blue, a net of light moves over the bottom, and the surface seen from below
 * is a round window to the sky with a mirror round it. Above the surface nothing is drawn that was not drawn before. In TSL, for WebGPURenderer
 * (three.js r180 or newer), on WebGPU and on its WebGL 2 fallback; not for the old WebGLRenderer. THREE and TSL are handed in, not imported.
 * Where water is, how high it stands and when somebody dives are the game's business. The water seen from above is the part `water`.
 *
 * The water colours, the fog along a ray under water and the window in the surface are rewritten in TSL from the WGSL of Abyssal Garden
 * (https://github.com/Noniv/abyssal-garden, commit a596354), MIT License. The pattern of light is this library's own. Full text:
 *
 * MIT License
 *
 * Copyright (c) 2026 Maksymilian Dendura
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"),
 * to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense,
 * and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
 * MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 * DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE
 * USE OR OTHER DEALINGS IN THE SOFTWARE. */

const { smooth01 } = (() => {
// Small sums that several parts need. Not a part: no state, no three.js, no DOM, no imports. build.mjs copies what a part asks
// for into its dist/ file, where nothing else can see it. Two sums belong together here only if they give the very same bits.
// Not named like TSL nodes (smoothstep…): a part's `const { smoothstep } = TSL` would hide ours without a word.

/** x held between a and b; a NaN stays a NaN. */
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
/** x held between 0 and 1; a NaN stays a NaN. */
const clamp01 = x => Math.max(0, Math.min(1, x));
/** The smooth S between 0 and 1, for a t already known to lie there: nothing is held. */
const smoothCurve = t => t * t * (3 - 2 * t);
/** smoothCurve of x, held between 0 and 1 first. */
const smooth01 = x => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
/** 0 at a, 1 at b, smooth between and held outside; b below a runs the other way. */
const smoothBetween = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
return { smooth01 };
})();

/** What is used when nothing is said. Colours are [r, g, b] in linear light, or anything THREE.Color takes. */
const UNDERWATER_VIEW_DEFAULTS = {
  level: 0,                        // height of the surface, world y
  color: [.16, .58, .9],           // the colour of the water itself, far away
  clarity: 1,                      // 1 = clear open sea (red half gone after 12 m), .3 = a bay, .1 = a muddy river
  absorb: [.058, .0235, .0195],    // lost per metre of looking, red, green, blue
  down: [.056, .0245, .017],       // lost per metre of depth from the daylight
  light: 1,                        // how bright the day is; lower it at night
  band: .25,                       // metres under the surface over which it all comes in
  sun: [.3, .9, .25],              // towards the sun
  sky: [.3, .75, 1], horizon: [.55, .85, 1], sunColor: [1, .95, .85],
  waves: 1,                        // how much the window wobbles, 0 = still
  radius: 300,                     // metres of surface drawn round the eye
  causticScale: 3.3,               // metres after which the net of light repeats
  causticStrength: 1,
  causticSpeed: 1,
  causticFade: 9,                  // metres of depth after which it has mostly gone
};
/** The two costs: side of the moving picture, how often it is drawn again, how many waves it is made of, red and blue drawn apart */
const UNDERWATER_VIEW_QUALITY = { high: { size: 512, hz: 30, waves: 9, fringe: true }, low: { size: 256, hz: 12, waves: 6, fringe: false } };

// whole numbers, so the picture repeats without a seam: waves across and down the tile, turns of each per LOOP seconds, where it starts
const WAVES = [[2, 1, 9, 0], [-1, 3, 13, 1.9], [3, -2, -14, 4.1], [4, 1, 16, 2.7], [-2, -4, -17, 5.3], [5, 2, 19, .8], [-4, 3, -18, 3.4], [1, 6, 21, 5.9], [6, -3, -22, 1.2]];
const LOOP = 100, TILT = 2.5;

/**
 * @param {object} THREE  three/webgpu
 * @param {object} TSL    three/tsl
 * @param {object} [opts] UNDERWATER_VIEW_DEFAULTS plus
 *   quality: 'high' or 'low' (phones); size, hz, waveCount, fringe: the single numbers of UNDERWATER_VIEW_QUALITY (`waves` is how much the window wobbles)
 *   skyAt(dir) -> vec3 node: the sky the game draws, seen through the window; instead of sky and horizon
 *   hide: [objects] not drawn while the eye is under, for example the `object` of createWater
 * @returns {object}
 *   object            the surface seen from below: add it to the scene. Invisible above water
 *   attach(scene)     puts the water round everything that has fog on, keeping the scene's own fog and background. Call it after they are set,
 *                     before the first picture; returns a function that takes it off again. The background is swapped in by update() while the eye is under
 *   fogNode(base), backgroundNode(base)   the same by hand: base is what the game would have put there (vec4; vec3 or vec4)
 *   apply(material)   the net of light on a material of the game (returns it); before the material is first drawn
 *   caustics()        vec3 node to multiply a colour with, 1 above water: for materials that build their own colour
 *   update(renderer, camera, dt) -> 0..1   every frame before drawing: how far under the eye is
 *   set({...})        any of UNDERWATER_VIEW_DEFAULTS, live
 *   renders           how often the moving picture has been drawn
 *   dispose()
 */
function createUnderwaterView(THREE, TSL, opts = {}) {
  const quality = { ...(UNDERWATER_VIEW_QUALITY[opts.quality] || UNDERWATER_VIEW_QUALITY.high) };
  for (const k of Object.keys(quality)) if (k !== 'waves' && opts[k] !== undefined) quality[k] = opts[k];
  const o = { ...UNDERWATER_VIEW_DEFAULTS };
  const { Fn, If, float, vec2, vec3, vec4, uniform, uv, texture, mix, smoothstep, exp, sin, cos, pow, max, min, abs, length, normalize, reflect, refract,
    positionWorld, positionWorldDirection, cameraPosition, normalWorld, output, materialColor } = TSL;
  const colour = () => uniform(new THREE.Color()), U = {
    amount: uniform(0), level: uniform(0), color: colour(), absorb: uniform(new THREE.Vector3()), down: uniform(new THREE.Vector3()), light: uniform(1),
    sun: uniform(new THREE.Vector3(0, 1, 0)), sky: colour(), horizon: colour(), sunColor: colour(), waves: uniform(1), time: uniform(0),
    scale: uniform(3.3), strength: uniform(1), fade: uniform(9), back: colour(),
  };
  const set = (next = {}) => {
    for (const k of Object.keys(UNDERWATER_VIEW_DEFAULTS)) if (next[k] !== undefined) o[k] = next[k];
    const tint = (u, c) => Array.isArray(c) ? u.value.setRGB(...c) : u.value.set(c);
    for (const k of ['color', 'sky', 'horizon', 'sunColor']) tint(U[k], o[k]);
    const clear = Math.max(.001, o.clarity);
    U.absorb.value.set(...o.absorb).divideScalar(clear); U.down.value.set(...o.down).divideScalar(clear);
    U.sun.value.set(...o.sun).normalize();
    U.level.value = o.level; U.light.value = o.light; U.waves.value = o.waves;
    U.scale.value = Math.max(.01, o.causticScale); U.strength.value = o.causticStrength; U.fade.value = Math.max(.01, o.causticFade);
  };
  set(opts);

  // ---- the moving picture: red = the net of light, green and blue = the slope of the waves that throw it
  const picture = new THREE.RenderTarget(quality.size, quality.size, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  const tPicture = picture.texture, count = Math.max(1, Math.min(WAVES.length, opts.waveCount ?? quality.waves));
  const painter = new THREE.NodeMaterial(); painter.depthTest = painter.depthWrite = false;
  painter.fragmentNode = Fn(() => {
    const TAU = Math.PI * 2, at = uv().toVar(), t = U.time.mul(TAU / LOOP);
    // bent a little, or the waves would show as a lattice
    const p = at.add(vec2(sin(at.y.mul(TAU).add(t.mul(7))), sin(at.x.mul(TAU * 2).sub(t.mul(5)))).mul(.035)).toVar();
    const xx = float(0).toVar(), yy = float(0).toVar(), xy = float(0).toVar(), slope = vec2(0).toVar(), strength = .85 / Math.sqrt(count);
    for (const [kx, ky, turns, start] of WAVES.slice(0, count)) {
      const long = Math.hypot(kx, ky), nx = kx / long, ny = ky / long, phase = p.x.mul(kx * TAU).add(p.y.mul(ky * TAU)).add(t.mul(turns)).add(start);
      const bend = cos(phase).mul(strength).toVar();
      xx.addAssign(bend.mul(nx * nx)); yy.addAssign(bend.mul(ny * ny)); xy.addAssign(bend.mul(nx * ny));
      slope.addAssign(vec2(nx, ny).mul(sin(phase).mul(strength / Math.sqrt(long))));
    }
    // how much the light that fell on a small square is spread out below: where it is squeezed to a line, it is bright
    const spread = abs(xx.add(1).mul(yy.add(1)).sub(xy.mul(xy)));
    const light = pow(float(.16).div(spread.add(.16)), 1.6);
    return vec4(light, slope.div(TILT).mul(.5).add(.5).clamp(0, 1), 1);
  })();
  const quad = new THREE.QuadMesh(painter);
  const read = at => texture(tPicture, at);

  // ---- what water does to a ray
  // light scattered into the eye along d metres of the ray rd, from a place `height` metres from the surface (0 or below)
  const inscatter = (height, rd, d) => {
    const raw = U.absorb.sub(U.down.mul(rd.y)).toVar();
    const a = max(abs(raw), vec3(1e-4)).mul(raw.greaterThanEqual(vec3(0)).select(vec3(1), vec3(-1))).toVar();
    const got = vec3(1).sub(exp(a.negate().mul(d))).div(a);
    const towards = max(rd.dot(U.sun), 0).toVar(), t2 = towards.mul(towards);
    return U.color.mul(U.absorb).mul(exp(U.down.mul(height))).mul(got).mul(t2.mul(t2).mul(.3).add(1.22)).mul(U.light);
  };
  const through = (base, wp) => Fn(() => {
    const out = vec4(base).toVar();
    If(U.amount.greaterThan(0), () => {
      const ray = wp.sub(cameraPosition).toVar(), far = length(ray).toVar(), rd = ray.div(max(far, 1e-4)).toVar();
      const eye = min(cameraPosition.y.sub(U.level), 0).toVar(), there = wp.y.sub(U.level).toVar();
      // only the part of the way that is in the water
      const wet = there.greaterThan(0).select(far.mul(eye.negate().div(max(there.sub(eye), 1e-4))), far).toVar();
      const seen = out.rgb.mul(exp(U.down.mul(min(there, 0)).sub(U.absorb.mul(wet)))).add(inscatter(eye, rd, wet));
      out.rgb.assign(mix(out.rgb, seen, U.amount));
    });
    return out;
  })();
  const fogNode = (base = output) => through(base, positionWorld);
  const backgroundNode = base => Fn(() => {
    const out = vec4(base).toVar();
    If(U.amount.greaterThan(0), () => {
      const rd = normalize(positionWorldDirection).toVar(), eye = min(cameraPosition.y.sub(U.level), 0).toVar();
      // looking down or along: as far as one can see; looking up: as far as the surface
      const far = rd.y.greaterThan(0).select(min(eye.negate().div(max(rd.y, 1e-4)), 600), float(600)).toVar();
      out.rgb.assign(mix(out.rgb, inscatter(eye, rd, far), U.amount));
    });
    return out;
  })();

  // ---- the surface from below
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true });
  material.colorNode = Fn(() => {
    const at = positionWorld.xz.toVar(), ray = positionWorld.sub(cameraPosition).toVar(), far = length(ray).toVar(), V = ray.div(max(far, 1e-4)).toVar();
    const slope = read(at.div(13)).gb.mul(2).sub(1)
      .add(read(at.yx.div(4.7).add(.2)).gb.mul(2).sub(1).mul(.7))
      .add(read(at.div(37).add(.6)).gb.mul(2).sub(1).mul(.8))
      .add(read(at.div(2.1).add(.35)).gb.mul(2).sub(1).mul(.45)).mul(TILT * .13).mul(U.waves).mul(smoothstep(60, 260, far).oneMinus()).toVar();
    const n = normalize(vec3(slope.x.negate(), -1, slope.y.negate())).toVar();
    const straight = V.dot(n.negate()).clamp(0, 1).toVar();
    // 1.33 squared: beyond this angle nothing gets through and the surface is a mirror
    const k = float(1).sub(float(1.769).mul(straight.mul(straight).oneMinus())).toVar();
    const open = smoothstep(0, .22, k);
    const out = refract(V, n, float(1.33)).toVar(), above = out.div(max(length(out), 1e-4)).toVar();
    const glance = pow(max(k, 0).sqrt().oneMinus(), 5);
    const sky = opts.skyAt ? opts.skyAt(above) : mix(U.horizon, U.sky, smoothstep(0, .8, above.y));
    const toSun = max(above.dot(U.sun), 0).toVar();
    const bright = vec3(sky).mul(slope.x.mul(1.4).sub(slope.y.mul(1.9)).add(1).clamp(.6, 1.8))
      .add(U.sunColor.mul(pow(toSun, 60).mul(1.3).add(pow(toSun, 500).mul(12))).mul(open)).mul(glance.oneMinus()).mul(U.light);
    const down = reflect(V, n).toVar();
    const mirror = inscatter(float(0), down, float(300)).mul(1.15);
    return mix(mirror, bright, open);
  })();
  material.opacityNode = U.amount;
  const geometry = new THREE.CircleGeometry(1, 48); geometry.rotateX(-Math.PI / 2);
  const object = new THREE.Mesh(geometry, material);
  object.visible = false; object.frustumCulled = false; object.renderOrder = -1;

  // ---- the net of light on things
  const caustics = () => Fn(() => {
    const out = vec3(1).toVar();
    If(U.amount.greaterThan(0), () => {
      const depth = U.level.sub(positionWorld.y).toVar();
      // where on the surface the light that lands here came through
      const q = positionWorld.xz.add(U.sun.xz.mul(max(depth, 0).div(max(U.sun.y, .25)))).toVar();
      const one = q.div(U.scale).toVar(), shift = vec2(.004, .0025);
      const fine = quality.fringe ? vec3(read(one.add(shift)).r, read(one).r, read(one.sub(shift)).r) : vec3(read(one).r);
      // a second, wider one over it, so the repeat does not show
      const wide = read(q.yx.div(U.scale.mul(2.1)).add(.37)).r;
      const net = min(fine.mul(wide.mul(2.2).add(.55)).mul(3.2), vec3(3));
      const how = U.strength.mul(U.amount).mul(exp(max(depth, 0).div(U.fade).negate())).mul(smoothstep(0, .2, depth)).mul(smoothstep(-.2, .7, normalWorld.y));
      out.assign(max(net.sub(.6).mul(how).add(1), vec3(0)));
    });
    return out;
  })();
  const lit = new WeakSet();
  const apply = m => {
    if (lit.has(m)) return m;   // a material shared by many things is handed in many times
    lit.add(m);
    const base = m.colorNode ?? materialColor;
    m.colorNode = vec4(base).mul(vec4(caustics(), 1)); m.needsUpdate = true;
    return m;
  };

  const hidden = (opts.hide || []).map(it => ({ it, was: true }));
  // a background of its own is one draw, so it is hung up only while the eye is under
  const backs = new Set();
  let waited = Infinity, under = false, clearFrom = null, renders = 0;
  const eye = new THREE.Vector3();
  const draw = renderer => {
    const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel(), mrt = renderer.getMRT?.() ?? null;
    renderer.setMRT?.(null); renderer.setRenderTarget(picture); quad.render(renderer); renderer.setRenderTarget(target, face, mip); renderer.setMRT?.(mrt);
    renders++;
  };
  const update = (renderer, camera, dt = 0) => {
    camera.getWorldPosition(eye);
    const amount = smooth01((o.level - eye.y) / Math.max(1e-4, o.band));
    U.amount.value = amount;
    if (clearFrom) renderer.getClearColor(clearFrom);
    if (amount > 0 !== under) {
      under = amount > 0;
      for (const h of hidden) if (under) { h.was = h.it.visible; h.it.visible = false; } else h.it.visible = h.was;
      for (const b of backs) b.scene.backgroundNode = under ? b.wet : b.dry;
      if (under) waited = Infinity;
    }
    object.visible = under;
    if (!under) return 0;
    object.position.set(eye.x, o.level, eye.z); object.scale.set(o.radius, 1, o.radius);
    U.time.value = (U.time.value + dt * o.causticSpeed) % LOOP; waited += dt;
    if (waited >= 1 / quality.hz - 1e-6) { waited = 0; draw(renderer); }
    return amount;
  };

  const attach = scene => {
    const before = scene.fogNode;
    let fogBase = scene.fogNode || undefined;
    if (!fogBase && scene.fog) {
      const f = scene.fog, live = (name, type) => TSL.reference(name, type, f);
      fogBase = TSL.fog(live('color', 'color'), f.isFogExp2 ? TSL.densityFogFactor(live('density', 'float')) : TSL.rangeFogFactor(live('near', 'float'), live('far', 'float')));
    }
    scene.fogNode = fogNode(fogBase);
    const b = scene.background, dry = scene.backgroundNode;
    let wet = null;
    if (dry) wet = backgroundNode(dry);
    else if (b?.isColor) wet = backgroundNode(TSL.reference('background', 'color', scene));
    else if (!b) { clearFrom = U.back.value; wet = backgroundNode(U.back); }
    else console.warn('partmoor underwaterview: scene.background is a picture, left as it is; give scene.backgroundNode, or wrap it with backgroundNode()');
    const back = wet && { scene, wet, dry };
    if (back) { backs.add(back); if (under) scene.backgroundNode = wet; }
    return () => { scene.fogNode = before; if (back) { backs.delete(back); scene.backgroundNode = dry; } clearFrom = null; };
  };

  return {
    object, uniforms: U, picture, attach, fogNode, backgroundNode, apply, caustics, update, set,
    get renders() { return renders; },
    dispose() { picture.dispose(); painter.dispose(); material.dispose(); geometry.dispose(); },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { UNDERWATER_VIEW_DEFAULTS, UNDERWATER_VIEW_QUALITY, createUnderwaterView });
P.parts.underwaterview = '0.54.0';
})();
