/* What only shows close by: fine bark, wood grain, chips of stone, scratches, plaster, laid over the picture a model already has. It changes how light and dark the
 * surface is, which way it faces and how rough it is; its colour on the whole stays. For WebGPURenderer (three.js r183 or newer, tried with r183 and r188: on older ones there is a warning and everything stays as it was) and its WebGL 2 fallback. Opt in:
 * what does not ask for it keeps its shader to the letter. Nothing is imported: THREE and TSL are handed in. This file only passes the names on:
 * picture.js   the one picture every kind of surface shares, a layer each, worked out here or handed over
 * nodes.js     the shader: where it lies (in the object's own metres, so it never slides), when it is gone, how it is mixed in
 * The ground has its own, deeper: concreteClose, soilClose and the rest (concrete). Whole pictures for a surface that has none are another part's work. */
export { DETAIL } from './detail/nodes.js';
export { detailNodes } from './detail/nodes.js';
export { createDetailPicture } from './detail/picture.js';
export { detailMetres } from './detail/nodes.js';
