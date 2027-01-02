/* The numbers of the spray and the sums that need no three.js: where along the walls and round the blocks water can fly up, which of those places are near enough, and when a wave counts as one hit. */

/** What is used when nothing is said */
export const SEA_SPRAY = {
  amount: 1,            // how dense the spray is: 0 = none
  height: 1,            // how high it goes: 1 = water that comes on at 4 m/s goes up about 7 metres
  gentle: .18,          // 0..1, strikes weaker than this throw nothing up. .18 is water coming on at about 1.7 m/s
  windSpeed: 7,         // m/s at 10 m, and where it comes from in degrees (north 0, east 90): the same names as `seawaves` and `weather`
  windFrom: 0,
  north: [0, -1],       // which way north is in the game's [x, z]. Only at the start
  sun: [-.35, .5, -.8], // the way to the sun
  sunColor: [.86, .93, 1], skyColor: [.105, .168, .205],   // linear; no lamp of the game lights the spray
  far: 46,              // metres from the camera within which water flies up
};
/** sites: places that can spray at one time; every: metres between them; each: pieces to a strike (a multiple of 8); most: strikes in the air at one time; scale: the size of the picture the
 *  spray is added up in, against the screen's; coarse: how much larger a piece is, so that fewer of them cover as much; dense: and how much water is in it */
export const SEA_SPRAY_TIERS = {
  full: { sites: 256, every: .4, each: 48, most: 4800, scale: .75, coarse: 1.4, dense: .5 },
  phone: { sites: 96, every: .8, each: 24, most: 1000, scale: .5, coarse: 3.2, dense: .8 },
};
/** A place keeps its last SLOTS strikes, RATE of them in a second; a strike is over after LIFE seconds */
export const SLOTS = 48;
export const RATE = 12;
export const LIFE = 3.7;

const number = (v, or) => Number.isFinite(v) ? v : or;
/** Walls and blocks -> places along their faces: [{ x, z, nx, nz: away from the face, over the water, top, slope, rough, thick, key }].
 *  wall: { line: [[x, z], …] the face at the still water, with the sea on the right of someone who walks along it (x to the right and z down on the map), flip: true = on the left,
 *    closed: back to the first point, top: metres over the still water, slope: metres back for each metre up (0 = upright), rough: 0 smooth … 1 broken blocks, thick: metres to the other side }
 *  block: { x, z, radius, top, rough } a rock or a concrete block */
export function spraySites({ walls = [], blocks = [] }, every) {
  const out = [], add = (x, z, nx, nz, top, slope, rough, thick) => out.push({ x, z, nx, nz, top, slope: Math.max(0, slope), rough: Math.min(1, Math.max(0, rough)), thick, key: [x, z, nx, nz, top, slope, rough, thick].map(v => Math.round(v * 50)).join() });
  for (const w of walls) {
    const line = (w.line ?? []).filter(p => Number.isFinite(p?.[0]) && Number.isFinite(p?.[1])), ends = w.closed && line.length > 2 ? [...line, line[0]] : line;
    for (let k = 1; k < ends.length; k++) {
      const [ax, az] = ends[k - 1], [bx, bz] = ends[k], long = Math.hypot(bx - ax, bz - az); if (long < 1e-6) continue;
      const side = w.flip ? -1 : 1, nx = -(bz - az) / long * side, nz = (bx - ax) / long * side, count = Math.max(1, Math.round(long / every));
      for (let j = 0; j < count; j++) { const t = (j + .5) / count; add(ax + (bx - ax) * t, az + (bz - az) * t, nx, nz, number(w.top, 2), number(w.slope, 0), number(w.rough, 0), number(w.thick, 1e4)); }
    }
  }
  for (const b of blocks) {
    const r = number(b.radius, 1); if (!(r > 0) || !Number.isFinite(b.x) || !Number.isFinite(b.z)) continue;
    const count = Math.max(4, Math.round(2 * Math.PI * r / every));
    for (let j = 0; j < count; j++) { const a = (j + .5) / count * 2 * Math.PI, nx = Math.cos(a), nz = Math.sin(a); add(b.x + nx * r, b.z + nz * r, nx, nz, number(b.top, 1), 0, number(b.rough, .7), 2 * r); }
  }
  return out;
}

/** Keeps the nearest places in a fixed number of slots. One that stays near keeps its slot, so what is in the air over it goes on, also when the game names the same walls again.
 *  choose(places, distance: place -> metres, Infinity = out of reach) -> the slots that hold another place than before */
export function siteSlots(size) {
  const slots = new Array(size).fill(null), where = new Map();
  return {
    slots,
    choose(places, distance) {
      const list = []; for (const p of places) { const d = distance(p); if (d < Infinity) list.push([d, p]); }
      if (list.length > size) { list.sort((a, b) => a[0] - b[0]); list.length = size; }
      const want = new Map(list.map(([, p]) => [p.key, p])), changed = new Set(), free = [];
      for (let i = 0; i < size; i++) { const p = slots[i]; if (p && !want.has(p.key)) { slots[i] = null; where.delete(p.key); changed.add(i); } if (!slots[i]) free.push(i); }
      for (const [key, p] of want) if (!where.has(key)) { const i = free.shift(); slots[i] = p; where.set(key, i); changed.add(i); }
      return [...changed];
    },
  };
}

/** How high water thrown up at v m/s goes, metres */
export const reachOf = v => v * v / 19.62;
/** Metres a strike of that strength, 0..1, goes up: what its middle pieces do (`lift` in flight.js) */
export const heightOf = (power, height = 1) => reachOf((3.2 + 10.6 * power) * .9 * Math.sqrt(Math.max(0, height)));
/** 0..1 for a loudness */
export const loudOf = power => Math.min(1, Math.max(0, (power - .1) / .9)) ** .7;

/** Makes single strikes out of places that go on being hit while a wave runs along the wall. near: metres, quiet: seconds without a report until the same stretch can be told again, wait: a wave is told
 *  when it grows no more, but no later than this many seconds after it was first seen */
export function strikes({ near = 6, quiet = .6, wait = .3 } = {}) {
  let live = [], fresh = [];
  const tell = h => { h.told = true; fresh.push({ x: h.x, y: h.y, z: h.z, power: h.power, force: h.force, height: heightOf(h.power, h.high), loud: loudOf(h.power) }); };
  return {
    /** reports: [{ x, y, z, power, force }], now: seconds */
    report(reports, now, high = 1) {
      for (const r of [...reports].sort((a, b) => b.power - a.power)) {
        const h = live.find(h => Math.hypot(h.x - r.x, h.z - r.z) < near); if (!h) { live.push({ ...r, high, since: now, last: now, grew: now, told: false }); continue; }
        h.last = now; if (!h.told && r.power > h.power) { Object.assign(h, { x: r.x, y: r.y, z: r.z, power: r.power, force: r.force, grew: now }); }
      }
      for (const h of live) if (!h.told && (h.grew < now || now - h.since >= wait)) tell(h);
      live = live.filter(h => now - h.last < quiet);
    },
    take() { const got = fresh; fresh = []; return got; },
    /** the game's [0, 0] has moved */
    shift(dx, dz) { for (const h of [...live, ...fresh]) { h.x += dx; h.z += dz; } },
  };
}
