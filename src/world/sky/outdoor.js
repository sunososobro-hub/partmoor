/* Outdoor light for three.js games drawn with WebGPURenderer (r188 or newer; it falls back to WebGL 2 by itself): what `light` does for the
 * older renderer, and more. Shadows are filled by the sky above and by the sunlit ground below, so they are neither grey nor black; the air
 * is clear nearby, turns blue with distance, glows towards the sun and lies thicker in the valleys; film colour on top.
 * three.js is not imported: the game hands over `THREE` (three/webgpu) and `TSL` (three/tsl). All colours are linear light, not sRGB.
 *
 *   const light = createOutdoorLight(THREE, TSL, { sun });      // sun: the game's own DirectionalLight, with its own shadows
 *   scene.add(light.fill); scene.backgroundNode = light.skyNode; scene.fogNode = light.airNode; light.filmColor(renderer);
 *   every frame: light.apply({ toSun, ground }); sun.position.copy(sun.target.position).addScaledVector(light.toLight, 1000);
 */
import { clamp01, smoothBetween as smoothUp, smoothCurve } from '../../base/math.js';

/** One row per height of the sun in degrees, highest first; everything between two rows is blended. A game can bring its own.
 *  zenith, horizon: the sky away from the sun. glow: what the sun adds to the sky and the air around it. sun: its light on a surface that
 *  faces it. fill: light that is in every shadow without coming from the drawn sky (a night one can play in). air: haze per metre.
 *  mist: haze per metre at the ground, on top of that. */
export const OUTDOOR_KEYS = [
  { el: 45, zenith: [.07, .18, .46], horizon: [.38, .53, .7], glow: [.12, .1, .08], sun: [5.4, 5, 4.45], fill: [.55, .49, .42], air: 1 / 7500, mist: 0, exposure: .95 },
  { el: 20, zenith: [.08, .185, .43], horizon: [.42, .52, .63], glow: [.36, .28, .17], sun: [5.3, 4.5, 3.4], fill: [.42, .38, .33], air: 1 / 7500, mist: 1 / 16000, exposure: 1.05 },
  { el: 8, zenith: [.095, .175, .35], horizon: [.42, .425, .47], glow: [.75, .45, .19], sun: [5, 3.3, 1.8], fill: [.24, .22, .22], air: 1 / 7000, mist: 1 / 5000, exposure: 1.3 },
  { el: 2, zenith: [.08, .125, .235], horizon: [.29, .265, .31], glow: [.85, .36, .1], sun: [3, 1.35, .5], fill: [.2, .19, .22], air: 1 / 7000, mist: 1 / 4000, exposure: 1.6 },
  { el: -3, zenith: [.04, .062, .135], horizon: [.125, .115, .165], glow: [.32, .11, .04], sun: [0, 0, 0], fill: [.2, .22, .3], air: 1 / 7000, mist: 1 / 4000, exposure: 1.7 },
  { el: -8, zenith: [.009, .016, .045], horizon: [.024, .031, .06], glow: [.02, .011, .009], sun: [0, 0, 0], fill: [.21, .28, .44], air: 1 / 7000, mist: 1 / 5000, exposure: 1.6 },
  { el: -14, zenith: [.003, .007, .02], horizon: [.01, .017, .036], glow: [0, 0, 0], sun: [0, 0, 0], fill: [.21, .29, .46], air: 1 / 7000, mist: 1 / 5000, exposure: 1.6 },
];
export const OUTDOOR_DEFAULTS = {
  keys: OUTDOOR_KEYS,
  albedo: [.29, .25, .185],    // colour of the ground around, for the light it throws back up
  lit: .55,                    // how much of that ground lies in the sun
  moon: [.46, .62, .98],        // moonlight on a surface that faces it: made up, so that one can see where one walks
  moonFrom: [-4, -9],          // height of the sun where the moon starts to light and where it does fully
  moonDir: [.38, .72, .58],    // used while the real moon is down or not given
  clear: 100,                  // metres without any haze
  layered: false,              // true: `uniforms.reach`, metres, 0 = as always. The haze comes as fast as ever nearby and gets hardly any thicker beyond that: hills one behind
                               // the other are paler step by step, and a mountain at the horizon is still there
  mistHeight: 90,              // metres above the ground around the camera where only a third of the mist is left
  blue: .6,                    // how blue shadows are, 1 = as the bare sky
  stars: 1,
  nightFill: 1,                // optional extra light on things at night, not on the sky (0..3, 1 leaves the picture alone)
  film: { saturation: 1.04, curve: .2, shadows: [.985, .995, 1.03], highlights: [1.03, 1, .965] },
  overcast: null,              // a white, bright grey day on top of `clouds`: see OVERCAST_DEFAULTS. null: none
};

/** `overcast` (createOutdoorLight, outdoorMoment, apply): on top of what `clouds` does by itself, the sky gets whiter and brighter and the light from all
 *  around and the exposure can be held down. The light the ground throws back stays as it is. As they stand here the numbers change nothing: a game brings its own. */
