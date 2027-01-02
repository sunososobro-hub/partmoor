/* Ground made of several textures: concrete yards with weeds in the joints, bare soil, lawn. The textures are in the shared model library
 * (`base/textures/ground`, `surface`). Three ideas: patches come from noise, so nobody paints a mask; where two grounds meet the higher
 * one shows first, so grass stands out of the cracks instead of fading; one texture is laid twice at different places, so it does not repeat.
 * GROUND_GLSL is plain GLSL for WebGL 2 and works in any renderer. mixGround() puts one more ground into a three.js material, layerGround()
 * any number of them with their bumps. groundNodes() is the same in TSL, for WebGPURenderer. three.js is not imported here. *
 * This file only passes the public names on; the code is in ground/ (glsl.js and nodes.js have the two sets of functions). snow.js: snow as a surface. */
export { GROUND_GLSL } from './ground/glsl.js';
export { groundNodes } from './ground/nodes.js';
export { groundAlpine } from './ground/alpine.js';
export { groundRelief } from './ground/relief.js';
export { groundAlpineShare } from './ground/alpine.js';
export { mixGround, layerGround } from './ground/materials.js';
export { groundSoil } from './ground/soil.js';
export { groundSoilCover } from './ground/soil.js';
export { SNOW_LOOK, snowNodes, addSnowLight } from './ground/snow.js';
