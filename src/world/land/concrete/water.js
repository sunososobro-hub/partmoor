// concrete: where water stands, the same sum for every ground (and as in the tracks of a wet road): the lowest places fill first, a flat one not before .65.

/** full: 0 dry .. 1 soaked; lowest: 0..1, how low this place lies; edge: how soft the shore is; much: how strong. water: 0..1, under water;
 *  hem: the same and a little round it, where the ground drinks some */
export const standing = ({ smoothstep }) => ({ full, lowest, edge, much }) => {
  const shore = full.sub(lowest.oneMinus().mul(.65)).toVar(), at = (from, to) => smoothstep(from, to, shore).mul(smoothstep(0, .05, lowest)).mul(smoothstep(0, .1, full)).mul(much).min(1);
  return { water: at(0, edge), hem: at(-.12, .02) };
};
