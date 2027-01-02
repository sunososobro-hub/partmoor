// forest: loading the plants, and the one material of leaves and bark.
import { FOREST_SETS } from './kinds.js';

/** Loads the plants. `load(name)` resolves to a glTF as GLTFLoader gives it, name = 'tree_slim_a', 'tree_slim_a_mid' ...; a plant that fails is left out.
 *  Kinds of several FOREST_SETS have different pictures: then the others come in `more`, each {plants, maps}. Without `kinds` only the first set. */
export async function loadForestPlants(THREE, load, kinds = FOREST_SETS.forest) {
  const sets = Object.values(FOREST_SETS), parts = sets.map(() => []); for (const k of kinds) parts[Math.max(0, sets.findIndex(s => s.includes(k)))].push(k);
  const [first, ...rest] = parts.filter(p => p.length); if (!rest.length) return loadSet(THREE, load, kinds);
  const all = await Promise.allSettled([first, ...rest].map(p => loadSet(THREE, load, p))), came = all.filter(r => r.status === 'fulfilled').map(r => r.value); if (!came.length) throw all[0].reason;
  return { ...came[0], more: came.slice(1) };
}
/** The assets a wood is made of, one entry for each picture: what loadForestPlants gives, or a list of that */
export const assetList = assets => [assets].flat().flatMap(({ more = [], ...a }) => [a, ...more]);
/** How high a plant is at scale 1, its bending and stretching included: what is not in the picture is found by it */
export const topOf = levels => Math.max(...levels.map(g => { const P = g.attributes.position; let y = 0; for (let i = 0; i < P.count; i++) y = Math.max(y, P.getY(i)); return y; })) * 1.14 + .5;

async function loadSet(THREE, load, kinds) {
  const plants = {}, maps = {}; let first;
  await Promise.all(kinds.map(async kind => {
    try {
      plants[kind] = await Promise.all(['', '_mid', '_far'].map(async (s, level) => {
        let mesh; (await load(kind + s)).scene.traverse(q => { if (q.isMesh) mesh ??= q; }); const g = mesh.geometry, m = mesh.material;
        if (m.map) { const k = level === 2 ? 'far' : 'near'; if (!maps[k]) { maps[k] = m.map; if (m.normalMap) maps.normal = m.normalMap; } }
        else if (g.attributes.uv && g.attributes.uv1) { const w = g.attributes.uv1.clone(); for (let i = 0; i < w.count; i++) w.setX(i, Math.max(.06, g.attributes.uv.getY(i))); g.setAttribute('uv1', w); g.userData.plain = true; }   // blades without a picture
        return g;
      }));
    } catch (e) { first ??= e; delete plants[kind]; }
  }));
  if (!Object.keys(plants).length) throw first || new Error('partmoor forest: no plants');
  for (const t of Object.values(maps)) { t.anisotropy = 8; t.needsUpdate = true; }
  return { plants, maps };
}