export const OVERCAST_DEFAULTS = {
  clouds: 1,                   // from so many clouds on all of it is there, with fewer in proportion (0: with any cloud at all)
  sky: 1,                      // times how bright the sky is, overhead and at the horizon
  rainSky: null,               // the same in the heaviest rain (`rain` 1; wet things mirror the sky). null: as `sky`
  grey: 0,                     // share of the sky's colour that goes, 0..1
  fill: 1,                     // times the light in the shadows that does not come from the sky
  exposure: 1,                 // times the exposure of the moment
  day: [-6, 4],                // height of the sun in degrees where it starts to come and where it is all there; below, the night stays as it is
};

export const CONTACT_DEFAULTS = {
  radius: [1, 5], spread: .02,   // metres around a corner that get darker: this share of the distance, within these limits
  strength: 1.6, samples: 12,
  onSun: .3,                      // how much of it is seen where the sun shines straight on
  fade: [180, 320],               // metres from the camera
  glare: .1,
  beams: .4, beamReach: 260, beamSteps: 14,   // light between the shadows in the air: strength, metres, looks along the way
  bounce: 1, bounceReach: 5,                 // shade next to sunlit ground is lighter and warmer than deep shade: strength, metres
};

/** `bounceAlways`: what the ground throws back is part of every picture, see `light.finish` */
const BOUNCE_ALWAYS_DEFAULTS = {
  strength: CONTACT_DEFAULTS.bounce, fade: CONTACT_DEFAULTS.fade,   // as in the full picture
  wall: .65,                      // how much sunlit ground a wall in the sun has before it, 1 = as much as open ground
  away: .5,                       // the same for what faces away from the sun
  shade: [.3, .75],               // the same for ground in the shade, under a clear and under a pale sky. Looking around finds the sunlit ground beside a small shade;
                                  // without that the shade of every tree would be a hard blue patch on a day that hardly has any
  clouds: [.86, .96],             // under so many clouds it goes, and is gone
};

const lerp = (a, b, k) => a + (b - a) * k;
const luminance = c => c[0] * .2126 + c[1] * .7152 + c[2] * .0722;

