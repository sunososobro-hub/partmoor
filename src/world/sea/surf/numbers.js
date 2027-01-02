/* The numbers of the surf and the sums that need no three.js: which cells lie under the window, which are new when it moves, and when a wave has just hit the shore. */

/** What is used when nothing is said */
export const SURF = {
  drySeconds: 13,       // wet sand is dry again after this many seconds
  soak: 1,              // how fast thin water sinks into the beach while it runs back: 0 = rock or concrete
  foam: 1,              // how much foam lies on the water: 0 = none
  drops: 1,             // spray and the rolling white heads of the breakers: 0 = none
  clearness: 2.4,       // how fast the bed is lost to sight: 1 / metres of water. 1 = glass, 2.4 = a clean shore, 5 = muddy. Only at the start
  fade: 10,             // metres over which the window goes over into the sea around it. Only at the start
  hitForce: .12,        // takeHits() leaves out what is weaker, in kN on each metre of shore
  sun: [-.35, .5, -.8], // the way to the sun, for the relief of the foam and the light in the crests
  sunColor: [1, .96, .9], skyColor: [.5, .62, .7],   // linear; for spray and rolling heads, which no lamp of the game lights
};

/** What a tier is made of. cell: metres; cells in a side; steps in 1/60 s (a wave may not cross a cell in less); lobes, drops: how many are born in 1/60 s at most; read: how many
 *  new cells' heights of the ground are asked for in one update() */
export const SURF_TIERS = {
  full: { cell: .2, cells: 321, steps: 2, lobes: 48, lobeTicks: 20, lobeDetail: 2, drops: 128, read: 1300 },
  phone: { cell: .4, cells: 161, steps: 1, lobes: 12, lobeTicks: 20, lobeDetail: 1, drops: 20, read: 650 },
};
/** Ticks in a second; seconds longer than LONGEST in one update() are left out */
export const TICK = 1 / 60;
export const LONGEST = .1;
/** Metres. Where the water is deeper the waves are those of the sea; all in between is worked out cell by cell */
export const DEEP = 3.2;

const mod = (v, n) => v - Math.floor(v / n) * n;
/** Cells are counted over a place that never moves and laid into the buffers going round and round: cell c is always in slot mod(c, cells), so nothing is copied when the window moves */
export const slotOf = (cell, cells) => mod(cell, cells);

/** The next piece of ground to read: the window's first cell may go `most` cells along one axis. Returns null (it is where it should be), or
 *  { corner: [x, z] new first cell, axis: 0 | 1, first: first new cell along that axis, count }, or { far: true }: nothing of the old window is left */
export function nextStrip(corner, want, cells, most) {
  const d = [want[0] - corner[0], want[1] - corner[1]];
  if (!d[0] && !d[1]) return null;
  if (Math.abs(d[0]) >= cells / 2 || Math.abs(d[1]) >= cells / 2) return { far: true };
  const axis = Math.abs(d[0]) >= Math.abs(d[1]) ? 0 : 1, count = Math.min(most, Math.abs(d[axis])), next = [...corner]; next[axis] += Math.sign(d[axis]) * count;
  return { corner: next, axis, first: d[axis] > 0 ? corner[axis] + cells : next[axis], count };
}

/** How hard water that deep and that fast pushes, kN on a metre of shore (1000 kg/m3 x depth x speed squared) */
export const forceOf = (depth, speed) => depth * speed * speed;
/** 0..1 for a loudness: a ripple .1, a breaker of a metre about .9 */
export const loudOf = force => 1 - Math.exp(-force / 1.5);

/** Makes single hits out of reports that go on for as long as a wave runs up. near: metres, quiet: seconds without a report until the same place can be hit again */
export function hitList({ near = 7, quiet = .7 } = {}) {
  let live = [], fresh = [];
  return {
    /** reports: [{ x, z, force }], now: seconds */
    report(reports, now) {
      live = live.filter(h => now - h.last < quiet);
      for (const r of [...reports].sort((a, b) => b.force - a.force)) {
        // the wave runs on, and its place with it
        const known = live.find(h => Math.hypot(h.x - r.x, h.z - r.z) < near);
        if (known) { if (known.last !== now) { known.x = r.x; known.z = r.z; } known.last = now; continue; }
        live.push({ x: r.x, z: r.z, last: now }); fresh.push({ x: r.x, z: r.z, force: r.force, loud: loudOf(r.force) });
      }
    },
    take() { const got = fresh; fresh = []; return got; },
    /** the game's [0, 0] has moved */
    shift(dx, dz) { for (const h of [...live, ...fresh]) { h.x += dx; h.z += dz; } },
  };
}