/** The leaves and bark: one material for all near plants, one for the far pictures. `from` = where the shader finds a corner of a plant, see forestSheet; without it in the geometry. */
export function forestMaterial(THREE, TSL, u, { map, normalMap, far, from, coverage = true }) {
  const { Fn, attribute, uv, texture, varying, vec2, vec3, vec4, float, positionWorld, cameraViewMatrix, normalView, positionViewDirection, diffuseColor, interleavedGradientNoise, screenCoordinate, mix, smoothstep, sin, cos } = TSL;
  const { position: positionGeometry, normal: normalGeometry, place, at, look, show: shown, move, colour: painted, lean } = from || { position: TSL.positionGeometry, normal: TSL.normalGeometry, place: uv(), at: attribute('plantAt', 'vec4'), look: attribute('plantLook', 'vec4'), show: attribute('plantShow', 'vec2'), move: attribute('uv1', 'vec2'), colour: attribute('color', 'vec4') };
  const show = varying(shown), shade = varying(painted).rgb, spot = from ? varying(place) : place, pictured = from ? spot.x.greaterThan(-4) : null;   // in a sheet, plants without a picture stand beside those with one
  const turn = v => { const c = cos(look.x), s = sin(look.x); return vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))); };
  const leaf = varying(smoothstep(.02, .05, move.x)), branch = varying(move.y), tint = varying(look.zw), nWorld = varying(lean ? turn(normalGeometry).sub(vec3(lean.x, 0, lean.y).mul(.8)).normalize() : turn(normalGeometry)), up = varying(positionGeometry.y);
  const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide, alphaTest: .5 }); m.shadowSide = THREE.DoubleSide; m.alphaToCoverage = coverage;
  m.positionNode = Fn(() => {
    const p = turn(positionGeometry.mul(vec3(1, look.y, 1))).mul(at.w).toVar(), h = p.y.max(0), slow = sin(u.time.mul(.8).sub(at.x.mul(u.wind.x).add(at.z.mul(u.wind.y)).mul(.055))), own = sin(u.time.mul(1.7).add(at.x.mul(1.3)).add(at.z.mul(2.1)));
    p.xz.addAssign(u.wind.mul(slow.mul(.6).add(own.mul(.3)).add(.55)).mul(h.div(12).pow(1.6)).mul(.22).mul(u.sway));
    p.addAssign(vec3(sin(u.time.mul(3.1).add(move.y.mul(43))), sin(u.time.mul(4.3).add(move.y.mul(71))).mul(.7), cos(u.time.mul(3.7).add(move.y.mul(29)))).mul(move.x).mul(at.w).mul(u.sway).mul(slow.mul(.5).add(1)).mul(.026));
    if (lean) p.y.addAssign(turn(positionGeometry).mul(at.w).xz.dot(lean));      // stands on a slope: its foot follows the ground
    return p.add(at.xyz);
  })();
  const colour = Fn((_, { material }) => {
    const st = spot, seen = map ? texture(map, st) : vec4(1), t = pictured ? pictured.select(seen, vec4(1)) : seen, a = float(t.a).toVar(), n = interleavedGradientNoise(screenCoordinate.xy.floor());
    if (map) { const px = st.mul(map.image.width), size = px.dFdx().length().max(px.dFdy().length()).max(1); a.mulAssign(size.log2().mul(far ? .16 : .24).add(1)); }   // small copies of a cut-out picture lose their leaves: give them back
    if (map && !material.isShadowPassMaterial) {     // a card seen from its edge is only a streak: take it away. Of the crossed far pictures keep the one that faces us
      const g = positionWorld.dFdx().cross(positionWorld.dFdy()).normalize(), f = g.dot(u.eye.sub(positionWorld).normalize()).abs(); a.mulAssign(mix(1, far ? smoothstep(.22, .58, f) : smoothstep(.04, .30, f), pictured ? pictured.select(leaf, 0) : leaf));
    }
    a.mulAssign(n.greaterThanEqual(show.x).and(n.lessThan(show.y)).select(1, 0));
    if (u.clear && !material.isShadowPassMaterial) a.mulAssign(n.lessThan(smoothstep(u.clear.mul(.72), u.clear, u.eye.distance(positionWorld))).or(u.clear.lessThanEqual(0)).select(1, 0));   // nothing between the camera and the person it follows
    const c = t.rgb.mul(shade).toVar(); if (far) c.mulAssign(smoothstep(.022, .125, t.g).mul(.70).add(.50));   // a picture has no clumps that turn away from the sun: give it back their light and dark
    const hue = mix(vec3(1.13, 1.04, .74), vec3(.80, .97, .98), tint.x.mul(.5).add(.5));
    c.mulAssign(mix(vec3(tint.y), hue.mul(tint.y).mul(branch.mul(.26).add(.87)), leaf)); return vec4(c, a);
  });
  m.colorNode = colour();
  m.normalNode = Fn(() => {
    const n = nWorld.normalize().toVar();
    if (far) { const v = u.eye.sub(positionWorld).normalize(); n.assign(n.add(v.mul(vec3(1, .35, 1)).mul(.75)).normalize()); }   // a flat picture stands for a round crown: its middle bulges towards us
    const w = cameraViewMatrix.mul(vec4(n, 0)).xyz.toVar();
    if (normalMap) { const bump = texture(normalMap, spot).xyz.mul(2).sub(1).mul(vec3(1, 1, 0)).mul(.42); w.addAssign(pictured ? pictured.select(bump, vec3(0)) : bump); }   // each leaf a little its own way; close enough to do it on the screen
    return w.normalize();
  })();
  m.receivedShadowPositionNode = positionWorld.add(u.sun.mul(leaf.mul(far ? 1.5 : 1.1)));   // light gets through the outer metre of leaves
  class LeafLight extends THREE.PhongLightingModel {
    constructor() { super(false); }
    direct({ lightDirection, lightColor, reflectedLight }) {
      const nl = normalView.dot(lightDirection), day = mix(nl.clamp(), nl.add(.35).div(1.35).clamp(), leaf);
      const thin = smoothstep(.30, .85, shade.g), rim = float(1).sub(normalView.dot(positionViewDirection).abs()), into = positionViewDirection.negate().dot(lightDirection).clamp().pow(3);
      const through = leaf.mul(thin).mul(into.mul(rim.mul(.75).add(.25)).mul(1.5).add(nl.negate().clamp().mul(.30)).add(.05));
      reflectedLight.directDiffuse.addAssign(lightColor.mul(diffuseColor.rgb).mul(vec3(day).add(vec3(1.35, 1.45, .42).mul(through).mul(u.glow))).div(Math.PI));
    }
  }
  m.setupLightingModel = () => new LeafLight(); return m;
}
