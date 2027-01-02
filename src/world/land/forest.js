/* A wood on a hillside: give it a rectangle, the height of the ground and a seed, and it plants the trees and what grows under them.
 * Trees stand close together with thickets and small clearings, no rows; the same place grows the same tree on every device, so neighbouring
 * rectangles fit together. Near trees have real branches, further ones fewer, distant ones are pictures of the same tree; they dissolve
 * into one another. Leaves let the sun through. Beyond the last tree the ground itself is drawn as crowns, see `createForestGround`.
 * For three.js r180 or newer with WebGPURenderer (it falls back to WebGL 2 by itself). The game hands over `THREE` (three/webgpu) and `TSL`
 * (three/tsl); neither is imported here. Plants: meshmoor, styles/modern/realistic/nature/forest and forest_trees. *
 * This file only passes the public names on; the code is in forest/ (kinds.js has the defaults). */
export { FOREST_DEFAULTS, FOREST_KINDS, FOREST_SETS } from './forest/kinds.js';
export { forestRules, forestLevels } from './forest/rules.js';
export { loadForestPlants } from './forest/plants.js';
export { createForest } from './forest/area.js';
export { createForestAround } from './forest/around.js';
export { FOREST_DISTANT } from './forest/distant.js';
export { BANK_PLANTS, BANK_STONES, bankRules } from './forest/bank.js';
export { forestCanopy, createForestGround } from './forest/canopy.js';
