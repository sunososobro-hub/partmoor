/* partmoor 0.58.0 cables | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* What hangs between two places: the main cables of a suspension bridge, a rope bridge, a power line, a cable car. Only sums, metres
 * with y up, no three.js: the game draws one straight rod per stretch (a model, all of them in one draw) where `rodMatrix` puts it.
 * A cable that carries a level deck hangs in a parabola; a bare one hangs so nearly in the same that nobody sees the difference. */

const CABLE_DEFAULTS = {
  parts: 24,           // straight stretches in one cable
  fall: .55,           // metres down for each metre out, of the stay that ties a tower to the ground
  step: 1, reach: 80,  // how closely, and how far out, the ground is looked for
};

/** Height of a cable from height a to height b, at a share 0..1 of the way. sag: metres it hangs below the straight line half way */
const cableHeight = (a, b, sag, share) => a + (b - a) * share - 4 * sag * share * (1 - share);

/** The sag that brings the lowest place of a cable from a to b down to `low`, which is no higher than either end */
function sagTo(a, b, low) {
  const down = Math.max(0, a - low), up = Math.max(0, b - low), root = Math.sqrt(down) + Math.sqrt(up);
  return root * root / 4;
}

/** The bends of a cable: [[x, y, z], …], parts + 1 of them */
function hangCable(from, to, sag, parts = CABLE_DEFAULTS.parts) {
  return Array.from({ length: parts + 1 }, (_, i) => {
    const t = i / parts;
    return [from[0] + (to[0] - from[0]) * t, cableHeight(from[1], to[1], sag, t), from[2] + (to[2] - from[2]) * t];
  });
}

/**
 * Where a stay that leaves `top` in the direction `way` ([x, z], any length) comes to the ground: on a hillside sooner, down a bank later.
 * @param groundAt (x, z) -> height, or null where it is not known yet
 * @returns [x, y, z], or null: ask again later. Beyond `reach` it is held where it is by then
 */
function findAnchor(top, way, groundAt, opts = {}) {
  const { fall, step, reach } = { ...CABLE_DEFAULTS, ...opts }, size = Math.hypot(way[0], way[1]) || 1;
  for (let out = step; ; out += step) {
    const x = top[0] + way[0] / size * out, z = top[2] + way[1] / size * out, y = top[1] - fall * out, ground = groundAt(x, z);
    if (ground === null || ground === undefined) return null;
    if (y <= ground || out + step > reach) return [x, Math.max(y, ground), z];
  }
}

/** Shares 0..1 of the way where hangers go: evenly, about `every` apart, none at the two ends */
function hangerPlaces(length, every) {
  const count = Math.max(1, Math.round(length / every));
  return Array.from({ length: count - 1 }, (_, i) => (i + 1) / count);
}

/** Lays a rod that stands from y 0 to 1 with radius 1 between two places: 16 numbers as three.js keeps a matrix, into `out` from `at` */
function rodMatrix(from, to, radius, out = [], at = 0) {
  const x = to[0] - from[0], y = to[1] - from[1], z = to[2] - from[2], length = Math.hypot(x, y, z) || 1e-6;
  // aside: level, across the rod; a rod straight up has no such side of its own
  let ax = -z, az = x; const level = Math.hypot(ax, az);
  if (level < 1e-6 * length) { ax = 1; az = 0; } else { ax /= level; az /= level; }
  const ux = x / length, uy = y / length, uz = z / length;
  const m = [ax * radius, 0, az * radius, 0, x, y, z, 0, -uy * az * radius, (ux * az - uz * ax) * radius, uy * ax * radius, 0, from[0], from[1], from[2], 1];
  for (let i = 0; i < 16; i++) out[at + i] = m[i];
  return out;
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { CABLE_DEFAULTS, cableHeight, sagTo, hangCable, findAnchor, hangerPlaces, rodMatrix });
P.parts.cables = '0.58.0';
})();
