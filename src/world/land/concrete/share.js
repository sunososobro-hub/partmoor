// Two or more looks of one ground, each on its own patches of it.

/** much: 0..1, what share of the ground a look takes; n: a soft noise round 0, about -.5..+.5 (`pairOf` of seams.js), wide as the patches are to be. Gives 0..1, with soft rims.
 *  Bent so that a quarter asked for is a quarter of the ground, and 0 and 1 are none and all of it */
export const shareOf = ({ float, smoothstep }) => (much, n) => { const t = float(much).sub(.5).toVar(), t2 = t.mul(t); return smoothstep(-.12, .12, n.add(t.mul(t2.mul(t2).mul(19).add(.55)))); };
