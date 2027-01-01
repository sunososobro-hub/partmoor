// Everything one can do to a thing nearby on one key: with several in reach, the one looked at wins.
// An offer is the game's own object with at least { x, z }; what else it holds (label, run) is the game's.
// `me` is { x, z, yaw } with yaw 0 towards +x and growing towards +z. Only sums: no page, no three.js.
// Which things are in reach, the prompt and the key belong to the game.

const away = ({ x, z }, me) => {
  const turn = Math.atan2(z - me.z, x - me.x) - me.yaw;
  return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
};

// The offer the crosshair is on, or nearest to it; the first of equals; null when there is nothing.
export function pickInteraction(offers, me) {
  let best = null, least = 0;
  for (const offer of offers) {
    const a = away(offer, me);
    if (!best || a < least) { best = offer; least = a; }
  }
  return best;
}