// Deterministic seamless cloud density, baked once. The sky samples it, rather than
// running six octaves of noise per pixel or drawing another full-screen pass.
function cloudDensityTexture(THREE) {
  const size = 256, data = new Uint8Array(size * size);
  const grid = (x, y, n) => {
    let h = Math.imul(x & (n - 1), 0x1f123bb5) ^ Math.imul(y & (n - 1), 0x5f356495) ^ Math.imul(n, 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const noise = (x, y, n) => {
    x *= n; y *= n;
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = smoothCurve(u), b = smoothCurve(v);
    return lerp(lerp(grid(i, j, n), grid(i + 1, j, n), a), lerp(grid(i, j + 1, n), grid(i + 1, j + 1, n), a), b);
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let sum = 0, weight = 0, a = 1;
    for (let n = 4; n <= 128; n *= 2, a *= .56) { sum += a * noise(x / size, y / size, n); weight += a; }
    data[y * size + x] = Math.round(clamp01((sum / weight - .5) * 1.5 + .5) * 255);
  }
  const map = new THREE.DataTexture(data, size, size, THREE.RedFormat);
  map.name = 'Outdoor / cloud density'; map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

function whiten(m, el, clouds, rain, given) {
  const W = { ...OVERCAST_DEFAULTS, ...given }, share = smoothUp(W.day[0], W.day[1], el) * clamp01(clouds / Math.max(1e-6, W.clouds));
  const bright = lerp(1, lerp(W.sky, W.rainSky ?? W.sky, clamp01(rain)), share), grey = W.grey * share;
  for (const n of ['zenith', 'horizon']) { const l = luminance(m[n]); m[n] = m[n].map(v => lerp(v, l, grey) * bright); }
  m.fill = m.fill.map(v => v * lerp(1, W.fill, share)); m.exposure *= lerp(1, W.exposure, share);
}

/** The numbers of one moment, without three.js: `el` height of the sun in degrees, `clouds` 0 clear to 1 overcast,
 * `mist` times the usual mist, `nightFill` (0..3) times the shadow fill at full night, 1 leaves it unchanged,
 * `overcast` (OVERCAST_DEFAULTS) a whiter grey day, `rain` 0..1 for its `rainSky`. */
export function outdoorMoment(el, { clouds = 0, mist = 1, rain = 0, ...opts } = {}) {
  const o = { ...OUTDOOR_DEFAULTS, ...opts }, { keys } = o; let i = 0; while (i < keys.length - 2 && el < keys[i + 1].el) i++;
  const A = keys[i], B = keys[i + 1], k = clamp01((A.el - el) / (A.el - B.el)), mix = n => Array.isArray(A[n]) ? A[n].map((a, j) => lerp(a, B[n][j], k)) : lerp(A[n], B[n], k);
  const m = Object.fromEntries(['zenith', 'horizon', 'glow', 'sun', 'fill', 'air', 'mist', 'exposure'].map(n => [n, mix(n)]));
  const high = Math.max(0, Math.sin(el * Math.PI / 180)), open = j => Math.PI * (.45 * m.horizon[j] + .55 * m.zenith[j]);
  if (clouds > 0) {   // the sun's light spreads over the whole sky, brightest overhead
    const grey = (luminance(m.sun) * high * .4 + luminance([0, 1, 2].map(open))) / Math.PI * .8, tint = [.95, 1, 1.06];
    m.zenith = m.zenith.map((v, j) => lerp(v, grey * 1.12 * tint[j], clouds)); m.horizon = m.horizon.map((v, j) => lerp(v, grey * .84 * tint[j], clouds));
    m.glow = m.glow.map(v => v * (1 - clouds)); m.sun = m.sun.map(v => v * (1 - .96 * clouds)); m.fill = m.fill.map((v, j) => lerp(v, luminance(m.fill) * lerp(1, [.86, 1, 1.35][j], smoothUp(2, -8, el)), clouds)); m.air *= 1 + clouds; m.mist = lerp(m.mist, Math.max(m.mist, 1 / 6000), clouds);
  }
  m.mist *= mist; m.clouds = clouds;
  m.moon = smoothUp(o.moonFrom[0], o.moonFrom[1], el) * (1 - .75 * clouds);
  m.night = smoothUp(0, -10, el);
  // Keep exposure, stars, sky, fog and the direct moonlight untouched. Only the diffuse
  // light already sent to surfaces changes; no extra shader or render pass is needed.
  const nightFill = Number.isFinite(o.nightFill) ? Math.max(0, Math.min(3, o.nightFill)) : 1;
  if (nightFill !== 1 && m.night > 0) m.fill = m.fill.map(v => v * lerp(1, nightFill, m.night));
  // What the ground sends back: sun and sky on it, times its colour
  m.ground = o.albedo.map((a, j) => a * ((m.sun[j] * high + o.moon[j] * m.moon * .7) * o.lit + open(j) + m.fill[j]) / Math.PI);
  if (o.overcast) whiten(m, el, clouds, rain, o.overcast);
  return m;
}

/**
 * @param {object} o  sun (DirectionalLight, its colour and strength are set here; the game places it along `toLight`), and any of OUTDOOR_DEFAULTS
 * @returns fill (a light: add it to the scene, instead of any ambient or hemisphere light), skyNode, airNode (for scene.backgroundNode and
 *   scene.fogNode), filmColor(renderer), apply({toSun, toMoon, ground, clouds, mist, fillPower, nightFill, overcast, rain}), toLight, moment, uniforms, skyAt(direction)
 */
export function createOutdoorLight(THREE, TSL, { sun, ...opts } = {}) {
  const o = { ...OUTDOOR_DEFAULTS, ...opts, film: { ...OUTDOOR_DEFAULTS.film, ...opts.film } };
  const { renderGroup, vec3, vec4, float, mix, smoothstep, pow, exp, floor, max, normalize, hash, property, Fn, positionWorld, positionWorldDirection, cameraPosition, normalWorld, output, diffuseColor, PI } = TSL;
  // One buffer for the whole picture, written once: three.js does not look for changes in the others of a plain material
  const uniform = v => TSL.uniform(v).setGroup(renderGroup), color = () => uniform(new THREE.Color()), U = {
    zenith: color(), horizon: color(), glow: color(), ground: color(), fill: color(), disc: color(), moonDisc: color(),
    toSun: uniform(new THREE.Vector3(0, 1, 0)), toMoon: uniform(new THREE.Vector3(...o.moonDir).normalize()),
    fillPower: uniform(1), beams: uniform(0), air: uniform(0), mist: uniform(0), base: uniform(0), stars: uniform(0), night: uniform(0), share: uniform(0),
    ...(o.layered ? { reach: uniform(0) } : {}),
  };
  // In the shade of sunlit ground light is warmer, in deep shade colder. Under a pale sky all of the ground counts as shade: it is the colour of the
  // whole picture, and one drawn without this step is darker and blue
  const Sunny = [1.42, 1.24, .98], thrownBack = (sunny, strength) => mix(vec3(1), mix(vec3(.94, .95, .97), vec3(...Sunny), sunny), float(strength));
  const always = opts.bounceAlways ? { ...BOUNCE_ALWAYS_DEFAULTS, ...(opts.bounceAlways === true ? {} : opts.bounceAlways) } : null;
  // thrown: how much of it there is under these clouds; plain: 1 while the materials do it themselves, 0 while `finish` does it with the shadow maps;
  // bounced: what it makes of something in the open, for materials without airNode to multiply their colour by. 1, 1, 1 while `finish` does it
  if (always) Object.assign(U, { thrown: uniform(1), plain: uniform(1), sunLight: uniform(1), toLight: uniform(new THREE.Vector3(0, 1, 0)), shade: uniform(0), bounced: color() });
  const lum = c => vec3(c).dot(vec3(.2126, .7152, .0722));
  // Light that did not come straight from the sun, of the surface being drawn; airNode turns it into a share
  const ambient = property('vec3', 'pmAmbient');

  /** The sky without sun, moon and stars. The horizon goes on below, there the air is thickest */
  const skyAt = d => {
    const up = d.y.max(0), away = exp(up.mul(-4.5)), toward = d.dot(U.toSun).max(0), side = normalize(vec3(d.x, 0, d.z).add(1e-5)).dot(normalize(vec3(U.toSun.x, 0, U.toSun.z).add(1e-5))).mul(.5).add(.5);
    return mix(U.zenith, U.horizon, away).add(U.glow.mul(pow(toward, 6).mul(.5).add(pow(toward, 60).mul(.6)).mul(away.mul(.75).add(.25)).add(side.mul(side).mul(exp(up.mul(-8))).mul(.4))));
  };
  // The opt-in layer is only in the visible sky, never in skyAt (used by every
  // lit surface and the fog). Existing callers get exactly the original shader.
  const cloudLayer = opts.cloudLayer, cloudMap = cloudLayer && (cloudLayer.strength ?? 1) > 0 ? cloudDensityTexture(THREE) : null;
  const cloudCover = cloudMap ? uniform(0) : null;
  const skyNode = Fn(() => {
    const d = normalize(positionWorldDirection).toVar(), s = d.dot(U.toSun), m = d.dot(U.toMoon), c = skyAt(d).toVar();
    c.addAssign(U.disc.mul(smoothstep(.99992, .99997, s).add(pow(s.max(0), 1500).mul(.04))));
    c.addAssign(U.moonDisc.mul(smoothstep(.99982, .99988, m).add(pow(m.max(0), 300).mul(.035))));
    if (opts.naturalStars === true) {
      TSL.If(U.stars.greaterThan(0), () => {
        // Octahedral hemisphere coordinates, with a stable irregular star within each occupied cell.
        // A circular PSF and derivative-sized footprint replace the old bright voxel edges.
        const p = d.xz.div(d.abs().dot(vec3(1)).max(1e-4)).mul(320).toVar();
        const cell = floor(p).toVar(), seed = cell.add(512).dot(TSL.vec2(1, 1024)).toVar();
        const h = hash(seed).toVar(), bright = h.sub(.992).div(.008).clamp(0, 1).toVar();
        const centre = TSL.vec2(hash(seed.add(1031)), hash(seed.add(2053))).mul(.32).add(.34);
        const radius = bright.mul(.10).add(.14).toVar();
        const pixel = TSL.fwidth(p.x).max(TSL.fwidth(p.y)).toVar();
        const footprint = radius.max(pixel.mul(.65)).min(.33).toVar();
        const shape = smoothstep(footprint.mul(.2), footprint, p.sub(cell).sub(centre).length()).oneMinus();
        // Conserve the light of a subpixel star rather than growing a glaring disk on phones.
        const flux = radius.div(footprint).pow(2).mul(bright.pow(2).mul(.26).add(bright.mul(.035)));
        const tint = mix(vec3(1, .88, .78), vec3(.78, .88, 1), hash(seed.add(3079)));
        c.addAssign(tint.mul(U.stars.mul(flux).mul(shape).mul(smoothstep(.02, .3, d.y))));
      });
    } else {
      const cell = floor(d.mul(420)), h = hash(cell.dot(vec3(1, 157, 113)).add(40000));
      c.addAssign(vec3(.8, .87, 1).mul(U.stars.mul(smoothstep(.9985, 1, h)).mul(smoothstep(.02, .3, d.y))));
    }
    if (cloudMap) {
      const scale = cloudLayer.scale ?? .24, strength = clamp01(cloudLayer.strength ?? 1);
      // Project onto a distant horizontal layer: clouds flatten towards the horizon.
      const uv = d.xz.div(d.y.max(.06)).mul(scale).add(TSL.vec2(.37, .61)).toVar();
      const density = TSL.texture(cloudMap, uv).r.toVar();
      const facing = TSL.texture(cloudMap, uv.add(U.toSun.xz.mul(.025))).r;
      const edge = density.sub(facing).mul(4).clamp(0, 1);
      const threshold = mix(.72, .19, cloudCover).toVar();
      const opacity = smoothstep(threshold, threshold.add(.14), density).mul(smoothstep(.04, .16, d.y)).mul(smoothstep(0, .12, cloudCover)).mul(strength);
      // Thick interiors scatter less light; the edge facing the sun glows. Use
      // the current sky and glow colours so dusk is warm and night stays dark.
      const thick = smoothstep(threshold, threshold.add(.28), density);
      const base = lum(U.horizon).mul(mix(1.55, .72, thick));
      const silver = edge.mul(U.night.oneMinus()).mul(cloudCover.oneMinus()).mul(.9);
      const cloud = vec3(base).add(vec3(lum(U.zenith)).mul(silver)).add(U.glow.mul(s.max(0).mul(.6).add(edge.mul(.8))));
      c.assign(mix(c, cloud, opacity.clamp(0, 1)));
    }
    return vec4(c, 0);
  })();

  /** Light through `metres` of air from the camera to a place: x, y, z what is left of it */
  const airTo = (place, eye) => {
    const v = place.sub(eye), far = v.length().toVar(), way = far.sub(o.clear).max(0), d = o.layered ? U.reach.greaterThan(0).select(float(1).sub(exp(way.div(U.reach.max(1)).negate())).mul(U.reach), way) : way, e = y => exp(max(y.sub(U.base).div(o.mistHeight), -1).negate());
    const k = v.y.div(o.mistHeight), thin = k.abs().lessThan(.01).select(e(eye.y), e(eye.y).sub(e(place.y)).div(k.abs().lessThan(.01).select(1, k)));
    return { far, dir: v.div(far.max(1e-3)), left: exp(vec3(.72, .95, 1.35).mul(U.air).add(U.mist.mul(thin)).mul(d).negate()).toVar() };
  };
  const airNode = Fn((_, builder) => {
    const { dir, left } = airTo(positionWorld, cameraPosition), air = skyAt(normalize(vec3(dir.x, dir.y.clamp(.015, .2), dir.z)));
    const c = output.rgb.mul(left).add(air.mul(left.oneMinus())).toVar();
    const throwBack = (share, sunny) => c.mulAssign(mix(vec3(1), thrownBack(sunny, always.strength), share.mul(share).mul(smoothstep(always.fade[0], always.fade[1], TSL.positionView.z.negate()).oneMinus()).mul(U.night.oneMinus()).mul(U.thrown).mul(U.plain)));
    if (builder.material.transparent) { if (always) throwBack(float(1), float(1)); return vec4(c, output.a); }
    if (!builder.material.lights) { if (always) throwBack(float(1), float(1)); return vec4(c, 1); }
    // Opaque things do not use their alpha: it says how much of the colour is light from all around, for what darkens corners afterwards
    const share = lum(ambient.mul(diffuseColor.rgb)).div(PI).mul(left.y).div(lum(c).max(1e-4)).clamp(0, 1);
    if (!always) return vec4(c, mix(1, share, U.share));
    const part = share.toVar(), direct = builder.pmDirect;
    // Without looking around: whether the sun is on this very place says whether it is on the ground beside it
    const facing = normalWorld.dot(U.toLight).toVar(), full = lum(diffuseColor.rgb).mul(U.sunLight).mul(facing.max(.05)).div(PI);
    const sunny = direct ? lum(direct).div(full.max(1e-5)).clamp(0, 1) : float(1);
    throwBack(part, mix(always.away, mix(U.shade, 1, sunny).mul(mix(always.wall, 1, normalWorld.y.clamp(0, 1))), smoothstep(0, .2, facing)));
    return vec4(c, mix(1, part, U.share));
  })();

  class FillLight extends THREE.Light { constructor() { super(); this.type = 'OutdoorFill'; this.isOutdoorFill = true; } }
  class FillNode extends THREE.AnalyticLightNode {
    static get type() { return 'OutdoorFillNode'; }
    setup(builder) {
      const n = normalWorld, up = n.y.mul(.5).add(.5), sideways = n.dot(normalize(vec3(U.toSun.x, .25, U.toSun.z))).mul(.5).add(.5);
      // what lies around takes the blue out of the sky's light: half in the shade is not under a blue lamp
      const blue = mix(U.horizon, U.zenith, up.mul(.6)), sky = mix(vec3(lum(blue)).mul(vec3(1.03, 1, .95)), blue, o.blue).mul(up).add(U.glow.mul(sideways.mul(sideways)).mul(.22));
      const all = sky.add(U.ground.mul(up.oneMinus())).mul(PI).add(U.fill.mul(up.mul(.5).add(.5))).mul(U.fillPower).toVar();
      if (always) builder.pmDirect = builder.context.reflectedLight?.directDiffuse;   // the sun's share of this surface, for airNode
      ambient.assign(all); builder.context.irradiance.addAssign(all);
      builder.context.lightingModel.indirectRadiance((d, rough) => mix(U.ground, skyAt(normalize(vec3(d.x, d.y.max(0), d.z))), smoothstep(float(rough).add(.02).negate(), float(rough).add(.02), d.y)).mul(U.fillPower), builder);
    }
  }
  FillLight.registerNode(FillNode);

  const set = (u, a, k = 1) => u.value.setRGB(a[0] * k, a[1] * k, a[2] * k), real = new THREE.Vector3();
  // Anew for every picture: the game may have changed its sun since `apply`
  const plainly = is => {
    if (sun) U.sunLight.value = luminance(sun.color.toArray()) * sun.intensity;
    U.plain.value = is ? 1 : 0; U.bounced.value.setRGB(...Sunny.map(v => lerp(1, v, always.strength * U.thrown.value * (1 - U.night.value) * U.plain.value)));
  };
  const light = {
    fill: new FillLight(), skyNode, airNode, skyAt, airTo, uniforms: U, moment: null,
    ...(cloudMap ? { cloudLayerTexture: cloudMap } : {}),
    /** unit vector to the sun, at night to the moon: where the game puts its DirectionalLight */
    toLight: new THREE.Vector3(0, 1, 0),
    /** Film colour as the renderer's tone mapping: a soft shoulder that keeps the colours of daylight, and a light grade. */
    filmColor(renderer) {
      const g = o.film, tone = (color, exposure) => Fn(([color, exposure]) => {
        const x = color.mul(exposure).toVar(), L = lum(x).max(1e-5).toVar(), curve = v => v.mul(v.mul(2.51).add(.03)).div(v.mul(v.mul(2.43).add(.59)).add(.14));
        const M = curve(L).toVar(), c = mix(x.mul(M.div(L)), curve(x), smoothstep(.55, 1, M)).clamp(0, 1).toVar(), l = lum(c).toVar();
        c.assign(mix(vec3(l), c, g.saturation)); c.assign(mix(c, c.mul(c).mul(c.mul(-2).add(3)), U.night.oneMinus().mul(g.curve)));
        return c.mul(mix(vec3(...g.shadows), vec3(...g.highlights), smoothstep(.08, .65, l))).clamp(0, 1);
      })(color, exposure);
      renderer.library.addToneMapping(tone, THREE.CustomToneMapping); renderer.toneMapping = THREE.CustomToneMapping; light.renderer = renderer;
    },
    /** toSun, toMoon: vectors to them (any length). ground: height of the land around the camera, where the mist lies.
     *  fillPower: times all light that does not come straight from the sun or moon; the sky one sees stays as it is.
     *  nightFill: override the night-only shadow fill multiplier for this frame.
     *  overcast: override the option of the same name for this frame (a game that reads its numbers late); rain: 0..1, for its `rainSky`. */
    apply({ toSun, toMoon, ground = 0, clouds = 0, mist = 1, fillPower = 1, nightFill = o.nightFill, overcast = o.overcast, rain = 0 }) {
      real.copy(toSun).normalize(); const el = Math.asin(Math.max(-1, Math.min(1, real.y))) * 180 / Math.PI, m = light.moment = outdoorMoment(el, { ...o, clouds, mist, nightFill, overcast, rain });
      U.toSun.value.copy(real); if (toMoon && toMoon.y > .25 * toMoon.length()) U.toMoon.value.copy(toMoon).normalize(); else U.toMoon.value.set(...o.moonDir).normalize();
      for (const n of ['zenith', 'horizon', 'glow', 'ground', 'fill']) set(U[n], m[n]);
      if (cloudCover) cloudCover.value = clamp01(clouds);
      const open = 1 - clouds; set(U.disc, m.sun, 6 * open * smoothUp(-1.5, .5, el)); set(U.moonDisc, [.85, .9, 1], 1.4 * open * smoothUp(2, -8, el));
      U.beams.value = m.beams = smoothUp(-1, 3, el) * smoothUp(26, 11, el) * open; U.fillPower.value = fillPower; U.air.value = m.air; U.mist.value = m.mist; U.base.value = ground; U.stars.value = o.stars * .9 * open * smoothUp(-7, -14, el); U.night.value = m.night;
      const isNight = el < o.moonFrom[0]; light.toLight.copy(isNight ? U.toMoon.value : real); light.toLight.y = Math.max(.04, light.toLight.y); light.toLight.normalize();
      if (sun) { sun.intensity = 1; isNight ? sun.color.setRGB(...o.moon.map(v => v * m.moon)) : sun.color.setRGB(...m.sun.map(v => v * smoothUp(-2.5, 0, el))); }
      if (light.renderer) light.renderer.toneMappingExposure = m.exposure;
      if (always) { U.toLight.value.copy(light.toLight); U.thrown.value = 1 - smoothUp(always.clouds[0], always.clouds[1], clouds); U.shade.value = lerp(...always.shade, clamp01(clouds / .85)); plainly(true); }
      return m;
    },
  };
  /**
   * The town first goes into a picture of its own; corners, what touches the ground, beams of light and glare are added on the way to the
   * screen. One extra full-screen draw, plus those of the steps that are on. Without it (weak phones) render the scene as usual.
   * @param {object} p  scene, camera, renderer; ao (three/addons/tsl/display/GTAONode.js), bloom (…/BloomNode.js): leave out what is not wanted;
   *   shadows: () => the LightShadows of the sun, nearest first (one, or those of a cascade), for beams and bounce
   *   With `bounceAlways` (createOutdoorLight) a picture without the step `bounce` still has its colours: the materials do it, roughly, whenever this does not.
   *   contact: { quality: 'mobile' } opts into a narrower four-tap depth-aware reconstruction; the default is unchanged.
   * @returns set({contact, glare, beams, bounce}) switches steps on or off (glare and beams are drawn only while the sun is low), render() draws instead of renderer.render(scene, camera), dispose()
   */
  light.finish = ({ renderer, scene, camera, ao, bloom, shadows = () => [], samples = 4, contact: C = {} }) => {
    const c = { ...CONTACT_DEFAULTS, ...C }, { texture, screenUV, textureSize, vec2 } = TSL, size = new THREE.Vector2();
    const depthMap = new THREE.DepthTexture(1, 1, THREE.FloatType), target = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, samples, depthTexture: depthMap });
    target.texture.name = 'Outdoor / town'; const near = uniform(1), far = uniform(1), on = { contact: !!ao, glare: !!bloom, beams: true, bounce: true }, quads = new Map(), quad = new THREE.QuadMesh(); let seen = '';
    const back = renderer.reversedDepthBuffer, metres = d => near.mul(far).div(back ? near.add(d.mul(far.sub(near))) : far.sub(d.mul(far.sub(near))));
    const color = texture(target.texture), depth = texture(depthMap), lens = uniform(new THREE.Vector2()), eye = uniform(camera.matrixWorld);
    // Half the size or less, with noise in it: take the 4 x 4 around, the nearest most, but only what lies as far away as this place
    const gather = (map, at, z) => {
      const texel = vec2(1).div(vec2(textureSize(map, 0))).toVar(), start = floor(at.div(texel).sub(.5)).sub(1).add(.5).toVar(), sum = map.sample(at).mul(1e-3).toVar(), weight = float(1e-3).toVar();
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const p = start.add(vec2(i, j)).mul(texel).toVar(), q = vec2(1).sub(p.sub(at).div(texel).abs().div(2.5)).max(0);
        const w = exp(metres(depth.sample(p).r).sub(z).abs().div(z.mul(.012).add(.03)).negate()).mul(q.x).mul(q.y).toVar();
        sum.addAssign(map.sample(p).mul(w)); weight.addAssign(w);
      }
      return sum.div(weight).toVar();
    };
    // Mobile contact only: use the four surrounding AO texel centres rather than the wide 4 x 4 filter.
    // Keep the depth comparison so a wall does not smear its AO onto a distant surface. If none of
    // the taps represent this surface, prefer no AO to a dark halo. No extra target or draw is needed.
    const gatherContactMobile = (map, at, z) => {
      const texel = vec2(1).div(vec2(textureSize(map, 0))).toVar(), start = floor(at.div(texel).sub(.5)).add(.5).toVar();
      const sum = float(1e-3).toVar(), weight = float(1e-3).toVar();
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        const p = start.add(vec2(i, j)).mul(texel).toVar(), q = vec2(1).sub(p.sub(at).div(texel).abs()).max(0);
        const w = exp(metres(depth.sample(p).r).sub(z).abs().div(z.mul(.012).add(.03)).negate()).mul(q.x).mul(q.y).toVar();
        sum.addAssign(map.sample(p).r.mul(w)); weight.addAssign(w);
      }
      return sum.div(weight).toVar();
    };
    const toPlace = at => vec3(at.x.mul(2).sub(1).mul(lens.x), at.y.mul(-2).add(1).mul(lens.y), -1), toWorld = (v, w) => eye.mul(vec4(v, w)).xyz;
    // 1 where the sun reaches a place in the air, 0 in the shadow
    const sunReaches = (place, list) => {
      let lit = float(1);
      for (const s of [...list].reverse()) {
        const c = uniform(s.matrix).mul(vec4(place, 1)).toVar(), p = c.xyz.div(c.w).toVar(), inside = p.x.min(p.y).min(p.x.oneMinus()).min(p.y.oneMinus()).greaterThan(.01);
        lit = inside.select(texture(s.map.depthTexture, vec2(p.x, p.y.oneMinus())).compare(p.z.add(back ? 2e-4 : -2e-4)), lit);
      }
      return lit;
    };
    /** x: how much of the way to a place lies in the sun (the haze is there already: a little more in the open, less behind a house), times how much one sees of it; y: how much sun there is around the place */
    const lookAtShadows = (list, want) => Fn(() => {
      const at = TSL.uv(), z = metres(depth.sample(at).r).toVar(), ray = toPlace(at).toVar(), noise = TSL.interleavedGradientNoise(TSL.screenCoordinate).toVar(), out = vec4(0, .5, 0, 1).toVar();
      if (want.beams) {
        const v = toWorld(ray, 0).toVar(), long = v.length(), way = z.mul(long).min(c.beamReach).toVar(), d = v.div(long), sum = float(0).toVar();
        for (let i = 0; i < c.beamSteps; i++) sum.addAssign(sunReaches(cameraPosition.add(d.mul(way.mul(noise.add(i).div(c.beamSteps)))), list));
        out.x.assign(sum.div(c.beamSteps).sub(.7).mul(way.div(c.beamReach)).mul(pow(d.dot(U.toSun).mul(.5).add(.5), 5)));
      }
      if (want.bounce) {
        const t = vec2(2).div(vec2(textureSize(depth, 0))).toVar(), near = (x, y) => { const p = at.add(t.mul(vec2(x, y))); return toPlace(p).mul(metres(depth.sample(p).r)); }, here = ray.mul(z).toVar();
        const side = (x, y) => { const a = near(x, y).sub(here).toVar(), b = here.sub(near(-x, -y)).toVar(); return a.z.abs().lessThan(b.z.abs()).select(a, b); };
        const n = normalize(toWorld(TSL.cross(side(0, 1), side(1, 0)).add(vec3(0, 0, 1e-7)), 0)).toVar(), place = toWorld(here, 1).toVar(), along = normalize(TSL.cross(n, vec3(.31, .17, .93))).toVar(), across = TSL.cross(n, along).toVar(), sum = float(0).toVar();
        for (let i = 0; i < 8; i++) { const a = noise.add(i * .382).mul(6.283), r = (i + .7) / 7.7 * c.bounceReach; sum.addAssign(sunReaches(place.add(n.mul(r * .7)).add(along.mul(TSL.cos(a)).add(across.mul(TSL.sin(a))).mul(r)), list)); }
        out.y.assign(sum.div(8));
      }
      return out;
    })();
    const build = (on, list) => {
      const steps = [], material = new THREE.NodeMaterial(); let shade = null, glare = null, looks = null;
      if (on.beams || on.bounce) { looks = TSL.rtt(lookAtShadows(list, on), null, null, { resolutionScale: on.bounce ? .5 : .25, depthBuffer: false }); steps.push(looks); }
      if (on.contact) {
        shade = ao(depth, null, camera); shade.resolutionScale = .5; shade.samples.value = c.samples; steps.push(shade);
        const here = metres(depth.sample(TSL.uv()).r); shade.radius = here.mul(c.spread).clamp(c.radius[0], c.radius[1]).toVar(); shade.thickness = shade.radius.mul(1.5);
      }
      if (on.glare) { glare = bloom(color, c.glare, .5, 1.6); steps.push(glare); }
      material.fragmentNode = Fn(() => {
        const at = screenUV, town = color.sample(at).toVar(), rgb = town.rgb.toVar(), z = metres(depth.sample(at).r).toVar();
        if (shade) {
          const map = shade.getTextureNode(), open = (c.quality === 'mobile' ? gatherContactMobile(map, at, z) : gather(map, at, z).r).clamp(0, 1), dark = mix(1, pow(open, c.strength), smoothstep(c.fade[0], c.fade[1], z).oneMinus());
          rgb.mulAssign(mix(1, dark, town.a.mul(1 - c.onSun).add(c.onSun)));
        }
        if (looks) {
          const mean = gather(looks, at, z);
          if (on.bounce) { const share = town.a.mul(town.a).mul(smoothstep(c.fade[0], c.fade[1], z).oneMinus()).mul(U.night.oneMinus()); rgb.mulAssign(mix(vec3(1), thrownBack(mean.y, c.bounce), always ? share.mul(U.thrown) : share)); }
          if (on.beams) rgb.assign(rgb.add(U.glow.mul(U.beams).mul(mean.x).mul(c.beams)).max(rgb.mul(.55)));
        }
        if (glare) rgb.addAssign(glare.rgb);
        return vec4(rgb, 1);
      })();
      return { material, dispose() { material.dispose(); for (const s of steps) s.dispose(); } };
    };
    return {
      target, on,
      set(want) { Object.assign(on, want); if (!ao) on.contact = false; if (!bloom) on.glare = false; },
      render() {
        const list = on.beams || on.bounce ? shadows() : [], cast = list.length > 0 && list.every(l => l.map), m = light.moment;
        const now = { contact: on.contact, glare: on.glare && m.beams + m.night > .02, beams: on.beams && cast && m.beams > .02, bounce: on.bounce && cast && m.night < 1 && (always ? U.thrown.value > 0 : m.clouds < .9) };
        if (always) plainly(!now.bounce);
        if (!Object.values(now).some(Boolean)) { U.share.value = 0; renderer.render(scene, camera); return; }
        const maps = now.beams || now.bounce ? list.map(l => l.map.depthTexture.uuid).join() : '', key = Object.values(now).map(Number).join('') + maps;
        if (maps && maps !== seen) { for (const [k, q] of quads) if (seen && k.endsWith(seen)) { q.dispose(); quads.delete(k); } seen = maps; }   // the game has made new shadow maps
        if (!quads.has(key)) quads.set(key, build(now, list));
        renderer.getDrawingBufferSize(size); if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y);
        lens.value.set(1 / camera.projectionMatrix.elements[0], 1 / camera.projectionMatrix.elements[5]); near.value = camera.near; far.value = camera.far; U.share.value = 1;
        const before = renderer.getRenderTarget(); renderer.setRenderTarget(target); renderer.render(scene, camera); renderer.setRenderTarget(before);
        quad.material = quads.get(key).material; quad.render(renderer);
      },
      dispose() { for (const q of quads.values()) q.dispose(); target.dispose(); depthMap.dispose(); },
    };
  };
  return light;
}
