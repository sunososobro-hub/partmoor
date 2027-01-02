/* Old concrete outdoors, worked out per pixel, and what other grounds look like near the camera. This file only passes the public names on; the code is in concrete/:
 * nodes.js     the weathered floor and wall, as they are seen from a distance; water.js where water stands
 * seams.js     where the joints and cracks of concrete run
 * closeup.js   near the camera, the same for every ground: where the line of sight meets it, shade, slopes, how it fades out. A ground brings only a recipe:
 * close.js     concrete: grains, broken edges, joints that go down
 * share.js     which patches of a ground have which look
 * soil.js      bare earth: trodden, in lumps, dried and cracked
 * asphalt.js   asphalt: cracks, holes, mends, and what is left of the paint on it
 * gravel.js    loose stones, worn round or broken, and the earth between them where they lie thin (soil.js)
 * field.js     ploughed fields, beds and roads with wheel tracks: the shape bare earth lies in
 * lumps.js     heaps of loose earth, for every ground that has some
 * plates.js    ground broken into plates, and the cracks between them, for every ground that has some
 * slabs.js     how slabs lie next to each other: higher, lower, leaning, a corner broken off
 * paving.js    paving blocks and stone slabs: joints with sand, stones that do not lie level, broken edges
 * sand.js      sand: ripples of the wind, flat by the water
 * woodland.js  the ground of a wood: roots, drifts of litter, leaves
 * grit.js      the one picture all of these take their grains from
 * close.js, closeup.js, soil.js, gravel.js, field.js, lumps.js, plates.js, slabs.js, paving.js, sand.js, woodland.js, asphalt.js and grit.js are rewritten from GroundsJS and are under its licence, Apache-2.0 (NOTICE, vendor/groundsjs.LICENSE); the rest is MIT.
 * How to add another ground: docs/land.md. Top-level names are shared by all files here, so each of them may be used in one file only. */
export { CONCRETE } from './concrete/nodes.js';
export { concreteNodes } from './concrete/nodes.js';
export { createConcreteGrit } from './concrete/grit.js';
export { SOIL } from './concrete/soil.js';
export { soilNodes } from './concrete/soil.js';
export { GRAVEL } from './concrete/gravel.js';
export { BALLAST } from './concrete/gravel.js';
export { gravelNodes } from './concrete/gravel.js';
export { FIELD, TRACK } from './concrete/field.js';
export { fieldNodes } from './concrete/field.js';
export { PAVING } from './concrete/paving.js';
export { pavingNodes } from './concrete/paving.js';
export { SAND } from './concrete/sand.js';
export { sandNodes } from './concrete/sand.js';
export { WOODLAND } from './concrete/woodland.js';
export { woodlandNodes } from './concrete/woodland.js';
export { ASPHALT } from './concrete/asphalt.js';
export { asphaltNodes } from './concrete/asphalt.js';
