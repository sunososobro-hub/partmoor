// concrete: where water stands, the same sum for every ground (and as in the tracks of a wet road): the lowest places fill first, a flat one not before .65.

/** full: 0 dry .. 1 soaked; lowest: 0..1, how low this place lies; edge: how soft the shore is; much: how strong. water: 0..1, under water;
 *  hem: the same and a little round it, where the ground drinks some */
export const standing = ({ smoothstep }) => ({ full, lowest, edge, much }) => {
  const shore = full.sub(lowest.oneMinus().mul(.65)).toVar(), at = (from, to) => smoothstep(from, to, shore).mul(smoothstep(0, .05, lowest)).mul(smoothstep(0, .1, full)).mul(much).min(1);
  return { water: at(0, edge), hem: at(-.12, .02) };
};

/**
 * Water on a ground close by, put over what closeUp gave: in the lowest places, darker and level. Every ground ends with it: `return poolOver(close, place, o)`.
 *   place   wetness 0..1, low 0..1 how low the place lies, if the game knows. Without wetness nothing of it is in the shader
 *   o       puddle: how strong, 0 none; puddleEdge: how soft its shore is; puddleColor: what the ground under it is multiplied with
 * Gives `close` and water: 0..1, how much is under water.
 */
export const poolsOf = TSL => {
  const { vec3, float, mix } = TSL, pond = standing(TSL), three = v => Array.isArray(v) ? vec3(...v) : vec3(v), on = v => v !== 0 && v !== undefined, one = vec3(1);
  return (close, { wetness, low }, o) => {
    // only close by, further off the low places are smaller than a pixel
    const under = float(0).toVar();
    if (on(wetness) && on(o.puddle)) {
      const lowest = (low === undefined ? float(close.low) : float(low).clamp(0, 1).mul(close.near).add(close.low).min(1)).toVar();
      const { water, hem } = pond({ full: float(wetness).clamp(0, 1).toVar(), lowest, edge: float(o.puddleEdge), much: o.puddle });
      under.assign(water);
      close.color.mulAssign(mix(one, three(o.puddleColor), under.mul(.55).add(hem.mul(.45)))); close.slope.mulAssign(under.oneMinus());
    }
    return { ...close, water: under };
  };
};
