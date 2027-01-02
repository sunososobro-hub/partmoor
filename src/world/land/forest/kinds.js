// forest: the defaults and everything that can grow.

export const FOREST_DEFAULTS = {
  seed: 1,
  spacing: 4.5,                 // metres between big trees where the wood is thickest
  young: 3.2,                   // the same for the young trees between them
  under: 1.05,                  // the same for ferns and shrubs
  levels: [30, 85, 340],        // metres: branches -> fewer branches -> pictures -> gone (the ground is drawn as crowns from there)
  underLevels: [11, 26, 58],
  blend: .07,                   // how much of a distance is used to change over
  chunk: 24, underChunk: 8,     // metres; what is behind the camera is skipped in squares this big
  buildMs: 2,                   // time per frame for newly reached undergrowth
  wind: [.8, .6], sway: 1,      // direction, strength
  sink: 11,                     // metres a tree goes down into the drawn crowns at the last distance, instead of fading; 0 = fade
  farShadow: true,              // the pictures throw shadows too
};
/** Everything that can grow, and where it likes to be. big / young / under = which layer; a game may leave kinds out. */
export const FOREST_KINDS = {
  tree_slim_a: 'big', tree_slim_b: 'big', tree_round_a: 'big', tree_round_b: 'big', cryptomeria_a: 'big', cryptomeria_b: 'big', bamboo_clump: 'big',
  sapling_a: 'young', sapling_b: 'young', shrub_wild: 'under', weed_flower: 'under', fern_clump: 'under', giant_taro: 'under', silvergrass: 'under',
  taiwan_red_pine_a: 'big', taiwan_red_pine_b: 'big', taiwan_cypress_a: 'big', taiwan_cypress_b: 'big', taiwan_hemlock_a: 'big', taiwan_hemlock_b: 'big',
  taiwan_fir_a: 'big', taiwan_fir_b: 'big', taiwan_fir_dead: 'big', casuarina_a: 'big', casuarina_b: 'big', mangrove_a: 'big', mangrove_b: 'big',
};
/** Which of them share their pictures, by their folder in meshmoor (silvergrass stands beside it). A wood may be made of both, see createForestAround; the first is what loadForestPlants loads by itself */
export const FOREST_SETS = {
  forest: ['tree_slim_a', 'tree_slim_b', 'tree_round_a', 'tree_round_b', 'cryptomeria_a', 'cryptomeria_b', 'bamboo_clump', 'sapling_a', 'sapling_b', 'shrub_wild', 'weed_flower', 'fern_clump', 'giant_taro', 'silvergrass'],
  forest_trees: ['taiwan_red_pine_a', 'taiwan_red_pine_b', 'taiwan_cypress_a', 'taiwan_cypress_b', 'taiwan_hemlock_a', 'taiwan_hemlock_b', 'taiwan_fir_a', 'taiwan_fir_b', 'taiwan_fir_dead', 'casuarina_a', 'casuarina_b', 'mangrove_a', 'mangrove_b'],
};
