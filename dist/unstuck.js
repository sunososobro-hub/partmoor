/* partmoor 0.51.0 unstuck | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
// Out of a tight spot: when the thumb pushes and nothing moves, one may be set on the nearest free place that can be
// reached without going through a wall. Numbers only; the walls are asked of the game.
// `scale` is map units per metre. The other numbers are metres and seconds; a game passes only those it changes
const STUCK = { after: 4, progress: 0.5, letGo: 1 };
const WAY = { cell: 0.25, reach: 6, least: 1, room: 0.3 };

// `wait` is for the game: seconds before it is offered again, set it after the way out is taken
function createStuck() { return { x: 0, z: 0, pushed: 0, idle: 0, wait: 0 }; }

// Each frame on foot. True while the way out is to be offered
function stepStuck(stuck, x, z, isPushing, seconds, scale = 1, options = {}) {
  const { after, progress, letGo } = { ...STUCK, ...options };
  stuck.wait = Math.max(0, stuck.wait - seconds);
  stuck.idle = isPushing ? 0 : stuck.idle + seconds;
  // once offered it stays until one gets away
  if (Math.hypot(x - stuck.x, z - stuck.z) > progress * scale || (stuck.idle > letGo && stuck.pushed < after)) Object.assign(stuck, { x, z, pushed: 0 });
  else if (isPushing) stuck.pushed += seconds;
  return stuck.wait === 0 && stuck.pushed >= after;
}

// The free place to be set on, or null. It is looked for step by step from where one is, so never behind a wall.
// ground.isClear(from, to): no wall between the two; ground.isFree(x, z): a body stands here without being pushed aside.
// toward: of all such places the one nearest to this, else the nearest step from oneself
function findWayOut(from, ground, scale = 1, toward = null, options = {}) {
  const { cell, reach, least, room } = { ...WAY, ...options };
  const size = cell * scale, far = Math.round(reach / cell), seen = new Set(['0,0']), queue = [[0, 0]];
  const at = (i, k) => ({ x: from.x + i * size, z: from.z + k * size });
  const roomy = p => [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => ground.isFree(p.x + a * room * scale, p.z + b * room * scale));
  let best = null;
  for (let next = 0; next < queue.length; next++) {
    const [i, k] = queue[next], here = at(i, k);
    if (Math.hypot(i, k) * cell >= least && ground.isFree(here.x, here.z) && roomy(here)) {
      if (!toward) return here;
      if (!best || Math.hypot(here.x - toward.x, here.z - toward.z) < Math.hypot(best.x - toward.x, best.z - toward.z)) best = here;
    }
    for (const [a, b] of [[i + 1, k], [i - 1, k], [i, k + 1], [i, k - 1]]) {
      const key = `${a},${b}`;
      if (!seen.has(key) && Math.abs(a) <= far && Math.abs(b) <= far && ground.isClear(here, at(a, b))) { seen.add(key); queue.push([a, b]); }
    }
  }
  return best;
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { createStuck, stepStuck, findWayOut });
P.parts.unstuck = '0.51.0';
})();
