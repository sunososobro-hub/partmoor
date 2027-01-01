/* partmoor 0.58.0 bodylight | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* How light falls on a body: skin, cloth and hair each in their own way, in one material, so a person stays one draw with one shader.
 *   skin   light goes in and comes out redder: a soft, warm edge between light and shadow, and creases that are red and not grey
 *   cloth  the fluff on it catches light at the rim, from the sun and from the sky
 *   hair   shines in bands across the strands, one white and one in the colour of the hair
 * What the material does already (colour, roughness, normals, shadows) stays; this only adds to it. For WebGPURenderer (r180 or newer, falls
 * back to WebGL 2 by itself), material: MeshStandardNodeMaterial or MeshPhysicalNodeMaterial. Nothing is imported: hand over THREE (three/webgpu) and TSL.
 *
 *   addBodyLight(THREE, TSL, material, { skin, cloth, hair, strand })
 *     skin, cloth, hair: 0..1 each, a number or a node: how much of the surface is that. All 0: as before
 *     strand: which way the hair runs here, a vec3 node in view space; without it hair has no bands
 *     strength: a number or a node for all of it, 0 is off. The rest of the numbers: BODY_LIGHT */

/** soak: how far light creeps round the edge into the shadow, for red, green, blue. crease: how much of the dark in a crease each keeps.
 *  fuzz: how bright the rim of cloth is, fuzzEdge: how narrow. shine, tinted: the two bands of the hair, with how narrow each is and how far it is moved along the strand */
const BODY_LIGHT = {
  soak: [.25, .12, .08], crease: [.62, .9, 1], fuzz: 1.3, fuzzEdge: 3.5,
  shine: .2, shineEdge: 90, shineMove: -.08, tinted: 1.2, tintedEdge: 16, tintedMove: .12,
};

/** Changes `material` and gives it back. Before its first frame: afterwards the shader is written */
function addBodyLight(THREE, TSL, material, { skin = 0, cloth = 0, hair = 0, strand = null, strength = 1, ...numbers } = {}) {
  const Model = THREE.PhysicalLightingModel, make = material.setupLightingModel;
  // another three.js: the body keeps the plain light, all of it
  if (typeof Model !== 'function' || typeof make !== 'function') { console.warn('bodylight: not for this three.js or material, left as it was'); return material; }
  const { float, vec3, normalView, positionViewDirection, diffuseColor } = TSL, n = { ...BODY_LIGHT, ...numbers };
  const three = v => Array.isArray(v) ? vec3(...v) : vec3(v), much = v => float(v).mul(strength);
  const rim = () => normalView.dot(positionViewDirection).clamp().oneMinus().pow(n.fuzzEdge).mul(n.fuzz);
  // fluff is paler than the cloth it stands on
  const fluff = () => diffuseColor.rgb.mul(.75).add(.1);

  material.setupLightingModel = function (builder) {
    const model = make.call(this, builder), { direct, indirectDiffuse } = model;
    model.direct = function (light, b) {
      direct.call(this, light, b);
      const { lightDirection, lightColor, reflectedLight } = light, facing = normalView.dot(lightDirection).toVar(), lit = facing.clamp();
      const soak = three(n.soak), round = facing.add(soak).div(soak.add(1)).clamp(0, 1).pow(1.5).sub(lit).max(0);
      reflectedLight.directDiffuse.addAssign(lightColor.mul(diffuseColor.rgb).mul(round).mul(much(skin)).div(Math.PI));
      reflectedLight.directDiffuse.addAssign(lightColor.mul(fluff()).mul(rim()).mul(facing.mul(.6).add(.4).max(0)).mul(much(cloth)).div(Math.PI));
      if (!strand) return;
      const half = lightDirection.add(positionViewDirection).normalize();
      // Kajiya and Kay: a strand shines where the half way between eye and light is square to it
      const band = (move, edge) => { const along = strand.add(normalView.mul(move)).normalize().dot(half); return along.mul(along).oneMinus().max(0).sqrt().pow(edge); };
      const bands = vec3(band(n.shineMove, n.shineEdge).mul(n.shine).mul(.25)).add(diffuseColor.rgb.mul(band(n.tintedMove, n.tintedEdge)).mul(n.tinted));
      reflectedLight.directSpecular.addAssign(lightColor.mul(bands).mul(facing.mul(.7).add(.3).clamp()).mul(much(hair)).div(Math.PI));
    };
    model.indirectDiffuse = function (b) {
      indirectDiffuse.call(this, b);
      const { ambientOcclusion, irradiance, reflectedLight } = b.context, open = ambientOcclusion ?? float(1);
      const warm = vec3(open).pow(three(n.crease)).sub(open).max(0);
      reflectedLight.indirectDiffuse.addAssign(irradiance.mul(diffuseColor.rgb).mul(warm).mul(much(skin)).div(Math.PI));
      reflectedLight.indirectDiffuse.addAssign(irradiance.mul(fluff()).mul(rim()).mul(open).mul(much(cloth)).mul(.5 / Math.PI));
    };
    return model;
  };
  return material;
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { BODY_LIGHT, addBodyLight });
P.parts.bodylight = '0.58.0';
})();
